/** Reportes a petición: la IA elige periodo, agrupación y gráfica; las cifras se calculan aquí. */
import { Q, type Database } from '@nozbe/watermelondb';
import type { TranslationKey } from '../i18n';
import type Account from '../db/models/Account';
import type Category from '../db/models/Category';
import type Transaction from '../db/models/Transaction';
import { categoryLabel } from '../ui/categoryLabel';
import { dateKeyFromEpoch, formatCents } from '../utils/currency';
import { currencyScale, isValidCurrencyCode } from '../utils/fx';

export type ReportGroup = 'category' | 'account' | 'month' | 'week' | 'day';
export type ReportType = 'expense' | 'income' | 'both';
export type ReportChart = 'bars' | 'line' | 'donut';

/** Lo que hace falta para exportar el reporte o pedirle una variación al modelo. */
export interface ReportSpec {
  from: string;
  to: string;
  type: ReportType;
  groupBy: ReportGroup;
  accountId?: string;
  categoryId?: string;
  compare?: { from: string; to: string };
}

export interface ReportCardData {
  type: 'report';
  title: string;
  chart: ReportChart;
  /** Nombres de las dos series; con una sola no hay leyenda. */
  legend?: [string, string];
  rows: Array<{ label: string; value: string; amount: number; other?: string; otherAmount?: number }>;
  totals: string[];
  spec: ReportSpec;
}

const MAX_ROWS: Record<ReportGroup, number> = { category: 9, account: 9, day: 31, week: 27, month: 24 };

type Translate = (key: TranslationKey, params?: Record<string, string | number>) => string;

const isDate = (value: unknown): value is string => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day, 12).getMonth() === month - 1;
};
const dateOf = (key: string) => {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day, 12);
};
const range = (value: unknown, today: string): { from: string; to: string } | null => {
  const input = (value ?? {}) as { from?: unknown; to?: unknown };
  const to = input.to === undefined ? today : input.to;
  const from = input.from === undefined && isDate(to) ? `${to.slice(0, 8)}01` : input.from;
  return isDate(from) && isDate(to) && from <= to ? { from, to } : null;
};
const oneOf = <T extends string>(value: unknown, values: readonly T[], fallback: T): T => (values.includes(value as T) ? value as T : fallback);

/** Lunes de la semana. */
const weekOf = (key: string) => {
  const date = dateOf(key);
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  return dateKeyFromEpoch(date.getTime());
};
const bucketOf = (group: ReportGroup, key: string) => (group === 'month' ? key.slice(0, 7) : group === 'week' ? weekOf(key) : key);

/** Todos los periodos del rango, también los vacíos. */
function buckets(group: 'month' | 'week' | 'day', from: string, to: string): string[] {
  const keys: string[] = [];
  const date = dateOf(group === 'week' ? weekOf(from) : group === 'month' ? `${from.slice(0, 7)}-01` : from);
  const last = bucketOf(group, to);
  for (let guard = 0; guard < 800; guard++) {
    const key = bucketOf(group, dateKeyFromEpoch(date.getTime()));
    if (key > last) break;
    keys.push(key);
    if (group === 'month') date.setMonth(date.getMonth() + 1);
    else date.setDate(date.getDate() + (group === 'week' ? 7 : 1));
  }
  return keys;
}

