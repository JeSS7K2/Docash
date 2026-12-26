// Dominio puro de previsiones (P5-01). Sin DB, sin React, sin floats para
// dinero: importes en céntimos enteros, fechas en medianoche local y ventanas
// semiabiertas [from,to), igual que el resto del dominio. Las tres capas
// (real / programado / estimado) nunca se solapan: el estimado es el promedio
// histórico MENOS la media programada del horizonte, acotado a 0.
import { localDayKey } from './calendar';
import { sumSafeCents } from './currency';

export type ForecastHorizon = 7 | 30 | 90 | 180 | 365;

export const FORECAST_HORIZONS: readonly ForecastHorizon[] = [7, 30, 90, 180, 365];

export const MAX_FORECAST_HORIZON: ForecastHorizon = 365;

/** Flujo de una capa del pronóstico (real ya registrado o programado no materializado). */
export interface ForecastFlow {
  kind: 'income' | 'expense';
  amountCents: number;
  /** Instante (ms) del movimiento u ocurrencia. */
  at: number;
  /** Clave de ocurrencia; presente solo en programadas/real con regla origen. */
  occurrenceKey?: string;
}

export interface ForecastInputs {
  /** "Ahora" en ms; el día 0 es el día local que lo contiene. */
  nowMs: number;
  horizonDays: ForecastHorizon;
  /** Saldo real al inicio del día 0 (céntimos). */
  startBalanceCents: number;
  /** Movimientos reales DENTRO de la ventana (p. ej. posfechados). */
  transfers?: { at: number; signed: number }[];
  realUpcoming: ForecastFlow[];
  /** Ocurrencias programadas ya deduplicadas contra lo real. */
  scheduled: ForecastFlow[];
  /** Totales del historial usado para el estimado (ventana acotada). */
  historyIncomeCents: number;
  historyExpenseCents: number;
  /** Días de cobertura real del historial (0 = sin datos). */
  historyDays: number;
}

export interface ForecastAssumptions {
  /** Días de historial usados (cobertura real, máx. ventana acotada). */
  historyDays: number;
  avgDailyIncomeCents: number;
  avgDailyExpenseCents: number;
  scheduledIncomeCents: number;
  scheduledExpenseCents: number;
  /** Media programada repartida por día del horizonte. */
  scheduledIncomePerDayCents: number;
  scheduledExpensePerDayCents: number;
  /** Estimado por día: max(0, promedio histórico − media programada). */
  estimatedIncomePerDayCents: number;
  estimatedExpensePerDayCents: number;
  scheduledCount: number;
}

export interface ForecastTotals {
  incomeCents: number;
  expenseCents: number;
}

export interface ForecastDay {
  /** Medianoche local del día (ms). */
  date: number;
  real: ForecastTotals;
  scheduled: ForecastTotals;
  estimated: ForecastTotals;
  /** Saldo proyectado al cierre del día. */
  balanceCents: number;
}

export interface ForecastResult {
  horizonDays: ForecastHorizon;
  /** Medianoche local del día 0. */
  windowFrom: number;
  startBalanceCents: number;
  /** Saldo inicial más todo lo ya registrado hoy. Es el que se muestra como actual. */
  currentBalanceCents: number;
  endBalanceCents: number;
  real: ForecastTotals;
  scheduled: ForecastTotals;
  estimated: ForecastTotals;
  days: ForecastDay[];
  assumptions: ForecastAssumptions;
}

