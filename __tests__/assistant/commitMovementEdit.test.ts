import { createTransaction, updateTransaction } from '../../src/db/operations';
import { seedDatabase } from '../../src/db/seed';
import { createTestDatabase } from '../../src/db/testDb';
import { commitMovementEdit, prepareMovementEditConfirmation } from '../../src/assistant/commitMovementEdit';

describe('commitMovementEdit', () => {
  it('edits a confirmed local expense and returns the same transaction on retry', async () => {
    const db = createTestDatabase();
    await seedDatabase(db);
    const tx = await createTransaction(db, { kind: 'expense', amountCents: 2500, accountId: 'acc_cash', categoryId: 'cat_food', occurredOn: 1760000000000 });
    const proposal = { version: 1, kind: 'expense', transactionId: tx.id, expectedUpdatedAt: tx.updatedAt, expectedAmountCents: tx.amountCents,
      amountCents: 3100, categoryId: 'cat_transport', note: 'bus', occurredOn: 1760100000000 } as const;
    const confirmation = prepareMovementEditConfirmation(proposal, 'profile-a');
    if (!confirmation) throw new Error('expected valid confirmation');
    const saved = await commitMovementEdit(db, proposal, 'profile-a', confirmation, 'edit-1');
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;
    expect(saved.transaction.amountCents).toBe(3100);
    expect(saved.transaction.amountSigned).toBe(-3100);
    expect(saved.transaction.categoryId).toBe('cat_transport');
    expect(saved.transaction.note).toBe('bus');
    expect(await commitMovementEdit(db, proposal, 'profile-a', confirmation, 'edit-1')).toEqual(saved);
  });

  it('rejects a stale transaction without creating a receipt', async () => {
    const db = createTestDatabase();
    await seedDatabase(db);
    const tx = await createTransaction(db, { kind: 'expense', amountCents: 2500, accountId: 'acc_cash', categoryId: 'cat_food' });
    const proposal = { version: 1, kind: 'expense', transactionId: tx.id, expectedUpdatedAt: tx.updatedAt, expectedAmountCents: tx.amountCents,
      amountCents: 3100, categoryId: 'cat_transport', note: '', occurredOn: tx.occurredOn };
    const confirmation = prepareMovementEditConfirmation(proposal, 'profile-a');
    if (!confirmation) throw new Error('expected valid confirmation');
    await updateTransaction(db, tx.id, { amountCents: 2700 });
    expect(await commitMovementEdit(db, proposal, 'profile-a', confirmation, 'edit-stale')).toEqual({ ok: false, reason: 'stale_transaction' });
  });
});
