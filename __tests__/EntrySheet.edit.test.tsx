import React from 'react';
import { Platform } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { describe, expect, it, jest } from '@jest/globals';
import EntrySheet from '../src/ui/components/EntrySheet';
import { seedDatabase } from '../src/db/seed';
import { createTestDatabase } from '../src/db/testDb';
import { useEntry } from '../src/state/useEntry';
import { createTransaction } from '../src/db/operations';
import { createAccount, setAccountArchived } from '../src/db/accounts';
import { getAccountBalance } from '../src/db/queries';
import { useFilters } from '../src/state/useFilters';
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
// Este archivo cubre el comportamiento legado con los flags apagados.
jest.mock('../src/config/flags', () => ({
  ACCOUNTS_UI: false,
  TRANSFERS_UI: false,
  SUBSCRIPTIONS_UI: false,
  MOCK_DATA: false,
}));

describe('EntrySheet (edit)', () => {
  it('persists an edited amount', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
    const db = createTestDatabase();
    await seedDatabase(db);
    const tx = await createTransaction(db, {
      accountId: 'acc_cash',
      categoryId: 'cat_food',
      kind: 'expense',
      amountCents: 1000,
    });
    useEntry.getState().openEdit({
      id: tx.id,
      kind: 'expense',
      amountCents: 1000,
      categoryId: 'cat_food',
      note: '',
      occurredOn: tx.occurredOn,
    });

    const screen = render(<EntrySheet db={db} />);
    await waitFor(() => expect(screen.getByTestId('entry-amount').props.value).toBe('10'));

    fireEvent.changeText(screen.getByTestId('entry-amount'), '25');
    await waitFor(() => expect(screen.getByTestId('entry-amount').props.value).toBe('25'));

    fireEvent.press(screen.getByTestId('entry-submit'));

    await waitFor(async () => {
      const updated = await db.get<Transaction>('transactions').find(tx.id);
      expect(updated.amountCents).toBe(2500);
      expect(updated.amountSigned).toBe(-2500);
    });
    const account = (await db.get<Account>('accounts').query().fetch())[0];
    expect(await getAccountBalance(db, account)).toBe(-2500);
  });

  it('keeps the historical account when editing a movement', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
    const db = createTestDatabase();
    await seedDatabase(db);
    const bank = await createAccount(db, { name: 'Bank' });
    const tx = await createTransaction(db, { accountId: 'acc_cash', categoryId: 'cat_food', kind: 'expense', amountCents: 1000 });
    useEntry.getState().openEdit({ id: tx.id, kind: 'expense', amountCents: 1000, categoryId: 'cat_food' });
    const screen = render(<EntrySheet db={db} />);
    await waitFor(() => expect(screen.getByTestId('entry-amount').props.value).toBe('10'));
    fireEvent.changeText(screen.getByTestId('entry-amount'), '12');
    fireEvent.press(screen.getByTestId('entry-submit'));
    await waitFor(async () => expect((await db.get<Transaction>('transactions').find(tx.id)).amountCents).toBe(1200));
    expect((await db.get<Transaction>('transactions').find(tx.id)).accountId).toBe('acc_cash');
    expect(bank.id).not.toBe('acc_cash');
  });

  it('does not save a draft to another account when its displayed account is archived', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
    const db = createTestDatabase();
    await seedDatabase(db);
    await createAccount(db, { name: 'Bank' });
    useEntry.getState().openSheet('expense');
    const screen = render(<EntrySheet db={db} />);
    await waitFor(() => expect(screen.getByTestId('entry-amount').props.value).toBe('0'));
    fireEvent.changeText(screen.getByTestId('entry-amount'), '23');
    fireEvent.press(screen.getByTestId('category-select'));
    fireEvent.press(screen.getByTestId('category-option-cat_food'));
    await setAccountArchived(db, 'acc_cash', true);

    fireEvent.press(screen.getByTestId('entry-submit'));

    await waitFor(() => expect(screen.getByTestId('entry-amount').props.value).toBe('23'));
    expect(await db.get<Transaction>('transactions').query().fetchCount()).toBe(0);
    expect(useEntry.getState().open).toBe(true);
  });

  it('keeps the opening account when the external account filter changes', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
    const db = createTestDatabase();
    await seedDatabase(db);
    const bank = await createAccount(db, { name: 'Bank' });
    useFilters.getState().setAccountId('acc_cash');
    useEntry.getState().openSheet('expense');
    const screen = render(<EntrySheet db={db} />);
    await waitFor(() => expect(screen.getByTestId('entry-amount').props.value).toBe('0'));
    fireEvent.changeText(screen.getByTestId('entry-amount'), '19');
    fireEvent.press(screen.getByTestId('category-select'));
    fireEvent.press(screen.getByTestId('category-option-cat_food'));

    useFilters.getState().setAccountId(bank.id);
    fireEvent.press(screen.getByTestId('entry-submit'));

    await waitFor(async () => expect(await db.get<Transaction>('transactions').query().fetchCount()).toBe(1));
    const [saved] = await db.get<Transaction>('transactions').query().fetch();
    expect(saved.accountId).toBe('acc_cash');
    expect(saved.amountCents).toBe(1900);
  });

  it('does not choose a new account on retry after the draft target disappears', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
    const db = createTestDatabase();
    await seedDatabase(db);
    const bank = await createAccount(db, { name: 'Bank' });
    useFilters.getState().setAccountId('acc_cash');
    useEntry.getState().openSheet('expense');
    const screen = render(<EntrySheet db={db} />);
    await waitFor(() => expect(screen.getByTestId('entry-amount').props.value).toBe('0'));
    fireEvent.changeText(screen.getByTestId('entry-amount'), '27');
    fireEvent.press(screen.getByTestId('category-select'));
    fireEvent.press(screen.getByTestId('category-option-cat_food'));
    await setAccountArchived(db, 'acc_cash', true);

    fireEvent.press(screen.getByTestId('entry-submit'));
    await waitFor(() => expect(screen.getByTestId('entry-amount').props.value).toBe('27'));
    useFilters.getState().setAccountId(bank.id);
    fireEvent.press(screen.getByTestId('entry-submit'));

    expect(await db.get<Transaction>('transactions').query().fetchCount()).toBe(0);
    expect(useEntry.getState().open).toBe(true);
    expect(screen.getByTestId('entry-amount').props.value).toBe('27');
  });

  it('ignores a stale MMKV account filter while ACCOUNTS_UI is disabled', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
    const db = createTestDatabase();
    await seedDatabase(db);
    const bank = await createAccount(db, { name: 'Bank' });
    useFilters.getState().setAccountId(bank.id);
    useEntry.getState().openSheet('expense');
    const screen = render(<EntrySheet db={db} />);
    await waitFor(() => expect(screen.getByTestId('entry-amount').props.value).toBe('0'));
    fireEvent.changeText(screen.getByTestId('entry-amount'), '8');
    fireEvent.press(screen.getByTestId('category-select'));
    fireEvent.press(screen.getByTestId('category-option-cat_food'));
    fireEvent.press(screen.getByTestId('entry-submit'));
    await waitFor(async () => expect(await db.get<Transaction>('transactions').query().fetchCount()).toBe(1));
    const [saved] = await db.get<Transaction>('transactions').query().fetch();
    expect(saved.accountId).toBe('acc_cash');
  });
});
