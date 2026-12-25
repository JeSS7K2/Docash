// Funciones puras de suscripciones (P7-01). Sin estado ni I/O: totales
// normalizados, firma de agenda y detección de duplicados que SOLO sugiere
// (nunca fusiona ni materializa nada).
import type { Frequency, IntervalUnit } from './schedule';

export type SubscriptionStatus = 'active' | 'paused' | 'cancelled';
export type SubscriptionFrequency = Frequency;

export const DAYS_PER_YEAR = 365;
export const WEEKS_PER_YEAR = 52;

/** Redondeo half-away-from-zero documentado (importes siempre > 0 aquí). */
function roundHalfAway(n: number): number {
  return Math.sign(n) * Math.round(Math.abs(n));
}

function assertAmount(amountCents: number): void {
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0) {
    throw new Error(`Invalid amount: ${amountCents}`);
  }
}

/**
 * Coste anual normalizado en céntimos. Frecuencias exactas se multiplican;
 * custom divide el año entre N con redondeo half-away-from-zero explícito y
 * determinista. Resultado siempre entero seguro (importes acotados por
 * toCents: 9 dígitos × 365 < 2^53).
 */
export function annualCentsOf(
  amountCents: number,
  frequency: SubscriptionFrequency,
  intervalCount = 1,
  intervalUnit: IntervalUnit = 'day',
): number {
  assertAmount(amountCents);
  const count = Math.min(Math.max(Math.round(intervalCount) || 1, 1), 365);
  let annual: number;
  if (frequency === 'daily') {
    annual = amountCents * DAYS_PER_YEAR;
  } else if (frequency === 'weekly') {
    annual = amountCents * WEEKS_PER_YEAR;
  } else if (frequency === 'monthly') {
    annual = amountCents * 12;
  } else if (intervalUnit === 'month') {
    annual = roundHalfAway((amountCents * 12) / count);
  } else if (intervalUnit === 'week') {
    annual = roundHalfAway((amountCents * WEEKS_PER_YEAR) / count);
  } else {
    annual = roundHalfAway((amountCents * DAYS_PER_YEAR) / count);
  }
  if (!Number.isSafeInteger(annual)) {
    throw new Error('Annual total out of safe integer range');
  }
  return annual;
}

/** Coste mensual normalizado: doceava parte del anual, mismo redondeo. */
export function monthlyCentsOf(
  amountCents: number,
  frequency: SubscriptionFrequency,
  intervalCount = 1,
  intervalUnit: IntervalUnit = 'day',
): number {
  return roundHalfAway(annualCentsOf(amountCents, frequency, intervalCount, intervalUnit) / 12);
}

/** Rasgo estable de la agenda: "monthly:15", "custom:2:week", "daily". */
export function scheduleSignature(
  frequency: SubscriptionFrequency,
  scheduleDay?: number,
  intervalCount?: number,
  intervalUnit?: IntervalUnit,
): string {
  if (frequency === 'daily') {
    return 'daily';
  }
  if (frequency === 'weekly') {
    return `weekly:${scheduleDay ?? 1}`;
  }
  if (frequency === 'monthly') {
    return `monthly:${scheduleDay ?? 1}`;
  }
  return `custom:${Math.min(Math.max(Math.round(intervalCount ?? 1) || 1, 1), 365)}:${intervalUnit ?? 'day'}`;
}

/** Nombre canónico para comparaciones: minúsculas, sin espacios extremos. */
export function normalizeName(name: string): string {
  return name.trim().toLowerCase();
}

export interface SubscriptionLike {
  id: string;
  name: string;
  amountCents: number;
  currencyCode: string;
  frequency: SubscriptionFrequency;
  scheduleDay?: number;
  intervalCount?: number;
  intervalUnit?: IntervalUnit;
  status: SubscriptionStatus;
}

export interface RuleLike {
  id: string;
  note: string;
  amountCents: number;
  frequency: SubscriptionFrequency;
  scheduleDay?: number;
  intervalCount?: number;
  intervalUnit?: IntervalUnit;
}

function comparable(sub: SubscriptionLike): boolean {
  return sub.status !== 'cancelled';
}

/**
 * Pares de suscripciones vivas que parecen la misma: misma divisa + importe +
 * firma de agenda, o el mismo nombre canónico. Solo sugiere: la llamada
 * devuelve datos, el usuario decide.
 */
export function findDuplicateSubscriptionPairs(
  subscriptions: SubscriptionLike[],
): Array<[SubscriptionLike, SubscriptionLike]> {
  const pairs: Array<[SubscriptionLike, SubscriptionLike]> = [];
  const alive = subscriptions.filter(comparable);
  for (let i = 0; i < alive.length; i += 1) {
    for (let j = i + 1; j < alive.length; j += 1) {
      const a = alive[i];
      const b = alive[j];
      const sameSchedule =
        a.currencyCode === b.currencyCode &&
        a.amountCents === b.amountCents &&
        scheduleSignature(a.frequency, a.scheduleDay, a.intervalCount, a.intervalUnit) ===
          scheduleSignature(b.frequency, b.scheduleDay, b.intervalCount, b.intervalUnit);
      const sameName =
        normalizeName(a.name) !== '' && normalizeName(a.name) === normalizeName(b.name);
      if (sameSchedule || sameName) {
        pairs.push([a, b]);
      }
    }
  }
  return pairs;
}

/**
 * Reglas recurrentes que aún no están cubiertas por una suscripción con el
 * mismo nombre canónico. Notas vacías no sugieren nada (sin nombre no hay
 * coincidencia fiable). Sugerencia pura: no crea la suscripción.
 */
export function suggestSubscriptionsFromRules(
  rules: RuleLike[],
  subscriptions: SubscriptionLike[],
): RuleLike[] {
  const tracked = new Set(
    subscriptions.filter(comparable).map(s => normalizeName(s.name)),
  );
  return rules.filter(rule => {
    const name = normalizeName(rule.note);
    return name !== '' && !tracked.has(name);
  });
}
