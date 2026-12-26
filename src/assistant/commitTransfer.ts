import { Q, type Database } from '@nozbe/watermelondb';
import type AssistantExecution from '../db/models/AssistantExecution';
import type TransferRecord from '../db/models/TransferRecord';
import type Transaction from '../db/models/Transaction';
import { createTransfer } from '../db/transfers';
import { findRecord } from '../db/records';

export interface TransferProposal {
  version: 1;
  kind: 'transfer';
  fromAccountId: string;
  toAccountId: string;
  amountCents: number;
  feeCents: number;
  note: string;
  occurredOn: number;
}
export interface TransferConfirmation { readonly token: string; readonly scope: string; readonly proposal: TransferProposal }
export type CommitTransferResult =
  | { ok: true; transfer: TransferRecord; fromTransaction: Transaction; toTransaction: Transaction }
  | { ok: false; reason: 'stale_confirmation' | 'execution_conflict' | 'invalid_transfer' };

function parse(value: unknown): TransferProposal | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const p = value as Record<string, unknown>;
  if (p.version !== 1 || p.kind !== 'transfer' || typeof p.fromAccountId !== 'string' || !p.fromAccountId.trim() ||
      typeof p.toAccountId !== 'string' || !p.toAccountId.trim() || p.fromAccountId === p.toAccountId ||
      typeof p.amountCents !== 'number' || !Number.isSafeInteger(p.amountCents) || p.amountCents <= 0 ||
      typeof p.feeCents !== 'number' || !Number.isSafeInteger(p.feeCents) || p.feeCents < 0 ||
      typeof p.note !== 'string' || p.note.trim().length > 500 || typeof p.occurredOn !== 'number' || !Number.isSafeInteger(p.occurredOn) || p.occurredOn < 0) return null;
  return { version: 1, kind: 'transfer', fromAccountId: p.fromAccountId.trim(), toAccountId: p.toAccountId.trim(), amountCents: p.amountCents, feeCents: p.feeCents, note: p.note.trim(), occurredOn: p.occurredOn };
}

export function prepareTransferConfirmation(value: unknown, scope: string): TransferConfirmation | null {
  const proposal = parse(value);
  if (!proposal || !scope.trim()) return null;
  return { token: JSON.stringify([scope, proposal]), scope, proposal };
}
function confirmed(value: unknown, scope: string, c: TransferConfirmation): TransferProposal | null {
  const expected = prepareTransferConfirmation(value, scope);
  return expected && c.scope === scope && c.token === expected.token && JSON.stringify(c.proposal) === JSON.stringify(expected.proposal) ? expected.proposal : null;
}

/** Commits a reviewed same-currency transfer and its local idempotency receipt atomically. */
export async function commitTransfer(db: Database, proposal: unknown, scope: string, confirmation: TransferConfirmation, executionId: string): Promise<CommitTransferResult> {
  const checked = confirmed(proposal, scope, confirmation);
  if (!checked || !executionId.trim()) return { ok: false, reason: 'stale_confirmation' };
  const serialized = JSON.stringify(checked);
  const receipts = db.get<AssistantExecution>('assistant_executions');
  const [receipt] = await receipts.query(Q.where('execution_id', executionId), Q.take(1)).fetch();
  if (receipt) {
      if (receipt.profileId !== scope || receipt.draftJson !== serialized) return { ok: false, reason: 'execution_conflict' };
      try {
        const transfer = await findRecord<TransferRecord>(db, 'transfers', receipt.transactionId);
        const fromTransaction = await findRecord<Transaction>(db, 'transactions', transfer.fromTxId);
        const toTransaction = await findRecord<Transaction>(db, 'transactions', transfer.toTxId);
        return { ok: true, transfer, fromTransaction, toTransaction };
      } catch { return { ok: false, reason: 'execution_conflict' }; }
  }
  if (!confirmed(proposal, scope, confirmation)) return { ok: false, reason: 'stale_confirmation' };
  try {
    const result = await createTransfer(db, { ...checked, idempotencyKey: executionId,
      assistantReceipt: { executionId, profileId: scope, draftJson: serialized } });
    const transfer = await findRecord<TransferRecord>(db, 'transfers', result.groupId);
    return { ok: true, transfer, fromTransaction: await findRecord<Transaction>(db, 'transactions', result.fromTxId), toTransaction: await findRecord<Transaction>(db, 'transactions', result.toTxId) };
  } catch { return { ok: false, reason: 'invalid_transfer' }; }
}
