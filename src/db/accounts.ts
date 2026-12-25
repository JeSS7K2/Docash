import { Q, type Database, type Model } from '@nozbe/watermelondb';
import { BASE_CURRENCY } from '../utils/currency';
import { currencyScale, isValidCurrencyCode } from '../utils/fx';
import type Account from './models/Account';
import type Transaction from './models/Transaction';
import type RecurringRule from './models/RecurringRule';
import type TransferRecord from './models/TransferRecord';
import { findRecord } from './records';

export const MAX_ACCOUNT_NAME_LENGTH = 40;
export const ACCOUNT_TYPES = ['bank', 'cash', 'savings', 'credit'] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];
const ICONS: Record<AccountType, string> = {
  bank: 'Briefcase', cash: 'DollarSign', savings: 'Lock', credit: 'CreditCard',
};

export interface CreateAccountInput {
  name: string;
  type?: AccountType;
  icon?: string;
  currency?: string;
  initialBalanceCents?: number;
  sortOrder?: number;
}

function cleanName(name: string): string {
  const trimmed = (name ?? '').trim();
  if (!trimmed) {throw new Error('Account name is required');}
  if (trimmed.length > MAX_ACCOUNT_NAME_LENGTH) {throw new Error(`Account name exceeds ${MAX_ACCOUNT_NAME_LENGTH} chars`);}
  return trimmed;
}

function validateBalance(cents: number): void {
  if (!Number.isSafeInteger(cents)) {throw new Error(`Initial balance must be safe integer cents, got: ${cents}`);}
}

const accountsOf = (db: Database) => db.get<Account>('accounts');

export async function createAccount(db: Database, input: CreateAccountInput): Promise<Account> {
  const name = cleanName(input.name);
  const initialBalance = input.initialBalanceCents ?? 0;
  validateBalance(initialBalance);
  // P2-04 · D-01/D-02: cualquier divisa del registro estático es válida al
  // crear. La escala se congela junto a la divisa; las cuentas existentes
  // nunca se redenominan (updateAccount no toca currency/currencyScale).
  const currency = input.currency ?? BASE_CURRENCY;
  if (!isValidCurrencyCode(currency)) {
    throw new Error(`Unknown account currency: "${currency}"`);
  }
  const icon = input.icon ?? ICONS[input.type ?? 'bank'];
  const now = Date.now();
  return db.write(async () => {
    const count = await accountsOf(db).query().fetchCount();
    return accountsOf(db).create(a => {
      a.name = name;
      a.icon = icon;
      a.currency = currency;
      a.currencyScale = currencyScale(currency);
      a.initialBalance = initialBalance;
      a.isArchived = false;
      a.sortOrder = input.sortOrder ?? count;
      a.createdAt = now;
      a.updatedAt = now;
    });
  });
}

export async function updateAccount(db: Database, id: string, input: { name?: string; type?: AccountType; icon?: string }): Promise<Account> {
  const name = input.name === undefined ? undefined : cleanName(input.name);
  const icon = input.icon ?? (input.type ? ICONS[input.type] : undefined);
  return db.write(async () => {
    const account = await findRecord<Account>(db, 'accounts', id);
    return account.update(a => {
      if (name !== undefined) {a.name = name;}
      if (icon !== undefined) {a.icon = icon;}
      a.updatedAt = Date.now();
    });
  });
}

export const renameAccount = async (db: Database, id: string, name: string) => updateAccount(db, id, { name });

/** Archive and pause all active recurring rules atomically. Repeated archive is a no-op. */
export async function setAccountArchived(db: Database, accountId: string, archived: boolean): Promise<Account> {
  return db.write(async () => {
    const account = await findRecord<Account>(db, 'accounts', accountId);
    if (account.isArchived === archived) {return account;}
    const rules = db.get<RecurringRule>('recurring_rules');
    const activeRules = archived
      ? await rules.query(Q.where('account_id', accountId), Q.where('active', true)).fetch()
      : [];
    if (archived) {
      const activeCount = await accountsOf(db).query(Q.where('is_archived', false)).fetchCount();
      if (activeCount <= 1) {throw new Error('Cannot archive the only active account');}
    }
    const previousAccount = { ...account._raw };
    const previousRules = activeRules.map(rule => ({ model: rule, raw: { ...rule._raw } }));
    const now = Date.now();
    const batch: Model[] = [account.prepareUpdate(a => { a.isArchived = archived; a.updatedAt = now; })];
    batch.push(...activeRules.map(rule => rule.prepareUpdate(r => { r.active = false; r.updatedAt = now; })));
    try {
      await db.batch(batch);
    } catch (error) {
      account._raw = previousAccount;
      previousRules.forEach(({ model, raw }) => { model._raw = raw; });
      throw error;
    }
    return account;
  });
}

/** Destructive deletion is allowed only when no ledger, recurring or transfer reference exists. */
export async function deleteAccount(db: Database, accountId: string): Promise<void> {
  await db.write(async () => {
    const [account] = await accountsOf(db).query(Q.where('id', accountId), Q.take(1)).fetch();
    if (!account) { return; } // deleting an already deleted account is a safe retry
    const txCount = await db.get<Transaction>('transactions').query(Q.where('account_id', accountId)).fetchCount();
    const recurringCount = await db.get<RecurringRule>('recurring_rules').query(Q.where('account_id', accountId)).fetchCount();
    const transfers = await db.get<TransferRecord>('transfers').query(
      Q.or(Q.where('from_account_id', accountId), Q.where('to_account_id', accountId)),
    ).fetchCount();
    if (txCount || recurringCount || transfers) {
      throw new Error(`Cannot delete referenced account (transactions: ${txCount}, recurring: ${recurringCount}, transfers: ${transfers})`);
    }
    const remainingActive = await accountsOf(db).query(Q.where('is_archived', false)).fetchCount();
    if (!account.isArchived && remainingActive <= 1) {throw new Error('Cannot delete the last active account');}
    await db.batch(account.prepareMarkAsDeleted());
  });
}
