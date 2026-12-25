import { findRecord } from '../../src/db/records';
import type { Database } from '@nozbe/watermelondb';
import { createAccount, deleteAccount, renameAccount, setAccountArchived, updateAccount } from '../../src/db/accounts';
import { getAccountBalance } from '../../src/db/queries';
import { createRecurringRule, runDueRecurring, setRecurringRuleActive } from '../../src/db/recurring';
import { createTransaction } from '../../src/db/operations';
import { createTestDatabase } from '../../src/db/testDb';
import { seedDatabase } from '../../src/db/seed';
import type RecurringRule from '../../src/db/models/RecurringRule';
import type Account from '../../src/db/models/Account';
import { createTransfer } from '../../src/db/transfers';

let db: Database;
beforeEach(async () => { db = createTestDatabase(); await seedDatabase(db); });

describe('account lifecycle', () => {
  it('archives with balance and history intact, pauses active recurring rules, and retry is harmless', async () => {
    const account = await createAccount(db, { name: 'Checking', initialBalanceCents: 25000 });
    await createTransaction(db, { accountId: account.id, categoryId: 'cat_salary', kind: 'income', amountCents: 5000 });
    const rule = await createRecurringRule(db, { accountId: account.id, categoryId: 'cat_food', kind: 'expense', amountCents: 1000, frequency: 'monthly' });
    const before = await getAccountBalance(db, account);

    await setAccountArchived(db, account.id, true);
    await setAccountArchived(db, account.id, true);

    const archived = await db.get<Account>('accounts').find(account.id);
    const freshRule = await db.get<RecurringRule>('recurring_rules').find(rule.id);
    expect(archived.isArchived).toBe(true);
    expect(await getAccountBalance(db, archived)).toBe(before);
    expect(await db.get('transactions').query().fetchCount()).toBe(1);
    expect(freshRule.active).toBe(false);
    await setAccountArchived(db, account.id, false);
    expect((await db.get<RecurringRule>('recurring_rules').find(rule.id)).active).toBe(false);
  });

  it('rejects archiving the only active account and supports account edits/types', async () => {
    const account = await db.get<Account>('accounts').find('acc_cash');
    await expect(setAccountArchived(db, account.id, true)).rejects.toThrow('only active account');
    const updated = await updateAccount(db, account.id, { name: '  Everyday  ', type: 'cash' });
    expect(updated.name).toBe('Everyday');
    expect(updated.icon).toBe('DollarSign');
  });

  it('keeps the last active account when another account is archived', async () => {
    const archived = await createAccount(db, { name: 'Archived' });
    await setAccountArchived(db, archived.id, true);

    await expect(deleteAccount(db, 'acc_cash')).rejects.toThrow('last active account');
    await expect(db.get('accounts').find('acc_cash')).resolves.toBeDefined();
  });

  it('rejects recurring rules and transactions for archived accounts without partial writes', async () => {
    const archived = await createAccount(db, { name: 'Archived input' });
    await setAccountArchived(db, archived.id, true);
    const transactionsBefore = await db.get('transactions').query().fetchCount();
    const recurringBefore = await db.get('recurring_rules').query().fetchCount();

    await expect(createRecurringRule(db, {
      accountId: archived.id,
      categoryId: 'cat_food',
      kind: 'expense',
      amountCents: 100,
      frequency: 'monthly',
    })).rejects.toThrow('archived account');
    await expect(createTransaction(db, {
      accountId: archived.id,
      categoryId: 'cat_food',
      kind: 'expense',
      amountCents: 100,
    })).rejects.toThrow('archived account');

    expect(await db.get('transactions').query().fetchCount()).toBe(transactionsBefore);
    expect(await db.get('recurring_rules').query().fetchCount()).toBe(recurringBefore);
  });

  it('rejects transfers with an archived source or destination without partial writes', async () => {
    const archived = await createAccount(db, { name: 'Archived transfer endpoint' });
    await setAccountArchived(db, archived.id, true);
    const transactionsBefore = await db.get('transactions').query().fetchCount();
    const transfersBefore = await db.get('transfers').query().fetchCount();

    await expect(createTransfer(db, {
      fromAccountId: archived.id,
      toAccountId: 'acc_cash',
      amountCents: 500,
    })).rejects.toThrow('archived account');
    await expect(createTransfer(db, {
      fromAccountId: 'acc_cash',
      toAccountId: archived.id,
      amountCents: 500,
    })).rejects.toThrow('archived account');

    expect(await db.get('transactions').query().fetchCount()).toBe(transactionsBefore);
    expect(await db.get('transfers').query().fetchCount()).toBe(transfersBefore);
  });

  it('rejects deletion of accounts with ledger, recurring, or transfer references', async () => {
    const ledgerAccount = await createAccount(db, { name: 'Ledger' });
    await createTransaction(db, { accountId: ledgerAccount.id, categoryId: 'cat_food', kind: 'expense', amountCents: 100 });
    await expect(deleteAccount(db, ledgerAccount.id)).rejects.toThrow('transactions: 1');

    const recurringAccount = await createAccount(db, { name: 'Recurring' });
    await createRecurringRule(db, { accountId: recurringAccount.id, categoryId: 'cat_food', kind: 'expense', amountCents: 100, frequency: 'monthly' });
    await expect(deleteAccount(db, recurringAccount.id)).rejects.toThrow('recurring: 1');

    const transferA = await createAccount(db, { name: 'Transfer A' });
    const transferB = await createAccount(db, { name: 'Transfer B' });
    await createTransfer(db, { fromAccountId: transferA.id, toAccountId: transferB.id, amountCents: 500 });
    await expect(deleteAccount(db, transferA.id)).rejects.toThrow('transfers: 1');

    const empty = await createAccount(db, { name: 'Empty' });
    await deleteAccount(db, empty.id);
    await deleteAccount(db, empty.id);
    await expect(findRecord(db, 'accounts', empty.id)).rejects.toThrow();
  });

  it('restores cached account and recurring state when the archive batch fails, then retries cleanly', async () => {
    const account = await createAccount(db, { name: 'Failure case' });
    const rule = await createRecurringRule(db, { accountId: account.id, categoryId: 'cat_food', kind: 'expense', amountCents: 100, frequency: 'monthly' });
    const batch = jest.spyOn(db.adapter, 'batch').mockRejectedValueOnce(new Error('injected batch failure'));
    await expect(setAccountArchived(db, account.id, true)).rejects.toThrow('injected batch failure');
    expect((await db.get<Account>('accounts').find(account.id)).isArchived).toBe(false);
    expect((await db.get<RecurringRule>('recurring_rules').find(rule.id)).active).toBe(true);
    batch.mockRestore();
    await setAccountArchived(db, account.id, true);
    expect((await db.get<Account>('accounts').find(account.id)).isArchived).toBe(true);
    expect((await db.get<RecurringRule>('recurring_rules').find(rule.id)).active).toBe(false);
  });

  it('validates safe integer cents and freezes the account currency scale (P2-04)', async () => {
    await expect(createAccount(db, { name: 'Fractional', initialBalanceCents: 1.5 })).rejects.toThrow('safe integer cents');
    await expect(createAccount(db, { name: 'Bad', currency: 'XYZ' })).rejects.toThrow(/Unknown account currency/);
    const eur = await createAccount(db, { name: 'Euro', currency: 'EUR', initialBalanceCents: 100 });
    expect(eur.currency).toBe('EUR');
    expect(eur.currencyScale).toBe(2);
    const renamed = await renameAccount(db, eur.id, 'Euro wallet');
    // Sin redenominación: renombrar nunca toca la divisa congelada (D-01).
    expect(renamed.currency).toBe('EUR');
    expect(renamed.currencyScale).toBe(2);
    const jpy = await createAccount(db, { name: 'Yen', currency: 'JPY' });
    expect(jpy.currencyScale).toBe(0);
  });

  it('requires an active account to resume a rule and skips overdue occurrences on resume', async () => {
    const account = await createAccount(db, { name: 'Bills' });
    const now = Date.now();
    const rule = await createRecurringRule(db, {
      accountId: account.id,
      categoryId: 'cat_food',
      kind: 'expense',
      amountCents: 1000,
      frequency: 'daily',
      nextRun: now - 3 * 24 * 60 * 60 * 1000,
    });
    await setAccountArchived(db, account.id, true);
    await expect(setRecurringRuleActive(db, rule.id, true, now)).rejects.toThrow('archived account');
    await setAccountArchived(db, account.id, false);
    const resumed = await setRecurringRuleActive(db, rule.id, true, now);
    expect(resumed.nextRun).toBeGreaterThan(now);
    expect(await runDueRecurring(db, now)).toBe(0);
    expect(await db.get('transactions').query().fetchCount()).toBe(0);
  });
});
