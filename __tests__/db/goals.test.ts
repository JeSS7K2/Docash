import { createTestDatabase } from '../../src/db/testDb';
import { seedDatabase } from '../../src/db/seed';
import { createGoal, getGoalProgressCents, getGoals, removeGoal } from '../../src/db/goals';
import { createTransaction } from '../../src/db/operations';
import { createAccount } from '../../src/db/accounts';
import { createTransfer } from '../../src/db/transfers';
import { saveManualRate, clearFxRateCache } from '../../src/services/fxRates';

const DAY = 24 * 60 * 60 * 1000;

describe('goal progress', () => {
  it('counts the whole balance only when includeBalance is on', async () => {
    const db = createTestDatabase();
    await seedDatabase(db);

    // Ingreso previo a la creación del objetivo (saldo ya existente).
    await createTransaction(db, {
      accountId: 'acc_cash',
      categoryId: 'cat_salary',
      kind: 'income',
      amountCents: 50000,
      occurredOn: Date.now() - 7 * DAY,
    });

    const plain = await createGoal(db, { name: 'Plain', targetCents: 100000 });
    const counting = await createGoal(db, {
      name: 'Counting',
      targetCents: 100000,
      includeBalance: true,
    });

    expect(await getGoalProgressCents(db, plain)).toBe(0);
    expect(await getGoalProgressCents(db, counting)).toBe(50000);
    // El legado sin alcance es el consolidado USD (D-11).
    expect(plain.currencyCode).toBe('USD');
    expect(plain.accountId).toBe(null);
  });

  it('never counts an internal transfer as income (D-11), even across currencies', async () => {
    const db = createTestDatabase();
    await seedDatabase(db);
    const eur = await createAccount(db, { name: 'Euro', currency: 'EUR' });
    // includeBalance = 0 hace que la pata +920 EUR quede dentro de la ventana
    // del progreso: aun así no cuenta (transferencia interna, no ingreso).
    const goal = await createGoal(db, { name: 'Trip', targetCents: 100000, includeBalance: true });
    await createTransfer(db, {
      fromAccountId: 'acc_cash',
      toAccountId: eur.id,
      amountCents: 1000,
      fx: { rateNum: 23, rateDen: 25, rateAt: Date.now(), rateMethod: 'manual' },
      occurredOn: Date.now(),
    });
    expect(await getGoalProgressCents(db, goal)).toBe(0);
  });

  it('account scope only counts that account; consolidated only its currency', async () => {
    const db = createTestDatabase();
    await seedDatabase(db);
    const eur = await createAccount(db, { name: 'Euro', currency: 'EUR' });
    const cashGoal = await createGoal(db, { name: 'Cash', targetCents: 100000 });
    const eurGoal = await createGoal(db, { name: 'Euro', targetCents: 100000, accountId: eur.id });
    const consolidatedUsd = await createGoal(db, { name: 'USD all', targetCents: 100000 });
    const consolidatedEur = await createGoal(db, { name: 'EUR all', targetCents: 100000, currency: 'EUR' });

    await createTransaction(db, { accountId: 'acc_cash', categoryId: 'cat_salary', kind: 'income', amountCents: 60000, occurredOn: Date.now() });
    await createTransaction(db, { accountId: eur.id, categoryId: 'cat_salary', kind: 'income', amountCents: 40000, occurredOn: Date.now() });

    expect(await getGoalProgressCents(db, cashGoal)).toBe(60000);
    expect(await getGoalProgressCents(db, eurGoal)).toBe(40000);
    // Cada consolidado suma una sola divisa: sin sumas nominales (D-11).
    expect(await getGoalProgressCents(db, consolidatedUsd)).toBe(60000);
    expect(await getGoalProgressCents(db, consolidatedEur)).toBe(40000);
    expect(eurGoal.currencyCode).toBe('EUR');
  });

  it('progress is stable when the FX rate changes: accounting currency is never recomputed (D-11)', async () => {
    const db = createTestDatabase();
    await seedDatabase(db);
    const eur = await createAccount(db, { name: 'Euro', currency: 'EUR' });
    const goal = await createGoal(db, { name: 'Euro', targetCents: 100000, accountId: eur.id });
    await createTransaction(db, { accountId: eur.id, categoryId: 'cat_salary', kind: 'income', amountCents: 40000, occurredOn: Date.now() });

    const before = await getGoalProgressCents(db, goal);
    expect(before).toBe(40000);
    // Cualquier cambio de tasa en caché (o de divisa de presentación) no
    // recalcula el progreso: vive en la divisa contable EUR.
    saveManualRate('USD', 'EUR', '1.5', Date.now());
    expect(await getGoalProgressCents(db, goal)).toBe(before);
    saveManualRate('USD', 'EUR', '0.8', Date.now() + DAY);
    expect(await getGoalProgressCents(db, goal)).toBe(before);
    clearFxRateCache();
    expect(await getGoalProgressCents(db, goal)).toBe(before);
  });

  it('removes a goal', async () => {
    const db = createTestDatabase();
    await seedDatabase(db);
    const goal = await createGoal(db, { name: 'Trip', targetCents: 100000 });
    await removeGoal(db, goal.id);
    await expect(getGoals(db)).resolves.toHaveLength(0);
  });
});
