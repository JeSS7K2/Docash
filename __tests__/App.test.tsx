/**
 * Home Fase 1: verifica balance, cuenta y donut con DB en memoria.
 * Se mockean PieChart (Skia nativo), FlashList y el setup SQL (Loki no
 * ejecuta PRAGMAs). La lógica de agregación es la real de src/db.
 */

import React from 'react';
import { FlatList } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { afterEach, it, expect, jest, describe } from '@jest/globals';
import HomeScreen from '../src/ui/HomeScreen';
import { createTransaction } from '../src/db/operations';
import { createRecurringRule } from '../src/db/recurring';
import { setBudget } from '../src/db/budgets';
import { seedDatabase } from '../src/db/seed';
import { createTestDatabase } from '../src/db/testDb';
import { useEntry } from '../src/state/useEntry';
import { useCloud } from '../src/cloud/useCloud';

jest.mock('../src/ui/PieChart', () => () => null);
jest.mock('../src/ui/components/TrendChart', () => () => null);

jest.mock('@gluestack-ui/themed', () => jest.requireActual('./helpers/gluestackMock'));

jest.mock('@shopify/flash-list', () => {
  const { FlatList: RNFlatList } = jest.requireActual('react-native') as {
    FlatList: typeof FlatList;
  };
  return {
    // Mock mínimo: FlatList con la misma firma usada en HomeScreen.
    FlashList: (props: any) => {
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { estimatedItemSize, ...rest } = props;
      return <RNFlatList {...rest} />;
    },
  };
});

jest.mock('../src/db/database', () => ({
  ensurePerformanceSetup: jest.fn<() => Promise<void>>().mockResolvedValue(undefined),
}));

jest.mock('../src/config/flags', () => ({
  ...jest.requireActual<typeof import('../src/config/flags')>('../src/config/flags'),
  ASSISTANT_UI: true,
}));
jest.mock('../src/ui/components/SheetScaffold', () => {
  const { Pressable, Text } = require('react-native') as typeof import('react-native');
  return {
    __esModule: true,
    default: ({ children, isOpen, onClose, footer, closeTestID = 'sheet-close' }: {
      children: React.ReactNode; isOpen: boolean; onClose: () => void; footer?: React.ReactNode; closeTestID?: string;
    }) => isOpen ? <>{children}{footer}<Pressable testID={closeTestID} onPress={onClose}><Text>Close</Text></Pressable></> : null,
  };
});

