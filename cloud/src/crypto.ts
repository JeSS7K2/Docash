const encoder = new TextEncoder();

export function base64url(bytes: ArrayBuffer | Uint8Array): string {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  return btoa(String.fromCharCode(...view)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromBase64url(text: string): Uint8Array {
  return Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), char => char.charCodeAt(0));
}

export const randomToken = () => base64url(crypto.getRandomValues(new Uint8Array(32)));

export async function sha256(text: string): Promise<string> {
  return base64url(await crypto.subtle.digest('SHA-256', encoder.encode(text)));
}

const hmacKey = (secret: string) =>
  crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);

/** Texto firmado: `datos.firma`. No oculta el contenido, solo impide alterarlo. */
export async function sign(secret: string, value: unknown): Promise<string> {
  const body = base64url(encoder.encode(JSON.stringify(value)));
  return `${body}.${base64url(await crypto.subtle.sign('HMAC', await hmacKey(secret), encoder.encode(body)))}`;
}

export async function unsign<T>(secret: string, text: string): Promise<T | null> {
  const [body, signature] = text.split('.');
  if (!body || !signature) { return null; }
  try {
    const valid = await crypto.subtle.verify('HMAC', await hmacKey(secret), fromBase64url(signature), encoder.encode(body));
    return valid ? JSON.parse(new TextDecoder().decode(fromBase64url(body))) as T : null;
  } catch {
    return null;
  }
}
