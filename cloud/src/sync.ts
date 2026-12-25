import { HttpError, json, raw, type Env } from './env';
import type { Session } from './session';

export const PAGE_ROWS = 500;
const MAX_CHUNK_CHARS = 600_000;
const MAX_CHUNKS = 200;

function int(url: URL, name: string, min: number, max: number): number {
  const text = url.searchParams.get(name) ?? '';
  const value = Number(text);
  if (!/^\d+$/.test(text) || value < min || value > max) { throw new HttpError(400, 'bad_request'); }
  return value;
}

/** Una versión vieja de la app no debe pisar columnas que no conoce. */
function requireSchema(request: Request, session: Session): number {
  const version = Number(request.headers.get('X-Docash-Schema'));
  if (!Number.isInteger(version) || version < 1) { throw new HttpError(400, 'bad_request'); }
  if (version < session.schema_version) { throw new HttpError(426, 'update_required'); }
  return version;
}

/**
 * Cambios posteriores a `since`, por páginas y hasta la versión que había al
 * empezar (`head`). SQLite arma el JSON: el Worker solo lo reenvía, que es lo
 * que permite cumplir los 10 ms de CPU del plan gratis.
 */
export async function pull(request: Request, url: URL, env: Env, session: Session): Promise<Response> {
  requireSchema(request, session);
  const since = int(url, 'since', 0, Number.MAX_SAFE_INTEGER);
  const head = url.searchParams.has('head') ? int(url, 'head', 0, session.seq) : session.seq;
  if (since > session.seq) { throw new HttpError(409, 'reset'); }
  let after: [number, string, string] = [since + 1, '', ''];
  if (url.searchParams.has('seq')) {
    after = [int(url, 'seq', since + 1, head), url.searchParams.get('tbl') ?? '', url.searchParams.get('id') ?? ''];
  }
  const row = await env.DB.prepare(
    `SELECT json_group_array(json_array(seq, tbl, id, deleted, json(data))) AS rows FROM (
       SELECT seq, tbl, id, deleted, data FROM records
       WHERE user_id = ?1 AND (seq, tbl, id) > (?2, ?3, ?4) AND seq <= ?5 ${since === 0 ? 'AND deleted = 0' : ''}
       ORDER BY seq, tbl, id LIMIT ${PAGE_ROWS})`,
  ).bind(session.id, ...after, head).first<{ rows: string }>();
  return raw(`{"head":${head},"page":${PAGE_ROWS},"rows":${row?.rows ?? '[]'}}`);
}

/**
 * Recibe `[[tabla, id, borrado, datos], …]` en trozos. El último los aplica
 * todos en una transacción, y solo si nadie ha enviado nada desde `base`; si
 * no, 409 y el cliente vuelve a bajar los cambios antes de reintentar.
 */
export async function push(request: Request, url: URL, env: Env, session: Session): Promise<Response> {
  const schema = requireSchema(request, session);
  const pushId = url.searchParams.get('id') ?? '';
  if (!/^[\w-]{16,64}$/.test(pushId)) { throw new HttpError(400, 'bad_request'); }
  const count = int(url, 'n', 1, MAX_CHUNKS);
  const index = int(url, 'idx', 0, count - 1);
  const base = int(url, 'base', 1, Number.MAX_SAFE_INTEGER);
  if (base !== session.seq) { throw new HttpError(409, 'conflict'); }
  if (Number(request.headers.get('Content-Length')) > MAX_CHUNK_CHARS * 4) { throw new HttpError(413, 'too_large'); }
  const payload = await request.text();
  if (payload.length > MAX_CHUNK_CHARS) { throw new HttpError(413, 'too_large'); }
  if (payload[0] !== '[') { throw new HttpError(400, 'bad_request'); }

  const store = env.DB.prepare(
    'INSERT OR REPLACE INTO push_chunks (user_id, push_id, idx, payload, created_at) VALUES (?, ?, ?, ?, ?)',
  ).bind(session.id, pushId, index, payload, Date.now());
  if (index < count - 1) {
    await guard(store.run());
    return json({ stored: index });
  }
  const results = await guard(env.DB.batch([
    store,
    env.DB.prepare(
      `UPDATE users SET seq = seq + 1, last_push = ?2, schema_version = max(schema_version, ?5)
       WHERE id = ?1 AND seq = ?3 AND (SELECT count(*) FROM push_chunks WHERE user_id = ?1 AND push_id = ?2) = ?4`,
    ).bind(session.id, pushId, base, count, schema),
    env.DB.prepare(
      `INSERT INTO records (user_id, tbl, id, seq, deleted, data)
       SELECT u.id, json_extract(e.value, '$[0]'), json_extract(e.value, '$[1]'), u.seq,
              json_extract(e.value, '$[2]'), json_extract(e.value, '$[3]')
       FROM users u JOIN push_chunks c ON c.user_id = u.id AND c.push_id = ?2 JOIN json_each(c.payload) e
       WHERE u.id = ?1 AND u.last_push = ?2
       ON CONFLICT (user_id, tbl, id) DO UPDATE SET seq = excluded.seq, deleted = excluded.deleted, data = excluded.data`,
    ).bind(session.id, pushId),
    env.DB.prepare('DELETE FROM push_chunks WHERE user_id = ? AND push_id = ?').bind(session.id, pushId),
  ]));
  if (results[1].meta.changes !== 1) { throw new HttpError(409, 'conflict'); }
  return json({ seq: base + 1 });
}

/** Un dato que incumple los límites de la tabla es culpa del envío, no del servidor. */
async function guard<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (error) {
    if (/constraint|malformed JSON/i.test(String(error))) { throw new HttpError(422, 'invalid_records'); }
    throw error;
  }
}
