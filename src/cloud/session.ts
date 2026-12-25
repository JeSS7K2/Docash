import { Linking, NativeModules } from 'react-native';
import * as Keychain from 'react-native-keychain';
import { MMKV } from 'react-native-mmkv';
import { sha256 } from '@noble/hashes/sha2';
import { CLOUD_ENABLED, CLOUD_ORIGIN } from '../config/cloud';

// Android: el inicio de sesión ocurre en el navegador y vuelve por
// docash://auth con un código de un solo uso. Solo este teléfono puede
// canjearlo, porque solo él conoce el secreto cuya huella envió al empezar.
const SERVICE = 'docash.cloud';
const PENDING = 'login.verifier';
const store = new MMKV({ id: 'docash-cloud' });
let token: string | null | undefined;

const base64url = (base64: string) => base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

function base64(bytes: Uint8Array): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const chunk = bytes[i] * 65536 + (bytes[i + 1] ?? 0) * 256 + (bytes[i + 2] ?? 0);
    out += alphabet[Math.floor(chunk / 262144)] + alphabet[Math.floor(chunk / 4096) % 64] +
      (i + 1 < bytes.length ? alphabet[Math.floor(chunk / 64) % 64] : '=') +
      (i + 2 < bytes.length ? alphabet[chunk % 64] : '=');
  }
  return out;
}

export async function authHeaders(): Promise<Record<string, string>> {
  if (token === undefined) {
    const saved = await Keychain.getGenericPassword({ service: SERVICE }).catch(() => false as const);
    token = saved ? saved.password : null;
  }
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function beginLogin(invite: string): Promise<void> {
  const verifier = base64url(NativeModules.RNGetRandomValues.getRandomBase64(32));
  store.set(PENDING, verifier);
  const challenge = base64url(base64(sha256(verifier)));
  await Linking.openURL(`${CLOUD_ORIGIN}/api/auth/google/start?challenge=${challenge}&invite=${encodeURIComponent(invite)}`);
}

/** Resultado del inicio de sesión: null si `url` no es de aquí, 'ok' o el código del error. */
export async function finishLogin(url: string | null): Promise<string | null> {
  if (!url || !/^docash:\/\/auth(?:\?|\/\?)/.test(url)) {
    return null;
  }
  const verifier = store.getString(PENDING);
  if (!verifier) {
    return null; // enlace repetido o que esta app no pidió
  }
  store.delete(PENDING);
  const code = /[?&]code=([\w-]+)/.exec(url)?.[1];
  if (!code) {
    return /[?&]cloud=(\w+)/.exec(url)?.[1] ?? 'error';
  }
  const response = await fetch(`${CLOUD_ORIGIN}/api/auth/token`, { method: 'POST', body: JSON.stringify({ code, verifier }) })
    .catch(() => null);
  if (!response?.ok) {
    return 'error';
  }
  const body = await response.json() as { token: string };
  await Keychain.setGenericPassword('docash', body.token, {
    service: SERVICE,
    accessible: Keychain.ACCESSIBLE.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
  token = body.token;
  return 'ok';
}

// Se escucha desde que carga el módulo: con PIN, al volver del navegador la app
// está bloqueada y la pantalla que completa el inicio de sesión aún no existe.
let waiting: string | null = null;
let current: ((url: string | null) => void) | null = null;
if (CLOUD_ENABLED) {
  const receive = (url: string | null) => {
    if (current) { current(url); } else { waiting = url; }
  };
  Linking.getInitialURL().then(receive).catch(() => {});
  Linking.addEventListener('url', event => receive(event.url));
}

/** Llama a `listener` con cada enlace que abra la app, incluido el que la arrancó. */
export function onLoginReturn(listener: (url: string | null) => void): () => void {
  current = listener;
  if (waiting) {
    listener(waiting);
    waiting = null;
  }
  return () => { current = null; };
}

export async function clearSession(): Promise<void> {
  token = null;
  await Keychain.resetGenericPassword({ service: SERVICE }).catch(() => {});
}
