import { Model } from '@nozbe/watermelondb';
import { field, text } from '@nozbe/watermelondb/decorators';

/**
 * Fila append-only (P2-04 · D-06) por cada edición monetaria confirmada de una
 * transferencia. `transfer_deleted_at` marca las trazas de transferencias
 * borradas (R-03): la fila de pareo se destruye y la auditoría sobrevive sin
 * referencia viva, sin permitir huérfanos arbitrarios.
 */
export default class TransferFxEdit extends Model {
  static table = 'transfer_fx_edits';

  @text('transfer_id') transferId!: string;
  @field('occurred_at') occurredAt!: number;
  /** Importe en la divisa ORIGEN, antes/después de la edición. */
  @field('before_amount_cents') beforeAmountCents!: number;
  @field('after_amount_cents') afterAmountCents!: number;
  /** Importe en la divisa DESTINO (pata destino), antes/después. */
  @field('before_to_amount_cents') beforeToAmountCents!: number;
  @field('after_to_amount_cents') afterToAmountCents!: number;
  @field('before_fee_cents') beforeFeeCents!: number;
  @field('after_fee_cents') afterFeeCents!: number;
  /** Tasa confirmada tras la edición (la ANTERIOR vive en la fila del pareo). */
  @field('rate_num') rateNum?: number;
  @field('rate_den') rateDen?: number;
  @field('rate_at') rateAt?: number;
  @text('rate_method') rateMethod?: string;
  @field('transfer_deleted_at') transferDeletedAt?: number;
}
