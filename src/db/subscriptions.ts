import { Q, type Database, type Model } from '@nozbe/watermelondb';
import { advanceSchedule, isoWeekday, type Schedule } from '../utils/schedule';
import { currencyScale, isValidCurrencyCode } from '../utils/fx';
import {
  findDuplicateSubscriptionPairs,
  scheduleSignature,
  suggestSubscriptionsFromRules,
  type SubscriptionFrequency,
  type SubscriptionLike,
  type SubscriptionStatus,
} from '../utils/subscriptions';
import type Subscription from './models/Subscription';
import type SubscriptionCharge from './models/SubscriptionCharge';
import type RecurringRule from './models/RecurringRule';
import { findRecord, forgetDeletions, withId } from './records';

const MAX_NAME = 80;
const MAX_CATCHUP = 60; // tope anti-bucle si next_charge quedó muy atrás

export type { SubscriptionFrequency, SubscriptionStatus };
export { scheduleSignature };

export interface SubscriptionInput {
  name: string;
  amountCents: number;
  currencyCode: string;
  frequency: SubscriptionFrequency;
  /** weekly: 1..7; monthly: 1..31. */
  scheduleDay?: number;
  /** custom: cada N días/semanas/meses. */
  intervalCount?: number;
  intervalUnit?: 'day' | 'week' | 'month';
  categoryId?: string;
  /** Override del próximo cobro (tests/pruebas). */
  nextCharge?: number;
}

export interface SubscriptionPatch {
  name?: string;
  amountCents?: number;
  currencyCode?: string;
  frequency?: SubscriptionFrequency;
  scheduleDay?: number;
  intervalCount?: number;
  intervalUnit?: 'day' | 'week' | 'month';
  categoryId?: string | null;
}

function validName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed || trimmed.length > MAX_NAME) {
    throw new Error(`Invalid subscription name: "${name}"`);
  }
  return trimmed;
}

function validAmount(amountCents: number): number {
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0) {
    throw new Error(`Invalid subscription amount: ${amountCents}`);
  }
  return amountCents;
}

function validCurrency(code: string): string {
  if (!isValidCurrencyCode(code)) {
    throw new Error(`Unknown currency: "${code}"`);
  }
  return code;
}

function validFrequency(frequency: SubscriptionFrequency): SubscriptionFrequency {
  if (frequency !== 'daily' && frequency !== 'weekly' && frequency !== 'monthly' && frequency !== 'custom') {
    throw new Error(`Invalid subscription frequency: ${frequency}`);
  }
  return frequency;
}

export function subscriptionSchedule(sub: Subscription): Schedule {
  return {
    frequency: sub.frequency,
    day: sub.scheduleDay,
    count: sub.intervalCount ?? 1,
    unit: sub.intervalUnit ?? 'day',
  };
}

/** Día por defecto si no se especifica: hoy (misma regla que recurrentes). */
function defaultScheduleDay(frequency: SubscriptionFrequency, fromMs: number): number {
  if (frequency === 'weekly') {
    return isoWeekday(new Date(fromMs));
  }
  return new Date(fromMs).getDate();
}

export async function createSubscription(
  db: Database,
  input: SubscriptionInput,
  now = Date.now(),
): Promise<Subscription> {
  const name = validName(input.name);
  const amountCents = validAmount(input.amountCents);
  const currencyCode = validCurrency(input.currencyCode);
  const frequency = validFrequency(input.frequency);
  const needsDay = frequency === 'weekly' || frequency === 'monthly';
  const day = needsDay ? input.scheduleDay ?? defaultScheduleDay(frequency, now) : undefined;
  const schedule: Schedule = {
    frequency,
    day,
    count: input.intervalCount ?? 1,
    unit: input.intervalUnit ?? 'day',
  };
  const nextCharge = input.nextCharge ?? advanceSchedule(schedule, now);

  return db.write(() =>
    db.get<Subscription>('subscriptions').create(s => {
      s.name = name;
      s.categoryId = input.categoryId;
      s.frequency = frequency;
      if (day !== undefined) {
        s.scheduleDay = day;
      }
      if (frequency === 'custom') {
        s.intervalCount = Math.max(Math.round(input.intervalCount ?? 1), 1);
        s.intervalUnit = input.intervalUnit ?? 'day';
      }
      s.amountCents = amountCents;
      s.currencyCode = currencyCode;
      s.currencyScale = currencyScale(currencyCode);
      s.status = 'active';
      s.nextCharge = nextCharge;
      s.createdAt = now;
      s.updatedAt = now;
    }),
  );
}

