import { seedDatabase } from '../../src/db/seed';
import { createTestDatabase } from '../../src/db/testDb';
import { commitMovement } from '../../src/assistant/commitMovement';
import { prepareMovementConfirmation } from '../../src/assistant/confirmMovement';

const proposal = { version: 1, kind: 'expense', amountCents: 1250, accountId: 'acc_cash', categoryId: 'cat_food', occurredOn: 1760000000000 };

describe('commitMovement', () => {
  it('commits an exactly confirmed expense using the local writer', async () => {
    const db = createTestDatabase();
    await seedDatabase(db);
    const prepared = prepareMovementConfirmation(proposal, 'profile-a');
    if (!prepared.ok) throw new Error('expected valid confirmation');
    const commit = () => commitMovement(db, proposal, 'profile-a', prepared.confirmation, 'execution-1');
    const [result, replay] = await Promise.all([commit(), commit()]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.transaction.kind).toBe('expense');
      expect(result.transaction.amountCents).toBe(1250);
      expect(result.transaction.amountSigned).toBe(-1250);
      expect(replay).toEqual(result);
      await db.write(() => result.transaction.markAsDeleted());
      expect(await commit()).toEqual({ ok: false, reason: 'execution_conflict' });
    }
  });

  it('rejects changed or cross-scope confirmation without writing', async () => {
    const db = createTestDatabase();
    await seedDatabase(db);
    const prepared = prepareMovementConfirmation(proposal, 'profile-a');
    if (!prepared.ok) throw new Error('expected valid confirmation');
    expect(await commitMovement({ ...db, write: jest.fn() } as never, { ...proposal, amountCents: 1300 }, 'profile-a', prepared.confirmation, 'execution-1')).toEqual({ ok: false, reason: 'stale_confirmation' });
  });
});
