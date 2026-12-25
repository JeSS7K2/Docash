// Diccionario local del calendario (P4-01). Archivo nuevo: no toca el i18n
// global; el integrador puede migrar estas claves a translations.ts después.
// `en` es la referencia; `es` cubre las mismas claves (el test lo verifica).
export const calendarStrings = {
  en: {
    'calendar.title': 'Calendar',
    'calendar.prevMonth': 'Previous month',
    'calendar.nextMonth': 'Next month',
    'calendar.today': 'Today',
    'calendar.real': 'Real',
    'calendar.scheduled': 'Scheduled',
    'calendar.emptyDay': 'Nothing on this day',
    'calendar.noNote': 'Movement',
    'calendar.dayA11y': '{{real}} real, {{scheduled}} scheduled',
    'calendar.loadError': 'The calendar could not be loaded',
  },
  es: {
    'calendar.title': 'Calendario',
    'calendar.prevMonth': 'Mes anterior',
    'calendar.nextMonth': 'Mes siguiente',
    'calendar.today': 'Hoy',
    'calendar.real': 'Real',
    'calendar.scheduled': 'Previsto',
    'calendar.emptyDay': 'Nada este día',
    'calendar.noNote': 'Movimiento',
    'calendar.dayA11y': '{{real}} real, {{scheduled}} previsto',
    'calendar.loadError': 'No se pudo cargar el calendario',
  },
} as const;

export type CalendarKey = keyof typeof calendarStrings.en;
export type CalendarLocale = 'en' | 'es';

export function translateCalendar(
  locale: CalendarLocale,
  key: CalendarKey,
  params?: Record<string, string | number>,
): string {
  const dict = calendarStrings[locale] ?? calendarStrings.en;
  let value: string = dict[key] ?? calendarStrings.en[key];
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      value = value.replace(new RegExp(`{{${k}}}`, 'g'), String(v));
    }
  }
  return value;
}
