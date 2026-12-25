import type LokiJSAdapter from '@nozbe/watermelondb/adapters/lokijs';
import type SQLiteAdapter from '@nozbe/watermelondb/adapters/sqlite';
import type { AppSchema, Database } from '@nozbe/watermelondb';
import { appSchema, tableSchema } from '@nozbe/watermelondb';
import schema from '../../src/db/schema';
import migrations from '../../src/db/migrations';
import { createTestDatabase, databaseWithAdapter } from '../../src/db/testDb';
import type Account from '../../src/db/models/Account';
import type Transaction from '../../src/db/models/Transaction';
import type TransferRecord from '../../src/db/models/TransferRecord';

/**
 * Fixture de migración v8/v9/v10/v11/v12 → v13.
 *
 * - Los esquemas legacy excluyen las tablas/columnas añadidas después:
 *   v9 (occurrence_key), v10 (snapshots monetarios y transaction_fx_edits),
 *   v11 (importe/divisa original en transacciones y auditoría), v12
 *   (marca de eliminación en auditorías y tabla transfer_fx_edits) y v13
 *   (alcance de presupuestos/metas, D-11).
 * - Los datos históricos se insertan con prepareCreateFromDirtyRaw: sin seed
 *   ni writers modernos, que rellenarían las columnas nuevas y anularían la
 *   prueba del backfill determinista.
 * - Loki ejecuta create_table/add_columns pero ignora los pasos SQL de la
 *   migración, así que las aserciones de backfill (moneda/tasa/divisa) solo
 *   aplican cuando el motor es SQLite.
 */

// Instante determinista cualquiera: el backfill no depende del reloj.
const NOW = 1766534400000;

it('upgrades v14 to v15 additively: categories stay visible and money intact', async () => {
  const { upgraded } = await migrateFrom(14);
  await expectLegacyMoneyPreserved(upgraded, 1);
  const [category] = await upgraded.get('categories').query().fetch();
  expect(category._raw).toMatchObject({ id: 'cat_food', name: 'Food', is_hidden: null });
});

const TRANSFER_V10_COLUMNS = [
  'from_currency_code', 'from_currency_scale', 'to_currency_code', 'to_currency_scale',
  'rate_num', 'rate_den', 'rate_at', 'rate_method',
];

const TRANSACTION_V10_COLUMNS = ['currency_code', 'currency_scale', 'rate_num', 'rate_den', 'rate_at', 'rate_method'];
const TRANSACTION_V11_COLUMNS = ['original_currency_code', 'original_currency_scale', 'original_amount_cents'];
const FX_EDIT_V11_COLUMNS = ['before_original_amount_cents', 'after_original_amount_cents'];
const FX_EDIT_V12_COLUMNS = ['transaction_deleted_at'];
const SCOPE_V13_COLUMNS = ['account_id', 'currency_code'];
const CATEGORY_V15_COLUMNS = ['is_hidden'];

