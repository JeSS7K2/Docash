// Ejecuta las llamadas al proveedor dentro de workerd: un fetch simulado en Node
// acepta opciones que Cloudflare rechaza (p. ej. `redirect: 'error'`).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { Miniflare } from 'miniflare';

const require = createRequire(import.meta.url);
const wranglerRequire = createRequire(require.resolve('wrangler/package.json'));
const { build } = wranglerRequire('esbuild');
const { outputFiles } = await build({
  stdin: {
    contents: `
      import { assistantTurn } from './src/assistant.ts';
      import { extractReceipt } from './src/receiptExtraction.ts';
      const quota = { idFromName: name => name, get: () => ({ fetch: async () => Response.json({ state: 'reserved' }) }) };
      export default { async fetch(request, env) {
        const run = new URL(request.url).pathname === '/receipt' ? extractReceipt : assistantTurn;
        try { return await run(request, { ...env, ASSISTANT_QUOTA: quota }, { id: 'user-1', kind: 'web' }); }
        catch (error) { return Response.json({ error: error.code ?? error.message }, { status: error.status ?? 500 }); }
      } };`,
    resolveDir: fileURLToPath(new URL('..', import.meta.url)),
  },
  bundle: true, format: 'esm', write: false,
});

const candidate = { version: 1, merchant: 'Market', purchaseDate: '2026-12-24', amountMinor: 1250, currencyCode: 'USD', amountKind: 'total', discrepancies: [] };
const consent = { dataPolicyVersion: 'policy-1' };
const turn = { version: 1, turnId: 'turn-0001', conversationId: 'conversation-1', message: 'hola', context: [], consent: { ...consent, provider: 'm' } };
const receipt = { version: 1, turnId: 'receipt-0001', conversationId: 'conversation-1', mimeType: 'image/png', imageBase64: 'c3ludGhldGlj', consent: { ...consent, model: 'm' } };

async function call(path, body, provider) {
  const mf = new Miniflare({
    modules: true, script: outputFiles[0].text, compatibilityDate: '2026-03-01', outboundService: provider,
    bindings: {
      ASSISTANT_ENABLED: 'true', ASSISTANT_RECEIPTS_ENABLED: 'true', ASSISTANT_ENDPOINT: 'https://provider.invalid/v1/chat',
      ASSISTANT_MODEL: 'm', ASSISTANT_PROVIDER_KEY: 'test-key', ASSISTANT_DATA_POLICY_VERSION: 'policy-1',
    },
  });
  try {
    const response = await mf.dispatchFetch(`https://docash.test${path}`, { method: 'POST', body: JSON.stringify(body) });
    return { status: response.status, body: await response.json() };
  } finally { await mf.dispose(); }
}

const reply = content => () => new Response(JSON.stringify({ choices: [{ message: { content } }] }), { headers: { 'Content-Type': 'application/json' } });

test('the Workers runtime can send a text turn to the provider', async () => {
  const result = await call('/turn', turn, reply('respuesta'));
  assert.deepEqual(result, { status: 200, body: { version: 1, turnId: 'turn-0001', result: { text: 'respuesta' } } });
});

test('the Workers runtime can send a receipt to the provider', async () => {
  const result = await call('/receipt', receipt, reply(JSON.stringify(candidate)));
  assert.equal(result.status, 200);
  assert.equal(result.body.candidate.amountMinor, 1250);
});

test('the personality only reaches the provider as tone, and unknown ones are rejected', async () => {
  const sent = [];
  const provider = async request => { sent.push(await request.json()); return reply('{"text":"ok"}')(); };
  const go = { ...turn };
  assert.equal((await call('/turn', { ...go, persona: { preset: 'strict' } }, provider)).status, 200);
  assert.equal((await call('/turn', { ...go, persona: { preset: 'hacker' } }, provider)).status, 400);
  assert.equal((await call('/turn', { ...go, persona: { custom: 'x'.repeat(301) } }, provider)).status, 400);
  assert.equal(sent.length, 1);
});

test('a provider redirect is not followed and fails as a provider error', async () => {
  let calls = 0;
  const redirect = () => { calls++; return new Response(null, { status: 302, headers: { Location: 'https://other.invalid/' } }); };
  assert.deepEqual(await call('/turn', turn, redirect), { status: 502, body: { error: 'provider_error' } });
  assert.equal(calls, 1);
});
