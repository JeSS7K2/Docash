import { MAX_REMINDERS, MAX_REMINDER_LABEL, dayNumberOf, messageFor, validateReminders, type Reminder } from '../../src/assistant/reminderPlan';
import { HttpError, json, type Env } from './env';
import type { Session } from './session';
import { fromBase64Url, sendPush } from './webpush';

/** Un aviso con el nombre del agente solo se envía a quien tiene Plus. */
export type PushReminder = Reminder & { title: string; agent: boolean };

const MAX_SUBSCRIPTIONS = 5;
/** El plan gratuito de Workers limita las peticiones salientes por ejecución. */
const MAX_SENDS = 40;
/** Cuánto puede retrasarse un aviso respecto a su hora. El cron corre cada 5 minutos. */
const WINDOW_MINUTES = 20;
const SUBJECT = 'https://docash.pmons777.workers.dev';
// Solo servicios de push conocidos: el Worker hace la petición a la dirección que manda el cliente.
const PUSH_HOSTS = /(^|\.)(fcm\.googleapis\.com|push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/;

function vapid(env: Env) {
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) throw new HttpError(503, 'push_unavailable');
  return { publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY, subject: SUBJECT };
}

export const pushKey = (env: Env): Response => json({ publicKey: vapid(env).publicKey });

function validEndpoint(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 1000) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.port && PUSH_HOSTS.test(url.hostname);
  } catch {
    return false;
  }
}

function validKey(value: unknown, bytes: number): value is string {
  if (typeof value !== 'string' || !/^[\w-]{1,100}$/.test(value)) return false;
  try { return fromBase64Url(value).length === bytes; } catch { return false; }
}

export function validTimeZone(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 64) return false;
  try { new Intl.DateTimeFormat('en', { timeZone: value }); return true; } catch { return false; }
}

export function parsePushReminders(value: unknown): PushReminder[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, MAX_REMINDERS + 1).flatMap(item => {
    const [reminder] = validateReminders([item]);
    const title = typeof item?.title === 'string' ? item.title.trim().slice(0, MAX_REMINDER_LABEL) : '';
    return reminder ? [{ ...reminder, title: title || 'Docash', agent: item.agent === true }] : [];
  });
}

export async function hasPlus(env: Env, email: string): Promise<boolean> {
  return Boolean(await env.DB.prepare('SELECT 1 FROM plus_access WHERE email = ? AND (expires_at IS NULL OR expires_at > ?)')
    .bind(email.toLowerCase(), Date.now()).first());
}

export async function savePush(request: Request, env: Env, session: Session): Promise<Response> {
  vapid(env);
  const body = await request.json().catch(() => null) as {
    subscription?: { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
    timeZone?: unknown; lastExpenseDay?: unknown; reminders?: unknown;
  } | null;
  const { endpoint, keys } = body?.subscription ?? {};
  if (!body || !validEndpoint(endpoint) || !validKey(keys?.p256dh, 65) || !validKey(keys?.auth, 16) || !validTimeZone(body.timeZone)) {
    throw new HttpError(400, 'invalid_subscription');
  }
  const lastDay = typeof body.lastExpenseDay === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.lastExpenseDay) ? body.lastExpenseDay : null;
  const plus = await hasPlus(env, session.email);
  const reminders = parsePushReminders(body.reminders).filter(item => plus || !item.agent);
  const count = await env.DB.prepare('SELECT COUNT(*) AS total FROM push_subscriptions WHERE user_id = ? AND endpoint <> ?')
    .bind(session.id, endpoint).first<{ total: number }>();
  if ((count?.total ?? 0) >= MAX_SUBSCRIPTIONS) {
    await env.DB.prepare('DELETE FROM push_subscriptions WHERE endpoint = (SELECT endpoint FROM push_subscriptions WHERE user_id = ? ORDER BY updated_at LIMIT 1)')
      .bind(session.id).run();
  }
  await env.DB.prepare(
    `INSERT INTO push_subscriptions (endpoint, user_id, session_hash, p256dh, auth, time_zone, reminders, last_expense_day, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(endpoint) DO UPDATE SET user_id=excluded.user_id, session_hash=excluded.session_hash, p256dh=excluded.p256dh,
       auth=excluded.auth, time_zone=excluded.time_zone, reminders=excluded.reminders, last_expense_day=excluded.last_expense_day, updated_at=excluded.updated_at`,
  ).bind(endpoint, session.id, session.tokenHash, keys.p256dh, keys.auth, body.timeZone, JSON.stringify(reminders), lastDay, Date.now()).run();
  return json({ ok: true, active: reminders.length });
}

export async function removePush(request: Request, env: Env, session: Session): Promise<Response> {
  const body = await request.json().catch(() => null) as { endpoint?: unknown } | null;
  if (typeof body?.endpoint !== 'string') throw new HttpError(400, 'invalid_subscription');
  await env.DB.prepare('DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = ?').bind(body.endpoint, session.id).run();
  return json({ ok: true });
}

