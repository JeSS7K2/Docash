import React from 'react';
import { Platform } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { describe, expect, it, jest } from '@jest/globals';
import EntrySheet from '../src/ui/components/EntrySheet';
import { seedDatabase } from '../src/db/seed';
import { createTestDatabase } from '../src/db/testDb';
import { useEntry } from '../src/state/useEntry';
import { createAccount, setAccountArchived } from '../src/db/accounts';
import { useFilters } from '../src/state/useFilters';
import { allAccountsIdForCurrency } from '../src/state/accountSelection';
import type Transaction from '../src/db/models/Transaction';
import type Account from '../src/db/models/Account';

jest.mock('@gluestack-ui/themed', () => jest.requireActual('./helpers/gluestackMock'));
jest.mock('@react-native-community/datetimepicker', () => ({
  __esModule: true,
  default: () => null,
  DateTimePickerAndroid: { open: jest.fn() },
}));
jest.mock('../src/db/database', () => ({
  ensurePerformanceSetup: jest.fn<() => Promise<void>>().mockResolvedValue(undefined),
}));
jest.mock('../src/config/flags', () => ({
  ACCOUNTS_UI: true,
  TRANSFERS_UI: false,
  MOCK_DATA: false,
}));

describe('EntrySheet account selection from a currency total', () => {
  it('uses a concrete account in the selected currency, not the first of another currency', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
    const db = createTestDatabase();
    await seedDatabase(db);
    const cash = await db.get<Account>('accounts').find('acc_cash');
    await db.write(async () => { await cash.update(row => { row.currency = 'EUR'; }); });
    const bank = await createAccount(db, { name: 'USD bank' });
    useFilters.getState().setAccountId(allAccountsIdForCurrency('USD'));
    useEntry.getState().openSheet('expense');
    const screen = render(<EntrySheet db={db} />);
    await waitFor(() => expect(screen.getByTestId('entry-amount').props.value).toBe('0'));
    fireEvent.changeText(screen.getByTestId('entry-amount'), '15');
    fireEvent.press(screen.getByTestId('category-select'));
    fireEvent.press(screen.getByTestId('category-option-cat_food'));
    fireEvent.press(screen.getByTestId('entry-submit'));
    await waitFor(async () => expect(await db.get<Transaction>('transactions').query().fetchCount()).toBe(1));
    const [saved] = await db.get<Transaction>('transactions').query().fetch();
    expect(saved.accountId).toBe(bank.id);
    expect(saved.accountId).not.toBe('acc_cash');
  });

  it('does not save into another currency when the selected total group disappears', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
    const db = createTestDatabase();
    await seedDatabase(db);
    const cash = await db.get<Account>('accounts').find('acc_cash');
    await db.write(async () => { await cash.update(row => { row.currency = 'EUR'; }); });
    const bank = await createAccount(db, { name: 'USD bank' });
    useFilters.getState().setAccountId(allAccountsIdForCurrency('USD'));
    useEntry.getState().openSheet('expense');
    const screen = render(<EntrySheet db={db} />);
    await waitFor(() => expect(screen.getByTestId('entry-amount').props.value).toBe('0'));
    fireEvent.changeText(screen.getByTestId('entry-amount'), '31');
    fireEvent.press(screen.getByTestId('category-select'));
    fireEvent.press(screen.getByTestId('category-option-cat_food'));
    await setAccountArchived(db, bank.id, true);
    fireEvent.press(screen.getByTestId('entry-submit'));
    await waitFor(() => expect(screen.getByTestId('entry-amount').props.value).toBe('31'));
    expect(await db.get<Transaction>('transactions').query().fetchCount()).toBe(0);
    expect(useEntry.getState().open).toBe(true);
  });
});
