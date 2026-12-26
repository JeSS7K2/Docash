import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createECDH, createPublicKey, randomBytes, verify } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const wranglerRequire = createRequire(require.resolve('wrangler/package.json'));
const { build } = wranglerRequire('esbuild');
// Implementación de referencia de RFC 8188/8291, independiente de la nuestra.
const ece = require('http_ece');
const load = async file => {
  const { outputFiles } = await build({ entryPoints: [fileURLToPath(new URL(file, import.meta.url))], bundle: true, format: 'esm', write: false });
  return import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'));
};
const { encryptPayload, sendPush } = await load('../src/webpush.ts');
const { duePushes, parsePushReminders, sendDuePushes } = await load('../src/push.ts');

const { upcomingNotifications } = await load('../../src/assistant/reminderPlan.ts');

test('mobile and push skip spring gaps and use only the first occurrence of an autumn hour', () => {
  const previous = process.env.TZ;
  try {
    for (const [zone, time, gap, first, second] of [
      ['America/New_York', '01:30', '2026-03-08T07:00Z', '2026-11-01T05:30Z', '2026-11-01T06:30Z'],
      ['Europe/Madrid', '02:30', '2026-03-29T01:00Z', '2026-10-25T00:30Z', '2026-10-25T01:30Z'],
    ]) {
      process.env.TZ = zone;
      const plan = slot => parsePushReminders([{ label: 'Shift', days: [0], times: [slot], messages: ['One'] }]);
      const gapPlan = plan('02:55');
      assert.deepEqual(upcomingNotifications(gapPlan, Date.parse(gap) - 3600000, false, 1), []);
      assert.deepEqual(duePushes(gapPlan, Date.parse(gap), zone, null, []), []);
      const fall = plan(time);
      const mobile = upcomingNotifications(fall, Date.parse(first) - 60000, false, 1);
      assert.deepEqual(mobile.map(event => event.at), [Date.parse(first)]);
      assert.equal(duePushes(fall, Date.parse(first), zone, null, []).length, 1);
      assert.equal(duePushes(fall, Date.parse(second), zone, null, []).length, 0);
    }
  } finally {
    if (previous === undefined) delete process.env.TZ;
    else process.env.TZ = previous;
  }
});

const browser = createECDH('prime256v1');
browser.generateKeys();
const auth = randomBytes(16);
const target = { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', p256dh: browser.getPublicKey().toString('base64url'), auth: auth.toString('base64url') };
const server = createECDH('prime256v1');
server.generateKeys();
const vapid = { publicKey: server.getPublicKey().toString('base64url'), privateKey: server.getPrivateKey().toString('base64url'), subject: 'https://docash.test' };
const decrypt = body => ece.decrypt(Buffer.from(body), { version: 'aes128gcm', privateKey: browser, authSecret: auth.toString('base64url') }).toString();

test('a browser can decrypt the payload', async () => {
  assert.equal(decrypt(await encryptPayload(target, 'Anota tu gasto ☕')), 'Anota tu gasto ☕');
});

test('the VAPID header is signed with the server key for that push service', async () => {
  let request;
  const status = await sendPush(target, '{}', vapid, async (url, init) => { request = { url, init }; return new Response(null, { status: 201 }); });
  assert.equal(status, 201);
  const [, token, key] = /^vapid t=(.+), k=(.+)$/.exec(request.init.headers.Authorization);
  const [header, claims, signature] = token.split('.');
  const point = Buffer.from(key, 'base64url');
  const publicKey = createPublicKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: point.subarray(1, 33).toString('base64url'), y: point.subarray(33).toString('base64url') } });
  assert.ok(verify('sha256', Buffer.from(`${header}.${claims}`), { key: publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(signature, 'base64url')));
  assert.equal(JSON.parse(Buffer.from(claims, 'base64url')).aud, 'https://fcm.googleapis.com');
});

const reminder = { title: 'Docash', agent: false, times: ['20:00'], days: [0, 1, 2, 3, 4, 5, 6], condition: 'no_expense', messages: ['a', 'b'] };
// 2026-12-26 00:05 UTC = 2026-12-25 20:05 en Santo Domingo (viernes).
const now = Date.UTC(2026, 11, 26, 0, 5);
const zone = 'America/Santo_Domingo';

test('reminders are due in the device time zone, once, and only without expenses', () => {
  const list = parsePushReminders([reminder]);
  const [due] = duePushes(list, now, zone, null, []);
  assert.equal(due.key, '2026-12-25 0 20:00');
  assert.deepEqual(duePushes(list, now, zone, null, [due.key]), []);
  assert.deepEqual(duePushes(list, now, zone, '2026-12-25', []), []);
  assert.equal(duePushes(list, now, zone, '2026-12-24', []).length, 1);
  assert.deepEqual(duePushes(list, now, 'Europe/Madrid', null, []), []);
  assert.deepEqual(duePushes(parsePushReminders([{ ...reminder, days: [6] }]), now, zone, null, []), []);
  assert.equal(duePushes(parsePushReminders([{ ...reminder, days: [5] }]), now, zone, null, []).length, 1);
  // Las 23:55 del viernes se envían ya entrado el sábado.
  const late = duePushes(parsePushReminders([{ ...reminder, times: ['23:55'], days: [5] }]), Date.UTC(2026, 11, 26, 4, 5), zone, null, []);
  assert.equal(late[0].key, '2026-12-25 0 23:55');
});

function fakeEnv(row, plus) {
  const writes = [];
  return {
    writes,
    VAPID_PUBLIC_KEY: vapid.publicKey,
    VAPID_PRIVATE_KEY: vapid.privateKey,
    DB: { prepare: sql => ({
      all: async () => ({ results: [row] }),
      bind: (...values) => ({
        first: async () => (plus ? {} : null),
        run: async () => { writes.push({ sql, values }); },
      }),
    }) },
  };
}
const row = reminders => ({ ...target, time_zone: zone, reminders: JSON.stringify(reminders), last_expense_day: null, sent: '[]', email: 'uno@example.com' });

test('the agent only notifies Plus users, and a gone subscription is removed', async () => {
  const reminders = parsePushReminders([reminder, { ...reminder, title: 'Sol', agent: true }]);
  const bodies = [];
  const ok = async (_url, init) => { bodies.push(JSON.parse(decrypt(init.body))); return new Response(null, { status: 201 }); };
  await sendDuePushes(fakeEnv(row(reminders), false), now, ok);
  assert.deepEqual(bodies.map(item => item.title), ['Docash']);
  bodies.length = 0;
  await sendDuePushes(fakeEnv(row(reminders), true), now, ok);
  assert.deepEqual(bodies.map(item => item.title), ['Docash', 'Sol']);
  const env = fakeEnv(row(reminders), true);
  await sendDuePushes(env, now, async () => new Response(null, { status: 410 }));
  assert.ok(env.writes.some(write => write.sql.startsWith('DELETE FROM push_subscriptions')));
});
