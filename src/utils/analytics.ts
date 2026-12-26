// Dominio puro de estadísticas (P3-01). Sin DB, sin React, sin floats para
// dinero: importes en céntimos enteros y ratios en puntos base (bps) para
// evitar decimales. El redondeo de ratios es half-away-from-zero, el mismo
// criterio que fx.ts para dinero.
import { rangeForPeriod, shiftAnchor, type EpochRange, type PeriodKind } from './dateRange';

/** Slice de categoría (estructuralmente compatible con PieSlice de db/queries). */
export interface CategorySlice {
  categoryId: string;
  name: string;
  color: string;
  totalCents: number;
}

/** Totales de un periodo para UNA divisa. Nunca se mezclan divisas. */
export interface PeriodTotals {
  currency: string;
  /** Escala ISO de la unidad menor usada para formatear (2 = USD/EUR). */
  scale: number;
  income: number;
  expense: number;
}

/** Comparativa del periodo actual contra el anterior, por divisa. */
export interface TotalsDelta {
  currency: string;
  scale: number;
  income: number;
  expense: number;
  /** Variación en bps; null = periodo anterior sin base comparable (<= 0). */
  incomeDeltaBps: number | null;
  expenseDeltaBps: number | null;
}

/** Escala de respaldo cuando el árbol base no persiste currency_scale en la cuenta. */
const FALLBACK_SCALES: Readonly<Record<string, number>> = {
  JPY: 0, KRW: 0, CLP: 0, ISK: 0, VND: 0,
  KWD: 3, BHD: 3, JOD: 3, TND: 3,
};

export function fallbackCurrencyScale(currency: string): number {
  return FALLBACK_SCALES[currency] ?? 2;
}

/**
 * Rango del periodo anterior (para comparativas), semiabierto [from,to) en
 * hora local. 'all' no tiene periodo anterior: null.
 */
export function previousPeriodRange(period: PeriodKind, anchorMs: number): EpochRange | null {
  if (period === 'all') {
    return null;
  }
  return rangeForPeriod(period, shiftAnchor(period, anchorMs, -1));
}

/** `part` como bps de `whole`, half-away-from-zero; exige `whole` > 0. */
export function bpsOf(part: number, whole: number): number {
  if (!Number.isSafeInteger(part) || !Number.isSafeInteger(whole) || whole <= 0) {
    throw new Error(`Invalid ratio: ${part}/${whole}`);
  }
  const negative = part < 0;
  const abs = negative ? -part : part;
  const bps = Math.round((abs * 10000) / whole);
  return negative ? -bps : bps;
}

/** Variación relativa current vs previous en bps; null si no hay base (>0). */
export function deltaBps(current: number, previous: number): number | null {
  if (previous <= 0) {
    return null;
  }
  return bpsOf(current - previous, previous);
}

/** Tasa de ahorro en bps; null si no hubo ingresos (no se inventa ratio). */
export function savingsRateBps(income: number, expense: number): number | null {
  if (income <= 0) {
    return null;
  }
  return bpsOf(income - expense, income);
}

/** Empareja por divisa y calcula deltas; nunca cruza divisas. */
export function compareTotals(current: PeriodTotals[], previous: PeriodTotals[]): TotalsDelta[] {
  const prevByCurrency = new Map(previous.map(p => [p.currency, p]));
  return current.map(cur => {
    const prev = prevByCurrency.get(cur.currency);
    const scale = cur.scale;
    return {
      currency: cur.currency,
      scale,
      income: cur.income,
      expense: cur.expense,
      incomeDeltaBps: prev ? deltaBps(cur.income, prev.income) : null,
      expenseDeltaBps: prev ? deltaBps(cur.expense, prev.expense) : null,
    };
  });
}

/**
 * Top `max` slices por importe; el resto se agrega en una única entrada
 * "Otros" (mismo patrón que el donut del Home). Orden estable y determinista.
 */
export function topSlices(
  slices: CategorySlice[],
  max: number,
  othersName: string,
): CategorySlice[] {
  const sorted = [...slices].sort(
    (a, b) => b.totalCents - a.totalCents || a.categoryId.localeCompare(b.categoryId),
  );
  if (max <= 0 || sorted.length <= max) {
    return sorted;
  }
  let othersCents = 0;
  for (const slice of sorted.slice(max - 1)) {
    othersCents += slice.totalCents;
  }
  return [...sorted.slice(0, max - 1), { categoryId: 'others', name: othersName, color: '#BDBDBD', totalCents: othersCents }];
}

/** bps → "12.3" formateado por locale (el signo lo añade quien muestra). */
export function formatBpsAsPercent(bps: number, locale: string): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(bps / 100);
}

/** bps → "27,4 %" con el espaciado propio de cada idioma. */
export function formatPercent(bps: number, locale: string): string {
  return new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 }).format(bps / 10000);
}

/** Céntimos sin símbolo de divisa ("1.380,00"), para listas bajo una cifra que ya la nombra. */
export function formatAmount(cents: number, locale: string, scale = 2, minDigits = scale): string {
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: minDigits, maximumFractionDigits: scale, useGrouping: true,
  }).format(cents / 10 ** scale);
}

/** Como `formatAmount`, con "+" o "−" delante (cero sin signo). */
export function formatSigned(cents: number, locale: string, scale = 2, minDigits = scale): string {
  const sign = cents > 0 ? '+' : cents < 0 ? '−' : '';
  return `${sign}${formatAmount(Math.abs(cents), locale, scale, minDigits)}`;
}
