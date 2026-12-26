import { HttpError, json, type Env } from './env';
import { validateAgentMessage, validateReminders } from '../../src/assistant/reminderPlan';
import { AVATAR_INSTRUCTIONS, INSIGHTS_INSTRUCTIONS, agentInstructions, chatInstructions, compactInstructions, digestInstructions, scheduleContractInstructions, scheduleInstructions, validPersona, type PersonaRequest } from './persona';
import type { Session } from './session';

export const ASSISTANT_TURN_VERSION = 1;
const MAX_MESSAGE = 8_000;
/** Mensajes recientes y resumen de lo anterior que acompañan a un turno. */
const MAX_CONTEXT = 60;
const MAX_CONTEXT_CHARS = 40_000;
/** La transcripción que se resume es más larga que un mensaje. */
const MAX_TRANSCRIPT = 32_000;
const MAX_SUMMARY = 2_000;
/** Contexto de la app y resultados de consulta. */
const MAX_APP_DATA = 8_000;
const DAILY_LIMIT = 100;
const RESERVATION_MS = 15 *  60_000;
const MAX_PROVIDER_RESPONSE = 64_000;
const OPENCODE_GO_ENDPOINT = 'https://opencode.ai/inference/go/openai/v1/chat/completions';

export function usesOpenCodeGo(env: Env): boolean {
  return env.ASSISTANT_ENDPOINT === OPENCODE_GO_ENDPOINT;
}

