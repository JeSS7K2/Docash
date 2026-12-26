import { confirmMovement, confirmedMovementInput, prepareMovementConfirmation } from '../../src/assistant/confirmMovement';

const draft = { version: 1, kind: 'expense', amountCents: 1250, accountId: 'cash', categoryId: 'food', occurredOn: 1760000000000 };

describe('movement confirmation', () => {
  it('binds confirmation to exact draft and profile scope without writing', () => {
    const prepared = prepareMovementConfirmation(draft, 'profile-a');
    expect(prepared.ok).toBe(true);
    if (!prepared.ok) return;
    expect(confirmedMovementInput(draft, 'profile-a', prepared.confirmation)).toEqual({ kind: 'expense', amountCents: 1250, accountId: 'cash', categoryId: 'food', occurredOn: 1760000000000 });
    expect(confirmMovement({ ...draft, amountCents: 1251 }, 'profile-a', prepared.confirmation)).toEqual({ ok: false, reason: 'stale' });
    expect(confirmMovement(draft, 'profile-b', prepared.confirmation)).toEqual({ ok: false, reason: 'stale' });
  });

  it('rejects malformed drafts and empty scopes', () => {
    expect(prepareMovementConfirmation({ ...draft, amountCents: 0 }, 'profile-a')).toEqual({ ok: false, reason: 'invalid_proposal' });
    expect(prepareMovementConfirmation(draft, '  ')).toEqual({ ok: false, reason: 'scope_required' });
  });

  it('does not claim durable duplicate protection: repeated confirmations produce the same input', () => {
    const prepared = prepareMovementConfirmation(draft, 'profile-a');
    if (!prepared.ok) throw new Error('expected valid draft');
    expect(confirmedMovementInput(draft, 'profile-a', prepared.confirmation)).toEqual(confirmedMovementInput(draft, 'profile-a', prepared.confirmation));
  });
});
