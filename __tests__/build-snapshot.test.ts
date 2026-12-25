import { describe, expect, it } from '@jest/globals';
import type { Database } from '@nozbe/watermelondb';
import { createAccount } from '../src/db/accounts';
import { createTransaction } from '../src/db/operations';
import { createTransfer } from '../src/db/transfers';
import { seedDatabase } from '../src/db/seed';
import { createTestDatabase } from '../src/db/testDb';
import { allAccountsIdForCurrency } from '../src/state/accountSelection';
import { buildWidgetSnapshot } from '../src/widgets/build-snapshot';
import { setBudget } from '../src/db/budgets';
import { createGoal } from '../src/db/goals';
import { formatWidgetBalance } from '../src/state/widgetData';

describe('buildWidgetSnapshot account scope', () => {
  it('uses native JPY units and excludes unrelated USD plans and spending', async () => {
    const db = createTestDatabase();
    await seedDatabase(db);
    const yen = await createAccount(db, { name: 'Yen', currency: 'JPY', initialBalanceCents: 500 });
    await setBudget(db, 'cat_food', 1000);
    await setBudget(db, 'cat_food', 300, 'monthly', 1, 'day', { currency: 'JPY', accountId: yen.id });
    await createGoal(db, { name: 'USD goal', targetCents: 100 });
    for (const accountId of [yen.id, 'acc_cash']) {
      await createTransaction(db, { accountId, categoryId: 'cat_food', kind: 'expense', amountCents: 50 });
    }
    const snapshot = await buildWidgetSnapshot(db, false, yen.id);
    expect(snapshot.currency).toBe('JPY');
    expect(formatWidgetBalance(snapshot)).toContain('450');
    expect(snapshot.goals).toEqual([]);
    expect(snapshot.budgets).toMatchObject([{ spentCents: 50, limitCents: 300 }]);
  });
  it('keeps consolidated balance and flow to active accounts in the selected currency', async () => {
    const db: Database = createTestDatabase();
    await seedDatabase(db);
    const usd = await createAccount(db, { name: 'USD bank', initialBalanceCents: 3000 });
    const eur = await createAccount(db, { name: 'Euro', initialBalanceCents: 9000 });
    await db.write(async () => {
      await eur.update(row => { row.currency = 'EUR'; });
    });
    const when = new Date(2026, 11, 24, 12).getTime();
    await createTransaction(db, { accountId: 'acc_cash', categoryId: 'cat_salary', kind: 'income', amountCents: 500, occurredOn: when });
    await createTransaction(db, { accountId: usd.id, categoryId: 'cat_salary', kind: 'income', amountCents: 700, occurredOn: when });
    await createTransaction(db, { accountId: eur.id, categoryId: 'cat_salary', kind: 'income', amountCents: 1900, occurredOn: when });
    await createTransfer(db, { fromAccountId: 'acc_cash', toAccountId: usd.id, amountCents: 400, feeCents: 50, occurredOn: when });

    const snapshot = await buildWidgetSnapshot(db, false, allAccountsIdForCurrency('USD'));
    expect(snapshot.balanceCents).toBe(4150);
    expect(snapshot.flow.at(-1)?.incomeCents).toBe(1200);
  });

  it('rejects a consolidated balance whose sum is not a safe integer', async () => {
    const db: Database = createTestDatabase();
    await seedDatabase(db);
    await createAccount(db, { name: 'Max', initialBalanceCents: Number.MAX_SAFE_INTEGER });
    await createAccount(db, { name: 'One', initialBalanceCents: 1 });

    await expect(buildWidgetSnapshot(db, false, allAccountsIdForCurrency('USD'))).rejects.toThrow('Unsafe cents sum');
  });
});
