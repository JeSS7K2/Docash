import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { Miniflare } from 'miniflare';

const require = createRequire(import.meta.url);
const wranglerRequire = createRequire(require.resolve('wrangler/package.json'));
const { build } = wranglerRequire('esbuild');
const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL('../src/assistant.ts', import.meta.url))],
  bundle: true,
  format: 'esm',
  write: false,
});
const moduleUrl = 'data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64');
const { assistantTurn, callAssistantProvider } = await import(moduleUrl);

const { outputFiles: workerFiles } = await build({
  stdin: {
    contents: "export { AssistantQuota } from './src/assistant.ts'; export default { fetch() { return new Response('ok'); } };",
    resolveDir: fileURLToPath(new URL('..', import.meta.url)),
  },
  bundle: true,
  format: 'esm',
  write: false,
});
const workerSource = workerFiles[0].text;

test('Durable Object starts on Wrangler local SQLite and reserves a turn', async () => {
  const mf = new Miniflare({
    modules: true,
    script: workerSource,
    durableObjects: { QUOTA: { className: 'AssistantQuota', useSQLite: true } },
    durableObjectsPersist: false,
  });
  try {
    const ns = await mf.getDurableObjectNamespace('QUOTA');
    const stub = ns.get(ns.idFromName('smoke-user'));
    const response = await stub.fetch('https://quota.internal/', { method: 'POST', body: JSON.stringify({ op: 'reserve', turnId: 'smoke-0001', now: Date.now() }) });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { state: 'reserved', credits: 1 });
  } finally { await mf.dispose(); }
});

async function quotaFixture(name) {
  const mf = new Miniflare({ modules: true, script: workerSource, durableObjects: { QUOTA: { className: 'AssistantQuota', useSQLite: true } }, durableObjectsPersist: false });
  const ns = await mf.getDurableObjectNamespace('QUOTA');
  const stub = ns.get(ns.idFromName(name));
  const call = async body => stub.fetch('https://quota.internal/', { method: 'POST', body: JSON.stringify(body) });
  return { mf, call };
}

test('atomic concurrent reservations respect the quota, and duplicate IDs never reserve twice', async () => {
  const { mf, call } = await quotaFixture('concurrent-user');
  try {
    const now = Date.now();
    const results = await Promise.all(Array.from({ length: 20 }, (_, i) => call({ op: 'reserve', turnId: `same-turn-${i}`, credits: 6, now })));
    assert.equal(results.filter(r => r.status === 200).length, 16);
    assert.equal(results.filter(r => r.status === 429).length, 4);
    const first = await call({ op: 'reserve', turnId: 'duplicate-turn-1', credits: 2, now });
    const duplicate = await call({ op: 'reserve', turnId: 'duplicate-turn-1', credits: 2, now });
    assert.equal(first.status, 200);
    assert.deepEqual(await duplicate.json(), { state: 'reserved', duplicate: true });
    assert.equal((await (await call({ op: 'quota', now })).json()).used, 98);
  } finally { await mf.dispose(); }
});

test('expired reservations recover as uncertain and only charge their own credits', async () => {
  const { mf, call } = await quotaFixture('recovery-user');
  try {
    const now = Date.now();
    await call({ op: 'reserve', turnId: 'expired-turn-1', credits: 1, now });
    await call({ op: 'recover', turnId: 'expired-turn-1', now: now + 900_001 });
    const used = await call({ op: 'quota', now });
    assert.equal((await used.json()).used, 1);
    assert.equal((await call({ op: 'reserve', turnId: 'new-turn-0001', now })).status, 200);
    assert.equal((await call({ op: 'purge' })).status, 200);
    assert.equal((await call({ op: 'reserve', turnId: 'after-purge-1', now })).status, 410);
  } finally { await mf.dispose(); }
});
test('adapter uses only configured endpoint, model and server key with canonical messages', async () => {
  let seen;
  const response = await callAssistantProvider({ version: 1, turnId: 'turn-0001', message: 'hola', context: [], consent: { provider: 'm', dataPolicyVersion: 'pending' } }, {
    ASSISTANT_ENDPOINT: 'https://provider.invalid/v1/chat', ASSISTANT_MODEL: 'm', ASSISTANT_PROVIDER_KEY: 'secret',
  }, async (url, init) => { seen = { url, init }; return Response.json({ ok: true }); });
  assert.equal(response.status, 200);
  assert.equal(seen.url, 'https://provider.invalid/v1/chat');
  assert.equal(seen.init.headers.Authorization, 'Bearer secret');
  assert.deepEqual(JSON.parse(seen.init.body).messages, [{ role: 'user', content: 'hola' }]);
});