function legacySchema(version: 8 | 9 | 10 | 11 | 12 | 13 | 14): AppSchema {
  const removedTransactionColumns = version === 8
    ? ['occurrence_key', ...TRANSACTION_V10_COLUMNS, ...TRANSACTION_V11_COLUMNS]
    : version === 9
      ? [...TRANSACTION_V10_COLUMNS, ...TRANSACTION_V11_COLUMNS]
      : version === 10
        ? TRANSACTION_V11_COLUMNS
        : [];
  return appSchema({
    version,
    tables: Object.values(schema.tables)
      .filter(table => {
        if (table.name === 'transfer_fx_edits') { return version >= 12; }
        if (table.name === 'subscriptions' || table.name === 'subscription_charges') { return version >= 14; }
        return table.name !== 'transaction_fx_edits' || version >= 10;
      })
      .map(table => {
        if (table.name === 'transactions') {
          return tableSchema({
            name: table.name,
            columns: table.columnArray.filter(c => !removedTransactionColumns.includes(c.name)),
          });
        }
        if (table.name === 'categories') {
          return tableSchema({ name: table.name, columns: table.columnArray.filter(c => !CATEGORY_V15_COLUMNS.includes(c.name)) });
        }
        if (table.name === 'accounts') {
          return tableSchema({
            name: table.name,
            columns: table.columnArray.filter(c => (version >= 10 ? true : c.name !== 'currency_scale')),
          });
        }
        if (table.name === 'transaction_fx_edits') {
          return tableSchema({
            name: table.name,
            columns: table.columnArray.filter(c =>
              !FX_EDIT_V11_COLUMNS.includes(c.name) &&
              (version >= 12 || !FX_EDIT_V12_COLUMNS.includes(c.name))),
          });
        }
        if (table.name === 'budgets' || table.name === 'goals') {
          return tableSchema({
            name: table.name,
            columns: table.columnArray.filter(c => version >= 13 || !SCOPE_V13_COLUMNS.includes(c.name)),
          });
        }
        return table.name === 'transfers' && version < 10
          ? tableSchema({ name: table.name, columns: table.columnArray.filter(c => !TRANSFER_V10_COLUMNS.includes(c.name)) })
          : table;
      }),
  });
}

const historical = (id: string, columns: Record<string, unknown>): Record<string, unknown> => ({
  id, _status: 'synced', ...columns,
});

async function insertHistory(db: Database, version: 8 | 9 | 10 | 11 | 12 | 13 | 14): Promise<void> {
  await db.write(async () => {
    const batch = [
      db.get('categories').prepareCreateFromDirtyRaw(historical('cat_food', {
        name: 'Food', icon: '🍔', color: '#FF7043', kind: 'expense', sort_order: 0, is_system: true,
      })),
      db.get<Account>('accounts').prepareCreateFromDirtyRaw(historical('acc_cash', {
        name: 'Cash', icon: '💵', currency: 'USD', initial_balance: 0,
        is_archived: false, sort_order: 0, created_at: NOW, updated_at: NOW,
      })),
      db.get<Account>('accounts').prepareCreateFromDirtyRaw(historical('acc_eur', {
        name: 'Euro', icon: '💶', currency: 'USD', initial_balance: 0,
        is_archived: false, sort_order: 1, created_at: NOW, updated_at: NOW,
      })),
      db.get<Account>('accounts').prepareCreateFromDirtyRaw(historical('acc_jpy', {
        name: 'Yen', icon: '💴', currency: 'JPY', initial_balance: 0,
        is_archived: false, sort_order: 2, created_at: NOW, updated_at: NOW,
      })),
      db.get<Transaction>('transactions').prepareCreateFromDirtyRaw(historical('tx_expense', {
        account_id: 'acc_cash', kind: 'expense', amount_cents: 317, amount_signed: -317,
        note: '', occurred_on: NOW, month_key: '2025-12', date_key: '2025-12-24',
        occurrence_key: version === 9 ? 'rule_recurring_1:1766534400000' : null,
        created_at: NOW, updated_at: NOW,
      })),
      db.get<Transaction>('transactions').prepareCreateFromDirtyRaw(historical('tx_jpy', {
        account_id: 'acc_jpy', kind: 'expense', amount_cents: 500, amount_signed: -500,
        note: '', occurred_on: NOW, month_key: '2025-12', date_key: '2025-12-24',
        created_at: NOW, updated_at: NOW,
      })),
      // Patas de transferencia: negativa en origen, positiva en destino.
      db.get<Transaction>('transactions').prepareCreateFromDirtyRaw(historical('tx_leg_out', {
        account_id: 'acc_cash', kind: 'transfer', amount_cents: 10000, amount_signed: -10000,
        transfer_group_id: 'tgrp_1', note: '', occurred_on: NOW,
        month_key: '2025-12', date_key: '2025-12-24', created_at: NOW, updated_at: NOW,
      })),
      db.get<Transaction>('transactions').prepareCreateFromDirtyRaw(historical('tx_leg_in', {
        account_id: 'acc_eur', kind: 'transfer', amount_cents: 10000, amount_signed: 10000,
        transfer_group_id: 'tgrp_1', note: '', occurred_on: NOW,
        month_key: '2025-12', date_key: '2025-12-24', created_at: NOW, updated_at: NOW,
      })),
      db.get<TransferRecord>('transfers').prepareCreateFromDirtyRaw(historical('tgrp_1', {
        from_tx_id: 'tx_leg_out', to_tx_id: 'tx_leg_in',
        from_account_id: 'acc_cash', to_account_id: 'acc_eur',
        amount_cents: 10000, fee_cents: 0,
      })),
      // Presupuestos y metas históricos (v2/v6+): sin columnas de alcance v13.
      db.get('budgets').prepareCreateFromDirtyRaw(historical('budget_legacy', {
        category_id: 'cat_food', amount_cents: 20000, created_at: NOW, updated_at: NOW,
      })),
      db.get('goals').prepareCreateFromDirtyRaw(historical('goal_legacy', {
        name: 'Trip', target_cents: 100000, created_at: NOW, updated_at: NOW,
      })),
      // Auditoría histórica en v10+: sin las columnas originales de v11.
      ...(version >= 10 ? [db.get('transaction_fx_edits').prepareCreateFromDirtyRaw(historical('fxedit_1', {
        transaction_id: 'tx_expense', occurred_at: NOW,
        before_amount_cents: 317, after_amount_cents: 400,
        currency_code: 'USD', currency_scale: 2,
        rate_num: 23, rate_den: 25, rate_at: NOW, rate_method: 'manual',
      }))] : []),
    ];
    await db.batch(batch);
  });
}

