import type { Database } from '@nozbe/watermelondb';
import type { Model } from '@nozbe/watermelondb';
import type { DirtyRaw } from '@nozbe/watermelondb/RawRecord';
import { forgetDeletions } from './records';
import { useSettings, type SettingsState } from '../state/useSettings';
import { convertCents, currencyScale, isValidCurrencyCode } from '../utils/fx';

export const BACKUP_VERSION = 6;
export const SUPPORTED_BACKUP_VERSIONS = [2, 3, 4, 5, 6] as const;

export interface BackupFile {
  app: 'docash';
  version: number;
  exportedAt: number;
  preferences?: Record<string, unknown>;
  accounts: DirtyRaw[];
  categories: DirtyRaw[];
  transactions: DirtyRaw[];
  transfers: DirtyRaw[];
  budgets: DirtyRaw[];
  recurring_rules: DirtyRaw[];
  goals: DirtyRaw[];
  users: DirtyRaw[];
  streak_settings: DirtyRaw[];
  daily_reviews: DirtyRaw[];
  milestone_unlocks: DirtyRaw[];
  transaction_fx_edits: DirtyRaw[];
  transfer_fx_edits: DirtyRaw[];
  subscriptions: DirtyRaw[];
  subscription_charges: DirtyRaw[];
  chat_threads: DirtyRaw[];
  chat_messages: DirtyRaw[];
  agent_memories: DirtyRaw[];
  agent_feedback: DirtyRaw[];
}

export interface ImportCounts {
  accounts: number;
  categories: number;
  transactions: number;
  transfers: number;
  budgets: number;
  recurring_rules: number;
  goals: number;
  users: number;
  streak_settings: number;
  daily_reviews: number;
  milestone_unlocks: number;
  transaction_fx_edits: number;
  transfer_fx_edits: number;
  subscriptions: number;
  subscription_charges: number;
  chat_threads: number;
  chat_messages: number;
  agent_memories: number;
  agent_feedback: number;
}

const TABLES = [
  'accounts',
  'categories',
  'transactions',
  'transfers',
  'budgets',
  'recurring_rules',
  'goals',
  'users',
  'streak_settings',
  'daily_reviews',
  'milestone_unlocks',
  'transaction_fx_edits',
  'transfer_fx_edits',
  'subscriptions',
  'subscription_charges',
  'chat_threads',
  'chat_messages',
  'agent_memories',
  'agent_feedback',
] as const;
/** Añadidas sin cambiar de versión: una copia anterior no las trae y no se toca lo que haya. */
const AGENT_TABLES = new Set<string>(['chat_threads', 'chat_messages', 'agent_memories', 'agent_feedback']);
type TableName = (typeof TABLES)[number];

export async function exportData(db: Database): Promise<string> {
  return db.read(() => exportSnapshot(db));
}

async function exportSnapshot(db: Database): Promise<string> {
  const results = await Promise.all(
    TABLES.map(table => db.get(table).query().fetch()),
  );
  const dump = {
    app: 'docash',
    version: BACKUP_VERSION,
    exportedAt: Date.now(),
    preferences: sanitizePreferences(useSettings.getState()),
  } as BackupFile;
  TABLES.forEach((table, i) => {
    (dump as unknown as Record<TableName, DirtyRaw[]>)[table] = results[i].map(
      r => (r as unknown as { _raw: DirtyRaw })._raw,
    );
  });
  return JSON.stringify(dump);
}

