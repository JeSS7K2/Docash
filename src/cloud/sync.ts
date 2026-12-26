import type { Database } from '@nozbe/watermelondb';
import type { DirtyRaw } from '@nozbe/watermelondb/RawRecord';
import { synchronize } from '@nozbe/watermelondb/sync';
import { getLastPulledAt, setLastPulledAt } from '@nozbe/watermelondb/sync/impl';
import randomId from '@nozbe/watermelondb/utils/common/randomId';
import { plainRow } from '../db/records';
import { CloudError } from './api';
import { asNew, prepareIncoming, repairAfterSync, resolveRow, type ChangeSet } from './merge';

/** Petición a la API; en las pruebas es un servidor de mentira. */
export type Transport = <T>(path: string, init?: { method?: string; body?: string }) => Promise<T>;

type PulledRow = [seq: number, table: string, id: string, deleted: 0 | 1, data: Record<string, unknown>];
interface Page { head: number; page: number; rows: PulledRow[] }

const LINKED_USER = 'docash_cloud_user';
const LAST_PULLED = '__watermelon_last_pulled_at';
const MAX_CHUNK_CHARS = 400_000;
const MAX_ATTEMPTS = 5;
const LOCAL_ONLY_TABLES = new Set(['assistant_executions']);

export const linkedUser = (db: Database) => db.adapter.getLocal(LINKED_USER);
export const forgetLinkedUser = (db: Database) => db.adapter.removeLocal(LINKED_USER);

/**
 * Prepara la base para una cuenta con la que nunca se ha sincronizado: todo lo
 * que hay aquí se considera nuevo y se sumará a lo que haya en la nube.
 */
export async function linkDatabase(db: Database, userId: string): Promise<void> {
  await db.write(async () => {
    for (const table of Object.keys(db.schema.tables)) {
      const deleted = await db.adapter.getDeletedRecords(table);
      if (deleted.length > 0) { await db.adapter.destroyDeletedRecords(table, deleted); }
      const records = await db.get(table).query().fetch();
      const uploaded = records.filter(record => record.syncStatus !== 'created');
      if (uploaded.length > 0) { await db.batch(uploaded.map(asNew)); }
    }
    await db.adapter.removeLocal(LAST_PULLED);
    await db.adapter.setLocal(LINKED_USER, userId);
  }, 'cloud-link');
}

async function pullAll(db: Database, request: Transport, since: number): Promise<{ changes: ChangeSet; head: number }> {
  const changes: ChangeSet = {};
  let page = await request<Page>(`/api/sync/pull?since=${since}`);
  for (;;) {
    for (const [, table, id, deleted, data] of page.rows) {
      if (!db.schema.tables[table] || LOCAL_ONLY_TABLES.has(table)) { continue; }
      const set = changes[table] ??= { created: [], updated: [], deleted: [] };
      if (deleted) {
        set.deleted.push(id);
      } else {
        set.updated.push({ ...plainRow(data), id });
      }
    }
    if (page.rows.length < page.page) { return { changes, head: page.head }; }
    const [seq, table, id] = page.rows[page.rows.length - 1];
    page = await request<Page>(`/api/sync/pull?since=${since}&head=${page.head}&seq=${seq}` +
      `&tbl=${encodeURIComponent(table)}&id=${encodeURIComponent(id)}`);
  }
}

async function pushAll(request: Transport, changes: ChangeSet, base: number): Promise<number> {
  const chunks: string[] = [];
  let current: string[] = [];
  let size = 0;
  const add = (table: string, id: string, deleted: 0 | 1, data: string) => {
    const row = JSON.stringify([table, id, deleted, data]);
    if (size + row.length > MAX_CHUNK_CHARS) {
      chunks.push(`[${current.join(',')}]`);
      current = [];
      size = 0;
    }
    current.push(row);
    size += row.length + 1;
  };
  for (const [table, set] of Object.entries(changes)) {
    for (const raw of [...set.created, ...set.updated]) {
      add(table, raw.id, 0, JSON.stringify(plainRow(raw)));
    }
    set.deleted.forEach(id => add(table, id, 1, '{}'));
  }
  chunks.push(`[${current.join(',')}]`);

  const pushId = randomId() + randomId();
  let result: { seq?: number } = {};
  for (let i = 0; i < chunks.length; i += 1) {
    result = await request(`/api/sync/push?id=${pushId}&idx=${i}&n=${chunks.length}&base=${base}`, { method: 'POST', body: chunks[i] });
  }
  return result.seq!;
}

async function pass(db: Database, request: Transport): Promise<boolean> {
  let received = false;
  let pushed: { base: number; seq: number } | null = null;
  let first = false;
  await synchronize({
    database: db,
    sendCreatedAsUpdated: true,
    pullChanges: async ({ lastPulledAt }) => {
      first = !lastPulledAt;
      const { changes, head } = await pullAll(db, request, lastPulledAt ?? 0);
      received = Object.keys(changes).length > 0;
      if (received) { await prepareIncoming(db, changes, first); }
      return { changes, timestamp: head };
    },
    conflictResolver: (table, local, remote, resolved) => resolveRow(table, first, local, remote, resolved) as DirtyRaw,
    pushChanges: async ({ changes, lastPulledAt }) => {
      const filtered = Object.fromEntries(Object.entries(changes).filter(([table]) => !LOCAL_ONLY_TABLES.has(table))) as ChangeSet;
      if (Object.values(filtered).every(set => set.created.length + set.updated.length + set.deleted.length === 0)) return;
      pushed = { base: lastPulledAt, seq: await pushAll(request, filtered, lastPulledAt) };
    },
  });
  // Lo que acabamos de subir ya está aquí: no hace falta volver a bajarlo.
  const done = pushed as { base: number; seq: number } | null;
  if (done) {
    await db.write(async () => {
      if (await getLastPulledAt(db) === done.base) { await setLastPulledAt(db, done.seq); }
    });
  }
  return received && await repairAfterSync(db) > 0;
}

/** Baja, fusiona y sube. Si otro equipo se adelanta, vuelve a empezar. */
export async function syncDatabase(db: Database, request: Transport, wait = 400): Promise<void> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      if (!await pass(db, request)) { return; }
      if (attempt >= MAX_ATTEMPTS) { return; } // lo que falte sale en la próxima
    } catch (error) {
      if (!(error instanceof CloudError) || error.status !== 409 || attempt >= MAX_ATTEMPTS) { throw error; }
      if (error.code === 'reset') {
        // La nube se restauró a un punto anterior: volver a sumar todo.
        await linkDatabase(db, await linkedUser(db) ?? '');
      } else {
        await new Promise(resolve => setTimeout(resolve, wait * attempt * (0.5 + Math.random())));
      }
    }
  }
}
