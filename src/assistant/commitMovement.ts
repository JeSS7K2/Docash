import { Q, type Database } from '@nozbe/watermelondb';
import { prepareNewTransaction } from '../db/operations';
import { findRecord } from '../db/records';
import type AssistantExecution from '../db/models/AssistantExecution';
import type Transaction from '../db/models/Transaction';
import { confirmMovement, type MovementConfirmation } from './confirmMovement';

export type CommitMovementResult =
  | { ok: true; transaction: Transaction }
  | { ok: false; reason: 'stale_confirmation' | 'execution_conflict' };

/** Commits only the exact proposal the user reviewed, in one Watermelon writer/batch. */
export async function commitMovement(
  db: Database,
  proposal: unknown,
  scope: string,
  confirmation: MovementConfirmation,
  executionId: string,
): Promise<CommitMovementResult> {
  const checked = confirmMovement(proposal, scope, confirmation);
  if (!checked.ok) return { ok: false, reason: 'stale_confirmation' };

  return db.write(async () => {
    const executions = db.get<AssistantExecution>('assistant_executions');
    const [receipt] = await executions.query(Q.where('execution_id', executionId), Q.take(1)).fetch();
    if (receipt) {
      if (receipt.profileId !== scope || receipt.draftJson !== JSON.stringify(checked.confirmation.proposal)) return { ok: false as const, reason: 'execution_conflict' as const };
      try { return { ok: true as const, transaction: await findRecord<Transaction>(db, 'transactions', receipt.transactionId) }; }
      catch { return { ok: false as const, reason: 'execution_conflict' as const }; }
    }
    // Recheck at the write boundary in case caller state changed while queued.
    const current = confirmMovement(proposal, scope, confirmation);
    if (!current.ok) return { ok: false as const, reason: 'stale_confirmation' as const };
    const transaction = await prepareNewTransaction(db, {
      kind: current.confirmation.proposal.kind,
      amountCents: current.confirmation.proposal.amountCents,
      accountId: current.confirmation.proposal.accountId,
      categoryId: current.confirmation.proposal.categoryId,
      occurredOn: current.confirmation.proposal.occurredOn,
    });
    const stored = executions.prepareCreate(model => {
      model.executionId = executionId;
      model.profileId = scope;
      model.draftJson = JSON.stringify(current.confirmation.proposal);
      model.transactionId = transaction.id;
    });
    await db.batch(transaction, stored);
    return { ok: true as const, transaction };
  });
}