const formatters = new Map<string, Intl.DateTimeFormat>();

export function localClock(now: number, timeZone: string) {
  // Una vez por zona: construir el formateador cuesta más que usarlo.
  let format = formatters.get(timeZone);
  if (!format) formatters.set(timeZone, format = new Intl.DateTimeFormat('en-US', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }));
  const parts = Object.fromEntries(format.formatToParts(now).map(part => [part.type, part.value]));
  return { day: dayNumberOf(Number(parts.year), Number(parts.month), Number(parts.day)), minutes: Number(parts.hour) * 60 + Number(parts.minute) };
}

export const isoDay = (day: number) => new Date(day * 86_400_000).toISOString().slice(0, 10);

/** Desfase de la zona (ms, con signo) en un instante de minuto exacto. */
const offsetAt = (instant: number, timeZone: string) => {
  const clock = localClock(instant, timeZone);
  return clock.day * 86_400_000 + clock.minutes * 60_000 - instant;
};

/** Avisos que tocan ahora. La clave evita repetirlos en la siguiente ejecución. */
export function duePushes(reminders: PushReminder[], now: number, timeZone: string, lastExpenseDay: string | null, sent: string[]) {
  const clock = localClock(now, timeZone);
  // Solo cerca de un cambio de horario hace falta comprobar si una hora existe ese día.
  const before = offsetAt((clock.day - 2) * 86_400_000, timeZone);
  const after = offsetAt((clock.day + 2) * 86_400_000, timeZone);
  const due: Array<{ key: string; title: string; body: string; agent: boolean }> = [];
  reminders.forEach((reminder, index) => {
    // Ayer también: un aviso de las 23:55 se envía pasada la medianoche.
    for (const day of [clock.day - 1, clock.day]) {
      // El 1-1-1970 fue jueves.
      if (!reminder.days.includes((day + 4) % 7)) continue;
      if (reminder.condition === 'no_expense' && lastExpenseDay === isoDay(day)) continue;
      for (const time of reminder.times) {
        const [hour, minute] = time.split(':').map(Number);
        // Política de horas ambiguas (igual en el teléfono): la que ese día no existe por el cambio
        // de horario no se envía y la que ocurre dos veces se envía la primera. No se retrasa a otra hora.
        const minutes = hour * 60 + minute;
        const late = (clock.day - day) * 1440 + clock.minutes - minutes;
        if (late < 0 || late >= WINDOW_MINUTES) continue;
        if (before !== after) {
          const wall = day * 86_400_000 + minutes * 60_000;
          const first = [wall - before, wall - after].find(at => {
            const there = localClock(at, timeZone);
            return there.day === day && there.minutes === minutes;
          });
          if (first === undefined || now < first || now - first >= WINDOW_MINUTES * 60_000) continue;
        }
        const key = `${isoDay(day)} ${index} ${time}`;
        if (!sent.includes(key)) {
          due.push({ key, title: reminder.title, body: messageFor(reminder.messages, day), agent: reminder.agent });
        }
      }
    }
  });
  return due;
}

interface Row { endpoint: string; p256dh: string; auth: string; time_zone: string; reminders: string; last_expense_day: string | null; sent: string; email: string }

export async function sendDuePushes(env: Env, now: number, fetcher: typeof fetch = fetch): Promise<void> {
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) return;
  const keys = vapid(env);
  const { results } = await env.DB.prepare(
    'SELECT p.*, u.email FROM push_subscriptions p JOIN users u ON u.id = p.user_id',
  ).all<Row>();
  let sends = 0;
  for (const row of results) {
    if (sends >= MAX_SENDS) { console.warn('push_limit_reached', results.length); break; }
    try {
      const sent = JSON.parse(row.sent) as string[];
      let due = duePushes(JSON.parse(row.reminders), now, row.time_zone, row.last_expense_day, sent);
      if (due.some(item => item.agent) && !await hasPlus(env, row.email)) due = due.filter(item => !item.agent);
      for (const item of due.slice(0, MAX_SENDS - sends)) {
        // Se marca antes de enviar: es preferible perder un aviso a repetirlo.
        sent.push(item.key);
        await env.DB.prepare('UPDATE push_subscriptions SET sent = ? WHERE endpoint = ?').bind(JSON.stringify(sent.slice(-60)), row.endpoint).run();
        sends++;
        const status = await sendPush(row, JSON.stringify({ title: item.title, body: item.body, agent: item.agent }), keys, fetcher, now);
        if (status === 404 || status === 410) {
          await env.DB.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').bind(row.endpoint).run();
          break;
        }
        if (status >= 300) console.warn('push_failed', status);
      }
    } catch (error) {
      // Una suscripción dañada no detiene a las demás.
      console.warn('push_failed', error instanceof Error ? error.name : 'unknown');
    }
  }
}
