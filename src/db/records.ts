import type { Database, Model } from '@nozbe/watermelondb';
import type { DirtyRaw } from '@nozbe/watermelondb/RawRecord';

/**
 * `find` sin los borrados. Un borrado queda como marca hasta que la nube lo
 * recibe, y el `find` de WatermelonDB sí devuelve esas filas.
 */
export async function findRecord<T extends Model>(db: Database, table: string, id: string): Promise<T> {
  const record = await db.get<T>(table).find(id);
  if (record.syncStatus === 'deleted') {
    throw new Error(`Record ${table}#${id} not found`);
  }
  return record;
}

/**
 * Quita las marcas de borrado de `ids` para poder volver a crear esas filas
 * (deshacer, restaurar una copia). Llamar dentro de un writer, antes del batch.
 */
export async function forgetDeletions(db: Database, table: string, ids: string[]): Promise<void> {
  const deleted = new Set(await db.adapter.getDeletedRecords(table));
  const affected = ids.filter(id => deleted.has(id));
  if (affected.length > 0) {
    await db.adapter.destroyDeletedRecords(table, affected);
  }
}

/** Copia de los datos de una fila sin las marcas internas de WatermelonDB. */
export function plainRow(raw: object): DirtyRaw {
  const copy = { ...raw } as DirtyRaw;
  delete copy._status;
  delete copy._changed;
  return copy;
}

/** Fija un id propio en un registro recién preparado: el mismo en todos los equipos. */
export function withId<T extends Model>(record: T, id: string): T {
  (record as unknown as { _raw: { id: string } })._raw.id = id;
  return record;
}
