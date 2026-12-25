import { Model } from '@nozbe/watermelondb';
import { field, text } from '@nozbe/watermelondb/decorators';

/** Immutable audit row for a confirmed monetary edit. */
export default class TransactionFxEdit extends Model {
  static table = 'transaction_fx_edits';

  @text('transaction_id') transactionId!: string;
  @field('occurred_at') occurredAt!: number;
  @field('before_amount_cents') beforeAmountCents!: number;
  @field('after_amount_cents') afterAmountCents!: number;
  @text('currency_code') currencyCode!: string;
  @field('currency_scale') currencyScale!: number;
  @field('rate_num') rateNum?: number;
  @field('rate_den') rateDen?: number;
  @field('rate_at') rateAt?: number;
  @text('rate_method') rateMethod?: string;
  /** Snapshot "antes" del importe original (v11); el "después" vive en la transacción. */
  @field('before_original_amount_cents') beforeOriginalAmountCents?: number;
  @field('after_original_amount_cents') afterOriginalAmountCents?: number;
  /** Instante de eliminación del movimiento auditado (v12, R-03). */
  @field('transaction_deleted_at') transactionDeletedAt?: number;
}
