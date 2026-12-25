import { Model } from '@nozbe/watermelondb';
import { field, text } from '@nozbe/watermelondb/decorators';

export default class Goal extends Model {
  static table = 'goals';

  @text('name') name!: string;
  @field('target_cents') targetCents!: number;
  /** Fecha límite opcional (ms). null/undefined = indefinido. */
  @field('deadline') deadline?: number;
  /** Si true, el progreso cuenta todo el saldo, no solo el ahorro desde su creación. */
  @field('include_balance') includeBalance?: boolean;
  /** Alcance D-11 (v13): null = consolidado por divisa; si no, cuenta concreta. */
  @text('account_id') accountId?: string;
  /** Divisa contable congelada al crear (D-11); null legacy = USD. */
  @text('currency_code') currencyCode?: string;
  @field('created_at') createdAt!: number;
  @field('updated_at') updatedAt!: number;
}