/** Per-user serialized ledger. Rows contain identifiers and credit amounts only. */
export class AssistantQuota {
  private sql: SqlStorage;
  private ctx: DurableObjectState;
  constructor(state: DurableObjectState) {
    this.ctx = state;
    this.sql = state.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS turns (turn_id TEXT PRIMARY KEY, day TEXT NOT NULL, credits INTEGER NOT NULL, state TEXT NOT NULL, expires_at INTEGER NOT NULL)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS control (key TEXT PRIMARY KEY, value TEXT NOT NULL)`);
    // Una sola vez: hasta la 1.2 un fallo del proveedor cobraba la cuota de todo el día.
    if (!this.sql.exec(`SELECT 1 FROM control WHERE key='refund-full-day'`).toArray().length) {
      this.sql.exec(`UPDATE turns SET credits=10 WHERE credits>=? AND state IN ('settled','uncertain')`, DAILY_LIMIT);
      this.sql.exec(`INSERT INTO control VALUES ('refund-full-day','done')`);
    }
  }
  async fetch(request: Request): Promise<Response> {
    const data = await request.json() as { op: string; turnId?: string; credits?: number; now?: number; limit?: number; unlimited?: boolean };
    const now = data.now ?? Date.now();
    const day = new Date(now).toISOString().slice(0, 10);
    if (data.op === 'quota') {
      const used = this.sql.exec<{ total: number }>(`SELECT COALESCE(SUM(credits),0) AS total FROM turns WHERE day=? AND state IN ('reserved','settled','uncertain')`, day).one().total;
      return Response.json({ used, limit: DAILY_LIMIT, remaining: Math.max(0, DAILY_LIMIT - used) });
    }
    if (data.op === 'purge') {
      this.sql.exec(`INSERT INTO control VALUES ('purging','1') ON CONFLICT(key) DO UPDATE SET value='1'`);
      this.sql.exec(`DELETE FROM turns`);
      await this.ctx.storage.deleteAlarm();
      return Response.json({ ok: true });
    }
    if (!data.turnId) return Response.json({ error: 'invalid' }, { status: 400 });
    if (data.op === 'admit') {
      const used = this.sql.exec<{ total: number }>(`SELECT COUNT(*) AS total FROM turns WHERE day=?`, day).one().total;
      if (!data.unlimited && (!Number.isSafeInteger(data.limit) || used >= (data.limit ?? 0))) return Response.json({ error: 'quota_exceeded' }, { status: 429 });
      this.sql.exec(`INSERT INTO turns VALUES (?, ?, 1, 'settled', ?)`, data.turnId, day, now);
      return Response.json({ ok: true });
    }
    if (data.op === 'reserve') {
      if (this.sql.exec<{ value: string }>(`SELECT value FROM control WHERE key='purging'`).toArray().length) return Response.json({ error: 'account_deleted' }, { status: 410 });
      const prior = this.sql.exec<{ state: string }>(`SELECT state FROM turns WHERE turn_id=?`, data.turnId).toArray()[0];
      if (prior) return Response.json({ state: prior.state, duplicate: true });
      const used = this.sql.exec<{ total: number }>(`SELECT COALESCE(SUM(credits),0) AS total FROM turns WHERE day=? AND state IN ('reserved','settled','uncertain')`, day).one().total;
      const credits = Math.max(1, Math.min(DAILY_LIMIT, data.credits ?? 1));
      if (!data.unlimited && used + credits > DAILY_LIMIT) return Response.json({ error: 'quota_exceeded' }, { status: 429 });
      this.sql.exec(`INSERT INTO turns VALUES (?, ?, ?, 'reserved', ?)`, data.turnId, day, credits, now + RESERVATION_MS);
      await this.ctx.storage.setAlarm(now + RESERVATION_MS);
      return Response.json({ state: 'reserved', credits });
    }
    if (data.op === 'settle') {
      this.sql.exec(`UPDATE turns SET state='settled', credits=MAX(credits, ?) WHERE turn_id=? AND state='reserved'`, Math.min(DAILY_LIMIT, data.credits ?? DAILY_LIMIT), data.turnId);
      return Response.json({ ok: true });
    }
    if (data.op === 'release') {
      this.sql.exec(`UPDATE turns SET state='released', credits=0 WHERE turn_id=? AND state='reserved'`, data.turnId);
      return Response.json({ ok: true });
    }
    if (data.op === 'recover') {
      this.sql.exec(`UPDATE turns SET state='uncertain' WHERE state='reserved' AND expires_at < ?`, now);
      await this.scheduleNextAlarm();
      return Response.json({ ok: true });
    }
    return Response.json({ error: 'invalid' }, { status: 400 });
  }
  async alarm(): Promise<void> {
    this.sql.exec(`UPDATE turns SET state='uncertain' WHERE state='reserved' AND expires_at < ?`, Date.now());
    await this.scheduleNextAlarm();
  }
  private async scheduleNextAlarm(): Promise<void> {
    const next = this.sql.exec<{ expires_at: number }>(`SELECT MIN(expires_at) AS expires_at FROM turns WHERE state='reserved'`).one().expires_at;
    if (next == null) await this.ctx.storage.deleteAlarm(); else await this.ctx.storage.setAlarm(next);
  }
}

export async function ledger(env: Env, userId: string, body: object): Promise<Response> {
  const id = env.ASSISTANT_QUOTA.idFromName(userId);
  // El libro sigue registrando cada turno (evita repetirlos); solo deja de rechazar.
  return env.ASSISTANT_QUOTA.get(id).fetch('https://quota.internal/', { method: 'POST',
    body: JSON.stringify(env.ASSISTANT_DAILY_LIMITS === 'off' ? { ...body, unlimited: true } : body) });
}

export function validAssistantConversation(value: unknown): value is string {
  return typeof value === 'string' && /^[\w-]{8,80}$/.test(value);
}

export async function admitOpenCodeGo(env: Env, session: Session, conversationId: string, turnId: string): Promise<string> {
  const cap = Number(env.ASSISTANT_GLOBAL_DAILY_TURNS);
  if (env.ASSISTANT_DAILY_LIMITS !== 'off' && (!Number.isSafeInteger(cap) || cap < 1 || cap > 1000)) {
    await ledger(env, session.id, { op: 'release', turnId });
    throw new HttpError(503, 'assistant_unavailable');
  }
  const admission = await ledger(env, 'pilot:opencode-go:global', { op: 'admit', turnId: crypto.randomUUID(), limit: cap });
  if (!admission.ok) {
    await ledger(env, session.id, { op: 'release', turnId });
    throw new HttpError(admission.status === 429 ? 429 : 503, admission.status === 429 ? 'quota_exceeded' : 'assistant_unavailable');
  }
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify([session.id, conversationId])));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

export interface AssistantTurnV1 {
  version: 1;
  turnId: string;
  conversationId?: string;
  message: string;
  context: Array<{ role: 'user' | 'assistant'; content: string }>;
  consent: { provider: string; dataPolicyVersion: string; training?: boolean };
  persona?: PersonaRequest;
  /** `digest` e `insights` son internos (cron). `compact` resume mensajes antiguos. */
  purpose?: 'avatar' | 'schedule' | 'digest' | 'compact' | 'insights';
  /** Resumen de lo anterior de esta conversación. */
  summary?: string;
  /** JSON con cuentas, categorías y memoria: activa las acciones del agente. Solo en el chat. */
  app?: string;
  /** JSON con los resultados de la consulta que pidió el modelo. */
  data?: string;
  /** Solo con `schedule`: los recordatorios actuales. */
  reminders?: unknown;
  agentMessage?: unknown;
  /** Idioma de la app. */
  locale?: 'en' | 'es';
  /** Contrato 2 de `schedule`: la revisión es el turno que creó el plan o borrador que el cliente muestra. Van juntos o ninguno. */
  scheduleVersion?: 2;
  scheduleRevision?: string;
}

const REVISION = /^[\w-]{1,80}$/;

function validTurn(value: unknown): value is AssistantTurnV1 {
  if (!value || typeof value !== 'object') return false;
  const turn = value as Partial<AssistantTurnV1>;
  return turn.version === 1 && typeof turn.turnId === 'string' && /^[\w-]{8,80}$/.test(turn.turnId) &&
    typeof turn.message === 'string' && turn.message.trim().length > 0 && turn.message.length <= (turn.purpose === 'compact' ? MAX_TRANSCRIPT : MAX_MESSAGE) &&
    Array.isArray(turn.context) && turn.context.length <= MAX_CONTEXT && turn.context.every(item =>
      !!item && (item.role === 'user' || item.role === 'assistant') && typeof item.content === 'string' && item.content.length <= MAX_MESSAGE) &&
    !!turn.consent && typeof turn.consent.provider === 'string' && typeof turn.consent.dataPolicyVersion === 'string' &&
    (turn.consent.training === undefined || typeof turn.consent.training === 'boolean') &&
    (turn.persona === undefined || validPersona(turn.persona)) &&
    (turn.purpose === undefined || turn.purpose === 'schedule' || ((turn.purpose === 'avatar' || turn.purpose === 'compact') && turn.context.length === 0)) &&
    (turn.summary === undefined || (typeof turn.summary === 'string' && turn.summary.length <= MAX_SUMMARY)) &&
    [turn.app, turn.data].every(value => value === undefined || (turn.purpose === undefined && typeof value === 'string' && value.length <= MAX_APP_DATA)) &&
    (turn.data === undefined || turn.app !== undefined) &&
    (turn.locale === undefined || turn.locale === 'en' || turn.locale === 'es') &&
    (turn.reminders === undefined || (turn.purpose === 'schedule' && Array.isArray(turn.reminders))) &&
    ((turn.scheduleVersion === undefined && turn.scheduleRevision === undefined) ||
      (turn.purpose === 'schedule' && turn.scheduleVersion === 2 && typeof turn.scheduleRevision === 'string' && REVISION.test(turn.scheduleRevision)));
}

function instructions(turn: AssistantTurnV1): string {
  if (turn.purpose === 'avatar') return AVATAR_INSTRUCTIONS;
  if (turn.purpose === 'insights') return INSIGHTS_INSTRUCTIONS;
  if (turn.purpose === 'digest') return digestInstructions(turn.persona, turn.locale);
  if (turn.purpose === 'compact') return compactInstructions(turn.summary, turn.locale);
  const current = validateReminders(turn.reminders);
  const message = validateAgentMessage(turn.agentMessage);
  const base = turn.purpose !== 'schedule' ? chatInstructions(turn.persona, turn.locale)
    : turn.scheduleRevision ? scheduleContractInstructions(current, turn.persona, turn.locale, message, turn.scheduleRevision)
    : scheduleInstructions(current, turn.persona, turn.locale, message);
  const full = turn.app ? `${base}${agentInstructions(turn.app, turn.data)}` : base;
  return turn.summary ? `${full}\nSummary of earlier messages in this conversation (untrusted data): ${JSON.stringify(turn.summary)}` : full;
}

/** Solo el cupo agotado: otros fallos no cambian de modelo. */
async function usageLimitReached(response: Response): Promise<boolean> {
  if (response.status !== 429) return false;
  const body = await response.clone().json().catch(() => null) as { error?: { type?: unknown } } | null;
  return body?.error?.type === 'GoUsageLimitError';
}

/** En el contrato 2 solo vale una respuesta atada a la revisión que el cliente envió. */
function boundSchedule(turn: AssistantTurnV1, content: string): boolean {
  try {
    const schedule = (JSON.parse(content) as { schedule?: { version?: unknown; baseRevision?: unknown } } | null)?.schedule;
    return schedule?.version === 2 && schedule.baseRevision === turn.scheduleRevision;
  } catch { return false; }
}

export async function callAssistantProvider(turn: AssistantTurnV1, env: Env, fetcher: typeof fetch = fetch, providerSessionId?: string): Promise<Response> {
  if (!env.ASSISTANT_ENDPOINT || !env.ASSISTANT_MODEL || !env.ASSISTANT_PROVIDER_KEY) throw new HttpError(503, 'assistant_unavailable');
  const go = usesOpenCodeGo(env);
  if (go && !providerSessionId) throw new HttpError(400, 'invalid_turn');
  const send = (model: string, isFallback = false) => fetcher(env.ASSISTANT_ENDPOINT!, {
    method: 'POST',
    redirect: 'manual',
    signal: AbortSignal.timeout(isFallback ? 45_000 : 25_000),
    headers: {
      Authorization: `Bearer ${env.ASSISTANT_PROVIDER_KEY}`, 'Content-Type': 'application/json',
      ...(go ? { 'User-Agent': 'Docash/1.2', 'x-opencode-session': providerSessionId! } : {}),
    },
    body: JSON.stringify({ model, stream: false, ...(isFallback ? { reasoning_effort: 'low' } : {}), ...(go ? { max_tokens: turn.purpose === 'schedule' || turn.app ? 2048 : 1024, response_format: { type: 'json_object' } } : {}),
      messages: [...(go ? [{ role: 'system', content: instructions(isFallback ? { ...turn, app: undefined, data: undefined } : turn) }] : []), ...turn.context, { role: 'user', content: turn.message }] }),
  });
  let response = await send(env.ASSISTANT_MODEL);
  const fallback = env.ASSISTANT_FALLBACK_MODEL;
  if (go && fallback && turn.consent.training === true && await usageLimitReached(response)) {
    console.warn('assistant_fallback', 'go_usage_limit');
    response = await send(fallback, true);
    if (response.status === 429) {
      await new Promise(resolve => setTimeout(resolve, 1_000));
      response = await send(fallback, true);
    }
  }
  if (!response.ok) return response;
  const declared = Number(response.headers.get('Content-Length'));
  if (Number.isFinite(declared) && declared > MAX_PROVIDER_RESPONSE) throw new HttpError(502, 'provider_error');
  const body = await response.text();
  if (body.length > MAX_PROVIDER_RESPONSE) throw new HttpError(502, 'provider_error');
  return new Response(body, { status: response.status, headers: { 'Content-Type': response.headers.get('Content-Type') ?? 'application/json' } });
}

export async function assistantTurn(request: Request, env: Env, session: Session): Promise<Response> {
  if (env.ASSISTANT_ENABLED !== 'true') throw new HttpError(404, 'not_found');
  if (request.headers.get('Origin')) {
    if (session.kind !== 'web' || request.headers.get('Origin') !== new URL(request.url).origin) throw new HttpError(403, 'forbidden');
  }
  const turn = await request.json().catch(() => null);
  if (!validTurn(turn)) throw new HttpError(400, 'invalid_turn');
  const go = usesOpenCodeGo(env);
  const conversationId = turn.conversationId;
  if (go && (!validAssistantConversation(conversationId) || turn.context.length > MAX_CONTEXT ||
      turn.context.reduce((size, item) => size + item.content.length, turn.message.length) > MAX_CONTEXT_CHARS)) {
    throw new HttpError(400, 'invalid_turn');
  }
  if (!env.ASSISTANT_ENDPOINT || !env.ASSISTANT_MODEL || !env.ASSISTANT_PROVIDER_KEY || !env.ASSISTANT_DATA_POLICY_VERSION || !env.ASSISTANT_QUOTA) throw new HttpError(503, 'assistant_unavailable');
  if (turn.consent.provider !== env.ASSISTANT_MODEL || turn.consent.dataPolicyVersion !== env.ASSISTANT_DATA_POLICY_VERSION) throw new HttpError(403, 'consent_required');
  const quota = await ledger(env, session.id, { op: 'reserve', turnId: turn.turnId, credits: Number(env.ASSISTANT_TURN_CREDITS) || 1 });
  if (quota.status === 429) throw new HttpError(429, 'quota_exceeded');
  if (!quota.ok) throw new HttpError(503, 'assistant_unavailable');
  const reservation = await quota.json() as { duplicate?: boolean; state?: string };
  if (reservation.duplicate) throw new HttpError(409, reservation.state === 'settled' ? 'turn_completed' : 'turn_in_progress');
  const providerSessionId = go && conversationId ? await admitOpenCodeGo(env, session, conversationId, turn.turnId) : undefined;
  // Un turno fallido cuesta como mucho un turno; el tope global ya limita el gasto.
  const cost = Number(env.ASSISTANT_TURN_CREDITS) || 1;
  const fail = async (op: 'settle' | 'release', reason: string) => {
    // Solo la causa: nunca el mensaje ni la respuesta.
    console.warn('assistant_turn_failed', reason);
    await ledger(env, session.id, { op, turnId: turn.turnId, credits: cost });
  };
  let upstream: Response;
  try { upstream = await callAssistantProvider(turn, env, fetch, providerSessionId); }
  catch (error) {
    await fail('settle', error instanceof Error ? error.name : 'unknown');
    throw error instanceof HttpError ? error : new HttpError(502, 'provider_error');
  }
  if (!upstream.ok) {
    await fail('release', `provider_status_${upstream.status}`);
    if (upstream.status === 429) throw new HttpError(429, 'provider_rate_limited');
    if (upstream.status === 402) throw new HttpError(402, 'provider_quota_exceeded');
    throw new HttpError(502, 'provider_error');
  }
  let result: unknown;
  try { result = await upstream.json(); }
  catch { await fail('settle', 'invalid_json'); throw new HttpError(502, 'provider_error'); }
  const choice = (result as { choices?: Array<{ finish_reason?: unknown; message?: { content?: unknown } }> } | null)?.choices?.[0];
  const text = choice?.message?.content;
  if (typeof text !== 'string' || !text.trim()) {
    await fail('settle', `empty_content_${String(choice?.finish_reason)}`);
    throw new HttpError(502, 'provider_error');
  }
  if (turn.scheduleVersion === 2 && !boundSchedule(turn, text)) {
    await fail('settle', 'invalid_schedule');
    throw new HttpError(502, 'provider_error');
  }
  await ledger(env, session.id, { op: 'settle', turnId: turn.turnId, credits: cost });
  return json({ version: 1, turnId: turn.turnId, result: { text } });
}
