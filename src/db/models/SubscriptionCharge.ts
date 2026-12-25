import { Model } from '@nozbe/watermelondb';
import { field, text } from '@nozbe/watermelondb/decorators';

/**
 * Historial de cobros de una suscripción (P7-01). Append-only: cada fila
 * congela importe/divisa/escala en el momento del cobro (D-01/D-02) y nunca
 * se recalcula. No es una transacción del ledger: no toca saldos.
 */
export default class SubscriptionCharge extends Model {
  static table = 'subscription_charges';

  @text('subscription_id') subscriptionId!: string;
  @field('occurred_on') occurredOn!: number;
  @field('amount_cents') amountCents!: number;
  @text('currency_code') currencyCode!: string;
  @field('currency_scale') currencyScale!: number;
  @field('created_at') createdAt!: number;
}
