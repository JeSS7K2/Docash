import { currencyScale } from '../../utils/fx';
import type { WidgetSnapshot } from '../../state/widgetData';

/** Importe sin símbolo («1.380,00»), para las cifras secundarias de los widgets. */
export function plainAmount(cents: number, snapshot: WidgetSnapshot): string {
  const scale = currencyScale(snapshot.currency);
  return new Intl.NumberFormat(snapshot.locale === 'es' ? 'es-ES' : 'en-US', {
    minimumFractionDigits: scale,
    maximumFractionDigits: scale,
    useGrouping: true,
  }).format(cents / 10 ** scale);
}

/** Ingresos y gastos del mes en curso, a partir de la serie diaria del snapshot. */
export function monthTotals(snapshot: WidgetSnapshot, now = Date.now()) {
  const today = new Date(now);
  return snapshot.flow.reduce((totals, point) => {
    const day = new Date(point.dayMs);
    return day.getFullYear() === today.getFullYear() && day.getMonth() === today.getMonth()
      ? { income: totals.income + point.incomeCents, expense: totals.expense + point.expenseCents }
      : totals;
  }, { income: 0, expense: 0 });
}
