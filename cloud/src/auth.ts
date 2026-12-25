import { fromBase64url, randomToken, sha256, sign, unsign } from './crypto';
import { HttpError, json, type Env } from './env';
import { createSession, readCookie, sessionCookie } from './session';

const FLOW_COOKIE = '__Host-docash-login';
const FLOW_MS = 10 * 60_000;
const CODE_MS = 10 * 60_000;

interface Flow {
  state: string;
  nonce: string;
  verifier: string;
  invite: string | null;
  /** Solo en la app Android: huella del secreto que guarda el teléfono. */
  challenge: string | null;
  expiresAt: number;
}

interface IdToken {
  iss: string;
  aud: string;
  sub: string;
  exp: number;
  nonce?: string;
  email?: string;
  email_verified?: boolean;
}

const redirectUri = (url: URL) => `${url.origin}/api/auth/google/callback`;
export const normalizeInvite = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, '');

/** Nada se guarda en la base hasta saber que la persona está invitada. */
export async function startLogin(url: URL, env: Env): Promise<Response> {
  const challenge = url.searchParams.get('challenge');
  if (challenge && !/^[\w-]{43}$/.test(challenge)) { throw new HttpError(400, 'bad_request'); }
  const invite = normalizeInvite(url.searchParams.get('invite') ?? '');
  const flow: Flow = {
    state: randomToken(), nonce: randomToken(), verifier: randomToken(),
    invite: invite ? await sha256(invite) : null,
    challenge, expiresAt: Date.now() + FLOW_MS,
  };
  const target = new URL(env.GOOGLE_AUTH_URL ?? 'https://accounts.google.com/o/oauth2/v2/auth');
  target.search = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID, redirect_uri: redirectUri(url), response_type: 'code',
    scope: 'openid email', state: flow.state, nonce: flow.nonce,
    code_challenge: await sha256(flow.verifier), code_challenge_method: 'S256', prompt: 'select_account',
  }).toString();
  return new Response(null, {
    status: 302,
    headers: {
      Location: target.toString(),
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'Set-Cookie': `${FLOW_COOKIE}=${await sign(env.SIGNING_KEY, flow)}; Path=/; Max-Age=${FLOW_MS / 1000}; HttpOnly; Secure; SameSite=Lax`,
    },
  });
}

async function identify(code: string, flow: Flow, url: URL, env: Env): Promise<{ sub: string; email: string }> {
  const response = await fetch(env.GOOGLE_TOKEN_URL ?? 'https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({
      code, client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: redirectUri(url), grant_type: 'authorization_code', code_verifier: flow.verifier,
    }),
  });
  if (!response.ok) { throw new HttpError(502, 'google'); }
  const { id_token: idToken } = await response.json<{ id_token?: string }>();
  // Llega directo de Google por TLS: OpenID Connect no exige verificar la firma.
  const claims = JSON.parse(new TextDecoder().decode(fromBase64url(idToken?.split('.')[1] ?? ''))) as IdToken;
  const valid = ['https://accounts.google.com', 'accounts.google.com'].includes(claims.iss) &&
    claims.aud === env.GOOGLE_CLIENT_ID && claims.exp * 1000 > Date.now() &&
    claims.nonce === flow.nonce && claims.sub && claims.email && claims.email_verified === true;
  if (!valid) { throw new HttpError(403, 'google'); }
  return { sub: claims.sub, email: claims.email! };
}

