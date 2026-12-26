import { useSettings } from '../state/useSettings';
import type { Database } from '@nozbe/watermelondb';
import { BASE_CURRENCY } from '../utils/currency';
import Account from './models/Account';
import Category, { type CategoryKind } from './models/Category';
import User from './models/User';
import { withId } from './records';

/** Bloques de la lista completa de categorías. `custom` = creadas por la persona. */
export type CategoryGroup = 'food' | 'home' | 'transport' | 'personal' | 'leisure' | 'income' | 'custom';

export interface SeedCategory {
  id: string;
  name: string;
  /** Nombre en español: evita duplicar una categoría que la persona ya creó a mano. */
  nameEs: string;
  icon: string;
  color: string;
  kind: CategoryKind;
  group: CategoryGroup;
  sortOrder: number;
}

const seed = (
  id: string, name: string, nameEs: string, icon: string, color: string,
  kind: CategoryKind, group: CategoryGroup, sortOrder: number,
): SeedCategory => ({ id, name, nameEs, icon, color, kind, group, sortOrder });

// Categorías precargadas (is_system=1). Se pueden quitar de las listas, nunca
// borrar. Las 11 originales conservan id, orden y color; el resto va después.
export const SYSTEM_CATEGORIES: SeedCategory[] = [
  seed('cat_food', 'Food', 'Comida', '🍔', '#FF7043', 'expense', 'food', 0),
  seed('cat_transport', 'Transport', 'Transporte', '🚌', '#29B6F6', 'expense', 'transport', 1),
  seed('cat_home', 'Home', 'Casa', '🏠', '#AB47BC', 'expense', 'home', 2),
  seed('cat_fun', 'Entertainment', 'Ocio', '🎮', '#EC407A', 'expense', 'leisure', 3),
  seed('cat_health', 'Health', 'Salud', '💊', '#66BB6A', 'expense', 'personal', 4),
  seed('cat_clothes', 'Clothes', 'Ropa', '👕', '#FFA726', 'expense', 'personal', 5),
  seed('cat_bills', 'Bills', 'Servicios', '💡', '#78909C', 'expense', 'home', 6),
  seed('cat_edu', 'Education', 'Educación', '📚', '#5C6BC0', 'expense', 'leisure', 7),
  seed('cat_other_exp', 'Other', 'Otros', '⋯', '#BDBDBD', 'expense', 'leisure', 8),
  seed('cat_salary', 'Salary', 'Salario', '💼', '#26A69A', 'income', 'income', 9),
  seed('cat_extra', 'Extra', 'Extra', '💵', '#9CCC65', 'income', 'income', 10),
  seed('cat_groceries', 'Groceries', 'Supermercado', 'shopping_cart', '#FF8A65', 'expense', 'food', 101),
  seed('cat_coffee', 'Coffee', 'Café', 'local_cafe', '#A1887F', 'expense', 'food', 102),
  seed('cat_delivery', 'Delivery', 'A domicilio', 'two_wheeler', '#F4511E', 'expense', 'food', 103),
  seed('cat_rent', 'Rent', 'Alquiler', 'key', '#7E57C2', 'expense', 'home', 104),
  seed('cat_internet', 'Internet', 'Internet', 'wifi', '#42A5F5', 'expense', 'home', 105),
  seed('cat_furniture', 'Furniture', 'Muebles', 'chair', '#8D6E63', 'expense', 'home', 106),
  seed('cat_cleaning', 'Cleaning', 'Limpieza', 'cleaning_services', '#4DB6AC', 'expense', 'home', 107),
  seed('cat_repairs', 'Repairs', 'Arreglos', 'build', '#90A4AE', 'expense', 'home', 108),
  seed('cat_pets', 'Pets', 'Mascotas', 'pets', '#D4A373', 'expense', 'home', 109),
  seed('cat_fuel', 'Fuel', 'Gasolina', 'local_gas_station', '#26C6DA', 'expense', 'transport', 110),
  seed('cat_bus', 'Bus', 'Autobús', 'directions_bus', '#0288D1', 'expense', 'transport', 111),
  seed('cat_taxi', 'Taxi', 'Taxi', 'local_taxi', '#FBC02D', 'expense', 'transport', 112),
  seed('cat_gym', 'Gym', 'Gimnasio', 'fitness_center', '#9CCC65', 'expense', 'personal', 113),
  seed('cat_beauty', 'Beauty', 'Belleza', 'content_cut', '#F06292', 'expense', 'personal', 114),
  seed('cat_travel', 'Travel', 'Viajes', 'flight', '#5C9DED', 'expense', 'leisure', 115),
  seed('cat_sales', 'Sales', 'Ventas', 'sell', '#66BB6A', 'income', 'income', 116),
  seed('cat_interest', 'Interest', 'Intereses', 'percent', '#4DB6AC', 'income', 'income', 117),
];

