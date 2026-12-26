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
  ASSISTANT_PROVIDER_NAME?: string;
  ASSISTANT_ENDPOINT?: string;
  ASSISTANT_QUOTA: DurableObjectNamespace;
  ASSISTANT_DATA_POLICY_VERSION?: string;
  ASSISTANT_TURN_CREDITS?: string;
  ASSISTANT_GLOBAL_DAILY_TURNS?: string;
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