/** Quita metadatos de sync para que prepareCreateFromDirtyRaw cree limpio. */
function stripMeta(raw: DirtyRaw): DirtyRaw {
  const clone = { ...(raw as Record<string, unknown>) };
  delete clone._status;
  delete clone._changed;
  return clone as DirtyRaw;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Solo preferencias de datos permitidas. Excluye acciones y los flags de
 * seguridad (el PIN vive en otro MMKV y restaurar el flag dejaría la app
 * bloqueada en un dispositivo limpio).
 */
function sanitizePreferences(input: unknown): Partial<SettingsState> {
  if (!isPlainObject(input)) {
    return {};
  }
  const out: Record<string, unknown> = {};
  if (input.locale === 'en' || input.locale === 'es') {
    out.locale = input.locale;
  }
  if (input.theme === 'light' || input.theme === 'dark' || input.theme === 'system') {
    out.theme = input.theme;
  }
  if (input.currency === 'USD' || input.currency === 'EUR') {
    out.currency = input.currency;
  }
  if (typeof input.exchangeRate === 'number' && Number.isFinite(input.exchangeRate) && input.exchangeRate > 0) {
    out.exchangeRate = input.exchangeRate;
  }
  if (typeof input.currencyAuto === 'boolean') {
    out.currencyAuto = input.currencyAuto;
  }
  if (typeof input.rateUpdatedAt === 'number' && Number.isFinite(input.rateUpdatedAt) && input.rateUpdatedAt >= 0) {
    out.rateUpdatedAt = input.rateUpdatedAt;
  }
  if (typeof input.installedAt === 'number' && Number.isFinite(input.installedAt) && input.installedAt >= 0) {
    out.installedAt = input.installedAt;
  }
  if (typeof input.userName === 'string') {
    out.userName = input.userName.slice(0, 40);
  }
  for (const key of [
    'reminderEnabled',
    'notifyRecurring',
    'notifyBudget',
    'notifyGoal',
    'notifySummary',
    'notifyInactive',
    'notifySubscriptions',
    'soundEnabled',
    'soundKeypad',
    'widgetShowBalance',
  ] as const) {
    if (typeof input[key] === 'boolean') {
      out[key] = input[key];
    }
  }
  if (
    typeof input.reminderHour === 'number' &&
    Number.isInteger(input.reminderHour) &&
    input.reminderHour >= 0 &&
    input.reminderHour <= 23
  ) {
    out.reminderHour = input.reminderHour;
  }
  if (
    typeof input.inactivityDays === 'number' &&
    Number.isInteger(input.inactivityDays) &&
    input.inactivityDays >= 1 &&
    input.inactivityDays <= 365
  ) {
    out.inactivityDays = input.inactivityDays;
  }
  if (Array.isArray(input.noteHistory)) {
    const seen = new Set<string>();
    const notes: string[] = [];
    for (const raw of input.noteHistory) {
      if (typeof raw !== 'string') {
        continue;
      }
      const note = raw.trim();
      if (!note || seen.has(note)) {
        continue;
      }
      seen.add(note);
      notes.push(note);
      if (notes.length >= 10) {
        break;
      }
    }
    out.noteHistory = notes;
  }
  return out as Partial<SettingsState>;
}

interface ParsedBackup {
  version: 2 | 3 | 4 | 5 | 6;
  rows: Record<TableName, DirtyRaw[]>;
  preferences: Partial<SettingsState>;
}

function parseBackup(db: Database, json: string): ParsedBackup {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new Error('Invalid backup JSON');
  }
  if (!isPlainObject(raw) || raw.app !== 'docash') {
    throw new Error('Invalid backup format');
  }
  const version = raw.version;
  if (version !== 2 && version !== 3 && version !== 4 && version !== 5 && version !== 6) {
    throw new Error(`Unsupported backup version: ${String(version)}`);
  }
  if (raw.preferences !== undefined && !isPlainObject(raw.preferences)) {
    throw new Error('Invalid backup preferences');
  }

  const rows = {} as Record<TableName, DirtyRaw[]>;
  for (const table of TABLES) {
    const value = raw[table];
    if (value === undefined && AGENT_TABLES.has(table)) {
      rows[table] = [];
      continue;
    }
    if (value === undefined) {
      // Cada versión exige sus tablas propias: v6 incluye las suscripciones;
      // v5 la auditoría de transferencias; v4 la de movimientos; v2/v3 legacy.
      const optional =
        version === 6
          ? false
          : version === 5
            ? table === 'subscriptions' || table === 'subscription_charges'
            : version === 4
              ? table === 'transfer_fx_edits' ||
                table === 'subscriptions' ||
                table === 'subscription_charges'
              : version === 3
                ? table === 'transaction_fx_edits' ||
                  table === 'transfer_fx_edits' ||
                  table === 'subscriptions' ||
                  table === 'subscription_charges'
                : true;
      if (!optional) {
        throw new Error(`Invalid backup: missing table "${table}"`);
      }
      rows[table] = [];
      continue;
    }
    if (!Array.isArray(value)) {
      throw new Error(`Invalid backup: table "${table}" must be an array`);
    }
    rows[table] = value as DirtyRaw[];
  }

  if (version < 4) {rows.transaction_fx_edits = [];}
  if (version < 5) {rows.transfer_fx_edits = [];}
  if (version < 6) {
    rows.subscriptions = [];
    rows.subscription_charges = [];
  }

  if (version < 4) {
    const accountCurrencies = new Map(rows.accounts.map(row => [row.id, row.currency]));
    for (const row of rows.accounts) {
      const currency = row.currency;
      row.currency_scale = currency === 'JPY' ? 0 : currency === 'KWD' ? 3 : 2;
    }
    for (const row of rows.transactions) {
      const currency = accountCurrencies.get(row.account_id);
      if (typeof currency !== 'string') {continue;}
      row.currency_code = currency;
      row.currency_scale = currency === 'JPY' ? 0 : currency === 'KWD' ? 3 : 2;
    }
    for (const row of rows.transfers) {
      const from = accountCurrencies.get(row.from_account_id);
      const to = accountCurrencies.get(row.to_account_id);
      if (typeof from === 'string' && typeof to === 'string') {
        row.from_currency_code = from;
        row.from_currency_scale = from === 'JPY' ? 0 : from === 'KWD' ? 3 : 2;
        row.to_currency_code = to;
        row.to_currency_scale = to === 'JPY' ? 0 : to === 'KWD' ? 3 : 2;
        row.rate_num = 1; row.rate_den = 1; row.rate_at = 0; row.rate_method = 'legacy-same-currency';
      }
    }
  }
  for (const table of TABLES) {
    validateTableRows(db, table, rows[table]);
  }
  return {
    version,
    rows,
    preferences: raw.preferences === undefined ? {} : sanitizePreferences(raw.preferences),
  };
}