const GROUP_BY_ID = new Map(SYSTEM_CATEGORIES.map(c => [c.id, c.group]));

export function categoryGroupOf(id: string): CategoryGroup {
  return GROUP_BY_ID.get(id) ?? 'custom';
}

export const DEFAULT_ACCOUNT = {
  id: 'acc_cash',
  name: 'Cash',
  icon: '💵',
  currency: BASE_CURRENCY,
  initialBalance: 0,
} as const;

function prepareSystemCategory(db: Database, c: SeedCategory): Category {
  return withId(
    db.get<Category>('categories').prepareCreate(r => {
      r.name = c.name;
      r.icon = c.icon;
      r.color = c.color;
      r.kind = c.kind;
      r.sortOrder = c.sortOrder;
      r.isSystem = true;
    }),
    c.id,
  );
}

const sameName = (a: string, b: string) => a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();

/**
 * Añade a instalaciones existentes las categorías precargadas que les faltan.
 * Idempotente. No toca las que ya están (tampoco las quitadas, que siguen
 * quitadas) ni duplica una que la persona haya creado con el mismo nombre.
 */
export async function ensureSystemCategories(db: Database): Promise<number> {
  return db.write(async () => {
    const existing = await db.get<Category>('categories').query().fetch();
    const ids = new Set(existing.map(c => c.id));
    const missing = SYSTEM_CATEGORIES.filter(c =>
      !ids.has(c.id) &&
      !existing.some(e => e.kind === c.kind && !e.isSystem && (sameName(e.name, c.name) || sameName(e.name, c.nameEs))));
    if (missing.length > 0) {
      await db.batch(missing.map(c => prepareSystemCategory(db, c)));
    }
    return missing.length;
  });
}

/**
 * Siembra usuario + cuenta Cash + categorías precargadas. Idempotente: si ya hay
 * categorías, no hace nada. Retorna true si sembró.
 */
export async function seedDatabase(db: Database): Promise<boolean> {
  const existing = await db.get<Category>('categories').query().fetchCount();
  if (existing > 0) {
    return false;
  }
  const now = Date.now();
  await db.write(async () => {
    await db.batch(
      withId(
        db.get<User>('users').prepareCreate(u => {
          u.baseCurrency = BASE_CURRENCY;
          u.createdAt = now;
        }),
        'user_default',
      ),
      withId(
        db.get<Account>('accounts').prepareCreate(a => {
          // La cuenta inicial nace en el idioma de la app; después es un nombre de la persona.
          a.name = useSettings.getState().locale === 'es' ? 'Efectivo' : DEFAULT_ACCOUNT.name;
          a.icon = DEFAULT_ACCOUNT.icon;
          a.currency = DEFAULT_ACCOUNT.currency;
            a.currencyScale = 2;
          a.initialBalance = DEFAULT_ACCOUNT.initialBalance;
          a.isArchived = false;
          a.sortOrder = 0;
          a.createdAt = now;
          a.updatedAt = now;
        }),
        DEFAULT_ACCOUNT.id,
      ),
      ...SYSTEM_CATEGORIES.map(c => prepareSystemCategory(db, c)),
    );
  });
  return true;
}
