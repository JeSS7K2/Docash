// Lecturas acotadas para previsiones (P5-01) y salud (P6-01). Solo consultas
// por cuenta y con rango [from,to): nunca full-table ni full-scan de la app.
// El alcance es de UNA sola divisa: si las cuentas del alcance mezclan
// divisas se lanza error (la UI muestra estado de error, nunca mezcla).
// Nada aquí escribe: las previsiones nunca se convierten en ledger.
import { Q, type Database } from '@nozbe/watermelondb';
import type Account from './models/Account';
import type RecurringRule from './models/RecurringRule';
import type Transaction from './models/Transaction';
import {
  occurrenceKey,
  projectOccurrences,
  type CalendarRuleLike,
} from '../utils/calendar';
import { fallbackCurrencyScale } from '../utils/analytics';
import {
  buildForecast,
  MAX_FORECAST_HORIZON,
  type ForecastFlow,
  type ForecastHorizon,
} from '../utils/forecast';

/** Días de historial usados para el estimado (ventana acotada al pasado). */
export const FORECAST_HISTORY_WINDOW_DAYS = 90;

export interface ForecastRaw {
  currency: string;
  /** Escala ISO de la divisa (2 = USD/EUR). */
  scale: number;
  nowMs: number;
  /** Medianoche local del día 0. */
  windowFrom: number;
  /** Ventana completa cargada: [windowFrom, windowFrom + 365d). */
  windowTo: number;
  startBalanceCents: number;
  /** Movimientos reales dentro de la ventana (p. ej. posfechados). */
  transfers: { at: number; signed: number }[];
  realUpcoming: ForecastFlow[];
  /** Ocurrencias programadas activas, deduplicadas contra lo real. */
  scheduled: ForecastFlow[];
  historyIncomeCents: number;
  historyExpenseCents: number;
  /** Cobertura REAL del historial en días (no la ventana nominal). */
  historyDays: number;
}

// Espejo del helper privado de queries.ts: SQL crudo solo con adapter SQLite.
function isSqlite(db: Database): boolean {
  const adapter = db.adapter as unknown as {
    underlyingAdapter?: { _dispatcherType?: unknown };
  };
  return typeof adapter.underlyingAdapter?._dispatcherType === 'string';
}

function toInt(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
    throw new Error('Invalid aggregate in cents');
  }
  return value;
}

function scaleOf(account: Account): number {
  const persisted = (account as { currencyScale?: number }).currencyScale;
  if (typeof persisted === 'number' && persisted >= 0 && persisted <= 4) {
    return persisted;
  }
  return fallbackCurrencyScale(account.currency);
}

function midnightOf(ms: number): number {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** DST-safe: construye fechas, nunca suma 24 h. */
function addDaysLocal(fromMidnight: number, days: number): number {
  const d = new Date(fromMidnight);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days).getTime();
}

/** Cuentas del alcance (nunca archivadas); ids vacío = todas las visibles. */
async function scopeAccounts(db: Database, accountIds: string[]): Promise<Account[]> {
  const table = db.get<Account>('accounts');
  if (accountIds.length > 0) {
    return table
      .query(Q.where('is_archived', false), Q.where('id', Q.oneOf(accountIds)))
      .fetch();
  }
  return table.query(Q.where('is_archived', false), Q.sortBy('sort_order', Q.asc)).fetch();
}

function ruleToLike(rule: RecurringRule): CalendarRuleLike {
  return {
    id: rule.id,
    frequency: rule.frequency,
    scheduleDay: rule.scheduleDay,
    intervalCount: rule.intervalCount,
    intervalUnit: rule.intervalUnit,
    kind: rule.kind,
    amountCents: rule.amountCents,
    note: rule.note,
    categoryId: rule.categoryId,
    nextRun: rule.nextRun,
  };
}

/**
 * Carga los datos crudos del pronóstico para el alcance (una divisa):
 * saldo real al inicio del día 0, movimientos reales de la ventana completa
 * (365 días), ocurrencias programadas activas deduplicadas por
 * occurrence_key y totales del historial acotado. Determinista y sin escrituras.
 */
