import assert from 'node:assert/strict';
import { generateKeyPairSync, verify } from 'node:crypto';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const wranglerRequire = createRequire(require.resolve('wrangler/package.json'));
const { build } = wranglerRequire('esbuild');
const { outputFiles } = await build({ entryPoints: [fileURLToPath(new URL('../src/agentMessage.ts', import.meta.url))], bundle: true, format: 'esm', write: false });
const { sendAgentMessages, dueSlot } = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'));

const keys = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const account = JSON.stringify({ project_id: 'demo', client_email: 'push@demo.example', private_key: keys.privateKey });
// Viernes 25-12-2026 20:05 en Santo Domingo.
const now = Date.UTC(2026, 11, 26, 0, 5);
const row = { user_id: 'u', times: '["20:00"]', days: '[5]', topic: 'un consejo', persona: '{"preset":"zen","name":"Kai"}', locale: 'es',
  time_zone: 'America/Santo_Domingo', data_policy: 'v', last_slot: null, email: 'uno@example.com' };

function fakeEnv(overrides = {}, { plus = true, phones = [{ token: 'phone-token' }] } = {}) {
  const writes = [];
  return {
    writes, ASSISTANT_ENABLED: 'true', ASSISTANT_DATA_POLICY_VERSION: 'v', ASSISTANT_ENDPOINT: 'https://provider.invalid',
    ASSISTANT_MODEL: 'm', ASSISTANT_PROVIDER_KEY: 'k', FCM_SERVICE_ACCOUNT: account,
    DB: { prepare: sql => {
      const statement = {
        all: async () => ({ results: sql.includes('agent_messages') ? [{ ...row, ...overrides }] : phones }),
        bind: (...values) => ({ ...statement, first: async () => (plus ? {} : null), run: async () => { writes.push({ sql, values }); } }),
      };
      return statement;
    } },
  };
}

function fakeFetch(calls, fcmStatus = 200) {
  return async (url, init) => {
    calls.push({ url: String(url), init });
    if (String(url).includes('provider')) return Response.json({ choices: [{ message: { content: '{"text":"Respira antes de comprar"}' } }] });
    if (String(url).includes('oauth2')) return Response.json({ access_token: 'bearer-1' });
    return new Response('{}', { status: fcmStatus });
  };
}

test('writes one message per agreed time and signs the FCM request with the service account', async () => {
  const calls = [];
  const env = fakeEnv();
  await sendAgentMessages(env, now, fakeFetch(calls));
  assert.deepEqual(calls.map(call => new URL(call.url).hostname), ['provider.invalid', 'oauth2.googleapis.com', 'fcm.googleapis.com']);
  const [header, claims, signature] = new URLSearchParams(calls[1].init.body).get('assertion').split('.');
  assert.ok(verify('RSA-SHA256', Buffer.from(`${header}.${claims}`), keys.publicKey, Buffer.from(signature, 'base64url')));
  assert.equal(calls[2].url, 'https://fcm.googleapis.com/v1/projects/demo/messages:send');
  assert.deepEqual(JSON.parse(calls[2].init.body).message.data, { title: 'Kai', body: 'Respira antes de comprar' });
  assert.equal(env.writes[0].values[0], '2026-12-25 20:00');
  assert.equal(dueSlot({ ...row, last_slot: '2026-12-25 20:00' }, now), null);
  assert.equal(dueSlot(row, now + 3_600_000), null);
  // Varias horas el mismo día: cada una se envía una vez.
  const hourly = { ...row, times: '["19:00","20:00","21:00"]', last_slot: '2026-12-25 20:00' };
  assert.equal(dueSlot(hourly, now + 3_600_000), '2026-12-25 21:00');
});

test('spends no AI call without Plus, without devices or after a policy change', async () => {
  for (const env of [fakeEnv({}, { plus: false }), fakeEnv({}, { phones: [] }), fakeEnv({ data_policy: 'old' }), fakeEnv({ days: '[1]' })]) {
    const calls = [];
    await sendAgentMessages(env, now, fakeFetch(calls));
    assert.equal(calls.length, 0);
  }
});

test('forgets a phone that no longer exists', async () => {
  const env = fakeEnv();
  await sendAgentMessages(env, now, fakeFetch([], 404));
  assert.ok(env.writes.some(write => write.sql.startsWith('DELETE FROM fcm_devices')));
});
