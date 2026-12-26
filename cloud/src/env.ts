export interface Env {
  DB: D1Database;
  GOOGLE_CLIENT_ID: string;
  GOOGLE_CLIENT_SECRET: string;
  /** Firma la cookie temporal del inicio de sesión. */
  SIGNING_KEY: string;
  /** Opt-in explícito; ausente equivale a desactivado. */
  ASSISTANT_ENABLED?: string;
  ASSISTANT_RECEIPTS_ENABLED?: string;
  ASSISTANT_PROVIDER_KEY?: string;
  ASSISTANT_MODEL?: string;
  /** Modelo que responde el chat cuando se agota el cupo del principal. Vacío: sin respaldo. */
  ASSISTANT_FALLBACK_MODEL?: string;
  ASSISTANT_PROVIDER_NAME?: string;
  ASSISTANT_ENDPOINT?: string;
  ASSISTANT_QUOTA: DurableObjectNamespace;
  ASSISTANT_DATA_POLICY_VERSION?: string;
  ASSISTANT_TURN_CREDITS?: string;
  ASSISTANT_GLOBAL_DAILY_TURNS?: string;
  /** "off": sin cuota diaria por persona ni global. */
  ASSISTANT_DAILY_LIMITS?: string;
  /** Web Push (secretos). Sin ellos no hay avisos en la PWA. Ver scripts/vapid.mjs. */
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  /** JSON de la cuenta de servicio de Firebase (secreto): push a Android. */
  FCM_SERVICE_ACCOUNT?: string;
  /** Solo para las pruebas: un Google de mentira. */
  GOOGLE_AUTH_URL?: string;
  GOOGLE_TOKEN_URL?: string;
}

export class HttpError extends Error {
  constructor(readonly status: number, readonly code: string) {
    super(code);
  }
}

export const DAY = 86_400_000;

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return raw(JSON.stringify(body), status, headers);
}

export function raw(body: string, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(body, {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...headers,
    },
  });
}
