import { Model } from '@nozbe/watermelondb';
import { field, text } from '@nozbe/watermelondb/decorators';

// Fila de pareo de transferencias. El id de esta fila ES el
// transfer_group_id que comparten las dos patas en transactions.
export default class TransferRecord extends Model {
  static table = 'transfers';

  @text('from_tx_id') fromTxId!: string;
  @text('to_tx_id') toTxId!: string;
  @text('from_account_id') fromAccountId!: string;
  @text('to_account_id') toAccountId!: string;
  @field('amount_cents') amountCents!: number;
  @field('fee_cents') feeCents!: number;
  @text('from_currency_code') fromCurrencyCode?: string;
  @field('from_currency_scale') fromCurrencyScale?: number;
  @text('to_currency_code') toCurrencyCode?: string;
  @field('to_currency_scale') toCurrencyScale?: number;
  @field('rate_num') rateNum?: number;
  @field('rate_den') rateDen?: number;
  @field('rate_at') rateAt?: number;
  @text('rate_method') rateMethod?: string;
}
