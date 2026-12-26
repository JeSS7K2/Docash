/**
 * Acciones que el agente propone y la persona confirma en el chat. La IA solo manda datos:
 * aquí se validan, se describen para la tarjeta y se ejecutan con los writers de siempre.
 * Fuera de alcance a propósito: PIN, biometría, contraseñas, seguridad y borrado de la cuenta.
 */
import { Q, type Database } from '@nozbe/watermelondb';
import type { TranslationKey } from '../i18n';
import { ACCOUNT_TYPES, createAccount, deleteAccount, renameAccount, setAccountArchived, type AccountType } from '../db/accounts';
import { budgetScopeOf, removeBudget, setBudget } from '../db/budgets';
import { canHideCategory, createCategory, hideCategory, restoreCategory } from '../db/categories';
import { createGoal, removeGoal } from '../db/goals';
import { createRecurringRule, deleteRecurringRule, setRecurringRuleActive } from '../db/recurring';
import { createSubscription, deleteSubscription, setSubscriptionStatus, updateSubscription } from '../db/subscriptions';
import { createTransfer, deleteTransfer } from '../db/transfers';
import { createTransaction, deleteTransaction, MAX_AMOUNT_CENTS, MAX_NOTE_LENGTH, updateTransaction } from '../db/operations';
import { findRecord } from '../db/records';
import type Account from '../db/models/Account';
import type Budget from '../db/models/Budget';
import type Category from '../db/models/Category';
import type Goal from '../db/models/Goal';
import type RecurringRule from '../db/models/RecurringRule';
import type Subscription from '../db/models/Subscription';
import type Transaction from '../db/models/Transaction';
import type TransferRecord from '../db/models/TransferRecord';
import { categoryLabel } from '../ui/categoryLabel';
import { formatCents } from '../utils/currency';
import { currencyScale, isValidCurrencyCode } from '../utils/fx';

export const MAX_OPS = 10;

export type AgentOp = { op: string } & Record<string, unknown>;
export interface OpsContext {
  t: (key: TranslationKey, params?: Record<string, string | number>) => string;
  locale: string;
}
export type Undo = () => Promise<unknown>;
export interface PlannedOp {
  text: string;
  /** Borra algo: la tarjeta lo resalta. */
  danger?: boolean;
  /** No se puede deshacer: la tarjeta lo avisa. */
  final?: boolean;
  run: () => Promise<Undo | void>;
}

class Invalid extends Error {}
const fail = (): never => { throw new Invalid('invalid_op'); };

const str = (value: unknown, max = 80): string =>
  typeof value === 'string' && value.trim() && value.trim().length <= max ? value.trim() : fail();
const optional = <T>(value: unknown, read: (value: unknown) => T): T | undefined =>
  (value === undefined || value === null ? undefined : read(value));
const note = (value: unknown): string => (typeof value === 'string' && value.length <= MAX_NOTE_LENGTH ? value.trim() : fail());
const oneOf = <T extends string>(value: unknown, values: readonly T[]): T => (values.includes(value as T) ? value as T : fail());
const currencyCode = (value: unknown): string => (typeof value === 'string' && isValidCurrencyCode(value) ? value : fail());

/** La IA habla en unidades (12.34); la base de datos en la unidad menor de cada divisa. */
export function toMinor(value: unknown, currency: string, allowZero = false): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || (!allowZero && value === 0)) return fail();
  const scaled = value * 10 ** currencyScale(currency);
  const minor = Math.round(scaled);
  return Math.abs(scaled - minor) < 1e-6 && minor <= MAX_AMOUNT_CENTS ? minor : fail();
}

/** `AAAA-MM-DD` al mediodía local: no cambia de día con el huso. */
export function toEpoch(value: unknown): number {
  const match = typeof value === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(value) : null;
  if (!match) return fail();
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(year, month - 1, day, 12);
  return date.getMonth() === month - 1 && date.getDate() === day ? date.getTime() : fail();
}

