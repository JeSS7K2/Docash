import type { Database } from '@nozbe/watermelondb';
import {
  createRecurringRule,
  deleteRecurringRule,
  runDueRecurring,
} from '../../src/db/recurring';
import { seedDatabase } from '../../src/db/seed';
import { createTestDatabase } from '../../src/db/testDb';
import type RecurringRule from '../../src/db/models/RecurringRule';
import type Transaction from '../../src/db/models/Transaction';

let db: Database;

beforeEach(async () => {
  db = createTestDatabase();
  await seedDatabase(db);
});

const countTx = () => db.get<Transaction>('transactions').query().fetchCount();
const dayMs = 24 * 60 * 60 * 1000;

describe('recurring engine', () => {
  it('creates catch-up transactions and advances next_run', async () => {
    const now = new Date(2026, 0, 15, 12).getTime();
    await createRecurringRule(db, {
      accountId: 'acc_cash',
      categoryId: 'cat_food',
      kind: 'expense',
      amountCents: 500,
      frequency: 'daily',
      nextRun: now - 3 * dayMs,
    });

    const created = await runDueRecurring(db, now);
    // -3d, -2d, -1d, 0d (<= now) = 4
    expect(created).toBe(4);
    await expect(countTx()).resolves.toBe(4);

    const rule = (await db.get<RecurringRule>('recurring_rules').query().fetch())[0];
    expect(rule.nextRun).toBeGreaterThan(now);
  });

  it('does nothing when no rule is due', async () => {
    await createRecurringRule(db, {
      accountId: 'acc_cash',
      categoryId: 'cat_food',
      kind: 'expense',
      amountCents: 500,
      frequency: 'monthly',
      nextRun: Date.now() + dayMs,
    });
    await expect(runDueRecurring(db)).resolves.toBe(0);
    await expect(countTx()).resolves.toBe(0);
  });

  it('deletes a rule', async () => {
    const rule = await createRecurringRule(db, {
      accountId: 'acc_cash',
      categoryId: 'cat_food',
      kind: 'expense',
      amountCents: 500,
      frequency: 'monthly',
    });
    await deleteRecurringRule(db, rule.id);
    await expect(db.get('recurring_rules').query().fetchCount()).resolves.toBe(0);
  });

  it('stamps a deterministic occurrence_key per generated transaction', async () => {
    const now = new Date(2026, 0, 15, 12).getTime();
    const nextRun = now - 2 * dayMs;
    const rule = await createRecurringRule(db, {
      accountId: 'acc_cash',
      categoryId: 'cat_food',
      kind: 'expense',
      amountCents: 500,
      frequency: 'daily',
      nextRun,
    });
    await expect(runDueRecurring(db, now)).resolves.toBe(3);
    const txs = await db.get<Transaction>('transactions').query().fetch();
    const keys = txs.map(t => t.occurrenceKey).sort();
    const expected = [nextRun, nextRun + dayMs, nextRun + 2 * dayMs]
      .map(runAt => `${rule.id}:${runAt}`)
      .sort();
    expect(keys).toEqual(expected);
  });

  it('is idempotent when run twice for the same pending occurrences', async () => {
    const now = new Date(2026, 0, 15, 12).getTime();
    await createRecurringRule(db, {
      accountId: 'acc_cash',
      categoryId: 'cat_food',
      kind: 'expense',
      amountCents: 500,
      frequency: 'daily',
      nextRun: now - 2 * dayMs,
    });
    await expect(runDueRecurring(db, now)).resolves.toBe(3);
    const ruleAfter = (await db.get<RecurringRule>('recurring_rules').query().fetch())[0];
    const nextRunAfter = ruleAfter.nextRun;

    await expect(runDueRecurring(db, now)).resolves.toBe(0);
    await expect(countTx()).resolves.toBe(3);
    const ruleAgain = (await db.get<RecurringRule>('recurring_rules').query().fetch())[0];
    expect(ruleAgain.nextRun).toBe(nextRunAfter);
  });

  it('rolls back and does not duplicate when the batch fails mid-run', async () => {
    const now = new Date(2026, 0, 15, 12).getTime();
    await createRecurringRule(db, {
      accountId: 'acc_cash',
      categoryId: 'cat_food',
      kind: 'expense',
      amountCents: 500,
      frequency: 'daily',
      nextRun: now - 2 * dayMs,
    });
    const ruleBefore = (await db.get<RecurringRule>('recurring_rules').query().fetch())[0];
    const nextRunBefore = ruleBefore.nextRun;
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

    const batchSpy = jest.spyOn(db.adapter, 'batch').mockRejectedValueOnce(new Error('boom'));
    await expect(runDueRecurring(db, now)).resolves.toBe(0);
    batchSpy.mockRestore();

    await expect(countTx()).resolves.toBe(0);
    const ruleAfterFail = (await db.get<RecurringRule>('recurring_rules').query().fetch())[0];
    expect(ruleAfterFail.nextRun).toBe(nextRunBefore);

    await expect(runDueRecurring(db, now)).resolves.toBe(3);
    await expect(countTx()).resolves.toBe(3);
    errorSpy.mockRestore();
  });

  it('serializes concurrent writers and catches up in batches of at most 60', async () => {
    const now = new Date(2026, 0, 30, 12).getTime();
    const rule = await createRecurringRule(db, {
      accountId: 'acc_cash', categoryId: 'cat_food', kind: 'expense',
      amountCents: 500, frequency: 'daily', nextRun: now - 61 * dayMs,
    });
    expect(await runDueRecurring(db, now)).toBe(60);
    expect(rule.nextRun).toBe(now - dayMs);
    const runs = await Promise.all([runDueRecurring(db, now), runDueRecurring(db, now)]);
    expect(runs.sort()).toEqual([0, 2]);
    const rows = await db.get<Transaction>('transactions').query().fetch();
    expect(rows).toHaveLength(62);
    expect(new Set(rows.map(row => row.occurrenceKey)).size).toBe(62);
  });

  it('isolates an invalid rule without blocking valid rules', async () => {
    const now = new Date(2026, 0, 15, 12).getTime();
    await createRecurringRule(db, {
      accountId: 'acc_cash',
      categoryId: 'cat_salary',
      kind: 'expense', // categoría de ingreso: inválida para expense
      amountCents: 500,
      frequency: 'daily',
      nextRun: now,
    });
    await createRecurringRule(db, {
      accountId: 'acc_cash',
      categoryId: 'cat_food',
      kind: 'expense',
      amountCents: 700,
      frequency: 'daily',
      nextRun: now,
    });
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    await expect(runDueRecurring(db, now)).resolves.toBe(1);
    errorSpy.mockRestore();

    await expect(countTx()).resolves.toBe(1);
    const rules = await db.get<RecurringRule>('recurring_rules').query().fetch();
    const invalid = rules.find(r => r.categoryId === 'cat_salary');
    const valid = rules.find(r => r.categoryId === 'cat_food');
    expect(invalid?.nextRun).toBe(now);
    expect(valid?.nextRun).toBeGreaterThan(now);
  });
});
