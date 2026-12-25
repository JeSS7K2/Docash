import { Q, type Database } from '@nozbe/watermelondb';
import type Budget from './models/Budget';
import type Account from './models/Account';
import { getBudgetSpentCents } from './queries';
import { budgetWindow, type BudgetPeriod, type IntervalUnit } from '../utils/schedule';
import { isValidCurrencyCode } from '../utils/fx';
import { findRecord } from './records';

export const DEFAULT_BUDGET_PERIOD: BudgetPeriod = 'monthly';

/** Divisa contable efectiva de una fila: el legado NULL es el consolidado USD (D-11). */
export const LEGACY_BUDGET_CURRENCY = 'USD';

export interface BudgetScope {
  /** Cuenta concreta; null/undefined = consolidado por divisa. */
  accountId?: string | null;
  /**
   * Divisa contable congelada del presupuesto. Para cuenta concreta se ignora:
   * se congela la divisa de la cuenta al crear (D-11).
   */
  currency: string;
}

/** Alcance de una fila de presupuesto leída de la BD. */
export function budgetScopeOf(budget: Budget): BudgetScope {
  return { accountId: budget.accountId ?? null, currency: budget.currencyCode ?? LEGACY_BUDGET_CURRENCY };
}

function sameScope(raw: Record<string, unknown>, scope: BudgetScope): boolean {
  const rawAccountId = raw.account_id ?? null;
  const rawCurrency = raw.currency_code ?? LEGACY_BUDGET_CURRENCY;
  return rawAccountId === (scope.accountId ?? null) && rawCurrency === scope.currency;
}

export async function getBudgets(db: Database): Promise<Budget[]> {
  return db.get<Budget>('budgets').query().fetch();
}

/**
 * Upsert del presupuesto de una categoría con alcance D-11 (cuenta o
 * consolidado por divisa). amountCents === 0 lo elimina (solo ese alcance).
 * `count`+`unit` solo aplican al periodo custom.
 */
export async function setBudget(
  db: Database,
  categoryId: string,
  amountCents: number,
  period: BudgetPeriod = DEFAULT_BUDGET_PERIOD,
  count = 1,
  unit: IntervalUnit = 'day',
  scope: BudgetScope = { accountId: null, currency: LEGACY_BUDGET_CURRENCY },
): Promise<Budget | null> {
  if (!Number.isInteger(amountCents) || amountCents < 0) {
    throw new Error(`Budget must be a non-negative integer of cents, got: ${amountCents}`);
  }
  if (amountCents === 0) {
    await removeBudget(db, categoryId, scope);
    return null;
  }
  const budgets = db.get<Budget>('budgets');
  const now = Date.now();
  return db.write(async () => {
    // La divisa de una cuenta se congela al crear el presupuesto (D-11).
    let currency = scope.currency;
    if (scope.accountId) {
      const account = await findRecord<Account>(db, 'accounts', scope.accountId);
      currency = account.currency;
    }
    if (!isValidCurrencyCode(currency)) {
      throw new Error(`Unknown budget currency: "${currency}"`);
    }
    const resolved: BudgetScope = { accountId: scope.accountId ?? null, currency };
    const existing = await budgets.query(Q.where('category_id', categoryId)).fetch();
    const target = existing.find(b => sameScope(b._raw as Record<string, unknown>, resolved));
    if (target) {
      return target.update(b => {
        b.amountCents = amountCents;
        b.period = period;
        b.intervalDays = count;
        b.intervalUnit = unit;
        b.updatedAt = now;
      });
    }
    return budgets.create(b => {
      b.categoryId = categoryId;
      b.amountCents = amountCents;
      b.period = period;
      b.intervalDays = count;
      b.intervalUnit = unit;
      if (resolved.accountId) {
        b.accountId = resolved.accountId;
      }
      b.currencyCode = resolved.currency;
      b.createdAt = now;
      b.updatedAt = now;
    });
  });
}

/**
 * Ventana [from,to) del presupuesto que contiene `nowMs`.
 */
export function budgetWindowFor(budget: Budget, nowMs: number) {
  return budgetWindow(
    budget.period ?? DEFAULT_BUDGET_PERIOD,
    budget.intervalDays ?? 1,
    budget.intervalUnit ?? 'day',
    nowMs,
  );
}

/**
 * Gasto actual del presupuesto en su divisa contable (D-11). Nunca suma
 * divisas: el alcance filtra por currency_code y, si es de cuenta, por cuenta.
 */
export async function getBudgetProgressCents(db: Database, budget: Budget, nowMs: number = Date.now()): Promise<number> {
  const scope = budgetScopeOf(budget);
  return getBudgetSpentCents(db, budget.categoryId, budgetWindowFor(budget, nowMs), scope.currency, scope.accountId);
}

/**
 * Elimina los presupuestos de la categoría. Con `scope`, solo el de ese
 * alcance; sin scope, todos (compatibilidad P1).
 */
export async function removeBudget(db: Database, categoryId: string, scope?: BudgetScope): Promise<void> {
  const budgets = db.get<Budget>('budgets');
  await db.write(async () => {
    const existing = await budgets.query(Q.where('category_id', categoryId)).fetch();
    for (const b of existing) {
      if (scope) {
        const rowAccountId = b.accountId ?? null;
        // Con cuenta el emparejamiento es por cuenta (su divisa se congela);
        // consolidado, por divisa.
        const matches = scope.accountId
          ? rowAccountId === scope.accountId
          : rowAccountId === null && (b.currencyCode ?? LEGACY_BUDGET_CURRENCY) === scope.currency;
        if (!matches) {
          continue;
        }
      }
      await b.markAsDeleted();
    }
  });
}
