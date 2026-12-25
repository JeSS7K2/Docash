// Buffer del teclado numérico: puro, testeable, sin dependencias.
// El buffer siempre es válido para toCents ("0", "10", "10.5").
export type NumpadKey =
  | '0'
  | '1'
  | '2'
  | '3'
  | '4'
  | '5'
  | '6'
  | '7'
  | '8'
  | '9'
  | '.'
  | 'back';

const MAX_INTEGER_DIGITS = 9;
const MAX_DECIMALS = 2;

export const INITIAL_BUFFER = '0';

/** Normaliza texto proveniente del teclado nativo sin aceptar más precisión de la soportada. */
export function normalizeBuffer(value: string): string {
  const raw = value.replace(',', '.').replace(/[^\d.]/g, '');
  if (!raw) {
    return INITIAL_BUFFER;
  }
  const [rawInt = '0', ...rawDecimals] = raw.split('.');
  const intPart = (rawInt.replace(/^0+(?=\d)/, '') || '0').slice(0, MAX_INTEGER_DIGITS);
  const decimals = rawDecimals.join('').slice(0, MAX_DECIMALS);
  return raw.includes('.') ? `${intPart}.${decimals}` : intPart;
}

/** Convierte céntimos a buffer editable (8800 -> "88", 8850 -> "88.5", 8805 -> "88.05"). */
export function centsToBuffer(cents: number): string {
  return minorToBuffer(cents, 2);
}

/** Igual que centsToBuffer pero consciente de la escala de la divisa (D-02). */
export function minorToBuffer(cents: number, scale: number): string {
  const abs = Math.abs(cents);
  const div = 10 ** scale;
  const int = Math.floor(abs / div);
  const dec = abs % div;
  if (dec === 0) {
    return String(int);
  }
  const decStr = String(dec).padStart(scale, '0');
  const trimmed = dec % 10 === 0 ? decStr.slice(0, -1) : decStr;
  return `${int}.${trimmed}`;
}

/** `maxDecimals` = escala de la divisa que se captura (JPY 0, USD 2, KWD 3). */
export function applyKey(buffer: string, key: NumpadKey, maxDecimals = MAX_DECIMALS): string {
  if (key === 'back') {
    if (buffer.length <= 1) {
      return INITIAL_BUFFER;
    }
    const next = buffer.slice(0, -1);
    return next === '' || next === '-' ? INITIAL_BUFFER : next;
  }
  if (key === '.') {
    return maxDecimals === 0 || buffer.includes('.') ? buffer : `${buffer}.`;
  }
  const [intPart, decPart] = buffer.split('.');
  if (decPart !== undefined) {
    return decPart.length >= maxDecimals ? buffer : `${buffer}${key}`;
  }
  const cleanInt = intPart === '0' ? '' : intPart;
  if (cleanInt.length >= MAX_INTEGER_DIGITS) {
    return buffer;
  }
  return `${cleanInt}${key}`;
}
