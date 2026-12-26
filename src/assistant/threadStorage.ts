import { MMKV } from 'react-native-mmkv';
import type { Emotion } from './persona';
import type { EditableReceiptCandidate } from './receiptExtraction';
import type { AgentMessage, Reminder } from './reminderPlan';

export type ChatMessage = { role: 'user' | 'assistant'; content: string; receipt?: EditableReceiptCandidate; emotion?: Emotion; reminders?: Reminder[]; agentMessage?: AgentMessage;
  /** Ya está dentro del resumen: se muestra, pero no se envía. */
  folded?: boolean };

export interface AssistantThread {
  id: string;
  title: string;
  messages: ChatMessage[];
  /** La conversación donde el agente configura recordatorios. */
  purpose?: 'schedule';
  /** Resumen de los mensajes marcados con `folded`. */
  summary?: string;
}

const storage = new MMKV({ id: 'docash-assistant' });
const MAX_THREADS = 20;
const MAX_MESSAGES = 200;
export const MAX_THREAD_MESSAGES = MAX_MESSAGES;
const keyFor = (profile: string) => `threads:v1:${profile}`;

export type AssistantConsent = 'accepted' | 'declined';

/** La decisión vale para un proveedor, modelo y versión de política concretos: si cambian, se vuelve a preguntar. */
export function readAssistantConsent(profile: string, scope: string): AssistantConsent | null {
  try {
    const saved = JSON.parse(storage.getString(`consent:v1:${profile}`) ?? 'null') as { decision?: unknown; scope?: unknown } | null;
    return saved?.scope === scope && (saved.decision === 'accepted' || saved.decision === 'declined') ? saved.decision : null;
  } catch {
    return null;
  }
}

export function saveAssistantConsent(profile: string, scope: string, decision: AssistantConsent): void {
  storage.set(`consent:v1:${profile}`, JSON.stringify({ decision, scope }));
}

export function readAssistantThreads(profile: string): AssistantThread[] {
  try {
    const payload: unknown = JSON.parse(storage.getString(keyFor(profile)) ?? '[]');
    if (!Array.isArray(payload)) return [];
    return payload.slice(0, MAX_THREADS).filter((item): item is AssistantThread =>
      !!item && typeof item.id === 'string' && typeof item.title === 'string' && Array.isArray(item.messages) &&
      item.messages.length <= MAX_MESSAGES && item.messages.every((message: unknown) => {
        if (!message || typeof message !== 'object') return false;
        const part = message as Partial<ChatMessage>;
        return (part.role === 'user' || part.role === 'assistant') && typeof part.content === 'string';
      }));
  } catch {
    return [];
  }
}

export function saveAssistantThread(profile: string, thread: AssistantThread): AssistantThread[] {
  const prior = readAssistantThreads(profile).filter(item => item.id !== thread.id);
  const next = [
    { ...thread, title: thread.title.slice(0, 80), messages: thread.messages.slice(-MAX_MESSAGES) },
    ...prior,
  ].slice(0, MAX_THREADS);
  storage.set(keyFor(profile), JSON.stringify(next));
  return next;
}

export function deleteAssistantThread(profile: string, id: string): AssistantThread[] {
  const next = readAssistantThreads(profile).filter(thread => thread.id !== id);
  storage.set(keyFor(profile), JSON.stringify(next));
  return next;
}
