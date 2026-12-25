import { Q, type Database, type Model } from '@nozbe/watermelondb';
import { prepareNewTransaction, type EntryKind } from './operations';
import type RecurringRule from './models/RecurringRule';
import type { Frequency, IntervalUnit } from './models/RecurringRule';
import type Transaction from './models/Transaction';
import type Account from './models/Account';
import { advanceSchedule, isoWeekday, type Schedule } from '../utils/schedule';
import { findRecord, withId } from './records';

export interface RecurringInput {
  accountId: string;
  categoryId: string;
  kind: EntryKind;
  amountCents: number;
  frequency: Frequency;
  /** weekly: 1..7; monthly: 1..31. */
  scheduleDay?: number;
  /** custom: cada N días/semanas/meses. */
  intervalCount?: number;
  intervalUnit?: IntervalUnit;
  note?: string;
  /** Override del próximo disparo (tests/pruebas). */
  nextRun?: number;
}

const MAX_CATCHUP = 60; // tope anti-bucle si next_run quedó muy atrás

/** Día por defecto si no se especifica: hoy. */
export function defaultScheduleDay(frequency: Frequency, fromMs = Date.now()): number {
  if (frequency === 'weekly') {
    return isoWeekday(new Date(fromMs));
  }
  return new Date(fromMs).getDate();
}

function scheduleOf(rule: RecurringRule): Schedule {
  return {
    frequency: rule.frequency,
    day: rule.scheduleDay,
    count: rule.intervalCount ?? 1,
    unit: rule.intervalUnit ?? 'day',
  };
}

/** Resumes a paused rule without creating catch-up occurrences. */
export async function setRecurringRuleActive(
  db: Database,
  ruleId: string,
  active: boolean,
  now = Date.now(),
): Promise<RecurringRule> {
  return db.write(async () => {
    const rule = await findRecord<RecurringRule>(db, 'recurring_rules', ruleId);
    if (rule.active === active) return rule;
    if (active) {
      const account = await findRecord<Account>(db, 'accounts', rule.accountId);
      if (account.isArchived) throw new Error('Cannot resume a recurring rule for an archived account');
    }
    const nextRun = active && rule.nextRun <= now ? advanceSchedule(scheduleOf(rule), now) : rule.nextRun;
    if (active && (!Number.isSafeInteger(nextRun) || nextRun <= now)) {
      throw new Error('Invalid recurring schedule');
    }
    return rule.update(r => {
      r.active = active;
      r.nextRun = nextRun;
      r.updatedAt = now;
    });
  });
}

export async function createRecurringRule(
  db: Database,
  input: RecurringInput,
): Promise<RecurringRule> {
  if (input.kind !== 'expense' && input.kind !== 'income') {
    throw new Error(`Recurring kind must be expense or income, got: ${input.kind}`);
  }
  const now = Date.now();
  const needsDay = input.frequency === 'weekly' || input.frequency === 'monthly';
  const day = needsDay ? input.scheduleDay ?? defaultScheduleDay(input.frequency, now) : undefined;
  const schedule: Schedule = {
    frequency: input.frequency,
    day,
    count: input.intervalCount ?? 1,
    unit: input.intervalUnit ?? 'day',
  };
  const nextRun = input.nextRun ?? advanceSchedule(schedule, now);

  return db.write(async () => {
    const account = await findRecord<Account>(db, 'accounts', input.accountId);
    if (account.isArchived) {
      throw new Error('Cannot create a recurring rule for an archived account');
    }
    return db.get<RecurringRule>('recurring_rules').create(r => {
      r.accountId = input.accountId;
      r.categoryId = input.categoryId;
      r.kind = input.kind;
      r.amountCents = input.amountCents;
      r.note = (input.note ?? '').trim();
      r.frequency = input.frequency;
      if (day !== undefined) {
        r.scheduleDay = day;
      }
      if (input.frequency === 'custom') {
        r.intervalCount = Math.max(Math.round(input.intervalCount ?? 1), 1);
        r.intervalUnit = input.intervalUnit ?? 'day';
      }
      r.nextRun = nextRun;
      r.active = true;
      r.createdAt = now;
      r.updatedAt = now;
    });
  });
}

