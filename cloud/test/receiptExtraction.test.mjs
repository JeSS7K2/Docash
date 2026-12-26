import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const wranglerRequire = createRequire(require.resolve('wrangler/package.json'));
const { build } = wranglerRequire('esbuild');
const { outputFiles } = await build({ entryPoints: [fileURLToPath(new URL('../src/receiptExtraction.ts', import.meta.url))], bundle: true, format: 'esm', write: false });
const { extractReceipt } = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'));
const candidate = { version: 1, merchant: 'Market', purchaseDate: '2026-12-24', amountMinor: 1250, currencyCode: 'USD', amountKind: 'total', discrepancies: [] };
function fixture({ enabled = 'true', consentModel = 'vision-v1', output = candidate } = {}) {
  const operations = [];
  const env = { ASSISTANT_ENABLED: enabled, ASSISTANT_RECEIPTS_ENABLED: enabled, ASSISTANT_ENDPOINT: 'https://vision.invalid/v1/chat/completions', ASSISTANT_MODEL: 'vision-v1', ASSISTANT_PROVIDER_KEY: 'test-key', ASSISTANT_DATA_POLICY_VERSION: 'policy-2', ASSISTANT_QUOTA: { idFromName: x => x, get: () => ({ fetch: async (_url, init) => { operations.push(JSON.parse(init.body).op); return Response.json({ state: 'reserved' }); } }) } };
  const request = new Request('https://docash.test/api/assistant/receipt', { method: 'POST', body: JSON.stringify({ version: 1, turnId: 'receipt-0001', mimeType: 'image/png', imageBase64: 'c3ludGhldGlj', consent: { model: consentModel, dataPolicyVersion: 'policy-2' } }) });
  const fetcher = async (_url, init) => { const payload = JSON.parse(init.body); assert.equal(payload.model, 'vision-v1'); assert.match(payload.messages[0].content, /untrusted data/); assert.match(payload.messages[1].content[1].image_url.url, /^data:image\/png;base64,/); return Response.json({ choices: [{ message: { content: JSON.stringify(output) } }] }); };
  return { env, request, fetcher, operations };
}
const session = { id: 'user-1', kind: 'native' };

test('rejects invalid attachment metadata before quota or provider', async () => {
  const f = fixture();
  const bad = new Request(f.request.url, { method: 'POST', body: JSON.stringify({ version: 1, turnId: 'receipt-0001', mimeType: 'image/svg+xml', imageBase64: 'a' }) });
  await assert.rejects(extractReceipt(bad, f.env, session, f.fetcher), e => e.status === 400);
  assert.deepEqual(f.operations, []);
});

test('requires model and policy consent before quota', async () => {
  const f = fixture({ consentModel: 'different-model' });
  await assert.rejects(extractReceipt(f.request, f.env, session, f.fetcher), e => e.status === 403 && e.code === 'consent_required');
  assert.deepEqual(f.operations, []);
});

test('returns validated review-only extraction from a synthetic image', async () => {
  const f = fixture();
  const response = await extractReceipt(f.request, f.env, session, f.fetcher);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { version: 1, turnId: 'receipt-0001', candidate: { ...candidate, reviewRequired: true, canRegisterExpense: false } });
  assert.deepEqual(f.operations, ['reserve', 'settle']);
});
