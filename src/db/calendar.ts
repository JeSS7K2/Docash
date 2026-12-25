import { Q, type Database } from '@nozbe/watermelondb';
import type Transaction from './models/Transaction';
import type RecurringRule from './models/RecurringRule';
import type Category from './models/Category';
import {
  occurrenceKey,
  projectOccurrences,
  type CalendarOccurrence,
  type CalendarWindow,
} from '../utils/calendar';

/** Datos del calendario de UNA cuenta para una ventana mensual acotada. */
export interface CalendarData {
  /** Movimientos reales del mes (incluye patas de transferencia). */
  real: Transaction[];
  /** Previstos no materializados (deduplicados contra lo real por occurrence_key). */
  upcoming: CalendarOccurrence[];
}

/**
 * Lectura acotada por ventana y cuenta: movimientos reales del mes + reglas
 * activas de la cuenta. Las ocurrencias se derivan con `projectOccurrences`
 * (reutiliza `advanceSchedule`) y se descartan las que ya tienen transacción
 * real con su `occurrence_key`. Nunca escribe ni materializa nada.
 */
export async function fetchCalendarData(
  db: Database,
  window: CalendarWindow,
  accountId: string,
): Promise<CalendarData> {
  const [real, rules] = await Promise.all([
    db
      .get<Transaction>('transactions')
      .query(
        Q.where('account_id', accountId),
        Q.where('occurred_on', Q.gte(window.from)),
        Q.where('occurred_on', Q.lt(window.to)),
        Q.sortBy('occurred_on', Q.asc),
      )
      .fetch(),
    db
      .get<RecurringRule>('recurring_rules')
      .query(Q.where('account_id', accountId), Q.where('active', true))
      .fetch(),
  ]);

  const materialized = new Set<string>();
  for (const tx of real) {
    if (tx.occurrenceKey) {
      materialized.add(tx.occurrenceKey);
    }
  }
  const upcoming = projectOccurrences(rules, window).filter(
    o => !materialized.has(occurrenceKey(o.ruleId, o.runAt)),
  );
  return { real, upcoming };
}

/** Nombres de categoría para filas de agenda; vacío si la categoría ya no existe. */
export async function fetchCategoryNames(
  db: Database,
  categoryIds: string[],
): Promise<Record<string, string>> {
  const unique = Array.from(new Set(categoryIds.filter(Boolean)));
  if (unique.length === 0) {
    return {};
  }
  const rows = await db.get<Category>('categories').query(Q.where('id', Q.oneOf(unique))).fetch();
  const names: Record<string, string> = {};
  for (const row of rows) {
    names[row.id] = row.name;
  }
  return names;
}
