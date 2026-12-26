/** El contenido del reporte, una sola vez, para el PDF y el Excel. */
import type { ReportRow } from '../db/reportCsv';
import { reportT, type ReportLocale } from '../i18n/report';
import { translate } from '../i18n';
import { categoryLabel } from '../ui/categoryLabel';
import { formatCents, sumSafeCents } from '../utils/currency';
import { currencyScale, isValidCurrencyCode } from '../utils/fx';
import type { Cell, Sheet } from './xlsx';

export interface ReportTable {
  title: string;
  columns: Array<{ header: string; width: number; align?: 'left' | 'right'; amount?: boolean }>;
  rows: string[][];
}
export interface ReportChartData {
  title: string;
  legend?: [string, string];
  bars: Array<{ label: string; amount: number; display: string; other?: number; otherDisplay?: string }>;
}
export interface ReportDocument {
  lang: 'es' | 'en';
  title: string;
  period: string;
  tagline: string;
  generated: string;
  footer: string;
  note?: string;
  createdAt: Date;
  pageLabel: (page: number, pages: number) => string;
  kpis: Array<{ label: string; value: string; tone?: 'income' | 'expense' }>;
  charts?: ReportChartData[];
  tables: ReportTable[];
}
/** Lo que se veía en el chat (agrupación y comparación), si el reporte viene de allí. */
export interface ReportOverview {
  title: string;
  totals: string[];
  legend?: [string, string];
  rows: ReportChartData['bars'] | Array<{ label: string; value: string; amount: number; other?: string; otherAmount?: number }>;
}
export interface ReportContext {
  locale: ReportLocale;
  period: string;
  title?: string;
  overview?: ReportOverview;
  /** Si el reporte se filtró a un solo sentido, no se muestran totales del otro. */
  type?: 'expense' | 'income' | 'both';
  now?: Date;
}

const decimalsOf = (currency: string, fallback: number) => (isValidCurrencyCode(currency) ? currencyScale(currency) : fallback);

function model(rows: ReportRow[], { locale, now = new Date() }: ReportContext) {
  const t = (key: Parameters<typeof translate>[1], params?: Record<string, string | number>) => translate(locale, key, params);
  const name = (row: ReportRow) => (row.categoryId ? categoryLabel({ id: row.categoryId, name: row.category }, t) : row.category);
  const type = (row: ReportRow) => t(row.kind === 'income' ? 'agent.op.income' : row.kind === 'expense' ? 'agent.op.expense' : 'agent.op.transfer');
  const currencies = [...new Set(rows.map(row => row.currency))].sort();
  // Las transferencias mueven dinero entre cuentas propias: no son ingreso ni gasto.
  const summary = currencies.map(currency => {
    const group = rows.filter(row => row.currency === currency);
    const income = sumSafeCents(group.filter(row => row.kind === 'income').map(row => row.amountCents));
    const expense = sumSafeCents(group.filter(row => row.kind === 'expense').map(row => row.amountCents));
    const byCategory = new Map<string, number>();
    for (const row of group) if (row.kind === 'expense') byCategory.set(name(row), (byCategory.get(name(row)) ?? 0) + row.amountCents);
    return { currency, scale: decimalsOf(currency, group[0].scale), income, expense, count: group.length, categories: [...byCategory].sort((a, b) => b[1] - a[1]) };
  });
  return { t, name, type, summary, now };
}

