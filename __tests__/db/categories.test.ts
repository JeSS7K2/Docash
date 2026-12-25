import type { Database } from '@nozbe/watermelondb';
import { exportData, importData } from '../../src/db/backup';
import { getBudgets, setBudget } from '../../src/db/budgets';
import {
  createCategory, getCategoriesByUsage, getCategoryUsage, hideCategory, restoreCategory,
} from '../../src/db/categories';
import type Category from '../../src/db/models/Category';
import type Transaction from '../../src/db/models/Transaction';
import { createTransaction } from '../../src/db/operations';
import { createRecurringRule, runDueRecurring } from '../../src/db/recurring';
import { ensureSystemCategories, seedDatabase, SYSTEM_CATEGORIES } from '../../src/db/seed';
import { createTestDatabase } from '../../src/db/testDb';

const ORIGINAL = 11;
let db: Database;
const find = (id: string) => db.get<Category>('categories').find(id);
const spend = (categoryId: string) =>
  createTransaction(db, { accountId: 'acc_cash', categoryId, kind: 'expense', amountCents: 500 });

beforeEach(async () => {
  db = createTestDatabase();
  await seedDatabase(db);
});

/** Deja la base como la de quien instaló antes de ampliar la lista. */
async function keepOnlyOriginal(): Promise<void> {
  const added = SYSTEM_CATEGORIES.slice(ORIGINAL).map(c => c.id);
  await db.write(async () => {
    for (const id of added) {
      await (await find(id)).destroyPermanently();
    }
  });
}

describe('ensureSystemCategories', () => {
  it('adds only the missing categories and is idempotent', async () => {
    await keepOnlyOriginal();
    expect(await ensureSystemCategories(db)).toBe(SYSTEM_CATEGORIES.length - ORIGINAL);
    expect(await ensureSystemCategories(db)).toBe(0);
    expect(await db.get('categories').query().fetchCount()).toBe(SYSTEM_CATEGORIES.length);
  });

  it('does not duplicate a category the person already created with the same name', async () => {
    await keepOnlyOriginal();
    await createCategory(db, { name: ' supermercado ', icon: 'ShoppingCart', kind: 'expense' });
    await ensureSystemCategories(db);
    await expect(find('cat_groceries')).rejects.toBeDefined();
    expect((await find('cat_rent')).isSystem).toBe(true);
  });

  it('keeps removed categories removed', async () => {
    await hideCategory(db, 'cat_taxi');
    await ensureSystemCategories(db);
    expect((await find('cat_taxi')).isHidden).toBe(true);
  });
});

describe('hideCategory', () => {
  it('keeps transactions, and recurring rules keep being recorded', async () => {
    await spend('cat_pets');
    const now = Date.now();
    await createRecurringRule(db, {
      accountId: 'acc_cash', categoryId: 'cat_pets', kind: 'expense', amountCents: 900, frequency: 'daily',
    });
    expect(await getCategoryUsage(db, 'cat_pets')).toEqual({ budgets: 0, recurring: 1 });
    await hideCategory(db, 'cat_pets');
    expect(await runDueRecurring(db, now + 3 * 86_400_000)).toBeGreaterThan(0);
    const txs = await db.get<Transaction>('transactions').query().fetch();
    expect(txs.length).toBeGreaterThan(1);
    expect(txs.every(tx => tx.categoryId === 'cat_pets')).toBe(true);
  });

  it('removes its budgets and undo brings them back unchanged', async () => {
    await setBudget(db, 'cat_taxi', 7000);
    await setBudget(db, 'cat_food', 9000);
    const [before] = (await getBudgets(db)).filter(b => b.categoryId === 'cat_taxi');
    const id = before.id;
    const removed = await hideCategory(db, 'cat_taxi');
    expect((await getBudgets(db)).map(b => b.categoryId)).toEqual(['cat_food']);
    await restoreCategory(db, 'cat_taxi', removed);
    const [after] = (await getBudgets(db)).filter(b => b.categoryId === 'cat_taxi');
    expect(after).toMatchObject({ id, amountCents: 7000, period: 'monthly' });
    expect((await find('cat_taxi')).isHidden).toBe(false);
  });

  it.each(['cat_other_exp', 'cat_extra'])('never removes the fallback %s', async id => {
    await expect(hideCategory(db, id)).rejects.toThrow('cannot be removed');
    expect((await find(id)).isHidden).toBeFalsy();
  });

  it('survives a backup round trip', async () => {
    await hideCategory(db, 'cat_taxi');
    const other = createTestDatabase();
    await importData(other, await exportData(db));
    expect((await other.get<Category>('categories').find('cat_taxi')).isHidden).toBe(true);
    expect((await other.get<Category>('categories').find('cat_food')).isHidden).toBeFalsy();
  });
});

it('getCategoriesByUsage puts the most used first and falls back to the seeded order', async () => {
  await spend('cat_pets');
  await spend('cat_pets');
  await spend('cat_health');
  const ids = (await getCategoriesByUsage(db, 'expense')).map(c => c.id);
  expect(ids.slice(0, 4)).toEqual(['cat_pets', 'cat_health', 'cat_food', 'cat_transport']);
  expect(ids).not.toContain('cat_salary');
});