async function migrateFrom(version: 8 | 9 | 10 | 11 | 12 | 13 | 14): Promise<{ upgraded: Database; isLoki: boolean }> {
  const legacyDb = createTestDatabase(legacySchema(version));
  await insertHistory(legacyDb, version);
  const original = legacyDb.adapter.underlyingAdapter as unknown as LokiJSAdapter | SQLiteAdapter;
  const adapter = await original.testClone({ schema, migrations });
  return {
    upgraded: databaseWithAdapter(adapter),
    isLoki: !('_dispatcherType' in original),
  };
}

/** Céntimos y signo sobreviven intactos en ambos motores. */
async function expectLegacyMoneyPreserved(upgraded: Database, auditRows = 0): Promise<Transaction> {
  const tx = await upgraded.get<Transaction>('transactions').find('tx_expense');
  expect(tx.amountCents).toBe(317);
  expect(tx.amountSigned).toBe(-317);
  const legOut = await upgraded.get<Transaction>('transactions').find('tx_leg_out');
  const legIn = await upgraded.get<Transaction>('transactions').find('tx_leg_in');
  expect(legOut.amountSigned).toBe(-10000);
  expect(legIn.amountSigned).toBe(10000);
  // La tabla de auditoría nace vacía en v8/v9: ninguna edición histórica.
  expect(await upgraded.get('transaction_fx_edits').query().fetchCount()).toBe(auditRows);
  return tx;
}

/** Backfill SQL determinista: solo observable en SQLite (Loki ignora el SQL). */
async function expectSqlBackfillApplied(upgraded: Database): Promise<void> {
  const tx = await upgraded.get<Transaction>('transactions').find('tx_expense');
  expect(tx.currencyCode).toBe('USD');
  expect(tx.currencyScale).toBe(2);
  const jpy = await upgraded.get<Transaction>('transactions').find('tx_jpy');
  expect(jpy.currencyCode).toBe('JPY');
  expect(jpy.currencyScale).toBe(0);
  const transfer = await upgraded.get<TransferRecord>('transfers').find('tgrp_1');
  expect(transfer._raw).toMatchObject({
    from_currency_code: 'USD',
    from_currency_scale: 2,
    to_currency_code: 'USD',
    to_currency_scale: 2,
    rate_num: 1,
    rate_den: 1,
    rate_at: 0,
    rate_method: 'legacy-same-currency',
  });
}

