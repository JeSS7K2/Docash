import { compactionBatch, contextFor } from '../../src/assistant/compaction';
import type { ChatMessage } from '../../src/assistant/threadStorage';

const chat = (count: number, content = 'hola'): ChatMessage[] =>
  Array.from({ length: count }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: `${content} ${i}` }));

it('sends long conversations whole until they pass the threshold', () => {
  expect(compactionBatch(chat(40))).toBeNull();
  expect(contextFor(chat(40), 'nuevo')).toHaveLength(40);
});

it('summarizes the older messages and keeps the recent ones', () => {
  const messages = chat(42);
  const batch = compactionBatch(messages)!;
  expect(batch.folded).toHaveLength(26);
  expect(batch.transcript).toContain('user: hola 0');
  const after = messages.map(item => (batch.folded.includes(item) ? { ...item, folded: true } : item));
  expect(contextFor(after, 'nuevo')[0].content).toBe('hola 26');
  expect(compactionBatch(after)).toBeNull();
});

it('stays within the server limits with very long messages', () => {
  const messages = chat(30, 'x'.repeat(5_000));
  const context = contextFor(messages, 'y'.repeat(6_000));
  expect(context.reduce((size, item) => size + item.content.length, 6_000)).toBeLessThanOrEqual(40_000);
  expect(compactionBatch(messages)!.transcript.length).toBeLessThanOrEqual(32_000);
});
