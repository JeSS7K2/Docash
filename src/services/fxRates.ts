import { MMKV } from 'react-native-mmkv';
import {
  isValidCurrencyCode,
  normalizeRate,
  parseRateString,
  type RationalRate,
} from '../utils/fx';

// Servicio FX offline-first (P2-02 · D-04). La tasa manual es el camino base:
// la caché persistente por par (MMKV) no depende de red y el proveedor externo
// es opcional, con validación estricta y timeout. Un fallo de proveedor NUNCA
// borra ni toca la caché previa. El reloj se inyecta por parámetro (nowMs).

export type RateMethod = 'manual' | 'provider';

export interface RateRecord {
  from: string;
  to: string;
  rate: RationalRate;
  /** 'manual' o identificador del proveedor. */
  provider: string;
  method: RateMethod;
  /** Instante de obtención en ms (reloj inyectable). */
  fetchedAt: number;
}

export interface ResolvedRate {
  record: RateRecord;
  /** false ⇒ la tasa es stale: solo usable con confirmación explícita. */
  fresh: boolean;
  /** true solo si se usó una tasa stale ya confirmada. */
  usedStale: boolean;
}

export interface ResolveRateOptions {
  /** Reloj inyectable; por defecto Date.now(). */
  nowMs?: number;
  /** Confirmación explícita del usuario para usar una tasa stale. */
  confirmStale?: boolean;
}

export interface ProviderFetchOptions {
  /** D-04: timeout de 5 s. */
  timeoutMs?: number;
  /** Inyección de fetch para pruebas (nunca se llama sin pedirlo). */
  fetchImpl?: typeof fetch;
  /** Reloj inyectable para fetchedAt de respaldo. */
  nowMs?: number;
}

export const FRESH_WINDOW_MS = 24 * 60 * 60 * 1000;
export const PROVIDER_TIMEOUT_MS = 5000;
export const PROVIDER_ID = 'open.er-api.com';
const PROVIDER_URL = 'https://open.er-api.com/v6/latest';

// MMKV propio del servicio; claves namespaced por par + índice de pares
// escritos (getAllKeys no está disponible en todos los entornos de prueba).
const store = new MMKV({ id: 'docash-fx' });
const INDEX_KEY = 'fx-rate:_index';
const keyFor = (from: string, to: string): string => `fx-rate:${from}-${to}`;

function readIndex(): string[] {
  try {
    const raw = store.getString(INDEX_KEY);
    const list = raw === undefined ? [] : (JSON.parse(raw) as unknown);
    if (!Array.isArray(list) || !list.every(k => typeof k === 'string')) {
      return [];
    }
    return list;
  } catch {
    return [];
  }
}

function writeIndex(keys: string[]): void {
  store.set(INDEX_KEY, JSON.stringify(keys));
}

function assertPair(from: string, to: string): void {
  if (!isValidCurrencyCode(from) || !isValidCurrencyCode(to)) {
    throw new Error(`Unknown currency pair: ${from} -> ${to}`);
  }
  if (from === to) {
    throw new Error('Same-currency conversion does not need an FX rate');
  }
}

/** Revalida un registro leído de caché; devuelve null si está corrupto. */
function validateRecord(input: unknown): RateRecord | null {
  if (typeof input !== 'object' || input === null) {
    return null;
  }
  const raw = input as Record<string, unknown>;
  const { from, to, rate, provider, method, fetchedAt } = raw as Partial<RateRecord>;
  if (
    typeof from !== 'string' ||
    typeof to !== 'string' ||
    typeof provider !== 'string' ||
    (method !== 'manual' && method !== 'provider') ||
    typeof fetchedAt !== 'number' ||
    !Number.isSafeInteger(fetchedAt) ||
    fetchedAt < 0 ||
    typeof rate !== 'object' ||
    rate === null
  ) {
    return null;
  }
  try {
    assertPair(from, to);
    return { from, to, rate: normalizeRate(rate.num, rate.den), provider, method, fetchedAt };
  } catch {
    return null;
  }
}

function readRecord(from: string, to: string): RateRecord | null {
  const raw = store.getString(keyFor(from, to));
  if (raw === undefined) {
    return null;
  }
  try {
    const record = validateRecord(JSON.parse(raw) as unknown);
    if (record === null) {
      store.delete(keyFor(from, to));
    }
    return record;
  } catch {
    store.delete(keyFor(from, to));
    return null;
  }
}

function writeRecord(record: RateRecord): void {
  const key = keyFor(record.from, record.to);
  store.set(key, JSON.stringify(record));
  const index = readIndex();
  if (!index.includes(key)) {
    writeIndex([...index, key]);
  }
}

function assertTimestamp(nowMs: number): number {
  if (!Number.isSafeInteger(nowMs) || nowMs < 0) {
    throw new Error(`Invalid nowMs: ${nowMs}`);
  }
  return nowMs;
}

