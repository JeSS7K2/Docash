import { CLOUD_ORIGIN } from '../config/cloud';
import { authHeaders } from '../cloud/session';
import { cloudRequest } from '../cloud/api';
import { validateReceiptExtraction, type EditableReceiptCandidate } from './receiptExtraction';

export interface AssistantCloudConfig {
  provider: string;
  model: string;
  dataPolicyVersion: string;
  receiptsEnabled: boolean;
}

export async function fetchAssistantCloudConfig(): Promise<AssistantCloudConfig> {
  const config = await cloudRequest<Partial<AssistantCloudConfig> | null>('/api/assistant/config');
  if (!config || typeof config.provider !== 'string' || !config.provider.trim() ||
      typeof config.model !== 'string' || !config.model.trim() ||
      typeof config.dataPolicyVersion !== 'string' || !config.dataPolicyVersion.trim()) {
    throw new AssistantTransportError(502, 'invalid_response');
  }
  return {
    provider: config.provider, model: config.model, dataPolicyVersion: config.dataPolicyVersion,
    receiptsEnabled: config.receiptsEnabled === true,
  };
}

export interface AssistantTurnRequest {
  version: 1;
  turnId: string;
  conversationId?: string;
  message: string;
  context: Array<{ role: 'user' | 'assistant'; content: string }>;
  consent: { provider: string; dataPolicyVersion: string; training?: boolean };
  /** Solo cambia el tono. */
  persona?: ({ preset: string } | { custom: string }) & { name?: string };
  /** `avatar`: diseñar el avatar de una personalidad descrita. `schedule`: configurar recordatorios.
   * `compact`: resumir lo antiguo de una conversación. */
  purpose?: 'avatar' | 'schedule' | 'compact';
  /** Resumen de lo anterior de esta conversación. */
  summary?: string;
  /** JSON con cuentas, categorías y memoria: activa las acciones del agente. */
  app?: string;
  /** JSON con los resultados de la consulta que pidió el modelo. */
  data?: string;
  scheduleVersion?: 2;
  scheduleRevision?: string;
  reminders?: unknown;
  agentMessage?: unknown;
  /** Idioma de la app. */
  locale?: 'en' | 'es';
}

export interface AssistantTurnResponse {
  version: 1;
  turnId: string;
  result: unknown;
}

export class AssistantTransportError extends Error {
  constructor(readonly status: number, readonly code: string) {
    super(`Assistant ${status}: ${code}`);
    this.name = 'AssistantTransportError';
  }
}

export async function sendAssistantTurn(
  turn: AssistantTurnRequest,
  signal: AbortSignal,
  consentGiven: boolean,
  fetcher: typeof fetch = fetch,
): Promise<AssistantTurnResponse> {
  if (!consentGiven) throw new AssistantTransportError(0, 'consent_required');
  let response: Response;
  let body: unknown;
  try {
    response = await fetcher(`${CLOUD_ORIGIN}/api/assistant/turn`, {
      method: 'POST', signal, credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'X-Docash': '1', ...(await authHeaders()) },
      body: JSON.stringify(turn),
    });
  } catch (error) {
    if (signal.aborted) throw new AssistantTransportError(0, 'aborted');
    throw new AssistantTransportError(0, 'offline');
  }
  try { body = await response.json(); }
  catch { if (response.ok) throw new AssistantTransportError(502, 'invalid_response'); }
  if (!response.ok) throw new AssistantTransportError(response.status, (body as { error?: string } | null)?.error ?? 'internal');
  if (!body || typeof body !== 'object' || (body as AssistantTurnResponse).version !== 1 ||
      (body as AssistantTurnResponse).turnId !== turn.turnId || !('result' in body)) {
    throw new AssistantTransportError(502, 'invalid_response');
  }
  return body as AssistantTurnResponse;
}

export interface ReceiptRequest {
  version: 1;
  turnId: string;
  conversationId?: string;
  imageBase64: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  consent: { model: string; dataPolicyVersion: string };
}

export async function sendReceiptExtraction(
  request: ReceiptRequest,
  signal: AbortSignal,
  consentGiven: boolean,
  fetcher: typeof fetch = fetch,
): Promise<EditableReceiptCandidate> {
  if (!consentGiven) throw new AssistantTransportError(0, 'consent_required');
  let response: Response;
  try {
    response = await fetcher(`${CLOUD_ORIGIN}/api/assistant/receipt`, {
      method: 'POST', signal, credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'X-Docash': '1', ...(await authHeaders()) },
      body: JSON.stringify(request),
    });
  } catch {
    throw new AssistantTransportError(0, signal.aborted ? 'aborted' : 'offline');
  }
  let body: unknown;
  try { body = await response.json(); }
  catch { if (response.ok) throw new AssistantTransportError(502, 'invalid_response'); }
  if (!response.ok) throw new AssistantTransportError(response.status, (body as { error?: string } | null)?.error ?? 'internal');
  if (!body || typeof body !== 'object' || (body as { version?: unknown }).version !== 1 ||
      (body as { turnId?: unknown }).turnId !== request.turnId) throw new AssistantTransportError(502, 'invalid_response');
  const validated = validateReceiptExtraction((body as { candidate?: unknown }).candidate);
  if (!validated.ok) throw new AssistantTransportError(502, 'invalid_response');
  return validated.candidate;
}
