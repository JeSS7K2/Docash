import { Model } from '@nozbe/watermelondb';
import { field, relation, text } from '@nozbe/watermelondb/decorators';
import type { Associations } from '@nozbe/watermelondb/Model';
import type Account from './Account';
import type Category from './Category';

export type TransactionKind = 'expense' | 'income' | 'transfer';

export default class Transaction extends Model {
  static table = 'transactions';

  static associations: Associations = {
    accounts: { type: 'belongs_to', key: 'account_id' },
    categories: { type: 'belongs_to', key: 'category_id' },
  };

  @text('account_id') accountId!: string;
  @text('category_id') categoryId?: string;
  @text('kind') kind!: TransactionKind;
  @field('amount_cents') amountCents!: number;
  // Signado para agregación directa: gasto -x, ingreso +x, pata de
  // transferencia -x (origen) / +x (destino).
  @field('amount_signed') amountSigned!: number;
  @text('note') note!: string;
  @field('occurred_on') occurredOn!: number;
  @text('month_key') monthKey!: string;
  @text('date_key') dateKey!: string;
  @text('transfer_group_id') transferGroupId?: string;
  /** Clave `${ruleId}:${runAt}` para recurrentes idempotentes. */
  @text('occurrence_key') occurrenceKey?: string;
  @text('currency_code') currencyCode?: string;
  @field('currency_scale') currencyScale?: number;
  @field('rate_num') rateNum?: number;
  @field('rate_den') rateDen?: number;
  @field('rate_at') rateAt?: number;
  @text('rate_method') rateMethod?: string;
  /** Divisa/importe original capturado antes de convertir (D-05); nulo = ordinario. */
  @text('original_currency_code') originalCurrencyCode?: string;
  @field('original_currency_scale') originalCurrencyScale?: number;
  @field('original_amount_cents') originalAmountCents?: number;
  @field('created_at') createdAt!: number;
  @field('updated_at') updatedAt!: number;

  @relation('accounts', 'account_id') account!: Account;
  @relation('categories', 'category_id') category!: Category;
}
