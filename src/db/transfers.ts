import { Q, type Database, type Model } from '@nozbe/watermelondb';
import { randomId } from '@nozbe/watermelondb/utils/common';
import { dateKeyFromEpoch, monthKeyFromEpoch } from '../utils/currency';
import {
  convertCents,
  isValidCurrencyCode,
  normalizeRate,
} from '../utils/fx';
import { MAX_AMOUNT_CENTS, MAX_NOTE_LENGTH, validateAmountCents } from './operations';
import type Account from './models/Account';
import type Transaction from './models/Transaction';
import type TransferRecord from './models/TransferRecord';
import type TransferFxEdit from './models/TransferFxEdit';
import type AssistantExecution from './models/AssistantExecution';
import { findRecord } from './records';

export interface TransferFxInput {
  rateNum: number;
  rateDen: number;
  rateAt: number;
  rateMethod: string;
}

export interface CreateTransferInput {
  fromAccountId: string;
  toAccountId: string;
  amountCents: number;
  feeCents?: number;
  note?: string;
  occurredOn?: number;
  /** Estable en reintentos del mismo gesto; opcional para llamadas legadas. */
  idempotencyKey?: string;
  /** Solo para transferencias entre divisas (D-06); la tasa queda congelada. */
  fx?: TransferFxInput;
  /** Internal local receipt, committed atomically with the transfer. */
  assistantReceipt?: { executionId: string; profileId: string; draftJson: string };
}

export interface TransferResult {
  groupId: string;
  fromTxId: string;
  toTxId: string;
}

const fallbackScale = (currency: string): number =>
  currency === 'JPY' ? 0 : currency === 'KWD' ? 3 : 2;

const scaleOf = (account: Account): number =>
  account.currencyScale ?? fallbackScale(account.currency);

function validateFxSnapshot(fx: TransferFxInput): { rateNum: number; rateDen: number; rateAt: number; rateMethod: string } {
  if (fx.rateMethod !== 'manual' && fx.rateMethod !== 'provider') {
    throw new Error(`Unknown rate method: "${fx.rateMethod}"`);
  }
  if (!Number.isSafeInteger(fx.rateAt) || fx.rateAt < 0) {
    throw new Error(`Invalid rate timestamp: ${fx.rateAt}`);
  }
  const rate = normalizeRate(fx.rateNum, fx.rateDen);
  return { ...fx, rateNum: rate.num, rateDen: rate.den };
}

/**
 * Importe de la pata destino (D-06): derivado SIEMPRE con convertCents a
 * partir del importe origen y la tasa; nunca se acepta un contradictorio.
 */
function destinationAmountCents(
  originAmountCents: number,
  fx: { rateNum: number; rateDen: number } | null,
  fromScale: number,
  toScale: number,
  fromCurrency: string,
  toCurrency: string,
): number {
  if (fromCurrency === toCurrency) {
    return originAmountCents;
  }
  if (!fx) {
    throw new Error('Transfers between different currency accounts require a confirmed FX rate');
  }
  const converted = convertCents(originAmountCents, { num: fx.rateNum, den: fx.rateDen }, fromScale, toScale);  if (!Number.isSafeInteger(converted) || converted <= 0) {
    throw new Error(`Invalid converted destination amount: ${converted}`);
  }
  return converted;
}

/**
 * Transferencia de doble entrada en UN solo writer (atómica): si falla
 * cualquier pata, no persiste nada. La comisión se carga al origen y vive en
 * la divisa de origen. Entre divisas, ambas cantidades y la tasa se congelan
 * en la fila de pareo (D-06); el importe destino es el redondeo D-03.
 *
 * Motor implementado pero sin UI (flags.TRANSFERS_UI=false). La fila de
 * transfers comparte id con transfer_group_id de ambas patas.
 */
