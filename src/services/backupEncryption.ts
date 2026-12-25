import { NativeModules } from 'react-native';
import { gcm } from '@noble/ciphers/aes';
import { pbkdf2Async } from '@noble/hashes/pbkdf2';
import { sha256 } from '@noble/hashes/sha2';

// Require native entropy even in debug builds, without the polyfill's remote fallback.
function randomBytes(length: number): Uint8Array {
  const bytes = b64Decode(NativeModules.RNGetRandomValues.getRandomBase64(length));
  if (bytes.length !== length) throw new Error('Native randomness unavailable');
  return bytes;
}

/**
 * D-09 · Sobre de backup cifrado (JSON portable, sin Keychain):
 *   { app, kind, version, cipher, kdf, iterations, salt, iv, data }
 * data = AES-256-GCM(salt+IV únicos por exportación) sobre el backup JSON v2+.
 * La frase deriva la clave con PBKDF2-HMAC-SHA256 (600k iteraciones, asíncrono).
 * Sin frase la copia no se puede recuperar; nunca se registran secretos.
 */
export const ENCRYPTED_BACKUP_VERSION = 1;
export const PBKDF2_ITERATIONS = 600_000;
const SALT_BYTES = 16;
const IV_BYTES = 12;
export const MIN_PASSPHRASE_LENGTH = 10;
const GCM_TAG_BYTES = 16;

interface EncryptedEnvelope {
  app: 'docash';
  kind: 'encrypted-backup';
  version: number;
  cipher: 'AES-256-GCM';
  kdf: 'PBKDF2-HMAC-SHA256';
  iterations: number;
  salt: string;
  iv: string;
  data: string;
}

/** UTF-8 sin TextEncoder/TextDecoder (ausentes en Hermes). */
function utf8Decode(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length;) {
    const b0 = bytes[i];
    let cp: number;
    let extra: number;
    if (b0 < 0x80) { cp = b0; extra = 0; }
    else if (b0 >= 0xc2 && b0 <= 0xdf) { cp = b0 & 0x1f; extra = 1; }
    else if (b0 >= 0xe0 && b0 <= 0xef) { cp = b0 & 0x0f; extra = 2; }
    else if (b0 >= 0xf0 && b0 <= 0xf4) { cp = b0 & 0x07; extra = 3; }
    else { out += '\uFFFD'; i += 1; continue; }
    if (i + extra >= bytes.length) { out += '\uFFFD'; i += 1; continue; }
    let valid = true;
    for (let k = 1; k <= extra; k++) {
      if ((bytes[i + k] & 0xc0) !== 0x80) { valid = false; break; }
      cp = (cp << 6) | (bytes[i + k] & 0x3f);
    }
    if (!valid || (extra === 2 && cp < 0x800) || (extra === 3 && cp < 0x10000) || cp > 0x10ffff) {
      out += '\uFFFD';
      i += 1;
      continue;
    }
    i += extra + 1;
    if (cp > 0xffff) {
      cp -= 0x10000;
      out += String.fromCharCode(0xd800 + (cp >>> 10), 0xdc00 + (cp & 0x3ff));
    } else {
      out += String.fromCharCode(cp);
    }
  }
  return out;
}

function utf8Encode(text: string): Uint8Array {
  const bytes: number[] = [];
  for (let i = 0; i < text.length; i++) {
    let cp = text.charCodeAt(i);
    if (cp >= 0xd800 && cp <= 0xdbff && i + 1 < text.length) {
      const low = text.charCodeAt(i + 1);
      if (low >= 0xdc00 && low <= 0xdfff) {
        cp = 0x10000 + ((cp - 0xd800) << 10) + (low - 0xdc00);
        i++;
      }
    }
    if (cp < 0x80) { bytes.push(cp); }
    else if (cp < 0x800) { bytes.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f)); }
    else if (cp < 0x10000) { bytes.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f)); }
    else { bytes.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f)); }
  }
  return new Uint8Array(bytes);
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function b64Encode(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    out += B64[b0 >> 2] + B64[((b0 & 3) << 4) | (b1 >> 4)];
    out += i + 1 < bytes.length ? B64[((b1 & 15) << 2) | (b2 >> 6)] : '=';
    out += i + 2 < bytes.length ? B64[b2 & 63] : '=';
  }
  return out;
}

function b64Decode(text: string): Uint8Array {
  const clean = text.replace(/[\s=]/g, '');
  const out: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (const char of clean) {
    const value = B64.indexOf(char);
    if (value < 0) { throw new Error('Invalid base64'); }
    buffer = (buffer << 6) | value;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out.push((buffer >> bits) & 0xff);
    }
  }
  return new Uint8Array(out);
}

