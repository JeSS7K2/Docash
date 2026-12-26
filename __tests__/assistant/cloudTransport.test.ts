jest.mock('../../src/cloud/session', () => ({ authHeaders: jest.fn().mockResolvedValue({ Authorization: 'Bearer native-token' }) }));

import { sendAssistantTurn, sendReceiptExtraction } from '../../src/assistant/cloudTransport';

function response(body: unknown, status = 200): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response;
}

const turn = {
  version: 1 as const, turnId: 'turn-12345678', message: 'hello', context: [],
  consent: { provider: 'model-v1', dataPolicyVersion: 'policy-v1' },
};

describe('sendAssistantTurn', () => {
  it('sends the JSON contract, auth, cookies, and caller signal', async () => {
    const signal = new AbortController().signal;
    const fetcher = jest.fn().mockResolvedValue(response({ version: 1, turnId: turn.turnId, result: { text: 'Hi' } }));
    await expect(sendAssistantTurn(turn, signal, true, fetcher)).resolves.toMatchObject({ version: 1, turnId: turn.turnId });
    expect(fetcher).toHaveBeenCalledWith(expect.stringContaining('/api/assistant/turn'), expect.objectContaining({
      method: 'POST', signal, credentials: 'include', body: JSON.stringify(turn),
      headers: expect.objectContaining({ Authorization: 'Bearer native-token', 'Content-Type': 'application/json' }),
    }));
  });

  it('does not send without explicit consent', async () => {
    const fetcher = jest.fn();
    await expect(sendAssistantTurn(turn, new AbortController().signal, false, fetcher)).rejects.toMatchObject({ code: 'consent_required' });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('returns typed server errors and rejects malformed success payloads', async () => {
    const denied = jest.fn().mockResolvedValue(response({ error: 'quota_exceeded' }, 429));
    await expect(sendAssistantTurn(turn, new AbortController().signal, true, denied)).rejects.toMatchObject({ status: 429, code: 'quota_exceeded' });
    const malformed = jest.fn().mockResolvedValue(response({ version: 1, turnId: 'other' }));
    await expect(sendAssistantTurn(turn, new AbortController().signal, true, malformed)).rejects.toMatchObject({ code: 'invalid_response' });
  });
});

describe('sendReceiptExtraction', () => {
  const request = { version: 1 as const, turnId: 'receipt-12345678', imageBase64: 'aGVsbG8=', mimeType: 'image/jpeg' as const, consent: { model: 'model-v1', dataPolicyVersion: 'policy-v1' } };
  const candidate = { version: 1, merchant: 'Shop', purchaseDate: '2025-01-02', amountMinor: 1234, currencyCode: 'USD', amountKind: 'total', discrepancies: [] };
  it('posts the image with auth and signal, then validates the candidate', async () => {
    const signal = new AbortController().signal;
    const fetcher = jest.fn().mockResolvedValue(response({ version: 1, turnId: request.turnId, candidate }));
    await expect(sendReceiptExtraction(request, signal, true, fetcher)).resolves.toMatchObject({ merchant: 'Shop', reviewRequired: true, canRegisterExpense: false });
    expect(fetcher).toHaveBeenCalledWith(expect.stringContaining('/api/assistant/receipt'), expect.objectContaining({ signal, credentials: 'include', body: JSON.stringify(request) }));
  });
  it('requires explicit consent and rejects malformed extraction', async () => {
    const fetcher = jest.fn().mockResolvedValue(response({ version: 1, turnId: request.turnId, candidate: { ...candidate, amountMinor: -1 } }));
    await expect(sendReceiptExtraction(request, new AbortController().signal, false, fetcher)).rejects.toMatchObject({ code: 'consent_required' });
    expect(fetcher).not.toHaveBeenCalled();
    await expect(sendReceiptExtraction(request, new AbortController().signal, true, fetcher)).rejects.toMatchObject({ code: 'invalid_response' });
  });
});
