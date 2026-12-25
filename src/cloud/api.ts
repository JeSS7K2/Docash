import { CLOUD_ORIGIN } from '../config/cloud';
import { SCHEMA_VERSION } from '../db/schema';
import { authHeaders } from './session';

const TIMEOUT_MS = 30_000;

/** `code` es el del servidor, u `offline` si no hubo respuesta. */
export class CloudError extends Error {
  constructor(readonly status: number, readonly code: string) {
    super(`Cloud ${status}: ${code}`);
  }
}

export async function cloudRequest<T>(path: string, init: { method?: string; body?: string } = {}): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    let response: Response;
    let body: unknown;
    try {
      response = await fetch(`${CLOUD_ORIGIN}${path}`, {
        ...init,
        signal: controller.signal,
        headers: { 'X-Docash': '1', 'X-Docash-Schema': String(SCHEMA_VERSION), ...(await authHeaders()) },
      });
      body = await response.json();
    } catch {
      throw new CloudError(0, 'offline');
    }
    if (!response.ok) {
      throw new CloudError(response.status, (body as { error?: string } | null)?.error ?? 'internal');
    }
    return body as T;
  } finally {
    clearTimeout(timer);
  }
}

export interface CloudUser {
  id: string;
  email: string;
  seq: number;
}

export const fetchMe = () => cloudRequest<CloudUser>('/api/me');
export const requestLogout = () => cloudRequest('/api/auth/logout', { method: 'POST' });
export const requestErase = () => cloudRequest('/api/account', { method: 'DELETE' });
