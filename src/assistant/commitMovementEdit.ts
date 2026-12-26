import { Q, type Database } from '@nozbe/watermelondb';
import { MAX_AMOUNT_CENTS, MAX_NOTE_LENGTH, validateAmountCents } from '../db/operations';
import { findRecord } from '../db/records';
import type Account from '../db/models/Account';
import type AssistantExecution from '../db/models/AssistantExecution';
import type Category from '../db/models/Category';
import type Transaction from '../db/models/Transaction';
import { dateKeyFromEpoch, monthKeyFromEpoch } from '../utils/currency';

export interface MovementEditProposal {
  version: 1;
  kind: 'expense';
  transactionId: string;
  expectedUpdatedAt: number;
  expectedAmountCents: number;
  amountCents: number;
  categoryId: string;
  note: string;
  occurredOn: number;
}

export interface MovementEditConfirmation {
  readonly token: string;
  readonly scope: string;
  readonly proposal: MovementEditProposal;
}

export type CommitMovementEditResult =
  | { ok: true; transaction: Transaction }
  | { ok: false; reason: 'stale_confirmation' | 'stale_transaction' | 'execution_conflict' };

function parseProposal(value: unknown): MovementEditProposal | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const p = value as Record<string, unknown>;
  if (p.version !== 1 || p.kind !== 'expense' || typeof p.transactionId !== 'string' || !p.transactionId.trim() ||
      typeof p.expectedUpdatedAt !== 'number' || !Number.isSafeInteger(p.expectedUpdatedAt) ||
      typeof p.expectedAmountCents !== 'number' || !Number.isSafeInteger(p.expectedAmountCents) || p.expectedAmountCents < 1 || p.expectedAmountCents > MAX_AMOUNT_CENTS ||
      typeof p.amountCents !== 'number' || !Number.isSafeInteger(p.amountCents) || p.amountCents < 1 || p.amountCents > MAX_AMOUNT_CENTS ||
      typeof p.categoryId !== 'string' || !p.categoryId.trim() || typeof p.note !== 'string' || p.note.trim().length > MAX_NOTE_LENGTH ||
      typeof p.occurredOn !== 'number' || !Number.isSafeInteger(p.occurredOn) || p.occurredOn < 0) return null;
  try { validateAmountCents(p.amountCents); } catch { return null; }
  return { version: 1, kind: 'expense', transactionId: p.transactionId.trim(), expectedUpdatedAt: p.expectedUpdatedAt, expectedAmountCents: p.expectedAmountCents,
    amountCents: p.amountCents, categoryId: p.categoryId.trim(), note: p.note.trim(), occurredOn: p.occurredOn };
}

export function prepareMovementEditConfirmation(value: unknown, scope: string): MovementEditConfirmation | null {
  const proposal = parseProposal(value);
  if (!proposal || !scope.trim()) return null;
  return { token: JSON.stringify([scope, proposal]), scope, proposal };
}

function confirmed(value: unknown, scope: string, confirmation: MovementEditConfirmation): MovementEditProposal | null {
  const checked = prepareMovementEditConfirmation(value, scope);
  return checked && confirmation.scope === scope && confirmation.token === checked.token &&
    JSON.stringify(confirmation.proposal) === JSON.stringify(checked.proposal) ? checked.proposal : null;
}

/** Applies a reviewed ordinary expense edit with an atomic idempotency receipt. */
export async function commitMovementEdit(
  db: Database, proposal: unknown, scope: string, confirmation: MovementEditConfirmation, executionId: string,
): Promise<CommitMovementEditResult> {
  const parsed = confirmed(proposal, scope, confirmation);
  if (!parsed || !executionId.trim()) return { ok: false, reason: 'stale_confirmation' };
  return db.write(async () => {
    const receipts = db.get<AssistantExecution>('assistant_executions');
    const [receipt] = await receipts.query(Q.where('execution_id', executionId), Q.take(1)).fetch();
    const serialized = JSON.stringify(parsed);
    if (receipt) {
      if (receipt.profileId !== scope || receipt.draftJson !== serialized) return { ok: false, reason: 'execution_conflict' };
      try { return { ok: true, transaction: await findRecord<Transaction>(db, 'transactions', receipt.transactionId) }; }
      catch { return { ok: false, reason: 'execution_conflict' }; }
    }
    if (!confirmed(proposal, scope, confirmation)) return { ok: false, reason: 'stale_confirmation' };
    const tx = await findRecord<Transaction>(db, 'transactions', parsed.transactionId);
    if (tx.updatedAt !== parsed.expectedUpdatedAt || tx.amountCents !== parsed.expectedAmountCents || tx.kind !== 'expense' || tx.transferGroupId || tx.rateNum != null || tx.originalCurrencyCode != null) {
      return { ok: false, reason: 'stale_transaction' };
    }
    const category = await findRecord<Category>(db, 'categories', parsed.categoryId);
    const account = await findRecord<Account>(db, 'accounts', tx.accountId);
    if (category.kind !== 'expense' || account.isArchived) return { ok: false, reason: 'stale_transaction' };
    const updatedAt = Date.now();
    const update = tx.prepareUpdate(row => {
      row.amountCents = parsed.amountCents;
      row.amountSigned = -parsed.amountCents;
      row.categoryId = category.id;
      row.note = parsed.note;
      row.occurredOn = parsed.occurredOn;
      row.monthKey = monthKeyFromEpoch(parsed.occurredOn);
      row.dateKey = dateKeyFromEpoch(parsed.occurredOn);
      row.updatedAt = updatedAt;
    });
    const stored = receipts.prepareCreate(row => {
      row.executionId = executionId;
      row.profileId = scope;
      row.draftJson = serialized;
      row.transactionId = tx.id;
    });
    await db.batch(update, stored);
    return { ok: true, transaction: tx };
  });
}
