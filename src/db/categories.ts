import { Q, type Database } from '@nozbe/watermelondb';
import type { DirtyRaw } from '@nozbe/watermelondb/RawRecord';
import type Budget from './models/Budget';
import type Category from './models/Category';
import type { CategoryKind } from './models/Category';
import type RecurringRule from './models/RecurringRule';
import type Subscription from './models/Subscription';
import type Transaction from './models/Transaction';
import { findRecord, forgetDeletions, plainRow } from './records';

/** Siempre queda una salida: estas no se pueden quitar. */
const PROTECTED_CATEGORY_IDS = new Set(['cat_other_exp', 'cat_extra']);

/** Movimientos recientes que se miran para saber qué categorías se usan más. */
const USAGE_SAMPLE = 200;

export interface CreateCategoryInput {
  name: string;
  icon: string;
  kind: CategoryKind;
}

export interface CategoryUsage {
  budgets: number;
  /** Reglas recurrentes activas y suscripciones no canceladas: se siguen anotando. */
  recurring: number;
}

export function canHideCategory(id: string): boolean {
  return !PROTECTED_CATEGORY_IDS.has(id);
}

export async function createCategory(
  db: Database,
  input: CreateCategoryInput,
): Promise<Category> {
  const name = input.name.trim();
  if (!name) {
    throw new Error('Category name is required');
  }
  const categories = await db.get<Category>('categories').query().fetch();
  const sortOrder = categories.reduce((max, category) => Math.max(max, category.sortOrder), -1) + 1;
  return db.write(() =>
    db.get<Category>('categories').create(category => {
      category.name = name;
      category.icon = input.icon;
      category.color = input.kind === 'expense' ? '#D32F2F' : '#2E7D32';
      category.kind = input.kind;
      category.sortOrder = sortOrder;
      category.isSystem = false;
    }),
  );
}

/**
 * Todas las categorías de un tipo, quitadas incluidas, con las más usadas
 * primero. La UI separa visibles y quitadas con `isHidden`.
 */
export async function getCategoriesByUsage(db: Database, kind: CategoryKind): Promise<Category[]> {
  const [categories, recent] = await Promise.all([
    db.get<Category>('categories').query(Q.where('kind', kind), Q.sortBy('sort_order', Q.asc)).fetch(),
    db.get<Transaction>('transactions')
      .query(Q.where('kind', kind), Q.sortBy('occurred_on', Q.desc), Q.take(USAGE_SAMPLE))
      .fetch(),
  ]);
  const uses = new Map<string, number>();
  for (const tx of recent) {
    if (tx.categoryId) {
      uses.set(tx.categoryId, (uses.get(tx.categoryId) ?? 0) + 1);
    }
  }
  return categories
    .filter(category => category.id !== 'cat_other_inc')
    .sort((a, b) => (uses.get(b.id) ?? 0) - (uses.get(a.id) ?? 0) || a.sortOrder - b.sortOrder);
}

export async function getCategoryUsage(db: Database, id: string): Promise<CategoryUsage> {
  const [budgets, rules, subscriptions] = await Promise.all([
    db.get<Budget>('budgets').query(Q.where('category_id', id)).fetchCount(),
    db.get<RecurringRule>('recurring_rules').query(Q.where('category_id', id), Q.where('active', true)).fetchCount(),
    db.get<Subscription>('subscriptions').query(Q.where('category_id', id), Q.where('status', Q.notEq('cancelled'))).fetchCount(),
  ]);
  return { budgets, recurring: rules + subscriptions };
}

/**
 * Quita una categoría de las listas. No borra nada del historial: movimientos,
 * reglas recurrentes y suscripciones la conservan y se siguen anotando. Su
 * presupuesto sí se elimina (la UI lo confirma antes). Todo en un solo batch;
 * devuelve los presupuestos eliminados para poder deshacer.
 */
export async function hideCategory(db: Database, id: string): Promise<DirtyRaw[]> {
  if (!canHideCategory(id)) {
    throw new Error(`Category cannot be removed: ${id}`);
  }
  return db.write(async () => {
    const category = await findRecord<Category>(db, 'categories', id);
    const budgets = await db.get<Budget>('budgets').query(Q.where('category_id', id)).fetch();
    const removed = budgets.map(budget => ({ ...budget._raw }) as DirtyRaw);
    await db.batch([
      category.prepareUpdate(row => { row.isHidden = true; }),
      ...budgets.map(budget => budget.prepareMarkAsDeleted()),
    ]);
    return removed;
  });
}

/** Devuelve una categoría a las listas; `budgets` son los que entregó hideCategory. */
export async function restoreCategory(db: Database, id: string, budgets: DirtyRaw[] = []): Promise<void> {
  await db.write(async () => {
    const category = await findRecord<Category>(db, 'categories', id);
    const collection = db.get<Budget>('budgets');
    await forgetDeletions(db, 'budgets', budgets.map(raw => raw.id));
    await db.batch([
      category.prepareUpdate(row => { row.isHidden = false; }),
      ...budgets.map(raw => collection.prepareCreateFromDirtyRaw(plainRow(raw))),
    ]);
  });
}
