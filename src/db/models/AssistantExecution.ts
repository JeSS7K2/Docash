import { field, date, readonly } from '@nozbe/watermelondb/decorators';
import Model from '@nozbe/watermelondb/Model';

export default class AssistantExecution extends Model {
  static table = 'assistant_executions';
  @field('execution_id') executionId!: string;
  @field('profile_id') profileId!: string;
  @field('draft_json') draftJson!: string;
  @field('transaction_id') transactionId!: string;
  @readonly @date('created_at') createdAt!: Date;
}
