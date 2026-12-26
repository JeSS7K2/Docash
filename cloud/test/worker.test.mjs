/**
 * Prueba el Worker real con D1 local y un Google de mentira.
 *   npm test
 */
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const cwd = fileURLToPath(new URL('..', import.meta.url));
const wrangler = path.join(cwd, 'node_modules/wrangler/bin/wrangler.js');
const state = mkdtempSync(path.join(tmpdir(), 'docash-cloud-'));
const PORT = 8791;
const GOOGLE_PORT = 8792;
const origin = `http://localhost:${PORT}`;
const google = { sub: 'g-1', email: 'uno@example.com', override: {}, form: null };
const sha = text => createHash('sha256').update(text).digest('base64url');
let worker;
let fake;

const cli = (...args) => {
  const result = spawnSync(process.execPath, [wrangler, ...args, '--local', '--persist-to', state], { cwd, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr + result.stdout);
  return result.stdout;
};
const sql = command => JSON.parse(cli('d1', 'execute', 'docash', '--json', '--command', command))[0].results;

before(async () => {
  cli('d1', 'migrations', 'apply', 'docash');
  const future = Date.now() + 86_400_000;
  const invites = ['AAAA1111', 'BBBB2222', 'CCCC3333'].map(code => `('${sha(code)}', '', 0, ${future})`);
  sql(`INSERT INTO invites (code_hash, note, created_at, expires_at) VALUES ${invites.join(',')}, ('${sha('OLD')}', '', 0, 1)`);
  fake = createServer((request, response) => {
    let body = '';
    request.on('data', part => { body += part; }).on('end', () => {
      google.form = new URLSearchParams(body);
      const claims = {
        iss: 'https://accounts.google.com', aud: 'client', sub: google.sub, email: google.email, email_verified: true,
        exp: Math.floor(Date.now() / 1000) + 600, nonce: google.form.get('code'), ...google.override,
      };
      response.setHeader('Content-Type', 'application/json');
      response.end(JSON.stringify({ id_token: `x.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.x` }));
    });
  }).listen(GOOGLE_PORT);
  const vars = {
    GOOGLE_CLIENT_ID: 'client', GOOGLE_CLIENT_SECRET: 'secret', SIGNING_KEY: 'signing',
    VAPID_PUBLIC_KEY: Buffer.alloc(65, 4).toString('base64url'), VAPID_PRIVATE_KEY: 'test',
    GOOGLE_AUTH_URL: 'http://google.test/auth', GOOGLE_TOKEN_URL: `http://127.0.0.1:${GOOGLE_PORT}/token`,
  };
  worker = spawn(process.execPath, [wrangler, 'dev', '--local', '--persist-to', state, '--port', String(PORT),
    ...Object.entries(vars).flatMap(([key, value]) => ['--var', `${key}:${value}`])], { cwd, stdio: 'pipe' });
  let log = '';
  worker.stdout.on('data', part => { log += part; });
  worker.stderr.on('data', part => { log += part; });
  for (let i = 0; i < 120; i += 1) {
    if (await fetch(`${origin}/api/none`).then(r => r.status === 404, () => false)) { return; }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error(`wrangler dev no arrancó:\n${log}`);
});

after(() => {
  if (process.platform === 'win32') { spawnSync('taskkill', ['/pid', String(worker.pid), '/T', '/F']); } else { worker.kill(); }
  fake.close();
  try { rmSync(state, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* carpeta temporal */ }
});

/** Recorre el inicio de sesión; el Google falso devuelve como nonce el código recibido. */
async function login({ invite, challenge, tamper } = {}) {
  const query = new URLSearchParams({ ...(invite && { invite }), ...(challenge && { challenge }) });
  const start = await fetch(`${origin}/api/auth/google/start?${query}`, { redirect: 'manual' });
  assert.equal(start.status, 302);
  const target = new URL(start.headers.get('location'));
  const cookie = start.headers.get('set-cookie').split(';')[0];
  const callback = new URLSearchParams({ state: tamper ?? target.searchParams.get('state'), code: target.searchParams.get('nonce') });
  const done = await fetch(`${origin}/api/auth/google/callback?${callback}`, { redirect: 'manual', headers: { Cookie: cookie } });
  return { target, done, session: done.headers.getSetCookie().find(c => /^__Host-docash=/.test(c))?.split(';')[0] };
}

const headers = auth => ({ 'X-Docash': '1', 'X-Docash-Schema': '15', ...(auth.startsWith('__Host') ? { Cookie: auth } : { Authorization: `Bearer ${auth}` }) });
const api = (auth, target, init = {}) => fetch(`${origin}${target}`, { ...init, headers: { ...headers(auth), ...init.headers } });
const row = (tbl, id, data, deleted = 0) => [tbl, id, deleted, JSON.stringify(data)];
async function push(auth, base, rows, { size = rows.length || 1, extra } = {}) {
  const id = randomBytes(16).toString('hex');
  const chunks = [];
  for (let i = 0; i < Math.max(rows.length, 1); i += size) { chunks.push(rows.slice(i, i + size)); }
  let last;
  for (let i = 0; i < chunks.length; i += 1) {
    last = await api(auth, `/api/sync/push?id=${id}&idx=${i}&n=${chunks.length}&base=${base}`, { method: 'POST', body: JSON.stringify(chunks[i]), headers: extra });
    if (!last.ok) { break; }
  }
  return last;
}
const pull = async (auth, query) => (await api(auth, `/api/sync/pull?${query}`)).json();

let one;
test('sin invitación no se crea nada; con ella se entra y se gasta', async () => {
  const none = await login();
  assert.equal(none.done.headers.get('location'), '/?cloud=invite_required');
  assert.equal(none.session, undefined);
  assert.equal((await login({ invite: 'OLD' })).done.headers.get('location'), '/?cloud=invite_invalid');
  assert.deepEqual(sql('SELECT count(*) AS n FROM users'), [{ n: 0 }]);

  const ok = await login({ invite: 'aaaa-1111' });
  assert.equal(ok.done.headers.get('location'), '/?cloud=ok');
  one = ok.session;
  const cookie = ok.done.headers.getSetCookie().find(c => /^__Host-docash=/.test(c));
  for (const flag of ['HttpOnly', 'Secure', 'SameSite=Lax']) { assert.match(cookie, new RegExp(flag)); }
  assert.equal(ok.target.searchParams.get('code_challenge'), sha(google.form.get('code_verifier')));
  const me = await (await api(one, '/api/me')).json();
  assert.equal(me.email, 'uno@example.com');
  assert.equal(me.seq, 1);
  // Ya registrada: vuelve a entrar sin invitación.
  assert.equal((await login()).done.headers.get('location'), '/?cloud=ok');
  google.sub = 'g-2'; google.email = 'dos@example.com';
  assert.equal((await login({ invite: 'AAAA1111' })).done.headers.get('location'), '/?cloud=invite_invalid');
});

test('rechaza respuestas de Google o estados que no cuadran', async () => {
  google.sub = 'g-1'; google.email = 'uno@example.com';
  assert.equal((await login({ tamper: 'otro' })).done.headers.get('location'), '/?cloud=expired');
  for (const override of [{ aud: 'otra' }, { nonce: 'otro' }, { exp: 1 }, { iss: 'https://malo' }, { email_verified: false }]) {
    google.override = override;
    const result = await login();
    assert.equal(result.done.headers.get('location'), '/?cloud=google', JSON.stringify(override));
    assert.equal(result.session, undefined);
  }
  google.override = {};
});

test('la API exige sesión y cabecera propia', async () => {
  assert.equal((await fetch(`${origin}/api/me`, { headers: { 'X-Docash': '1' } })).status, 401);
  assert.equal((await fetch(`${origin}/api/me`, { headers: { Cookie: one } })).status, 403);
  assert.equal((await fetch(`${origin}/api/account`, { method: 'DELETE', headers: { Cookie: one } })).status, 403);
  assert.equal((await api('x'.repeat(43), '/api/me')).status, 401);
});

test('la configuración del asistente exige sesión y permanece cerrada sin habilitación', async () => {
  assert.equal((await fetch(`${origin}/api/assistant/config`, { headers: { 'X-Docash': '1' } })).status, 401);
  const disabled = await api(one, '/api/assistant/config');
  assert.equal(disabled.status, 503);
  assert.deepEqual(await disabled.json(), { error: 'assistant_unavailable' });
});

test('Docash Plus: solo las cuentas invitadas y sin caducar pueden usar la IA', async () => {
  const turn = () => api(one, '/api/assistant/turn', { method: 'POST', body: '{}' });
  const refused = await turn();
  assert.equal(refused.status, 403);
  assert.deepEqual(await refused.json(), { error: 'plus_required' });
  sql(`INSERT INTO plus_access (email, created_at, expires_at) VALUES ('uno@example.com', 0, 1)`);
  assert.equal((await turn()).status, 403);
  sql(`UPDATE plus_access SET expires_at = NULL`);
  assert.equal((await turn()).status, 400); // Pasa el control y falla ya por el cuerpo vacío.
  assert.equal((await api(one, '/api/assistant/receipt', { method: 'POST', body: '{}' })).status, 400);
});

test('Web Push: guarda la suscripción, quita los avisos del agente sin Plus y la borra', async () => {
  const subscription = { endpoint: 'https://fcm.googleapis.com/fcm/send/x', keys: { p256dh: Buffer.alloc(65, 4).toString('base64url'), auth: Buffer.alloc(16, 1).toString('base64url') } };
  const reminder = { title: 'Docash', times: ['20:00'], days: [1], condition: 'always', messages: ['hola'] };
  const put = body => api(one, '/api/push', { method: 'PUT', body: JSON.stringify(body) });
  const body = { subscription, timeZone: 'America/Santo_Domingo', reminders: [reminder, { ...reminder, title: 'Sol', agent: true }] };
  assert.equal((await api(one, '/api/push/key')).status, 200);
  assert.equal((await put({ ...body, subscription: { ...subscription, endpoint: 'https://evil.example/x' } })).status, 400);
  assert.equal((await put({ ...body, timeZone: 'Marte/Olympus' })).status, 400);
  assert.deepEqual(await (await put(body)).json(), { ok: true, active: 2 });
  sql(`UPDATE plus_access SET expires_at = 1`);
  assert.deepEqual(await (await put(body)).json(), { ok: true, active: 1 });
  sql(`UPDATE plus_access SET expires_at = NULL`);
  assert.equal((await api(one, '/api/push', { method: 'DELETE', body: JSON.stringify({ endpoint: subscription.endpoint }) })).status, 200);
  assert.deepEqual(sql('SELECT count(*) AS n FROM push_subscriptions'), [{ n: 0 }]);
});

test('Android: código de un solo uso ligado al secreto del teléfono', async () => {
  const verifier = randomBytes(32).toString('base64url');
  const code = async () => /code=([\w-]+)/.exec(await (await login({ challenge: sha(verifier) })).done.text())[1];
  const trade = body => fetch(`${origin}/api/auth/token`, { method: 'POST', body: JSON.stringify(body) });
  const first = await code();
  assert.equal((await trade({ code: first, verifier: 'robado' })).status, 401);
  assert.equal((await trade({ code: first, verifier })).status, 401); // quemado
  const second = await code();
  const { token } = await (await trade({ code: second, verifier })).json();
  assert.equal((await trade({ code: second, verifier })).status, 401);
  assert.equal((await (await api(token, '/api/me')).json()).email, 'uno@example.com');
  assert.equal((await api(token, '/api/auth/logout', { method: 'POST' })).status, 200);
  assert.equal((await api(token, '/api/me')).status, 401);
});

test('sube, baja, actualiza y borra', async () => {
  const saved = await push(one, 1, [row('accounts', 'a', { name: 'Efectivo «ñ» 💵 "x"' }), row('transactions', 't', { amount_cents: 5 })]);
  assert.deepEqual(await saved.json(), { seq: 2 });
  const all = await pull(one, 'since=0');
  assert.equal(all.head, 2);
  assert.deepEqual(all.rows, [[2, 'accounts', 'a', 0, { name: 'Efectivo «ñ» 💵 "x"' }], [2, 'transactions', 't', 0, { amount_cents: 5 }]]);
  assert.equal((await push(one, 2, [row('transactions', 't', {}, 1)])).status, 200);
  assert.deepEqual((await pull(one, 'since=2')).rows, [[3, 'transactions', 't', 1, {}]]);
  assert.deepEqual((await pull(one, 'since=0')).rows.map(r => r[2]), ['a']); // un equipo nuevo no necesita borrados
  assert.deepEqual((await pull(one, 'since=3')).rows, []);
});

test('un envío con base vieja no aplica nada', async () => {
  const stale = await push(one, 2, [row('accounts', 'a', { name: 'pisado' })]);
  assert.equal(stale.status, 409);
  const results = await Promise.all([1, 2, 3, 4].map(i => push(one, 3, [row('accounts', 'a', { name: `carrera ${i}` })])));
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409, 409, 409]);
  assert.equal((await pull(one, 'since=0')).head, 4);
});

test('envío grande en trozos: todo o nada, y bajada por páginas', async () => {
  const id = randomBytes(16).toString('hex');
  const partial = await api(one, `/api/sync/push?id=${id}&idx=1&n=2&base=4`, { method: 'POST', body: JSON.stringify([row('goals', 'g', {})]) });
  assert.equal(partial.status, 409); // falta el trozo 0
  assert.deepEqual((await pull(one, 'since=4')).rows, []);

  const rows = Array.from({ length: 1201 }, (_, i) => row('transactions', `m${String(i).padStart(5, '0')}`, { note: 'x'.repeat(280), i }));
  assert.equal((await push(one, 4, rows, { size: 400 })).status, 200);
  let page = await pull(one, 'since=4');
  const seen = [...page.rows];
  // Un cambio a mitad de descarga no rompe la foto: llega en la siguiente.
  assert.equal((await push(one, 5, [row('transactions', 'm01200', { note: 'nuevo' })])).status, 200);
  while (page.rows.length === page.page) {
    const [seq, tbl, key] = page.rows.at(-1);
    page = await pull(one, new URLSearchParams({ since: 4, head: page.head, seq, tbl, id: key }));
    seen.push(...page.rows);
  }
  assert.equal(new Set(seen.map(r => r[2])).size, 1200);
  assert.deepEqual((await pull(one, 'since=5')).rows.map(r => [r[2], r[4].note]), [['m01200', 'nuevo']]);
  assert.deepEqual(sql('SELECT count(*) AS n FROM push_chunks WHERE push_id != \'' + id + '\''), [{ n: 0 }]);
});

test('datos inválidos y versiones viejas', async () => {
  assert.equal((await push(one, 6, [['accounts', 'z', 0, 'no es json']])).status, 422);
  assert.equal((await push(one, 6, [row('accounts', 'z', { name: 'x'.repeat(4001) })])).status, 422);
  assert.equal((await api(one, `/api/sync/push?id=${'a'.repeat(32)}&idx=0&n=1&base=6`, { method: 'POST', body: '{}' })).status, 400);
  assert.equal((await api(one, `/api/sync/push?id=${'a'.repeat(32)}&idx=0&n=1&base=6`, { method: 'POST', body: `["${'x'.repeat(600_001)}"]` })).status, 413);
  assert.equal((await pull(one, 'since=0')).head, 6);
  assert.equal((await api(one, '/api/sync/pull?since=99')).status, 409);
  assert.equal((await push(one, 6, [row('accounts', 'b', {})], { extra: { 'X-Docash-Schema': '16' } })).status, 200);
  assert.equal((await api(one, '/api/sync/pull?since=0')).status, 426);
});

test('las personas no ven datos ajenos y borrar la cuenta lo elimina todo', async () => {
  google.sub = 'g-2'; google.email = 'dos@example.com';
  const two = (await login({ invite: 'BBBB2222' })).session;
  assert.deepEqual((await pull(two, 'since=0')).rows, []);
  assert.equal((await push(two, 1, [row('accounts', 'a', { name: 'de dos' })])).status, 200);
  assert.equal((await api(one, '/api/account', { method: 'DELETE' })).status, 200);
  assert.equal((await api(one, '/api/me')).status, 401);
  assert.deepEqual((await pull(two, 'since=0')).rows.map(r => r[4].name), ['de dos']);
  const left = sql(`SELECT (SELECT count(*) FROM users) AS users, (SELECT count(DISTINCT user_id) FROM records) AS owners,
    (SELECT count(*) FROM sessions WHERE user_id NOT IN (SELECT id FROM users)) AS sessions,
    (SELECT count(*) FROM push_chunks WHERE user_id NOT IN (SELECT id FROM users)) AS chunks`);
  assert.deepEqual(left, [{ users: 1, owners: 1, sessions: 0, chunks: 0 }]);
});

test('la limpieza diaria solo quita lo caducado', async () => {
  sql(`INSERT INTO sessions VALUES ('vieja', 'nadie', 'web', 0, 1); INSERT INTO push_chunks VALUES ('u', 'p', 0, '[]', 1)`);
  assert.equal((await fetch(`${origin}/cdn-cgi/handler/scheduled?cron=17+4+*+*+*`)).status, 200);
  assert.deepEqual(sql("SELECT (SELECT count(*) FROM sessions WHERE token_hash = 'vieja') AS s, (SELECT count(*) FROM push_chunks) AS c, (SELECT count(*) FROM invites WHERE used_by IS NULL) AS i"),
    [{ s: 0, c: 0, i: 1 }]);
});
