import type { Database, Model } from '@nozbe/watermelondb';
import { Q } from '@nozbe/watermelondb';
import { dateKeyFromEpoch, monthKeyFromEpoch } from '../utils/currency';
import {
  convertCents,
  currencyScale,
  isValidCurrencyCode,
  normalizeRate,
} from '../utils/fx';
import type Account from './models/Account';
import type Category from './models/Category';
import type Transaction from './models/Transaction';
import type TransactionFxEdit from './models/TransactionFxEdit';
import { findRecord } from './records';

export type EntryKind = 'expense' | 'income';

// 999,999,999.99 USD en céntimos (límite de 9 dígitos enteros del numpad).
export const MAX_AMOUNT_CENTS = 99999999999;
export const MAX_NOTE_LENGTH = 280;

/**
 * Snapshot de conversión (P2-03 · D-03/D-05): lo que el usuario capturó en otra
 * divisa y la tasa exacta usada para convertirlo a la divisa de la cuenta. El
 * importe en la divisa de la cuenta SIEMPRE se deriva con convertCents; nunca
 * se acepta un importe convertido contradictorio desde fuera.
 */
export interface FxConversionInput {
  /** Importe capturado en unidad menor de `originalCurrencyCode`. */
  originalAmountCents: number;
  originalCurrencyCode: string;
  /** Tasa original → cuenta como fracción reducida (D-03). */
  rateNum: number;
  rateDen: number;
  /** Instante de obtención de la tasa (ms). */
  rateAt: number;
  /** 'manual' o 'provider' (D-04). */
  rateMethod: string;
}

export interface CreateTransactionInput {
  accountId: string;
  categoryId: string;
  kind: EntryKind;
  amountCents?: number;
  note?: string;
  occurredOn?: number;
  /** Explicit confirmation is required to change the historical monetary snapshot. */
  confirmMonetaryChange?: boolean;
  /** Clave única de ocurrencia (recurrentes): evita duplicados en reintentos. */
  occurrenceKey?: string;
  /** Captura en otra divisa; deriva amountCents exactamente (D-03). */
  fx?: FxConversionInput;
}

export function validateAmountCents(amountCents: number): void {
  if (!Number.isInteger(amountCents) || amountCents <= 0) {
    throw new Error(`Amount must be a positive integer of cents, got: ${amountCents}`);
  }
  if (amountCents > MAX_AMOUNT_CENTS) {
    throw new Error(`Amount exceeds maximum: ${amountCents}`);
  }
}

function validateFxSnapshot(fx: FxConversionInput, accountCurrency: string): {
  originalAmountCents: number;
  originalCurrencyCode: string;
  originalCurrencyScale: number;
  rateNum: number;
  rateDen: number;
  rateAt: number;
  rateMethod: string;
} {
  if (!Number.isSafeInteger(fx.originalAmountCents) || fx.originalAmountCents <= 0) {
    throw new Error(`Original amount must be a positive integer of minor units, got: ${fx.originalAmountCents}`);
  }
  if (!isValidCurrencyCode(fx.originalCurrencyCode)) {
    throw new Error(`Unknown capture currency: "${fx.originalCurrencyCode}"`);
  }
  if (fx.originalCurrencyCode === accountCurrency) {
    throw new Error('A same-currency capture does not need an FX conversion');
  }
  if (fx.rateMethod !== 'manual' && fx.rateMethod !== 'provider') {
    throw new Error(`Unknown rate method: "${fx.rateMethod}"`);
  }
  if (!Number.isSafeInteger(fx.rateAt) || fx.rateAt < 0) {
    throw new Error(`Invalid rate timestamp: ${fx.rateAt}`);
  }
  const rate = normalizeRate(fx.rateNum, fx.rateDen);
  const originalCurrencyScale = currencyScale(fx.originalCurrencyCode);
  return { ...fx, originalCurrencyScale, rateNum: rate.num, rateDen: rate.den };
}