/**
 * Inspección sin efectos: frescura por reloj inyectable. Fresco si la edad es
 * menor a 24 h; en el límite exacto (edad >= 24 h) ya es stale (D-04).
 */
export function inspectRate(
  from: string,
  to: string,
  nowMs: number = Date.now(),
): { record: RateRecord; fresh: boolean } | null {
  assertPair(from, to);
  const record = readRecord(from, to);
  if (record === null) {
    return null;
  }
  const fresh = assertTimestamp(nowMs) - record.fetchedAt < FRESH_WINDOW_MS;
  return { record, fresh };
}

/**
 * Resuelve la tasa del par. Sin caché devuelve null. Con tasa stale y sin
 * `confirmStale` lanza: la confirmación explícita es obligatoria (D-04) y el
 * caller debe mostrar el aviso antes de reintentar con confirmStale: true.
 */
export function getRateForPair(
  from: string,
  to: string,
  options: ResolveRateOptions = {},
): ResolvedRate | null {
  const inspected = inspectRate(from, to, options.nowMs ?? Date.now());
  if (inspected === null) {
    return null;
  }
  const { record, fresh } = inspected;
  if (!fresh && options.confirmStale !== true) {
    throw new Error(
      `FX rate ${from}->${to} is stale (fetched at ${record.fetchedAt}); explicit confirmation required`,
    );
  }
  return { record, fresh, usedStale: !fresh };
}

/**
 * Camino base offline: guarda una tasa manual (string decimal estricto o
 * fracción) para el par y la marca como obtenida ahora (reloj inyectable).
 */
export function saveManualRate(
  from: string,
  to: string,
  rate: string | RationalRate,
  nowMs: number = Date.now(),
): RateRecord {
  assertPair(from, to);
  const rational = typeof rate === 'string' ? parseRateString(rate) : normalizeRate(rate.num, rate.den);
  const record: RateRecord = {
    from,
    to,
    rate: rational,
    provider: 'manual',
    method: 'manual',
    fetchedAt: assertTimestamp(nowMs),
  };
  writeRecord(record);
  return record;
}

/** Borra toda la caché de pares (reset/restauración/pruebas). */
export function clearFxRateCache(): void {
  for (const key of readIndex()) {
    store.delete(key);
  }
  store.delete(INDEX_KEY);
}

function extractProviderRate(data: unknown, from: string, to: string): RationalRate {
  if (typeof data !== 'object' || data === null) {
    throw new Error('FX provider payload is not an object');
  }
  const payload = data as { base_code?: unknown; rates?: Record<string, unknown> };
  if (payload.base_code !== from || typeof payload.rates !== 'object' || payload.rates === null) {
    throw new Error('FX provider payload has wrong base or missing rates');
  }
  const raw = payload.rates[to];
  let text: string;
  if (typeof raw === 'string') {
    text = raw;
  } else if (typeof raw === 'number' && Number.isFinite(raw)) {
    text = String(raw); // "1e-7" y similares caen en el regex estricto y se rechazan
  } else {
    throw new Error(`FX provider has no usable rate for ${to}`);
  }
  return parseRateString(text);
}

function extractProviderTimestamp(data: unknown, nowMs: number): number {
  const seconds = (data as { time_last_update_unix?: unknown }).time_last_update_unix;
  if (
    typeof seconds !== 'number' ||
    !Number.isFinite(seconds) ||
    seconds <= 0
  ) {
    throw new Error('FX provider timestamp missing or invalid');
  }
  const ms = Math.floor(seconds * 1000);
  if (ms > nowMs + 60_000) {
    throw new Error('FX provider timestamp is in the future');
  }
  return ms;
}

/**
 * Proveedor opcional (apagado por defecto en useSettings.fxProviderEnabled):
 * valida estrictamente códigos, tasa y timestamp, con timeout de 5 s. En
 * cualquier fallo devuelve null dejando la caché previa intacta.
 */
export async function fetchAndCacheRate(
  from: string,
  to: string,
  options: ProviderFetchOptions = {},
): Promise<RateRecord | null> {
  assertPair(from, to);
  const nowMs = assertTimestamp(options.nowMs ?? Date.now());
  const timeoutMs = options.timeoutMs ?? PROVIDER_TIMEOUT_MS;
  const doFetch = options.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await doFetch(`${PROVIDER_URL}/${from}`, { signal: controller.signal });
    if (!response.ok) {
      throw new Error(`FX provider HTTP ${response.status}`);
    }
    const data = (await response.json()) as unknown;
    const record: RateRecord = {
      from,
      to,
      rate: extractProviderRate(data, from, to),
      provider: PROVIDER_ID,
      method: 'provider',
      fetchedAt: extractProviderTimestamp(data, nowMs),
    };
    writeRecord(record);
    return record;
  } catch {
    // Fallo de red/parseo/validación: la caché previa permanece intacta (D-04).
    return null;
  } finally {
    clearTimeout(timer);
  }
}