/** Devuelve el id de la persona; crea la cuenta solo si gasta una invitación válida. */
async function findOrInvite(env: Env, sub: string, email: string, invite: string | null): Promise<string> {
  const find = () => env.DB.prepare('SELECT id, email FROM users WHERE google_sub = ?').bind(sub).first<{ id: string; email: string }>();
  const existing = await find();
  if (existing) {
    if (existing.email !== email) {
      await env.DB.prepare('UPDATE users SET email = ? WHERE id = ?').bind(email, existing.id).run();
    }
    return existing.id;
  }
  if (!invite) { throw new HttpError(403, 'invite_required'); }
  const id = crypto.randomUUID();
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO users (id, google_sub, email, created_at)
       SELECT ?1, ?2, ?3, ?4 WHERE EXISTS (SELECT 1 FROM invites WHERE code_hash = ?5 AND used_by IS NULL AND expires_at > ?4)
       ON CONFLICT DO NOTHING`,
    ).bind(id, sub, email, now, invite),
    env.DB.prepare(
      'UPDATE invites SET used_by = ?1, used_at = ?2 WHERE code_hash = ?3 AND used_by IS NULL AND EXISTS (SELECT 1 FROM users WHERE id = ?1)',
    ).bind(id, now, invite),
  ]);
  const created = await find();
  if (!created) { throw new HttpError(403, 'invite_invalid'); }
  return created.id;
}

/** Vuelve a la web o entrega a la app un código que solo ella puede canjear. */
function finish(flow: Flow | null, params: Record<string, string>, cookies: string[]): Response {
  const headers = new Headers({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
  headers.append('Set-Cookie', `${FLOW_COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`);
  cookies.forEach(cookie => headers.append('Set-Cookie', cookie));
  const query = new URLSearchParams(params).toString();
  if (!flow?.challenge) {
    headers.set('Location', `/?${query}`);
    return new Response(null, { status: 302, headers });
  }
  const link = `docash://auth?${query}`.replace(/&/g, '&amp;');
  headers.set('Content-Type', 'text/html; charset=utf-8');
  headers.set('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'");
  return new Response(`<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<meta http-equiv="refresh" content="0;url=${link}"><title>Docash</title>
<body style="font:16px system-ui;display:grid;place-items:center;min-height:90vh;color-scheme:light dark">
<a href="${link}" style="padding:16px 28px;border-radius:28px;background:#0D62D0;color:#fff;text-decoration:none;font-weight:600">Volver a Docash</a>`,
  { headers });
}

export async function finishLogin(request: Request, url: URL, env: Env): Promise<Response> {
  const cookie = readCookie(request, FLOW_COOKIE);
  const flow = cookie ? await unsign<Flow>(env.SIGNING_KEY, cookie) : null;
  if (!flow || flow.expiresAt < Date.now() || flow.state !== url.searchParams.get('state')) {
    return finish(null, { cloud: 'expired' }, []);
  }
  try {
    const code = url.searchParams.get('code');
    if (!code) { throw new HttpError(400, 'cancelled'); }
    const { sub, email } = await identify(code, flow, url, env);
    const userId = await findOrInvite(env, sub, email, flow.invite);
    if (!flow.challenge) {
      return finish(flow, { cloud: 'ok' }, [sessionCookie(await createSession(env, userId, 'web'))]);
    }
    const handoff = randomToken();
    await env.DB.prepare('INSERT INTO auth_codes (code_hash, user_id, challenge, expires_at) VALUES (?, ?, ?, ?)')
      .bind(await sha256(handoff), userId, flow.challenge, Date.now() + CODE_MS).run();
    return finish(flow, { code: handoff }, []);
  } catch (error) {
    if (!(error instanceof HttpError)) { console.error('login', error); }
    return finish(flow, { cloud: error instanceof HttpError ? error.code : 'error' }, []);
  }
}

/** La app canjea el código por su sesión demostrando que ella empezó el proceso. */
export async function exchangeCode(request: Request, env: Env): Promise<Response> {
  const body = await request.json<{ code?: unknown; verifier?: unknown }>().catch(() => ({} as { code?: unknown; verifier?: unknown }));
  if (typeof body.code !== 'string' || typeof body.verifier !== 'string') { throw new HttpError(400, 'bad_request'); }
  const row = await env.DB.prepare('DELETE FROM auth_codes WHERE code_hash = ? RETURNING user_id, challenge, expires_at')
    .bind(await sha256(body.code)).first<{ user_id: string; challenge: string; expires_at: number }>();
  if (!row || row.expires_at < Date.now() || row.challenge !== await sha256(body.verifier)) {
    throw new HttpError(401, 'unauthorized');
  }
  return json({ token: await createSession(env, row.user_id, 'app') });
}

