/** El agente escribe un mensaje periódico y lo envía a los dispositivos de la persona. */
import { MAX_AGENT_TOPIC, validateAgentMessage } from '../../src/assistant/reminderPlan';
import { admitOpenCodeGo, callAssistantProvider, usesOpenCodeGo } from './assistant';
import { accessToken, readServiceAccount, sendFcm } from './fcm';
import { HttpError, json, type Env } from './env';
import { validPersona, type PersonaRequest } from './persona';
import { hasPlus, isoDay, localClock, validTimeZone } from './push';
import type { Session } from './session';
import { sendPush } from './webpush';

const MAX_DEVICES = 5;
/** Cada mensaje es una llamada a la IA: pocas por ejecución del cron. */
const MAX_PER_RUN = 5;
const WINDOW_MINUTES = 20;
/** Marca en `data_policy` de quien aceptó el aviso de entrenamiento. */
const TRAINING = '+training';

export async function saveAgentMessage(request: Request, env: Env, session: Session): Promise<Response> {
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const message = validateAgentMessage(body);
  if (!body || !message || !validPersona(body.persona) || !validTimeZone(body.timeZone) || (body.locale !== 'en' && body.locale !== 'es')) {
    throw new HttpError(400, 'invalid_message');
  }
  if (body.dataPolicyVersion !== env.ASSISTANT_DATA_POLICY_VERSION) throw new HttpError(403, 'consent_required');
  if (!await hasPlus(env, session.email)) throw new HttpError(403, 'plus_required');
  // `last_slot` se conserva: cambiar el mensaje no repite un envío ya hecho.
  await env.DB.prepare(
    `INSERT INTO agent_messages (user_id, times, days, topic, persona, locale, time_zone, data_policy, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET times=excluded.times, days=excluded.days, topic=excluded.topic, persona=excluded.persona,
       locale=excluded.locale, time_zone=excluded.time_zone, data_policy=excluded.data_policy, updated_at=excluded.updated_at`,
  ).bind(session.id, JSON.stringify(message.times), JSON.stringify(message.days), message.topic.slice(0, MAX_AGENT_TOPIC), JSON.stringify(body.persona),
    body.locale, body.timeZone, body.training === true ? `${body.dataPolicyVersion}${TRAINING}` : body.dataPolicyVersion, Date.now()).run();
  return json({ ok: true });
}

export async function removeAgentMessage(env: Env, session: Session): Promise<Response> {
  await env.DB.prepare('DELETE FROM agent_messages WHERE user_id = ?').bind(session.id).run();
  return json({ ok: true });
}

