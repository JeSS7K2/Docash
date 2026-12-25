import { Q, type Database, type Model } from '@nozbe/watermelondb';
import type { DirtyRaw } from '@nozbe/watermelondb/RawRecord';
import { convertCents } from '../utils/fx';
import { plainRow } from '../db/records';
import { DEFAULT_ACCOUNT } from '../db/seed';
import type Budget from '../db/models/Budget';
import type SubscriptionCharge from '../db/models/SubscriptionCharge';
import type Transaction from '../db/models/Transaction';
import type TransactionFxEdit from '../db/models/TransactionFxEdit';
import type TransferFxEdit from '../db/models/TransferFxEdit';
import type TransferRecord from '../db/models/TransferRecord';

type Raw = Record<string, any>;

/** Cambios por tabla, en el formato de `synchronize`. */
export type ChangeSet = Record<string, { created: DirtyRaw[]; updated: DirtyRaw[]; deleted: string[] }>;

/**
 * WatermelonDB fusiona columna a columna: gana lo que cambió este equipo. Estas
 * columnas solo tienen sentido juntas, así que si cambió una se quedan todas.
 */
const GROUPS: Record<string, string[][]> = {
  transactions: [
    ['category_id', 'kind'],
    ['occurred_on', 'month_key', 'date_key'],
    ['amount_cents', 'currency_code', 'currency_scale', 'original_amount_cents', 'original_currency_code',
      'original_currency_scale', 'rate_num', 'rate_den', 'rate_at', 'rate_method'],
  ],
  transfers: [['amount_cents', 'fee_cents', 'rate_num', 'rate_den', 'rate_at', 'rate_method']],
  budgets: [['period', 'interval_days', 'interval_unit']],
  subscriptions: [
    ['frequency', 'schedule_day', 'interval_count', 'interval_unit'],
    ['amount_cents', 'currency_code', 'currency_scale'],
  ],
};

/** Próxima fecha: si ambos equipos avanzaron, vale la más lejana (la otra ya se anotó). */
const NEXT_DATE: Record<string, string> = { recurring_rules: 'next_run', subscriptions: 'next_charge' };

/** Filas con id aleatorio: si ya están en la nube es que este mismo equipo las subió. */
const OWN_ROWS = new Set(['transfers', 'transaction_fx_edits', 'transfer_fx_edits']);

/**
 * Decide una fila que existe aquí y llega de la nube. `first` es la primera
 * sincronización de este equipo con la cuenta: ahí la nube manda siempre, para
 * que los datos de fábrica no pisen los de la persona.
 */
export function resolveRow(table: string, first: boolean, local: Raw, remote: Raw, resolved: Raw): Raw {
  if (local._status === 'created') {
    // No consta como subida: o se creó igual en dos equipos, o se subió y se
    // perdió la respuesta. En ese caso puede tener ediciones posteriores.
    const newer = OWN_ROWS.has(table) ||
      (local.updated_at > local.created_at && local.updated_at > remote.updated_at);
    return !first && newer ? { ...local } : { ...remote, _status: 'synced', _changed: '' };
  }
  if (local._status !== 'updated') {
    return resolved;
  }
  const changed = new Set(String(local._changed ?? '').split(','));
  const next = { ...resolved };
  for (const group of GROUPS[table] ?? []) {
    if (group.some(column => changed.has(column))) {
      group.forEach(column => { next[column] = local[column]; });
    }
  }
  if (table === 'transactions' && next.kind !== 'transfer') {
    next.amount_signed = next.kind === 'expense' ? -next.amount_cents : next.amount_cents;
  }
  const date = NEXT_DATE[table];
  if (date && !changed.has('frequency') && !changed.has('schedule_day')) {
    next[date] = Math.max(local[date], remote[date]);
  }
  if (typeof next.updated_at === 'number') {
    next.updated_at = Math.max(local.updated_at, remote.updated_at);
  }
  return next;
}

/**
 * Ajusta los cambios recibidos antes de aplicarlos:
 * - Una cuenta borrada en un equipo mientras otro anotaba en ella se conserva.
 * - Una ocurrencia recurrente que ya está aquí con otro id no se duplica.
 * - La cuenta de fábrica sin usar se retira si la nube ya trae cuentas.
 */
