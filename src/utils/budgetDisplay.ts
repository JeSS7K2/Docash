import { convertCents, currencyScale } from './fx';
import { inspectRate } from '../services/fxRates';

// Presentación de presupuestos/metas en otra divisa (P2-05 · D-11). El
// equivalente es SOLO informativo: nunca recalcula el importe ni el progreso
// contable, que quedan congelados en la divisa de la cuenta.

export interface DisplayEquivalent {
  /** Importe equivalente en unidad menor de `currency`. */
  cents: number;
  currency: string;
  /** Edad de la tasa usada, en ms (0 = recién guardada). */
  ageMs: number;
  /** false = tasa stale (mayor a 24 h, D-04); solo etiqueta, sin bloqueo. */
  fresh: boolean;
}

/**
 * Equivalente opcional de presentación con la tasa cacheada del par. Sin tasa
 * en caché (o par inválido) devuelve null: el equivalente se oculta (D-11).
 * Una tasa stale se muestra igual, etiquetada con su antigüedad: no es una
 * conversión nueva, así que no exige confirmación (D-04).
 */
export function displayEquivalent(
  accountingCents: number,
  accountingCurrency: string,
  displayCurrency: string,
  nowMs: number = Date.now(),
): DisplayEquivalent | null {
  if (accountingCurrency === displayCurrency) {
    return null;
  }
  let inspected: ReturnType<typeof inspectRate>;
  try {
    inspected = inspectRate(accountingCurrency, displayCurrency, nowMs);
  } catch {
    return null;
  }
  if (!inspected) {
    return null;
  }
  try {
    return {
      cents: convertCents(
        accountingCents,
        inspected.record.rate,
        currencyScale(accountingCurrency),
        currencyScale(displayCurrency),
      ),
      currency: displayCurrency,
      ageMs: Math.max(0, nowMs - inspected.record.fetchedAt),
      fresh: inspected.fresh,
    };
  } catch {
    // Importe fuera de rango o tasa corrupta: mejor ocultar que engañar.
    return null;
  }
}

/** Etiqueta compacta de antigüedad: "3 h" o "2 d". */
export function rateAgeLabel(ageMs: number): { value: number; unit: 'h' | 'd' } {
  const hours = Math.floor(ageMs / (60 * 60 * 1000));
  if (hours < 48) {
    return { value: Math.max(hours, 0), unit: 'h' };
  }
  return { value: Math.floor(hours / 24), unit: 'd' };
}

/** Importe sin símbolo de divisa ("214,30"): las filas lo heredan de la cabecera. */
export function formatPlainCents(cents: number, locale: string, scale: number = 2): string {
  return new Intl.NumberFormat(locale, { minimumFractionDigits: scale, maximumFractionDigits: scale, useGrouping: true })
    .format(cents / 10 ** scale);
}

/** Texto de la divisa tal como lo escribe el formateador ("$", "€", "US$"). */
export function currencySymbol(currency: string, locale: string): string {
  const parts = new Intl.NumberFormat(locale, { style: 'currency', currency, currencyDisplay: 'symbol' })
    .format(0);
  return parts.replace(/[\d.,\s\u00a0\u202f]/g, '') || currency;
}

/** Día de hoy, días del mes y días que quedan contando hoy. */
export function monthProgress(nowMs: number): { day: number; days: number; left: number } {
  const now = new Date(nowMs);
  const days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  return { day: now.getDate(), days, left: days - now.getDate() + 1 };
}

/** Meses de calendario hasta la fecha límite; como mínimo 1. */
export function monthsUntil(deadlineMs: number, nowMs: number): number {
  const to = new Date(deadlineMs);
  const from = new Date(nowMs);
  return Math.max(1, (to.getFullYear() - from.getFullYear()) * 12 + to.getMonth() - from.getMonth());
}

/** Aporte mensual (céntimos enteros, redondeado hacia arriba) para cubrir lo que falta. */
export function monthlyPaceCents(missingCents: number, months: number): number {
  return Math.ceil(Math.max(missingCents, 0) / Math.max(months, 1));
}