/** Escala de la divisa de la cuenta con fallback determinista del legado. */
function accountCurrencyScale(account: Account): number {
  return account.currencyScale ??
    (account.currency === 'JPY' ? 0 : account.currency === 'KWD' ? 3 : 2);
}

/**
 * Valida y prepara una transacción SIN escribir. Debe llamarse dentro de un
 * writer si se va a incluir en un `db.batch` junto a otras operaciones.
 */
export async function prepareNewTransaction(
  db: Database,
  input: CreateTransactionInput,
): Promise<Transaction> {
  const { accountId, categoryId, kind } = input;
  if (kind !== 'expense' && kind !== 'income') {
    throw new Error(`Use createTransfer for kind "${kind}"`);
  }
  if (!accountId) {
    throw new Error('accountId is required');
  }
  if (!categoryId) {
    throw new Error('categoryId is required');
  }
  const note = (input.note ?? '').trim();
  if (note.length > MAX_NOTE_LENGTH) {
    throw new Error(`Note exceeds ${MAX_NOTE_LENGTH} chars`);
  }
  const occurredOn = input.occurredOn ?? Date.now();

  const account = await findRecord<Account>(db, 'accounts', accountId);
  if (account.isArchived) {
    throw new Error('Cannot create a transaction in an archived account');
  }
  const category = await findRecord<Category>(db, 'categories', categoryId);
  if (category.kind !== kind) {
    throw new Error(`Category "${categoryId}" is ${category.kind}, not ${kind}`);
  }

  const now = Date.now();

  const accountScale = accountCurrencyScale(account);
  const fx = input.fx ? validateFxSnapshot(input.fx, account.currency) : null;
  if (fx && input.amountCents !== undefined) {
    throw new Error('The converted amount is derived from the FX snapshot; do not pass amountCents');
  }
  // El importe convertido SIEMPRE se deriva con convertCents (D-03).
  const amountCents = fx
    ? convertCents(
        fx.originalAmountCents,
        { num: fx.rateNum, den: fx.rateDen },
        fx.originalCurrencyScale,
        accountScale,
      )
    : input.amountCents;
  if (amountCents === undefined) {
    throw new Error('amountCents is required');
  }
  validateAmountCents(amountCents);
  const signed = kind === 'expense' ? -amountCents : amountCents;

  return db.get<Transaction>('transactions').prepareCreate(t => {
    t.accountId = account.id;
    t.categoryId = category.id;
    t.kind = kind;
    t.amountCents = amountCents;
    t.amountSigned = signed;
    t.note = note;
    t.occurredOn = occurredOn;
    t.monthKey = monthKeyFromEpoch(occurredOn);
    t.dateKey = dateKeyFromEpoch(occurredOn);
    t.createdAt = now;
    t.updatedAt = now;
    t.currencyCode = account.currency;
    t.currencyScale = accountScale;
    if (fx) {
      t.originalCurrencyCode = fx.originalCurrencyCode;
      t.originalCurrencyScale = fx.originalCurrencyScale;
      t.originalAmountCents = fx.originalAmountCents;
      t.rateNum = fx.rateNum;
      t.rateDen = fx.rateDen;
      t.rateAt = fx.rateAt;
      t.rateMethod = fx.rateMethod;
    }
    if (input.occurrenceKey) {
      t.occurrenceKey = input.occurrenceKey;
    }
  });
}

/**
 * Crea un gasto/ingreso en UN writer atómico. Presupuesto p95 <5ms.
 * kind='transfer' rechazado aquí: usar createTransfer (doble entrada).
 */
export async function createTransaction(
  db: Database,
  input: CreateTransactionInput,
): Promise<Transaction> {
  return db.write(async () => {
    const tx = await prepareNewTransaction(db, input);
    await db.batch(tx);
    return tx;
  });
}

