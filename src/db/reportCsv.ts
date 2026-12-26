import { Q, type Database } from '@nozbe/watermelondb';
import { rangeForPeriod, type PeriodKind } from '../utils/dateRange';
import { toCsv } from '../utils/reportCsv';
import type TransferRecord from './models/TransferRecord';
import type Account from './models/Account';
import type Category from './models/Category';
import type Transaction from './models/Transaction';

export interface ReportOptions {
  period: PeriodKind;
  /** Ancla del periodo (ms). */
  anchorMs: number;
  /** Cuentas incluidas; vacío = todas. */
  accountIds: string[];
  /** Rango exacto [from, to) en lugar del periodo. */
  range?: { from: number; to: number };
  categoryId?: string;
  kinds?: Transaction['kind'][];
}

export interface ReportRow {
  dateKey: string;
  kind: Transaction['kind'];
  account: string;
  /** Moneda de la cuenta de la pata (display). */
  currency: string;
  rate: number | string;
  scale: number;
  originalCurrency: string;
  originalAmount: number | string;
  rateAt: number | string;
  rateMethod: string;
  rateTarget: string;
  category: string;
  /** Para traducir las categorías del sistema al exportar. */
  categoryId?: string;
  note: string;
  amountCents: number;
  amountSigned: number;
}

const tieBreak = (a: Transaction, b: Transaction): number =>
  a.occurredOn - b.occurredOn || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/**
 * Filas del informe para periodo + cuentas, orden determinista
 * (occurred_on asc, id). Sin datos de seguridad ni metadatos ajenos.
 */
export async function buildReportRows(
  db: Database,
  options: ReportOptions,
): Promise<ReportRow[]> {
  const range = options.range ?? rangeForPeriod(options.period, options.anchorMs);
  const clauses: ReturnType<typeof Q.where>[] = [];
  if (range) {
    clauses.push(Q.where('occurred_on', Q.gte(range.from)), Q.where('occurred_on', Q.lt(range.to)));
  }
  if (options.accountIds.length > 0) {
    clauses.push(Q.where('account_id', Q.oneOf(options.accountIds)));
  }
  if (options.categoryId) clauses.push(Q.where('category_id', options.categoryId));
  if (options.kinds) clauses.push(Q.where('kind', Q.oneOf(options.kinds)));
  const [txs, accounts, categories] = await Promise.all([
    db.get<Transaction>('transactions').query(...clauses, Q.sortBy('occurred_on', Q.asc)).fetch(),
    db.get<Account>('accounts').query().fetch(),
    db.get<Category>('categories').query().fetch(),
  ]);
  const accountById = new Map(accounts.map(a => [a.id, a]));
  const categoryById = new Map(categories.map(c => [c.id, c.name]));

  const groups = new Map<string, TransferRecord>();
  const ids = [...new Set(txs.map(t => t.transferGroupId).filter((id): id is string => !!id))];
  for (let i = 0; i < ids.length; i += 500) {
    const batch = await db.get<TransferRecord>('transfers').query(Q.where('id', Q.oneOf(ids.slice(i, i + 500)))).fetch();
    for (const group of batch) groups.set(group.id, group);
  }
  return txs
    .slice()
    .sort(tieBreak)
    .map(t => {
      const account = accountById.get(t.accountId);
      const group = t.transferGroupId ? groups.get(t.transferGroupId) : undefined;
      const snapshot = group ?? t;
      const currency = t.currencyCode ?? account?.currency ?? 'USD';
      return {
        dateKey: t.dateKey,
        kind: t.kind,
        account: account ? account.name : t.accountId,
        currency,
        rate: snapshot.rateNum && snapshot.rateDen ? snapshot.rateNum + '/' + snapshot.rateDen : 1,
        scale: t.currencyScale ?? account?.currencyScale ?? 2,
        originalCurrency: group?.fromCurrencyCode ?? t.originalCurrencyCode ?? '',
        originalAmount: group?.amountCents ?? t.originalAmountCents ?? '',
        rateAt: snapshot.rateAt ?? '',
        rateMethod: snapshot.rateMethod ?? '',
        rateTarget: group?.toCurrencyCode ?? currency,
        category: t.categoryId ? categoryById.get(t.categoryId) ?? t.categoryId : '',
        categoryId: t.categoryId || undefined,
        note: t.note,
        amountCents: t.amountCents,
        amountSigned: t.amountSigned,
      };
    });
}

/** Serializa las filas al CSV del informe (cabecera fija + BOM + CRLF). */
export function reportRowsToCsv(rows: ReportRow[]): string {
  return toCsv(
    rows.map(r => [
      r.dateKey,
      r.kind,
      r.account,
      r.currency,
      r.rate,
      r.category,
      r.note,
      r.amountCents,
      r.amountSigned, r.scale, r.originalCurrency, r.originalAmount, r.rateAt, r.rateMethod, r.rateTarget,
    ]),
  );
}

/** CSV completo para un periodo y conjunto de cuentas. */
export async function exportReportCsv(
  db: Database,
  options: ReportOptions,
): Promise<string> {
  return reportRowsToCsv(await buildReportRows(db, options));
}