export async function createTransfer(
  db: Database,
  input: CreateTransferInput,
): Promise<TransferResult> {
  const { fromAccountId, toAccountId, amountCents } = input;
  validateAmountCents(amountCents);
  const feeCents = input.feeCents ?? 0;
  if (!Number.isSafeInteger(feeCents) || feeCents < 0 || feeCents > MAX_AMOUNT_CENTS || !Number.isSafeInteger(amountCents + feeCents)) {
    throw new Error(`Fee must be a non-negative integer of cents, got: ${feeCents}`);
  }
  if (!fromAccountId || !toAccountId) {
    throw new Error('fromAccountId and toAccountId are required');
  }
  if (fromAccountId === toAccountId) {
    throw new Error('Cannot transfer within the same account');
  }
  const note = (input.note ?? '').trim();
  if (note.length > MAX_NOTE_LENGTH) {throw new Error(`Note exceeds ${MAX_NOTE_LENGTH} chars`);}
  const occurredOn = input.occurredOn ?? Date.now();
  if (!Number.isSafeInteger(occurredOn)) {throw new Error('Transfer date must be a valid epoch integer');}
  const monthKey = monthKeyFromEpoch(occurredOn);
  const dateKey = dateKeyFromEpoch(occurredOn);
  const now = Date.now();

  const txs = db.get<Transaction>('transactions');
  const records = db.get<TransferRecord>('transfers');

  const buildLeg = (
    prep: Transaction,
    opts: { account: Account; legAmount: number; signed: number; groupId: string },
  ) => {
    const { account } = opts;
    prep.accountId = account.id;
    prep.kind = 'transfer';
    prep.amountCents = opts.legAmount;
    prep.amountSigned = opts.signed;
    prep.currencyCode = account.currency;
    prep.currencyScale = scaleOf(account);
    prep.note = note;
    prep.occurredOn = occurredOn;
    prep.monthKey = monthKey;
    prep.dateKey = dateKey;
    prep.transferGroupId = opts.groupId;
    prep.createdAt = now;
    prep.updatedAt = now;
  };

  return db.write(async () => {
    if (input.idempotencyKey) {
      const [existing] = await records.query(Q.where('id', input.idempotencyKey)).fetch();
      if (existing) {
        const sameSnapshot = input.fx
          ? existing.rateNum === input.fx.rateNum && existing.rateDen === input.fx.rateDen &&
            existing.rateAt === input.fx.rateAt && existing.rateMethod === input.fx.rateMethod
          : existing.rateMethod === 'same-currency' || existing.rateMethod === 'legacy-same-currency';
        if (existing.fromAccountId !== fromAccountId || existing.toAccountId !== toAccountId ||
            existing.amountCents !== amountCents || existing.feeCents !== feeCents || !sameSnapshot) {
          throw new Error('Idempotency key was already used for a different transfer');
        }
        const existingFromLeg = await txs.find(existing.fromTxId);
        if (existingFromLeg.note !== note || (input.occurredOn !== undefined && existingFromLeg.occurredOn !== occurredOn)) {
          throw new Error('Idempotency key was already used for a different transfer');
        }
        return { groupId: existing.id, fromTxId: existing.fromTxId, toTxId: existing.toTxId };
      }
    }
    // Las cuentas se verifican dentro del writer para que la transferencia
    // sea atómica también frente a borrados concurrentes.
    const fromAccount = await findRecord<Account>(db, 'accounts', fromAccountId);
    const toAccount = await findRecord<Account>(db, 'accounts', toAccountId);
    if (fromAccount.isArchived || toAccount.isArchived) {
      throw new Error('Cannot transfer to or from an archived account');
    }
    if (!isValidCurrencyCode(fromAccount.currency) || !isValidCurrencyCode(toAccount.currency)) {
      throw new Error('Transfer accounts have an unknown currency');
    }
    const fx = input.fx ? validateFxSnapshot(input.fx) : null;
    if (fromAccount.currency === toAccount.currency && fx) {
      throw new Error('A same-currency transfer does not need an FX rate');
    }
    const fromScale = scaleOf(fromAccount);
    const toScale = scaleOf(toAccount);
    // El importe destino SIEMPRE se deriva (D-03/D-06); para la misma divisa
    // es el propio importe origen y no se admite una tasa FX redundante.
    const toAmountCents = destinationAmountCents(amountCents, fx, fromScale, toScale, fromAccount.currency, toAccount.currency);

    // groupId pre-generado con el mismo alfabeto que los ids Watermelon.
    // Todas las mutaciones ocurren DENTRO de los callbacks prepareCreate
    // (Watermelon prohíbe mutar fuera de create/update).
    if (input.assistantReceipt && (!input.assistantReceipt.executionId.trim() || !input.assistantReceipt.profileId.trim())) {
      throw new Error('Assistant execution and profile are required');
    }
    const groupId = input.idempotencyKey || randomId();
    const fromPrep = txs.prepareCreate(t =>
      buildLeg(t, { account: fromAccount, legAmount: amountCents, signed: -(amountCents + feeCents), groupId }),
    );
    const toPrep = txs.prepareCreate(t =>
      buildLeg(t, { account: toAccount, legAmount: toAmountCents, signed: toAmountCents, groupId }),
    );
    const recordPrep = records.prepareCreate(r => {
      r.fromTxId = fromPrep.id;
      r.toTxId = toPrep.id;
      r.fromAccountId = fromAccount.id;
      r.toAccountId = toAccount.id;
      r.amountCents = amountCents;
      r.feeCents = feeCents;
      r.fromCurrencyCode = fromAccount.currency;
      r.fromCurrencyScale = fromScale;
      r.toCurrencyCode = toAccount.currency;
      r.toCurrencyScale = toScale;
      if (fx) {
        r.rateNum = fx.rateNum;
        r.rateDen = fx.rateDen;
        r.rateAt = fx.rateAt;
        r.rateMethod = fx.rateMethod;
      } else {
        r.rateNum = 1;
        r.rateDen = 1;
        r.rateAt = occurredOn;
        r.rateMethod = 'same-currency';
      }
      // Mutación directa de _raw (bypass del guard create/update), válida
      // dentro del callback de preparación — mismo patrón que seed.ts.
      (r as unknown as { _raw: { id: string } })._raw.id = groupId;
    });

    const receiptPrep = input.assistantReceipt
      ? db.get<AssistantExecution>('assistant_executions').prepareCreate(r => {
          r.executionId = input.assistantReceipt!.executionId;
          r.profileId = input.assistantReceipt!.profileId;
          r.draftJson = input.assistantReceipt!.draftJson;
          r.transactionId = groupId;
        })
      : null;
    await db.batch([fromPrep, toPrep, recordPrep, ...(receiptPrep ? [receiptPrep] : [])]);
    return { groupId, fromTxId: fromPrep.id, toTxId: toPrep.id };
  });
}

