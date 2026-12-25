import { MMKV } from 'react-native-mmkv';
import { formatCents } from '../utils/currency';
import { currencyScale } from '../utils/fx';
import { useSettings, type Locale } from './useSettings';

// Snapshot para los widgets Android. El widget corre en un contexto headless
// que NO puede tocar SQLite con fiabilidad: la app guarda aquí lo ya calculado
// y el widget solo lee MMKV (síncrono).
const store = new MMKV({ id: 'docash-widget' });
const KEY = 'snapshot';

useSettings.subscribe((next, previous) => {
  if (next.securityEnabled !== previous.securityEnabled ||
      next.widgetShowBalance !== previous.widgetShowBalance) {
    store.delete(KEY);
  }
});

export interface WidgetBudgetDTO {
  categoryId: string;
  name: string;
  spentCents: number;
  limitCents: number;
  period: string;
}

export interface WidgetGoalDTO {
  name: string;
  targetCents: number;
  progressCents: number;
}

export interface WidgetStreakDayDTO {
  label: string;
  status: string;
}

export interface WidgetStreakDTO {
  enabled: boolean;
  currentStreak: number;
  bestStreak: number;
  todayConfirmed: boolean;
  week: WidgetStreakDayDTO[];
}

export interface WidgetFlowPointDTO {
  dayMs: number;
  incomeCents: number;
  expenseCents: number;
}

export interface WidgetCategoryDTO {
  id: string;
  name: string;
  kind: string;
}

export interface WidgetSnapshot {
  balanceCents: number;
  currency: string;
  rate: number;
  locale: Locale;
  showBalance: boolean;
  /** Tema activo (para que el widget combine con la app). */
  dark: boolean;
  budgets: WidgetBudgetDTO[];
  goals: WidgetGoalDTO[];
  streak: WidgetStreakDTO | null;
  /** Serie diaria del último año para el gráfico del widget. */
  flow: WidgetFlowPointDTO[];
  categories: WidgetCategoryDTO[];
  /** Historial de notas para el "comentario" rápido. */
  notes: string[];
}

/**
 * Visibilidad efectiva del saldo en el widget. Además de la preferencia del
 * usuario, el bloqueo de seguridad la oculta: el widget vive en la lockscreen
 * y se ve sin desbloquear la app.
 */
export function isWidgetBalanceVisible(): boolean {
  const { widgetShowBalance, securityEnabled } = useSettings.getState();
  return widgetShowBalance && !securityEnabled;
}

/** Snapshot sin importes: nada con céntimos sale de la app cuando se oculta. */
export function redactWidgetSnapshot(snapshot: WidgetSnapshot): WidgetSnapshot {
  return {
    ...snapshot,
    showBalance: false,
    balanceCents: 0,
    budgets: [],
    goals: [],
    flow: [],
    notes: [],
  };
}

export function saveWidgetSnapshot(snapshot: WidgetSnapshot): void {
  // W-01: redactar ANTES de MMKV. Aunque un llamador construya el snapshot
  // con datos reales, en disco solo queda la versión sin importes si la
  // visibilidad (o el bloqueo) la oculta.
  store.set(KEY, JSON.stringify(
    isWidgetBalanceVisible() ? { ...snapshot, showBalance: true } : redactWidgetSnapshot(snapshot),
  ));
}

export function readWidgetSnapshot(): WidgetSnapshot | null {
  const raw = store.getString(KEY);
  if (!raw) {
    return null;
  }
  try {
    const snapshot = JSON.parse(raw) as WidgetSnapshot;
    // Invalidar caché antigua: si la preferencia de saldo (o el bloqueo)
    // cambió desde el último guardado, el snapshot guardado ya no es válido.
    if (snapshot.showBalance !== isWidgetBalanceVisible()) {
      store.delete(KEY);
      return null;
    }
    if (!snapshot.showBalance) {
      const safe = redactWidgetSnapshot(snapshot);
      store.set(KEY, JSON.stringify(safe));
      return safe;
    }
    return snapshot;
  } catch {
    return null;
  }
}

export function formatWidgetMoney(
  baseCents: number,
  currency: string,
  _rate: number,
  locale: Locale,
): string {
  return formatCents(
    baseCents,
    currency,
    locale === 'es' ? 'es-ES' : 'en-US',
    currencyScale(currency),
  );
}

export function formatWidgetBalance(snapshot: WidgetSnapshot | null): string {
  if (!snapshot) {
    return '—';
  }
  return formatWidgetMoney(snapshot.balanceCents, snapshot.currency, snapshot.rate, snapshot.locale);
}
