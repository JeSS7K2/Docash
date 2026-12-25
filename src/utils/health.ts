// Dominio puro de salud financiera (P6-01). Sin DB, sin React. Score
// VERSIONADO: cada cambio de modelo sube HEALTH_MODEL_VERSION. Reglas:
// - Sin datos mínimos no hay score (ni global ni por componente): se reporta
//   el motivo, nunca un valor inventado.
// - Toda recomendación es verificable: incluye métrica, valor actual y umbral
//   que la disparó, con orden determinista.
// - La incertidumbre deriva de la cobertura real del historial, no de un
//   indicador decorativo.
import { bpsOf } from './analytics';

export const HEALTH_MODEL_VERSION = 1 as const;

/** Mínimo de historial para puntuar en absoluto; por debajo: informe vacío. */
export const HEALTH_MIN_HISTORY_DAYS = 14;
/** Cobertura de historial que reduce la incertidumbre. */
export const HEALTH_LOW_UNCERTAINTY_DAYS = 60;
export const HEALTH_MEDIUM_UNCERTAINTY_DAYS = 30;

/** Runway objetivo (días de gasto cubiertos por el saldo) para score 100. */
export const RUNWAY_TARGET_DAYS = 90;
/** Umbral de runway (días) que dispara la recomendación. */
export const RUNWAY_MIN_DAYS = 30;
/** Tasa de ahorro (bps) para score 100. */
export const SAVINGS_TARGET_BPS = 2000;

export type HealthComponentId = 'runway' | 'savingsRate' | 'forecastRisk';

export type HealthUncertainty = 'low' | 'medium' | 'high';

export interface HealthComponentResult {
  id: HealthComponentId;
  /** null = no puntuable por falta de datos (ver reasonCode). */
  score: number | null;
  /** Motivo legible-máquina: 'scored' | 'no-expense-data' | 'no-income-data' | 'forecast-flat'. */
  reasonCode: string;
}

export interface HealthRecommendation {
  id: string;
  /** Métrica que disparó la recomendación. */
  metric: string;
  /** Valor actual de la métrica. */
  actual: number;
  /** Umbral que la recomendación exige. */
  threshold: number;
}

export interface HealthInput {
  currentBalanceCents: number;
  /** Promedios diarios del historial acotado (0 = sin datos de ese tipo). */
  avgDailyIncomeCents: number;
  avgDailyExpenseCents: number;
  /** Cobertura real del historial en días (máx. ventana acotada). */
  historyDays: number;
  /** Pronóstico a 30 días (opcional: null = no hay pronóstico fiable). */
  projectedEndBalance30dCents: number | null;
}

export interface HealthReport {
  version: typeof HEALTH_MODEL_VERSION;
  /** null = datos insuficientes; nunca un score inventado. */
  overall: number | null;
  components: HealthComponentResult[];
  uncertainty: HealthUncertainty;
  recommendations: HealthRecommendation[];
  /** Métricas expuestas para que la UI las formatee y verifique. */
  runwayDays: number | null;
  savingsRateBps: number | null;
  projectedEndBalance30dCents: number | null;
}

const clampScore = (n: number): number => Math.min(100, Math.max(0, Math.round(n)));

/**
 * Runway: días de gasto medio que cubre el saldo actual. Lineal hasta el
 * objetivo (90 días = 100). Sin gasto medio no es puntuable.
 */
export function runwayScore(
  currentBalanceCents: number,
  avgDailyExpenseCents: number,
): { score: number | null; reasonCode: string; runwayDays: number | null } {
  if (avgDailyExpenseCents <= 0) {
    return { score: null, reasonCode: 'no-expense-data', runwayDays: null };
  }
  const runwayDays = Math.floor(currentBalanceCents / avgDailyExpenseCents);
  const score = clampScore((runwayDays / RUNWAY_TARGET_DAYS) * 100);
  return { score, reasonCode: 'scored', runwayDays };
}