function validateTableRows(db: Database, table: TableName, rows: DirtyRaw[]): void {
  const tableSchema = db.schema.tables[table];
  const columns = tableSchema.columnArray;
  const seenIds = new Set<string>();
  const seenOccurrenceKeys = new Set<string>();

  for (const row of rows) {
    if (!isPlainObject(row)) {
      throw new Error(`Invalid backup: ${table} row must be an object`);
    }
    const id = row.id;
    if (typeof id !== 'string' || !id.trim()) {
      throw new Error(`Invalid backup: ${table} row has no valid id`);
    }
    if (seenIds.has(id)) {
      throw new Error(`Invalid backup: duplicate id in ${table}: ${id}`);
    }
    seenIds.add(id);

    for (const column of columns) {
      const value = (row as Record<string, unknown>)[column.name];
      if (value === undefined || value === null) {
        if (!column.isOptional) {
          throw new Error(
            `Invalid backup: ${table}.${column.name} is required (id ${id})`,
          );
        }
        continue;
      }
      if (column.type === 'number') {
        if (typeof value !== 'number' || !Number.isFinite(value)) {
          throw new Error(
            `Invalid backup: ${table}.${column.name} must be a number (id ${id})`,
          );
        }
        if (column.name.endsWith('_cents') || ['initial_balance', 'amount_signed'].includes(column.name)) {
          if (!Number.isSafeInteger(value) ||
              (column.name === 'fee_cents' && value < 0) ||
              (['amount_cents', 'target_cents', 'original_amount_cents',
                'before_original_amount_cents', 'after_original_amount_cents'].includes(column.name) && value <= 0)) {
            throw new Error('Invalid backup: invalid cents');
          }
        }
      } else if (typeof value !== column.type) {
        throw new Error(
          `Invalid backup: ${table}.${column.name} must be a ${column.type} (id ${id})`,
        );
      }
    }

    if (table === 'transactions') {
      const { kind, amount_cents: amount, amount_signed: signed, occurrence_key: key,
        currency_code: currencyCode, currency_scale: currencyScaleCol } =
        row as Record<string, unknown>;
      if ((kind === 'expense' && signed !== -Number(amount)) ||
          (kind === 'income' && signed !== amount) ||
          (kind !== 'expense' && kind !== 'income' && kind !== 'transfer') ||
          (kind === 'transfer' && key != null) || (typeof key === 'string' && !key.trim())) {
        throw new Error('Invalid backup: inconsistent transaction');
      }
      if (typeof key === 'string' && key.length > 0) {
        if (seenOccurrenceKeys.has(key)) {
          throw new Error(`Invalid backup: duplicate occurrence_key ${key}`);
        }
        seenOccurrenceKeys.add(key);
      }
      // Coherencia del snapshot de captura FX (v11): los tres campos van
      // juntos y con valores válidos (D-02/D-03).
      const { original_currency_code: originalCode, original_currency_scale: originalScale,
        original_amount_cents: originalAmount, rate_num: rateNum, rate_den: rateDen,
        rate_at: rateAt, rate_method: rateMethod } =
        row as Record<string, unknown>;
      const hasOriginal = originalCode != null || originalScale != null || originalAmount != null;
      const allOriginal = originalCode != null && originalScale != null && originalAmount != null;
      if (hasOriginal && !allOriginal) {
        throw new Error('Invalid backup: incomplete FX capture snapshot');
      }
      if (originalCode != null) {
        // Validación estricta de la divisa de captura y de la tasa congelada.
        const coherent = typeof originalCode === 'string' && isValidCurrencyCode(originalCode) &&
          typeof originalScale === 'number' && originalScale === currencyScale(originalCode) &&
          typeof currencyCode === 'string' && isValidCurrencyCode(currencyCode) &&
          typeof currencyScaleCol === 'number' && currencyScaleCol === currencyScale(currencyCode) &&
          typeof rateNum === 'number' && Number.isSafeInteger(rateNum) && rateNum > 0 &&
          typeof rateDen === 'number' && Number.isSafeInteger(rateDen) && rateDen > 0 &&
          typeof rateAt === 'number' && Number.isSafeInteger(rateAt) && rateAt >= 0 &&
          typeof rateMethod === 'string' && rateMethod.length > 0;
        if (!coherent) {
          throw new Error('Invalid backup: invalid FX capture snapshot');
        }
        // Coherencia EXACTA del importe convertido (R-03/D-03): el importe en
        // la divisa de la cuenta debe ser exactamente el redondeo D-03 del
        // original con la tasa congelada; sin flotantes ni recálculos.
        try {
          const expected = convertCents(
            originalAmount as number,
            { num: rateNum as number, den: rateDen as number },
            originalScale as number,
            currencyScaleCol as number,
          );
          if (amount !== expected) {
            throw new Error('mismatch');
          }
        } catch {
          throw new Error('Invalid backup: converted amount incoherent with the frozen rate');
        }
      }
    }
    if (table === 'budgets' || table === 'goals') {
      const { currency_code: scopeCode } = row as Record<string, unknown>;
      // Alcance D-11 (v13): null = consolidado legacy USD (backfill); si
      // viaja, la divisa debe ser válida.
      if (scopeCode != null && (typeof scopeCode !== 'string' || !isValidCurrencyCode(scopeCode))) {
        throw new Error(`Invalid backup: invalid ${table}.currency_code`);
      }
    }
    if (table === 'subscriptions') {
      const { currency_code: code, currency_scale: scale, status, frequency, next_charge: nextCharge } =
        row as Record<string, unknown>;
      if (typeof code !== 'string' || !isValidCurrencyCode(code) ||
          scale !== currencyScale(code)) {
        throw new Error('Invalid backup: invalid subscriptions currency snapshot');
      }
      if (status !== 'active' && status !== 'paused' && status !== 'cancelled') {
        throw new Error('Invalid backup: invalid subscriptions.status');
      }
      if (frequency !== 'daily' && frequency !== 'weekly' && frequency !== 'monthly' && frequency !== 'custom') {
        throw new Error('Invalid backup: invalid subscriptions.frequency');
      }
      if (typeof nextCharge !== 'number' || !Number.isSafeInteger(nextCharge)) {
        throw new Error('Invalid backup: invalid subscriptions.next_charge');
      }
    }
    if (table === 'subscription_charges') {
      const { currency_code: code, currency_scale: scale, occurred_on: occurredOn } =
        row as Record<string, unknown>;
      if (typeof code !== 'string' || !isValidCurrencyCode(code) ||
          scale !== currencyScale(code)) {
        throw new Error('Invalid backup: invalid subscription_charges currency snapshot');
      }
      if (typeof occurredOn !== 'number' || !Number.isSafeInteger(occurredOn)) {
        throw new Error('Invalid backup: invalid subscription_charges.occurred_on');
      }
    }
    if (table === 'transfers' || table === 'transaction_fx_edits' || table === 'transfer_fx_edits') {
      const record = row as Record<string, unknown>;
      const { rate_num: rateNum, rate_den: rateDen, rate_at: rateAt, rate_method: rateMethod } = record;
      for (const [field, value] of [['rate_num', rateNum], ['rate_den', rateDen]] as const) {
        if (typeof value === 'number' && (!Number.isSafeInteger(value) || value <= 0)) {
          throw new Error(`Invalid backup: invalid ${table}.${field}`);
        }
      }
      if (typeof rateAt === 'number' && (!Number.isSafeInteger(rateAt) || rateAt < 0)) {
        throw new Error(`Invalid backup: invalid ${table}.rate_at`);
      }
      if (rateMethod != null && (typeof rateMethod !== 'string' || rateMethod.length === 0)) {
        throw new Error(`Invalid backup: invalid ${table}.rate_method`);
      }
    }
    if (table === 'transaction_fx_edits') {
      const { transaction_deleted_at: deletedAt } = row as Record<string, unknown>;
      if (typeof deletedAt === 'number' && (!Number.isSafeInteger(deletedAt) || deletedAt < 0)) {
        throw new Error('Invalid backup: invalid transaction_fx_edits.transaction_deleted_at');
      }
    }
    if (table === 'transfer_fx_edits') {
      const { transfer_deleted_at: deletedAt } = row as Record<string, unknown>;
      if (typeof deletedAt === 'number' && (!Number.isSafeInteger(deletedAt) || deletedAt < 0)) {
        throw new Error('Invalid backup: invalid transfer_fx_edits.transfer_deleted_at');
      }
    }
    if (table === 'transfers') {
      const { from_currency_code: fromCode, from_currency_scale: fromScale,
        to_currency_code: toCode, to_currency_scale: toScale } = row as Record<string, unknown>;
      if ((fromCode != null || toCode != null)) {
        const coherent = typeof fromCode === 'string' && isValidCurrencyCode(fromCode) &&
          typeof toCode === 'string' && isValidCurrencyCode(toCode) &&
          typeof fromScale === 'number' && fromScale === currencyScale(fromCode) &&
          typeof toScale === 'number' && toScale === currencyScale(toCode);
        if (!coherent) {
          throw new Error('Invalid backup: invalid transfer currency snapshot');
        }
      }
    }
  }
}

