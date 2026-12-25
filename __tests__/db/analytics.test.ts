import type { Database } from '@nozbe/watermelondb';
import { createAccount, setAccountArchived } from '../../src/db/accounts';
import {
  fetchCategoryTotalsByCurrency,
  fetchPeriodComparison,
  fetchPeriodTotalsByCurrency,
} from '../../src/db/analytics';
import { createTransaction } from '../../src/db/operations';
import { seedDatabase } from '../../src/db/seed';
import { createTestDatabase } from '../../src/db/testDb';
import { createTransfer } from '../../src/db/transfers';

let db: Database;

const NOW = new Date(2026, 11, 24, 12, 0, 0).getTime();
const CURRENT = { from: new Date(2026, 11, 1).getTime(), to: new Date(2027, 0, 1).getTime() };

beforeEach(async () => {
  db = createTestDatabase();
  await seedDatabase(db);
});

const seed = (amountCents: number, occurredOn: number, accountId = 'acc_cash', categoryId = 'cat_food') =>
  createTransaction(db, { accountId, categoryId, kind: 'expense', amountCents, occurredOn });

describe('fetchPeriodTotalsByCurrency', () => {
  it('groups totals by currency and never mixes them', async () => {
    const euro = await createAccount(db, { name: 'Euro wallet', currency: 'EUR' });
    await seed(1000, new Date(2026, 11, 10).getTime());
    await createTransaction(db, {
      accountId: 'acc_cash',
      categoryId: 'cat_salary',
      kind: 'income',
      amountCents: 2000,
      occurredOn: new Date(2026, 11, 5).getTime(),
    });
    await seed(500, new Date(2026, 11, 15).getTime(), euro.id);

    const totals = await fetchPeriodTotalsByCurrency(db, CURRENT);
    expect(totals).toHaveLength(2);
    const usd = totals.find(t => t.currency === 'USD')!;
    const eur = totals.find(t => t.currency === 'EUR')!;
    expect(usd).toEqual({ currency: 'USD', scale: 2, income: 2000, expense: 1000 });
    expect(eur).toEqual({ currency: 'EUR', scale: 2, income: 0, expense: 500 });
  });

  it('is half-open: includes the range start, excludes the end', async () => {
    await seed(700, CURRENT.from); // 1 de diciembre 00:00 incluida
    await seed(300, CURRENT.to); // 1 de enero 00:00 excluida
    const totals = await fetchPeriodTotalsByCurrency(db, CURRENT);
    expect(totals[0]).toMatchObject({ currency: 'USD', expense: 700 });
  });

  it('ignores transfers and archived accounts', async () => {
    const bank = await createAccount(db, { name: 'Bank' });
    await createTransfer(db, {
      fromAccountId: 'acc_cash',
      toAccountId: bank.id,
      amountCents: 300,
      occurredOn: new Date(2026, 11, 8).getTime(),
    });
    const archived = await createAccount(db, { name: 'Old' });
    await seed(9000, new Date(2026, 11, 9).getTime(), archived.id);
    await setAccountArchived(db, archived.id, true);

    const totals = await fetchPeriodTotalsByCurrency(db, CURRENT);
    expect(totals).toHaveLength(1);
    expect(totals[0]).toMatchObject({ currency: 'USD', income: 0, expense: 0 });
  });

  it('is deterministic across repeated calls', async () => {
    await seed(1234, new Date(2026, 11, 3).getTime());
    const first = await fetchPeriodTotalsByCurrency(db, CURRENT);
    const second = await fetchPeriodTotalsByCurrency(db, CURRENT);
    expect(second).toEqual(first);
  });
});

describe('fetchCategoryTotalsByCurrency', () => {
  it('returns one expense slice group per currency, sorted', async () => {
    const euro = await createAccount(db, { name: 'Euro wallet', currency: 'EUR' });
    await seed(1000, new Date(2026, 11, 10).getTime(), 'acc_cash', 'cat_food');
    await seed(400, new Date(2026, 11, 11).getTime(), 'acc_cash', 'cat_transport');
    await seed(250, new Date(2026, 11, 12).getTime(), euro.id, 'cat_food');
    await seed(100, new Date(2026, 11, 12).getTime(), euro.id, 'cat_food');

    const groups = await fetchCategoryTotalsByCurrency(db, CURRENT);
    expect(groups.map(g => g.currency)).toEqual(['EUR', 'USD']);

    const eur = groups.find(g => g.currency === 'EUR')!;
    expect(eur.slices).toEqual([
      { categoryId: 'cat_food', name: 'Food', color: '#FF7043', totalCents: 350 },
    ]);

    const usd = groups.find(g => g.currency === 'USD')!;
    expect(usd.slices.map(s => s.categoryId)).toEqual(['cat_food', 'cat_transport']);
    expect(usd.slices[0].totalCents).toBe(1000);
  });

  it('sums the same category across accounts of one currency', async () => {
    const bank = await createAccount(db, { name: 'Bank' });
    await seed(600, new Date(2026, 11, 10).getTime(), 'acc_cash', 'cat_food');
    await seed(250, new Date(2026, 11, 10).getTime(), bank.id, 'cat_food');
    const groups = await fetchCategoryTotalsByCurrency(db, CURRENT);
    expect(groups).toHaveLength(1);
    expect(groups[0].slices[0]).toMatchObject({ categoryId: 'cat_food', totalCents: 850 });
  });
});

describe('fetchPeriodComparison', () => {
  it('compares against the previous month with bps deltas', async () => {
    await createTransaction(db, {
      accountId: 'acc_cash',
      categoryId: 'cat_salary',
      kind: 'income',
      amountCents: 2000,
      occurredOn: new Date(2026, 11, 5).getTime(),
    });
    await createTransaction(db, {
      accountId: 'acc_cash',
      categoryId: 'cat_salary',
      kind: 'income',
      amountCents: 999,
      occurredOn: new Date(2026, 10, 20).getTime(),
    });
    await seed(500, new Date(2026, 10, 21).getTime());

    const comparison = await fetchPeriodComparison(db, {
      period: 'month',
      anchorMs: NOW,
      accountIds: null,
    });
    expect(comparison.currentRange).toEqual(CURRENT);
    expect(comparison.previousRange).toEqual({
      from: new Date(2026, 10, 1).getTime(),
      to: new Date(2026, 11, 1).getTime(),
    });
    expect(comparison.current).toEqual([
      { currency: 'USD', scale: 2, income: 2000, expense: 0 },
    ]);
    expect(comparison.previous).toEqual([
      { currency: 'USD', scale: 2, income: 999, expense: 500 },
    ]);
    const delta = comparison.deltas[0];
    expect(delta.incomeDeltaBps).toBe(Math.round(((2000 - 999) * 10000) / 999));
    // Gasto actual 0 contra base 500: bps negativos exactos, no null.
    expect(delta.expenseDeltaBps).toBe(-10000);
  });

  it('yields null deltas when the previous period has no data', async () => {
    await seed(400, new Date(2026, 11, 2).getTime());
    const comparison = await fetchPeriodComparison(db, { period: 'month', anchorMs: NOW });
    expect(comparison.deltas[0].incomeDeltaBps).toBeNull();
    expect(comparison.deltas[0].expenseDeltaBps).toBeNull();
  });
});
