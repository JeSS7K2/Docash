/** Firebase Cloud Messaging (HTTP v1) con la cuenta de servicio, usando WebCrypto. */
import { toBase64Url } from './webpush';

export interface ServiceAccount { project_id: string; client_email: string; private_key: string }

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const encoder = new TextEncoder();

export function readServiceAccount(value: string | undefined): ServiceAccount | null {
  try {
    const account = JSON.parse(value ?? '') as Partial<ServiceAccount>;
    return account.project_id && account.client_email && account.private_key ? account as ServiceAccount : null;
  } catch {
    return null;
  }
}

export async function accessToken(account: ServiceAccount, fetcher: typeof fetch, now = Date.now()): Promise<string> {
  const der = Uint8Array.from(atob(account.private_key.replace(/-----[A-Z ]+-----|\s/g, '')), char => char.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const part = (value: object) => toBase64Url(encoder.encode(JSON.stringify(value)));
  const issued = Math.floor(now / 1000);
  const unsigned = `${part({ alg: 'RS256', typ: 'JWT' })}.${part({
    iss: account.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: TOKEN_URL, iat: issued, exp: issued + 3600,
  })}`;
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, encoder.encode(unsigned));
  const response = await fetcher(TOKEN_URL, {
    method: 'POST',
    signal: AbortSignal.timeout(10_000),
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${toBase64Url(signature)}` }).toString(),
  });
  const body = await response.json().catch(() => null) as { access_token?: string } | null;
  if (!response.ok || !body?.access_token) throw new Error(`fcm_token_${response.status}`);
  return body.access_token;
}

/** Mensaje de solo datos: la app lo pinta con el nombre y el avatar del agente. */
export async function sendFcm(account: ServiceAccount, bearer: string, token: string, data: Record<string, string>, fetcher: typeof fetch): Promise<number> {
  const response = await fetcher(`https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`, {
    method: 'POST',
    signal: AbortSignal.timeout(10_000),
    headers: { Authorization: `Bearer ${bearer}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: { token, data, android: { priority: 'HIGH', ttl: '14400s' } } }),
  });
  return response.status;
}
