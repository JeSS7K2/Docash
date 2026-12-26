import { Q, type Database } from '@nozbe/watermelondb';
import type { EpochRange } from '../utils/dateRange';
import { dateKeyFromEpoch } from '../utils/currency';
import { rangeDays, type FlowRange } from '../utils/flow';
import type Account from './models/Account';
import type Category from './models/Category';
import type Transaction from './models/Transaction';
import { findRecord } from './records';

export interface PieSlice {
  categoryId: string;
  name: string;
  color: string;
  totalCents: number;
}

export interface DailyFlowTx {
  occurredOn: number;
  amountCents: number;
  kind: 'income' | 'expense';
}

const txs = (db: Database) => db.get<Transaction>('transactions');

/** SQLite real tiene `_dispatcherType`; LokiJS (Jest) no soporta SQL crudo. */
function isSqlite(db: Database): boolean {
  const adapter = db.adapter as unknown as {
    underlyingAdapter?: { _dispatcherType?: unknown };
  };
  return typeof adapter.underlyingAdapter?._dispatcherType === 'string';
}

async function rawRows(
  db: Database,
  sql: string,
  args: Array<string | number> = [],
): Promise<Record<string, unknown>[]> {
  const rows = await txs(db).query(Q.unsafeSqlQuery(sql, args)).unsafeFetchRaw();
  return rows as Record<string, unknown>[];
}

function toInt(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
    throw new Error('Invalid aggregate in cents');
  }
  return value;
}

function rangeClauses(range: EpochRange | null): ReturnType<typeof Q.where>[] {
  if (!range) {
    return [];
  }
  return [Q.where('occurred_on', Q.gte(range.from)), Q.where('occurred_on', Q.lt(range.to))];
}

function txQueryInRange(db: Database, range: EpochRange | null, accountId?: string | null) {
  const clauses = rangeClauses(range);
  if (accountId) {
    clauses.push(Q.where('account_id', accountId));
  }
  return txs(db).query(...clauses, Q.sortBy('occurred_on', Q.desc));
}

/** Cuentas visibles ordenadas. Reactivo. */
export function observeAccounts(db: Database) {
  return db
    .get<Account>('accounts')
    .query(Q.where('is_archived', false), Q.sortBy('sort_order', Q.asc))
    .observe();
}

/** Transacciones en un rango [from,to) por occurred_on; null = todas. Reactivo. */
export function observeTransactionsInRange(
  db: Database,
  range: EpochRange | null,
  accountId?: string | null,
) {
  return txQueryInRange(db, range, accountId).observeWithColumns([
    'amount_cents',
    'amount_signed',
    'category_id',
    'note',
    'occurred_on',
    'kind',
    'account_id',
    'transfer_group_id',
  ]);
}

/** Misma query que observeTransactionsInRange, one-shot (para listas/export). */
export async function fetchTransactionsInRange(
  db: Database,
  range: EpochRange | null,
  accountId?: string | null,
) {
  return txQueryInRange(db, range, accountId).fetch();
}

/** Gasto de una categoría en un rango [from,to); null = todos los tiempos. */
export async function getCategorySpentInRange(
  db: Database,
  categoryId: string,
  range: EpochRange | null,
): Promise<number> {
  if (isSqlite(db)) {
    let sql =
      "SELECT COALESCE(SUM(amount_cents), 0) AS total FROM transactions WHERE kind = 'expense' AND category_id = ? AND _status != 'deleted'";
    const args: Array<string | number> = [categoryId];
    if (range) {
      sql += ' AND occurred_on >= ? AND occurred_on < ?';
      args.push(range.from, range.to);
    }
    const rows = await rawRows(db, sql, args);
    return toInt(rows[0]?.total);
  }
  const rows = await txs(db)
    .query(
      ...rangeClauses(range),
      Q.where('kind', 'expense'),
      Q.where('category_id', categoryId),
    )
    .fetch();
  return rows.reduce((acc, t) => toInt(acc + t.amountCents), 0);
}

