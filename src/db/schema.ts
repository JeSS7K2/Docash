import { appSchema, tableSchema } from '@nozbe/watermelondb';

// Esquema canónico v14. Montos en céntimos (INTEGER), claves de agregación
// desnormalizadas (month_key/date_key) para evitar JOINs en el home.
// Los índices compuestos viven en database.ts (ensurePerformanceSetup).
export const SCHEMA_VERSION = 17;

export const OCCURRENCE_INDEX =
  'CREATE UNIQUE INDEX IF NOT EXISTS idx_tx_occurrence_key ON transactions(occurrence_key) WHERE occurrence_key IS NOT NULL;';

export default appSchema({
  unsafeSql: (sql, kind) => kind === 'setup' ? sql + OCCURRENCE_INDEX : sql,
  version: SCHEMA_VERSION,
  tables: [
    tableSchema({
      name: 'users',
      columns: [
        { name: 'base_currency', type: 'string' },
        { name: 'created_at', type: 'number' },
      ],
    }),
    tableSchema({
      name: 'accounts',
      columns: [
        { name: 'name', type: 'string' },
        { name: 'icon', type: 'string' },
        { name: 'currency', type: 'string' },
        { name: 'currency_scale', type: 'number', isOptional: true },
        { name: 'initial_balance', type: 'number' },
        { name: 'is_archived', type: 'boolean' },
        { name: 'sort_order', type: 'number' },
        { name: 'created_at', type: 'number' },
        { name: 'updated_at', type: 'number' },
      ],
    }),
    tableSchema({
      name: 'categories',
      columns: [
        { name: 'name', type: 'string' },
        { name: 'icon', type: 'string' },
        { name: 'color', type: 'string' },
        { name: 'kind', type: 'string' },
        { name: 'sort_order', type: 'number' },
        { name: 'is_system', type: 'boolean' },
        // v15: quitada por la persona. Nunca se borra: el historial la necesita.
        { name: 'is_hidden', type: 'boolean', isOptional: true },
      ],
    }),
    tableSchema({
      name: 'transactions',
      columns: [
        { name: 'account_id', type: 'string', isIndexed: true },
        { name: 'category_id', type: 'string', isOptional: true, isIndexed: true },
        { name: 'kind', type: 'string' },
        { name: 'amount_cents', type: 'number' },
        { name: 'amount_signed', type: 'number' },
        { name: 'note', type: 'string' },
        { name: 'occurred_on', type: 'number', isIndexed: true },
        { name: 'month_key', type: 'string', isIndexed: true },
        { name: 'date_key', type: 'string', isIndexed: true },
        { name: 'transfer_group_id', type: 'string', isOptional: true, isIndexed: true },
        { name: 'occurrence_key', type: 'string', isOptional: true },
        { name: 'currency_code', type: 'string', isOptional: true },
        { name: 'currency_scale', type: 'number', isOptional: true },
        { name: 'rate_num', type: 'number', isOptional: true },
        { name: 'rate_den', type: 'number', isOptional: true },
        { name: 'rate_at', type: 'number', isOptional: true },
        { name: 'rate_method', type: 'string', isOptional: true },
        // Snapshot de captura original (v11, D-05): lo que el usuario registró
        // antes de convertir a la divisa de la cuenta. Nulo = movimiento
        // ordinario en la divisa de la cuenta.
        { name: 'original_currency_code', type: 'string', isOptional: true },
        { name: 'original_currency_scale', type: 'number', isOptional: true },
        { name: 'original_amount_cents', type: 'number', isOptional: true },
        { name: 'created_at', type: 'number' },
        { name: 'updated_at', type: 'number' },
      ],
    }),
    // Motor de transferencias (UI oculta tras flags.TRANSFERS_UI).
    // El id de Watermelon de cada fila ES el transfer_group_id.
    tableSchema({
      name: 'transfers',
      columns: [
        { name: 'from_tx_id', type: 'string', isIndexed: true },
        { name: 'to_tx_id', type: 'string', isIndexed: true },
        { name: 'from_account_id', type: 'string' },
        { name: 'to_account_id', type: 'string' },
        { name: 'amount_cents', type: 'number' },
        { name: 'fee_cents', type: 'number' },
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
    // Presupuesto por categoría (v2) + periodo configurable (v3).
    tableSchema({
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
        // Importes origen antes/después de la edición confirmada (v11, D-05).
        { name: 'before_original_amount_cents', type: 'number', isOptional: true },
        { name: 'after_original_amount_cents', type: 'number', isOptional: true },
        // Marca de eliminación del movimiento auditado (v12, R-03): el
        // movimiento se destruye y la auditoría queda como traza con esta
        // fecha; un backup puede restaurarla sin resucitar el movimiento.
        { name: 'transaction_deleted_at', type: 'number', isOptional: true },
      ],
    }),
    // Auditoría append-only de transferencias (v12, D-06): before/after de
    // importes, comisión y tasa confirmada. El borrado de la transferencia
    // marca las filas con transfer_deleted_at en el mismo batch.
    tableSchema({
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
    tableSchema({
      name: 'budgets',
      columns: [
        { name: 'category_id', type: 'string', isIndexed: true },
        { name: 'amount_cents', type: 'number' },
        { name: 'period', type: 'string', isOptional: true },
        { name: 'interval_days', type: 'number', isOptional: true },
        { name: 'interval_unit', type: 'string', isOptional: true },
        // Alcance D-11 (v13): cuenta concreta o consolidado por divisa.
        // account_id null = consolidado; la divisa se congela al crear.
        { name: 'account_id', type: 'string', isOptional: true, isIndexed: true },
        { name: 'currency_code', type: 'string', isOptional: true },
        { name: 'created_at', type: 'number' },
        { name: 'updated_at', type: 'number' },
      ],
    }),
    // Reglas de gasto/ingreso recurrente (v2) + día de calendario (v3) +
    // intervalo personalizado (v5).
    tableSchema({
      name: 'recurring_rules',
      columns: [
        { name: 'account_id', type: 'string', isIndexed: true },
        { name: 'category_id', type: 'string' },
        { name: 'kind', type: 'string' },
        { name: 'amount_cents', type: 'number' },
        { name: 'note', type: 'string' },
        { name: 'frequency', type: 'string' },
        { name: 'schedule_day', type: 'number', isOptional: true },
        { name: 'interval_count', type: 'number', isOptional: true },
        { name: 'interval_unit', type: 'string', isOptional: true },
        { name: 'next_run', type: 'number', isIndexed: true },
        { name: 'active', type: 'boolean' },
        { name: 'created_at', type: 'number' },
        { name: 'updated_at', type: 'number' },
      ],
    }),
    // Objetivos de ahorro (v6): meta + fecha límite opcional. (v7): contar saldo
    // actual. (v13): alcance D-11 por cuenta o consolidado por divisa congelada.
    tableSchema({
      name: 'goals',
      columns: [
        { name: 'name', type: 'string' },
        { name: 'target_cents', type: 'number' },
        { name: 'deadline', type: 'number', isOptional: true },
        { name: 'include_balance', type: 'boolean', isOptional: true },
        { name: 'account_id', type: 'string', isOptional: true, isIndexed: true },
        { name: 'currency_code', type: 'string', isOptional: true },
        { name: 'created_at', type: 'number' },
        { name: 'updated_at', type: 'number' },
      ],
    }),
    // Suscripciones (v14, P7-01): importe/divisa congelados, agenda propia y
    // estado. El historial de cobros vive en subscription_charges.
    tableSchema({
      name: 'subscriptions',
      columns: [
        { name: 'name', type: 'string' },
        { name: 'category_id', type: 'string', isOptional: true, isIndexed: true },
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
    // Historial de cobros (v14, P7-01): append-only, snapshot monetario al
    // cobrar. No son transacciones del ledger.
    tableSchema({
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
    tableSchema({
      name: 'assistant_executions',
      columns: [
        { name: 'execution_id', type: 'string', isIndexed: true },
        { name: 'profile_id', type: 'string', isIndexed: true },
        { name: 'draft_json', type: 'string' },
        { name: 'transaction_id', type: 'string' },
        { name: 'created_at', type: 'number' },
      ],
    }),
    tableSchema({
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
    tableSchema({
      name: 'daily_reviews',
      columns: [
        { name: 'local_date', type: 'string', isIndexed: true },
        { name: 'confirmed_at_utc', type: 'number' },
        { name: 'timezone_at_confirmation', type: 'string' },
        { name: 'method', type: 'string' },
        { name: 'financial_revision_at_confirmation', type: 'number', isOptional: true },
      ],
    }),
    tableSchema({
      name: 'milestone_unlocks',
      columns: [
        { name: 'milestone', type: 'string', isIndexed: true },
        { name: 'unlocked_at_utc', type: 'number' },
        { name: 'acknowledged_at_utc', type: 'number', isOptional: true },
      ],
    }),
    // v17: conversaciones, memoria y valoraciones del agente, por cuenta.
    tableSchema({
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
    tableSchema({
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
    tableSchema({
      name: 'agent_memories',
      columns: [
        { name: 'profile', type: 'string', isIndexed: true },
        { name: 'text', type: 'string' },
        { name: 'expires_at', type: 'number', isOptional: true },
        { name: 'created_at', type: 'number' },
        { name: 'updated_at', type: 'number' },
      ],
    }),
    tableSchema({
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
});
