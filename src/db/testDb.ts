import { Database, type DatabaseAdapter } from '@nozbe/watermelondb';
import LokiJSAdapter from '@nozbe/watermelondb/adapters/lokijs';
import schema from './schema';
import { modelClasses } from './modelClasses';

/**
 * DB en memoria para Jest. Nunca importar database.ts (SQLite nativo) en tests.
 * Loki ignora los PRAGMAs/índices SQL: el rendimiento se mide en dispositivo.
 */
export function createTestDatabase(testSchema = schema): Database {
  // useIncrementalIndexedDB:false está deprecated en 0.27 pero es lo que
  // garantiza memoria pura en Jest/node. El warning es ruido aceptado.
  const adapter = new LokiJSAdapter({
    schema: testSchema,
    useWebWorker: false,
    useIncrementalIndexedDB: false,
  });
  return databaseWithAdapter(adapter);
}

export function databaseWithAdapter(adapter: DatabaseAdapter): Database {
  return new Database({
    adapter,
    modelClasses: modelClasses
      .filter(model => adapter.schema.tables[model.table]),
  });
}
