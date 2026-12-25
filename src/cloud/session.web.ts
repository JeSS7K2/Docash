// Web: la sesión es una cookie HttpOnly que el código de la página no puede leer.
import { flushDatabase } from '../db/database.web';

// La PWA no usa los tipos DOM: chocarían con los de React Native.
declare const window: any;

export async function authHeaders(): Promise<Record<string, string>> {
  return {};
}

export async function beginLogin(invite: string): Promise<void> {
  await flushDatabase(); // se sale de la página
  window.location.assign(`/api/auth/google/start?invite=${encodeURIComponent(invite)}`);
}

export async function finishLogin(url: string | null): Promise<string | null> {
  const result = url ? new URL(url).searchParams.get('cloud') : null;
  if (result) {
    window.history.replaceState(window.history.state, '', '/');
  }
  return result;
}

export function onLoginReturn(listener: (url: string | null) => void): () => void {
  listener(window.location.href);
  return () => {};
}

export async function clearSession(): Promise<void> {}
