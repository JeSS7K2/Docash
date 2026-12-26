/** Conversaciones, memoria y valoraciones del agente en la base de datos (se sincronizan y respaldan). */
import { Q, type Database, type Model } from '@nozbe/watermelondb';
import type { Clause } from '@nozbe/watermelondb/QueryDescription';
import randomId from '@nozbe/watermelondb/utils/common/randomId';
import { redactSecrets } from './redact';
import type { AssistantThread, ChatMessage } from './threadStorage';

/** Cada fila de la nube admite 4.000 bytes: con esto cabe aunque todo sean caracteres de 3 bytes. */
const PART = 900;

type Raw = Record<string, unknown>;
const raw = (record: Model) => record._raw as unknown as Raw;
const rows = (db: Database, table: string, ...where: Clause[]) =>
  db.get(table).query(...where).fetch();

/** Crea o actualiza solo lo que cambió; devuelve la operación o nada. */
function upsert(db: Database, table: string, current: Model | undefined, id: string, values: Raw): Model | null {
  if (!current) return db.get(table).prepareCreateFromDirtyRaw({ id, ...values });
  const changed = Object.keys(values).filter(key => key !== 'created_at' && (raw(current)[key] ?? null) !== (values[key] ?? null));
  if (!changed.length) return null;
  return current.prepareUpdate(record => { for (const key of changed) record._setRaw(key as never, values[key] as never); });
}

const split = (text: string): string[] =>
  Array.from({ length: Math.max(1, Math.ceil(text.length / PART)) }, (_, index) => text.slice(index * PART, (index + 1) * PART));

export async function persistThread(db: Database, profile: string, thread: AssistantThread, termsVersion?: string): Promise<void> {
  await db.write(async () => {
    const [threads, stored] = await Promise.all([
      rows(db, 'chat_threads', Q.where('id', thread.id)),
      rows(db, 'chat_messages', Q.where('thread_id', thread.id)),
    ]);
    const now = Date.now();
    const byId = new Map(stored.map(record => [record.id, record]));
    const operations: (Model | null)[] = [];
    let added = false;
    thread.messages.forEach((message, index) => {
      const { id = `${thread.id}-${index}`, role, content, ...data } = message;
      // Texto y datos de la tarjeta se parten en filas: ninguno puede perderse por tamaño.
      const text = split(redactSecrets(content));
      const extra = Object.keys(data).length ? split(JSON.stringify(data)) : [];
      const parts = [...text.map(part => [part, '']), ...extra.map(part => ['', part])];
      // Si ahora ocupa menos, las filas sobrantes se vacían.
      for (let at = parts.length; byId.has(`${id}.${at}`); at++) parts.push(['', '']);
      // La posición solo se fija al crear: recortar mensajes antiguos no reescribe el resto.
      const first = byId.get(id);
      const base = first ? Number(raw(first).position) : now + index;
      parts.forEach(([part, json], at) => {
        const rowId = at ? `${id}.${at}` : id;
        const current = byId.get(rowId);
        added ||= !first;
        operations.push(upsert(db, 'chat_messages', current, rowId, {
          thread_id: thread.id, position: current ? raw(current).position : base + at / 1000,
          role, content: part, data_json: json, created_at: now,
        }));
      });
    });
    const saved = threads[0];
    const values = {
      profile, title: redactSecrets(thread.title).slice(0, 80), purpose: thread.purpose ?? '',
      summary: redactSecrets(thread.summary ?? '').slice(0, PART),
      terms_version: termsVersion ?? (saved ? raw(saved).terms_version : ''),
      created_at: now, updated_at: added || !saved ? now : raw(saved).updated_at,
    };
    operations.push(upsert(db, 'chat_threads', saved, thread.id, values));
    const changes = operations.filter((item): item is Model => !!item);
    if (changes.length) await db.batch(changes);
  });
}

export async function loadThreads(db: Database, profile: string, limit = 20): Promise<AssistantThread[]> {
  const threads = await rows(db, 'chat_threads', Q.where('profile', profile), Q.sortBy('updated_at', Q.desc), Q.take(limit));
  return Promise.all(threads.map(async thread => {
    const stored = await rows(db, 'chat_messages', Q.where('thread_id', thread.id), Q.sortBy('position', Q.asc));
    const joined = new Map<string, { role: ChatMessage['role']; content: string; data: string }>();
    for (const record of stored) {
      const { role, content, data_json } = raw(record) as { role: ChatMessage['role']; content: string; data_json?: string };
      const [id] = record.id.split('.');
      const message = joined.get(id) ?? { role, content: '', data: '' };
      message.content += content;
      message.data += data_json ?? '';
      joined.set(id, message);
    }
    const messages: ChatMessage[] = [...joined].map(([id, { role, content, data }]) => {
      let extra = {};
      try { extra = data ? JSON.parse(data) : {}; } catch { /* Sin datos extra. */ }
      return { ...extra, id, role, content };
    });
    const { title, purpose, summary } = raw(thread) as { title: string; purpose?: string; summary?: string };
    return { id: thread.id, title, messages, ...(purpose === 'schedule' ? { purpose: 'schedule' as const } : {}), ...(summary ? { summary } : {}) };
  }));
}

export async function removeThread(db: Database, id: string): Promise<void> {
  await db.write(async () => {
    const found = [
      ...await rows(db, 'chat_threads', Q.where('id', id)),
      ...await rows(db, 'chat_messages', Q.where('thread_id', id)),
      ...await rows(db, 'agent_feedback', Q.where('thread_id', id)),
    ];
    if (found.length) await db.batch(found.map(record => record.prepareMarkAsDeleted()));
  });
}

export const newMessageId = (): string => randomId();

export type Rating = 'up' | 'down';

export async function readRatings(db: Database, threadId: string): Promise<Record<string, Rating>> {
  const found = await rows(db, 'agent_feedback', Q.where('thread_id', threadId));
  return Object.fromEntries(found.map(record => [raw(record).message_id as string, raw(record).rating as Rating]));
}

/** Una valoración por respuesta; `null` la quita. */
export async function saveRating(db: Database, input: {
  profile: string; threadId: string; messageId: string; rating: Rating | null; reason?: string; model?: string; termsVersion?: string;
}): Promise<void> {
  await db.write(async () => {
    const [current] = await rows(db, 'agent_feedback', Q.where('message_id', input.messageId));
    if (!input.rating) {
      if (current) await current.markAsDeleted();
      return;
    }
    const operation = upsert(db, 'agent_feedback', current, randomId(), {
      profile: input.profile, thread_id: input.threadId, message_id: input.messageId, rating: input.rating,
      reason: redactSecrets(input.reason ?? '').slice(0, 300), model: input.model ?? '',
      terms_version: input.termsVersion ?? '', created_at: Date.now(),
    });
    if (operation) await db.batch(operation);
  });
}

/** Al apagar la IA, sus conversaciones dejan de entrar en el análisis. */
export async function withdrawTerms(db: Database, profile: string): Promise<void> {
  await db.write(async () => {
    const threads = await rows(db, 'chat_threads', Q.where('profile', profile), Q.where('terms_version', Q.notEq('')));
    if (threads.length) {
      await db.batch(threads.map(thread => thread.prepareUpdate(record => { record._setRaw('terms_version' as never, '' as never); })));
    }
  });
}