it('upgrades v8 to v10 without changing legacy transactions', async () => {
  const { upgraded, isLoki } = await migrateFrom(8);
  const tx = await expectLegacyMoneyPreserved(upgraded);
  expect(tx._raw).toMatchObject({ occurrence_key: null });
  if (!isLoki) {
    await expectSqlBackfillApplied(upgraded);
  }
});

it('upgrades v9 to v10 preserving occurrence keys and cents', async () => {
  const { upgraded, isLoki } = await migrateFrom(9);
  const tx = await expectLegacyMoneyPreserved(upgraded);
  expect(tx.occurrenceKey).toBe('rule_recurring_1:1766534400000');
  const jpy = await upgraded.get<Transaction>('transactions').find('tx_jpy');
  expect(jpy.occurrenceKey).toBe(null);
  if (!isLoki) {
    await expectSqlBackfillApplied(upgraded);
  }
});

it('upgrades v10 to v11 leaving the capture snapshot empty and the audit intact', async () => {
  const { upgraded } = await migrateFrom(10);
  const tx = await expectLegacyMoneyPreserved(upgraded, 1);
  // Sin snapshot de captura: el histórico sigue siendo un movimiento ordinario.
  expect(tx._raw).toMatchObject({
    original_currency_code: null,
    original_currency_scale: null,
    original_amount_cents: null,
  });
  const [audit] = await upgraded.get('transaction_fx_edits').query().fetch();
  expect(audit._raw).toMatchObject({
    transaction_id: 'tx_expense',
    before_amount_cents: 317,
    after_amount_cents: 400,
    before_original_amount_cents: null,
    after_original_amount_cents: null,
  });
});

it('upgrades v11 to v12 additively: audit intact, no deletion marks, no transfer audits', async () => {
  const { upgraded } = await migrateFrom(11);
  const tx = await expectLegacyMoneyPreserved(upgraded, 1);
  // v12 solo añade columnas/tabla: ningún dato se descarta ni transforma.
  expect(tx._raw).toMatchObject({ original_amount_cents: null });
  const [audit] = await upgraded.get('transaction_fx_edits').query().fetch();
  expect(audit._raw).toMatchObject({ transaction_deleted_at: null });
  expect(await upgraded.get('transfer_fx_edits').query().fetchCount()).toBe(0);
});

it('upgrades v12 to v13 additively: budgets/goals intact, legacy scope is consolidated USD', async () => {
  const { upgraded, isLoki } = await migrateFrom(12);
  const tx = await expectLegacyMoneyPreserved(upgraded, 1);
  expect(tx._raw).toMatchObject({ original_amount_cents: null });

  const [budget] = await upgraded.get('budgets').query().fetch();
  expect(budget._raw).toMatchObject({ category_id: 'cat_food', amount_cents: 20000, account_id: null });
  const [goal] = await upgraded.get('goals').query().fetch();
  expect(goal._raw).toMatchObject({ name: 'Trip', target_cents: 100000, account_id: null });
  // Backfill SQL determinista (D-11): consolidado USD; Loki lo deja a null y
  // los lectores lo tratan igual que USD.
  if (!isLoki) {
    expect(budget._raw).toMatchObject({ currency_code: 'USD' });
    expect(goal._raw).toMatchObject({ currency_code: 'USD' });
  } else {
    expect((budget._raw as Record<string, unknown>).currency_code).toBe(null);
    expect((goal._raw as Record<string, unknown>).currency_code).toBe(null);
  }
});

it('upgrades v13 to v14 additively: empty subscriptions tables, legacy data intact', async () => {
  const { upgraded } = await migrateFrom(13);
  const tx = await expectLegacyMoneyPreserved(upgraded, 1);
  expect(tx._raw).toMatchObject({ original_amount_cents: null });
  // v14 solo crea tablas: vacías, sin backfill y sin transformar nada.
  expect(await upgraded.get('subscriptions').query().fetchCount()).toBe(0);
  expect(await upgraded.get('subscription_charges').query().fetchCount()).toBe(0);
});
