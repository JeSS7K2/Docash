// Lecturas acotadas de estadísticas (P3-01). Solo consultas con rango
// [from,to) obligatorio: nunca full-table. SQLite agrega en SQL; LokiJS
// (Jest) hace fallback en JS con la misma semántica. Las divisas NUNCA se
// mezclan: los importes se agrupan por la divisa de cada cuenta.
import { Q, type Database } from '@nozbe/watermelondb';
import type Account from './models/Account';
import { rangeForPeriod, type EpochRange, type PeriodKind } from '../utils/dateRange';
import {
  compareTotals,
  fallbackCurrencyScale,
  previousPeriodRange,
  type CategorySlice,
  type PeriodTotals,
  type TotalsDelta,
} from '../utils/analytics';
import { getPieInRange, type PieSlice } from './queries';

/** Alcance por cuentas; null/undefined = todas las cuentas visibles. */
export type AccountScope = string[] | null;

/** Grupo de agregados de una sola divisa. */
export interface CurrencyTotalsGroup {
  currency: string;
  scale: number;
  slices: CategorySlice[];
}

export interface PeriodComparison {
  currentRange: EpochRange;
  /** null: el periodo no tiene anterior comparable. */
  previousRange: EpochRange | null;
  current: PeriodTotals[];
  previous: PeriodTotals[];
  deltas: TotalsDelta[];
}

export interface AnalyticsPeriodSpec {
  /** 'all' está prohibido aquí: exigiría una consulta sin límite. */
  period: Exclude<PeriodKind, 'all'>;
  anchorMs: number;
  accountIds?: AccountScope;
}

// Espejo de los helpers privados de queries.ts (no exportados allí); el
// contrato es idéntico: SQL crudo solo con adapter SQLite real.
function isSqlite(db: Database): boolean {
  const adapter = db.adapter as unknown as {
    underlyingAdapter?: { _dispatcherType?: unknown };
  };
  return typeof adapter.underlyingAdapter?._dispatcherType === 'string';
}

async function rawRows(
  db: Database,
  sql: string,
  args: Array<string | number> = [],
): Promise<Record<string, unknown>[]> {
  const rows = await db
    .get('transactions')
    .query(Q.unsafeSqlQuery(sql, args))
    .unsafeFetchRaw();
  return rows as Record<string, unknown>[];
}

function toInt(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
    throw new Error('Invalid aggregate in cents');
  }
  return value;
}

/** Escala de la divisa: campo persistido (P2) o fallback determinista. */
function scaleOf(account: Account): number {
  const persisted = (account as { currencyScale?: number }).currencyScale;
  if (typeof persisted === 'number' && persisted >= 0 && persisted <= 4) {
    return persisted;
  }
  return fallbackCurrencyScale(account.currency);
}

/** Cuentas del alcance (nunca archivadas), agrupadas por divisa. */
async function currencyGroups(
  db: Database,
  accountIds: AccountScope,
): Promise<Array<{ currency: string; scale: number; ids: string[] }>> {
  const table = db.get<Account>('accounts');
  const accounts =
    accountIds && accountIds.length > 0
      ? await table
          .query(Q.where('is_archived', false), Q.where('id', Q.oneOf(accountIds)))
          .fetch()
      : await table.query(Q.where('is_archived', false), Q.sortBy('sort_order', Q.asc)).fetch();
  const groups = new Map<string, { currency: string; scale: number; ids: string[] }>();
  for (const account of accounts) {
    const existing = groups.get(account.currency);
    if (existing) {
      existing.ids.push(account.id);
    } else {
      groups.set(account.currency, {
        currency: account.currency,
        scale: scaleOf(account),
        ids: [account.id],
      });
    }
  }
  return Array.from(groups.values()).sort((a, b) => a.currency.localeCompare(b.currency));
}

/**
 * Totales income/expense del rango para el alcance, un elemento por divisa.
 * Transferencias y eliminadas no cuentan (kind filtrado en la query).
 */