export async function fetchForecastRaw(
  db: Database,
  accountIds: string[],
  nowMs: number,
): Promise<ForecastRaw> {
  const accounts = await scopeAccounts(db, accountIds);
  if (accounts.length === 0) {
    throw new Error('Forecast scope has no visible accounts');
  }
  const currencies = new Set(accounts.map(a => a.currency));
  if (currencies.size > 1) {
    throw new Error('Forecast scope mixes currencies');
  }
  const currency = accounts[0].currency;
  const scale = scaleOf(accounts[0]);
  const ids = accounts.map(a => a.id);
  const windowFrom = midnightOf(nowMs);
  const windowTo = addDaysLocal(windowFrom, MAX_FORECAST_HORIZON);
  const historyFrom = addDaysLocal(windowFrom, -FORECAST_HISTORY_WINDOW_DAYS);

  const [startSum, realRows, rules, historyTotals, earliest] = await Promise.all([
    // Saldo real al inicio del día 0: initial + SUM(amount_signed < windowFrom).
    (async () => {
      let signed = 0;
      if (isSqlite(db)) {
        const placeholders = ids.map(() => '?').join(',');
        const rows = await db
          .get('transactions')
          .query(
            Q.unsafeSqlQuery(
              `SELECT COALESCE(SUM(amount_signed),0) AS total FROM transactions
               WHERE _status != 'deleted' AND occurred_on < ? AND account_id IN (${placeholders})`,
              [windowFrom, ...ids],
            ),
          )
          .unsafeFetchRaw() as Record<string, unknown>[];
        signed = toInt(rows[0]?.total);
      } else {
        const rows = await db
          .get<Transaction>('transactions')
          .query(
            Q.where('account_id', Q.oneOf(ids)),
            Q.where('occurred_on', Q.lt(windowFrom)),
          )
          .fetch();
        for (const tx of rows) {
          signed = toInt(signed + tx.amountSigned);
        }
      }
      const initial = accounts.reduce((sum, a) => toInt(sum + a.initialBalance), 0);
      return toInt(initial + signed);
    })(),
    // Reales dentro de la ventana completa.
    db
      .get<Transaction>('transactions')
      .query(
        Q.where('account_id', Q.oneOf(ids)),
        Q.where('occurred_on', Q.gte(windowFrom)),
        Q.where('occurred_on', Q.lt(windowTo)),
        Q.sortBy('occurred_on', Q.asc),
      )
      .fetch(),
    db
      .get<RecurringRule>('recurring_rules')
      .query(Q.where('account_id', Q.oneOf(ids)), Q.where('active', true))
      .fetch(),
    // Totales del historial acotado [windowFrom-90d, windowFrom).
    (async () => {
      let income = 0;
      let expense = 0;
      if (isSqlite(db)) {
        const placeholders = ids.map(() => '?').join(',');
        const rows = await db
          .get('transactions')
          .query(
            Q.unsafeSqlQuery(
              `SELECT COALESCE(SUM(CASE WHEN kind='income' THEN amount_cents ELSE 0 END),0) AS income,
                      COALESCE(SUM(CASE WHEN kind='expense' THEN amount_cents ELSE 0 END),0) AS expense
               FROM transactions
               WHERE _status != 'deleted' AND occurred_on >= ? AND occurred_on < ?
                 AND kind IN ('income','expense') AND account_id IN (${placeholders})`,
              [historyFrom, windowFrom, ...ids],
            ),
          )
          .unsafeFetchRaw() as Record<string, unknown>[];
        income = toInt(rows[0]?.income);
        expense = toInt(rows[0]?.expense);
      } else {
        const rows = await db
          .get<Transaction>('transactions')
          .query(
            Q.where('account_id', Q.oneOf(ids)),
            Q.where('occurred_on', Q.gte(historyFrom)),
            Q.where('occurred_on', Q.lt(windowFrom)),
            Q.where('kind', Q.oneOf(['income', 'expense'])),
          )
          .fetch();
        for (const tx of rows) {
          if (tx.kind === 'income') {
            income = toInt(income + tx.amountCents);
          } else {
            expense = toInt(expense + tx.amountCents);
          }
        }
      }
      return { income, expense };
    })(),
    // Cobertura real del historial: primera transacción del alcance (bounded).
    (async () => {
      const rows = await db
        .get<Transaction>('transactions')
        .query(
          Q.where('account_id', Q.oneOf(ids)),
          Q.sortBy('occurred_on', Q.asc),
          Q.take(1),
        )
        .fetch();
      return rows.length > 0 ? rows[0].occurredOn : null;
    })(),
  ]);

  const transfers = realRows.filter(tx => tx.kind === 'transfer').map(tx => ({ at: tx.occurredOn, signed: tx.amountSigned }));
  const realUpcoming: ForecastFlow[] = realRows.filter(tx => tx.kind !== 'transfer').map(tx => ({
    kind: tx.kind === 'income' ? 'income' : 'expense',
    amountCents: tx.amountCents,
    at: tx.occurredOn,
    occurrenceKey: tx.occurrenceKey,
  }));

  // Programadas del motor (mismo cálculo que materializará), deduplicadas
  // contra lo real por occurrence_key: sin doble conteo.
  const materialized = new Set<string>();
  for (const tx of realRows) {
    if (tx.occurrenceKey) {
      materialized.add(tx.occurrenceKey);
    }
  }
  const projected = projectOccurrences(rules.map(ruleToLike), {
    from: windowFrom,
    to: windowTo,
  }).filter(o => !materialized.has(occurrenceKey(o.ruleId, o.runAt)));

  const scheduled: ForecastFlow[] = projected.map(o => ({
    kind: o.kind,
    amountCents: o.amountCents,
    at: o.runAt,
    occurrenceKey: occurrenceKey(o.ruleId, o.runAt),
  }));

  // Cobertura real del historial: días desde la primera transacción (acotado
  // a la ventana nominal). Sin transacciones = 0 días (sin estimado).
  let historyDays = 0;
  if (earliest !== null) {
    // Comparamos fechas locales sin que un día de 25 horas cuente como dos.
    const dayNumber = (ms: number) => {
      const date = new Date(ms);
      return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;
    };
    const from = Math.max(earliest, historyFrom);
    historyDays = Math.min(
      Math.max(0, dayNumber(windowFrom) - dayNumber(from)),
      FORECAST_HISTORY_WINDOW_DAYS,
    );
  }

  return {
    currency,
    scale,
    nowMs,
    windowFrom,
    windowTo,
    startBalanceCents: startSum,
    transfers,
    realUpcoming,
    scheduled,
    historyIncomeCents: historyTotals.income,
    historyExpenseCents: historyTotals.expense,
    historyDays,
  };
}

/** Datos crudos + pronóstico para un horizonte concreto. */
export async function fetchForecast(
  db: Database,
  accountIds: string[],
  nowMs: number,
  horizonDays: ForecastHorizon,
) {
  const raw = await fetchForecastRaw(db, accountIds, nowMs);
  const forecast = buildForecast({
    nowMs: raw.nowMs,
    horizonDays,
    startBalanceCents: raw.startBalanceCents,
    transfers: raw.transfers,
    realUpcoming: raw.realUpcoming,
    scheduled: raw.scheduled,
    historyIncomeCents: raw.historyIncomeCents,
    historyExpenseCents: raw.historyExpenseCents,
    historyDays: raw.historyDays,
  });
  return { raw, forecast };
}