/** Fecha (ms) de la transacción más antigua, o null si no hay ninguna. */
export async function getEarliestTransactionDate(db: Database, accountId?: string | string[] | null): Promise<number | null> {
  const accountIds = Array.isArray(accountId) ? accountId : accountId ? [accountId] : [];
  const rows = await txs(db).query(
    ...(accountIds.length ? [Q.where('account_id', Q.oneOf(accountIds))] : []),
    Q.sortBy('occurred_on', Q.asc),
    Q.take(1),
  ).fetch();
  return rows.length > 0 ? rows[0].occurredOn : null;
}

/**
 * Balance = initial_balance + SUM(amount_signed). One-shot.
 * En SQLite suma en SQL; fallback JS para LokiJS (tests).
 */
export async function getAccountBalance(db: Database, account: Account): Promise<number> {
  if (isSqlite(db)) {
    const rows = await rawRows(
      db,
      "SELECT COALESCE(SUM(amount_signed), 0) AS total FROM transactions WHERE account_id = ? AND _status != 'deleted'",
      [account.id],
    );
    return toInt(account.initialBalance + toInt(rows[0]?.total));
  }
  const rows = await txs(db).query(Q.where('account_id', account.id)).fetch();
  let signed = 0;
  for (const t of rows) {
    signed += t.amountSigned;
  }
  return toInt(account.initialBalance + signed);
}

async function slicesFromTotals(
  db: Database,
  totals: Map<string, number>,
): Promise<PieSlice[]> {
  const slices: PieSlice[] = [];
  for (const [categoryId, totalCents] of totals) {
    let name = categoryId;
    let color = '#BDBDBD';
    try {
      const cat = await findRecord<Category>(db, 'categories', categoryId);
      name = cat.name;
      color = cat.color;
    } catch {
      // Categoría borrada: se conserva el total bajo el id.
    }
    slices.push({ categoryId, name, color, totalCents });
  }
  slices.sort((a, b) => b.totalCents - a.totalCents || a.categoryId.localeCompare(b.categoryId));
  return slices;
}

async function buildPie(
  db: Database,
  rows: Transaction[],
): Promise<PieSlice[]> {
  const totals = new Map<string, number>();
  for (const t of rows) {
    if (!t.categoryId) {
      continue;
    }
    totals.set(t.categoryId, toInt((totals.get(t.categoryId) ?? 0) + t.amountCents));
  }
  return slicesFromTotals(db, totals);
}

async function getPieSql(
  db: Database,
  whereSql: string,
  args: Array<string | number>,
): Promise<PieSlice[]> {
  const rows = await rawRows(
    db,
    `SELECT category_id, SUM(amount_cents) AS total_cents FROM transactions WHERE kind = 'expense' AND category_id IS NOT NULL AND _status != 'deleted'${whereSql} GROUP BY category_id`,
    args,
  );
  const totals = new Map<string, number>();
  for (const row of rows) {
    const categoryId = row.category_id;
    if (typeof categoryId !== 'string' || !categoryId) {
      continue;
    }
    totals.set(categoryId, (totals.get(categoryId) ?? 0) + toInt(row.total_cents));
  }
  return slicesFromTotals(db, totals);
}

/**
 * Agregado de gastos por categoría para el pie mensual. One-shot.
 * Las categorías con >8 slices se agrupan en UI ("Otros").
 */
export async function getPieMonth(
  db: Database,
  monthKey: string,
  accountId?: string | null,
): Promise<PieSlice[]> {
  if (isSqlite(db)) {
    let whereSql = ' AND month_key = ?';
    const args: Array<string | number> = [monthKey];
    if (accountId) {
      whereSql += ' AND account_id = ?';
      args.push(accountId);
    }
    return getPieSql(db, whereSql, args);
  }
  const clauses: ReturnType<typeof Q.where>[] = [
    Q.where('month_key', monthKey),
    Q.where('kind', 'expense'),
  ];
  if (accountId) {
    clauses.push(Q.where('account_id', accountId));
  }
  return buildPie(db, await txs(db).query(...clauses).fetch());
}