export interface UpdateTransactionInput {
  /** Solo movimientos ordinarios (sin conversión FX). */
  amountCents?: number;
  categoryId?: string;
  note?: string;
  occurredOn?: number;
  /** Confirmación explícita (D-05) para mutar el snapshot monetario. */
  confirmMonetaryChange?: boolean;
  /** Reconfirmación de la conversión (D-05): recalcula el importe con convertCents. */
  fx?: FxConversionInput;
}

/**
 * Edita un gasto/ingreso. El signed y la kind se recalculan desde la
 * categoría final, de modo que cambiar de categoría gasto<->ingreso es seguro.
 * Las patas de transferencia no se editan aquí.
 *
 * Reglas D-05:
 * - Movimiento ordinario: editar el importe es una edición normal, sin
 *   confirmación FX ni auditoría (el histórico es el propio importe).
 * - Movimiento convertido: el snapshot inmutable solo cambia con
 *   `confirmMonetaryChange`, recalculando el importe con convertCents y
 *   escribiendo una fila append-only en `transaction_fx_edits` en el mismo
 *   batch. Editar nota/categoría/fecha no lo recalcula nunca.
 */
export async function updateTransaction(
  db: Database,
  txId: string,
  input: UpdateTransactionInput,
): Promise<Transaction> {
  const note = input.note !== undefined ? input.note.trim() : undefined;
  if (note !== undefined && note.length > MAX_NOTE_LENGTH) {
    throw new Error(`Note exceeds ${MAX_NOTE_LENGTH} chars`);
  }
  if (input.amountCents !== undefined) {
    validateAmountCents(input.amountCents);
  }
  const category = input.categoryId
    ? await findRecord<Category>(db, 'categories', input.categoryId)
    : null;
  const now = Date.now();

  return db.write(async () => {
    const tx = await findRecord<Transaction>(db, 'transactions', txId);
    if (tx.kind === 'transfer') {
      throw new Error('Cannot edit a transfer leg');
    }
    const account = await findRecord<Account>(db, 'accounts', tx.accountId);
    const nextCurrency = tx.currencyCode ?? account.currency;
    const nextScale = tx.currencyScale ?? accountCurrencyScale(account);
    const wasConverted = tx.rateNum != null || tx.originalCurrencyCode != null;

    if (wasConverted && input.amountCents !== undefined && input.fx === undefined) {
      throw new Error('Converted amounts must be reconfirmed through their original currency');
    }
    if (!wasConverted && input.fx !== undefined) {
      throw new Error('Only converted transactions accept an FX snapshot');
    }

    let nextAmount = input.amountCents ?? tx.amountCents;
    let nextOriginalAmount = tx.originalAmountCents;
    let nextOriginalCurrency = tx.originalCurrencyCode;
    let nextOriginalScale = tx.originalCurrencyScale;
    let nextRateNum = tx.rateNum;
    let nextRateDen = tx.rateDen;
    let nextRateAt = tx.rateAt;
    let nextRateMethod = tx.rateMethod;

    if (input.fx !== undefined) {
      const fx = validateFxSnapshot(input.fx, nextCurrency);
      nextAmount = convertCents(
        fx.originalAmountCents,
        { num: fx.rateNum, den: fx.rateDen },
        fx.originalCurrencyScale,
        nextScale,
      );
      validateAmountCents(nextAmount);
      nextOriginalAmount = fx.originalAmountCents;
      nextOriginalCurrency = fx.originalCurrencyCode;
      nextOriginalScale = fx.originalCurrencyScale;
      nextRateNum = fx.rateNum;
      nextRateDen = fx.rateDen;
      nextRateAt = fx.rateAt;
      nextRateMethod = fx.rateMethod;
    }

    const monetaryChange = nextAmount !== tx.amountCents;
    const snapshotChange = monetaryChange ||
      nextOriginalAmount !== tx.originalAmountCents ||
      nextOriginalCurrency !== tx.originalCurrencyCode ||
      nextOriginalScale !== tx.originalCurrencyScale ||
      nextRateNum !== tx.rateNum ||
      nextRateDen !== tx.rateDen ||
      nextRateAt !== tx.rateAt ||
      nextRateMethod !== tx.rateMethod;
    if (snapshotChange && wasConverted && !input.confirmMonetaryChange) {
      throw new Error('Confirm monetary change before editing converted transaction');
    }

    // Auditoría append-only del snapshot ANTERIOR (D-05): importes origen y
    // destino antes de la edición + la tasa vigente hasta ahora.
    const audit = wasConverted && snapshotChange
      ? db.get<TransactionFxEdit>('transaction_fx_edits').prepareCreate(row => {
          row.transactionId = tx.id;
          row.occurredAt = now;
          row.beforeAmountCents = tx.amountCents;
          row.afterAmountCents = nextAmount;
          row.currencyCode = nextCurrency;
          row.currencyScale = nextScale;
          if (tx.originalAmountCents != null) {row.beforeOriginalAmountCents = tx.originalAmountCents;}
          if (nextOriginalAmount != null) {row.afterOriginalAmountCents = nextOriginalAmount;}
          if (tx.rateNum != null) {row.rateNum = tx.rateNum;}
          if (tx.rateDen != null) {row.rateDen = tx.rateDen;}
          if (tx.rateAt != null) {row.rateAt = tx.rateAt;}
          if (tx.rateMethod) {row.rateMethod = tx.rateMethod;}
        })
      : null;
    const update = tx.prepareUpdate(t => {
      if (nextAmount !== tx.amountCents) {
        t.amountCents = nextAmount;
      }
      if (input.fx !== undefined) {
        t.originalCurrencyCode = nextOriginalCurrency;
        t.originalCurrencyScale = nextOriginalScale;
        t.originalAmountCents = nextOriginalAmount;
        t.rateNum = nextRateNum;
        t.rateDen = nextRateDen;
        t.rateAt = nextRateAt;
        t.rateMethod = nextRateMethod;
      }
      if (category) {
        t.categoryId = category.id;
        t.kind = category.kind;
      }
      t.amountSigned = t.kind === 'expense' ? -t.amountCents : t.amountCents;
      if (note !== undefined) {
        t.note = note;
      }
      if (input.occurredOn !== undefined) {
        t.occurredOn = input.occurredOn;
        t.monthKey = monthKeyFromEpoch(input.occurredOn);
        t.dateKey = dateKeyFromEpoch(input.occurredOn);
      }
      t.updatedAt = now;
    });
    if (audit) {await db.batch(update, audit);}
    else {await db.batch(update);}
    return tx;
  });
}

