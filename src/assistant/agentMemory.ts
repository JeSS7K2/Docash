/** Memoria del agente: datos que la persona contó. Apagada hasta que la activa; siempre visible y editable. */
import { Q, type Database, type Model } from '@nozbe/watermelondb';
import randomId from '@nozbe/watermelondb/utils/common/randomId';
import { redactSecrets } from './redact';

export const MAX_MEMORIES = 40;
export const MAX_MEMORY_CHARS = 240;
const MAX_MEMORY_OPS = 3;

export interface Memory {
  id: string;
  text: string;
  createdAt: number;
  updatedAt: number;
  expiresAt?: number;
}
export interface MemoryChange {
  kind: 'saved' | 'updated' | 'forgotten';
  text: string;
  undo: () => Promise<void>;
}

type Raw = { id: string; profile: string; text: string; expires_at?: number | null; created_at: number; updated_at: number };
const raw = (record: Model) => record._raw as unknown as Raw;
const stored = (db: Database, profile: string) =>
  db.get('agent_memories').query(Q.where('profile', profile), Q.sortBy('created_at', Q.asc)).fetch();

export async function listMemories(db: Database, profile: string, now = Date.now()): Promise<Memory[]> {
  return (await stored(db, profile)).map(record => {
    const row = raw(record);
    return { id: record.id, text: row.text, createdAt: row.created_at, updatedAt: row.updated_at, ...(row.expires_at ? { expiresAt: row.expires_at } : {}) };
  }).filter(item => !item.expiresAt || item.expiresAt > now);
}

/** Un dato con contraseñas, tarjetas o documentos no se guarda, ni censurado. */
function clean(text: unknown): string | null {
  if (typeof text !== 'string') return null;
  const value = text.trim();
  return value && value.length <= MAX_MEMORY_CHARS && redactSecrets(value) === value ? value : null;
}

async function create(db: Database, profile: string, id: string, text: string, createdAt: number, expiresAt?: number): Promise<void> {
  await db.write(async () => {
    await db.batch(db.get('agent_memories').prepareCreateFromDirtyRaw({
      id, profile, text, expires_at: expiresAt ?? null, created_at: createdAt, updated_at: Date.now(),
    }));
  });
}

export async function updateMemory(db: Database, id: string, text: string): Promise<boolean> {
  const value = clean(text);
  if (!value) return false;
  await db.write(async () => {
    const record = await db.get('agent_memories').find(id);
    await record.update(row => {
      row._setRaw('text' as never, value as never);
      row._setRaw('updated_at' as never, Date.now() as never);
    });
  });
  return true;
}

export async function forgetMemory(db: Database, id: string): Promise<void> {
  await db.write(async () => {
    const [record] = await db.get('agent_memories').query(Q.where('id', id)).fetch();
    if (record) await record.markAsDeleted();
  });
}

export async function forgetAllMemories(db: Database, profile: string): Promise<void> {
  await db.write(async () => {
    const records = await stored(db, profile);
    if (records.length) await db.batch(records.map(record => record.prepareMarkAsDeleted()));
  });
}

/** Lo que la IA pide recordar o cambiar en este turno. Lo inválido se ignora en silencio. */
export async function applyMemoryOps(db: Database, profile: string, ops: unknown): Promise<MemoryChange[]> {
  if (!Array.isArray(ops)) return [];
  const changes: MemoryChange[] = [];
  for (const op of ops.slice(0, MAX_MEMORY_OPS)) {
    if (!op || typeof op !== 'object') continue;
    const { op: kind, id, text, until } = op as Record<string, unknown>;
    const current = await listMemories(db, profile);
    const found = typeof id === 'string' ? current.find(item => item.id === id) : undefined;
    const value = clean(text);
    if (kind === 'add' && value) {
      if (current.length >= MAX_MEMORIES || current.some(item => item.text.toLowerCase() === value.toLowerCase())) continue;
      const expires = typeof until === 'string' ? Date.parse(`${until}T23:59:59`) : NaN;
      const newId = randomId();
      await create(db, profile, newId, value, Date.now(), Number.isFinite(expires) ? expires : undefined);
      changes.push({ kind: 'saved', text: value, undo: () => forgetMemory(db, newId) });
    } else if (kind === 'update' && found && value && value !== found.text) {
      await updateMemory(db, found.id, value);
      changes.push({ kind: 'updated', text: value, undo: async () => { await updateMemory(db, found.id, found.text); } });
    } else if (kind === 'forget' && found) {
      await forgetMemory(db, found.id);
      // Id nuevo: el borrado anterior ya puede estar sincronizándose.
      changes.push({ kind: 'forgotten', text: found.text, undo: () => create(db, profile, randomId(), found.text, found.createdAt, found.expiresAt) });
    }
  }
  return changes;
}
