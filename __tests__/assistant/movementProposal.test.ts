import { proposalToCreateInput, validateExpenseProposal } from '../../src/assistant/movementProposal';

const valid = { version: 1, kind: 'expense', amountCents: 1250, accountId: 'cash', categoryId: 'food', occurredOn: 1760000000000 };

describe('expense movement proposal', () => {
  it('accepts a complete proposal in integer minor units and maps to create contract', () => {
    const result = validateExpenseProposal(valid);
    expect(result).toEqual({ ok: true, proposal: valid });
    if (result.ok) expect(proposalToCreateInput(result.proposal)).toEqual({ amountCents: 1250, accountId: 'cash', categoryId: 'food', occurredOn: 1760000000000, kind: 'expense' });
  });

  it.each([
    [null, 'invalid_shape'],
    [{ ...valid, version: 2 }, 'unsupported_version'],
    [{ ...valid, amountCents: 0 }, 'invalid_amount'],
    [{ ...valid, amountCents: 1.5 }, 'invalid_amount'],
    [{ ...valid, accountId: '' }, 'ambiguous_account'],
    [{ ...valid, categoryId: '  ' }, 'ambiguous_category'],
    [{ ...valid, occurredOn: NaN }, 'invalid_date'],
    [{ ...valid, kind: 'income' }, 'invalid_kind'],
  ])('rejects invalid or ambiguous input %p', (input, reason) => {
    expect(validateExpenseProposal(input)).toEqual({ ok: false, reason });
  });
});
