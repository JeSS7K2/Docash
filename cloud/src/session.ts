import { randomToken, sha256 } from './crypto';
import { DAY, HttpError, type Env } from './env';

const COOKIE = '__Host-docash';
export const SESSION_DAYS = 90;

export interface User {
  id: string;
  email: string;
  seq: number;
  schema_version: number;
}

export interface Session extends User {
  tokenHash: string;
  kind: 'web' | 'app';
  expiresAt: number;
}

export function readCookie(request: Request, name: string): string | null {
  for (const part of (request.headers.get('Cookie') ?? '').split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) { return rest.join('='); }
  }
  return null;
}

export const sessionCookie = (token: string, maxAgeSeconds = SESSION_DAYS * 86_400) =>
  `${COOKIE}=${token}; Path=/; Max-Age=${maxAgeSeconds}; HttpOnly; Secure; SameSite=Lax`;

export async function createSession(env: Env, userId: string, kind: Session['kind']): Promise<string> {
  const token = randomToken();
  const now = Date.now();
  await env.DB.prepare('INSERT INTO sessions (token_hash, user_id, kind, created_at, expires_at) VALUES (?, ?, ?, ?, ?)')
    .bind(await sha256(token), userId, kind, now, now + SESSION_DAYS * DAY).run();
  return token;
}

/** Token de la cabecera (Android) o de la cookie (web). En la base solo está su huella. */
export function readToken(request: Request): string | null {
  const bearer = /^Bearer ([\w-]{43})$/.exec(request.headers.get('Authorization') ?? '');
  return bearer?.[1] ?? readCookie(request, COOKIE);
}

export async function requireSession(request: Request, env: Env): Promise<Session> {
  // Un formulario o enlace de otra web no puede añadir esta cabecera sin CORS.
  if (request.headers.get('X-Docash') !== '1') { throw new HttpError(403, 'forbidden'); }
  const token = readToken(request);
  if (!token) { throw new HttpError(401, 'unauthorized'); }
  const tokenHash = await sha256(token);
  const row = await env.DB.prepare(
    `SELECT u.id, u.email, u.seq, u.schema_version, s.kind, s.expires_at AS expiresAt
     FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?`,
  ).bind(tokenHash, Date.now()).first<Omit<Session, 'tokenHash'>>();
  if (!row) { throw new HttpError(401, 'unauthorized'); }
  return { ...row, tokenHash };
}