export async function saveDevice(request: Request, env: Env, session: Session): Promise<Response> {
  const body = await request.json().catch(() => null) as { token?: unknown } | null;
  const token = body?.token;
  if (typeof token !== 'string' || !/^[\w:.-]{20,400}$/.test(token)) throw new HttpError(400, 'invalid_device');
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO fcm_devices (token, user_id, session_hash, updated_at) VALUES (?, ?, ?, ?)
      ON CONFLICT(token) DO UPDATE SET user_id=excluded.user_id, session_hash=excluded.session_hash, updated_at=excluded.updated_at`)
      .bind(token, session.id, session.tokenHash, Date.now()),
    env.DB.prepare(`DELETE FROM fcm_devices WHERE user_id = ? AND token NOT IN
      (SELECT token FROM fcm_devices WHERE user_id = ? ORDER BY updated_at DESC LIMIT ${MAX_DEVICES})`).bind(session.id, session.id),
  ]);
  return json({ ok: true });
}

interface Row {
  user_id: string; times: string; days: string; topic: string; persona: string; locale: 'en' | 'es';
  time_zone: string; data_policy: string; last_slot: string | null; email: string;
}

/** La hora más reciente que toca (en la zona de la persona) y aún no se ha intentado. */
export function dueSlot(row: Pick<Row, 'times' | 'days' | 'time_zone' | 'last_slot'>, now: number): string | null {
  const clock = localClock(now, row.time_zone);
  const times = JSON.parse(row.times) as string[];
  let due: string | null = null;
  const days = JSON.parse(row.days) as number[];
  // Ayer también: las 23:55 se envían pasada la medianoche.
  for (const day of [clock.day - 1, clock.day]) {
    if (!days.includes((day + 4) % 7)) continue;
    for (const time of times) {
      const [hour, minute] = time.split(':').map(Number);
      const late = (clock.day - day) * 1440 + clock.minutes - (hour * 60 + minute);
      const key = `${isoDay(day)} ${time}`;
      if (late >= 0 && late < WINDOW_MINUTES && key > (row.last_slot ?? '') && key > (due ?? '')) due = key;
    }
  }
  return due;
}

async function write(env: Env, row: Row, slot: string, persona: PersonaRequest, fetcher: typeof fetch): Promise<string | null> {
  const turnId = crypto.randomUUID();
  const turn = {
    version: 1 as const, turnId, conversationId: 'agent-message', context: [], persona, locale: row.locale, purpose: 'digest' as const,
    message: `Date and time: ${slot}\nWhat the user asked for: ${JSON.stringify(row.topic)}`,
    consent: { provider: env.ASSISTANT_MODEL!, dataPolicyVersion: env.ASSISTANT_DATA_POLICY_VERSION!, training: row.data_policy.endsWith(TRAINING) },
  };
  // Cuenta contra el tope global diario, como cualquier llamada a la IA.
  const sessionId = usesOpenCodeGo(env) ? await admitOpenCodeGo(env, { id: row.user_id } as Session, turn.conversationId, turnId) : undefined;
  const response = await callAssistantProvider(turn, env, fetcher, sessionId);
  if (!response.ok) return null;
  const reply = await response.json() as { choices?: Array<{ message?: { content?: unknown } }> };
  const content = reply.choices?.[0]?.message?.content;
  if (typeof content !== 'string') return null;
  const parsed = JSON.parse(content) as { text?: unknown };
  return typeof parsed.text === 'string' && parsed.text.trim() ? parsed.text.trim().slice(0, 240) : null;
}

export async function sendAgentMessages(env: Env, now: number, fetcher: typeof fetch = fetch): Promise<void> {
  if (env.ASSISTANT_ENABLED !== 'true') return;
  const { results } = await env.DB.prepare('SELECT m.*, u.email FROM agent_messages m JOIN users u ON u.id = m.user_id').all<Row>();
  const account = readServiceAccount(env.FCM_SERVICE_ACCOUNT);
  const vapid = env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY
    ? { publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY, subject: 'https://docash.pmons777.workers.dev' } : null;
  let bearer: string | undefined;
  let written = 0;
  for (const row of results) {
    if (written >= MAX_PER_RUN) break;
    try {
      const slot = dueSlot(row, now);
      if (!slot || row.data_policy.replace(TRAINING, '') !== env.ASSISTANT_DATA_POLICY_VERSION || !await hasPlus(env, row.email)) continue;
      const phones = account
        ? (await env.DB.prepare('SELECT token FROM fcm_devices WHERE user_id = ?').bind(row.user_id).all<{ token: string }>()).results : [];
      const browsers = vapid
        ? (await env.DB.prepare('SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ?').bind(row.user_id)
          .all<{ endpoint: string; p256dh: string; auth: string }>()).results : [];
      // Sin a dónde enviarlo no se gasta una llamada.
      if (!phones.length && !browsers.length) continue;
      // Se marca antes: un fallo no se reintenta ni gasta más cuota.
      await env.DB.prepare('UPDATE agent_messages SET last_slot = ? WHERE user_id = ?').bind(slot, row.user_id).run();
      written++;
      const persona = JSON.parse(row.persona) as PersonaRequest;
      const text = await write(env, row, slot, persona, fetcher);
      if (!text) { console.warn('agent_message_failed', 'empty'); continue; }
      const title = persona.name ?? 'Docash';
      for (const phone of phones) {
        bearer ??= await accessToken(account!, fetcher, now);
        const status = await sendFcm(account!, bearer, phone.token, { title, body: text }, fetcher);
        if (status === 404) await env.DB.prepare('DELETE FROM fcm_devices WHERE token = ?').bind(phone.token).run();
        else if (status >= 300) console.warn('fcm_failed', status);
      }
      for (const browser of browsers) {
        const status = await sendPush(browser, JSON.stringify({ title, body: text, agent: true }), vapid!, fetcher, now);
        if (status === 404 || status === 410) await env.DB.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').bind(browser.endpoint).run();
      }
    } catch (error) {
      // Solo la causa; nunca el texto.
      console.warn('agent_message_failed', error instanceof Error ? error.message : 'unknown');
    }
  }
}
