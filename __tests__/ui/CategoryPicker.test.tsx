import React from 'react';
import { Alert, Platform } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { Database } from '@nozbe/watermelondb';
import { getBudgets, setBudget } from '../../src/db/budgets';
import type Category from '../../src/db/models/Category';
import { createRecurringRule } from '../../src/db/recurring';
import { seedDatabase } from '../../src/db/seed';
import { createTestDatabase } from '../../src/db/testDb';
import { useEntry } from '../../src/state/useEntry';
import EntrySheet from '../../src/ui/components/EntrySheet';

jest.mock('@gluestack-ui/themed', () => jest.requireActual('../helpers/gluestackMock'));
jest.mock('@react-native-community/datetimepicker', () => ({
  __esModule: true, default: () => null, DateTimePickerAndroid: { open: jest.fn() },
}));

let db: Database;
const hidden = async (id: string) => Boolean((await db.get<Category>('categories').find(id)).isHidden);

async function openEntry() {
  useEntry.getState().openSheet('expense');
  const screen = render(<EntrySheet db={db} presentation="page" />);
  await waitFor(() => expect(screen.getByTestId('category-quick-cat_food')).toBeTruthy());
  return screen;
}

beforeEach(async () => {
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
  useEntry.setState({ drafts: { expense: '0', income: '0' } });
  db = createTestDatabase();
  await seedDatabase(db);
});

describe('entry category row', () => {
  it('shows four categories and moves one chosen from the full list to the front', async () => {
    const screen = await openEntry();
    expect(screen.getAllByTestId(/^category-quick-/)).toHaveLength(4);
    expect(screen.queryByTestId('category-quick-cat_taxi')).toBeNull();
    fireEvent.press(screen.getByTestId('category-select'));
    fireEvent.press(screen.getByTestId('category-option-cat_taxi'));
    const row = screen.getAllByTestId(/^category-quick-/);
    expect(row).toHaveLength(4);
    expect(row[0].props.testID).toBe('category-quick-cat_taxi');
  });

  it('types the amount with the in-app numpad', async () => {
    const screen = await openEntry();
    for (const key of ['1', '2', '.', '8', '0', '9']) {
      fireEvent.press(screen.getByTestId(`num-${key}`));
    }
    expect(screen.getByTestId('entry-amount').props.value).toBe('12.80');
    fireEvent.press(screen.getByTestId('num-back'));
    expect(screen.getByTestId('entry-amount').props.value).toBe('12.8');
  });
});

describe('removing categories', () => {
  it('removes a preloaded category, warns about recurring payments and undoes it', async () => {
    await createRecurringRule(db, {
      accountId: 'acc_cash', categoryId: 'cat_pets', kind: 'expense', amountCents: 900, frequency: 'monthly',
    });
    const screen = await openEntry();
    fireEvent.press(screen.getByTestId('category-select'));
    fireEvent.press(screen.getByTestId('category-edit'));
    fireEvent.press(screen.getByTestId('category-remove-cat_pets'));
    await waitFor(() => expect(screen.getByText('Removed Pets. Its recurring payments will still be recorded.')).toBeTruthy());
    expect(await hidden('cat_pets')).toBe(true);
    expect(screen.getByTestId('category-restore-cat_pets')).toBeTruthy();
    fireEvent.press(screen.getByTestId('category-undo'));
    await waitFor(() => expect(screen.getByTestId('category-remove-cat_pets')).toBeTruthy());
    expect(await hidden('cat_pets')).toBe(false);
  });

  it('asks before removing a category that has a budget', async () => {
    await setBudget(db, 'cat_taxi', 5000);
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const screen = await openEntry();
    fireEvent.press(screen.getByTestId('category-select'));
    fireEvent.press(screen.getByTestId('category-edit'));
    fireEvent.press(screen.getByTestId('category-remove-cat_taxi'));
    await waitFor(() => expect(alert).toHaveBeenCalledTimes(1));
    expect(await hidden('cat_taxi')).toBe(false);
    alert.mock.calls[0][2]?.find(button => button.style === 'destructive')?.onPress?.();
    await waitFor(async () => expect(await hidden('cat_taxi')).toBe(true));
    expect(await getBudgets(db)).toHaveLength(0);
    alert.mockRestore();
  });

  it('deselects the chosen category when it is removed, and never offers to remove Other', async () => {
    const screen = await openEntry();
    fireEvent.press(screen.getByTestId('category-quick-cat_food'));
    fireEvent.press(screen.getByTestId('category-select'));
    fireEvent.press(screen.getByTestId('category-edit'));
    expect(screen.getByTestId('category-remove-cat_other_exp').props.accessibilityState.disabled).toBe(true);
    fireEvent.press(screen.getByTestId('category-remove-cat_food'));
    await waitFor(() => expect(Boolean(screen.queryByTestId('category-quick-cat_food'))).toBe(false));
    expect(screen.getByTestId('entry-submit').props.accessibilityState.disabled).toBe(true);
  });
});
