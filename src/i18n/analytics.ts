// Diccionario local de estadísticas (P3-02). Archivo nuevo: no toca el i18n
// global; el integrador puede migrar estas claves a translations.ts después.
// `en` es la referencia; `es` cubre las mismas claves (el test lo verifica).
export const analyticsStrings = {
  en: {
    'analytics.title': 'Analytics',
    'analytics.prev': 'Previous period',
    'analytics.next': 'Next period',
    'analytics.period.month': 'Month',
    'analytics.period.year': 'Year',
    'analytics.income': 'Income',
    'analytics.expense': 'Expenses',
    'analytics.net': 'Net',
    'analytics.savingsRate': 'Savings rate',
    'analytics.noSavings': 'No income in this period',
    'analytics.vsPrevious': 'vs previous period',
    'analytics.noPrevious': 'No previous data to compare',
    'analytics.categories': 'Expenses by category',
    'analytics.others': 'Others',
    'analytics.empty': 'No movements in this period',
    'analytics.loadError': 'Analytics could not be loaded',
    'analytics.legendA11y': '{{name}}: {{amount}}, {{pct}}% of expenses',
    'analytics.barsA11y':
      'Comparison with previous period. Income {{incomeCurrent}} versus {{incomePrevious}}. Expenses {{expenseCurrent}} versus {{expensePrevious}}.',
    'analytics.current': 'Current',
    'analytics.previous': 'Previous',
  },
  es: {
    'analytics.title': 'Estadísticas',
    'analytics.prev': 'Periodo anterior',
    'analytics.next': 'Periodo siguiente',
    'analytics.period.month': 'Mes',
    'analytics.period.year': 'Año',
    'analytics.income': 'Ingresos',
    'analytics.expense': 'Gastos',
    'analytics.net': 'Neto',
    'analytics.savingsRate': 'Tasa de ahorro',
    'analytics.noSavings': 'Sin ingresos en este periodo',
    'analytics.vsPrevious': 'vs periodo anterior',
    'analytics.noPrevious': 'Sin datos previos para comparar',
    'analytics.categories': 'Gastos por categoría',
    'analytics.others': 'Otros',
    'analytics.empty': 'No hay movimientos en este periodo',
    'analytics.loadError': 'No se pudieron cargar las estadísticas',
    'analytics.legendA11y': '{{name}}: {{amount}}, {{pct}}% de los gastos',
    'analytics.barsA11y':
      'Comparación con el periodo anterior. Ingresos {{incomeCurrent}} frente a {{incomePrevious}}. Gastos {{expenseCurrent}} frente a {{expensePrevious}}.',
    'analytics.current': 'Actual',
    'analytics.previous': 'Anterior',
  },
} as const;

export type AnalyticsKey = keyof typeof analyticsStrings.en;
export type AnalyticsLocale = 'en' | 'es';

export function translateAnalytics(
  locale: AnalyticsLocale,
  key: AnalyticsKey,
  params?: Record<string, string | number>,
): string {
  const dict = analyticsStrings[locale] ?? analyticsStrings.en;
  let value: string = dict[key] ?? analyticsStrings.en[key];
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      value = value.replace(new RegExp(`{{${k}}}`, 'g'), String(v));
    }
  }
  return value;
}
