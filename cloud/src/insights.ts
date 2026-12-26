/**
 * Una vez por semana resume las conversaciones y valoraciones de quienes aceptaron los términos,
 * para mejorar las instrucciones del asistente. Se censura antes de enviar y otra vez al recibir;
 * solo se guardan patrones, nunca quién dijo qué. Nunca va al modelo de respaldo.
 */
import { redactForAnalysis } from '../../src/assistant/redact';
import { admitOpenCodeGo, callAssistantProvider, usesOpenCodeGo } from './assistant';
import { DAY, type Env } from './env';
import type { Session } from './session';

const INTERVAL = 7 * DAY;
const MAX_MESSAGES = 400;
/** Ningún usuario pesa más que los demás en la muestra. */
const PER_USER = 40;
const MAX_TRANSCRIPT = 30_000;
const MAX_INSIGHT = 4_000;

interface Line { thread: string; role: string; content: string; rating: string | null }

export async function summarizeConversations(env: Env, now: number, fetcher: typeof fetch = fetch): Promise<void> {
  if (env.ASSISTANT_ENABLED !== 'true') return;
  const last = await env.DB.prepare('SELECT MAX(created_at) AS at FROM agent_insights').first<{ at: number | null }>();
  if (last?.at && now - last.at < INTERVAL - DAY / 2) return;
  const since = last?.at ?? now - INTERVAL;
  const { results } = await env.DB.prepare(
    `SELECT thread, role, content, rating FROM (
       SELECT m.user_id, json_extract(m.data, '$.thread_id') AS thread, json_extract(m.data, '$.role') AS role,
         json_extract(m.data, '$.content') AS content, json_extract(f.data, '$.rating') AS rating,
         json_extract(m.data, '$.position') AS position,
         ROW_NUMBER() OVER (PARTITION BY m.user_id ORDER BY json_extract(m.data, '$.position') DESC) AS n
       FROM records m
       JOIN records t ON t.user_id = m.user_id AND t.tbl = 'chat_threads' AND t.id = json_extract(m.data, '$.thread_id') AND t.deleted = 0
       LEFT JOIN records f ON f.user_id = m.user_id AND f.tbl = 'agent_feedback' AND f.deleted = 0 AND json_extract(f.data, '$.message_id') = m.id
       WHERE m.tbl = 'chat_messages' AND m.deleted = 0 AND json_extract(m.data, '$.created_at') > ?1
         AND COALESCE(json_extract(t.data, '$.terms_version'), '') <> ''
     ) WHERE n <= ${PER_USER} ORDER BY user_id, thread, position LIMIT ${MAX_MESSAGES}`,
  ).bind(since).all<Line>();
  if (!results.length) return;

  // Los hilos van numerados: el modelo no recibe identificadores.
  const threads = new Map<string, number>();
  let transcript = '';
  let good = 0;
  let bad = 0;
  for (const line of results) {
    if (!threads.has(line.thread)) threads.set(line.thread, threads.size + 1);
    if (line.rating === 'up') good++;
    if (line.rating === 'down') bad++;
    const rated = line.rating === 'up' ? ' [rated good]' : line.rating === 'down' ? ' [rated bad]' : '';
    const next = `#${threads.get(line.thread)} ${line.role}${rated}: ${redactForAnalysis(String(line.content)).slice(0, 600)}\n`;
    if (transcript.length + next.length > MAX_TRANSCRIPT) break;
    transcript += next;
  }

  const turnId = crypto.randomUUID();
  const turn = {
    version: 1 as const, turnId, conversationId: 'agent-insights', context: [], purpose: 'insights' as const, message: transcript,
    consent: { provider: env.ASSISTANT_MODEL!, dataPolicyVersion: env.ASSISTANT_DATA_POLICY_VERSION!, training: false },
  };
  try {
    const sessionId = usesOpenCodeGo(env) ? await admitOpenCodeGo(env, { id: 'insights' } as Session, turn.conversationId, turnId) : undefined;
    const response = await callAssistantProvider(turn, env, fetcher, sessionId);
    if (!response.ok) { console.warn('insights_failed', response.status); return; }
    const reply = await response.json() as { choices?: Array<{ message?: { content?: unknown } }> };
    const text = (JSON.parse(String(reply.choices?.[0]?.message?.content)) as { text?: unknown }).text;
    if (typeof text !== 'string' || !text.trim()) { console.warn('insights_failed', 'empty'); return; }
    await env.DB.prepare('INSERT INTO agent_insights (created_at, conversations, good, bad, text) VALUES (?, ?, ?, ?, ?)')
      .bind(now, threads.size, good, bad, redactForAnalysis(text.trim()).slice(0, MAX_INSIGHT)).run();
  } catch (error) {
    // Solo la causa; nunca el contenido.
    console.warn('insights_failed', error instanceof Error ? error.name : 'unknown');
  }
}