/**
 * Edita campos de la suscripción. Cambiar divisa exige reenviar el importe
 * (se interpreta en la nueva divisa: no se reconvertir el histórico). Cambiar
 * la agenda recalcula next_charge desde ahora, sin cobros retroactivos.
 */
export async function updateSubscription(
  db: Database,
  id: string,
  patch: SubscriptionPatch,
  now = Date.now(),
): Promise<Subscription> {
  return db.write(async () => {
    const sub = await findRecord<Subscription>(db, 'subscriptions', id);
    const nextCurrency = patch.currencyCode ?? sub.currencyCode;
    if (patch.currencyCode !== undefined && patch.amountCents === undefined && patch.currencyCode !== sub.currencyCode) {
      throw new Error('Amount required when changing currency');
    }
    const nextAmount = patch.amountCents !== undefined ? validAmount(patch.amountCents) : sub.amountCents;
    const nextFrequency = patch.frequency !== undefined ? validFrequency(patch.frequency) : sub.frequency;
    const currencyChanged = nextCurrency !== sub.currencyCode;
    const scheduleChanged =
      nextFrequency !== sub.frequency ||
      (patch.scheduleDay !== undefined && patch.scheduleDay !== sub.scheduleDay) ||
      (patch.intervalCount !== undefined && patch.intervalCount !== sub.intervalCount) ||
      (patch.intervalUnit !== undefined && patch.intervalUnit !== sub.intervalUnit);
    const nextCurrencyScale = currencyChanged ? currencyScale(validCurrency(nextCurrency)) : sub.currencyScale;

    const needsDay = nextFrequency === 'weekly' || nextFrequency === 'monthly';
    const nextDay = needsDay
      ? patch.scheduleDay ?? sub.scheduleDay ?? defaultScheduleDay(nextFrequency, now)
      : undefined;
    const schedule: Schedule = {
      frequency: nextFrequency,
      day: nextDay,
      count: patch.intervalCount ?? sub.intervalCount ?? 1,
      unit: patch.intervalUnit ?? sub.intervalUnit ?? 'day',
    };

    return sub.update(s => {
      if (patch.name !== undefined) {
        s.name = validName(patch.name);
      }
      if (patch.categoryId !== undefined) {
        s.categoryId = patch.categoryId ?? undefined;
      }
      s.frequency = nextFrequency;
      s.scheduleDay = nextDay;
      if (nextFrequency === 'custom') {
        s.intervalCount = Math.max(Math.round(patch.intervalCount ?? sub.intervalCount ?? 1), 1);
        s.intervalUnit = patch.intervalUnit ?? sub.intervalUnit ?? 'day';
      } else {
        s.intervalCount = undefined;
        s.intervalUnit = undefined;
      }
      s.amountCents = nextAmount;
      s.currencyCode = nextCurrency;
      s.currencyScale = nextCurrencyScale;
      if (scheduleChanged) {
        s.nextCharge = advanceSchedule(schedule, now);
      }
      s.updatedAt = now;
    });
  });
}

/**
 * Transición de estado. Reanudar (desde paused/cancelled) avanza next_charge
 * hasta el futuro sin cobros retroactivos (misma regla que recurrentes).
 */
export async function setSubscriptionStatus(
  db: Database,
  id: string,
  status: SubscriptionStatus,
  now = Date.now(),
): Promise<Subscription> {
  if (status !== 'active' && status !== 'paused' && status !== 'cancelled') {
    throw new Error(`Invalid subscription status: ${status}`);
  }
  return db.write(async () => {
    const sub = await findRecord<Subscription>(db, 'subscriptions', id);
    let nextCharge = sub.nextCharge;
    if (status === 'active' && sub.status !== 'active' && nextCharge <= now) {
      const schedule = subscriptionSchedule(sub);
      let guard = 0;
      while (nextCharge <= now && guard < MAX_CATCHUP) {
        const next = advanceSchedule(schedule, nextCharge);
        if (!Number.isSafeInteger(next) || next <= nextCharge) {
          throw new Error('Invalid subscription schedule');
        }
        nextCharge = next;
        guard += 1;
      }
      if (nextCharge <= now) {
        throw new Error('Invalid subscription schedule');
      }
    }
    return sub.update(s => {
      s.status = status;
      s.nextCharge = nextCharge;
      s.updatedAt = now;
    });
  });
}

export async function deleteSubscription(db: Database, id: string): Promise<void> {
  await db.write(async () => {
    const sub = await findRecord<Subscription>(db, 'subscriptions', id);
    const charges = await db
      .get<SubscriptionCharge>('subscription_charges')
      .query(Q.where('subscription_id', id))
      .fetch();
    const batch: Model[] = charges.map(c => c.prepareMarkAsDeleted());
    batch.push(sub.prepareMarkAsDeleted());
    await db.batch(batch);
  });
}

