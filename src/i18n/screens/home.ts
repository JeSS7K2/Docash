/** Textos de Inicio y Movimientos (pantallas 01, 05 y 44–45 del diseño). */
const en = {
  inMonth: '{{amount}} in {{month}}',
  forecastLink: 'On {{date}} you would have {{amount}}',
  leftToSpend: 'Left to spend',
  perDay: '{{amount}} a day',
  until: 'until {{date}}',
  reviewTitle: 'Did you record everything today?',
  reviewYes: 'Yes, all',
  reviewStreakOne: '1 day on track',
  reviewStreak: '{{count}} days on track',
  activate: 'Activate',
  today: 'Today',
  yesterday: 'Yesterday',
  search: 'Search',
  filtersTitle: 'Filters and period',
  period: 'Period',
  kind: 'Type',
  account: 'Account',
  allAccounts: 'All accounts',
  apply: 'Apply',
  resultsOne: '1 result',
  results: '{{count}} results',
  chart: 'Balance history and forecast',
} as const;

export type HomeKey = keyof typeof en;

const es: Record<HomeKey, string> = {
  inMonth: '{{amount}} en {{month}}',
  forecastLink: 'El {{date}} tendrías {{amount}}',
  leftToSpend: 'Te queda para gastar',
  perDay: '{{amount}} al día',
  until: 'hasta el {{date}}',
  reviewTitle: '¿Anotaste todo lo de hoy?',
  reviewYes: 'Sí, todo',
  reviewStreakOne: 'Llevas 1 día al día',
  reviewStreak: 'Llevas {{count}} días al día',
  activate: 'Activar',
  today: 'Hoy',
  yesterday: 'Ayer',
  search: 'Buscar',
  filtersTitle: 'Filtros y periodo',
  period: 'Periodo',
  kind: 'Tipo',
  account: 'Cuenta',
  allAccounts: 'Todas las cuentas',
  apply: 'Aplicar',
  resultsOne: '1 resultado',
  results: '{{count}} resultados',
  chart: 'Saldo pasado y previsión',
};

export const homeT = (locale: 'en' | 'es', key: HomeKey, params: Record<string, string | number> = {}): string =>
  Object.entries(params).reduce((text, [name, value]) => text.replace(`{{${name}}}`, String(value)), (locale === 'es' ? es : en)[key] as string);

const capitalize = (text: string) => text.replace(/^./, letter => letter.toUpperCase());

/** «Hoy», «Ayer», «Miércoles 23»; con mes cuando no es el mes en curso. */
export function dayLabel(ms: number, locale: 'en' | 'es', nowMs: number = Date.now()): string {
  const date = new Date(ms);
  const now = new Date(nowMs);
  if (date.toDateString() === now.toDateString()) return homeT(locale, 'today');
  if (date.toDateString() === new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1).toDateString()) {
    return homeT(locale, 'yesterday');
  }
  const thisMonth = date.getMonth() === now.getMonth() && date.getFullYear() === now.getFullYear();
  const text = date.toLocaleDateString(locale === 'es' ? 'es-ES' : 'en-US', {
    weekday: 'long', day: 'numeric',
    ...(thisMonth ? {} : { month: 'short' }),
    ...(date.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  });
  return capitalize(text.replace(',', ''));
}

export { capitalize };