export async function buildReport(
  db: Database,
  input: Record<string, unknown>,
  { t, locale, now = Date.now() }: { t: Translate; locale: string; now?: number },
): Promise<{ data: Record<string, unknown>; card?: ReportCardData } | null> {
  const today = dateKeyFromEpoch(now);
  const current = range(input, today);
  if (!current) return null;
  const compare = input.compare === undefined || input.compare === null ? null : range(input.compare, today);
  if (input.compare && !compare) return null;
  const type = oneOf<ReportType>(input.type, ['expense', 'income', 'both'], 'expense');
  let group = oneOf<ReportGroup>(input.groupBy, ['category', 'account', 'month', 'week', 'day'], 'category');
  // Demasiados puntos no se leen: se agrupa más grueso.
  if (group === 'day' && buckets('day', current.from, current.to).length > MAX_ROWS.day) group = 'week';
  if (group === 'week' && buckets('week', current.from, current.to).length > MAX_ROWS.week) group = 'month';
  const temporal = group === 'month' || group === 'week' || group === 'day';
  // Comparar ya usa la segunda serie: ingresos contra gastos no cabe a la vez.
  const kind: ReportType = compare && type === 'both' ? 'expense' : type;

  const accountId = typeof input.accountId === 'string' ? input.accountId : undefined;
  const categoryId = typeof input.categoryId === 'string' ? input.categoryId : undefined;
  const [accounts, categories] = await Promise.all([
    db.get('accounts').query().fetch() as unknown as Promise<Account[]>,
    db.get('categories').query().fetch() as unknown as Promise<Category[]>,
  ]);
  const read = async ({ from, to }: { from: string; to: string }) => (await db.get('transactions').query(
    Q.where('date_key', Q.gte(from)), Q.where('date_key', Q.lte(to)),
    Q.where('kind', kind === 'both' ? Q.oneOf(['expense', 'income']) : kind),
    ...(accountId ? [Q.where('account_id', accountId)] : []),
    ...(categoryId ? [Q.where('category_id', categoryId)] : []),
  ).fetch()) as unknown as Transaction[];
  const currencyOf = (tx: Transaction) => tx.currencyCode ?? accounts.find(item => item.id === tx.accountId)?.currency ?? 'USD';

  const found = await read(current);
  const previous = compare ? await read(compare) : [];
  // Las divisas no se suman: se informa de una y se dice cuáles quedan fuera.
  const uses = new Map<string, number>();
  for (const tx of [...found, ...previous]) uses.set(currencyOf(tx), (uses.get(currencyOf(tx)) ?? 0) + 1);
  const ranked = [...uses].sort((a, b) => b[1] - a[1]).map(([code]) => code);
  const currency = typeof input.currency === 'string' && isValidCurrencyCode(input.currency) ? input.currency : ranked[0];
  const spec: ReportSpec = { ...current, type: kind, groupBy: group, ...(accountId ? { accountId } : {}), ...(categoryId ? { categoryId } : {}), ...(compare ? { compare } : {}) };
  if (!currency || !ranked.includes(currency)) return { data: { report: spec, rows: [], empty: true, otherCurrencies: ranked } };

  const inCurrency = (list: Transaction[]) => list.filter(tx => currencyOf(tx) === currency);
  const rows = inCurrency(found);
  const before = inCurrency(previous);
  const money = (cents: number) => formatCents(cents, currency, locale === 'es' ? 'es-ES' : 'en-US', currencyScale(currency));
  const units = (cents: number) => cents / 10 ** currencyScale(currency);
  const sum = (list: Transaction[]) => list.reduce((total, tx) => total + tx.amountCents, 0);
  const keyOf = (tx: Transaction) => (group === 'category' ? tx.categoryId ?? '' : group === 'account' ? tx.accountId : bucketOf(group, tx.dateKey));
  const main = kind === 'both' ? rows.filter(tx => tx.kind === 'income') : rows;
  const second = kind === 'both' ? rows.filter(tx => tx.kind === 'expense') : before;
  const two = kind === 'both' || !!compare;

  let keys: string[];
  let secondKeys: string[];
  if (temporal) {
    const unit = group as 'month' | 'week' | 'day';
    keys = buckets(unit, current.from, current.to).slice(-MAX_ROWS[group]);
    // El periodo anterior se alinea por posición: primer mes con primer mes.
    secondKeys = compare ? buckets(unit, compare.from, compare.to).slice(0, keys.length) : keys;
  } else {
    const size = (key: string) => Math.max(sum(main.filter(tx => keyOf(tx) === key)), sum(second.filter(tx => keyOf(tx) === key)));
    keys = [...new Set([...main, ...second].map(keyOf))].sort((a, b) => size(b) - size(a));
    secondKeys = keys;
  }
  const label = (key: string) => {
    if (group === 'category') { const item = categories.find(c => c.id === key); return item ? categoryLabel(item, t) : '—'; }
    if (group === 'account') return accounts.find(a => a.id === key)?.name ?? '—';
    return group === 'month'
      ? dateOf(`${key}-01`).toLocaleDateString(locale, { month: 'short', year: '2-digit' })
      : dateOf(key).toLocaleDateString(locale, { day: 'numeric', month: 'short' });
  };
  let groups = keys.map((key, index) => ({
    label: label(key),
    cents: sum(main.filter(tx => keyOf(tx) === key)),
    other: sum(second.filter(tx => keyOf(tx) === secondKeys[index])),
  }));
  // Lo que no cabe se junta: el total sigue cuadrando.
  if (!temporal && groups.length > MAX_ROWS[group]) {
    const rest = groups.slice(MAX_ROWS[group] - 1);
    groups = [...groups.slice(0, MAX_ROWS[group] - 1), {
      label: t('agent.report.other'), cents: rest.reduce((n, g) => n + g.cents, 0), other: rest.reduce((n, g) => n + g.other, 0),
    }];
  }

  let chart = oneOf<ReportChart>(input.chart, ['bars', 'line', 'donut'], temporal && groups.length > 6 ? 'line' : 'bars');
  if ((chart === 'donut' && (two || temporal)) || (chart === 'line' && (!temporal || groups.length < 2))) chart = 'bars';

  const period = ({ from, to }: { from: string; to: string }) =>
    `${dateOf(from).toLocaleDateString(locale, { day: 'numeric', month: 'short' })} – ${dateOf(to).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' })}`;
  const legend: [string, string] | undefined = kind === 'both'
    ? [t('agent.op.income'), t('agent.op.expense')]
    : compare ? [period(current), period(compare)] : undefined;
  const total = sum(main);
  const otherTotal = sum(second);
  const change = compare && otherTotal ? Math.round(((total - otherTotal) / otherTotal) * 100) : null;
  const totals = kind === 'both'
    ? [`${t('agent.op.income')}: ${money(total)}`, `${t('agent.op.expense')}: ${money(otherTotal)}`, `${t('agent.report.net')}: ${money(total - otherTotal)}`]
    : [`${t('agent.report.total')}: ${money(total)}`, ...(compare ? [`${t('agent.report.before')}: ${money(otherTotal)}${change === null ? '' : ` (${change > 0 ? '+' : ''}${change}%)`}`] : [])];
  const excluded = ranked.filter(code => code !== currency);
  if (excluded.length) totals.push(t('agent.report.excluded', { currencies: excluded.join(', ') }));
  const fallbackTitle = `${t(kind === 'both' ? 'agent.report.both' : kind === 'income' ? 'agent.op.income' : 'agent.op.expense')} · ${period(current)}`;

  return {
    data: {
      report: spec, currency, otherCurrencies: excluded,
      rows: groups.map(g => ({ label: g.label, ...(kind === 'both' ? { income: units(g.cents), expense: units(g.other) } : { amount: units(g.cents), ...(compare ? { previous: units(g.other) } : {}) }) })),
      ...(kind === 'both' ? { income: units(total), expense: units(otherTotal), net: units(total - otherTotal) }
        : { total: units(total), ...(compare ? { previousTotal: units(otherTotal), changePercent: change } : {}) }),
    },
    card: groups.length ? {
      type: 'report',
      title: typeof input.title === 'string' && input.title.trim() ? input.title.trim().slice(0, 60) : fallbackTitle,
      chart,
      ...(legend ? { legend } : {}),
      rows: groups.map(g => ({ label: g.label, value: money(g.cents), amount: g.cents, ...(two ? { other: money(g.other), otherAmount: g.other } : {}) })),
      totals,
      spec,
    } : undefined,
  };
}
