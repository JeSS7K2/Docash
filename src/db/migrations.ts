import {
  schemaMigrations,
  addColumns,
  createTable,
  unsafeExecuteSql,
} from '@nozbe/watermelondb/Schema/migrations';

import { OCCURRENCE_INDEX } from './schema';

// v1: baseline (instalación limpia).
// v2: budgets + recurring_rules.
// v3: budgets.period/interval_days + recurring_rules.schedule_day.
// v8: streak settings, daily reviews and milestone unlocks.
// v9: transactions.occurrence_key (idempotencia de recurrentes).
// v10: snapshots monetarios aditivos y auditoría de ediciones FX.
// v11: importe/divisa original de la captura FX en transacciones y auditoría
//      (P2-03 · D-05). Solo addColumns: sin backfill, el legado se queda con
//      NULL (movimiento ordinario en la divisa de la cuenta).
// v12: marca de eliminación en auditorías (R-03) y auditoría de
//      transferencias (P2-04 · D-06). Solo addColumns/createTable: sin
//      backfill ni transformación de datos.
// v13: alcance de presupuestos/metas (P2-05 · D-11). Solo addColumns con
//      backfill determinista del legado: consolidado USD (D-11), account_id
//      queda NULL (consolidado).
// v14: suscripciones e historial de cobros (P7-01). Solo createTable: sin
//      backfill ni transformación de datos (tablas nuevas vacías).
// v15: categories.is_hidden (quitar sin borrar). Solo addColumns, sin backfill.
//
// Los índices compuestos (no soportados por el builder) se crean idempotente
// en cada arranque (ver database.ts).
export default schemaMigrations({
  migrations: [
    {
      toVersion: 2,
      steps: [
        createTable({
          name: 'budgets',
          columns: [
            { name: 'category_id', type: 'string', isIndexed: true },
            { name: 'amount_cents', type: 'number' },
            { name: 'created_at', type: 'number' },
            { name: 'updated_at', type: 'number' },
          ],
        }),
        createTable({
          name: 'recurring_rules',
          columns: [
            { name: 'account_id', type: 'string', isIndexed: true },
            { name: 'category_id', type: 'string' },
            { name: 'kind', type: 'string' },
            { name: 'amount_cents', type: 'number' },
            { name: 'note', type: 'string' },
            { name: 'frequency', type: 'string' },
            { name: 'next_run', type: 'number', isIndexed: true },
            { name: 'active', type: 'boolean' },
            { name: 'created_at', type: 'number' },
            { name: 'updated_at', type: 'number' },
          ],
        }),
      ],
    },
    {
      toVersion: 3,
      steps: [
        addColumns({
          table: 'budgets',
          columns: [
            { name: 'period', type: 'string', isOptional: true },
            { name: 'interval_days', type: 'number', isOptional: true },
          ],
        }),
        addColumns({
          table: 'recurring_rules',
          columns: [{ name: 'schedule_day', type: 'number', isOptional: true }],
        }),
      ],
    },
    {
      toVersion: 4,
      steps: [
        // Categoría "Otros" de ingresos retirada del producto.
        unsafeExecuteSql("DELETE FROM categories WHERE id = 'cat_other_inc';"),
      ],
    },
    {
      toVersion: 5,
      steps: [
        addColumns({
          table: 'recurring_rules',
          columns: [
            { name: 'interval_count', type: 'number', isOptional: true },
            { name: 'interval_unit', type: 'string', isOptional: true },
          ],
        }),
        addColumns({
          table: 'budgets',
          columns: [{ name: 'interval_unit', type: 'string', isOptional: true }],
        }),
      ],
    },
    {
      toVersion: 6,
      steps: [
        createTable({
          name: 'goals',
          columns: [
            { name: 'name', type: 'string' },
            { name: 'target_cents', type: 'number' },
            { name: 'deadline', type: 'number', isOptional: true },
            { name: 'created_at', type: 'number' },
            { name: 'updated_at', type: 'number' },
          ],
        }),
      ],
    },
    {
      toVersion: 7,
      steps: [
        addColumns({
          table: 'goals',
          columns: [{ name: 'include_balance', type: 'boolean', isOptional: true }],
        }),
      ],
    },
    {
      toVersion: 8,
      steps: [
        createTable({
          name: 'streak_settings',
          columns: [
            { name: 'enabled', type: 'boolean' },
            { name: 'review_time_zone', type: 'string' },
            { name: 'activated_at_utc', type: 'number' },
            { name: 'show_home_card', type: 'boolean' },
            { name: 'celebrations_enabled', type: 'boolean' },
            { name: 'reminder_enabled', type: 'boolean' },
            { name: 'reminder_local_time', type: 'string', isOptional: true },
            { name: 'last_evaluated_local_date', type: 'string', isOptional: true },
            { name: 'last_observed_at_utc', type: 'number', isOptional: true },
            { name: 'schema_version', type: 'number' },
          ],
        }),
        createTable({
          name: 'daily_reviews',
          columns: [
            { name: 'local_date', type: 'string', isIndexed: true },
            { name: 'confirmed_at_utc', type: 'number' },
            { name: 'timezone_at_confirmation', type: 'string' },
            { name: 'method', type: 'string' },
            { name: 'financial_revision_at_confirmation', type: 'number', isOptional: true },
          ],
        }),
        createTable({
          name: 'milestone_unlocks',
          columns: [
            { name: 'milestone', type: 'string', isIndexed: true },
            { name: 'unlocked_at_utc', type: 'number' },
            { name: 'acknowledged_at_utc', type: 'number', isOptional: true },
          ],
        }),
      ],
    },
    {
      toVersion: 9,
      steps: [
        addColumns({
          table: 'transactions',
          columns: [{ name: 'occurrence_key', type: 'string', isOptional: true }],
        }),
        unsafeExecuteSql(OCCURRENCE_INDEX),
      ],
    },
    {
      toVersion: 10,
      steps: [
        addColumns({
          table: 'accounts',
          columns: [{ name: 'currency_scale', type: 'number', isOptional: true }],
        }),
        addColumns({
          table: 'transactions',
          columns: [
            { name: 'currency_code', type: 'string', isOptional: true },
            { name: 'currency_scale', type: 'number', isOptional: true },
            { name: 'rate_num', type: 'number', isOptional: true },
            { name: 'rate_den', type: 'number', isOptional: true },
            { name: 'rate_at', type: 'number', isOptional: true },
            { name: 'rate_method', type: 'string', isOptional: true },
          ],
        }),
        addColumns({
          table: 'transfers',
          columns: [
            { name: 'from_currency_code', type: 'string', isOptional: true },
            { name: 'from_currency_scale', type: 'number', isOptional: true },
            { name: 'to_currency_code', type: 'string', isOptional: true },
            { name: 'to_currency_scale', type: 'number', isOptional: true },
            { name: 'rate_num', type: 'number', isOptional: true },
            { name: 'rate_den', type: 'number', isOptional: true },
            { name: 'rate_at', type: 'number', isOptional: true },
            { name: 'rate_method', type: 'string', isOptional: true },
          ],
        }),
        createTable({
          name: 'transaction_fx_edits',
          columns: [
            { name: 'transaction_id', type: 'string', isIndexed: true },
            { name: 'occurred_at', type: 'number' },
            { name: 'before_amount_cents', type: 'number' },
            { name: 'after_amount_cents', type: 'number' },
            { name: 'currency_code', type: 'string' },
            { name: 'currency_scale', type: 'number' },
            { name: 'rate_num', type: 'number', isOptional: true },
            { name: 'rate_den', type: 'number', isOptional: true },
            { name: 'rate_at', type: 'number', isOptional: true },
            { name: 'rate_method', type: 'string', isOptional: true },
          ],
        }),
        unsafeExecuteSql('UPDATE accounts SET currency_scale = CASE currency WHEN \'JPY\' THEN 0 WHEN \'KWD\' THEN 3 ELSE 2 END WHERE currency_scale IS NULL;'),
        unsafeExecuteSql(`UPDATE transactions
          SET currency_code = (SELECT currency FROM accounts WHERE accounts.id = transactions.account_id),
              currency_scale = CASE
                WHEN (SELECT currency FROM accounts WHERE accounts.id = transactions.account_id) = 'JPY' THEN 0
                WHEN (SELECT currency FROM accounts WHERE accounts.id = transactions.account_id) = 'KWD' THEN 3
                ELSE 2 END
          WHERE currency_code IS NULL;`),
        unsafeExecuteSql(`UPDATE transfers SET
            from_currency_code = (SELECT currency FROM accounts WHERE accounts.id = transfers.from_account_id),
            from_currency_scale = CASE WHEN (SELECT currency FROM accounts WHERE accounts.id = transfers.from_account_id) = 'JPY' THEN 0 WHEN (SELECT currency FROM accounts WHERE accounts.id = transfers.from_account_id) = 'KWD' THEN 3 ELSE 2 END,
            to_currency_code = (SELECT currency FROM accounts WHERE accounts.id = transfers.to_account_id),
            to_currency_scale = CASE WHEN (SELECT currency FROM accounts WHERE accounts.id = transfers.to_account_id) = 'JPY' THEN 0 WHEN (SELECT currency FROM accounts WHERE accounts.id = transfers.to_account_id) = 'KWD' THEN 3 ELSE 2 END,
            rate_num = 1, rate_den = 1, rate_at = 0, rate_method = 'legacy-same-currency'
          WHERE rate_num IS NULL;`),
      ],
    },
    {
      toVersion: 11,
      steps: [
        addColumns({
          table: 'transactions',
          columns: [
            { name: 'original_currency_code', type: 'string', isOptional: true },
            { name: 'original_currency_scale', type: 'number', isOptional: true },
            { name: 'original_amount_cents', type: 'number', isOptional: true },
          ],
        }),
        addColumns({
          table: 'transaction_fx_edits',
          columns: [
            { name: 'before_original_amount_cents', type: 'number', isOptional: true },
            { name: 'after_original_amount_cents', type: 'number', isOptional: true },
          ],
        }),
      ],
    },
    {
      toVersion: 12,
      steps: [
        addColumns({
          table: 'transaction_fx_edits',
          columns: [{ name: 'transaction_deleted_at', type: 'number', isOptional: true }],
        }),
        createTable({
          name: 'transfer_fx_edits',
          columns: [
            { name: 'transfer_id', type: 'string', isIndexed: true },
            { name: 'occurred_at', type: 'number' },
            { name: 'before_amount_cents', type: 'number' },
            { name: 'after_amount_cents', type: 'number' },
            { name: 'before_to_amount_cents', type: 'number' },
            { name: 'after_to_amount_cents', type: 'number' },
            { name: 'before_fee_cents', type: 'number' },
            { name: 'after_fee_cents', type: 'number' },
            { name: 'rate_num', type: 'number', isOptional: true },
            { name: 'rate_den', type: 'number', isOptional: true },
            { name: 'rate_at', type: 'number', isOptional: true },
            { name: 'rate_method', type: 'string', isOptional: true },
            { name: 'transfer_deleted_at', type: 'number', isOptional: true },
          ],
        }),
      ],
    },
    {
      toVersion: 13,
      steps: [
        addColumns({
          table: 'budgets',
          columns: [
            { name: 'account_id', type: 'string', isOptional: true },
            { name: 'currency_code', type: 'string', isOptional: true },
          ],
        }),
        addColumns({
          table: 'goals',
          columns: [
            { name: 'account_id', type: 'string', isOptional: true },
            { name: 'currency_code', type: 'string', isOptional: true },
          ],
        }),
        // Backfill determinista (D-11): el alcance histórico por defecto es el
        // consolidado USD de P1; account_id NULL = consolidado.
        unsafeExecuteSql("UPDATE budgets SET currency_code = 'USD' WHERE currency_code IS NULL;"),
        unsafeExecuteSql("UPDATE goals SET currency_code = 'USD' WHERE currency_code IS NULL;"),
      ],
    },
    {
      toVersion: 14,
      steps: [
        createTable({
          name: 'subscriptions',
          columns: [
            { name: 'name', type: 'string' },
            { name: 'category_id', type: 'string', isIndexed: true },
            { name: 'frequency', type: 'string' },
            { name: 'schedule_day', type: 'number', isOptional: true },
            { name: 'interval_count', type: 'number', isOptional: true },
            { name: 'interval_unit', type: 'string', isOptional: true },
            { name: 'amount_cents', type: 'number' },
            { name: 'currency_code', type: 'string' },
            { name: 'currency_scale', type: 'number' },
            { name: 'status', type: 'string' },
            { name: 'next_charge', type: 'number', isIndexed: true },
            { name: 'created_at', type: 'number' },
            { name: 'updated_at', type: 'number' },
          ],
        }),
        createTable({
          name: 'subscription_charges',
          columns: [
            { name: 'subscription_id', type: 'string', isIndexed: true },
            { name: 'occurred_on', type: 'number', isIndexed: true },
            { name: 'amount_cents', type: 'number' },
            { name: 'currency_code', type: 'string' },
            { name: 'currency_scale', type: 'number' },
            { name: 'created_at', type: 'number' },
          ],
        }),
      ],
    },
    {
      // Aditiva: null/false = visible. No toca ninguna fila existente.
      toVersion: 15,
      steps: [
        addColumns({
          table: 'categories',
          columns: [{ name: 'is_hidden', type: 'boolean', isOptional: true }],
        }),
      ],
    },
    {
      toVersion: 16,
      steps: [createTable({
        name: 'assistant_executions',
        columns: [
          { name: 'execution_id', type: 'string', isIndexed: true },
          { name: 'profile_id', type: 'string', isIndexed: true },
          { name: 'draft_json', type: 'string' },
          { name: 'transaction_id', type: 'string' },
          { name: 'created_at', type: 'number' },
        ],
      })],
    },
    {
      // Aditiva: solo tablas nuevas; el historial anterior sigue además en MMKV.
      toVersion: 17,
      steps: [
        createTable({
          name: 'chat_threads',
          columns: [
            { name: 'profile', type: 'string', isIndexed: true },
            { name: 'title', type: 'string' },
            { name: 'purpose', type: 'string', isOptional: true },
            { name: 'summary', type: 'string', isOptional: true },
            { name: 'terms_version', type: 'string', isOptional: true },
            { name: 'created_at', type: 'number' },
            { name: 'updated_at', type: 'number' },
          ],
        }),
        createTable({
          name: 'chat_messages',
          columns: [
            { name: 'thread_id', type: 'string', isIndexed: true },
            { name: 'position', type: 'number' },
            { name: 'role', type: 'string' },
            { name: 'content', type: 'string' },
            { name: 'data_json', type: 'string', isOptional: true },
            { name: 'created_at', type: 'number' },
          ],
        }),
        createTable({
          name: 'agent_memories',
          columns: [
            { name: 'profile', type: 'string', isIndexed: true },
            { name: 'text', type: 'string' },
            { name: 'expires_at', type: 'number', isOptional: true },
            { name: 'created_at', type: 'number' },
            { name: 'updated_at', type: 'number' },
          ],
        }),
        createTable({
          name: 'agent_feedback',
          columns: [
            { name: 'profile', type: 'string', isIndexed: true },
            { name: 'thread_id', type: 'string' },
            { name: 'message_id', type: 'string', isIndexed: true },
            { name: 'rating', type: 'string' },
            { name: 'reason', type: 'string', isOptional: true },
            { name: 'model', type: 'string', isOptional: true },
            { name: 'terms_version', type: 'string', isOptional: true },
            { name: 'created_at', type: 'number' },
          ],
        }),
      ],
    },
  ],
});
