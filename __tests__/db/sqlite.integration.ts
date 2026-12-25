import { createTestDatabase } from '../../src/db/testDb';
import { seedDatabase } from '../../src/db/seed';
import { createRecurringRule, runDueRecurring } from '../../src/db/recurring';
import { fetchRecentTransactions, getAccountBalance, getPeriodTotals } from '../../src/db/queries';
import type Account from '../../src/db/models/Account';

it('aggregates 100k movements without fetching transaction models for totals', async () => {
  const db = createTestDatabase();
  await seedDatabase(db);
  const account = await db.get<Account>('accounts').find('acc_cash');
  await db.adapter.unsafeExecute({ sqls: [[
    `WITH RECURSIVE seq(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM seq WHERE n<100000)
     INSERT INTO transactions(id, _status, account_id, kind, amount_cents, amount_signed, occurred_on)
     SELECT 'tx'||n, 'synced', 'acc_cash', 'expense', 3, -3, n FROM seq`, [],
  ]] });
  const query = jest.spyOn(db.adapter.underlyingAdapter, 'query');
  expect(await getAccountBalance(db, account)).toBe(account.initialBalance - 300000);
  expect(await getPeriodTotals(db, null)).toEqual({ income: 0, expense: 300000 });
  expect(query).not.toHaveBeenCalled();
  expect(await fetchRecentTransactions(db, null)).toHaveLength(100);
  query.mockRestore();
  jest.spyOn(db.adapter.underlyingAdapter, 'unsafeQueryRaw')
    .mockImplementationOnce((_, callback) => callback({ value: [] }));
  await expect(getAccountBalance(db, account)).rejects.toThrow('Invalid aggregate');
});

it('rolls back inserts if SQLite aborts the rule update and enforces uniqueness on retry', async () => {
  const db = createTestDatabase();
  await seedDatabase(db);
  const now = Date.now();
  const rule = await createRecurringRule(db, {
    accountId: 'acc_cash', categoryId: 'cat_food', kind: 'expense',
    frequency: 'daily', amountCents: 12, nextRun: now,
  });
  await db.adapter.unsafeExecute({ sqls: [[
    "CREATE TRIGGER fail_update BEFORE UPDATE ON recurring_rules BEGIN SELECT RAISE(ABORT, 'test rollback'); END", [],
  ]] });
  const errors = jest.spyOn(console, 'error').mockImplementation(() => {});
  try {
    expect(await runDueRecurring(db, now)).toBe(0);
    expect(rule.nextRun).toBe(now);
    expect(await db.get('transactions').query().fetchCount()).toBe(0);
    await db.adapter.unsafeExecute({ sqls: [['DROP TRIGGER fail_update', []]] });
    expect(await runDueRecurring(db, now)).toBe(1);
    await expect(db.adapter.unsafeExecute({ sqls: [[
      "INSERT INTO transactions(id, occurrence_key) SELECT 'duplicate', occurrence_key FROM transactions", [],
    ]] })).rejects.toThrow(/UNIQUE/);
  } finally {
    errors.mockRestore();
  }
});