test('turn returns provider text in the canonical response after reserving quota', async t => {
  const operations = [];
  const env = {
    ASSISTANT_ENABLED: 'true',
    ASSISTANT_ENDPOINT: 'https://provider.invalid/v1/chat',
    ASSISTANT_MODEL: 'model-v1',
    ASSISTANT_PROVIDER_KEY: 'test-key',
    ASSISTANT_DATA_POLICY_VERSION: 'policy-v1',
    ASSISTANT_QUOTA: {
      idFromName: id => id,
      get: () => ({
        fetch: async (_url, init) => {
          operations.push(JSON.parse(init.body).op);
          return Response.json({ state: 'reserved' });
        },
      }),
    },
  };
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ choices: [{ message: { content: 'Hola' } }] }));
  const turnId = 'turn-0001';
  const response = await assistantTurn(new Request('https://docash.test/api/assistant/turn', {
    method: 'POST',
    body: JSON.stringify({
      version: 1, turnId, message: 'hola', context: [],
      consent: { provider: 'model-v1', dataPolicyVersion: 'policy-v1' },
    }),
  }), env, { id: 'user-1', kind: 'native' });
  assert.deepEqual(await response.json(), { version: 1, turnId, result: { text: 'Hola' } });
  assert.deepEqual(operations, ['reserve', 'settle']);
});

test('Go accepts web and app turns, namespaces conversation IDs and stops at the global cap', async t => {
  const sent = [];
  const { mf, call } = await quotaFixture('go-global-pilot');
  try {
    const env = {
      ASSISTANT_ENABLED: 'true',
      ASSISTANT_ENDPOINT: 'https://opencode.ai/inference/go/openai/v1/chat/completions',
      ASSISTANT_MODEL: 'glm-5.3-flash',
      ASSISTANT_PROVIDER_KEY: 'test-key',
      ASSISTANT_DATA_POLICY_VERSION: 'go-text-v1',
      ASSISTANT_GLOBAL_DAILY_TURNS: '3',
      ASSISTANT_QUOTA: {
        idFromName: id => id,
        get: id => ({
          fetch: async (_url, init) => id === 'pilot:opencode-go:global'
            ? call(JSON.parse(init.body))
            : Response.json({ state: 'reserved' }),
        }),
      },
    };
    t.mock.method(globalThis, 'fetch', async (url, init) => {
      sent.push({ url, headers: init.headers, body: JSON.parse(init.body) });
      return Response.json({ choices: [{ message: { content: 'OK' } }] });
    });
    const send = (turnId, id, kind = 'web') => assistantTurn(new Request('https://docash.test/api/assistant/turn', {
      method: 'POST',
      body: JSON.stringify({ version: 1, turnId, conversationId: 'same-conversation', message: 'hola', context: [],
        consent: { provider: 'glm-5.3-flash', dataPolicyVersion: 'go-text-v1' } }),
    }), env, { id, kind });

    await send('turn-0001', 'user-1', 'native');
    await send('turn-0002', 'user-1');
    await send('turn-0003', 'user-2');
    await assert.rejects(send('turn-0004', 'user-2'), error => error.status === 429);
    assert.equal(sent.length, 3);
    assert.equal(sent[0].url, env.ASSISTANT_ENDPOINT);
    assert.equal(sent[0].headers['User-Agent'], 'Docash/1.2');
    assert.match(sent[0].headers['x-opencode-session'], /^[a-f0-9]{64}$/);
    assert.equal(sent[0].headers['x-opencode-session'], sent[1].headers['x-opencode-session']);
    assert.notEqual(sent[0].headers['x-opencode-session'], sent[2].headers['x-opencode-session']);
    assert.equal(sent[0].body.max_tokens, 1024);
  } finally {
    await mf.dispose();
  }
});

test('with daily limits off nothing is rejected, and a conversation summary reaches the provider', async t => {
  const sent = [];
  const { mf, call } = await quotaFixture('unlimited-user');
  try {
    const env = {
      ASSISTANT_ENABLED: 'true', ASSISTANT_ENDPOINT: 'https://opencode.ai/inference/go/openai/v1/chat/completions',
      ASSISTANT_MODEL: 'm', ASSISTANT_PROVIDER_KEY: 'k', ASSISTANT_DATA_POLICY_VERSION: 'p',
      ASSISTANT_TURN_CREDITS: '10', ASSISTANT_GLOBAL_DAILY_TURNS: '1', ASSISTANT_DAILY_LIMITS: 'off',
      ASSISTANT_QUOTA: { idFromName: id => id, get: () => ({ fetch: async (_url, init) => call(JSON.parse(init.body)) }) },
    };
    t.mock.method(globalThis, 'fetch', async (_url, init) => {
      sent.push(JSON.parse(init.body));
      return Response.json({ choices: [{ message: { content: '{"text":"ok"}' } }] });
    });
    const send = (turnId, extra) => assistantTurn(new Request('https://docash.test/api/assistant/turn', {
      method: 'POST',
      body: JSON.stringify({ version: 1, turnId, conversationId: 'conversation-1', message: 'hola', context: [],
        consent: { provider: 'm', dataPolicyVersion: 'p' }, ...extra }),
    }), env, { id: 'user-1', kind: 'app' });
    for (let i = 0; i < 15; i++) await send(`turn-${String(i).padStart(4, '0')}`, {});
    await send('turn-summary', { summary: 'Ahorra para un viaje', context: Array.from({ length: 56 }, () => ({ role: 'user', content: 'x'.repeat(600) })) });
    await send('turn-compact', { purpose: 'compact', summary: 'Antes' });
    assert.equal(sent.length, 17);
    assert.match(sent[15].messages[0].content, /Summary of earlier messages.*Ahorra para un viaje/);
    assert.match(sent[16].messages[0].content, /You compress part of a chat.*"Antes"/s);
    await assert.rejects(send('turn-context', { purpose: 'compact', context: [{ role: 'user', content: 'x' }] }), error => error.status === 400);
  } finally {
    await mf.dispose();
  }
});