async function planOp(db: Database, input: AgentOp, { t, locale }: OpsContext): Promise<PlannedOp> {
  const get = <T extends Parameters<typeof findRecord>[2]>(table: string, id: T) => findRecord(db, table, str(id));
  const account = async (id: unknown) => (await get('accounts', id as string)) as Account;
  const category = async (id: unknown) => (await get('categories', id as string)) as Category;
  const money = (cents: number, currency: string) =>
    formatCents(cents, currency, locale === 'es' ? 'es-ES' : 'en-US', currencyScale(currency));
  const day = (epoch: number) => new Date(epoch).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' });
  const say = (key: string, params: Record<string, string | number> = {}) => t(`agent.op.${key}` as TranslationKey, params);
  const name = (item: Category) => categoryLabel(item, t);
  const kindOf = (value: unknown) => oneOf(value, ['expense', 'income'] as const);
  const kindLabel = (kind: string) => say(kind === 'income' ? 'income' : kind === 'transfer' ? 'transfer' : 'expense');
  const movement = async (tx: Transaction) => {
    const owner = await account(tx.accountId);
    const label = tx.categoryId ? name(await category(tx.categoryId)) : kindLabel(tx.kind);
    return [kindLabel(tx.kind), money(tx.amountCents, tx.currencyCode ?? owner.currency), label, owner.name,
      day(tx.occurredOn), tx.note].filter(Boolean).join(' · ');
  };

  switch (input.op) {
    case 'add_movement': {
      const kind = kindOf(input.kind);
      const owner = await account(input.accountId);
      const group = await category(input.categoryId);
      if (owner.isArchived || group.kind !== kind) return fail();
      const amountCents = toMinor(input.amount, owner.currency);
      const occurredOn = optional(input.date, toEpoch) ?? Date.now();
      const text = optional(input.note, note) ?? '';
      return {
        text: say('add', { item: [kindLabel(kind), money(amountCents, owner.currency), name(group), owner.name, day(occurredOn), text].filter(Boolean).join(' · ') }),
        run: async () => {
          const created = await createTransaction(db, { accountId: owner.id, categoryId: group.id, kind, amountCents, note: text, occurredOn });
          return () => deleteTransaction(db, created.id);
        },
      };
    }
    case 'edit_movement': {
      const tx = (await get('transactions', input.id as string)) as Transaction;
      if (tx.kind === 'transfer') return fail();
      const owner = await account(tx.accountId);
      const group = input.categoryId === undefined ? undefined : await category(input.categoryId);
      const amountCents = optional(input.amount, value => toMinor(value, tx.currencyCode ?? owner.currency));
      // Un movimiento convertido solo cambia de importe reconfirmando la tasa en el editor.
      if (amountCents !== undefined && tx.originalCurrencyCode) return fail();
      const occurredOn = optional(input.date, toEpoch);
      const text = optional(input.note, note);
      const changes = [
        amountCents !== undefined && money(amountCents, tx.currencyCode ?? owner.currency),
        group && name(group), occurredOn !== undefined && day(occurredOn), text !== undefined && `“${text}”`,
      ].filter(Boolean).join(' · ');
      if (!changes) return fail();
      const before = { amountCents: tx.originalCurrencyCode ? undefined : tx.amountCents, categoryId: tx.categoryId, note: tx.note, occurredOn: tx.occurredOn };
      return {
        text: say('edit', { item: await movement(tx), changes }),
        run: async () => {
          await updateTransaction(db, tx.id, { amountCents, categoryId: group?.id, note: text, occurredOn });
          return () => updateTransaction(db, tx.id, before);
        },
      };
    }
    case 'delete_movement': {
      const tx = (await get('transactions', input.id as string)) as Transaction;
      if (tx.kind === 'transfer') return fail();
      const fx = tx.originalCurrencyCode ? {
        originalAmountCents: tx.originalAmountCents!, originalCurrencyCode: tx.originalCurrencyCode,
        rateNum: tx.rateNum!, rateDen: tx.rateDen!, rateAt: tx.rateAt!, rateMethod: tx.rateMethod!,
      } : undefined;
      const before = {
        accountId: tx.accountId, categoryId: tx.categoryId!, kind: tx.kind as 'expense' | 'income', note: tx.note,
        occurredOn: tx.occurredOn, occurrenceKey: tx.occurrenceKey || undefined, ...(fx ? { fx } : { amountCents: tx.amountCents }),
      };
      return {
        danger: true,
        text: say('delete', { item: await movement(tx) }),
        run: async () => {
          await deleteTransaction(db, tx.id);
          return () => createTransaction(db, before);
        },
      };
    }
    case 'add_transfer': {
      const from = await account(input.fromAccountId);
      const to = await account(input.toAccountId);
      // Entre divisas hace falta confirmar la tasa: se hace en la pantalla de transferencias.
      if (from.id === to.id || from.currency !== to.currency || from.isArchived || to.isArchived) return fail();
      const amountCents = toMinor(input.amount, from.currency);
      const feeCents = optional(input.fee, value => toMinor(value, from.currency, true)) ?? 0;
      const occurredOn = optional(input.date, toEpoch) ?? Date.now();
      const text = optional(input.note, note) ?? '';
      return {
        text: say('add', { item: [kindLabel('transfer'), money(amountCents, from.currency), `${from.name} → ${to.name}`,
          feeCents ? say('fee', { amount: money(feeCents, from.currency) }) : '', day(occurredOn), text].filter(Boolean).join(' · ') }),
        run: async () => {
          const { groupId } = await createTransfer(db, { fromAccountId: from.id, toAccountId: to.id, amountCents, feeCents, note: text, occurredOn });
          return () => deleteTransfer(db, groupId);
        },
      };
    }
    case 'delete_transfer': {
      const record = (await get('transfers', input.id as string)) as TransferRecord;
      const from = await account(record.fromAccountId);
      const to = await account(record.toAccountId);
      const [leg] = await db.get<Transaction>('transactions').query(Q.where('id', record.fromTxId)).fetch();
      const sameCurrency = from.currency === to.currency;
      return {
        danger: true,
        final: !sameCurrency,
        text: say('delete', { item: [kindLabel('transfer'), money(record.amountCents, from.currency), `${from.name} → ${to.name}`, leg ? day(leg.occurredOn) : ''].filter(Boolean).join(' · ') }),
        run: async () => {
          const before = { fromAccountId: from.id, toAccountId: to.id, amountCents: record.amountCents, feeCents: record.feeCents, note: leg?.note, occurredOn: leg?.occurredOn };
          await deleteTransfer(db, record.id);
          if (sameCurrency) return () => createTransfer(db, before);
        },
      };
    }
    case 'set_budget':
    case 'remove_budget': {
      const group = await category(input.categoryId);
      if (group.kind !== 'expense') return fail();
      const owner = input.accountId === undefined || input.accountId === null ? null : await account(input.accountId);
      const currency = owner?.currency ?? currencyCode(input.currency);
      const scope = { accountId: owner?.id ?? null, currency };
      const stored = await db.get<Budget>('budgets').query(Q.where('category_id', group.id)).fetch();
      const current = stored.find(item => {
        const found = budgetScopeOf(item);
        return scope.accountId ? found.accountId === scope.accountId : !found.accountId && found.currency === currency;
      });
      const before = current && { amountCents: current.amountCents, period: current.period ?? 'monthly' as const, count: current.intervalDays ?? 1, unit: current.intervalUnit ?? 'day' as const };
      const restore = () => (before
        ? setBudget(db, group.id, before.amountCents, before.period, before.count, before.unit, scope)
        : removeBudget(db, group.id, scope));
      const where = [name(group), owner?.name ?? currency].join(' · ');
      if (input.op === 'remove_budget') {
        if (!before) return fail();
        return {
          danger: true,
          text: say('delete', { item: `${say('budget')} · ${where} · ${money(before.amountCents, currency)}` }),
          run: async () => { await removeBudget(db, group.id, scope); return restore; },
        };
      }
      const amountCents = toMinor(input.amount, currency);
      const period = optional(input.period, value => oneOf(value, ['daily', 'weekly', 'monthly'] as const)) ?? before?.period ?? 'monthly';
      return {
        text: say(before ? 'edit' : 'add', {
          item: [say('budget'), where, before ? money(before.amountCents, currency) : money(amountCents, currency)].join(' · ') + (before ? '' : ` · ${say(period)}`),
          changes: `${money(amountCents, currency)} · ${say(period)}`,
        }),
        run: async () => {
          await setBudget(db, group.id, amountCents, period, before?.count ?? 1, before?.unit ?? 'day', scope);
          return restore;
        },
      };
    }
    case 'add_goal': {
      const owner = input.accountId === undefined || input.accountId === null ? null : await account(input.accountId);
      const currency = owner?.currency ?? currencyCode(input.currency);
      const goal = { name: str(input.name, 40), targetCents: toMinor(input.amount, currency), deadline: optional(input.date, toEpoch), accountId: owner?.id, currency };
      return {
        text: say('add', { item: [say('goal'), goal.name, money(goal.targetCents, currency), goal.deadline ? day(goal.deadline) : ''].filter(Boolean).join(' · ') }),
        run: async () => {
          const created = await createGoal(db, goal);
          return () => removeGoal(db, created.id);
        },
      };
    }
    case 'delete_goal': {
      const goal = (await get('goals', input.id as string)) as Goal;
      const currency = goal.currencyCode ?? 'USD';
      const before = { name: goal.name, targetCents: goal.targetCents, deadline: goal.deadline, includeBalance: goal.includeBalance, accountId: goal.accountId, currency };
      return {
        danger: true,
        text: say('delete', { item: [say('goal'), goal.name, money(goal.targetCents, currency)].join(' · ') }),
        run: async () => { await removeGoal(db, goal.id); return () => createGoal(db, before); },
      };
    }
    case 'add_recurring': {
      const kind = kindOf(input.kind);
      const owner = await account(input.accountId);
      const group = await category(input.categoryId);
      if (owner.isArchived || group.kind !== kind) return fail();
      const frequency = oneOf(input.frequency, ['daily', 'weekly', 'monthly'] as const);
      const scheduleDay = optional(input.day, value => {
        const [min, max] = frequency === 'weekly' ? [0, 6] : [1, 31];
        return Number.isInteger(value) && (value as number) >= min && (value as number) <= max ? value as number : fail();
      });
      const rule = { accountId: owner.id, categoryId: group.id, kind, amountCents: toMinor(input.amount, owner.currency), frequency, scheduleDay, note: optional(input.note, note) };
      return {
        text: say('add', { item: [say('recurring'), kindLabel(kind), money(rule.amountCents, owner.currency), name(group), owner.name, say(frequency), rule.note ?? ''].filter(Boolean).join(' · ') }),
        run: async () => {
          const created = await createRecurringRule(db, rule);
          return () => deleteRecurringRule(db, created.id);
        },
      };
    }
    case 'set_recurring_active':
    case 'delete_recurring': {
      const rule = (await get('recurring_rules', input.id as string)) as RecurringRule;
      const owner = await account(rule.accountId);
      const item = [say('recurring'), money(rule.amountCents, owner.currency), name(await category(rule.categoryId)), owner.name, rule.note,
        say(rule.active ? 'active' : 'paused')].filter(Boolean).join(' · ');
      if (input.op === 'set_recurring_active') {
        const active = typeof input.active === 'boolean' && input.active !== rule.active ? input.active : fail();
        return {
          text: say(active ? 'resume' : 'pause', { item }),
          run: async () => {
            await setRecurringRuleActive(db, rule.id, active);
            return () => setRecurringRuleActive(db, rule.id, !active);
          },
        };
      }
      const before = {
        accountId: rule.accountId, categoryId: rule.categoryId, kind: rule.kind, amountCents: rule.amountCents, frequency: rule.frequency,
        scheduleDay: rule.scheduleDay, intervalCount: rule.intervalCount, intervalUnit: rule.intervalUnit, note: rule.note, nextRun: rule.nextRun,
      };
      const active = rule.active;
      return {
        danger: true,
        text: say('delete', { item }),
        run: async () => {
          await deleteRecurringRule(db, rule.id);
          return async () => {
            const restored = await createRecurringRule(db, before);
            if (!active) await setRecurringRuleActive(db, restored.id, false);
          };
        },
      };
    }
    case 'add_account': {
      const account_ = {
        name: str(input.name, 40),
        type: oneOf<AccountType>(input.type ?? 'bank', ACCOUNT_TYPES),
        currency: currencyCode(input.currency),
      };
      const initialBalanceCents = optional(input.balance, value => toMinor(value, account_.currency, true)) ?? 0;
      return {
        text: say('add', { item: [say('account'), account_.name, account_.currency, money(initialBalanceCents, account_.currency)].join(' · ') }),
        run: async () => {
          const created = await createAccount(db, { ...account_, initialBalanceCents });
          return () => deleteAccount(db, created.id);
        },
      };
    }
    case 'rename_account': {
      const owner = await account(input.id);
      const next = str(input.name, 40);
      const previous = owner.name;
      return {
        text: say('edit', { item: `${say('account')} · ${previous}`, changes: next }),
        run: async () => { await renameAccount(db, owner.id, next); return () => renameAccount(db, owner.id, previous); },
      };
    }
    case 'archive_account': {
      const owner = await account(input.id);
      const archived = typeof input.archived === 'boolean' && input.archived !== owner.isArchived ? input.archived : fail();
      return {
        danger: archived,
        text: say(archived ? 'archive' : 'restore', { item: `${say('account')} · ${owner.name}` }),
        run: async () => { await setAccountArchived(db, owner.id, archived); return () => setAccountArchived(db, owner.id, !archived); },
      };
    }
    case 'delete_account': {
      const owner = await account(input.id);
      const before = { name: owner.name, icon: owner.icon, currency: owner.currency, initialBalanceCents: owner.initialBalance, sortOrder: owner.sortOrder };
      return {
        danger: true,
        text: say('delete', { item: `${say('account')} · ${owner.name}` }),
        // Solo cuentas sin movimientos: lo impone deleteAccount.
        run: async () => { await deleteAccount(db, owner.id); return () => createAccount(db, before); },
      };
    }
    case 'add_category': {
      const kind = kindOf(input.kind);
      const label = str(input.name, 40);
      return {
        text: say('add', { item: [say('category'), label, kindLabel(kind)].join(' · ') }),
        run: async () => {
          const created = await createCategory(db, { name: label, icon: 'Tag', kind });
          return () => hideCategory(db, created.id);
        },
      };
    }
    case 'hide_category': {
      const group = await category(input.id);
      if (!canHideCategory(group.id)) return fail();
      return {
        danger: true,
        text: say('hide', { item: `${say('category')} · ${name(group)}` }),
        run: async () => {
          const budgets = await hideCategory(db, group.id);
          return () => restoreCategory(db, group.id, budgets);
        },
      };
    }
    case 'add_subscription': {
      const currency = currencyCode(input.currency);
      const subscription = {
        name: str(input.name, 40), amountCents: toMinor(input.amount, currency), currencyCode: currency,
        frequency: oneOf(input.frequency, ['daily', 'weekly', 'monthly'] as const),
        categoryId: input.categoryId === undefined ? undefined : (await category(input.categoryId)).id,
        nextCharge: optional(input.date, toEpoch),
      };
      return {
        text: say('add', { item: [say('subscription'), subscription.name, money(subscription.amountCents, currency), say(subscription.frequency)].join(' · ') }),
        run: async () => {
          const created = await createSubscription(db, subscription);
          return () => deleteSubscription(db, created.id);
        },
      };
    }
    case 'edit_subscription':
    case 'set_subscription_status':
    case 'delete_subscription': {
      const sub = (await get('subscriptions', input.id as string)) as Subscription;
      const item = [say('subscription'), sub.name, money(sub.amountCents, sub.currencyCode), say(sub.status)].join(' · ');
      if (input.op === 'set_subscription_status') {
        const status = oneOf(input.status, ['active', 'paused', 'cancelled'] as const);
        const previous = sub.status;
        if (status === previous) return fail();
        return {
          danger: status === 'cancelled',
          text: say('edit', { item, changes: say(status) }),
          run: async () => { await setSubscriptionStatus(db, sub.id, status); return () => setSubscriptionStatus(db, sub.id, previous); },
        };
      }
      if (input.op === 'edit_subscription') {
        const amountCents = optional(input.amount, value => toMinor(value, sub.currencyCode));
        const label = optional(input.name, value => str(value, 40));
        if (amountCents === undefined && label === undefined) return fail();
        const before = { name: sub.name, amountCents: sub.amountCents };
        return {
          text: say('edit', { item, changes: [label, amountCents !== undefined && money(amountCents, sub.currencyCode)].filter(Boolean).join(' · ') }),
          run: async () => {
            await updateSubscription(db, sub.id, { name: label, amountCents });
            return () => updateSubscription(db, sub.id, before);
          },
        };
      }
      return {
        danger: true,
        // Su historial de cobros se borra con ella.
        final: true,
        text: say('delete', { item }),
        run: () => deleteSubscription(db, sub.id),
      };
    }
    default:
      return fail();
  }
}

