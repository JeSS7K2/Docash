import { deleteAssistantThread, readAssistantThreads, saveAssistantThread } from '../../src/assistant/threadStorage';

describe('assistant thread storage', () => {
  it('keeps separate threads for each profile and deletes only the selected thread', () => {
    const profile = 'docash-a@example.test';
    const other = 'docash-b@example.test';
    saveAssistantThread(profile, { id: 'thread-1', title: 'Receipt', messages: [{ role: 'user', content: 'Anota 12.34' }] });
    saveAssistantThread(profile, { id: 'thread-2', title: 'Report', messages: [{ role: 'assistant', content: '¿De qué mes?' }] });
    expect(readAssistantThreads(profile).map(thread => thread.id)).toEqual(['thread-2', 'thread-1']);
    expect(readAssistantThreads(other)).toEqual([]);
    expect(deleteAssistantThread(profile, 'thread-2').map(thread => thread.id)).toEqual(['thread-1']);
    expect(readAssistantThreads(profile)[0].messages[0].content).toBe('Anota 12.34');
  });

  it('keeps the latest messages and writes the same thread in place', () => {
    const profile = 'docash-c@example.test';
    const messages = Array.from({ length: 205 }, (_, i) => ({ role: 'user' as const, content: String(i) }));
    saveAssistantThread(profile, { id: 'thread-1', title: 'Long conversation', messages });
    saveAssistantThread(profile, { id: 'thread-1', title: 'Long conversation', messages: [...messages, { role: 'assistant', content: 'Done.' }] });
    expect(readAssistantThreads(profile)).toHaveLength(1);
    expect(readAssistantThreads(profile)[0].messages).toHaveLength(200);
    expect(readAssistantThreads(profile)[0].messages.at(-1)?.content).toBe('Done.');
  });
});