/** Igual que getPieMonth pero por rango [from,to); null = todos los tiempos. */
export async function getPieInRange(
  db: Database,
  range: EpochRange | null,
  accountId?: string | null,
): Promise<PieSlice[]> {
  if (isSqlite(db)) {
    let whereSql = '';
    const args: Array<string | number> = [];
    if (range) {
      whereSql += ' AND occurred_on >= ? AND occurred_on < ?';
      args.push(range.from, range.to);
    }
    if (accountId) {
      whereSql += ' AND account_id = ?';
      args.push(accountId);
    }
    return getPieSql(db, whereSql, args);
  }
  const clauses: ReturnType<typeof Q.where>[] = [
    ...rangeClauses(range),
    Q.where('kind', 'expense'),
  ];
  if (accountId) {
    clauses.push(Q.where('account_id', accountId));
  }
  return buildPie(db, await txs(db).query(...clauses).fetch());
}

function startOfLocalDay(ms: number): number {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

function localMidnightFromKey(key: string): number {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d).getTime();
}

/**
 * Movimientos agregados por día local y kind para la serie de flujo.
 * En SQLite agrupa con GROUP BY date_key (sin cargar todas las filas);
 * fallback JS para LokiJS (tests).
 */
export async function getDailyFlowTransactions(
  db: Database,
  range: FlowRange,
  nowMs: number = Date.now(),
  accountId?: string | string[] | null,
): Promise<DailyFlowTx[]> {
  const days = rangeDays(range);
  const endDay = startOfLocalDay(nowMs);
  const first = new Date(endDay);
  const startDay = first.setDate(first.getDate() - days + 1);

  if (isSqlite(db)) {
    const accountIds = Array.isArray(accountId) ? accountId : accountId ? [accountId] : [];
    const rows = await rawRows(
      db,
      `SELECT date_key, kind, SUM(amount_cents) AS total FROM transactions WHERE kind IN ('income', 'expense') AND date_key >= ? AND date_key <= ? AND _status != 'deleted'${accountIds.length ? ` AND account_id IN (${accountIds.map(() => '?').join(',')})` : ''} GROUP BY date_key, kind`,
      [dateKeyFromEpoch(startDay), dateKeyFromEpoch(endDay), ...accountIds],
    );
    const result: DailyFlowTx[] = [];
    for (const row of rows) {
      if ((row.kind !== 'income' && row.kind !== 'expense') || typeof row.date_key !== 'string') {
        continue;
      }
      const occurredOn = localMidnightFromKey(row.date_key);
      if (!Number.isFinite(occurredOn)) {
        continue;
      }
      result.push({ occurredOn, amountCents: toInt(row.total), kind: row.kind });
    }
    return result;
  }

  const rows = await txs(db).query(
    Q.where('date_key', Q.gte(dateKeyFromEpoch(startDay))),
    Q.where('date_key', Q.lte(dateKeyFromEpoch(endDay))),
    Q.where('kind', Q.oneOf(['income', 'expense'])),
    ...(Array.isArray(accountId) ? [Q.where('account_id', Q.oneOf(accountId))] : accountId ? [Q.where('account_id', accountId)] : []),
  ).fetch();
  const totals = new Map<string, DailyFlowTx>();
  for (const tx of rows) {
    if (tx.kind !== 'income' && tx.kind !== 'expense') continue;
    const key = tx.dateKey + tx.kind;
    const amountCents = toInt((totals.get(key)?.amountCents ?? 0) + tx.amountCents);
    totals.set(key, { occurredOn: localMidnightFromKey(tx.dateKey), kind: tx.kind, amountCents });
  }
  return Array.from(totals.values());
}

/** Saldo antes de la medianoche local indicada para un conjunto de cuentas. */
export async function getBalanceBefore(
  db: Database,
  accountIds: string[],
  beforeMs: number,
  initialBalanceCents: number,
): Promise<number> {
  if (accountIds.length === 0) return initialBalanceCents;
  if (isSqlite(db)) {
    const rows = await rawRows(db,
      `SELECT COALESCE(SUM(amount_signed),0) AS total FROM transactions WHERE _status != 'deleted' AND occurred_on < ? AND account_id IN (${accountIds.map(() => '?').join(',')})`,
      [beforeMs, ...accountIds],
    );
    return toInt(initialBalanceCents + toInt(rows[0]?.total));
  }
  const rows = await txs(db).query(
    Q.where('account_id', Q.oneOf(accountIds)),
    Q.where('occurred_on', Q.lt(beforeMs)),
  ).fetch();
  let total = initialBalanceCents;
  for (const row of rows) total = toInt(total + row.amountSigned);
  return total;
}

