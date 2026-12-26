import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { jest } from '@jest/globals';
import AccountsSheet from '../src/ui/components/AccountsSheet';
import { createTestDatabase } from '../src/db/testDb';
import { seedDatabase } from '../src/db/seed';
import type Account from '../src/db/models/Account';

jest.mock('@gluestack-ui/themed', () => jest.requireActual('./helpers/gluestackMock'));

describe('AccountsSheet', () => {
  it('creates an account with an accessible type choice and shows its balance', async () => {
    const db = createTestDatabase();
    await seedDatabase(db);
    const screen = render(<AccountsSheet db={db} />);
    fireEvent.press(screen.getByTestId('account-add'));
    fireEvent.changeText(screen.getByLabelText('Account name'), 'Savings pot');
    fireEvent.press(screen.getByLabelText('Savings'));
    fireEvent.press(screen.getByTestId('account-save'));
    await waitFor(async () => {
      const accounts = await db.get<Account>('accounts').query().fetch();
      expect(accounts.some(account => account.name === 'Savings pot' && account.icon === 'Lock')).toBe(true);
    });
    expect(screen.getByText('Savings pot')).toBeTruthy();
  });

  it('creates an account in another currency with its scale (P2-04 · D-01/D-02)', async () => {
    const db = createTestDatabase();
    await seedDatabase(db);
    const screen = render(<AccountsSheet db={db} />);
    fireEvent.press(screen.getByTestId('account-add'));
    fireEvent.changeText(screen.getByLabelText('Account name'), 'Yen wallet');
    fireEvent.press(screen.getByTestId('account-currency'));
    fireEvent.press(screen.getByTestId('fx-currency-option-JPY'));
    fireEvent.changeText(screen.getByTestId('account-opening-balance'), '1000');
    fireEvent.press(screen.getByTestId('account-save'));
    await waitFor(async () => {
      const accounts = await db.get<Account>('accounts').query().fetch();
      const jpy = accounts.find(account => account.name === 'Yen wallet');
      expect(jpy).toBeTruthy();
      if (jpy) {
        expect(jpy.currency).toBe('JPY');
        expect(jpy.currencyScale).toBe(0);
        expect(jpy.initialBalance).toBe(1000);
      }
    });
  });
});
