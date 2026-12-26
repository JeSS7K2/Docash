/** Lo que el agente puede consultar. Se calcula en el dispositivo: la IA no escribe consultas. */
import { Q, type Database } from '@nozbe/watermelondb';
import type { TranslationKey } from '../i18n';
import { getBudgetProgressCents, budgetScopeOf } from '../db/budgets';
import { getGoalProgressCents } from '../db/goals';
import { getAccountBalance } from '../db/queries';
import type Account from '../db/models/Account';
import type Budget from '../db/models/Budget';
import type Category from '../db/models/Category';
import type Goal from '../db/models/Goal';
import type RecurringRule from '../db/models/RecurringRule';
import type Subscription from '../db/models/Subscription';
import type Transaction from '../db/models/Transaction';
import { categoryLabel } from '../ui/categoryLabel';
import { dateKeyFromEpoch, formatCents } from '../utils/currency';
import { currencyScale } from '../utils/fx';
import { loadThreads } from './agentStore';
import { buildReport, type ReportCardData } from './agentReport';

/** Tope de lo que acompaña a un turno (el Worker rechaza más). */
export const MAX_DATA_CHARS = 8_000;
const MAX_ROWS = 40;

type Translate = (key: TranslationKey) => string;
export type ResultCard =
  | ReportCardData
  | { type: 'movements'; rows: string[] }
  | { type: 'bars'; rows: Array<{ label: string; value: string; share: number }> };

const units = (cents: number, currency: string) => cents / 10 ** currencyScale(currency);
const all = <T>(db: Database, table: string, ...where: Q.Clause[]) =>
  db.get(table).query(...where).fetch() as unknown as Promise<T[]>;

/** Quita filas del final de la lista más larga hasta caber. */
export function fit(data: Record<string, unknown>, max = MAX_DATA_CHARS): string {
  const copy = Object.fromEntries(Object.entries(data).map(([key, value]) => [key, Array.isArray(value) ? [...value] : value]));
  let text = JSON.stringify(copy);
  while (text.length > max) {
    const longest = Object.values(copy).filter(Array.isArray).sort((a, b) => b.length - a.length)[0];
    if (!longest?.length) return '{"truncated":true}';
    longest.pop();
    copy.truncated = true;
    text = JSON.stringify(copy);
  }
  return text;
}

/** Los nombres e identificadores que la IA necesita para proponer operaciones. */
export async function appContext(db: Database, t: Translate, now = Date.now()): Promise<Record<string, unknown>> {
  const [accounts, categories] = await Promise.all([
    all<Account>(db, 'accounts', Q.sortBy('sort_order', Q.asc)),
    all<Category>(db, 'categories', Q.sortBy('sort_order', Q.asc)),
  ]);
  return {
    today: dateKeyFromEpoch(now),
    accounts: accounts.slice(0, 30).map(item => ({ id: item.id, name: item.name, currency: item.currency, ...(item.isArchived ? { archived: true } : {}) })),
    categories: categories.filter(item => !item.isHidden).slice(0, 60).map(item => ({ id: item.id, name: categoryLabel(item, t), kind: item.kind })),
  };
}

const dateKey = (value: unknown): string | null => (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null);
const text = (value: unknown): string => (typeof value === 'string' ? value.trim().toLowerCase().slice(0, 80) : '');