/** Flujo firmado diario para construir saldos en la gráfica de Home. */
export async function getDailyBalanceTransactions(
  db: Database,
  range: FlowRange,
  nowMs: number = Date.now(),
  accountIds: string[] = [],
): Promise<Array<{ occurredOn: number; amountCents: number; amountSigned: number; kind: 'income' | 'expense' | 'transfer' }>> {
  const endDay = startOfLocalDay(nowMs);
  const from = new Date(endDay);
  from.setDate(from.getDate() - rangeDays(range) + 1);
  const fromKey = dateKeyFromEpoch(from.getTime());
  const toKey = dateKeyFromEpoch(endDay);
  const scopeSql = accountIds.length ? ` AND account_id IN (${accountIds.map(() => '?').join(',')})` : '';
  if (isSqlite(db)) {
    const rows = await rawRows(db,
      `SELECT date_key, kind, SUM(amount_cents) AS total, SUM(amount_signed) AS signed FROM transactions WHERE kind IN ('income','expense','transfer') AND date_key >= ? AND date_key <= ? AND _status != 'deleted'${scopeSql} GROUP BY date_key, kind`,
      [fromKey, toKey, ...accountIds],
    );
    return rows.flatMap(row => {
      if (typeof row.date_key !== 'string' || (row.kind !== 'income' && row.kind !== 'expense' && row.kind !== 'transfer')) return [];
      return [{ occurredOn: localMidnightFromKey(row.date_key), kind: row.kind, amountCents: toInt(row.total), amountSigned: toInt(row.signed) }];
    });
  }
  const rows = await txs(db).query(
    Q.where('date_key', Q.gte(fromKey)),
    Q.where('date_key', Q.lte(toKey)),
    Q.where('kind', Q.oneOf(['income', 'expense', 'transfer'])),
    ...(accountIds.length ? [Q.where('account_id', Q.oneOf(accountIds))] : []),
  ).fetch();
  const totals = new Map<string, { occurredOn: number; kind: 'income' | 'expense' | 'transfer'; amountCents: number; amountSigned: number }>();
  for (const tx of rows) {
    if (tx.kind !== 'income' && tx.kind !== 'expense' && tx.kind !== 'transfer') continue;
    const key = `${tx.dateKey}:${tx.kind}`;
    const current = totals.get(key);
    totals.set(key, {
      occurredOn: localMidnightFromKey(tx.dateKey), kind: tx.kind,
      amountCents: toInt((current?.amountCents ?? 0) + tx.amountCents),
      amountSigned: toInt((current?.amountSigned ?? 0) + tx.amountSigned),
    });
  }
  return Array.from(totals.values());
}

export async function getPeriodTotals(db: Database, range: EpochRange | null, accountId?: string | string[] | null) {
  const accountIds = Array.isArray(accountId) ? accountId : accountId ? [accountId] : [];
  if (isSqlite(db)) {
    const where = `${range ? ' AND occurred_on >= ? AND occurred_on < ?' : ''}${accountIds.length ? ` AND account_id IN (${accountIds.map(() => '?').join(',')})` : ''}`;
    const [row] = await rawRows(db,
      `SELECT COALESCE(SUM(CASE WHEN kind='income' THEN amount_cents ELSE 0 END),0) AS income,
              COALESCE(SUM(CASE WHEN kind='expense' THEN amount_cents ELSE 0 END),0) AS expense
       FROM transactions WHERE _status != 'deleted'${where}`,
      [...(range ? [range.from, range.to] : []), ...accountIds],
    );
    return { income: toInt(row?.income), expense: toInt(row?.expense) };
  }
  const totals = { income: 0, expense: 0 };
  for (const tx of await txs(db).query(...rangeClauses(range), ...(accountIds.length ? [Q.where('account_id', Q.oneOf(accountIds))] : [])).fetch()) {
    if (tx.kind === 'income' || tx.kind === 'expense') {
      totals[tx.kind] = toInt(totals[tx.kind] + tx.amountCents);
    }
  }
  return totals;
}

