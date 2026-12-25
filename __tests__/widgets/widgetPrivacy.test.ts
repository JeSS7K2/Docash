/**
 * W-01: privacidad del widget.
 * - El snapshot se redacta ANTES de MMKV cuando el saldo está oculto
 *   (preferencia o bloqueo de seguridad), sin filtrar presupuestos, metas,
 *   flujo ni notas.
 * - La caché antigua se invalida cuando cambia la visibilidad.
 * - El handler headless respeta el bloqueo al renderizar QuickAdd.
 */
import { beforeEach, describe, expect, it } from '@jest/globals';
import type React from 'react';
import type { Database } from '@nozbe/watermelondb';
import { MMKV } from 'react-native-mmkv';

// Mock con getNumber (jest.setup.js no lo trae y widgetState lo usa).
jest.mock('react-native-mmkv', () => {
  const stores = new Map<string, Map<string, string | number>>();
  // eslint-disable-next-line @typescript-eslint/no-shadow -- mock propio del módulo
  class MMKV {
    id: string;
    constructor(options?: { id?: string }) {
      this.id = options?.id ?? 'default';
      if (!stores.has(this.id)) {
        stores.set(this.id, new Map());
      }
    }
    private map() {
      return stores.get(this.id)!;
    }
    getString(key: string) {
      const value = this.map().get(key);
      return typeof value === 'string' ? value : undefined;
    }
    getNumber(key: string) {
      const value = this.map().get(key);
      return typeof value === 'number' ? value : undefined;
    }
    set(key: string, value: string | number) {
      this.map().set(key, value);
    }
    delete(key: string) {
      this.map().delete(key);
    }
  }
  return { MMKV };
});

import { createTestDatabase } from '../../src/db/testDb';
import { seedDatabase } from '../../src/db/seed';
import { createTransaction } from '../../src/db/operations';
import { setBudget } from '../../src/db/budgets';
import { createGoal } from '../../src/db/goals';
import { useSettings } from '../../src/state/useSettings';
import {
  isWidgetBalanceVisible,
  readWidgetSnapshot,
  redactWidgetSnapshot,
  saveWidgetSnapshot,
  type WidgetSnapshot,
} from '../../src/state/widgetData';
import { buildWidgetSnapshot } from '../../src/widgets/build-snapshot';
import { slideKeys } from '../../src/widgets/SlideshowWidget';
import { widgetTaskHandler } from '../../src/widgets/widget-task-handler';

function visibleSnapshot(): WidgetSnapshot {
  return {
    balanceCents: 4150,
    currency: 'USD',
    rate: 1,
    locale: 'en',
    showBalance: true,
    dark: false,
    budgets: [{ categoryId: 'cat_food', name: 'Food', spentCents: 123, limitCents: 2500, period: 'monthly' }],
    goals: [{ name: 'Ahorro', targetCents: 5000, progressCents: 100 }],
    streak: null,
    flow: [{ dayMs: 0, incomeCents: 50, expenseCents: 20 }],
    categories: [],
    notes: ['nota secreta'],
  };
}