function rowIds(rows: DirtyRaw[]): string[] {
  return rows.map(row => (row as { id: string }).id);
}

async function validateReferences(
  db: Database,
  rows: Record<TableName, DirtyRaw[]>,
): Promise<void> {
  const [existingAccounts, existingCategories, existingTransactions, existingTransfers, existingSubscriptions] = await Promise.all([
    db.get('accounts').query().fetchIds(),
    db.get('categories').query().fetchIds(),
    db.get('transactions').query().fetchIds(),
    db.get('transfers').query().fetchIds(),
    db.get('subscriptions').query().fetchIds(),
  ]);
  const accountIds = new Set([...existingAccounts, ...rowIds(rows.accounts)]);
  const categoryIds = new Set([...existingCategories, ...rowIds(rows.categories)]);
  const transactionIds = new Set([...existingTransactions, ...rowIds(rows.transactions)]);
  const transferIds = new Set([...existingTransfers, ...rowIds(rows.transfers)]);
  const subscriptionIds = new Set([...existingSubscriptions, ...rowIds(rows.subscriptions)]);

  const requireRef = (
    table: TableName,
    row: DirtyRaw,
    column: string,
    ids: Set<string>,
    target: string,
  ) => {
    const record = row as Record<string, unknown>;
    const value = record[column];
    if (value == null && db.schema.tables[table].columns[column].isOptional) {
      return;
    }
    if (typeof value !== 'string' || !ids.has(value)) {
      throw new Error(
        `Invalid backup: ${table}.${column} references missing ${target} "${String(value)}" (id ${String(record.id)})`,
      );
    }
  };

  for (const row of rows.transactions) {
    requireRef('transactions', row, 'account_id', accountIds, 'account');
    requireRef('transactions', row, 'category_id', categoryIds, 'category');
  }
  // Trazas de auditoría de movimientos borrados (R-03): una fila marcada con
  // transaction_deleted_at puede referir un movimiento ya destruido; sin
  // marca, la referencia debe resolver (sin huérfanos arbitrarios).
  for (const row of rows.transaction_fx_edits) {
    const marked = typeof row.transaction_deleted_at === 'number';
    if (!marked) {
      requireRef('transaction_fx_edits', row, 'transaction_id', transactionIds, 'transaction');
    } else if (typeof row.transaction_id !== 'string' || !row.transaction_id.trim()) {
      throw new Error('Invalid backup: transaction_fx_edits row has no transaction_id');
    }
  }
  for (const row of rows.transfer_fx_edits) {
    const marked = typeof row.transfer_deleted_at === 'number';
    if (!marked) {
      requireRef('transfer_fx_edits', row, 'transfer_id', transferIds, 'transfer');
    } else if (typeof row.transfer_id !== 'string' || !row.transfer_id.trim()) {
      throw new Error('Invalid backup: transfer_fx_edits row has no transfer_id');
    }
  }
  // Una transferencia solo se puede restaurar junto con sus dos patas efectivas.
  const existingIds = new Set(existingTransactions);
  const incoming = new Map(rows.transactions.map(tx => [tx.id, tx]));
  const groups = new Map(rows.transfers.map(group => [group.id, group]));
  for (const tx of rows.transactions) {
    if (tx.kind === 'transfer') {
      const group = groups.get(tx.transfer_group_id);
      if (!group || (group.from_tx_id !== tx.id && group.to_tx_id !== tx.id)) {
        throw new Error('Invalid backup: orphan transfer leg');
      }
    } else if (tx.transfer_group_id != null) {
      throw new Error('Invalid backup: unexpected transfer group');
    }
  }
  for (const row of rows.transfers) {
    requireRef('transfers', row, 'from_account_id', accountIds, 'account');
    requireRef('transfers', row, 'to_account_id', accountIds, 'account');
    requireRef('transfers', row, 'from_tx_id', transactionIds, 'transaction');
    requireRef('transfers', row, 'to_tx_id', transactionIds, 'transaction');
    if (row.from_account_id === row.to_account_id || row.from_tx_id === row.to_tx_id) {
      throw new Error('Invalid backup: identical transfer endpoints');
    }
    for (const side of ['from', 'to'] as const) {
      const id = row[side + '_tx_id'];
      const leg: DirtyRaw | undefined = existingIds.has(id)
        ? (await db.get('transactions').find(id))._raw
        : incoming.get(id);
      // D-06: la pata destino lleva el importe convertido cuando el pareo es
      // entre divisas; en la misma divisa coincide con el importe origen.
      let expectedLegAmount = row.amount_cents;
      if (side === 'to' && row.from_currency_code !== row.to_currency_code) {
        try {
          expectedLegAmount = convertCents(
            row.amount_cents,
            { num: row.rate_num, den: row.rate_den },
            row.from_currency_scale,
            row.to_currency_scale,
          );
        } catch {
          throw new Error('Invalid backup: incoherent transfer conversion');
        }
      }
      const signed = side === 'from' ? -(row.amount_cents + row.fee_cents) : expectedLegAmount;
      if (!leg || leg.kind !== 'transfer' || leg.transfer_group_id !== row.id ||
          leg.account_id !== row[side + '_account_id'] || leg.amount_cents !== expectedLegAmount ||
          leg.amount_signed !== signed) {
        throw new Error('Invalid backup: inconsistent transfer leg');
      }
    }
  }
  for (const row of rows.budgets) {
    requireRef('budgets', row, 'category_id', categoryIds, 'category');
    // Alcance D-11: un presupuesto de cuenta debe referir una cuenta real.
    requireRef('budgets', row, 'account_id', accountIds, 'account');
  }
  for (const row of rows.goals) {
    requireRef('goals', row, 'account_id', accountIds, 'account');
  }
  for (const row of rows.recurring_rules) {
    requireRef('recurring_rules', row, 'account_id', accountIds, 'account');
    requireRef('recurring_rules', row, 'category_id', categoryIds, 'category');
  }
  for (const row of rows.subscriptions) {
    requireRef('subscriptions', row, 'category_id', categoryIds, 'category');
  }
  for (const row of rows.subscription_charges) {
    requireRef('subscription_charges', row, 'subscription_id', subscriptionIds, 'subscription');
  }
}

