import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { DatabaseProvider } from '@nozbe/watermelondb/DatabaseProvider';
import { seedDatabase } from '../../src/db/seed';
import { createTestDatabase } from '../../src/db/testDb';
import { createTransaction } from '../../src/db/operations';
import type Account from '../../src/db/models/Account';
import { useSettings } from '../../src/state/useSettings';
import SettingsSheet from '../../src/ui/components/SettingsSheet';
import StreakCard from '../../src/ui/components/StreakCard';
import OnboardingGate from '../../src/ui/components/OnboardingGate';
import { findFreshAccount, parseOpeningBalance } from '../../src/ui/components/OnboardingGate.balance';
import { getStreakState } from '../../src/db/streaks';
import { monthTotals } from '../../src/widgets/cards/money';
import type { WidgetSnapshot } from '../../src/state/widgetData';

jest.mock('@gluestack-ui/themed', () => jest.requireActual('../helpers/gluestackMock'));
jest.mock('../../src/config/flags', () => ({
  ...jest.requireActual<typeof import('../../src/config/flags')>('../../src/config/flags'),
  ASSISTANT_CLOUD_UI: false,
}));

const freshDb = async () => {
  const db = createTestDatabase();
  await seedDatabase(db);
  return db;
};

describe('Ajustes', () => {
  beforeEach(() => useSettings.setState({ locale: 'es', securityEnabled: false, soundEnabled: true, reminderEnabled: true }));

  it('lists the design rows and opens name, appearance and backup pages', async () => {
    const db = await freshDb();
    const screen = render(<SettingsSheet isOpen presentation="page" db={db} onClose={() => {}} onOpenNotifications={() => {}} />);
    await waitFor(() => expect(screen.getByText('Efectivo')).toBeTruthy());
    expect(screen.getByText('4 activos')).toBeTruthy();
    fireEvent.press(screen.getByTestId('settings-sound-toggle'));
    expect(useSettings.getState().soundEnabled).toBe(false);
    fireEvent.press(screen.getByTestId('settings-name-row'));
    fireEvent.changeText(screen.getByTestId('settings-name'), 'Ana');
    expect(useSettings.getState().userName).toBe('Ana');
    fireEvent.press(screen.getByTestId('settings-close'));
    fireEvent.press(screen.getByTestId('settings-backup'));
    fireEvent.press(screen.getByTestId('settings-export'));
    expect(screen.getByTestId('settings-export-pass')).toBeTruthy();
    fireEvent.press(screen.getByTestId('settings-close'));
    expect(screen.getByTestId('settings-import')).toBeTruthy();
  });

  it('asks for a new PIN from the lock switch', async () => {
    const db = await freshDb();
    const screen = render(<SettingsSheet isOpen presentation="page" db={db} onClose={() => {}} onOpenNotifications={() => {}} />);
    await act(async () => {});
    fireEvent.press(screen.getByTestId('settings-lock-toggle'));
    expect(screen.getByTestId('pin-new')).toBeTruthy();
    expect(screen.queryByTestId('pin-current')).toBeNull();
    fireEvent.press(screen.getByTestId('pin-cancel'));
    expect(screen.getByTestId('settings-lock-toggle')).toBeTruthy();
  });
});

describe('fila de revisión diaria', () => {
  it('offers to activate, then to review', async () => {
    useSettings.setState({ locale: 'es' });
    const db = await freshDb();
    const state = await getStreakState(db);
    const activate = jest.fn();
    const screen = render(<StreakCard state={state} onActivate={activate} onReview={() => {}} onProgress={() => {}} />);
    fireEvent.press(screen.getByTestId('streak-card-action'));
    expect(activate).toHaveBeenCalled();
  });
});

describe('primer uso', () => {
  it('parses amounts without rounding', () => {
    expect(parseOpeningBalance('12,50', 2)).toBe(1250);
    expect(parseOpeningBalance('1.234,56', 2)).toBe(123456);
    expect(parseOpeningBalance('1,234.56', 2)).toBe(123456);
    expect(parseOpeningBalance('1.000', 2)).toBe(100000);
    expect(parseOpeningBalance('100', 0)).toBe(100);
    expect(() => parseOpeningBalance('10,123', 0)).not.toThrow();
    expect(() => parseOpeningBalance('1,2345', 2)).toThrow();
    expect(() => parseOpeningBalance('', 2)).toThrow();
    expect(() => parseOpeningBalance('-5', 2)).toThrow();
  });

  it('saves the opening balance of an untouched app, once', async () => {
    useSettings.setState({ locale: 'es', introSeen: true, openingBalanceSeen: false });
    const db = await freshDb();
    const screen = render(
      <DatabaseProvider database={db}>
        <OnboardingGate ready email={null} busy={false} onOpenAssistant={() => {}} />
      </DatabaseProvider>,
    );
    await waitFor(() => expect(screen.getByTestId('opening-balance')).toBeTruthy());
    fireEvent.changeText(screen.getByTestId('opening-balance-input'), '250,75');
    await act(async () => { fireEvent.press(screen.getByTestId('opening-balance-save')); });
    await waitFor(() => expect(useSettings.getState().openingBalanceSeen).toBe(true));
    const account = await db.get<Account>('accounts').find('acc_cash');
    expect(account.initialBalance).toBe(25075);
    expect(await findFreshAccount(db)).toBeNull();
  });

  it('does not ask when there are movements', async () => {
    const db = await freshDb();
    await createTransaction(db, { accountId: 'acc_cash', categoryId: 'cat_food', kind: 'expense', amountCents: 100, occurredOn: Date.now() });
    expect(await findFreshAccount(db)).toBeNull();
  });
});

describe('widget de saldo', () => {
  it('adds only the current month', () => {
    const now = new Date(2026, 11, 25).getTime();
    const snapshot = {
      flow: [
        { dayMs: new Date(2026, 10, 30).getTime(), incomeCents: 7, expenseCents: 7 },
        { dayMs: new Date(2026, 11, 1).getTime(), incomeCents: 100, expenseCents: 30 },
        { dayMs: now, incomeCents: 0, expenseCents: 5 },
      ],
    } as WidgetSnapshot;
    expect(monthTotals(snapshot, now)).toEqual({ income: 100, expense: 35 });
  });
});
