import { MMKV } from 'react-native-mmkv';
import type { EditableReceiptCandidate } from './receiptExtraction';

export type ChatMessage = { role: 'user' | 'assistant'; content: string; receipt?: EditableReceiptCandidate };

export interface AssistantThread {
  id: string;
  title: string;
  messages: ChatMessage[];
}

const storage = new MMKV({ id: 'docash-assistant' });
const MAX_THREADS = 20;
const MAX_MESSAGES = 40;
const keyFor = (profile: string) => `threads:v1:${profile}`;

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