describe('W-01 widget privacy', () => {
  beforeEach(() => {
    new MMKV({ id: 'docash-widget' }).delete('snapshot');
    useSettings.setState({ widgetShowBalance: true, securityEnabled: false, noteHistory: [] });
  });

  it('isWidgetBalanceVisible combines the preference and the security lock', () => {
    useSettings.setState({ widgetShowBalance: true, securityEnabled: false });
    expect(isWidgetBalanceVisible()).toBe(true);
    useSettings.setState({ widgetShowBalance: false, securityEnabled: false });
    expect(isWidgetBalanceVisible()).toBe(false);
    useSettings.setState({ widgetShowBalance: true, securityEnabled: true });
    expect(isWidgetBalanceVisible()).toBe(false);
  });

  it('buildWidgetSnapshot redacts balance, budgets, goals, flow and notes when hidden', async () => {
    const db: Database = createTestDatabase();
    await seedDatabase(db);
    const when = Date.now();
    await createTransaction(db, { accountId: 'acc_cash', categoryId: 'cat_salary', kind: 'income', amountCents: 5000, occurredOn: when });
    await setBudget(db, 'cat_food', 2500);
    await createGoal(db, { name: 'Ahorro', targetCents: 5000 });
    useSettings.setState({ widgetShowBalance: false, securityEnabled: false, noteHistory: ['nota secreta'] });

    const snapshot = await buildWidgetSnapshot(db, false, null);

    expect(snapshot.showBalance).toBe(false);
    expect(snapshot.balanceCents).toBe(0);
    expect(snapshot.budgets).toEqual([]);
    expect(snapshot.goals).toEqual([]);
    expect(snapshot.flow).toEqual([]);
    expect(snapshot.notes).toEqual([]);
  });

  it('buildWidgetSnapshot keeps amounts when the balance is visible', async () => {
    const db: Database = createTestDatabase();
    await seedDatabase(db);
    const when = Date.now();
    await createTransaction(db, { accountId: 'acc_cash', categoryId: 'cat_salary', kind: 'income', amountCents: 5000, occurredOn: when });
    await setBudget(db, 'cat_food', 2500);
    useSettings.setState({ widgetShowBalance: true, securityEnabled: false, noteHistory: ['nota'] });

    const snapshot = await buildWidgetSnapshot(db, false, null);

    expect(snapshot.showBalance).toBe(true);
    expect(snapshot.balanceCents).toBeGreaterThan(0);
    expect(snapshot.budgets).toHaveLength(1);
    expect(snapshot.notes).toEqual(['nota']);
  });

  it('buildWidgetSnapshot redacts when the security lock is active even with the preference on', async () => {
    const db: Database = createTestDatabase();
    await seedDatabase(db);
    await createTransaction(db, { accountId: 'acc_cash', categoryId: 'cat_salary', kind: 'income', amountCents: 5000, occurredOn: Date.now() });
    useSettings.setState({ widgetShowBalance: true, securityEnabled: true });

    const snapshot = await buildWidgetSnapshot(db, false, null);

    expect(snapshot.showBalance).toBe(false);
    expect(snapshot.balanceCents).toBe(0);
    expect(snapshot.flow).toEqual([]);
  });

  it('saveWidgetSnapshot redacts before MMKV even if the caller passes amounts', () => {
    useSettings.setState({ widgetShowBalance: false, securityEnabled: false });
    saveWidgetSnapshot(visibleSnapshot());

    const raw = new MMKV({ id: 'docash-widget' }).getString('snapshot')!;
    expect(raw).not.toContain('9999');
    expect(raw).not.toContain('nota secreta');
    const stored = JSON.parse(raw) as WidgetSnapshot;
    expect(stored.showBalance).toBe(false);
    expect(stored.budgets).toEqual([]);
    expect(stored.goals).toEqual([]);
    expect(stored.flow).toEqual([]);
    expect(stored.notes).toEqual([]);
  });

  it('saveWidgetSnapshot stores the real snapshot when visible', () => {
    useSettings.setState({ widgetShowBalance: true, securityEnabled: false });
    saveWidgetSnapshot(visibleSnapshot());

    const stored = readWidgetSnapshot();
    expect(stored).not.toBeNull();
    expect(stored!.balanceCents).toBe(4150);
    expect(stored!.budgets).toHaveLength(1);
    expect(stored!.notes).toEqual(['nota secreta']);
  });

  it('purges immediately on lock and sanitizes legacy snapshots marked hidden', () => {
    const cache = new MMKV({ id: 'docash-widget' });
    useSettings.setState({ widgetShowBalance: true, securityEnabled: false });
    saveWidgetSnapshot(visibleSnapshot());
    useSettings.setState({ securityEnabled: true });
    expect(cache.getString('snapshot')).toBeUndefined();
    cache.set('snapshot', JSON.stringify({ ...visibleSnapshot(), showBalance: false }));
    expect(readWidgetSnapshot()).toMatchObject({ balanceCents: 0, notes: [], flow: [], goals: [], budgets: [] });
    expect(cache.getString('snapshot')).not.toContain('nota secreta');
  });

  it('readWidgetSnapshot invalidates a cache saved under a different visibility', () => {
    useSettings.setState({ widgetShowBalance: true, securityEnabled: false });
    saveWidgetSnapshot(visibleSnapshot());
    expect(readWidgetSnapshot()).not.toBeNull();

    // El usuario oculta el saldo: la caché antigua (con importes) muere.
    useSettings.setState({ widgetShowBalance: false });
    expect(readWidgetSnapshot()).toBeNull();
    expect(new MMKV({ id: 'docash-widget' }).getString('snapshot')).toBeUndefined();

    // Y al revés: un snapshot censurado no sirve cuando vuelve a mostrarse.
    saveWidgetSnapshot(visibleSnapshot());
    useSettings.setState({ widgetShowBalance: true, securityEnabled: true });
    expect(readWidgetSnapshot()).toBeNull();
  });

  it('redactWidgetSnapshot keeps non-financial data (categories, streak)', () => {
    const snapshot = {
      ...visibleSnapshot(),
      categories: [{ id: 'cat_food', name: 'Food', kind: 'expense' }],
      streak: { enabled: true, currentStreak: 3, bestStreak: 5, todayConfirmed: true, week: [] },
    };
    const redacted = redactWidgetSnapshot(snapshot);
    expect(redacted.categories).toHaveLength(1);
    expect(redacted.streak!.currentStreak).toBe(3);
    expect(redacted.balanceCents).toBe(0);
    expect(redacted.notes).toEqual([]);
  });

  it('slideKeys hides budgets, goals and flow cards when the balance is hidden', () => {
    expect(slideKeys(visibleSnapshot())).toEqual(['balance', 'budgets', 'goals', 'streak', 'flow']);

    const hidden = { ...visibleSnapshot(), showBalance: false, streak: null };
    expect(slideKeys(hidden)).toEqual(['balance']);

    const hiddenWithStreak = { ...hidden, streak: { enabled: true, currentStreak: 2, bestStreak: 2, todayConfirmed: true, week: [] } };
    expect(slideKeys(hiddenWithStreak)).toEqual(['balance', 'streak']);
  });

  it('headless handler renders a redacted snapshot for QuickAdd while locked', async () => {
    useSettings.setState({ widgetShowBalance: true, securityEnabled: true, noteHistory: ['nota secreta'] });

    let captured: React.ReactElement<{ snapshot: WidgetSnapshot }> | null = null;
    await widgetTaskHandler({
      widgetInfo: {
        widgetName: 'QuickAddWidget',
        widgetId: 1,
        width: 320,
        height: 100,
        screenInfo: { screenHeightDp: 800, screenWidthDp: 400, density: 2, densityDpi: 400 },
      },
      widgetAction: 'WIDGET_ADDED',
      renderWidget: element => {
        captured = element as React.ReactElement<{ snapshot: WidgetSnapshot }>;
      },
    });

    expect(captured).not.toBeNull();
    const snapshot = captured!.props.snapshot;
    expect(snapshot.showBalance).toBe(false);
    expect(snapshot.balanceCents).toBe(0);
    expect(snapshot.budgets).toEqual([]);
    expect(snapshot.goals).toEqual([]);
    expect(snapshot.flow).toEqual([]);
    expect(snapshot.notes).toEqual([]);
  });
});