/**
 * Borra un gasto/ingreso. Las auditorías FX del movimiento sobreviven como
 * trazas con `transaction_deleted_at` (R-03): la fila del movimiento se
 * destruye y la marca se escribe en el MISMO batch (atómico), de modo que un
 * backup restaura la auditoría sin resucitar el movimiento ni aceptar
 * huérfanos arbitrarios (una auditoría sin marca exige referencia viva).
 * Reintento tras un borrado confirmado: termina sin modificar datos.
 */
export async function deleteTransaction(db: Database, txId: string): Promise<void> {
  await db.write(async () => {
    const [tx] = await db.get<Transaction>('transactions').query(Q.where('id', txId)).fetch();
    if (!tx) {
      return;
    }
    if (tx.kind === 'transfer' || tx.transferGroupId) {
      throw new Error('Cannot delete a transfer leg; delete the paired transfer');
    }
    const audits = await db.get<TransactionFxEdit>('transaction_fx_edits')
      .query(Q.where('transaction_id', txId)).fetch();
    if (audits.length === 0) {
      await db.batch(tx.prepareMarkAsDeleted());
      return;
    }
    const now = Date.now();
    await db.batch([
      tx.prepareMarkAsDeleted(),
      ...audits.map(audit => audit.prepareUpdate(row => {
        row.transactionDeletedAt = now;
      })),
    ] as Model[]);
  });
}
