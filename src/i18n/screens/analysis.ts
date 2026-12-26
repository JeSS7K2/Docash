/** Textos de Análisis (Resumen y Previsión) según design/. */
const en = {
  saved: 'You saved',
  overspent: 'You overspent by',
  ofIncome: '{{pct}} of what came in',
  moneyIn: 'Came in',
  moneyOut: 'Went out',
  compare: 'Against the previous period',
  previousValue: 'Previous period: {{amount}}',
  projectedOn: 'On {{date}} you would have',
  lowest: 'Your lowest point: {{amount}} on {{date}}',
  lowestToday: 'Your lowest point: {{amount}} today',
  today: 'Today',
  horizonShort: '{{days}} d',
  todayBalance: "Today's balance",
  scheduledIncome: 'Scheduled income',
  scheduledPayments: 'Scheduled payments',
  scheduledTransfers: 'Scheduled transfers',
  withScheduled: 'With what is scheduled',
  ifSpend: 'If you spend as in the last {{days}} days',
  ifContinue: 'If you carry on as in the last {{days}} days',
  likely: 'Most likely',
  covers: 'If you stopped getting paid today, your balance would cover {{days}} days.',
  coversMore: 'If you stopped getting paid today, your balance would cover more than {{days}} days.',
  chartA11y: 'Projected balance until {{date}}: {{scheduled}} with what is scheduled, {{likely}} most likely.',
} as const;

const es: Record<keyof typeof en, string> = {
  saved: 'Guardaste',
  overspent: 'Gastaste de más',
  ofIncome: '{{pct}} de lo que entró',
  moneyIn: 'Entró',
  moneyOut: 'Salió',
  compare: 'Frente al periodo anterior',
  previousValue: 'Periodo anterior: {{amount}}',
  projectedOn: 'El {{date}} tendrías',
  lowest: 'Tu punto más bajo: {{amount}} el {{date}}',
  lowestToday: 'Tu punto más bajo: {{amount}} hoy',
  today: 'Hoy',
  horizonShort: '{{days}} d',
  todayBalance: 'Saldo de hoy',
  scheduledIncome: 'Ingresos programados',
  scheduledPayments: 'Pagos programados',
  scheduledTransfers: 'Transferencias programadas',
  withScheduled: 'Con lo programado',
  ifSpend: 'Si gastas como en los últimos {{days}} días',
  ifContinue: 'Si sigues como en los últimos {{days}} días',
  likely: 'Lo más probable',
  covers: 'Si dejaras de cobrar hoy, tu saldo cubriría {{days}} días.',
  coversMore: 'Si dejaras de cobrar hoy, tu saldo cubriría más de {{days}} días.',
  chartA11y: 'Saldo previsto hasta el {{date}}: {{scheduled}} con lo programado, {{likely}} lo más probable.',
};

export const analysisT = (
  locale: 'en' | 'es',
  key: keyof typeof en,
  params: Record<string, string | number> = {},
): string =>
  Object.entries(params).reduce(
    (text, [name, value]) => text.replace(`{{${name}}}`, String(value)),
    (locale === 'es' ? es : en)[key] as string,
  );

export const analysisStrings = { en, es };
