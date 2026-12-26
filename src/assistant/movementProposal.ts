import { MAX_AMOUNT_CENTS, validateAmountCents, type CreateTransactionInput } from '../db/operations';

export const MOVEMENT_PROPOSAL_VERSION = 1 as const;

export interface ExpenseMovementProposal {
  version: typeof MOVEMENT_PROPOSAL_VERSION;
  kind: 'expense';
  amountCents: number;
  accountId: string;
  categoryId: string;
  occurredOn: number;
}

export type MovementProposalResult =
  | { ok: true; proposal: ExpenseMovementProposal }
  | { ok: false; reason: 'invalid_shape' | 'unsupported_version' | 'invalid_kind' | 'invalid_amount' | 'ambiguous_account' | 'ambiguous_category' | 'invalid_date' };

/** Validate a local, reviewable proposal. This function never writes to the database. */
export function validateExpenseProposal(value: unknown): MovementProposalResult {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { ok: false, reason: 'invalid_shape' };
  const input = value as Record<string, unknown>;
  if (input.version !== MOVEMENT_PROPOSAL_VERSION) return { ok: false, reason: 'unsupported_version' };
  if (input.kind !== 'expense') return { ok: false, reason: 'invalid_kind' };
  if (typeof input.amountCents !== 'number') return { ok: false, reason: 'invalid_amount' };
  try { validateAmountCents(input.amountCents); } catch { return { ok: false, reason: 'invalid_amount' }; }
  if (input.amountCents > MAX_AMOUNT_CENTS || !Number.isSafeInteger(input.amountCents)) return { ok: false, reason: 'invalid_amount' };
  if (typeof input.accountId !== 'string' || !input.accountId.trim()) return { ok: false, reason: 'ambiguous_account' };
  if (typeof input.categoryId !== 'string' || !input.categoryId.trim()) return { ok: false, reason: 'ambiguous_category' };
  if (typeof input.occurredOn !== 'number' || !Number.isSafeInteger(input.occurredOn) || input.occurredOn < 0) return { ok: false, reason: 'invalid_date' };
  return { ok: true, proposal: { version: MOVEMENT_PROPOSAL_VERSION, kind: 'expense', amountCents: input.amountCents, accountId: input.accountId.trim(), categoryId: input.categoryId.trim(), occurredOn: input.occurredOn } };
}

/** Maps an accepted proposal to the existing create operation contract. */
export function proposalToCreateInput(proposal: ExpenseMovementProposal): CreateTransactionInput {
  const checked = validateExpenseProposal(proposal);
  if (!checked.ok) throw new Error(`Invalid movement proposal: ${checked.reason}`);
  return { kind: 'expense', amountCents: checked.proposal.amountCents, accountId: checked.proposal.accountId, categoryId: checked.proposal.categoryId, occurredOn: checked.proposal.occurredOn };
}