export async function deleteRecurringRule(db: Database, id: string): Promise<void> {
  await db.write(async () => {
    const rule = await findRecord<RecurringRule>(db, 'recurring_rules', id);
    await rule.markAsDeleted();
  });
}

/**
 * Crea las transacciones de las reglas vencidas y avanza next_run respetando
 * el día/intervalo configurado. Devuelve cuántas transacciones se generaron.
 *
 * Cada regla se procesa en UN writer y UN batch (creaciones + avance de
 * next_run): un fallo no deja estado parcial. La clave única occurrence_key
 * (`ruleId:runAt`) hace que un reintento nunca duplique una ocurrencia ya
 * creada.
 */
export async function runDueRecurring(db: Database, now = Date.now()): Promise<number> {
  const rules = await db
    .get<RecurringRule>('recurring_rules')
    .query(Q.where('active', true), Q.where('next_run', Q.lte(now)))
    .fetch();

  let created = 0;
  for (const rule of rules) {
    try {
      const ruleCreated = await db.write(async () => {
        let fresh: RecurringRule;
        try {
          fresh = await findRecord<RecurringRule>(db, 'recurring_rules', rule.id);
        } catch {
          return 0; // borrada mientras tanto
        }
        if (!fresh.active || fresh.nextRun > now) {
          return 0;
        }
        const schedule = scheduleOf(fresh);
        const occurrences: number[] = [];
        let runAt = fresh.nextRun;
        while (runAt <= now && occurrences.length < MAX_CATCHUP) {
          occurrences.push(runAt);
          const next = advanceSchedule(schedule, runAt);
          if (!Number.isSafeInteger(next) || next <= runAt) {
            throw new Error('Invalid recurring schedule');
          }
          runAt = next;
        }

        const keys = occurrences.map(runOn => `${fresh.id}:${runOn}`);
        const existingKeys = new Set<string>();
        if (keys.length > 0) {
          const existing = await db
            .get<Transaction>('transactions')
            .query(Q.where('occurrence_key', Q.oneOf(keys)))
            .fetch();
          for (const tx of existing) {
            if (tx.occurrenceKey) {
              existingKeys.add(tx.occurrenceKey);
            }
          }
        }
        // Una ocurrencia borrada en otro equipo no se vuelve a anotar.
        const deletedIds = new Set(await db.adapter.getDeletedRecords('transactions'));

        const batch: Model[] = [];
        for (let i = 0; i < occurrences.length; i += 1) {
          // Mismo id en todos los equipos: si dos la anotan sin conexión, al
          // sincronizar es una sola.
          const id = `occ-${keys[i]}`;
          if (existingKeys.has(keys[i]) || deletedIds.has(id)) {
            continue;
          }
          batch.push(
            withId(await prepareNewTransaction(db, {
              accountId: fresh.accountId,
              categoryId: fresh.categoryId,
              kind: fresh.kind,
              amountCents: fresh.amountCents,
              note: fresh.note,
              occurredOn: occurrences[i],
              occurrenceKey: keys[i],
            }), id),
          );
        }
        const createdCount = batch.length;

        // prepareUpdate muta el modelo en caché antes de confirmar el batch.
        const previous = { ...fresh._raw };
        batch.push(
          fresh.prepareUpdate(r => {
            r.nextRun = runAt;
            r.updatedAt = Date.now();
          }),
        );
        try {
          await db.batch(batch);
        } catch (error) {
          fresh._raw = previous;
          throw error;
        }
        return createdCount;
      });
      created += ruleCreated;
    } catch (error) {
      console.error('[recurring] failed for rule', rule.id, error);
    }
  }
  return created;
}
