// Serie diaria de ingresos y gastos para el gráfico de flujo del Home.
export type FlowRange = '1W' | '1M' | '3M' | '6M' | '1Y';

export const FLOW_RANGES: FlowRange[] = ['1W', '1M', '3M', '6M', '1Y'];

const DAYS: Record<FlowRange, number> = { '1W': 7, '1M': 30, '3M': 90, '6M': 180, '1Y': 365 };
export function localDayAtOffset(ms: number, offset: number): number {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + offset).getTime();
}

export interface FlowPoint {
  label: string;
  incomeCents: number;
  expenseCents: number;
}

interface TxLike {
  occurredOn: number;
  amountCents: number;
  kind: string;
}

export function rangeDays(range: FlowRange): number {
  return DAYS[range];
}

function startOfDay(ms: number): number {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** Serie de `days` días (terminando hoy), con ingresos y gastos sumados por día. */
export function buildDailyFlow(
  range: FlowRange,
  txs: TxLike[],
  locale: 'en' | 'es',
  nowMs: number = Date.now(),
): FlowPoint[] {
  const days = DAYS[range];
  const end = startOfDay(nowMs);
  const indices = new Map<number, number>();
  const loc = locale === 'es' ? 'es-ES' : 'en-US';
  const buckets: FlowPoint[] = Array.from({ length: days }, (_, i) => {
    const d = new Date(localDayAtOffset(end, i - days + 1));
    indices.set(d.getTime(), i);
    return {
      label:
        range === '1W'
          ? d.toLocaleDateString(loc, { weekday: 'short' })
          : String(d.getDate()),
      incomeCents: 0,
      expenseCents: 0,
    };
  });
  for (const tx of txs) {
    if (tx.kind !== 'income' && tx.kind !== 'expense') {
      continue;
    }
    const day = startOfDay(tx.occurredOn);
    const idx = indices.get(day);
    if (idx === undefined) {
      continue;
    }
    if (tx.kind === 'income') {
      buckets[idx].incomeCents += tx.amountCents;
    } else {
      buckets[idx].expenseCents += tx.amountCents;
    }
  }
  return buckets;
}

/** Saldo al cierre de cada día del rango (termina hoy), en céntimos. */
export function buildBalanceSeries(
  range: FlowRange,
  balanceCents: number,
  txs: { occurredOn: number; signedCents: number }[],
  nowMs: number = Date.now(),
): { date: number; cents: number }[] {
  const days = DAYS[range];
  const series = Array.from({ length: days }, (_, i) => ({ date: localDayAtOffset(nowMs, i - days + 1), cents: balanceCents }));
  const signedByDay = new Map<number, number>();
  let later = 0; // Posfechados: el saldo total ya los incluye.
  const tomorrow = localDayAtOffset(nowMs, 1);
  for (const tx of txs) {
    if (tx.occurredOn >= tomorrow) {
      later += tx.signedCents;
    } else {
      const day = startOfDay(tx.occurredOn);
      signedByDay.set(day, (signedByDay.get(day) ?? 0) + tx.signedCents);
    }
  }
  let cents = balanceCents - later;
  for (let i = days - 1; i >= 0; i--) {
    series[i].cents = cents;
    cents -= signedByDay.get(series[i].date) ?? 0;
  }
  return series;
}

export interface BudgetLeft {
  leftCents: number;
  perDayCents: number;
  /** Parte gastada del total, entre 0 y 1. */
  spentRatio: number;
  /** Último día del periodo. */
  until: number;
}

/** «Te queda para gastar» de los presupuestos mensuales; null si no hay. */
export function budgetLeft(
  items: { amountCents: number; spentCents: number }[],
  nowMs: number = Date.now(),
): BudgetLeft | null {
  const total = items.reduce((sum, item) => sum + item.amountCents, 0);
  if (total <= 0) {
    return null;
  }
  const spent = items.reduce((sum, item) => sum + item.spentCents, 0);
  const now = new Date(nowMs);
  const until = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  const daysLeft = until.getDate() - now.getDate() + 1;
  return {
    leftCents: total - spent,
    perDayCents: Math.max(0, Math.floor((total - spent) / daysLeft)),
    spentRatio: Math.min(1, Math.max(0, spent / total)),
    until: until.getTime(),
  };
}
