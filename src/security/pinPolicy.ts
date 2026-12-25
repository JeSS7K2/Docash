import { MMKV } from 'react-native-mmkv';

// Límite de intentos del PIN en la pantalla de bloqueo. Frena el tanteo
// casual (incluido reiniciar la app: se persiste en MMKV); no promete
// resistencia frente a root (D-09 pendiente).
const store = new MMKV({ id: 'docash-security' });

const FAILURES_KEY = 'pin.failures';
const LOCKED_UNTIL_KEY = 'pin.lockedUntil';

export const MAX_ATTEMPTS = 5;
const BASE_LOCK_MS = 30_000;

export function failedAttempts(): number {
  return Number(store.getString(FAILURES_KEY) ?? 0);
}

/** ms que faltan para poder reintentar (0 = sin bloqueo). */
export function lockoutRemainingMs(): number {
  const until = Number(store.getString(LOCKED_UNTIL_KEY) ?? 0);
  const remaining = until - Date.now();
  return remaining > 0 ? remaining : 0;
}

/** Registra un fallo; al llegar al límite activa bloqueo progresivo (30s, 60s, ...). */
export function registerPinFailure(): void {
  const attempts = failedAttempts() + 1;
  store.set(FAILURES_KEY, String(attempts));
  if (attempts >= MAX_ATTEMPTS) {
    const extra = Math.min(5, attempts - MAX_ATTEMPTS);
    store.set(LOCKED_UNTIL_KEY, String(Date.now() + BASE_LOCK_MS * 2 ** extra));
  }
}

export function resetPinFailures(): void {
  store.delete(FAILURES_KEY);
  store.delete(LOCKED_UNTIL_KEY);
}
