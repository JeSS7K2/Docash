import type { Database } from '@nozbe/watermelondb';
import { createAccount } from '../../src/db/accounts';
import {
  fetchTransactionsInRange,
  getAccountBalance,
  getBudgetSpentCents,
  getPeriodTotals,
  getScopedSignedTotal,
  getSignedTotal,
  fetchRecentTransactions,
  getCategorySpentInRange,
  getDailyFlowTransactions,
  getPieInRange,
  getPieMonth,
} from '../../src/db/queries';
import { createTransaction } from '../../src/db/operations';
import { seedDatabase } from '../../src/db/seed';
import { createTestDatabase } from '../../src/db/testDb';
import { createTransfer } from '../../src/db/transfers';
import type Category from '../../src/db/models/Category';
import type Account from '../../src/db/models/Account';
import { dateKeyFromEpoch, monthKeyFromEpoch } from '../../src/utils/currency';
import { buildDailyFlow } from '../../src/utils/flow';

let db: Database;

const NOW = new Date(2026, 11, 24, 12, 0, 0).getTime();
const DAY = 86400000;

beforeEach(async () => {
  db = createTestDatabase();
  await seedDatabase(db);
});

describe('SQL aggregation functions', () => {
  it('isolates period totals, recent rows, and daily flow by selected account', async () => {
    const bank = await createAccount(db, { name: 'Bank' });
    await createTransaction(db, { accountId: 'acc_cash', categoryId: 'cat_food', kind: 'expense', amountCents: 400, occurredOn: NOW });
    await createTransaction(db, { accountId: bank.id, categoryId: 'cat_food', kind: 'expense', amountCents: 900, occurredOn: NOW });
    const range = { from: new Date(2026, 11, 1).getTime(), to: new Date(2027, 0, 1).getTime() };
    expect(await getPeriodTotals(db, range, 'acc_cash')).toEqual({ income: 0, expense: 400 });
    expect((await fetchRecentTransactions(db, range, bank.id)).map(tx => tx.accountId)).toEqual([bank.id]);
    expect(await getDailyFlowTransactions(db, '1W', NOW, 'acc_cash')).toEqual([
      { occurredOn: new Date(NOW).setHours(0, 0, 0, 0), amountCents: 400, kind: 'expense' },
    ]);
  });

  it('aggregates only the requested same-currency account set', async () => {
    const bank = await createAccount(db, { name: 'Bank' });
    await db.write(async () => {
      const account = await db.get<Account>('accounts').find(bank.id);
      await account.update(row => { row.currency = 'EUR'; });
    });
    await createTransaction(db, { accountId: 'acc_cash', categoryId: 'cat_salary', kind: 'income', amountCents: 1200, occurredOn: NOW });
    await createTransaction(db, { accountId: bank.id, categoryId: 'cat_salary', kind: 'income', amountCents: 9900, occurredOn: NOW });
    const range = { from: new Date(2026, 11, 1).getTime(), to: new Date(2027, 0, 1).getTime() };
    expect(await getPeriodTotals(db, range, ['acc_cash'])).toEqual({ income: 1200, expense: 0 });
    expect((await fetchRecentTransactions(db, range, ['acc_cash'])).map(row => row.accountId)).toEqual(['acc_cash']);
    expect(await getDailyFlowTransactions(db, '1W', NOW, ['acc_cash'])).toEqual([
      { occurredOn: new Date(NOW).setHours(0, 0, 0, 0), amountCents: 1200, kind: 'income' },
    ]);
  });

  it('getAccountBalance includes initial balance and all signed movements', async () => {
    const account = await createAccount(db, {
      name: 'Wallet',
      initialBalanceCents: 10000,
    });
    expect(await getAccountBalance(db, account)).toBe(10000);

    await createTransaction(db, {
      accountId: account.id,
      categoryId: 'cat_salary',
      kind: 'income',
      amountCents: 50000,
      occurredOn: NOW,
    });
    await createTransaction(db, {
      accountId: account.id,
      categoryId: 'cat_food',
      kind: 'expense',
      amountCents: 1234,
      occurredOn: NOW,
    });
    expect(await getAccountBalance(db, account)).toBe(58766);

    const fresh = await createAccount(db, { name: 'Empty' });
    expect(await getAccountBalance(db, fresh)).toBe(0);
  });

  it('getCategorySpentInRange filters by category, kind and range', async () => {
    await createTransaction(db, {
      accountId: 'acc_cash',
      categoryId: 'cat_food',
      kind: 'expense',
      amountCents: 1000,
      occurredOn: new Date(2026, 11, 2, 10).getTime(),
    });
    await createTransaction(db, {
      accountId: 'acc_cash',
      categoryId: 'cat_food',
      kind: 'expense',
      amountCents: 2000,
      occurredOn: new Date(2026, 11, 20, 10).getTime(),
    });
    await createTransaction(db, {
      accountId: 'acc_cash',
      categoryId: 'cat_food',
      kind: 'expense',
      amountCents: 700,
      occurredOn: new Date(2026, 10, 20, 10).getTime(),
    });
    await createTransaction(db, {
      accountId: 'acc_cash',
      categoryId: 'cat_transport',
      kind: 'expense',
      amountCents: 500,
      occurredOn: new Date(2026, 11, 20, 10).getTime(),
    });
    await createTransaction(db, {
      accountId: 'acc_cash',
      categoryId: 'cat_salary',
      kind: 'income',
      amountCents: 99999,
      occurredOn: new Date(2026, 11, 20, 10).getTime(),
    });

    const december = {
      from: new Date(2026, 11, 1).getTime(),
      to: new Date(2027, 0, 1).getTime(),
    };
    expect(await getCategorySpentInRange(db, 'cat_food', december)).toBe(3000);
    expect(await getCategorySpentInRange(db, 'cat_food', null)).toBe(3700);
    expect(await getCategorySpentInRange(db, 'cat_food', {
      from: new Date(2027, 0, 1).getTime(),
      to: new Date(2027, 1, 1).getTime(),
    })).toBe(0);
    expect(await getCategorySpentInRange(db, 'cat_transport', december)).toBe(500);
  });

  it('getPieMonth/getPieInRange group expenses by category and support account filter', async () => {
    const bank = await createAccount(db, { name: 'Bank' });
    const dec20 = new Date(2026, 11, 20, 9).getTime();
    const dec24 = new Date(2026, 11, 24, 9).getTime();
    const nov20 = new Date(2026, 10, 20, 9).getTime();
    await createTransaction(db, {
      accountId: 'acc_cash', categoryId: 'cat_food', kind: 'expense', amountCents: 1000, occurredOn: dec20,
    });
    await createTransaction(db, {
      accountId: 'acc_cash', categoryId: 'cat_food', kind: 'expense', amountCents: 2000, occurredOn: dec24,
    });
    await createTransaction(db, {
      accountId: 'acc_cash', categoryId: 'cat_transport', kind: 'expense', amountCents: 500, occurredOn: dec24,
    });
    await createTransaction(db, {
      accountId: 'acc_cash', categoryId: 'cat_food', kind: 'expense', amountCents: 700, occurredOn: nov20,
    });
    await createTransaction(db, {
      accountId: bank.id, categoryId: 'cat_bills', kind: 'expense', amountCents: 3000, occurredOn: dec24,
    });
    // Ingreso y transferencia no deben entrar en el pie de gastos
    await createTransaction(db, {
      accountId: 'acc_cash', categoryId: 'cat_salary', kind: 'income', amountCents: 500000, occurredOn: dec24,
    });
    await createTransfer(db, {
      fromAccountId: 'acc_cash', toAccountId: bank.id, amountCents: 4000, occurredOn: dec24,
    });

    const month = monthKeyFromEpoch(dec20);
    const slices = await getPieMonth(db, month, 'acc_cash');
    expect(slices.map(s => [s.categoryId, s.totalCents])).toEqual([
      ['cat_food', 3000],
      ['cat_transport', 500],
    ]);
    const food = slices.find(s => s.categoryId === 'cat_food');
    expect(food?.name).toBe('Food');
    expect(food?.color).toBe('#FF7043');

    const bankSlices = await getPieMonth(db, month, bank.id);
    expect(bankSlices.map(s => [s.categoryId, s.totalCents])).toEqual([['cat_bills', 3000]]);
    expect(await getPieMonth(db, month, 'no_account')).toEqual([]);

    const decRange = {
      from: new Date(2026, 11, 1).getTime(),
      to: new Date(2027, 0, 1).getTime(),
    };
    expect((await getPieInRange(db, decRange)).map(s => [s.categoryId, s.totalCents])).toEqual([
      ['cat_bills', 3000],
      ['cat_food', 3000],
      ['cat_transport', 500],
    ]);
    expect((await getPieInRange(db, null)).map(s => [s.categoryId, s.totalCents])).toEqual([
      ['cat_food', 3700],
      ['cat_bills', 3000],
      ['cat_transport', 500],
    ]);
    expect((await getPieInRange(db, null, bank.id)).map(s => [s.categoryId, s.totalCents])).toEqual([
      ['cat_bills', 3000],
    ]);
  });

  it('uses half-open bounds, excludes soft deletes and groups same-day entries', async () => {
    const add = (at: number) => createTransaction(db, {
      accountId: 'acc_cash', categoryId: 'cat_food', kind: 'expense', amountCents: 7, occurredOn: at,
    });
    await add(NOW);
    await add(NOW + 1);
    await add(NOW + 2);
    const deleted = await add(NOW);
    await db.write(() => deleted.markAsDeleted());
    const range = { from: NOW, to: NOW + 2 };
    expect(await getPeriodTotals(db, range)).toEqual({ income: 0, expense: 14 });
    expect(await getSignedTotal(db, range)).toBe(-14);
    expect(await fetchRecentTransactions(db, range)).toHaveLength(2);
    expect(await getCategorySpentInRange(db, 'cat_food', range)).toBe(14);
    expect(await getDailyFlowTransactions(db, '1W', NOW)).toEqual([
      { occurredOn: new Date(2026, 11, 24).getTime(), kind: 'expense', amountCents: 21 },
    ]);
  });

  it('scopes budget spend and signed totals to one currency/account without transfer legs (P2-05 · D-11)', async () => {
    const eur = await createAccount(db, { name: 'Euro', currency: 'EUR' });
    const bank = await createAccount(db, { name: 'Bank' });
    await createTransaction(db, { accountId: 'acc_cash', categoryId: 'cat_food', kind: 'expense', amountCents: 2000, occurredOn: NOW });
    await createTransaction(db, { accountId: eur.id, categoryId: 'cat_food', kind: 'expense', amountCents: 2500, occurredOn: NOW });
    await createTransfer(db, { fromAccountId: 'acc_cash', toAccountId: bank.id, amountCents: 5000, occurredOn: NOW });
    const range = { from: new Date(2026, 11, 1).getTime(), to: new Date(2027, 0, 1).getTime() };

    // El gasto del presupuesto solo suma su divisa contable; con cuenta, solo
    // su cuenta; sin rango, todo el historial. Sin sumas nominales.
    expect(await getBudgetSpentCents(db, 'cat_food', range, 'USD')).toBe(2000);
    expect(await getBudgetSpentCents(db, 'cat_food', range, 'USD', 'acc_cash')).toBe(2000);
    expect(await getBudgetSpentCents(db, 'cat_food', range, 'USD', bank.id)).toBe(0);
    expect(await getBudgetSpentCents(db, 'cat_food', range, 'EUR')).toBe(2500);
    expect(await getBudgetSpentCents(db, 'cat_food', range, 'EUR', 'acc_cash')).toBe(0);
    expect(await getBudgetSpentCents(db, 'cat_food', null, 'USD')).toBe(2000);

    // El total firmado excluye las patas de transferencia: sin la
    // transferencia interna, el consolidado USD solo refleja el gasto.
    expect(await getScopedSignedTotal(db, range, 'USD')).toBe(-2000);
    expect(await getScopedSignedTotal(db, range, 'EUR')).toBe(-2500);
    expect(await getScopedSignedTotal(db, range, 'USD', bank.id)).toBe(0);
  });

  it('keeps totals for a deleted category with fallback name/color', async () => {
    let customId = '';
    await db.write(async () => {
      const category = db.get<Category>('categories').prepareCreate(c => {
        c.name = 'Temp';
        c.icon = 'x';
        c.color = '#123456';
        c.kind = 'expense';
        c.sortOrder = 99;
        c.isSystem = false;
      });
      (category as unknown as { _raw: { id: string } })._raw.id = 'cat_temp_custom';
      await db.batch(category);
      customId = category.id;
    });
    await createTransaction(db, {
      accountId: 'acc_cash', categoryId: customId, kind: 'expense', amountCents: 450, occurredOn: NOW,
    });
    await db.write(async () => {
      const cat = await db.get<Category>('categories').find(customId);
      await cat.destroyPermanently();
    });
    const slices = await getPieMonth(db, monthKeyFromEpoch(NOW));
    expect(slices).toEqual([
      { categoryId: customId, name: customId, color: '#BDBDBD', totalCents: 450 },
    ]);
  });

  it('getDailyFlowTransactions matches buildDailyFlow over raw transactions', async () => {
    const bank = await createAccount(db, { name: 'Bank' });
    const today = new Date(2026, 11, 24, 10).getTime();
    const yesterday = today - DAY;
    await createTransaction(db, {
      accountId: 'acc_cash', categoryId: 'cat_salary', kind: 'income', amountCents: 100000, occurredOn: today,
    });
    await createTransaction(db, {
      accountId: 'acc_cash', categoryId: 'cat_food', kind: 'expense', amountCents: 1500, occurredOn: today,
    });
    await createTransaction(db, {
      accountId: 'acc_cash', categoryId: 'cat_food', kind: 'expense', amountCents: 2500, occurredOn: yesterday,
    });
    await createTransaction(db, {
      accountId: 'acc_cash', categoryId: 'cat_food', kind: 'expense', amountCents: 900, occurredOn: today - 10 * DAY,
    });
    await createTransfer(db, {
      fromAccountId: 'acc_cash', toAccountId: bank.id, amountCents: 5000, occurredOn: today,
    });

    const all = await fetchTransactionsInRange(db, null);
    const rawLike = all.map(tx => ({
      occurredOn: tx.occurredOn,
      amountCents: tx.amountCents,
      kind: tx.kind,
    }));

    for (const range of ['1W', '1M', '1Y'] as const) {
      const aggregated = await getDailyFlowTransactions(db, range, NOW);
      expect(aggregated.length).toBeLessThanOrEqual(6);
      const fromAggregated = buildDailyFlow(range, aggregated, 'en', NOW);
      const fromRaw = buildDailyFlow(range, rawLike, 'en', NOW);
      expect(fromAggregated).toEqual(fromRaw);
    }

    const week = await getDailyFlowTransactions(db, '1W', NOW);
    const todayKey = dateKeyFromEpoch(today);
    expect(week.find(row => dateKeyFromEpoch(row.occurredOn) === todayKey && row.kind === 'income')?.amountCents).toBe(100000);
    expect(week.find(row => dateKeyFromEpoch(row.occurredOn) === todayKey && row.kind === 'expense')?.amountCents).toBe(1500);
    expect(week.some(row => dateKeyFromEpoch(row.occurredOn) === dateKeyFromEpoch(today - 10 * DAY))).toBe(false);
    expect(week.every(row => row.kind === 'income' || row.kind === 'expense')).toBe(true);
  });
});