interface DayTotals {
  transferNet: number;
  realIncome: number;
  realExpense: number;
  scheduledIncome: number;
  scheduledExpense: number;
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

function isFlowKind(kind: unknown): kind is 'income' | 'expense' {
  return kind === 'income' || kind === 'expense';
}

/**
 * Construye el pronóstico del horizonte. Determinista: mismo input → mismo
 * output. Los importes se suman con `sumSafeCents` (rechaza desbordes) y el
 * estimado NUNCA duplica lo programado (se le resta su media por día).
 */
export function buildForecast(input: ForecastInputs): ForecastResult {
  const { horizonDays } = input;
  const windowFrom = midnightOf(input.nowMs);
  const windowTo = addDaysLocal(windowFrom, horizonDays);

  // Agrupa por clave de día local (la misma que usan las ocurrencias).
  const byDay = new Map<string, DayTotals>();
  const emptyDay = (): DayTotals => ({
    transferNet: 0, realIncome: 0, realExpense: 0, scheduledIncome: 0, scheduledExpense: 0,
  });
  const dayOf = (at: number): DayTotals => {
    const key = localDayKey(at);
    let entry = byDay.get(key);
    if (!entry) {
      entry = emptyDay();
      byDay.set(key, entry);
    }
    return entry;
  };

  for (const transfer of input.transfers ?? []) {
    if (transfer.at >= windowFrom && transfer.at < windowTo) {
      const day = dayOf(transfer.at);
      day.transferNet = sumSafeCents([day.transferNet, transfer.signed]);
    }
  }
  let scheduledIncomeTotal = 0;
  let scheduledExpenseTotal = 0;
  let scheduledCount = 0;
  for (const flow of input.scheduled) {
    if (!isFlowKind(flow.kind) || !Number.isSafeInteger(flow.amountCents)) {
      throw new Error('Invalid scheduled flow');
    }
    if (flow.at < windowFrom || flow.at >= windowTo) {
      continue; // fuera del horizonte: ignorada, no contada
    }
    const day = dayOf(flow.at);
    if (flow.kind === 'income') {
      day.scheduledIncome = sumSafeCents([day.scheduledIncome, flow.amountCents]);
    } else {
      day.scheduledExpense = sumSafeCents([day.scheduledExpense, flow.amountCents]);
    }
    scheduledCount += 1;
  }

  const real: ForecastTotals = { incomeCents: 0, expenseCents: 0 };
  for (const flow of input.realUpcoming) {
    if (!isFlowKind(flow.kind) || !Number.isSafeInteger(flow.amountCents)) {
      throw new Error('Invalid real flow');
    }
    if (flow.at < windowFrom || flow.at >= windowTo) {
      continue;
    }
    const day = dayOf(flow.at);
    if (flow.kind === 'income') {
      day.realIncome = sumSafeCents([day.realIncome, flow.amountCents]);
      real.incomeCents = sumSafeCents([real.incomeCents, flow.amountCents]);
    } else {
      day.realExpense = sumSafeCents([day.realExpense, flow.amountCents]);
      real.expenseCents = sumSafeCents([real.expenseCents, flow.amountCents]);
    }
  }

  for (const flow of input.scheduled) {
    if (!isFlowKind(flow.kind) || flow.at < windowFrom || flow.at >= windowTo) {
      continue;
    }
    if (flow.kind === 'income') {
      scheduledIncomeTotal = sumSafeCents([scheduledIncomeTotal, flow.amountCents]);
    } else {
      scheduledExpenseTotal = sumSafeCents([scheduledExpenseTotal, flow.amountCents]);
    }
  }

  const coverageDays = Math.min(
    Math.max(Math.floor(input.historyDays), 0),
    MAX_FORECAST_HORIZON,
  );
  const avgDailyIncomeCents =
    coverageDays > 0 && input.historyIncomeCents > 0
      ? Math.round(input.historyIncomeCents / coverageDays)
      : 0;
  const avgDailyExpenseCents =
    coverageDays > 0 && input.historyExpenseCents > 0
      ? Math.round(input.historyExpenseCents / coverageDays)
      : 0;
  const scheduledIncomePerDayCents = Math.round(scheduledIncomeTotal / horizonDays);
  const scheduledExpensePerDayCents = Math.round(scheduledExpenseTotal / horizonDays);
  const estimatedIncomePerDayCents = Math.max(0, avgDailyIncomeCents - scheduledIncomePerDayCents);
  const estimatedExpensePerDayCents = Math.max(0, avgDailyExpenseCents - scheduledExpensePerDayCents);

  const assumptions: ForecastAssumptions = {
    historyDays: coverageDays,
    avgDailyIncomeCents,
    avgDailyExpenseCents,
    scheduledIncomeCents: scheduledIncomeTotal,
    scheduledExpenseCents: scheduledExpenseTotal,
    scheduledIncomePerDayCents,
    scheduledExpensePerDayCents,
    estimatedIncomePerDayCents,
    estimatedExpensePerDayCents,
    scheduledCount,
  };

  const today = byDay.get(localDayKey(windowFrom)) ?? emptyDay();
  const currentBalanceCents = sumSafeCents([
    input.startBalanceCents, today.transferNet, today.realIncome, -today.realExpense,
  ]);

  const days: ForecastDay[] = [];
  let balance = sumSafeCents([input.startBalanceCents, 0]);
  let scheduledI = 0;
  let scheduledE = 0;
  let estimatedI = 0;
  let estimatedE = 0;
  for (let i = 0; i < horizonDays; i += 1) {
    const date = addDaysLocal(windowFrom, i);
    const day = byDay.get(localDayKey(date)) ?? emptyDay();
    const dayEstimated: ForecastTotals = {
      incomeCents: estimatedIncomePerDayCents,
      expenseCents: estimatedExpensePerDayCents,
    };
    balance = sumSafeCents([
      balance,
      day.transferNet,
      day.realIncome,
      -day.realExpense,
      day.scheduledIncome,
      -day.scheduledExpense,
      dayEstimated.incomeCents,
      -dayEstimated.expenseCents,
    ]);
    scheduledI = sumSafeCents([scheduledI, day.scheduledIncome]);
    scheduledE = sumSafeCents([scheduledE, day.scheduledExpense]);
    estimatedI = sumSafeCents([estimatedI, dayEstimated.incomeCents]);
    estimatedE = sumSafeCents([estimatedE, dayEstimated.expenseCents]);
    days.push({
      date,
      real: { incomeCents: day.realIncome, expenseCents: day.realExpense },
      scheduled: { incomeCents: day.scheduledIncome, expenseCents: day.scheduledExpense },
      estimated: dayEstimated,
      balanceCents: balance,
    });
  }

  const scheduledTotals: ForecastTotals = { incomeCents: scheduledI, expenseCents: scheduledE };
  const estimatedTotals: ForecastTotals = { incomeCents: estimatedI, expenseCents: estimatedE };

  return {
    horizonDays,
    windowFrom,
    startBalanceCents: input.startBalanceCents,
    currentBalanceCents,
    endBalanceCents: balance,
    real,
    scheduled: scheduledTotals,
    estimated: estimatedTotals,
    days,
    assumptions,
  };
}

/** Pronóstico para un horizonte desde datos crudos ya cargados (sin reconsultar). */
export function forecastAtHorizon(
  raw: Omit<ForecastInputs, 'horizonDays'>,
  horizonDays: ForecastHorizon,
): ForecastResult {
  return buildForecast({ ...raw, horizonDays });
}

export interface ForecastEvent {
  /** Índice en `days`. */
  index: number;
  incomeCents: number;
  expenseCents: number;
}

export interface ForecastSummary {
  /** Programado más lo ya registrado con fecha posterior a hoy. */
  upcomingIncomeCents: number;
  upcomingExpenseCents: number;
  /** Neto de transferencias futuras que entran o salen del alcance. */
  transferNetCents: number;
  /** Ingreso menos gasto estimado por el historial. */
  estimatedNetCents: number;
  /** Saldo final solo con lo registrado y programado, sin estimado. */
  scheduledEndBalanceCents: number;
  /** Saldo por día sin estimado; misma longitud que `days`. */
  scheduledSeries: number[];
  lowest: { index: number; date: number; balanceCents: number };
  events: ForecastEvent[];
}

/** Reparte el pronóstico en "con lo programado" y "lo que estima el historial". */
export function summarizeForecast(forecast: ForecastResult): ForecastSummary {
  const { days, real, scheduled, estimated } = forecast;
  const upcomingIncomeCents = sumSafeCents([scheduled.incomeCents, real.incomeCents, -days[0].real.incomeCents]);
  const upcomingExpenseCents = sumSafeCents([scheduled.expenseCents, real.expenseCents, -days[0].real.expenseCents]);
  const estimatedNetCents = sumSafeCents([estimated.incomeCents, -estimated.expenseCents]);
  const scheduledEndBalanceCents = sumSafeCents([forecast.endBalanceCents, -estimatedNetCents]);
  const transferNetCents = sumSafeCents([
    scheduledEndBalanceCents, -forecast.currentBalanceCents, -upcomingIncomeCents, upcomingExpenseCents,
  ]);

  let estimatedSoFar = 0;
  const events: ForecastEvent[] = [];
  const scheduledSeries = days.map((day, index) => {
    estimatedSoFar = sumSafeCents([estimatedSoFar, day.estimated.incomeCents, -day.estimated.expenseCents]);
    const incomeCents = sumSafeCents([day.scheduled.incomeCents, index > 0 ? day.real.incomeCents : 0]);
    const expenseCents = sumSafeCents([day.scheduled.expenseCents, index > 0 ? day.real.expenseCents : 0]);
    if (incomeCents > 0 || expenseCents > 0) {
      events.push({ index, incomeCents, expenseCents });
    }
    return sumSafeCents([day.balanceCents, -estimatedSoFar]);
  });
  const low = scheduledSeries.reduce((best, value, index) => (value < scheduledSeries[best] ? index : best), 0);

  return {
    upcomingIncomeCents,
    upcomingExpenseCents,
    transferNetCents,
    estimatedNetCents,
    scheduledEndBalanceCents,
    scheduledSeries,
    lowest: { index: low, date: days[low].date, balanceCents: scheduledSeries[low] },
    events,
  };
}

/**
 * Días que el saldo cubre los gastos previstos si no entrara nada más.
 * null = aguanta todo el horizonte.
 */
export function daysCoveredWithoutIncome(forecast: ForecastResult): number | null {
  let balance = forecast.currentBalanceCents;
  for (let index = 0; index < forecast.days.length; index += 1) {
    const day = forecast.days[index];
    balance = sumSafeCents([
      balance, -day.scheduled.expenseCents, -day.estimated.expenseCents,
      index > 0 ? -day.real.expenseCents : 0,
    ]);
    if (balance < 0) {
      return index;
    }
  }
  return null;
}
