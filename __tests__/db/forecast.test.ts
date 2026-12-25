// Pruebas de la capa DB de previsiones (P5-01): consultas acotadas, una sola
// divisa, deduplicación por occurrence_key y ninguna escritura.
import type { Database } from '@nozbe/watermelondb';
import { fetchForecast, fetchForecastRaw } from '../../src/db/forecast';
import { createTestDatabase } from '../../src/db/testDb';
import { seedDatabase } from '../../src/db/seed';
import { createAccount } from '../../src/db/accounts';
import { createTransfer } from '../../src/db/transfers';
import { createTransaction } from '../../src/db/operations';
import { createRecurringRule } from '../../src/db/recurring';
import type Transaction from '../../src/db/models/Transaction';
import { localDayKey } from '../../src/utils/calendar';

const NOW = new Date(2026, 5, 15, 12, 0).getTime();
const DAY = 24 * 60 * 60 * 1000;

let db: Database;

beforeEach(async () => {
  db = createTestDatabase();
  await seedDatabase(db);
});

describe('fetchForecastRaw', () => {
  it('counts local dates across the autumn clock change', async () => {
    await createTransaction(db, { accountId: 'acc_cash', categoryId: 'cat_food',
      kind: 'expense', amountCents: 50, occurredOn: new Date(2026, 10, 1).getTime() });
    const raw = await fetchForecastRaw(db, ['acc_cash'], new Date(2026, 10, 2, 12).getTime());
    expect(raw.historyDays).toBe(1);
  });

  it('applies transfer legs and fees to balances only', async () => {
    const other = await createAccount(db, { name: 'Savings' });
    await createTransfer(db, { fromAccountId: 'acc_cash', toAccountId: other.id,
      amountCents: 400, feeCents: 15, occurredOn: NOW });
    const single = await fetchForecast(db, ['acc_cash'], NOW, 7);
    expect(single.forecast.endBalanceCents).toBe(single.raw.startBalanceCents - 415);
    const both = await fetchForecast(db, ['acc_cash', other.id], NOW, 7);
    expect(both.forecast.endBalanceCents).toBe(both.raw.startBalanceCents - 15);
    expect(both.forecast.real).toEqual({ incomeCents: 0, expenseCents: 0 });
  });
  it('computes the start balance from history before today and single currency metadata', async () => {
    // Historial hace 45 días exactos (a medianoche): +45000 / −22500.
    await createTransaction(db, {
      accountId: 'acc_cash',
      categoryId: 'cat_salary',
      kind: 'income',
      amountCents: 45000,
      note: 'Salary',
      occurredOn: new Date(2026, 4, 1).getTime(), // 1 may, dentro de los 90 días
    });
    await createTransaction(db, {
      accountId: 'acc_cash',
      categoryId: 'cat_food',
      kind: 'expense',
      amountCents: 22500,
      note: 'Big shop',
      occurredOn: new Date(2026, 4, 1).getTime(),
    });
    const raw = await fetchForecastRaw(db, ['acc_cash'], NOW);
    expect(raw.currency).toBe('USD');
    expect(raw.scale).toBe(2);
    expect(raw.startBalanceCents).toBe(22500);
    expect(raw.historyIncomeCents).toBe(45000);
    expect(raw.historyExpenseCents).toBe(22500);
    // Cobertura real: 1 may medianoche → 15 jun medianoche = 45 días.
    expect(raw.historyDays).toBe(45);
    // Ventana completa: [hoy medianoche, +365 días).
    expect(raw.windowFrom).toBe(new Date(2026, 5, 15).getTime());
  });

  it('deduplicates materialized occurrences and never writes forecasts to the ledger', async () => {
    const tomorrow = new Date(2026, 5, 16, 10, 0).getTime();
    const rule = await createRecurringRule(db, {
      accountId: 'acc_cash',
      categoryId: 'cat_home',
      kind: 'expense',
      amountCents: 300,
      note: 'Gym',
      frequency: 'daily',
      nextRun: tomorrow,
    });
    // La primera ocurrencia ya se materializó: real, no programada.
    await createTransaction(db, {
      accountId: 'acc_cash',
      categoryId: 'cat_home',
      kind: 'expense',
      amountCents: 300,
      note: 'Gym paid',
      occurredOn: tomorrow,
      occurrenceKey: `${rule.id}:${tomorrow}`,
    });
    const before = await db.get<Transaction>('transactions').query().fetchCount();
    const raw = await fetchForecastRaw(db, ['acc_cash'], NOW);
    const after = await db.get<Transaction>('transactions').query().fetchCount();

    expect(after).toBe(before); // sin escrituras: la previsión nunca es ledger
    // Real dentro de la ventana: la ocurrencia cobrada.
    expect(raw.realUpcoming).toHaveLength(1);
    expect(raw.realUpcoming[0]).toMatchObject({ kind: 'expense', amountCents: 300 });
    expect(raw.realUpcoming[0].occurrenceKey).toBe(`${rule.id}:${tomorrow}`);
    // Programada: la misma clave NO se repite (sin doble conteo). En los
    // primeros 30 días la regla diaria tendría 29 ocurrencias; la cobrada no
    // se repite: 28. (raw.scheduled cubre la ventana completa de 365 días.)
    const first30 = raw.scheduled.filter(
      f => f.at >= raw.windowFrom && f.at < new Date(2026, 6, 15).getTime(),
    );
    expect(first30).toHaveLength(28);
    expect(raw.scheduled.every(f => f.occurrenceKey !== `${rule.id}:${tomorrow}`)).toBe(true);
  });

  it('includes postdated real movements and active scheduled rules in the horizon', async () => {
    await createTransaction(db, {
      accountId: 'acc_cash',
      categoryId: 'cat_salary',
      kind: 'income',
      amountCents: 700,
      note: 'Refund',
      occurredOn: NOW + 5 * DAY,
    });
    await createRecurringRule(db, {
      accountId: 'acc_cash',
      categoryId: 'cat_home',
      kind: 'expense',
      amountCents: 300,
      note: 'Gym',
      frequency: 'daily',
      nextRun: new Date(2026, 5, 16, 10, 0).getTime(),
    });
    const raw = await fetchForecastRaw(db, ['acc_cash'], NOW);
    expect(raw.realUpcoming).toHaveLength(1);
    const { forecast } = await fetchForecast(db, ['acc_cash'], NOW, 30);
    // Real: +700; programado: la regla diaria da 29 ocurrencias × 300 = 8700.
    expect(forecast.real).toEqual({ incomeCents: 700, expenseCents: 0 });
    expect(forecast.scheduled.expenseCents).toBe(8700);
    // Estimado: sin historial → 0; solo real + programado sobre el saldo.
    expect(forecast.assumptions.historyDays).toBe(0);
    expect(forecast.estimated.incomeCents).toBe(0);
    expect(forecast.endBalanceCents).toBe(700 - 8700);
  });

  it('builds an exact forecast with history, real and scheduled layers', async () => {
    const histDay = new Date(2026, 4, 1).getTime();
    await createTransaction(db, {
      accountId: 'acc_cash', categoryId: 'cat_salary', kind: 'income',
      amountCents: 45000, occurredOn: histDay,
    });
    await createTransaction(db, {
      accountId: 'acc_cash', categoryId: 'cat_food', kind: 'expense',
      amountCents: 22500, occurredOn: histDay,
    });
    await createRecurringRule(db, {
      accountId: 'acc_cash', categoryId: 'cat_home', kind: 'expense',
      amountCents: 300, note: 'Gym', frequency: 'daily',
      nextRun: new Date(2026, 5, 16, 10, 0).getTime(),
    });
    const { raw, forecast } = await fetchForecast(db, ['acc_cash'], NOW, 30);
    expect(raw.historyDays).toBe(45);
    // 29 ocurrencias diarias × 300 = 8700; media programada 290/día;
    // avg gasto = 22500/45 = 500/día; estimado 210/día.
    expect(forecast.assumptions).toMatchObject({
      avgDailyIncomeCents: 1000,
      avgDailyExpenseCents: 500,
      estimatedExpensePerDayCents: 210,
      estimatedIncomePerDayCents: 1000,
      scheduledCount: 29,
    });
    // 22500 (saldo inicial) + 30000 − 6300 (estimado) − 8700 (programado)
    expect(forecast.endBalanceCents).toBe(37500);
    // Por divisa: USD en todo el alcance; escala 2 al formatear.
    expect(raw.currency).toBe('USD');
  });

  it('rejects scopes mixing currencies instead of mixing money', async () => {
    const eur = await createAccount(db, { name: 'Euro', currency: 'EUR' });
    await expect(fetchForecastRaw(db, ['acc_cash', eur.id], NOW)).rejects.toThrow(
      'Forecast scope mixes currencies',
    );
    // Con el alcance de una sola divisa funciona.
    const raw = await fetchForecastRaw(db, [eur.id], NOW);
    expect(raw.currency).toBe('EUR');
  });

  it('default scope covers all visible accounts of the single currency', async () => {
    const second = await createAccount(db, { name: 'Second', currency: 'USD' });
    await createTransaction(db, {
      accountId: 'acc_cash',
      categoryId: 'cat_food',
      kind: 'expense',
      amountCents: 22500,
      occurredOn: new Date(2026, 4, 1).getTime(),
    });
    await createTransaction(db, {
      accountId: second.id,
      categoryId: 'cat_food',
      kind: 'expense',
      amountCents: 500,
      occurredOn: new Date(2026, 4, 1).getTime(),
    });
    // Alcance vacío = todas las visibles (una divisa USD): historia de ambas.
    const raw = await fetchForecastRaw(db, [], NOW);
    expect(raw.currency).toBe('USD');
    expect(raw.historyExpenseCents).toBe(22500 + 500);
  });

  it('buckets a scheduled occurrence on its local day', async () => {
    const runAt = new Date(2026, 5, 17, 22, 0).getTime();
    await createRecurringRule(db, {
      accountId: 'acc_cash', categoryId: 'cat_home', kind: 'expense',
      amountCents: 900, note: 'Rent', frequency: 'custom',
      intervalCount: 1, intervalUnit: 'month',
      nextRun: runAt,
    });
    const { forecast } = await fetchForecast(db, ['acc_cash'], NOW, 7);
    const day = forecast.days.find(d => localDayKey(d.date) === localDayKey(runAt));
    expect(day?.scheduled.expenseCents).toBe(900);
    expect(forecast.scheduled.expenseCents).toBe(900);
  });
});
