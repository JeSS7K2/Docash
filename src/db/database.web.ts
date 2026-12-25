import { Database } from '@nozbe/watermelondb';
import LokiJSAdapter from '@nozbe/watermelondb/adapters/lokijs';
import schema from './schema';
import migrations from './migrations';
import { modelClasses } from './modelClasses';

interface LokiHandle {
  underlyingAdapter?: { _driver?: { loki?: { saveDatabase: (done: (error?: unknown) => void) => void } } };
}

let storageError: ((error: unknown) => void) | null = null;

/** Avisa cuando el navegador no puede guardar (sin espacio o modo privado). */
export function onStorageError(listener: (error: unknown) => void): void {
  storageError = listener;
}

// PWA: LokiJS en memoria con guardado incremental en IndexedDB. Solo una
// pestaña puede tener la base abierta (web/index.js toma un bloqueo exclusivo).
const adapter = new LokiJSAdapter({
  dbName: 'docash',
  schema,
  // Una base web nace en la versión actual: no arrastra las migraciones SQL.
  migrations,
  useWebWorker: false,
  useIncrementalIndexedDB: true,
  onQuotaExceededError: error => storageError?.(error),
  onSetUpError: error => {
    console.error('[db] setup failed', error);
    storageError?.(error);
  },
  extraIncrementalIDBOptions: {
    onDidOverwrite: () => storageError?.(new Error('Database was overwritten by another tab')),
  },
});

export const database = new Database({ adapter, modelClasses });

export type AppDatabase = typeof database;

/** Los índices compuestos son SQL: no aplican a LokiJS. */
export async function ensurePerformanceSetup(_db: Database = database): Promise<void> {}

/** Guarda ya, sin esperar al autoguardado. Se usa al ocultar o cerrar la página. */
export function flushDatabase(): Promise<void> {
  const loki = (database.adapter as unknown as LokiHandle).underlyingAdapter?._driver?.loki;
  if (!loki) {
    return Promise.resolve();
  }
  return new Promise(resolve => {
    loki.saveDatabase(error => {
      if (error) { storageError?.(error); }
      resolve();
    });
  });
}
