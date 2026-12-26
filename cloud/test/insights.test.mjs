import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const wranglerRequire = createRequire(require.resolve('wrangler/package.json'));
const { build } = wranglerRequire('esbuild');
const { outputFiles } = await build({ entryPoints: [fileURLToPath(new URL('../src/insights.ts', import.meta.url))], bundle: true, format: 'esm', write: false });
const { summarizeConversations } = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'));

const now = Date.UTC(2026, 11, 26);

function fakeEnv({ last = null, rows = [] } = {}) {
  const writes = [];
  return {
    writes, ASSISTANT_ENABLED: 'true', ASSISTANT_DATA_POLICY_VERSION: 'v', ASSISTANT_ENDPOINT: 'https://provider.invalid',
    ASSISTANT_MODEL: 'm', ASSISTANT_FALLBACK_MODEL: 'f', ASSISTANT_PROVIDER_KEY: 'k',
    DB: { prepare: sql => ({
      first: async () => ({ at: last }),
      bind: (...values) => ({ all: async () => ({ results: rows }), run: async () => { writes.push({ sql, values }); } }),
    }) },
  };
}

const rows = [
  { thread: 'secreto-1', role: 'user', content: 'mi correo es ana@example.com y gané RD$45,000', rating: null },
  { thread: 'secreto-1', role: 'assistant', content: 'Anotado', rating: 'down' },
];

test('censura antes de enviar y al recibir, y guarda solo el resumen', async () => {
  const env = fakeEnv({ rows });
  let sent;
  await summarizeConversations(env, now, async (_url, init) => {
    sent = JSON.parse(init.body);
    return Response.json({ choices: [{ message: { content: JSON.stringify({ text: 'Piden registrar ingresos; escribir a ana@example.com' }) } }] });
  });
  const body = JSON.stringify(sent);
  assert.ok(!body.includes('ana@example.com') && !body.includes('45,000') && !body.includes('secreto-1'));
  assert.ok(body.includes('[rated bad]'));
  assert.equal(env.writes.length, 1);
  assert.deepEqual(env.writes[0].values.slice(0, 4), [now, 1, 0, 1]);
  assert.ok(!env.writes[0].values[4].includes('ana@'));
});

test('una vez por semana y nada sin conversaciones', async () => {
  const fail = async () => { throw new Error('no debe llamar'); };
  await summarizeConversations(fakeEnv({ last: now - 86_400_000, rows }), now, fail);
  await summarizeConversations(fakeEnv(), now, fail);
});
