import type { Currency } from '../state/useSettings';

// Núcleo FX puro (P2-02 · D-02/D-03). Sin red, sin estado, sin floats para
// dinero ni tasas: fracción racional reducida + BigInt intermedio +
// half-away-from-zero a la unidad menor destino. Un resultado fuera del entero
// seguro se rechaza en lugar de redondear dos veces.

export interface RationalRate {
  num: number;
  den: number;
}

/** Etiqueta de redondeo que se persiste en snapshots (rate_method). */
export const ROUNDING_METHOD = 'half-away-from-zero';

/** Escala de unidad menor ISO 4217 estática en código (D-02, sin dependencias). */
export const CURRENCY_SCALES: Readonly<Record<string, number>> = {
  USD: 2, EUR: 2, GBP: 2, CHF: 2, CAD: 2, AUD: 2, NZD: 2, MXN: 2, BRL: 2, CNY: 2,
  INR: 2, SEK: 2, NOK: 2, DKK: 2, PLN: 2, CZK: 2, HUF: 2, TRY: 2, ZAR: 2, SGD: 2,
  HKD: 2, RON: 2,
  JPY: 0, KRW: 0, CLP: 0, ISK: 0, VND: 0,
  KWD: 3, BHD: 3, JOD: 3, TND: 3,
};

/** Escala por defecto del legado: todas las cuentas P1 son USD (D-01). */
export const FALLBACK_CURRENCY_SCALE = 2;
/** Cota superior defensiva de escala persistida. */
export const MAX_CURRENCY_SCALE = 4;

export function isValidCurrencyCode(code: string): boolean {
  return /^[A-Z]{3}$/.test(code) && Object.prototype.hasOwnProperty.call(CURRENCY_SCALES, code);
}

/**
 * Escala de la unidad menor. Lanza en código desconocido: la escala se
 * persiste junto a cada importe y nunca se asume silenciosamente (D-02).
 */
export function currencyScale(code: string): number {
  if (!isValidCurrencyCode(code)) {
    throw new Error(`Unknown currency: "${code}"`);
  }
  return CURRENCY_SCALES[code];
}

function gcd(a: bigint, b: bigint): bigint {
  while (b !== 0n) {
    const r = a % b;
    a = b;
    b = r;
  }
  return a;
}

function assertRate(rate: RationalRate): void {
  if (
    !Number.isSafeInteger(rate.num) ||
    !Number.isSafeInteger(rate.den) ||
    rate.num <= 0 ||
    rate.den <= 0
  ) {
    throw new Error(`Invalid rate fraction: ${rate.num}/${rate.den}`);
  }
}

/**
 * Canoniza una fracción a enteros seguros positivos reducidos (D-03).
 * Acepta fracciones no reducidas; rechaza cero, negativos y no enteros.
 */
export function normalizeRate(num: number, den: number): RationalRate {
  assertRate({ num, den });
  const g = gcd(BigInt(num), BigInt(den));
  const reduced = { num: Number(BigInt(num) / g), den: Number(BigInt(den) / g) };
  assertRate(reduced);
  return reduced;
}

// Solo decimales positivos canónicos: sin exponente, sin signo, sin "1." ni ".5".
const RATE_STRING_RE = /^(0|[1-9]\d*)(?:\.(\d+))?$/;

/**
 * Convierte un string decimal estricto en fracción reducida sin pasar por
 * float (D-03: proveedor y entrada manual solo strings decimales validados).
 */
export function parseRateString(input: string): RationalRate {
  const match = RATE_STRING_RE.exec(input.trim());
  if (!match) {
    throw new Error(`Invalid rate: "${input}"`);
  }
  const [, intPart, fracPart = ''] = match;
  const numBig = BigInt(intPart + fracPart);
  if (numBig === 0n) {
    throw new Error(`Invalid rate: "${input}"`);
  }
  const denBig = 10n ** BigInt(fracPart.length);
  const g = gcd(numBig, denBig);
  const num = numBig / g;
  const den = denBig / g;
  if (num === 0n || num > BigInt(Number.MAX_SAFE_INTEGER) || den > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error(`Rate out of safe integer range: "${input}"`);
  }
  return { num: Number(num), den: Number(den) };
}