export interface UpdateTransferInput {
  amountCents: number;
  feeCents?: number;
  note?: string;
  occurredOn: number;
  /** Reconfirmación de la tasa (D-06); solo transferencias entre divisas. */
  fx?: TransferFxInput;
  /** Confirmación explícita para cambios monetarios entre divisas (D-06). */
  confirmMonetaryChange?: boolean;
}

/** Updates the paired legs and record in one writer; account identity is immutable. */
export async function updateTransfer(db: Database, groupId: string, input: UpdateTransferInput): Promise<void> {
  validateAmountCents(input.amountCents);
  if (!Number.isSafeInteger(input.occurredOn)) {throw new Error('Transfer date must be a valid epoch integer');}
  const feeCents = input.feeCents ?? 0;
  if (!Number.isSafeInteger(feeCents) || feeCents < 0 || feeCents > MAX_AMOUNT_CENTS || !Number.isSafeInteger(input.amountCents + feeCents)) {
    throw new Error('Fee must be non-negative safe integer cents');
  }
  const note = (input.note ?? '').trim();
  if (note.length > MAX_NOTE_LENGTH) {throw new Error(`Note exceeds ${MAX_NOTE_LENGTH} chars`);}
  await db.write(async () => {
    const record = await findRecord<TransferRecord>(db, 'transfers', groupId);
    const legs = await db.get<Transaction>('transactions').query(Q.where('transfer_group_id', groupId)).fetch();
    const from = legs.find(leg => leg.id === record.fromTxId);
    const to = legs.find(leg => leg.id === record.toTxId);
    if (!from || !to || legs.length !== 2) {throw new Error('Transfer pair is incomplete');}
    const [fromAccount, toAccount] = await Promise.all([findRecord<Account>(db, 'accounts', record.fromAccountId), findRecord<Account>(db, 'accounts', record.toAccountId)]);
    if (fromAccount.isArchived || toAccount.isArchived) {throw new Error('Transfer accounts are no longer compatible');}
    // Las cuentas no se redenominan (D-01): la divisa congelada del pareo
    // debe seguir siendo la divisa actual de cada cuenta.
    if (record.fromCurrencyCode == null || record.toCurrencyCode == null ||
        record.fromCurrencyCode !== fromAccount.currency || record.toCurrencyCode !== toAccount.currency) {
      throw new Error('Transfer accounts are no longer compatible');
    }
    const isFx = record.fromCurrencyCode !== record.toCurrencyCode;
    if (!isFx && input.fx !== undefined) {
      throw new Error('A same-currency transfer does not need an FX rate');
    }
    let nextRate: { rateNum: number; rateDen: number; rateAt: number; rateMethod: string } | null = null;
    if (input.fx !== undefined) {
      nextRate = validateFxSnapshot(input.fx);
    }
    const nextToAmount = destinationAmountCents(
      input.amountCents,
      isFx ? (nextRate ?? {
        rateNum: record.rateNum ?? 0,
        rateDen: record.rateDen ?? 0,
      }) : null,
      record.fromCurrencyScale ?? scaleOf(fromAccount),
      record.toCurrencyScale ?? scaleOf(toAccount),
      record.fromCurrencyCode,
      record.toCurrencyCode,
    );
    const rateChanged = Boolean(nextRate && (nextRate.rateNum !== record.rateNum ||
      nextRate.rateDen !== record.rateDen || nextRate.rateAt !== record.rateAt ||
      nextRate.rateMethod !== record.rateMethod));
    const monetaryChange = input.amountCents !== record.amountCents ||
      feeCents !== record.feeCents ||
      nextToAmount !== to.amountCents ||
      rateChanged;
    // D-06: todo cambio monetario entre divisas exige confirmación explícita
    // y deja una fila append-only de auditoría en el mismo batch.
    if (isFx && monetaryChange && !input.confirmMonetaryChange) {
      throw new Error('Confirm monetary change before editing a currency transfer');
    }
    const monthKey = monthKeyFromEpoch(input.occurredOn);
    const dateKey = dateKeyFromEpoch(input.occurredOn);
    const now = Date.now();
    // Captura del estado ANTES de preparar updates (prepareUpdate muta ya).
    const beforeOrigin = record.amountCents;
    const beforeTo = to.amountCents;
    const beforeFee = record.feeCents;
    const rawBefore = [from, to, record].map(model => ({ model, raw: { ...model._raw } }));
    try {
      const fromUpdate = from.prepareUpdate(tx => { tx.amountCents = input.amountCents; tx.amountSigned = -(input.amountCents + feeCents); tx.note = note; tx.occurredOn = input.occurredOn; tx.monthKey = monthKey; tx.dateKey = dateKey; tx.updatedAt = now; });
      const toUpdate = to.prepareUpdate(tx => { tx.amountCents = nextToAmount; tx.amountSigned = nextToAmount; tx.note = note; tx.occurredOn = input.occurredOn; tx.monthKey = monthKey; tx.dateKey = dateKey; tx.updatedAt = now; });
      const recordUpdate = record.prepareUpdate(row => {
        row.amountCents = input.amountCents;
        row.feeCents = feeCents;
        if (nextRate) {
          row.rateNum = nextRate.rateNum;
          row.rateDen = nextRate.rateDen;
          row.rateAt = nextRate.rateAt;
          row.rateMethod = nextRate.rateMethod;
        }
      });
      const auditRate = nextRate ?? {
        rateNum: record.rateNum ?? 1,
        rateDen: record.rateDen ?? 1,
        rateAt: record.rateAt ?? 0,
        rateMethod: record.rateMethod ?? 'same-currency',
      };
      const audit = isFx && monetaryChange
        ? db.get<TransferFxEdit>('transfer_fx_edits').prepareCreate(row => {
            row.transferId = record.id;
            row.occurredAt = now;
            row.beforeAmountCents = beforeOrigin;
            row.afterAmountCents = input.amountCents;
            row.beforeToAmountCents = beforeTo;
            row.afterToAmountCents = nextToAmount;
            row.beforeFeeCents = beforeFee;
            row.afterFeeCents = feeCents;
            row.rateNum = auditRate.rateNum;
            row.rateDen = auditRate.rateDen;
            row.rateAt = auditRate.rateAt;
            row.rateMethod = auditRate.rateMethod;
          })
        : null;
      const batch: Model[] = [fromUpdate, toUpdate, recordUpdate];
      if (audit) {
        batch.push(audit);
      }
      await db.batch(batch);
    } catch (error) {
      rawBefore.forEach(({ model, raw }) => { model._raw = raw; });
      throw error;
    }
  });
}