export async function fetchPeriodTotalsByCurrency(
  db: Database,
  range: EpochRange,
  accountIds: AccountScope = null,
): Promise<PeriodTotals[]> {
  const groups = await currencyGroups(db, accountIds);
  const totals: PeriodTotals[] = [];
  for (const group of groups) {
    if (isSqlite(db)) {
      const placeholders = group.ids.map(() => '?').join(',');
      const [row] = await rawRows(
        db,
        `SELECT COALESCE(SUM(CASE WHEN kind='income' THEN amount_cents ELSE 0 END),0) AS income,
                COALESCE(SUM(CASE WHEN kind='expense' THEN amount_cents ELSE 0 END),0) AS expense
         FROM transactions
         WHERE _status != 'deleted' AND occurred_on >= ? AND occurred_on < ? AND kind IN ('income','expense')
           AND account_id IN (${placeholders})`,
        [range.from, range.to, ...group.ids],
      );
      totals.push({
        currency: group.currency,
        scale: group.scale,
        income: toInt(row?.income),
        expense: toInt(row?.expense),
      });
    } else {
      let income = 0;
      let expense = 0;
      const rows = await db
        .get('transactions')
        .query(
          Q.where('account_id', Q.oneOf(group.ids)),
          Q.where('occurred_on', Q.gte(range.from)),
          Q.where('occurred_on', Q.lt(range.to)),
          Q.where('kind', Q.oneOf(['income', 'expense'])),
        )
        .fetch();
      for (const tx of rows) {
        const amount = toInt((tx as unknown as { amountCents: number }).amountCents);
        if ((tx as unknown as { kind: string }).kind === 'income') {
          income = toInt(income + amount);
        } else {
          expense = toInt(expense + amount);
        }
      }
      totals.push({ currency: group.currency, scale: group.scale, income, expense });
    }
  }
  return totals;
}

/**
 * Gasto por categoría del rango, por divisa. Reutiliza `getPieInRange` por
 * cuenta y fusiona slices solo dentro de la misma divisa.
 */
export async function fetchCategoryTotalsByCurrency(
  db: Database,
  range: EpochRange,
  accountIds: AccountScope = null,
): Promise<CurrencyTotalsGroup[]> {
  const groups = await currencyGroups(db, accountIds);
  const result: CurrencyTotalsGroup[] = [];
  for (const group of groups) {
    // Pie por cuenta: getPieInRange con null mezclaría todas las divisas.
    const merged = new Map<string, CategorySlice>();
    for (const id of group.ids) {
      for (const slice of (await getPieInRange(db, range, id)) as PieSlice[]) {
        const existing = merged.get(slice.categoryId);
        if (existing) {
          existing.totalCents = toInt(existing.totalCents + slice.totalCents);
        } else {
          merged.set(slice.categoryId, { ...slice });
        }
      }
    }
    const slices = [...merged.values()].sort(
      (a, b) => b.totalCents - a.totalCents || a.categoryId.localeCompare(b.categoryId),
    );
    result.push({ currency: group.currency, scale: group.scale, slices });
  }
  return result;
}

/**
 * Comparativa del periodo contra su anterior, por divisa. Ambas ventanas son
 * semiabiertas y acotadas; el resultado es determinista.
 */
export async function fetchPeriodComparison(
  db: Database,
  spec: AnalyticsPeriodSpec,
): Promise<PeriodComparison> {
  const currentRange = currentPeriodRange(spec);
  const previousRange = previousPeriodRange(spec.period, spec.anchorMs);
  const [current, previous] = await Promise.all([
    fetchPeriodTotalsByCurrency(db, currentRange, spec.accountIds ?? null),
    previousRange
      ? fetchPeriodTotalsByCurrency(db, previousRange, spec.accountIds ?? null)
      : Promise.resolve([]),
  ]);
  return { currentRange, previousRange, current, previous, deltas: compareTotals(current, previous) };
}

function currentPeriodRange(spec: AnalyticsPeriodSpec): EpochRange {
  // period != 'all' (excluido en el tipo) siempre produce rango acotado.
  const range = rangeForPeriod(spec.period, spec.anchorMs);
  if (!range) {
    throw new Error('Unbounded analytics range');
  }
  return range;
}
