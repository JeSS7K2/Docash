import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { jest } from '@jest/globals';
import AccountPicker from '../src/ui/components/AccountPicker';
import { createTestDatabase } from '../src/db/testDb';
import { seedDatabase } from '../src/db/seed';
import type Account from '../src/db/models/Account';
import { allAccountsIdForCurrency } from '../src/state/accountSelection';

jest.mock('@gluestack-ui/themed', () => jest.requireActual('./helpers/gluestackMock'));

describe('AccountPicker consolidated scope', () => {
  it('shows accounts and selects/closes from the sheet', async () => {
    const db = createTestDatabase();
    await seedDatabase(db);
    const accounts = await db.get<Account>('accounts').query().fetch();
    const onSelect = jest.fn<(id: string) => void>();
    const onClose = jest.fn<() => void>();
    const screen = render(
      <AccountPicker accounts={accounts} selectedId="acc_cash" visible onSelect={onSelect} onClose={onClose} />,
    );

    expect(screen.getByTestId('account-option-Cash')).toBeTruthy();
    fireEvent.press(screen.getByTestId('account-option-Cash'));
    expect(onSelect).toHaveBeenCalledWith('acc_cash');
    expect(onClose).toHaveBeenCalled();
  });

  it('announces and selects the consolidated scope for one currency', async () => {
    const db = createTestDatabase();
    await seedDatabase(db);
    const accounts = await db.get<Account>('accounts').query().fetch();
    const onSelect = jest.fn<(id: string) => void>();
    const onClose = jest.fn<() => void>();
    const screen = render(
      <AccountPicker accounts={accounts} selectedId="acc_cash" consolidatedCurrency="USD" visible onSelect={onSelect} onClose={onClose} />,
    );

    fireEvent.press(screen.getByLabelText('Total · USD'));
    expect(onSelect).toHaveBeenCalledWith(allAccountsIdForCurrency('USD'));
    expect(onClose).toHaveBeenCalled();
  });
});