/** Tasa de ahorro en bps; sin ingresos medios no es puntuable. */
export function savingsScore(
  avgDailyIncomeCents: number,
  avgDailyExpenseCents: number,
): { score: number | null; reasonCode: string; savingsRateBps: number | null } {
  if (avgDailyIncomeCents <= 0) {
    return { score: null, reasonCode: 'no-income-data', savingsRateBps: null };
  }
  const savingsRateBps = bpsOf(avgDailyIncomeCents - avgDailyExpenseCents, avgDailyIncomeCents);
  const score = clampScore((savingsRateBps / SAVINGS_TARGET_BPS) * 100);
  return { score, reasonCode: 'scored', savingsRateBps };
}

/**
 * Riesgo del pronóstico a 30 días: saldo proyectado ≥ 0 = 100, < 0 = 0.
 * Binario y honesto; sin pronóstico no es puntuable.
 */
export function forecastRiskScore(projectedEndBalance30dCents: number | null): {
  score: number | null;
  reasonCode: string;
} {
  if (projectedEndBalance30dCents === null) {
    return { score: null, reasonCode: 'forecast-flat' };
  }
  return { score: projectedEndBalance30dCents >= 0 ? 100 : 0, reasonCode: 'scored' };
}

export function uncertaintyOf(historyDays: number): HealthUncertainty {
  if (historyDays >= HEALTH_LOW_UNCERTAINTY_DAYS) {
    return 'low';
  }
  return historyDays >= HEALTH_MEDIUM_UNCERTAINTY_DAYS ? 'medium' : 'high';
}

/**
 * Informe completo. Score global solo si hay historial mínimo y al menos dos
 * componentes puntuados; en otro caso null con los motivos por componente.
 */
export function buildHealthReport(input: HealthInput): HealthReport {
  const runway = runwayScore(input.currentBalanceCents, input.avgDailyExpenseCents);
  const savings = savingsScore(input.avgDailyIncomeCents, input.avgDailyExpenseCents);
  const risk = forecastRiskScore(input.projectedEndBalance30dCents);

  const components: HealthComponentResult[] = [
    { id: 'runway', score: runway.score, reasonCode: runway.reasonCode },
    { id: 'savingsRate', score: savings.score, reasonCode: savings.reasonCode },
    { id: 'forecastRisk', score: risk.score, reasonCode: risk.reasonCode },
  ];

  const scored = components.filter(c => c.score !== null);
  const enoughHistory = input.historyDays >= HEALTH_MIN_HISTORY_DAYS;
  const overall =
    enoughHistory && scored.length >= 2
      ? clampScore(scored.reduce((sum, c) => sum + (c.score ?? 0), 0) / scored.length)
      : null;

  // Recomendaciones verificables: cada una declara métrica, actual y umbral.
  const recommendations: HealthRecommendation[] = [];
  if (runway.runwayDays !== null && runway.runwayDays < RUNWAY_MIN_DAYS) {
    recommendations.push({
      id: 'build-runway',
      metric: 'runwayDays',
      actual: runway.runwayDays,
      threshold: RUNWAY_MIN_DAYS,
    });
  }
  if (savings.savingsRateBps !== null && savings.savingsRateBps < 0) {
    recommendations.push({
      id: 'reduce-deficit',
      metric: 'savingsRateBps',
      actual: savings.savingsRateBps,
      threshold: 0,
    });
  }
  if (savings.savingsRateBps !== null && savings.savingsRateBps >= 0 && savings.savingsRateBps < SAVINGS_TARGET_BPS) {
    recommendations.push({
      id: 'raise-savings',
      metric: 'savingsRateBps',
      actual: savings.savingsRateBps,
      threshold: SAVINGS_TARGET_BPS,
    });
  }
  if (input.projectedEndBalance30dCents !== null && input.projectedEndBalance30dCents < 0) {
    recommendations.push({
      id: 'cover-scheduled',
      metric: 'projectedEndBalance30dCents',
      actual: input.projectedEndBalance30dCents,
      threshold: 0,
    });
  }

  return {
    version: HEALTH_MODEL_VERSION,
    overall,
    components,
    uncertainty: uncertaintyOf(input.historyDays),
    recommendations,
    runwayDays: runway.runwayDays,
    savingsRateBps: savings.savingsRateBps,
    projectedEndBalance30dCents: input.projectedEndBalance30dCents,
  };
}
