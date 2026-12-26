import { exchangeCode, finishLogin, startLogin } from './auth';
import { DAY, HttpError, json, type Env } from './env';
import { requireSession, readToken, sessionCookie, SESSION_DAYS } from './session';
import { pull, push } from './sync';
import { assistantTurn, AssistantQuota } from './assistant';
import { summarizeConversations } from './insights';
import { extractReceipt } from './receiptExtraction';
import { requirePlus } from './plus';
import { pushKey, removePush, savePush, sendDuePushes } from './push';
import { removeAgentMessage, saveAgentMessage, saveDevice, sendAgentMessages } from './agentMessage';

async function me(request: Request, env: Env): Promise<Response> {
  const session = await requireSession(request, env);
  const headers: Record<string, string> = {};
  // Se renueva sola mientras se use: caduca a los 90 días sin abrir la app.
  if (session.expiresAt - Date.now() < (SESSION_DAYS - 7) * DAY) {
    await env.DB.prepare('UPDATE sessions SET expires_at = ? WHERE token_hash = ?')
      .bind(Date.now() + SESSION_DAYS * DAY, session.tokenHash).run();
    if (session.kind === 'web') { headers['Set-Cookie'] = sessionCookie(readToken(request)!); }
  }
  return json({ id: session.id, email: session.email, seq: session.seq }, 200, headers);
}

async function logout(request: Request, env: Env): Promise<Response> {
  const session = await requireSession(request, env);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(session.tokenHash),
    env.DB.prepare('DELETE FROM push_subscriptions WHERE session_hash = ?').bind(session.tokenHash),
    env.DB.prepare('DELETE FROM fcm_devices WHERE session_hash = ?').bind(session.tokenHash),
  ]);
  return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie('', 0) });
}

/** Borra la copia en la nube y todo lo que identifica a la persona. */
async function deleteAccount(request: Request, env: Env): Promise<Response> {
  const { id } = await requireSession(request, env);
  const quotaId = env.ASSISTANT_QUOTA.idFromName(id);
  const purged = await env.ASSISTANT_QUOTA.get(quotaId).fetch('https://quota.internal/', { method: 'POST', body: JSON.stringify({ op: 'purge' }) });
  if (!purged.ok) throw new HttpError(503, 'account_delete_pending');
  await env.DB.batch([
    'DELETE FROM records WHERE user_id = ?', 'DELETE FROM push_chunks WHERE user_id = ?',
    'DELETE FROM auth_codes WHERE user_id = ?', 'DELETE FROM sessions WHERE user_id = ?',
    'DELETE FROM invites WHERE used_by = ?', 'DELETE FROM plus_access WHERE email = (SELECT lower(email) FROM users WHERE id = ?)',
    'DELETE FROM push_subscriptions WHERE user_id = ?', 'DELETE FROM fcm_devices WHERE user_id = ?',
    'DELETE FROM agent_messages WHERE user_id = ?', 'DELETE FROM users WHERE id = ?',
  ].map(sql => env.DB.prepare(sql).bind(id)));
  return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie('', 0) });
}

async function route(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  switch (`${request.method} ${url.pathname}`) {
    // Prueba de propiedad para Google: debe seguir publicada. Va aquí porque los
    // archivos estáticos redirigen las direcciones terminadas en .html.
    case 'HEAD /google6af00e0a091ab913.html':
    case 'GET /google6af00e0a091ab913.html':
      return new Response('google-site-verification: google6af00e0a091ab913.html', { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
    case 'GET /api/auth/google/start': return startLogin(url, env);
    case 'GET /api/auth/google/callback': return finishLogin(request, url, env);
    case 'POST /api/auth/token': return exchangeCode(request, env);
    case 'POST /api/auth/logout': return logout(request, env);
    case 'GET /api/me': return me(request, env);
    case 'GET /api/push/key':
      await requireSession(request, env);
      return pushKey(env);
    case 'PUT /api/push': return savePush(request, env, await requireSession(request, env));
    case 'DELETE /api/push': return removePush(request, env, await requireSession(request, env));
    case 'PUT /api/push/device': return saveDevice(request, env, await requireSession(request, env));
    case 'PUT /api/agent-message': return saveAgentMessage(request, env, await requireSession(request, env));
    case 'DELETE /api/agent-message': return removeAgentMessage(env, await requireSession(request, env));
    case 'DELETE /api/account': return deleteAccount(request, env);
    case 'GET /api/sync/pull': return pull(request, url, env, await requireSession(request, env));
    case 'POST /api/sync/push': return push(request, url, env, await requireSession(request, env));
    case 'POST /api/assistant/turn': return assistantTurn(request, env, await requirePlus(env, await requireSession(request, env)));
    case 'POST /api/assistant/receipt': return extractReceipt(request, env, await requirePlus(env, await requireSession(request, env)));
    case 'GET /api/assistant/config': {
      const session = await requireSession(request, env);
      if (env.ASSISTANT_ENABLED !== 'true' || !env.ASSISTANT_PROVIDER_NAME || !env.ASSISTANT_MODEL ||
          !env.ASSISTANT_DATA_POLICY_VERSION || !env.ASSISTANT_ENDPOINT || !env.ASSISTANT_PROVIDER_KEY || !env.ASSISTANT_QUOTA) {
        throw new HttpError(503, 'assistant_unavailable');
      }
      await requirePlus(env, session);
      return json({
        provider: env.ASSISTANT_PROVIDER_NAME,
        model: env.ASSISTANT_MODEL,
        dataPolicyVersion: env.ASSISTANT_DATA_POLICY_VERSION,
        receiptsEnabled: env.ASSISTANT_RECEIPTS_ENABLED === 'true',
      });
    }
    case 'GET /api/assistant/quota': {
      const session = await requireSession(request, env);
      if (env.ASSISTANT_ENABLED !== 'true' || !env.ASSISTANT_QUOTA) throw new HttpError(503, 'assistant_unavailable');
      const id = env.ASSISTANT_QUOTA.idFromName(session.id);
      return env.ASSISTANT_QUOTA.get(id).fetch('https://quota.internal/', { method: 'POST', body: JSON.stringify({ op: 'quota' }) });
    }
    default: throw new HttpError(404, 'not_found');
  }
}

export default {
  async fetch(request, env) {
    try {
      return await route(request, env);
    } catch (error) {
      if (error instanceof HttpError) { return json({ error: error.code }, error.status); }
      console.error(error);
      return json({ error: 'internal' }, 500);
    }
  },

  async scheduled(event, env) {
    const now = Date.now();
    if (event.cron === '*/5 * * * *') {
      await sendDuePushes(env, now);
      await sendAgentMessages(env, now);
      return;
    }
    await env.DB.batch([
      env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(now),
      env.DB.prepare('DELETE FROM auth_codes WHERE expires_at < ?').bind(now),
      env.DB.prepare('DELETE FROM push_chunks WHERE created_at < ?').bind(now - DAY),
      env.DB.prepare('DELETE FROM invites WHERE used_by IS NULL AND expires_at < ?').bind(now),
      env.DB.prepare('DELETE FROM push_subscriptions WHERE session_hash NOT IN (SELECT token_hash FROM sessions)'),
      env.DB.prepare('DELETE FROM fcm_devices WHERE session_hash NOT IN (SELECT token_hash FROM sessions)'),
    ]);
    await summarizeConversations(env, now);
    // Durable Objects are alarmed by callers and also recover per-user reservations on next access.
  },
} satisfies ExportedHandler<Env>;

export { AssistantQuota };
