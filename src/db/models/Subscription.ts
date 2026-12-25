import { Model } from '@nozbe/watermelondb';
import { field, text } from '@nozbe/watermelondb/decorators';
import type { Frequency, IntervalUnit } from '../../utils/schedule';
import type { SubscriptionStatus } from '../../utils/subscriptions';

export type { Frequency, IntervalUnit } from '../../utils/schedule';
export type { SubscriptionStatus } from '../../utils/subscriptions';

/**
 * Suscripción (P7-01): importe/divisa congelados (D-01/D-02), frecuencia con
 * la misma semántica de agenda que recurring_rules y estado propio. El cobro
 * real nunca se materializa automáticamente: solo con acción explícita
 * (markSubscriptionCharged), que añade el cargo al historial.
 */
export default class Subscription extends Model {
  static table = 'subscriptions';

  @text('name') name!: string;
  @text('category_id') categoryId?: string;
  @text('frequency') frequency!: Frequency;
  /** weekly: 1..7 (L-D); monthly: 1..31. */
  @field('schedule_day') scheduleDay?: number;
  /** custom: cada N días/semanas/meses. */
  @field('interval_count') intervalCount?: number;
  @text('interval_unit') intervalUnit?: IntervalUnit;
  @field('amount_cents') amountCents!: number;
  @text('currency_code') currencyCode!: string;
  @field('currency_scale') currencyScale!: number;
  @text('status') status!: SubscriptionStatus;
  @field('next_charge') nextCharge!: number;
  @field('created_at') createdAt!: number;
  @field('updated_at') updatedAt!: number;
}
