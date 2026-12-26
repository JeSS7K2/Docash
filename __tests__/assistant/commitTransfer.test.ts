import { seedDatabase } from '../../src/db/seed';
import { createTestDatabase } from '../../src/db/testDb';
import { commitTransfer, prepareTransferConfirmation } from '../../src/assistant/commitTransfer';
import AssistantExecution from '../../src/db/models/AssistantExecution';
import TransferRecord from '../../src/db/models/TransferRecord';
import Transaction from '../../src/db/models/Transaction';
import Account from '../../src/db/models/Account';

const proposal = { version: 1, kind: 'transfer', fromAccountId: 'acc_cash', toAccountId: 'acc_bank', amountCents: 2400, feeCents: 100, note: 'Move', occurredOn: 1760000000000 };
async function addBank(db: ReturnType<typeof createTestDatabase>) {
  await db.write(() => db.get<Account>('accounts').create(a => {
    (a as unknown as { _raw: { id: string } })._raw.id = 'acc_bank';
    a.name = 'Bank'; a.icon = 'bank'; a.currency = 'USD'; a.initialBalance = 0; a.isArchived = false; a.sortOrder = 1; a.createdAt = Date.now(); a.updatedAt = Date.now();
  }));
}

describe('commitTransfer', () => {
  it('commits both same-currency legs and an idempotent receipt, then replays', async () => {
    const db = createTestDatabase(); await seedDatabase(db); await addBank(db);
    const confirmation = prepareTransferConfirmation(proposal, 'profile-a');
    if (!confirmation) throw new Error('confirmation expected');
    const [a, b] = await Promise.all([
      commitTransfer(db, proposal, 'profile-a', confirmation, 'transfer-exec-1'),
      commitTransfer(db, proposal, 'profile-a', confirmation, 'transfer-exec-1'),
    ]);
    expect(a.ok).toBe(true); expect(b.ok).toBe(true);
    const result = a.ok ? a : b.ok ? b : null;
    expect(result).not.toBeNull();
    expect(await db.get<TransferRecord>('transfers').query().fetchCount()).toBe(1);
    expect(await db.get<Transaction>('transactions').query().fetchCount()).toBe(2);
    expect(await db.get<AssistantExecution>('assistant_executions').query().fetchCount()).toBe(1);
    if (result) {
      expect(result.fromTransaction.amountSigned).toBe(-2500);
      expect(result.toTransaction.amountSigned).toBe(2400);
      expect(await commitTransfer(db, proposal, 'profile-a', confirmation, 'transfer-exec-1')).toEqual(result);
    }
  });

  it('rejects changed confirmation, missing execution ID and key reuse with different proposal', async () => {
    const db = createTestDatabase(); await seedDatabase(db); await addBank(db);
    const confirmation = prepareTransferConfirmation(proposal, 'profile-a');
    if (!confirmation) throw new Error('confirmation expected');
    expect(await commitTransfer(db, { ...proposal, amountCents: 2500 }, 'profile-a', confirmation, 'x')).toEqual({ ok: false, reason: 'stale_confirmation' });
    expect(await commitTransfer(db, proposal, 'profile-a', confirmation, '  ')).toEqual({ ok: false, reason: 'stale_confirmation' });
    expect((await commitTransfer(db, proposal, 'profile-a', confirmation, 'reuse')).ok).toBe(true);
    const changed = { ...proposal, amountCents: 2500 };
    const changedConfirmation = prepareTransferConfirmation(changed, 'profile-a');
    if (!changedConfirmation) throw new Error('confirmation expected');
    expect(await commitTransfer(db, changed, 'profile-a', changedConfirmation, 'reuse')).toEqual({ ok: false, reason: 'execution_conflict' });
  });
});