/**
 * Registra un cobro en el historial y avanza next_charge en UN writer/batch.
 * Idempotente por (suscripción, fecha de cobro): repetir la misma fecha no
 * duplica ni avanza dos veces. Nunca crea transacciones del ledger.
 */
export async function markSubscriptionCharged(
  db: Database,
  id: string,
  now = Date.now(),
  occurredOn?: number,
): Promise<{ charge: SubscriptionCharge; nextCharge: number } | null> {
  return db.write(async () => {
    const sub = await findRecord<Subscription>(db, 'subscriptions', id);
    if (sub.status === 'cancelled') {
      throw new Error('Cannot charge a cancelled subscription');
    }
    const chargeDate = occurredOn ?? sub.nextCharge;
    if (!Number.isSafeInteger(chargeDate)) {
      throw new Error(`Invalid charge date: ${chargeDate}`);
    }
    const existing = await db
      .get<SubscriptionCharge>('subscription_charges')
      .query(Q.where('subscription_id', id), Q.where('occurred_on', chargeDate))
      .fetchCount();
    if (existing > 0) {
      return null;
    }

    const schedule = subscriptionSchedule(sub);
    let nextCharge = sub.nextCharge;
    let guard = 0;
    while (nextCharge <= chargeDate && guard < MAX_CATCHUP) {
      const next = advanceSchedule(schedule, nextCharge);
      if (!Number.isSafeInteger(next) || next <= nextCharge) {
        throw new Error('Invalid subscription schedule');
      }
      nextCharge = next;
      guard += 1;
    }
    if (nextCharge <= chargeDate) {
      throw new Error('Invalid subscription schedule');
    }

    // Mismo id en todos los equipos: marcar el cobro en dos cuenta una vez.
    const chargeId = `charge-${sub.id}:${chargeDate}`;
    await forgetDeletions(db, 'subscription_charges', [chargeId]);
    const charge = withId(db.get<SubscriptionCharge>('subscription_charges').prepareCreate(c => {
      c.subscriptionId = sub.id;
      c.occurredOn = chargeDate;
      c.amountCents = sub.amountCents;
      c.currencyCode = sub.currencyCode;
      c.currencyScale = sub.currencyScale;
      c.createdAt = now;
    }), chargeId);
    const previous = { ...sub._raw };
    sub.prepareUpdate(s => {
      s.nextCharge = nextCharge;
      s.updatedAt = now;
    });
    try {
      await db.batch([charge, sub]);
    } catch (error) {
      sub._raw = previous;
      throw error;
    }
    return { charge, nextCharge };
  });
}

export async function fetchSubscriptions(db: Database): Promise<Subscription[]> {
  return db
    .get<Subscription>('subscriptions')
    .query(Q.sortBy('next_charge', Q.asc))
    .fetch();
}

/** Historial de cobros de una suscripción, del más reciente al más antiguo. */
export async function fetchSubscriptionCharges(
  db: Database,
  subscriptionId: string,
  limit = 50,
): Promise<SubscriptionCharge[]> {
  return db
    .get<SubscriptionCharge>('subscription_charges')
    .query(Q.where('subscription_id', subscriptionId), Q.sortBy('occurred_on', Q.desc), Q.take(limit))
    .fetch();
}

export interface SubscriptionSuggestions {
  /** Pares que parecen la misma suscripción. Solo sugiere: no fusiona. */
  duplicatePairs: Array<[SubscriptionLike, SubscriptionLike]>;
  /** Reglas recurrentes activas aún no cubiertas por una suscripción. */
  fromRules: RecurringRule[];
}

/**
 * Detección de duplicados (P7-01): sugiere, nunca fusiona ni materializa
 * movimientos. Lectura pura sobre suscripciones y reglas activas.
 */
export async function fetchSubscriptionSuggestions(db: Database): Promise<SubscriptionSuggestions> {
  const [subs, rules] = await Promise.all([
    fetchSubscriptions(db),
    db
      .get<RecurringRule>('recurring_rules')
      .query(Q.where('active', true), Q.where('kind', 'expense'))
      .fetch(),
  ]);
  const candidates = suggestSubscriptionsFromRules(rules, subs);
  return {
    duplicatePairs: findDuplicateSubscriptionPairs(subs),
    fromRules: rules.filter(rule => candidates.some(candidate => candidate.id === rule.id)),
  };
}
