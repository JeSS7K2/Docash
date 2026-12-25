import { AppState } from 'react-native';
import type { Database } from '@nozbe/watermelondb';
import { hasUnsyncedChanges } from '@nozbe/watermelondb/sync';
import { MMKV } from 'react-native-mmkv';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { CLOUD_ENABLED } from '../config/cloud';
import { CloudError, cloudRequest, fetchMe, requestErase, requestLogout, type CloudUser } from './api';
import { beginLogin, clearSession, finishLogin, onLoginReturn } from './session';
import { forgetLinkedUser, linkDatabase, linkedUser, syncDatabase } from './sync';

const AFTER_WRITE_MS = 5_000;
const WHILE_OPEN_MS = 5 * 60_000;

interface CloudState {
  /** Correo de la cuenta conectada; null si este equipo no sincroniza. */
  email: string | null;
  lastSyncAt: number;
  syncing: boolean;
  /** Código del último fallo (ver i18n/cloud.ts), o null. */
  error: string | null;
  /** Se entró con otra cuenta y aquí hay datos de la anterior: falta confirmar. */
  otherAccount: CloudUser | null;
}

const storage = new MMKV({ id: 'docash-cloud' });

export const useCloud = create<CloudState>()(persist(
  (): CloudState => ({ email: null, lastSyncAt: 0, syncing: false, error: null, otherAccount: null }),
  {
    name: 'docash-cloud',
    storage: createJSONStorage(() => ({
      getItem: name => storage.getString(name) ?? null,
      setItem: (name, value) => storage.set(name, value),
      removeItem: name => storage.delete(name),
    })),
    partialize: ({ email, lastSyncAt }) => ({ email, lastSyncAt }),
  },
));

const codeOf = (error: unknown) => (error instanceof CloudError ? error.code : 'internal');
let running: Promise<void> | null = null;
let again = false;

/** Una sola sincronización a la vez; pedir otra mientras corre la encadena. */
export function syncNow(db: Database): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    useCloud.setState({ syncing: true });
    try {
      do {
        again = false;
        await syncDatabase(db, cloudRequest);
      } while (again && useCloud.getState().email);
      useCloud.setState({ lastSyncAt: Date.now(), error: null });
    } catch (error) {
      if (!(error instanceof CloudError)) { console.error('[cloud] sync failed', error); }
      useCloud.setState({ error: codeOf(error) });
    } finally {
      running = null;
      useCloud.setState({ syncing: false });
    }
  })();
  return running;
}

export async function connect(invite: string): Promise<void> {
  useCloud.setState({ error: null });
  await beginLogin(invite.trim());
}

async function enter(db: Database, user: CloudUser): Promise<void> {
  if (await linkedUser(db) !== user.id) { await linkDatabase(db, user.id); }
  useCloud.setState({ email: user.email, otherAccount: null, error: null });
  await syncNow(db);
}

async function completeLogin(db: Database, url: string | null): Promise<void> {
  const result = await finishLogin(url);
  if (!result) { return; }
  if (result !== 'ok') {
    // Sin acceso (o cuenta borrada desde otro equipo): volver a pedir la invitación.
    useCloud.setState(result.startsWith('invite') ? { error: result, email: null } : { error: result });
    return;
  }
  try {
    const user = await fetchMe();
    const previous = await linkedUser(db);
    if (previous && previous !== user.id) {
      useCloud.setState({ otherAccount: user, email: null, error: null });
      return;
    }
    await enter(db, user);
  } catch (error) {
    useCloud.setState({ error: codeOf(error) });
  }
}

/** Confirma que los datos de este equipo se sumen a la otra cuenta. */
export async function joinOtherAccount(db: Database): Promise<void> {
  const user = useCloud.getState().otherAccount;
  if (user) { await enter(db, user); }
}

/** Deja de sincronizar. Los datos se quedan en este equipo y en la nube. */
export async function disconnect(): Promise<void> {
  useCloud.setState({ email: null, otherAccount: null, error: null });
  await running;
  await requestLogout().catch(() => {}); // sin red, la sesión caduca sola
  await clearSession();
  useCloud.setState({ error: null });
}

/** Borra la cuenta y su copia en la nube. Los datos de este equipo se quedan. */
export async function eraseCloud(db: Database): Promise<void> {
  await running;
  await requestErase();
  await forgetLinkedUser(db);
  useCloud.setState({ email: null, lastSyncAt: 0, error: null });
  await clearSession();
}

/** Sincroniza al abrir, al volver, poco después de cada cambio y cada 5 minutos. */
export function startCloud(db: Database): () => void {
  if (!CLOUD_ENABLED) { return () => {}; }
  let timer: ReturnType<typeof setTimeout> | null = null;
  const blocked = () => {
    const { email, error } = useCloud.getState();
    return !email || error === 'unauthorized' || error === 'update_required';
  };
  const sync = () => { if (!blocked()) { syncNow(db).catch(() => {}); } };

  const stopLogin = onLoginReturn(url => { completeLogin(db, url).catch(() => {}); });
  const changes = db.withChangesForTables(Object.keys(db.schema.tables)).subscribe(() => {
    if (blocked()) { return; }
    if (timer) { clearTimeout(timer); }
    timer = setTimeout(() => {
      // Aplicar lo recibido también dispara este aviso: solo cuenta lo propio.
      hasUnsyncedChanges({ database: db }).then(pending => { if (pending) { sync(); } }).catch(() => {});
    }, AFTER_WRITE_MS);
  });
  const app = AppState.addEventListener('change', state => { if (state === 'active') { sync(); } });
  const interval = setInterval(() => { if (AppState.currentState === 'active') { sync(); } }, WHILE_OPEN_MS);
  sync();
  return () => {
    stopLogin();
    changes.unsubscribe();
    app.remove();
    clearInterval(interval);
    if (timer) { clearTimeout(timer); }
  };
}