/** Solo para mostrar en UI: nunca persistir ni calcular dinero con este float. */
export function rateToNumber(rate: RationalRate): number {
  assertRate(rate);
  return rate.num / rate.den;
}

/** Representación decimal compacta de la tasa (eco de UI, no persistencia). */
export function rateToString(rate: RationalRate, maxDecimals = 6): string {
  assertRate(rate);
  const text = rateToNumber(rate).toFixed(maxDecimals);
  if (!text.includes('.')) {
    return text;
  }
  const trimmed = text.replace(/\.?0+$/, '');
  return trimmed === '' ? '0' : trimmed;
}

function assertScale(scale: number): void {
  if (!Number.isSafeInteger(scale) || scale < 0 || scale > MAX_CURRENCY_SCALE) {
    throw new Error(`Invalid currency scale: ${scale}`);
  }
}

// 10^scale precalculado para BigInt (escala máxima acotada).
const SCALE_POW = [1n, 10n, 100n, 1000n, 10000n];

/** División entera half-away-from-zero con signo; exige resultado seguro. */
function roundDivAwayFromZero(numerator: bigint, denominator: bigint): number {
  const negative = numerator < 0n;
  const a = negative ? -numerator : numerator;
  let q = a / denominator;
  const r = a % denominator;
  if (r * 2n >= denominator) {
    q += 1n;
  }
  if (negative) {
    q = -q;
  }
  const max = BigInt(Number.MAX_SAFE_INTEGER);
  if (q > max || q < -max) {
    throw new Error('Conversion result out of safe integer range');
  }
  return Number(q);
}

/**
 * Conversión entera pura (D-03): `amountCents` en unidad menor de `fromScale`
 * → unidad menor de `toScale`, con rate destino/unidad de origen. Rechaza
 * importes no enteros, escalas inválidas y resultados fuera del entero seguro.
 */
export function convertCents(
  amountCents: number,
  rate: RationalRate,
  fromScale: number,
  toScale: number,
): number {
  if (!Number.isSafeInteger(amountCents)) {
    throw new Error(`Unsafe amount: ${amountCents}`);
  }
  assertRate(rate);
  assertScale(fromScale);
  assertScale(toScale);
  const numerator = BigInt(amountCents) * BigInt(rate.num) * SCALE_POW[toScale];
  const denominator = BigInt(rate.den) * SCALE_POW[fromScale];
  return roundDivAwayFromZero(numerator, denominator);
}

/**
 * Entrada de importe consciente de escala (D-02): parsea un decimal positivo
 * a unidad menor y RECHAZA decimales sobrantes en lugar de redondear.
 */
export function parseMinorUnits(input: string, scale: number): number {
  assertScale(scale);
  const raw = input.trim().replace(/[$,\s]/g, '');
  const match = /^(\d+)(?:\.(\d*))?$/.exec(raw);
  if (!match) {
    throw new Error(`Invalid amount: "${input}"`);
  }
  const [, intPart, fracPart = ''] = match;
  if (fracPart.length > scale) {
    throw new Error(`Too many decimals for scale ${scale}: "${input}"`);
  }
  const padded = fracPart + '0'.repeat(scale);
  const value = Number(intPart) * 10 ** scale + Number(padded.slice(0, scale));
  if (!Number.isSafeInteger(value)) {
    throw new Error(`Amount out of safe integer range: "${input}"`);
  }
  return value;
}

// Compatibilidad P1: helpers de visualización. D-01 congela la divisa en cada
// registro, así que la preferencia de visualización nunca recalcula importes;
// la conversión real (P2-03) va por convertCents.
export function baseToDisplayCents(baseCents: number, _currency?: Currency, _rate?: number): number {
  return baseCents;
}

export function displayToBaseCents(displayCents: number, _currency?: Currency, _rate?: number): number {
  return displayCents;
}