export function buildReportDocument(rows: ReportRow[], context: ReportContext): ReportDocument {
  const { locale, period, overview } = context;
  const { t, name, type, summary, now } = model(rows, context);
  const money = (cents: number, currency: string, scale: number) => formatCents(cents, currency, locale === 'es' ? 'es-ES' : 'en-US', scale);
  const many = summary.length > 1;
  const charts: ReportChartData[] = [];
  if (overview?.rows.length) {
    charts.push({
      title: overview.title === context.title ? t('report.doc.summary') : overview.title, legend: overview.legend,
      bars: (overview.rows as Array<{ label: string; value: string; amount: number; other?: string; otherAmount?: number }>)
        .map(row => ({ label: row.label, amount: row.amount, display: row.value, other: row.otherAmount, otherDisplay: row.other })),
    });
  } else {
    for (const item of summary) {
      if (!item.categories.length) continue;
      charts.push({
        title: `${t('report.doc.byCategory')}${many ? ` · ${item.currency}` : ''}`,
        bars: item.categories.slice(0, 10).map(([label, cents]) => ({ label, amount: cents, display: money(cents, item.currency, item.scale) })),
      });
    }
  }
  return {
    lang: locale,
    title: context.title ?? t('report.doc.title'),
    period,
    tagline: t('report.doc.tagline'),
    generated: t('report.doc.generated', { date: now.toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' }) }),
    footer: t('report.doc.footer'),
    note: rows.some(row => row.kind === 'transfer') ? t('report.doc.transfers') : undefined,
    createdAt: now,
    pageLabel: (page, pages) => t('report.doc.page', { page, pages }),
    kpis: summary.flatMap(item => {
      const suffix = many ? ` · ${item.currency}` : '';
      const income = { label: `${reportT(locale, 'report.income')}${suffix}`, value: money(item.income, item.currency, item.scale), tone: 'income' as const };
      const expense = { label: `${reportT(locale, 'report.expense')}${suffix}`, value: money(item.expense, item.currency, item.scale), tone: 'expense' as const };
      if (context.type === 'income') return [income];
      if (context.type === 'expense') return [expense];
      return [income, expense, { label: `${reportT(locale, 'report.net')}${suffix}`, value: money(item.income - item.expense, item.currency, item.scale) }];
    }),
    charts,
    tables: rows.length ? [{
      title: `${t('report.doc.movements')} (${rows.length})`,
      columns: [
        { header: t('report.doc.date'), width: 62 }, { header: t('report.doc.type'), width: 68 }, { header: t('report.doc.account'), width: 80 },
        { header: t('report.doc.category'), width: 88 }, { header: t('report.doc.note'), width: 122 }, { header: t('report.doc.amount'), width: 95, align: 'right' as const, amount: true },
      ],
      rows: rows.map(row => [row.dateKey, type(row), row.account, name(row), row.note, money(row.amountSigned, row.currency, row.scale)]),
    }] : [],
  };
}

export function buildReportSheets(rows: ReportRow[], context: ReportContext): Sheet[] {
  const { locale, period, overview } = context;
  const { t, name, type, summary } = model(rows, context);
  const amount = (cents: number, scale: number): Cell => ({ number: cents / 10 ** scale, decimals: scale });
  const title = context.title ?? t('report.doc.title');
  const intro: Cell[][] = [[{ text: `Docash · ${title}`, style: 'title' }], [{ text: period, style: 'muted' }], []];
  const sheets: Sheet[] = [{
    name: t('report.doc.summary'), widths: [32, 18, 18, 18], intro,
    header: [t('report.doc.currency'), reportT(locale, 'report.income'), reportT(locale, 'report.expense'), reportT(locale, 'report.net')],
    rows: [
      ...summary.map(item => [{ text: item.currency }, amount(item.income, item.scale), amount(item.expense, item.scale), amount(item.income - item.expense, item.scale)]),
      [],
      [{ text: t('report.doc.byCategory'), style: 'bold' }],
      ...summary.flatMap(item => item.categories.map(([label, cents]) => [{ text: label }, amount(cents, item.scale), { text: item.currency }] as Cell[])),
    ],
  }];
  if (overview?.rows.length) {
    const data = overview.rows as Array<{ label: string; amount: number; otherAmount?: number }>;
    const scale = summary[0]?.scale ?? 2;
    sheets.push({
      name: t('report.doc.report'), widths: [32, 22, 22], intro: [[{ text: overview.title, style: 'title' }], ...overview.totals.map(line => [{ text: line }] as Cell[]), []],
      header: [t('report.doc.group'), overview.legend?.[0] ?? t('report.doc.amount'), ...(overview.legend ? [overview.legend[1]] : [])],
      rows: data.map(row => [{ text: row.label }, amount(row.amount, scale), ...(overview.legend ? [amount(row.otherAmount ?? 0, scale)] : [])]),
    });
  }
  sheets.push({
    name: t('report.doc.movements'), widths: [13, 14, 20, 22, 40, 10, 16], filter: true,
    header: [t('report.doc.date'), t('report.doc.type'), t('report.doc.account'), t('report.doc.category'), t('report.doc.note'), t('report.doc.currency'), t('report.doc.amount')],
    rows: rows.map(row => [{ date: row.dateKey }, { text: type(row) }, { text: row.account }, { text: name(row) }, { text: row.note }, { text: row.currency }, amount(row.amountSigned, row.scale)]),
  });
  return sheets;
}
