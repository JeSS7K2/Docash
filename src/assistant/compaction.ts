/** Compactación: lo antiguo de una conversación larga se resume y el resto viaja tal cual. */
import type { ChatMessage } from './threadStorage';

/** A partir de cuántos mensajes (o caracteres) sin resumir se compacta. */
const COMPACT_AFTER = 40;
const COMPACT_AFTER_CHARS = 30_000;
const KEEP_RECENT = 16;

// Límites del servidor.
const MAX_CONTEXT = 56;
const CONTEXT_CHARS = 39_000;
const MESSAGE_CHARS = 2_000;
const TRANSCRIPT_CHARS = 32_000;
export const MAX_SUMMARY = 2_000;

const pending = (messages: ChatMessage[]) => messages.filter(item => !item.folded);

/** Los mensajes recientes sin resumir que caben junto al nuevo, del más antiguo al último. */
export function contextFor(messages: ChatMessage[], message: string): Array<{ role: ChatMessage['role']; content: string }> {
  const context: Array<{ role: ChatMessage['role']; content: string }> = [];
  let room = CONTEXT_CHARS - message.length;
  for (const item of pending(messages).slice(-MAX_CONTEXT).reverse()) {
    const content = item.content.slice(0, MESSAGE_CHARS);
    if (content.length > room) break;
    room -= content.length;
    context.unshift({ role: item.role, content });
  }
  return context;
}

/** Qué toca resumir ahora, o null si la conversación aún es corta. */
export function compactionBatch(messages: ChatMessage[]): { folded: ChatMessage[]; transcript: string } | null {
  const open = pending(messages);
  const length = open.reduce((total, item) => total + item.content.length, 0);
  if (open.length <= COMPACT_AFTER && length <= COMPACT_AFTER_CHARS) return null;
  const folded: ChatMessage[] = [];
  let transcript = '';
  for (const item of open.slice(0, -KEEP_RECENT)) {
    const line = `${item.role}: ${item.content.slice(0, MESSAGE_CHARS)}\n`;
    if (transcript.length + line.length > TRANSCRIPT_CHARS) break;
    transcript += line;
    folded.push(item);
  }
  return folded.length ? { folded, transcript } : null;
}
