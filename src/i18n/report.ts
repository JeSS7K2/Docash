/**
 * Strings del exportador CSV (P8-01). Archivo aparte para no tocar
 * translations.ts (archivos existentes intocables en esta tarea). Mismo
 * formato {{param}} que el diccionario global; en cubre todas las claves.
 */
export const reportDictionary = {
  en: {
    'report.title': 'Export CSV',
    'report.accounts': 'Accounts',
    'report.allAccounts': 'All accounts',
    'report.accountCount': '{{count}} accounts',
    'report.movements': 'Movements',
    'report.income': 'Income',
    'report.expense': 'Expenses',
    'report.net': 'Net',
    'report.empty': 'No movements in this selection',
    'report.exportPdf': 'Share PDF',
    'report.exportCsv': 'Share CSV',
    'report.shared': 'File shared',
    'report.privacy':
      'Generated on your device: date, type, account, currency, rate and cents. Never includes PIN or security settings.',
    'report.error': 'Could not generate the file',
  },
  es: {
    'report.title': 'Exportar CSV',
    'report.accounts': 'Cuentas',
    'report.allAccounts': 'Todas las cuentas',
    'report.accountCount': '{{count}} cuentas',
    'report.movements': 'Movimientos',
    'report.income': 'Ingresos',
    'report.expense': 'Gastos',
    'report.net': 'Neto',
    'report.empty': 'No hay movimientos en esta selección',
    'report.exportPdf': 'Compartir PDF',
    'report.exportCsv': 'Compartir CSV',
    'report.shared': 'Archivo compartido',
    'report.privacy':
      'Se genera en tu dispositivo: fecha, tipo, cuenta, moneda, tasa y céntimos. Nunca incluye PIN ni ajustes de seguridad.',
    'report.error': 'No se pudo generar el archivo',
  },
} as const;

export type ReportKey = keyof typeof reportDictionary.en;
export type ReportLocale = 'en' | 'es';

export function reportT(
  locale: ReportLocale,
  key: ReportKey,
  params?: Record<string, string | number>,
): string {
  const dict = reportDictionary[locale] ?? reportDictionary.en;
  let value: string = dict[key] ?? reportDictionary.en[key] ?? key;
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      value = value.replace(new RegExp(`{{${k}}}`, 'g'), String(v));
    }
  }
  return value;
}