/** Todo o nada: con una sola operación inválida no hay tarjeta. */
export async function planOps(db: Database, ops: unknown, context: OpsContext): Promise<PlannedOp[] | null> {
  if (!Array.isArray(ops) || !ops.length || ops.length > MAX_OPS) return null;
  try {
    const planned: PlannedOp[] = [];
    for (const op of ops) {
      if (!op || typeof op !== 'object') return null;
      planned.push(await planOp(db, op as AgentOp, context));
    }
    return planned;
  } catch (error) {
    console.warn('[assistant] ops', error);
    return null;
  }
}

async function undoAll(undos: Undo[]): Promise<void> {
  for (const undo of [...undos].reverse()) await undo();
}

/**
 * Ejecuta lo confirmado. Cada writer es atómico; si una operación falla se revierten las anteriores.
 * Devuelve cómo deshacerlo, o nada si alguna parte no tiene vuelta atrás.
 */
export async function runOps(planned: PlannedOp[]): Promise<Undo | undefined> {
  const undos: Undo[] = [];
  try {
    for (const item of planned) {
      const undo = await item.run();
      if (undo) undos.push(undo);
    }
  } catch (error) {
    await undoAll(undos).catch(cause => console.warn('[assistant] rollback', cause));
    throw error;
  }
  return undos.length === planned.length ? () => undoAll(undos) : undefined;
}
