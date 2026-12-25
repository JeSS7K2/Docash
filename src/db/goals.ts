import { Q, type Database } from '@nozbe/watermelondb';
import type Goal from './models/Goal';
import type Account from './models/Account';
import { getScopedSignedTotal } from './queries';
import { isValidCurrencyCode } from '../utils/fx';
import { findRecord } from './records';

export const MAX_GOAL_NAME_LENGTH = 40;

/** Divisa contable efectiva de una meta: el legado NULL es el consolidado USD (D-11). */
export const LEGACY_GOAL_CURRENCY = 'USD';

export interface GoalInput {
  name: string;
  targetCents: number;
  /** null = indefinido. */
  deadline?: number | null;
  /** Si true, cuenta el saldo total (no solo lo ahorrado desde su creación). */
  includeBalance?: boolean;
  /** Alcance D-11: cuenta concreta (congela su divisa) o consolidado. */
  accountId?: string | null;
  /** Divisa contable del consolidado; legado USD. */
  currency?: string;
}

function cleanName(name: string): string {
  const trimmed = (name ?? '').trim();
  if (!trimmed) {
    throw new Error('Goal name is required');
  }
  return trimmed.slice(0, MAX_GOAL_NAME_LENGTH);
}

export async function getGoals(db: Database): Promise<Goal[]> {
  return db.get<Goal>('goals').query(Q.sortBy('created_at', Q.desc)).fetch();
}

export async function createGoal(db: Database, input: GoalInput): Promise<Goal> {
  if (!Number.isInteger(input.targetCents) || input.targetCents <= 0) {
    throw new Error(`Goal target must be a positive integer of cents, got: ${input.targetCents}`);
  }
  const now = Date.now();
  return db.write(async () => {
    // La divisa de una cuenta se congela al crear la meta (D-11).
    let currency = input.currency ?? LEGACY_GOAL_CURRENCY;
    if (input.accountId) {
      const account = await findRecord<Account>(db, 'accounts', input.accountId);
      currency = account.currency;
    }
    if (!isValidCurrencyCode(currency)) {
      throw new Error(`Unknown goal currency: "${currency}"`);
    }
    return db.get<Goal>('goals').create(g => {
      g.name = cleanName(input.name);
      g.targetCents = input.targetCents;
      if (input.deadline) {
        g.deadline = input.deadline;
      }
      if (input.includeBalance) {
        g.includeBalance = true;
      }
      if (input.accountId) {
        g.accountId = input.accountId;
      }
      g.currencyCode = currency;
      g.createdAt = now;
      g.updatedAt = now;
    });
  });
}

export async function removeGoal(db: Database, id: string): Promise<void> {
  await db.write(async () => {
    const goal = await findRecord<Goal>(db, 'goals', id);
    await goal.markAsDeleted();
  });
}

/**
 * Progreso en la divisa contable de la meta (D-11): solo gasto e ingreso de su
 * alcance (cuenta concreta o consolidado por divisa). Las patas de
 * transferencia nunca cuentan (evita computar una transferencia interna como
 * ingreso). Cambiar tasas FX no afecta: nada se reconvierte.
 */
export async function getGoalProgressCents(db: Database, goal: Goal): Promise<number> {
  const from = goal.includeBalance ? 0 : goal.createdAt;
  const to = goal.deadline ?? Date.now();
  return getScopedSignedTotal(db, { from, to: to + 1 }, goal.currencyCode ?? LEGACY_GOAL_CURRENCY, goal.accountId ?? null);
}
