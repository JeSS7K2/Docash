import type { Database } from '@nozbe/watermelondb';
import { createAccount, setAccountArchived } from '../../src/db/accounts';
import { budgetScopeOf, getBudgetProgressCents, getBudgets, removeBudget, setBudget } from '../../src/db/budgets';
import { createTransaction } from '../../src/db/operations';
import { seedDatabase } from '../../src/db/seed';
import { createTestDatabase } from '../../src/db/testDb';
import { createTransfer } from '../../src/db/transfers';

let db: Database;

beforeEach(async () => {
  db = createTestDatabase();
  await seedDatabase(db);
});

describe('budgets', () => {
  it('upserts a budget per category', async () => {
    await setBudget(db, 'cat_food', 20000);
    await setBudget(db, 'cat_food', 25000);
    const all = await getBudgets(db);
    expect(all).toHaveLength(1);
    expect(all[0].amountCents).toBe(25000);
    // El legado sin alcance es el consolidado USD (D-11).
    expect(budgetScopeOf(all[0])).toEqual({ accountId: null, currency: 'USD' });
  });

  it('setting 0 removes the budget', async () => {
    await setBudget(db, 'cat_food', 20000);
    await setBudget(db, 'cat_food', 0);
    await expect(getBudgets(db)).resolves.toHaveLength(0);
  });

  it('rejects negative budgets', async () => {
    await expect(setBudget(db, 'cat_food', -1)).rejects.toThrow();
  });

  it('removeBudget deletes it', async () => {
    await setBudget(db, 'cat_food', 10000);
    await removeBudget(db, 'cat_food');
    await expect(getBudgets(db)).resolves.toHaveLength(0);
  });

  it('keeps one row per category and scope (account vs consolidated)', async () => {
    const eur = await createAccount(db, { name: 'Euro', currency: 'EUR' });
    await setBudget(db, 'cat_food', 5000);
    await setBudget(db, 'cat_food', 8000, 'monthly', 1, 'day', { accountId: eur.id, currency: 'EUR' });
    await setBudget(db, 'cat_food', 3000, 'monthly', 1, 'day', { accountId: null, currency: 'EUR' });
    const all = await getBudgets(db);
    expect(all).toHaveLength(3);
    // Reeditar el mismo alcance actualiza su fila sin duplicar.
    await setBudget(db, 'cat_food', 9000, 'monthly', 1, 'day', { accountId: eur.id, currency: 'EUR' });
    await expect(getBudgets(db)).resolves.toHaveLength(3);
    const eurBudget = (await getBudgets(db)).find(b => b.accountId === eur.id);
    expect(eurBudget?.amountCents).toBe(9000);
    // La divisa del presupuesto se congela con la de la cuenta (D-11).
    expect(eurBudget?.currencyCode).toBe('EUR');
  });

  it('setting 0 only removes the scoped budget', async () => {
    const eur = await createAccount(db, { name: 'Euro', currency: 'EUR' });
    await setBudget(db, 'cat_food', 5000);
    await setBudget(db, 'cat_food', 8000, 'monthly', 1, 'day', { accountId: eur.id, currency: 'EUR' });
    await setBudget(db, 'cat_food', 0, 'monthly', 1, 'day', { accountId: eur.id, currency: 'EUR' });
    const all = await getBudgets(db);
    expect(all).toHaveLength(1);
    expect(budgetScopeOf(all[0])).toEqual({ accountId: null, currency: 'USD' });
  });

  it('progress never sums currencies: account scope counts only its account and currency', async () => {
    const eur = await createAccount(db, { name: 'Euro', currency: 'EUR' });
    const now = Date.now();
    // Gasto USD en la misma categoría: no entra en el presupuesto EUR.
    await createTransaction(db, { accountId: 'acc_cash', categoryId: 'cat_food', kind: 'expense', amountCents: 7000, occurredOn: now });
    await createTransaction(db, { accountId: eur.id, categoryId: 'cat_food', kind: 'expense', amountCents: 2500, occurredOn: now });
    const budget = await setBudget(db, 'cat_food', 8000, 'monthly', 1, 'day', { accountId: eur.id, currency: 'EUR' });
    expect(await getBudgetProgressCents(db, budget!)).toBe(2500);
  });

  it('consolidated scope includes archived account history in its currency', async () => {
    const eur = await createAccount(db, { name: 'Euro', currency: 'EUR' });
    const now = Date.now();
    await createTransaction(db, { accountId: eur.id, categoryId: 'cat_food', kind: 'expense', amountCents: 2500, occurredOn: now });
    await setAccountArchived(db, eur.id, true);
    const budget = await setBudget(db, 'cat_food', 8000, 'monthly', 1, 'day', { accountId: null, currency: 'EUR' });
    expect(await getBudgetProgressCents(db, budget!)).toBe(2500);
  });

  it('excludes transfer legs from the budget spend', async () => {
    const bank = await createAccount(db, { name: 'Bank' });
    const now = Date.now();
    await createTransfer(db, { fromAccountId: 'acc_cash', toAccountId: bank.id, amountCents: 5000, occurredOn: now });
    const consolidated = await setBudget(db, 'cat_food', 8000, 'monthly', 1, 'day', { accountId: null, currency: 'USD' });
    expect(await getBudgetProgressCents(db, consolidated!)).toBe(0);
  });
});
