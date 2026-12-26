import Model from '@nozbe/watermelondb/Model';

// Se leen y escriben por `_raw` desde src/assistant/agentStore.ts: no necesitan decoradores.
export class ChatThread extends Model {
  static table = 'chat_threads';
}
export class ChatMessageRecord extends Model {
  static table = 'chat_messages';
}
export class AgentMemory extends Model {
  static table = 'agent_memories';
}
export class AgentFeedback extends Model {
  static table = 'agent_feedback';
}
