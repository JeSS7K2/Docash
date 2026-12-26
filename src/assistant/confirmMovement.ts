import type { CreateTransactionInput } from '../db/operations';
import { proposalToCreateInput, validateExpenseProposal, type ExpenseMovementProposal } from './movementProposal';

export type MovementConfirmation = {
  readonly token: string;
  readonly scope: string;
  readonly proposal: ExpenseMovementProposal;
};

export type ConfirmMovementResult =
  | { ok: true; confirmation: MovementConfirmation }
  | { ok: false; reason: 'invalid_proposal' | 'scope_required' | 'stale' };

function sameProposal(a: ExpenseMovementProposal, b: ExpenseMovementProposal): boolean {
  return a.version === b.version && a.kind === b.kind && a.amountCents === b.amountCents &&
    a.accountId === b.accountId && a.categoryId === b.categoryId && a.occurredOn === b.occurredOn;
}

/** Issues a confirmation bound to the normalized proposal and caller supplied profile/scope. */
export function prepareMovementConfirmation(value: unknown, scope: string): ConfirmMovementResult {
  const parsed = validateExpenseProposal(value);
  if (!parsed.ok) return { ok: false, reason: 'invalid_proposal' };
  if (!scope.trim()) return { ok: false, reason: 'scope_required' };
  const proposal = parsed.proposal;
  return { ok: true, confirmation: { token: JSON.stringify([scope, proposal.version, proposal.kind, proposal.amountCents, proposal.accountId, proposal.categoryId, proposal.occurredOn]), scope, proposal } };
}

/** Revalidates exact proposal and scope at the confirmation boundary; never writes. */
export function confirmMovement(value: unknown, scope: string, confirmation: MovementConfirmation): ConfirmMovementResult {
  const prepared = prepareMovementConfirmation(value, scope);
  if (!prepared.ok) return prepared;
  if (confirmation.scope !== scope || confirmation.token !== prepared.confirmation.token || !sameProposal(confirmation.proposal, prepared.confirmation.proposal)) {
    return { ok: false, reason: 'stale' };
  }
  return prepared;
}

/** Produces the existing writer input only after a valid confirmation. */
export function confirmedMovementInput(value: unknown, scope: string, confirmation: MovementConfirmation): CreateTransactionInput | null {
  const result = confirmMovement(value, scope, confirmation);
  return result.ok ? proposalToCreateInput(result.confirmation.proposal) : null;
}