/** Detecta un sobre cifrado sin lanzar (cualquier JSON no cifrado pasa como legado). */
export function isEncryptedBackup(text: string): boolean {
  try {
    const raw = JSON.parse(text) as Partial<EncryptedEnvelope>;
    return raw.app === 'docash' && raw.kind === 'encrypted-backup' && raw.version === ENCRYPTED_BACKUP_VERSION;
  } catch {
    return false;
  }
}

/** Frase robusta: longitud mínima. No es el PIN ni comparte secretos con él. */
export function validatePassphrase(passphrase: string): void {
  if (typeof passphrase !== 'string' || passphrase.length < MIN_PASSPHRASE_LENGTH) {
    throw new Error(`Passphrase too weak: use at least ${MIN_PASSPHRASE_LENGTH} characters`);
  }
}

async function deriveKey(passphrase: string, salt: Uint8Array): Promise<Uint8Array> {
  const nativeCrypto = NativeModules.BackupCrypto;
  if (typeof nativeCrypto?.deriveKey === 'function') {
    try {
      const encodedKey = await nativeCrypto.deriveKey(
        passphrase,
        b64Encode(salt),
        PBKDF2_ITERATIONS,
      );
      const key = b64Decode(encodedKey);
      if (key.length !== 32) {
        throw new Error('Invalid native backup key length');
      }
      return key;
    } catch (error) {
      if ((error as { code?: string })?.code !== 'unsupported') {
        throw error;
      }
    }
  }
  // PBKDF2 asíncrono (cede el hilo por bloques en @noble/hashes).
  return pbkdf2Async(sha256, utf8Encode(passphrase), salt, { c: PBKDF2_ITERATIONS, dkLen: 32 });
}

/** Envuelve el JSON de backup en un sobre cifrado autenticado. */
export async function encryptBackup(plainJson: string, passphrase: string): Promise<string> {
  validatePassphrase(passphrase);
  const salt = randomBytes(SALT_BYTES);
  const iv = randomBytes(IV_BYTES);
  const key = await deriveKey(passphrase, salt);
  const encrypted = gcm(key, iv).encrypt(utf8Encode(plainJson));
  const envelope: EncryptedEnvelope = {
    app: 'docash',
    kind: 'encrypted-backup',
    version: ENCRYPTED_BACKUP_VERSION,
    cipher: 'AES-256-GCM',
    kdf: 'PBKDF2-HMAC-SHA256',
    iterations: PBKDF2_ITERATIONS,
    salt: b64Encode(salt),
    iv: b64Encode(iv),
    data: b64Encode(encrypted),
  };
  return JSON.stringify(envelope);
}

/** Verifica y descifra el sobre. Lanza si la frase es incorrecta o el sobre está alterado. */
export async function decryptBackup(envelopeJson: string, passphrase: string): Promise<string> {
  let raw: unknown;
  try {
    raw = JSON.parse(envelopeJson);
  } catch {
    throw new Error('Invalid encrypted backup JSON');
  }
  if (typeof raw !== 'object' || raw === null) {
    throw new Error('Invalid encrypted backup format');
  }
  const envelope = raw as Record<string, unknown>;
  const valid =
    envelope.app === 'docash' &&
    envelope.kind === 'encrypted-backup' &&
    envelope.version === ENCRYPTED_BACKUP_VERSION &&
    envelope.cipher === 'AES-256-GCM' &&
    envelope.kdf === 'PBKDF2-HMAC-SHA256' &&
    envelope.iterations === PBKDF2_ITERATIONS &&
    typeof envelope.salt === 'string' &&
    typeof envelope.iv === 'string' &&
    typeof envelope.data === 'string';
  if (!valid) {
    throw new Error('Unsupported encrypted backup envelope');
  }
  validatePassphrase(passphrase);
  let salt: Uint8Array;
  let iv: Uint8Array;
  let data: Uint8Array;
  try {
    salt = b64Decode(envelope.salt as string);
    iv = b64Decode(envelope.iv as string);
    data = b64Decode(envelope.data as string);
  } catch {
    throw new Error('Invalid encrypted backup envelope');
  }
  if (salt.length !== SALT_BYTES || iv.length !== IV_BYTES || data.length <= GCM_TAG_BYTES) {
    throw new Error('Invalid encrypted backup envelope');
  }
  const key = await deriveKey(passphrase, salt);
  let plain: Uint8Array;
  try {
    // GCM autentica: frase incorrecta o datos alterados fallan aquí.
    plain = gcm(key, iv).decrypt(data);
  } catch {
    throw new Error('Wrong passphrase or corrupted backup');
  }
  return utf8Decode(plain);
}
