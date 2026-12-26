import { HttpError, type Env } from './env';
import type { Session } from './session';

/**
 * Docash Plus. Hoy solo por invitación; una futura suscripción escribiría en la
 * misma tabla con `source = 'subscription'` y su `expires_at`.
 */
export async function requirePlus(env: Env, session: Session): Promise<Session> {
  const access = await env.DB.prepare('SELECT 1 FROM plus_access WHERE email = ? AND (expires_at IS NULL OR expires_at > ?)')
    .bind(session.email.toLowerCase(), Date.now()).first();
  if (!access) throw new HttpError(403, 'plus_required');
  return session;
}
