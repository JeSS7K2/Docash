import React from 'react';
import { Platform } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { describe, expect, it, jest } from '@jest/globals';
import EntrySheet from '../src/ui/components/EntrySheet';
import { createRepeatingEntry, nextRuns } from '../src/ui/components/EntrySheet.repeat';
import { setBudget } from '../src/db/budgets';
import { seedDatabase } from '../src/db/seed';
import { createTestDatabase } from '../src/db/testDb';
import { useEntry } from '../src/state/useEntry';
import type RecurringRule from '../src/db/models/RecurringRule';

jest.mock('@gluestack-ui/themed', () => jest.requireActual('./helpers/gluestackMock'));
jest.mock('@react-native-community/datetimepicker', () => ({
  __esModule: true, default: () => null, DateTimePickerAndroid: { open: jest.fn() },
}));

describe('EntrySheet · repetir', () => {
  it('guarda el movimiento de hoy y la regla a partir del siguiente periodo', async () => {
    const db = createTestDatabase();
    await seedDatabase(db);
    const now = new Date(2026, 11, 25, 12).getTime();
    await createRepeatingEntry(db, {
      accountId: 'acc_cash', categoryId: 'cat_food', kind: 'expense', amountCents: 2500, note: 'Cuota', occurredOn: now,
    }, 'monthly', now);
    expect(await db.get('transactions').query().fetchCount()).toBe(1);
    const [rule] = await db.get<RecurringRule>('recurring_rules').query().fetch();
    expect([rule.amountCents, rule.frequency, rule.scheduleDay, rule.note]).toEqual([2500, 'monthly', 25, 'Cuota']);
    expect(new Date(rule.nextRun).toDateString()).toBe(new Date(2027, 0, 25).toDateString());
  });

  it('no rellena periodos pasados al fechar atrás', () => {
    const now = new Date(2026, 11, 25, 12).getTime();
    const [first] = nextRuns('monthly', new Date(2026, 8, 10, 12).getTime(), 1, now);
    expect(new Date(first).toDateString()).toBe(new Date(2027, 0, 10).toDateString());
  });

  it('elige la repetición en el registro y muestra lo que queda del límite', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
    const db = createTestDatabase();
    await seedDatabase(db);
    await setBudget(db, 'cat_food', 5000);
    useEntry.getState().openSheet('expense');
    const screen = render(<EntrySheet db={db} presentation="page" onOpenRecurring={() => undefined} />);
    await waitFor(() => expect(screen.getByText('Cash')).toBeTruthy());
    fireEvent.press(screen.getByTestId('category-quick-cat_food'));
    fireEvent.changeText(screen.getByTestId('entry-amount'), '10');
    await waitFor(() => expect(screen.getByTestId('entry-context').props.children).toBe('You will have $40.00 left in Food'));
    fireEvent.press(screen.getByTestId('entry-repeat'));
    fireEvent.press(screen.getByTestId('repeat-weekly'));
    fireEvent.press(screen.getByTestId('repeat-done'));
    fireEvent.press(screen.getByTestId('entry-submit'));
    await waitFor(async () => expect(await db.get('recurring_rules').query().fetchCount()).toBe(1));
    expect(await db.get('transactions').query().fetchCount()).toBe(1);
  });
});
