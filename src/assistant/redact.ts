/** Censura de datos sensibles. Sin dependencias: lo usan la app y el Worker. */

export const REDACTED = '[censurado]';

/** Luhn: distingue una tarjeta de un importe o un número cualquiera. */
function isCard(digits: string): boolean {
  if (digits.length < 13 || digits.length > 19) return false;
  let sum = 0;
  for (let index = 0; index < digits.length; index++) {
    let value = Number(digits[digits.length - 1 - index]);
    if (index % 2) value = value * 2 > 9 ? value * 2 - 9 : value * 2;
    sum += value;
  }
  return sum % 10 === 0;
}

const SECRET = /\b(contrase(?:ña|na)|clave|password|passcode|pin|cvv|cvc)(\s*(?:es|is|:|=)\s*|\s+)(?=\S*\d|\S{6,})([^\s,;.]+)/giu;
const CARD = /\b\d(?:[ -]?\d){12,18}\b/g;
const IBAN = /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]){11,30}\b/g;
const ACCOUNT = /\b((?:cuenta|account|routing)(?:\s+(?:bancaria|de ahorros?|corriente|number|n[uú]mero|no\.?))*\s*(?:es|is|:|#)?\s*)\d[\d -]{6,}\d/giu;
// Cédula dominicana, cédula o RIF venezolano y SSN estadounidense.
const DOCUMENT = /\b(?:\d{3}-\d{7}-\d|[VEJPG]-\d{6,9}(?:-\d)?|\d{3}-\d{2}-\d{4})\b|\b((?:c[eé]dula|pasaporte|passport|ssn)\s*(?:es|is|:|#)?\s*)[A-Z]?\d[\d -]{5,}\d/giu;

/** Lo que no debe quedar guardado ni salir del dispositivo: credenciales, tarjetas, cuentas y documentos. */
export function redactSecrets(text: string): string {
  return text
    .replace(SECRET, (_, word: string, link: string) => `${word}${link}${REDACTED}`)
    .replace(DOCUMENT, (_, label?: string) => `${label ?? ''}${REDACTED}`)
    .replace(IBAN, REDACTED)
    .replace(ACCOUNT, (_, label: string) => `${label}${REDACTED}`)
    .replace(CARD, found => (isCard(found.replace(/\D/g, '')) ? REDACTED : found));
}

const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const PHONE = /(?<![\w.,])\+?\d{0,3}[ .-]?\(?\d{3}\)?[ .-]?\d{3}[ .-]?\d{4}(?![\w.,])/g;
const AMOUNT = /(?:(?:US\$|RD\$|Bs\.?|[$€])\s?\d[\d.,]*)|(?:\b\d[\d.,]*\s?(?:US\$|RD\$|USD|DOP|VES|EUR|pesos|d[oó]lares|bol[ií]vares|dollars)\b)|(?:\b\d{3,}(?:[.,]\d+)*\b)/giu;

/**
 * Para analizar conversaciones: además quita correos, teléfonos e importes. Nombres, direcciones y
 * salud no se reconocen con patrones: se le piden al modelo (cloud/src/insights.ts).
 */
export function redactForAnalysis(text: string): string {
  return redactSecrets(text).replace(EMAIL, REDACTED).replace(PHONE, REDACTED).replace(AMOUNT, REDACTED);
}