export async function getSignedTotal(db: Database, range: EpochRange) {
  if (isSqlite(db)) {
    const [row] = await rawRows(db,
      "SELECT COALESCE(SUM(amount_signed),0) AS total FROM transactions WHERE _status != 'deleted' AND occurred_on >= ? AND occurred_on < ?",
      [range.from, range.to],
    );
    return toInt(row?.total);
  }
  const rows = await txs(db).query(...rangeClauses(range)).fetch();
  return rows.reduce((sum, tx) => toInt(sum + tx.amountSigned), 0);
}

/**
 * Total firmado con alcance de divisa contable (P2-05 · D-11): solo gasto e
 * ingreso (las patas de transferencia jamás cuentan como ahorro/ingreso) en
 * una sola divisa, opcionalmente acotado a una cuenta. Evita sumas nominales
 * entre divisas. Legado: currency_code NULL cuenta como USD (backfill v13).
 */
export async function getScopedSignedTotal(
  db: Database,
  range: EpochRange,
  currency: string,
  accountId?: string | null,
): Promise<number> {
  if (isSqlite(db)) {
    const [row] = await rawRows(db,
      `SELECT COALESCE(SUM(amount_signed),0) AS total FROM transactions
       WHERE _status != 'deleted' AND occurred_on >= ? AND occurred_on < ?
         AND kind IN ('income', 'expense') AND COALESCE(currency_code, 'USD') = ?
         ${accountId ? 'AND account_id = ?' : ''}`,
      accountId ? [range.from, range.to, currency, accountId] : [range.from, range.to, currency],
    );
    return toInt(row?.total);
  }
  const clauses: ReturnType<typeof Q.where>[] = [
    ...rangeClauses(range),
    Q.where('kind', Q.oneOf(['income', 'expense'])),
  ];
  if (accountId) {
    clauses.push(Q.where('account_id', accountId));
  }
  const rows = await txs(db).query(...clauses).fetch();
  let total = 0;
  for (const tx of rows) {
    if ((tx.currencyCode ?? 'USD') !== currency) {
      continue;
    }
    total = toInt(total + tx.amountSigned);
  }
  return total;
}

/**
 * Gasto de una categoría para un presupuesto con alcance D-11: en la divisa
 * contable del presupuesto y, si el presupuesto es de cuenta, solo su cuenta.
 * El consolidado incluye el historial de cuentas archivadas (no se filtra por
 * is_archived). kind='expense' excluye transferencias por definición.
 */
export async function getBudgetSpentCents(
  db: Database,
  categoryId: string,
  range: EpochRange | null,
  currency: string,
  accountId?: string | null,
): Promise<number> {
  if (isSqlite(db)) {
    let sql =
      "SELECT COALESCE(SUM(amount_cents), 0) AS total FROM transactions WHERE kind = 'expense' AND category_id = ? AND _status != 'deleted' AND COALESCE(currency_code, 'USD') = ?";
    const args: Array<string | number> = [categoryId, currency];
    if (accountId) {
      sql += ' AND account_id = ?';
      args.push(accountId);
    }
    if (range) {
      sql += ' AND occurred_on >= ? AND occurred_on < ?';
      args.push(range.from, range.to);
    }
    const rows = await rawRows(db, sql, args);
    return toInt(rows[0]?.total);
  }
  const clauses: ReturnType<typeof Q.where>[] = [
    ...rangeClauses(range),
    Q.where('kind', 'expense'),
    Q.where('category_id', categoryId),
  ];
  if (accountId) {
    clauses.push(Q.where('account_id', accountId));
  }
  const rows = await txs(db).query(...clauses).fetch();
  let total = 0;
  for (const tx of rows) {
    if ((tx.currencyCode ?? 'USD') !== currency) {
      continue;
    }
    total = toInt(total + tx.amountCents);
  }
  return total;
}

export function fetchRecentTransactions(db: Database, range: EpochRange | null, accountId?: string | string[] | null) {
  const query = txs(db).query(
    ...rangeClauses(range),
    ...(Array.isArray(accountId) ? [Q.where('account_id', Q.oneOf(accountId))] : accountId ? [Q.where('account_id', accountId)] : []),
    Q.sortBy('occurred_on', Q.desc),
    Q.take(100),
  );
  return query.fetch();
}