test('el modelo de respaldo solo entra con el cupo agotado y el aviso de entrenamiento', async () => {
  const env = { ASSISTANT_ENDPOINT: 'https://opencode.ai/inference/go/openai/v1/chat/completions', ASSISTANT_MODEL: 'main',
    ASSISTANT_FALLBACK_MODEL: 'free', ASSISTANT_PROVIDER_KEY: 'k' };
  const run = async (training, type, overrides = {}) => {
    const models = [];
    const response = await callAssistantProvider({ version: 1, turnId: 'turn-0001', message: 'hola', context: [],
      consent: { provider: 'main', dataPolicyVersion: 'p', ...(training ? { training } : {}) } }, { ...env, ...overrides }, async (_url, init) => {
      const { model } = JSON.parse(init.body);
      models.push(model);
      return model === 'main' ? Response.json({ error: { type } }, { status: 429 }) : Response.json({ choices: [] });
    }, 'session');
    return { models, status: response.status };
  };
  assert.deepEqual(await run(true, 'GoUsageLimitError'), { models: ['main', 'free'], status: 200 });
  assert.deepEqual(await run(false, 'GoUsageLimitError'), { models: ['main'], status: 429 });
  assert.deepEqual(await run(true, 'RateLimitError'), { models: ['main'], status: 429 });
  assert.deepEqual(await run(true, 'GoUsageLimitError', { ASSISTANT_FALLBACK_MODEL: '' }), { models: ['main'], status: 429 });

  // Respaldo saturado: se reintenta una vez, con poco razonamiento solo en el respaldo.
  const sent = [];
  const retried = await callAssistantProvider({ version: 1, turnId: 'turn-0002', message: 'hola', context: [],
    consent: { provider: 'main', dataPolicyVersion: 'p', training: true } }, env, async (_url, init) => {
    const { model, reasoning_effort: effort } = JSON.parse(init.body);
    sent.push([model, effort]);
    if (model === 'main') return Response.json({ error: { type: 'GoUsageLimitError' } }, { status: 429 });
    return sent.length === 2 ? new Response('', { status: 429 }) : Response.json({ choices: [] });
  }, 'session');
  assert.equal(retried.status, 200);
  assert.deepEqual(sent, [['main', undefined], ['free', 'low'], ['free', 'low']]);
});

test('el contexto del agente va en las instrucciones, pero también en las del modelo de respaldo', async () => {
  const env = { ASSISTANT_ENDPOINT: 'https://opencode.ai/inference/go/openai/v1/chat/completions', ASSISTANT_MODEL: 'm', ASSISTANT_FALLBACK_MODEL: 'f', ASSISTANT_PROVIDER_KEY: 'k' };
  const turn = { version: 1, turnId: 'agent-000001', message: 'hola', context: [], consent: { provider: 'm', dataPolicyVersion: 'v', training: true }, app: '{"marca":"APPDATA"}', data: '{"marca":"QUERYDATA"}' };
  const sent = [];
  await callAssistantProvider(turn, env, async (_url, init) => {
    sent.push(JSON.parse(init.body));
    return sent.length === 1 ? Response.json({ error: { type: 'GoUsageLimitError' } }, { status: 429 }) : Response.json({ choices: [] });
  }, 'session');
  assert.ok(sent[0].messages[0].content.includes('APPDATA') && sent[0].messages[0].content.includes('QUERYDATA'));
  assert.equal(sent[0].max_tokens, 2048);
  const fallback = JSON.stringify(sent[1]);
  assert.ok(fallback.includes('APPDATA') && fallback.includes('QUERYDATA'));
  assert.equal(sent[1].max_tokens, 2048);
});