describe('HomeScreen (Fase 1)', () => {
  it('opens the local calendar from the assistant', async () => {
    const db = createTestDatabase();
    await seedDatabase(db);
    const screen = render(<HomeScreen db={db} />);
    fireEvent.press(await screen.findByTestId('open-assistant'));
    fireEvent.press(await screen.findByTestId('assistant-open-calendar'));
    expect(await screen.findByTestId('calendar-grid')).toBeTruthy();
    expect(screen.queryByText('Hi! What do you need? You can write it or send me a receipt.')).toBeNull();
  });
  afterEach(() => {
    useEntry.getState().closeSheet({ preserveDraft: false });
    useCloud.setState({ email: null });
  });
  it('clears the assistant and its editor when the profile changes', async () => {
    const db = createTestDatabase();
    await seedDatabase(db);
    const screen = render(<HomeScreen db={db} />);
    fireEvent.press(await screen.findByTestId('open-assistant'));
    expect(await screen.findByText('Record an expense')).toBeTruthy();
    act(() => useCloud.setState({ email: 'second@example.test' }));
    expect(screen.queryByText('Record an expense')).toBeNull();
    fireEvent.press(screen.getByTestId('open-assistant'));
    fireEvent.press(await screen.findByText('Record an expense'));
    expect(await screen.findByTestId('entry-amount')).toBeTruthy();
    act(() => useCloud.setState({ email: 'third@example.test' }));
    await waitFor(() => expect(screen.queryByTestId('entry-amount')).toBeNull());
    expect(await db.get('transactions').query().fetchCount()).toBe(0);
  });
  it('reviews an expense edit from the assistant before changing the movement', async () => {
    const db = createTestDatabase();
    await seedDatabase(db);
    const tx = await createTransaction(db, { accountId: 'acc_cash', categoryId: 'cat_food', kind: 'expense', amountCents: 1000 });
    const screen = render(<HomeScreen db={db} />);
    fireEvent.press(await screen.findByTestId('open-assistant'));
    fireEvent.press(await screen.findByText('Show recent transactions'));
    fireEvent.press(await screen.findByText(/\$10\.00 · Expense/));
    fireEvent.changeText(await screen.findByTestId('entry-amount'), '12');
    await waitFor(() => expect(screen.getByTestId('entry-amount').props.value).toBe('12'));
    fireEvent.press(screen.getByTestId('entry-submit'));
    const confirm = await screen.findByText('Confirm');
    expect(tx.amountCents).toBe(1000);
    fireEvent.press(confirm);
    await waitFor(() => expect(tx.amountCents).toBe(1200));
    expect(await db.get('transactions').query().fetchCount()).toBe(1);
  });
  it('stages an assistant expense, discards it on close, and saves a confirmed retry only once', async () => {
    const db = createTestDatabase();
    await seedDatabase(db);
    const screen = render(<HomeScreen db={db} />);
    const count = () => db.get('transactions').query().fetchCount();

    async function stageExpense() {
      fireEvent.press(await screen.findByTestId('open-assistant'));
      fireEvent.press(await screen.findByText('Record an expense'));
      fireEvent.changeText(await screen.findByTestId('entry-amount'), '10');
      fireEvent.press(screen.getByTestId('category-select'));
      fireEvent.press(await screen.findByTestId('category-option-cat_food'));
      fireEvent.press(screen.getByTestId('entry-submit'));
      return screen.findByText('Confirm');
    }

    await stageExpense();
    expect(await count()).toBe(0);
    fireEvent.press(screen.getByTestId('assistant-expense-review-close'));
    expect(await count()).toBe(0);

    const confirm = await stageExpense();
    expect(await count()).toBe(0);
    act(() => {
      fireEvent.press(confirm);
      fireEvent.press(confirm);
    });
    await waitFor(async () => {
      expect(screen.queryByText('Could not save the expense. Review the details and try again.')).toBeNull();
      expect(await count()).toBe(1);
    });
    expect(await count()).toBe(1);
    expect(await db.get('assistant_executions').query().fetchCount()).toBe(1);
  });

  it('opens and closes the local assistant when its flag is enabled in the test', async () => {
    const db = createTestDatabase();
    await seedDatabase(db);
    const screen = render(<HomeScreen db={db} />);
    await waitFor(() => expect(screen.getByTestId('open-assistant')).toBeTruthy());
    fireEvent.press(screen.getByTestId('open-assistant'));
    expect(await screen.findByText('Hi! What do you need? You can write it or send me a receipt.')).toBeTruthy();
    fireEvent.press(screen.getByTestId('assistant-close'));
    await waitFor(() => expect(screen.queryByText('Hi! What do you need? You can write it or send me a receipt.')).toBeNull());
  });

  it('shows seeded balance, account and transactions', async () => {
    const db = createTestDatabase();
    await seedDatabase(db);
    await createTransaction(db, {
      accountId: 'acc_cash',
      categoryId: 'cat_food',
      kind: 'expense',
      amountCents: 1000,
    });

    const screen = render(<HomeScreen db={db} />);

    await waitFor(() => expect(screen.getByTestId('balance-total')).toBeTruthy());
    expect(screen.getByTestId('balance-total')).toHaveTextContent('-$10.00');
    expect(screen.getByTestId('account-name')).toHaveTextContent(/Cash/);
    expect(screen.getByText('Current balance')).toBeTruthy();
    expect(screen.queryByTestId('home-left-to-spend')).toBeNull();
    expect(screen.getByTestId('flow-chart')).toBeTruthy();
    expect(screen.getByTestId('home-forecast')).toBeTruthy();

    await act(async () => {
      await setBudget(db, 'cat_food', 5000);
    });
    expect(await screen.findByTestId('home-left-to-spend')).toHaveTextContent(/\$40\.00/);
  });

  it('shows the same scheduled forecast total on Home and Analysis', async () => {
    const db = createTestDatabase();
    await seedDatabase(db);
    const today = new Date();
    today.setHours(12, 0, 0, 0);
    const historyDate = new Date(today);
    historyDate.setDate(historyDate.getDate() - 45);
    await createTransaction(db, {
      accountId: 'acc_cash', categoryId: 'cat_salary', kind: 'income', amountCents: 45000,
      occurredOn: historyDate.getTime(),
    });
    await createTransaction(db, {
      accountId: 'acc_cash', categoryId: 'cat_food', kind: 'expense', amountCents: 22500,
      occurredOn: historyDate.getTime(),
    });
    const nextRun = new Date(today);
    nextRun.setDate(nextRun.getDate() + 1);
    await createRecurringRule(db, {
      accountId: 'acc_cash', categoryId: 'cat_home', kind: 'expense', amountCents: 300,
      note: 'Rent', frequency: 'daily', nextRun: nextRun.getTime(),
    });

    const screen = render(<HomeScreen db={db} />);
    const homeForecast = await screen.findByTestId('home-forecast');
    const homeLabel = homeForecast.props.accessibilityLabel as string;
    fireEvent.press(homeForecast);
    const analysisAmount = await screen.findByTestId('forecast-projected');
    await waitFor(() => expect(screen.getByTestId('forecast-horizon-30')).toBeTruthy());
    expect(homeLabel).toContain(analysisAmount.props.children);
  });

  it('filters and searches the movements on their own pages', async () => {
    const db = createTestDatabase();
    await seedDatabase(db);
    await createTransaction(db, { accountId: 'acc_cash', categoryId: 'cat_food', kind: 'expense', amountCents: 1000, note: 'Market' });
    await createTransaction(db, { accountId: 'acc_cash', categoryId: 'cat_salary', kind: 'income', amountCents: 5000, note: 'Pay' });
    const screen = render(<HomeScreen db={db} />);
    fireEvent.press(await screen.findByTestId('tab-movements'));

    fireEvent.press(screen.getByTestId('open-search'));
    fireEvent.changeText(screen.getByTestId('movement-search'), 'mark');
    expect(screen.getByText('1 result')).toBeTruthy();
    expect(screen.queryByText('Pay')).toBeNull();
    fireEvent.press(screen.getByTestId('sheet-close'));

    fireEvent.press(screen.getByTestId('open-filters'));
    fireEvent.press(screen.getByTestId('filter-kind-income'));
    fireEvent.press(screen.getByTestId('filters-apply'));
    expect(screen.getByText('Pay')).toBeTruthy();
    expect(screen.queryByText('Market')).toBeNull();
  });

  it('has four tabs, shows the logo on Home and opens the category summary from Transactions', async () => {
    const db = createTestDatabase();
    await seedDatabase(db);
    const screen = render(<HomeScreen db={db} />);
    await waitFor(() => expect(screen.getByTestId('balance-total')).toBeTruthy());
    expect(screen.getByTestId('app-logo')).toBeTruthy();
    expect(screen.getAllByTestId(/^tab-/).map(tab => tab.props.testID))
      .toEqual(['tab-home', 'tab-movements', 'tab-plan', 'tab-analysis']);

    fireEvent.press(screen.getByTestId('tab-movements'));
    fireEvent.press(screen.getByTestId('open-category-summary'));
    await waitFor(() => expect(screen.getByTestId('analytics-period-label')).toBeTruthy());
    expect(screen.getByTestId('tab-analysis').props.accessibilityState.selected).toBe(true);
    expect(screen.queryByTestId('fab-expense')).toBeNull();

    fireEvent.press(screen.getByTestId('analysis-tab-forecast'));
    await waitFor(() => expect(screen.getByTestId('forecast-horizon-30')).toBeTruthy());

    fireEvent.press(screen.getByTestId('tab-plan'));
    fireEvent.press(screen.getByTestId('plan-tab-recurring'));
    await waitFor(() => expect(screen.getByTestId('recurring-add')).toBeTruthy());
  });
});
