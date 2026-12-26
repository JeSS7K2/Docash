/** Versioned, review-only contract returned by receipt extraction. */
export const RECEIPT_EXTRACTION_VERSION = 1 as const;

export type ReceiptAmountKind = 'total' | 'subtotal' | 'unknown';

export interface ReceiptExtractionV1 {
  version: typeof RECEIPT_EXTRACTION_VERSION;
  merchant: string | null;
  /** Local calendar date in YYYY-MM-DD form; never a UTC timestamp. */
  purchaseDate: string | null;
  /** Integer minor units (cents for currencies with two fraction digits). */
  amountMinor: number | null;
  currencyCode: string | null;
  amountKind: ReceiptAmountKind;
  /** Values seen on the receipt that need a person to resolve. */
  discrepancies: Array<{ field: 'amountMinor' | 'currencyCode' | 'purchaseDate' | 'merchant'; candidates: Array<string | number> }>;
}

export interface EditableReceiptCandidate {
  version: typeof RECEIPT_EXTRACTION_VERSION;
  merchant: string | null;
  purchaseDate: string | null;
  amountMinor: number | null;
  currencyCode: string | null;
  amountKind: ReceiptAmountKind;
  discrepancies: ReceiptExtractionV1['discrepancies'];
  reviewRequired: true;
  canRegisterExpense: false;
}

export type ReceiptExtractionResult =
  | { ok: true; candidate: EditableReceiptCandidate }
  | { ok: false; reason: 'invalid_shape' | 'unsupported_version' | 'invalid_amount' | 'invalid_date' | 'invalid_currency' | 'invalid_merchant' | 'invalid_amount_kind' | 'invalid_discrepancies' };

function validLocalDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(0);
  date.setFullYear(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

function validCurrency(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Z]{3}$/.test(value);
}

/** Validate and normalize a model result. Missing or disputed fields stay unresolved. */
export function validateReceiptExtraction(value: unknown): ReceiptExtractionResult {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { ok: false, reason: 'invalid_shape' };
  const input = value as Record<string, unknown>;
  if (input.version !== RECEIPT_EXTRACTION_VERSION) return { ok: false, reason: 'unsupported_version' };
  if (input.amountMinor !== null && (!Number.isSafeInteger(input.amountMinor) || (input.amountMinor as number) <= 0)) return { ok: false, reason: 'invalid_amount' };
  if (input.purchaseDate !== null && !validLocalDate(input.purchaseDate)) return { ok: false, reason: 'invalid_date' };
  if (input.currencyCode !== null && !validCurrency(input.currencyCode)) return { ok: false, reason: 'invalid_currency' };
  if (input.merchant !== null && (typeof input.merchant !== 'string' || !input.merchant.trim())) return { ok: false, reason: 'invalid_merchant' };
  if (input.amountKind !== 'total' && input.amountKind !== 'subtotal' && input.amountKind !== 'unknown') return { ok: false, reason: 'invalid_amount_kind' };
  if (!Array.isArray(input.discrepancies) || input.discrepancies.some(item => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return true;
    const row = item as Record<string, unknown>;
    return !['amountMinor', 'currencyCode', 'purchaseDate', 'merchant'].includes(String(row.field)) ||
      !Array.isArray(row.candidates) || row.candidates.length < 2 || row.candidates.some(candidate => typeof candidate !== 'string' && typeof candidate !== 'number');
  })) return { ok: false, reason: 'invalid_discrepancies' };

  return { ok: true, candidate: {
    version: RECEIPT_EXTRACTION_VERSION,
    merchant: typeof input.merchant === 'string' ? input.merchant.trim() : null,
    purchaseDate: input.purchaseDate as string | null,
    amountMinor: input.amountMinor as number | null,
    currencyCode: input.currencyCode as string | null,
    amountKind: input.amountKind,
    discrepancies: input.discrepancies as ReceiptExtractionV1['discrepancies'],
    reviewRequired: true,
    canRegisterExpense: false,
  } };
}
