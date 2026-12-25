import React from 'react';
import { Platform } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { describe, expect, it, jest } from '@jest/globals';
import EntrySheet from '../src/ui/components/EntrySheet';
import { seedDatabase } from '../src/db/seed';
import { createTestDatabase } from '../src/db/testDb';
import { useEntry } from '../src/state/useEntry';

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
jest.mock('../src/ui/components/AccountPicker', () => {
  const MockReact = require('react');
  const { Pressable, View } = require('react-native');
  return {
    __esModule: true,
    default: ({ onClose }: { onClose: () => void }) =>
      MockReact.createElement(
        View,
        { testID: 'account-picker-mounted' },
        MockReact.createElement(Pressable, { testID: 'account-picker-close', onPress: onClose }),
      ),
  };
});
jest.mock('../src/ui/components/CurrencyPicker', () => {
  const MockReact = require('react');
  const { Pressable, View } = require('react-native');
  return {
    __esModule: true,
    default: ({ onClose }: { onClose: () => void }) =>
      MockReact.createElement(
        View,
        { testID: 'currency-picker-mounted' },
        MockReact.createElement(Pressable, { testID: 'currency-picker-close', onPress: onClose }),
      ),
  };
});

describe('EntrySheet picker mounting', () => {
  it('mounts each picker only while it is open', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
    const db = createTestDatabase();
    await seedDatabase(db);
    useEntry.getState().openSheet('expense');
    const screen = render(<EntrySheet db={db} />);

    await waitFor(() => expect(screen.getByText('Cash')).toBeTruthy());
    expect(screen.queryByTestId('account-picker-mounted')).toBeNull();
    expect(screen.queryByTestId('currency-picker-mounted')).toBeNull();

    fireEvent.press(screen.getByTestId('entry-account'));
    expect(screen.getByTestId('account-picker-mounted')).toBeTruthy();
    expect(screen.queryByTestId('currency-picker-mounted')).toBeNull();
    fireEvent.press(screen.getByTestId('account-picker-close'));
    expect(screen.queryByTestId('account-picker-mounted')).toBeNull();

    fireEvent.press(screen.getByTestId('fx-currency'));
    expect(screen.getByTestId('currency-picker-mounted')).toBeTruthy();
    expect(screen.queryByTestId('account-picker-mounted')).toBeNull();
    fireEvent.press(screen.getByTestId('currency-picker-close'));
    expect(screen.queryByTestId('currency-picker-mounted')).toBeNull();
  });
});
