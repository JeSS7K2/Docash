import { describe, expect, it } from '@jest/globals';
import { createTestDatabase } from '../../src/db/testDb';
import { seedDatabase } from '../../src/db/seed';
import { createTransaction, updateTransaction } from '../../src/db/operations';
import { useSettings } from '../../src/state/useSettings';
import type Transaction from '../../src/db/models/Transaction';
import type TransactionFxEdit from '../../src/db/models/TransactionFxEdit';
import type { Database } from '@nozbe/watermelondb';

/**
 * P2-03 · D-01..D-05: captura de divisa/importe original con conversión
 * exacta a la cuenta, edición convertida con confirmación y auditoría
 * atómica, y movimientos ordinarios sin confirmación FX.
 */

const RATE_AT = 1766534400000;

async function seededDb(): Promise<Database> {
  const db = createTestDatabase();
  await seedDatabase(db);
  return db;
}

const eurFx = (originalAmountCents: number, rateNum = 23, rateDen = 25) => ({
  originalAmountCents,
  originalCurrencyCode: 'EUR',
  rateNum,
  rateDen,
  rateAt: RATE_AT,
  rateMethod: 'manual' as const,
});

describe('P2-03 · captura FX', () => {
  it('convierte EUR→USD exactamente y congela el snapshot (D-01/D-03)', async () => {
    const db = await seededDb();
    const tx = await createTransaction(db, {
      accountId: 'acc_cash',
      categoryId: 'cat_food',
      kind: 'expense',
      note: '',
      fx: eurFx(1000),
    });
    expect(tx.amountCents).toBe(920); // 10.00 EUR × 0.92 = 9.20 USD
    expect(tx.amountSigned).toBe(-920);
    // La divisa nativa del movimiento es la de la cuenta (D-01)...
    expect(tx.currencyCode).toBe('USD');
    expect(tx.currencyScale).toBe(2);
    // ...y el original queda congelado como snapshot (D-05).
    expect(tx.originalCurrencyCode).toBe('EUR');
    expect(tx.originalCurrencyScale).toBe(2);
    expect(tx.originalAmountCents).toBe(1000);
    expect(tx.rateNum).toBe(23);
    expect(tx.rateDen).toBe(25);
    expect(tx.rateAt).toBe(RATE_AT);
    expect(tx.rateMethod).toBe('manual');
  });

  it('redondea half-away-from-zero a la escala destino (JPY 0 y KWD 3)', async () => {
    const db = await seededDb();
    // 5 JPY × 1/3 → 1.666.. USD → 166.67 céntimos → 167 (medio punto arriba).
    const jpy = await createTransaction(db, {
      accountId: 'acc_cash',
      categoryId: 'cat_food',
      kind: 'expense',
      fx: { originalAmountCents: 5, originalCurrencyCode: 'JPY', rateNum: 1, rateDen: 3, rateAt: RATE_AT, rateMethod: 'manual' },
    });
    expect(jpy.amountCents).toBe(167);
    expect(jpy.originalCurrencyScale).toBe(0);
    // 1.235 KWD × 3 → 3.705 USD → 370.5 céntimos → 371 (half-away-from-zero).
    const kwd = await createTransaction(db, {
      accountId: 'acc_cash',
      categoryId: 'cat_salary',
      kind: 'income',
      fx: { originalAmountCents: 1235, originalCurrencyCode: 'KWD', rateNum: 3, rateDen: 1, rateAt: RATE_AT, rateMethod: 'manual' },
    });
    expect(kwd.amountCents).toBe(371);
    expect(kwd.amountSigned).toBe(371);
    expect(kwd.originalCurrencyScale).toBe(3);
  });

  it('rechaza captura en la misma divisa, tasas inválidas y doble importe', async () => {
    const db = await seededDb();
    await expect(createTransaction(db, {
      accountId: 'acc_cash', categoryId: 'cat_food', kind: 'expense',
      fx: { originalAmountCents: 1000, originalCurrencyCode: 'USD', rateNum: 1, rateDen: 1, rateAt: RATE_AT, rateMethod: 'manual' },
    })).rejects.toThrow(/same-currency/i);
    await expect(createTransaction(db, {
      accountId: 'acc_cash', categoryId: 'cat_food', kind: 'expense',
      fx: eurFx(1000, 0, 1),
    })).rejects.toThrow(/Invalid rate fraction/);
    await expect(createTransaction(db, {
      accountId: 'acc_cash', categoryId: 'cat_food', kind: 'expense',
      amountCents: 900,
      fx: eurFx(1000),
    })).rejects.toThrow(/derived from the FX snapshot/i);
    expect(await db.get<Transaction>('transactions').query().fetchCount()).toBe(0);
  });

  it('edita un movimiento ordinario sin confirmación FX ni auditoría (regresión)', async () => {
    const db = await seededDb();
    const tx = await createTransaction(db, {
      accountId: 'acc_cash', categoryId: 'cat_food', kind: 'expense', amountCents: 1000,
    });
    const updated = await updateTransaction(db, tx.id, { amountCents: 2500 });
    expect(updated.amountCents).toBe(2500);
    expect(updated.amountSigned).toBe(-2500);
    expect(await db.get<TransactionFxEdit>('transaction_fx_edits').query().fetchCount()).toBe(0);
  });

  it('exige confirmación antes/después al editar un convertido y audita en el mismo batch', async () => {
    const db = await seededDb();
    const tx = await createTransaction(db, {
      accountId: 'acc_cash', categoryId: 'cat_food', kind: 'expense', note: '',
      fx: eurFx(1000),
    });
    // Sin confirmación explícita: rechazado y sin efectos.
    await expect(updateTransaction(db, tx.id, { fx: eurFx(1200) })).rejects.toThrow(/Confirm monetary change/);
    expect((await db.get<Transaction>('transactions').find(tx.id)).amountCents).toBe(920);
    expect(await db.get<TransactionFxEdit>('transaction_fx_edits').query().fetchCount()).toBe(0);

    const updated = await updateTransaction(db, tx.id, {
      categoryId: 'cat_food',
      fx: eurFx(1200),
      confirmMonetaryChange: true,
    });
    expect(updated.amountCents).toBe(1104); // 12.00 EUR × 0.92
    expect(updated.amountSigned).toBe(-1104);
    expect(updated.originalAmountCents).toBe(1200);
    const audits = await db.get<TransactionFxEdit>('transaction_fx_edits').query().fetch();
    expect(audits).toHaveLength(1);
    const audit = audits[0];
    expect(audit.transactionId).toBe(tx.id);
    expect(audit.beforeAmountCents).toBe(920);
    expect(audit.afterAmountCents).toBe(1104);
    expect(audit.beforeOriginalAmountCents).toBe(1000);
    expect(audit.afterOriginalAmountCents).toBe(1200);
    expect(audit.currencyCode).toBe('USD');
    expect(audit.currencyScale).toBe(2);
    expect(audit.rateNum).toBe(23);
    expect(audit.rateDen).toBe(25);
  });

  it('cambiar la tasa exige confirmación aunque el importe original no cambie', async () => {
    const db = await seededDb();
    const tx = await createTransaction(db, {
      accountId: 'acc_cash', categoryId: 'cat_food', kind: 'expense',
      fx: eurFx(1000),
    });
    const updated = await updateTransaction(db, tx.id, {
      fx: eurFx(1000, 1, 1),
      confirmMonetaryChange: true,
    });
    expect(updated.amountCents).toBe(1000);
    expect(updated.rateNum).toBe(1);
    expect(updated.rateDen).toBe(1);
    const audits = await db.get<TransactionFxEdit>('transaction_fx_edits').query().fetch();
    expect(audits).toHaveLength(1);
    expect(audits[0].rateNum).toBe(23); // tasa ANTERIOR en la auditoría
    expect(audits[0].beforeAmountCents).toBe(920);
    expect(audits[0].afterAmountCents).toBe(1000);
  });

  it('editar nota/categoría/fecha no recalcula el snapshot convertido (D-05)', async () => {
    const db = await seededDb();
    const tx = await createTransaction(db, {
      accountId: 'acc_cash', categoryId: 'cat_food', kind: 'expense',
      fx: eurFx(1000),
    });
    const when = new Date(2026, 10, 5, 9).getTime();
    const updated = await updateTransaction(db, tx.id, { note: 'tea', occurredOn: when });
    expect(updated.note).toBe('tea');
    expect(updated.occurredOn).toBe(when);
    expect(updated.amountCents).toBe(920);
    expect(updated.originalAmountCents).toBe(1000);
    expect(updated.rateNum).toBe(23);
    expect(updated.rateAt).toBe(RATE_AT);
    expect(await db.get<TransactionFxEdit>('transaction_fx_edits').query().fetchCount()).toBe(0);
  });

  it('rechaza el atajo directo sobre un convertido y FX sobre un ordinario', async () => {
    const db = await seededDb();
    const converted = await createTransaction(db, {
      accountId: 'acc_cash', categoryId: 'cat_food', kind: 'expense', fx: eurFx(1000),
    });
    await expect(updateTransaction(db, converted.id, { amountCents: 500, confirmMonetaryChange: true }))
      .rejects.toThrow(/original currency/i);
    const ordinary = await createTransaction(db, {
      accountId: 'acc_cash', categoryId: 'cat_food', kind: 'expense', amountCents: 500,
    });
    await expect(updateTransaction(db, ordinary.id, { fx: eurFx(1000), confirmMonetaryChange: true }))
      .rejects.toThrow(/Only converted transactions/);
    expect((await db.get<Transaction>('transactions').find(ordinary.id)).amountCents).toBe(500);
  });

  it('la preferencia de divisa de display no muta el histórico (sin recálculo)', async () => {
    const db = await seededDb();
    const tx = await createTransaction(db, {
      accountId: 'acc_cash', categoryId: 'cat_food', kind: 'expense',
      fx: eurFx(1000),
    });
    const before = { ...tx._raw };
    useSettings.setState({ currency: 'EUR' });
    const after = await db.get<Transaction>('transactions').find(tx.id);
    expect(after.amountCents).toBe(920);
    expect(after.originalAmountCents).toBe(1000);
    expect(after.currencyCode).toBe('USD');
    expect(after.rateNum).toBe(23);
    expect(after._raw).toEqual(before);
    useSettings.setState({ currency: 'USD' });
  });
});