/**
 * Revierte una transferencia por su groupId: ambas patas se marcan como
 * borradas (soft delete, excluidas de queries/balances), se destruye la fila
 * de pareo y sus auditorías quedan como trazas con `transfer_deleted_at`
 * (R-03). Atómico en un solo writer.
 */
export async function deleteTransfer(db: Database, groupId: string): Promise<void> {
  const txs = db.get<Transaction>('transactions');
  const records = db.get<TransferRecord>('transfers');
  await db.write(async () => {
    const [record] = await records.query(Q.where('id', groupId)).fetch();
    const legs = await txs.query(Q.where('transfer_group_id', groupId)).fetch();
    // Reintento tras un borrado confirmado: Watermelon ya no expone ni grupo
    // ni patas visibles. Cualquier residuo parcial sigue siendo corrupción.
    if (!record && legs.length === 0) {return;}
    if (!record) {throw new Error('Transfer pair is incomplete');}
    if (legs.length !== 2 || !legs.some(leg => leg.id === record.fromTxId) || !legs.some(leg => leg.id === record.toTxId)) {
      throw new Error('Transfer pair is incomplete');
    }
    const audits = await db.get<TransferFxEdit>('transfer_fx_edits')
      .query(Q.where('transfer_id', groupId)).fetch();
    const now = Date.now();
    const rawBefore = [...legs, record].map(model => ({ model, raw: { ...model._raw } }));
    try {
      await db.batch([
        ...legs.map(leg => leg.prepareMarkAsDeleted()),
        record.prepareMarkAsDeleted(),
        ...audits.map(audit => audit.prepareUpdate(row => {
          row.transferDeletedAt = now;
        })),
      ] as Model[]);
    } catch (error) {
      rawBefore.forEach(({ model, raw }) => { model._raw = raw; });
      throw error;
    }
  });
}