/**
 * Importa un backup JSON. Valida todo antes de escribir; fusiona por id
 * (ignora los que ya existen) en un único writer/batch atómico. Aplica las
 * preferencias solo si la escritura tuvo éxito.
 */
export async function importData(db: Database, json: string): Promise<ImportCounts> {
  const parsed = parseBackup(db, json);

  const counts = {} as ImportCounts;
  for (const table of TABLES) {
    counts[table] = 0;
  }

  await db.write(async () => {
    await validateReferences(db, parsed.rows);
    const operations: Model[] = [];
    let existingOccurrenceKeys = new Set<string>();
    if (parsed.rows.transactions.length > 0) {
      const withKey = await db
        .get('transactions')
        .query()
        .fetch();
      existingOccurrenceKeys = new Set(
        withKey
          .map(tx => (tx as unknown as { _raw: { occurrence_key?: unknown } })._raw.occurrence_key)
          .filter((key): key is string => typeof key === 'string' && key.length > 0),
      );
    }

    for (const table of TABLES) {
      const rows = parsed.rows[table];
      if (rows.length === 0) {
        continue;
      }
      const collection = db.get(table);
      const existing = new Set(await collection.query().fetchIds());
      // Restaurar una copia también recupera lo que se había borrado después.
      await forgetDeletions(db, table, rowIds(rows));
      for (const raw of rows) {
        const id = (raw as { id: string }).id;
        if (existing.has(id)) {
          continue;
        }
        if (table === 'transactions') {
          const key = (raw as Record<string, unknown>).occurrence_key;
          if (typeof key === 'string' && key.length > 0) {
            if (existingOccurrenceKeys.has(key)) {
              continue;
            }
            existingOccurrenceKeys.add(key);
          }
        }
        operations.push(collection.prepareCreateFromDirtyRaw(stripMeta(raw)));
        existing.add(id);
        counts[table] += 1;
      }
    }

    if (operations.length > 0) {
      await db.batch(operations);
    }
  });

  if (Object.keys(parsed.preferences).length > 0) {
    useSettings.setState(parsed.preferences);
  }
  return counts;
}
