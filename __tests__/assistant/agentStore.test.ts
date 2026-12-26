import { loadThreads, persistThread, readRatings, removeThread, saveRating } from '../../src/assistant/agentStore';
import { createTestDatabase } from '../../src/db/testDb';

const long = 'á'.repeat(2500);
const thread = {
  id: 't1', title: 'Comida', messages: [
    { id: 'm1', role: 'user' as const, content: 'mi pin 4821' },
    { id: 'm2', role: 'assistant' as const, content: long, emotion: 'happy' as const },
  ],
};

it('guarda por cuenta, censura, parte lo largo y vuelve igual', async () => {
  const db = createTestDatabase();
  await persistThread(db, 'ana', thread, 'v1');
  await persistThread(db, 'ana', thread);
  const [saved] = await loadThreads(db, 'ana');
  expect(saved.messages).toEqual([
    { id: 'm1', role: 'user', content: 'mi pin [censurado]' },
    { id: 'm2', role: 'assistant', content: long, emotion: 'happy' },
  ]);
  expect((await db.get('chat_messages').query().fetch()).length).toBe(5);
  expect((await db.get('chat_threads').find('t1') as unknown as { _raw: { terms_version: string } })._raw.terms_version).toBe('v1');
  expect(await loadThreads(db, 'otra')).toEqual([]);
});

it('una valoración por respuesta, y borrar el hilo se lleva todo', async () => {
  const db = createTestDatabase();
  await persistThread(db, 'ana', thread);
  const rate = (rating: 'up' | 'down' | null) => saveRating(db, { profile: 'ana', threadId: 't1', messageId: 'm2', rating });
  await rate('up');
  await rate('down');
  expect(await readRatings(db, 't1')).toEqual({ m2: 'down' });
  await rate(null);
  expect(await readRatings(db, 't1')).toEqual({});
  await rate('up');
  await removeThread(db, 't1');
  expect(await loadThreads(db, 'ana')).toEqual([]);
  expect(await readRatings(db, 't1')).toEqual({});
});

it('una tarjeta grande no se pierde, ni al cambiar de estado o encogerse', async () => {
  const db = createTestDatabase();
  const card = (state: 'pending' | 'done', size: number) => ({ id: 'c1', title: 'x', messages: [
    { id: 'm1', role: 'assistant' as const, content: 'Propongo', actions: { state, ops: [],
      lines: Array.from({ length: size }, (_, index) => ({ text: `Añadir ${index} ${'á'.repeat(90)}` })) } },
    { id: 'm2', role: 'user' as const, content: 'ok' },
  ] });
  for (const thread of [card('pending', 10), card('done', 40), card('done', 1)]) {
    await persistThread(db, 'ana', thread);
    const [saved] = await loadThreads(db, 'ana');
    expect(saved.messages).toEqual(thread.messages);
  }
  const stored = await db.get('chat_messages').query().fetch();
  expect(Math.max(...stored.map(row => JSON.stringify(row._raw).length))).toBeLessThan(3500);
});