export async function runQuery(
  db: Database,
  input: unknown,
  { t, locale, profile, now = Date.now() }: { t: Translate; locale: string; profile: string; now?: number },
): Promise<{ data: Record<string, unknown>; card?: ResultCard } | null> {
  if (!input || typeof input !== 'object') return null;
  const query = input as Record<string, unknown>;
  const money = (cents: number, currency: string) =>
    formatCents(cents, currency, locale === 'es' ? 'es-ES' : 'en-US', currencyScale(currency));
  const [accounts, categories] = await Promise.all([all<Account>(db, 'accounts'), all<Category>(db, 'categories')]);
  const accountById = new Map(accounts.map(item => [item.id, item]));
  const nameOf = (id?: string) => {
    const found = categories.find(item => item.id === id);
    return found ? categoryLabel(found, t) : '';
  };
  const currencyOf = (tx: Transaction) => tx.currencyCode ?? accountById.get(tx.accountId)?.currency ?? 'USD';

  const movements = async () => {
    const where: Q.Clause[] = [];
    const from = dateKey(query.from);
    const to = dateKey(query.to);
    if (from) where.push(Q.where('date_key', Q.gte(from)));
    if (to) where.push(Q.where('date_key', Q.lte(to)));
    if (typeof query.accountId === 'string') where.push(Q.where('account_id', query.accountId));
    if (typeof query.categoryId === 'string') where.push(Q.where('category_id', query.categoryId));
    const found = await all<Transaction>(db, 'transactions', ...where, Q.sortBy('occurred_on', Q.desc));
    const search = text(query.text);
    return search ? found.filter(tx => `${tx.note} ${nameOf(tx.categoryId)}`.toLowerCase().includes(search)) : found;
  };

  switch (query.kind) {
    case 'report':
      return buildReport(db, query, { t, locale, now });
    case 'movements': {
      const found = await movements();
      const limit = Number.isInteger(query.limit) ? Math.min(Math.max(query.limit as number, 1), MAX_ROWS) : 20;
      const shown = found.slice(0, limit);
      return {
        data: {
          total: found.length,
          movements: shown.map(tx => ({
            id: tx.transferGroupId || tx.id, kind: tx.kind, amount: units(tx.amountCents, currencyOf(tx)), currency: currencyOf(tx),
            date: tx.dateKey, accountId: tx.accountId, ...(tx.categoryId ? { categoryId: tx.categoryId, category: nameOf(tx.categoryId) } : {}),
            ...(tx.note ? { note: tx.note } : {}),
          })),
        },
        card: shown.length ? { type: 'movements', rows: shown.slice(0, 10).map(tx => [tx.dateKey, money(tx.amountSigned, currencyOf(tx)),
          nameOf(tx.categoryId), tx.note].filter(Boolean).join(' · ')) } : undefined,
      };
    }
    case 'summary': {
      // Las transferencias no son gasto ni ingreso, y las divisas no se suman entre sí.
      const totals = new Map<string, { kind: string; currency: string; categoryId: string; cents: number }>();
      for (const tx of await movements()) {
        if (tx.kind === 'transfer') continue;
        const key = `${tx.kind}|${currencyOf(tx)}|${tx.categoryId}`;
        const item = totals.get(key) ?? { kind: tx.kind, currency: currencyOf(tx), categoryId: tx.categoryId ?? '', cents: 0 };
        item.cents += tx.amountCents;
        totals.set(key, item);
      }
      const rows = [...totals.values()].sort((a, b) => b.cents - a.cents);
      const expenses = rows.filter(item => item.kind === 'expense' && item.currency === rows.find(row => row.kind === 'expense')?.currency).slice(0, 8);
      return {
        data: { totals: rows.slice(0, MAX_ROWS).map(item => ({ kind: item.kind, category: nameOf(item.categoryId), categoryId: item.categoryId, currency: item.currency, amount: units(item.cents, item.currency) })) },
        card: expenses.length ? { type: 'bars', rows: expenses.map(item => ({ label: nameOf(item.categoryId), value: money(item.cents, item.currency), share: item.cents / expenses[0].cents })) } : undefined,
      };
    }
    case 'overview': {
      const [budgets, goals, recurring, subscriptions] = await Promise.all([
        all<Budget>(db, 'budgets'), all<Goal>(db, 'goals'), all<RecurringRule>(db, 'recurring_rules'), all<Subscription>(db, 'subscriptions'),
      ]);
      return {
        data: {
          balances: await Promise.all(accounts.filter(item => !item.isArchived).map(async item =>
            ({ accountId: item.id, name: item.name, currency: item.currency, balance: units(await getAccountBalance(db, item), item.currency) }))),
          budgets: await Promise.all(budgets.map(async item => {
            const { accountId, currency } = budgetScopeOf(item);
            return { categoryId: item.categoryId, category: nameOf(item.categoryId), accountId, currency, period: item.period ?? 'monthly',
              limit: units(item.amountCents, currency), spent: units(await getBudgetProgressCents(db, item, now), currency) };
          })),
          goals: await Promise.all(goals.map(async item => {
            const currency = item.currencyCode ?? 'USD';
            return { id: item.id, name: item.name, currency, target: units(item.targetCents, currency), saved: units(await getGoalProgressCents(db, item), currency),
              ...(item.deadline ? { deadline: dateKeyFromEpoch(item.deadline) } : {}) };
          })),
          recurring: recurring.map(item => {
            const currency = accountById.get(item.accountId)?.currency ?? 'USD';
            return { id: item.id, kind: item.kind, amount: units(item.amountCents, currency), currency, category: nameOf(item.categoryId),
              accountId: item.accountId, frequency: item.frequency, active: item.active, next: dateKeyFromEpoch(item.nextRun), ...(item.note ? { note: item.note } : {}) };
          }),
          subscriptions: subscriptions.map(item => ({ id: item.id, name: item.name, amount: units(item.amountCents, item.currencyCode),
            currency: item.currencyCode, frequency: item.frequency, status: item.status, next: dateKeyFromEpoch(item.nextCharge) })),
        },
      };
    }
    case 'conversations': {
      const search = text(query.text);
      if (!search) return null;
      const matches = (await loadThreads(db, profile)).flatMap(thread => thread.messages
        .filter(message => message.content.toLowerCase().includes(search))
        .map(message => ({ conversation: thread.title, role: message.role, text: message.content.slice(0, 300) })));
      return { data: { matches: matches.slice(-15) } };
    }
    default:
      return null;
  }
}
