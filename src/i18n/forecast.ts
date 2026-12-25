// Diccionario local de previsiones y salud financiera (P5-01/P6-01). Archivo
// nuevo: no toca el i18n global; el integrador puede migrar las claves a
// translations.ts después. `en` es la referencia; `es` cubre las mismas claves.
export const forecastStrings = {
  en: {
    'forecast.title': 'Forecast',
    'forecast.loadError': 'The forecast could not be loaded',
    'forecast.mixedCurrency': 'The selected accounts use different currencies',
    'forecast.noAccounts': 'There are no visible accounts to forecast',
    'forecast.currentBalance': 'Current balance (real)',
    'forecast.projected': 'Projected balance in {{days}} days',
    'forecast.asOf': 'as of {{date}}',
    'forecast.income': 'Income',
    'forecast.expense': 'Expense',
    'forecast.real': 'Real',
    'forecast.scheduled': 'Scheduled',
    'forecast.estimated': 'Estimated',
    'forecast.balance': 'Balance',
    'forecast.assumptions': 'Assumptions',
    'forecast.avgHistory':
      'Historical average over {{days}} days: +{{income}} / -{{expense}} per day',
    'forecast.scheduledAvg':
      '{{count}} scheduled rules in the horizon: +{{income}} / -{{expense}} per day on average',
    'forecast.estimatedFormula': 'Estimated = historical average minus scheduled average (never below 0)',
    'forecast.disclaimer': 'Forecasts are projections: they are never recorded as movements',
    'forecast.health': 'Financial health',
    'forecast.health.score': 'Score {{score}}/100',
    'forecast.health.insufficient': 'Not enough data to score',
    'forecast.health.uncertainty': 'Uncertainty: {{level}}',
    'forecast.health.uncertainty.low': 'Low',
    'forecast.health.uncertainty.medium': 'Medium',
    'forecast.health.uncertainty.high': 'High',
    'forecast.health.runway': 'Runway',
    'forecast.health.runwayDays': '{{days}} days of expenses covered',
    'forecast.health.savings': 'Savings rate',
    'forecast.health.savingsRate': '{{rate}}% of income',
    'forecast.health.forecastRisk': '30-day forecast risk',
    'forecast.health.forecastOk': 'Projected balance stays positive',
    'forecast.health.forecastNegative': 'Projected balance goes negative',
    'forecast.health.noExpenseData': 'No expense data',
    'forecast.health.noIncomeData': 'No income data',
    'forecast.health.forecastFlat': 'No forecast available',
    'forecast.health.recommendations': 'Recommendations',
    'forecast.health.noRecommendations': 'No recommendations: nothing out of threshold',
    'forecast.rec.buildRunway': 'Build your buffer: {{actual}} days covered, target {{threshold}}',
    'forecast.rec.reduceDeficit': 'Spending exceeds income: {{actual}}% savings rate, break even at {{threshold}}',
    'forecast.rec.raiseSavings': 'Savings rate {{actual}}%: aim for {{threshold}}%',
    'forecast.rec.coverScheduled': 'Projected balance {{actual}} in 30 days: reduce spending or reschedule',
  },
  es: {
    'forecast.title': 'Previsión',
    'forecast.loadError': 'No se pudo cargar la previsión',
    'forecast.mixedCurrency': 'Las cuentas seleccionadas usan divisas distintas',
    'forecast.noAccounts': 'No hay cuentas visibles para prever',
    'forecast.currentBalance': 'Saldo actual (real)',
    'forecast.projected': 'Saldo previsto en {{days}} días',
    'forecast.asOf': 'a {{date}}',
    'forecast.income': 'Ingresos',
    'forecast.expense': 'Gastos',
    'forecast.real': 'Real',
    'forecast.scheduled': 'Programado',
    'forecast.estimated': 'Estimado',
    'forecast.balance': 'Saldo',
    'forecast.assumptions': 'Supuestos',
    'forecast.avgHistory':
      'Media histórica de {{days}} días: +{{income}} / -{{expense}} por día',
    'forecast.scheduledAvg':
      '{{count}} reglas programadas en el horizonte: +{{income}} / -{{expense}} por día de media',
    'forecast.estimatedFormula': 'Estimado = media histórica menos media programada (nunca bajo 0)',
    'forecast.disclaimer': 'Las previsiones son proyecciones: nunca se registran como movimientos',
    'forecast.health': 'Salud financiera',
    'forecast.health.score': 'Puntuación {{score}}/100',
    'forecast.health.insufficient': 'Datos insuficientes para puntuar',
    'forecast.health.uncertainty': 'Incertidumbre: {{level}}',
    'forecast.health.uncertainty.low': 'Baja',
    'forecast.health.uncertainty.medium': 'Media',
    'forecast.health.uncertainty.high': 'Alta',
    'forecast.health.runway': 'Autonomía',
    'forecast.health.runwayDays': '{{days}} días de gastos cubiertos',
    'forecast.health.savings': 'Tasa de ahorro',
    'forecast.health.savingsRate': '{{rate}}% de los ingresos',
    'forecast.health.forecastRisk': 'Riesgo del pronóstico a 30 días',
    'forecast.health.forecastOk': 'El saldo proyectado se mantiene positivo',
    'forecast.health.forecastNegative': 'El saldo proyectado se vuelve negativo',
    'forecast.health.noExpenseData': 'Sin datos de gasto',
    'forecast.health.noIncomeData': 'Sin datos de ingreso',
    'forecast.health.forecastFlat': 'Sin pronóstico disponible',
    'forecast.health.recommendations': 'Recomendaciones',
    'forecast.health.noRecommendations': 'Sin recomendaciones: nada fuera del umbral',
    'forecast.rec.buildRunway': 'Refuerza tu colchón: {{actual}} días cubiertos, objetivo {{threshold}}',
    'forecast.rec.reduceDeficit': 'Gastas más de lo que ingresas: tasa de ahorro {{actual}}%, equilibrio en {{threshold}}',
    'forecast.rec.raiseSavings': 'Tasa de ahorro {{actual}}%: apunta a {{threshold}}%',
    'forecast.rec.coverScheduled': 'Saldo proyectado {{actual}} en 30 días: reduce gasto o reprograma',
  },
} as const;

export type ForecastKey = keyof typeof forecastStrings.en;
export type ForecastLocale = 'en' | 'es';

export function translateForecast(
  locale: ForecastLocale,
  key: ForecastKey,
  params?: Record<string, string | number>,
): string {
  const dict = forecastStrings[locale] ?? forecastStrings.en;
  let value: string = dict[key] ?? forecastStrings.en[key];
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      value = value.replace(new RegExp(`{{${k}}}`, 'g'), String(v));
    }
  }
  return value;
}
