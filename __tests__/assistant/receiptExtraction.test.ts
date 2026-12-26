import { validateReceiptExtraction, type ReceiptExtractionV1 } from '../../src/assistant/receiptExtraction';

const legible: ReceiptExtractionV1 = {
  version: 1, merchant: 'Mercado Central', purchaseDate: '2026-12-24', amountMinor: 12540,
  currencyCode: 'BOB', amountKind: 'total', discrepancies: [],
};

describe('receipt extraction contract v1', () => {
  it('returns a complete readable receipt as an editable candidate only', () => {
    expect(validateReceiptExtraction(legible)).toEqual({ ok: true, candidate: {
      ...legible, reviewRequired: true, canRegisterExpense: false,
    } });
  });

  it('keeps ambiguous currency and merchant unresolved', () => {
    const ambiguous: ReceiptExtractionV1 = {
      version: 1, merchant: null, purchaseDate: '2026-12-24', amountMinor: 12540,
      currencyCode: null, amountKind: 'unknown',
      discrepancies: [
        { field: 'currencyCode', candidates: ['BOB', 'USD'] },
        { field: 'merchant', candidates: ['Mercado Central', 'Mercado Central II'] },
      ],
    };
    const result = validateReceiptExtraction(ambiguous);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.candidate.currencyCode).toBeNull();
      expect(result.candidate.merchant).toBeNull();
      expect(result.candidate.discrepancies).toEqual(ambiguous.discrepancies);
      expect(result.candidate.canRegisterExpense).toBe(false);
    }
  });

  it('models total vs subtotal as distinct evidence without guessing', () => {
    const subtotal = { ...legible, amountMinor: 10000, amountKind: 'subtotal' as const,
      discrepancies: [{ field: 'amountMinor' as const, candidates: [10000, 12540] }] };
    const result = validateReceiptExtraction(subtotal);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.candidate.amountMinor).toBe(10000);
      expect(result.candidate.amountKind).toBe('subtotal');
      expect(result.candidate.discrepancies[0].candidates).toEqual([10000, 12540]);
    }
  });

  it.each([
    [{ ...legible, version: 2 }, 'unsupported_version'],
    [{ ...legible, amountMinor: 1.2 }, 'invalid_amount'],
    [{ ...legible, amountMinor: -1 }, 'invalid_amount'],
    [{ ...legible, purchaseDate: '2026-02-30' }, 'invalid_date'],
    [{ ...legible, currencyCode: 'BO' }, 'invalid_currency'],
    [{ ...legible, amountKind: 'guess' }, 'invalid_amount_kind'],
    [{ ...legible, discrepancies: [{ field: 'currencyCode', candidates: ['BOB'] }] }, 'invalid_discrepancies'],
  ])('rejects malformed extraction %p', (input, reason) => {
    expect(validateReceiptExtraction(input)).toEqual({ ok: false, reason });
  });

  it('does not infer a currency when extraction omitted it', () => {
    const result = validateReceiptExtraction({ ...legible, currencyCode: null });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.candidate.currencyCode).toBeNull();
  });
});