export async function prepareIncoming(db: Database, changes: ChangeSet, first: boolean): Promise<void> {
  const rowsOf = (table: string) => (changes[table]?.updated ?? []) as Raw[];
  const goneOf = (table: string) => new Set(changes[table]?.deleted ?? []);

  await db.write(async () => {
    const accounts = db.get('accounts');
    const references: [string, string][] = [
      ['transactions', 'account_id'], ['recurring_rules', 'account_id'],
      ['transfers', 'from_account_id'], ['transfers', 'to_account_id'],
    ];
    const revive: Model[] = [];

    const lost = changes.accounts?.deleted ?? [];
    if (lost.length > 0) {
      const used = new Set<string>();
      for (const [table, column] of references) {
        const gone = goneOf(table);
        for (const row of await db.get(table).query(Q.where(column, Q.oneOf(lost))).fetch()) {
          if (!gone.has(row.id)) { used.add((row._raw as unknown as Raw)[column]); }
        }
      }
      if (used.size > 0) {
        changes.accounts.deleted = lost.filter(id => !used.has(id));
        for (const record of await accounts.query(Q.where('id', Q.oneOf([...used]))).fetch()) {
          revive.push(asNew(record));
        }
      }
    }

    const wanted = new Set(references.flatMap(([table, column]) => rowsOf(table).map(row => row[column] as string)));
    const tombstones = (await db.adapter.getDeletedRecords('accounts')).filter(id => wanted.has(id));
    const raws: DirtyRaw[] = [];
    for (const id of tombstones) {
      raws.push(plainRow((await accounts.find(id))._raw));
    }
    if (tombstones.length > 0) {
      await db.adapter.destroyDeletedRecords('accounts', tombstones);
      revive.push(...raws.map(raw => accounts.prepareCreateFromDirtyRaw(raw)));
    }

    const incomingKeys = new Map(rowsOf('transactions').filter(row => row.occurrence_key).map(row => [row.occurrence_key as string, row.id as string]));
    if (incomingKeys.size > 0) {
      const same = await db.get<Transaction>('transactions').query(Q.where('occurrence_key', Q.notEq(null))).fetch();
      for (const tx of same) {
        const id = incomingKeys.get(tx.occurrenceKey!);
        if (id && id !== tx.id) { revive.push(tx.prepareDestroyPermanently()); }
      }
    }

    if (first && rowsOf('accounts').length > 0 && !rowsOf('accounts').some(row => row.id === DEFAULT_ACCOUNT.id)) {
      const [cash] = await accounts.query(Q.where('id', DEFAULT_ACCOUNT.id)).fetch();
      const raw = cash?._raw as unknown as Raw | undefined;
      if (cash && raw && raw.initial_balance === 0 && raw.created_at === raw.updated_at) {
        const uses = await Promise.all(references.map(([table, column]) =>
          db.get(table).query(Q.where(column, cash.id)).fetchCount()));
        if (uses.every(count => count === 0)) { revive.push(cash.prepareDestroyPermanently()); }
      }
    }
    if (revive.length > 0) { await db.batch(revive); }
  }, 'cloud-prepareIncoming');
}

/** Marca una fila como nunca subida, para que el próximo envío la incluya entera. */
export function asNew(record: Model): Model {
  const raw = { ...record._raw }; // antes de prepareUpdate, que toca updated_at
  return record.prepareUpdate(() => {
    record._raw = { ...raw, _status: 'created', _changed: '' } as typeof record._raw;
  });
}

/**
 * Repara lo que solo se ve con todas las filas juntas. Es determinista: dos
 * equipos que reparan lo mismo llegan al mismo resultado. Devuelve cuántas
 * filas cambió (que se suben en la siguiente pasada).
 */
export async function repairAfterSync(db: Database): Promise<number> {
  return db.write(async () => {
    const fixes: Model[] = [];

    const kept = new Map<string, Budget>();
    const budgets = await db.get<Budget>('budgets').query().fetch();
    budgets.sort((a, b) => b.updatedAt - a.updatedAt || (a.id < b.id ? 1 : -1));
    for (const budget of budgets) {
      const key = `${budget.categoryId}|${budget.accountId ?? budget.currencyCode ?? 'USD'}`;
      if (kept.has(key)) { fixes.push(budget.prepareMarkAsDeleted()); } else { kept.set(key, budget); }
    }

    // Las patas se derivan de la fila de la transferencia (mismo cálculo D-03).
    const legs = new Map((await db.get<Transaction>('transactions').query(Q.where('kind', 'transfer')).fetch()).map(tx => [tx.id, tx]));
    for (const row of await db.get<TransferRecord>('transfers').query().fetch()) {
      const sameCurrency = (row.fromCurrencyCode ?? null) === (row.toCurrencyCode ?? null);
      const received = sameCurrency ? row.amountCents : convertCents(
        row.amountCents, { num: row.rateNum!, den: row.rateDen! }, row.fromCurrencyScale!, row.toCurrencyScale!);
      const expected: [string, number, number][] = [
        [row.fromTxId, row.amountCents, -(row.amountCents + row.feeCents)],
        [row.toTxId, received, received],
      ];
      for (const [id, amount, signed] of expected) {
        const leg = legs.get(id);
        if (leg && (leg.amountCents !== amount || leg.amountSigned !== signed)) {
          fixes.push(leg.prepareUpdate(tx => { tx.amountCents = amount; tx.amountSigned = signed; }));
        }
      }
    }

    const subscriptions = new Set(await db.get('subscriptions').query().fetchIds());
    for (const charge of await db.get<SubscriptionCharge>('subscription_charges').query().fetch()) {
      if (!subscriptions.has(charge.subscriptionId)) { fixes.push(charge.prepareMarkAsDeleted()); }
    }

    // Una auditoría cuyo movimiento se borró en otro equipo queda como traza (R-03).
    const now = Date.now();
    const edits = await db.get<TransactionFxEdit>('transaction_fx_edits').query(Q.where('transaction_deleted_at', null)).fetch();
    if (edits.length > 0) {
      const alive = new Set(await db.get('transactions').query(Q.where('id', Q.oneOf(edits.map(e => e.transactionId)))).fetchIds());
      edits.filter(e => !alive.has(e.transactionId)).forEach(e =>
        fixes.push(e.prepareUpdate(row => { row.transactionDeletedAt = now; })));
    }
    const transferEdits = await db.get<TransferFxEdit>('transfer_fx_edits').query(Q.where('transfer_deleted_at', null)).fetch();
    if (transferEdits.length > 0) {
      const alive = new Set(await db.get('transfers').query().fetchIds());
      transferEdits.filter(e => !alive.has(e.transferId)).forEach(e =>
        fixes.push(e.prepareUpdate(row => { row.transferDeletedAt = now; })));
    }

    if (fixes.length > 0) { await db.batch(fixes); }
    return fixes.length;
  }, 'cloud-repair');
}
