import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { jest } from '@jest/globals';
import AnalyticsSheet from '../src/ui/components/AnalyticsSheet';
import { analyticsStrings } from '../src/i18n/analytics';
import { createTestDatabase } from '../src/db/testDb';
import { seedDatabase } from '../src/db/seed';
import { createAccount } from '../src/db/accounts';
import { createCategory } from '../src/db/categories';
import { createTransaction } from '../src/db/operations';
import { useSettings } from '../src/state/useSettings';
import type { Database } from '@nozbe/watermelondb';

jest.mock('@gluestack-ui/themed', () => jest.requireActual('./helpers/gluestackMock'));

// El mock global de jest.setup no implementa addArc (PieChart lo usa).
jest.mock('@shopify/react-native-skia', () => {
  const RN = require('react-native');
  const ReactFactory = require('react');
  const noopPath = {
    moveTo() {}, cubicTo() {}, lineTo() {}, close() {}, addCircle() {}, addArc() {},
  };
  return {
    Canvas: (props: { children?: React.ReactNode }) =>
      ReactFactory.createElement(RN.View, props),
    Group: ({ children }: { children?: React.ReactNode }) => children ?? null,
    Path: () => null,
    Rect: () => null,
    Circle: () => null,
    Line: () => null,
    Skia: { Path: { Make: () => noopPath } },
    vec: (x: number, y: number) => ({ x, y }),
  };
});

let db: Database;

beforeEach(async () => {
  db = createTestDatabase();
  await seedDatabase(db);
  useSettings.getState().setLocale('en');
});

describe('analytics i18n', () => {
  it('covers every English key in Spanish', () => {
    const enKeys = Object.keys(analyticsStrings.en);
    for (const key of enKeys) {
      expect(analyticsStrings.es[key as keyof typeof analyticsStrings.es]).toBeTruthy();
    }
    expect(enKeys.length).toBeGreaterThan(10);
  });
});

describe('AnalyticsSheet', () => {
  it('shows period totals with income, expenses and savings rate', async () => {
    await createTransaction(db, {
      accountId: 'acc_cash',
      categoryId: 'cat_salary',
      kind: 'income',
      amountCents: 2000,
      occurredOn: Date.now(),
    });
    await createTransaction(db, {
      accountId: 'acc_cash',
      categoryId: 'cat_food',
      kind: 'expense',
      amountCents: 500,
      occurredOn: Date.now(),
    });
    const screen = render(
      <AnalyticsSheet db={db} visible onClose={jest.fn<() => void>()} accountId="acc_cash" />,
    );

    await waitFor(() => expect(screen.getByTestId('analytics-income')).toBeTruthy());
    // Ahorro en grande; entradas y salidas sin repetir la divisa.
    expect(screen.getByTestId('analytics-saved').props.children).toBe('$15.00');
    expect(screen.getByText('+20.00')).toBeTruthy();
    expect(screen.getAllByText('−5.00').length).toBeGreaterThan(0);
    expect(screen.getByTestId('analytics-net')).toBeTruthy();
    // Tasa de ahorro: (2000-500)/2000 = 75%.
    expect(screen.getByText('75%')).toBeTruthy();
  });

  it('compares against the previous period and blocks the future', async () => {
    const lastMonth = new Date();
    lastMonth.setDate(1);
    lastMonth.setMonth(lastMonth.getMonth() - 1);
    for (const [amountCents, occurredOn] of [[1000, lastMonth.getTime()], [1500, Date.now()]]) {
      await createTransaction(db, { accountId: 'acc_cash', categoryId: 'cat_food', kind: 'expense', amountCents, occurredOn });
    }
    const screen = render(<AnalyticsSheet db={db} visible onClose={jest.fn<() => void>()} accountId="acc_cash" />);

    const change = await screen.findByTestId('analytics-expense-change');
    expect(change.props.accessibilityLabel).toBe('Expenses: +50%. Previous period: $10.00');
    expect(screen.getByTestId('analytics-income-change').props.accessibilityLabel).toContain('Income: —');
    expect(screen.getByText('You overspent by')).toBeTruthy();
    expect(screen.getByTestId('analytics-next').props.accessibilityState).toMatchObject({ disabled: true });
  });

  it('renders an accessible legend with share of expenses', async () => {
    await createTransaction(db, {
      accountId: 'acc_cash',
      categoryId: 'cat_food',
      kind: 'expense',
      amountCents: 750,
      occurredOn: Date.now(),
    });
    const screen = render(
      <AnalyticsSheet db={db} visible onClose={jest.fn<() => void>()} accountId="acc_cash" />,
    );

    const legend = await screen.findByTestId('analytics-legend-cat_food');
    expect(legend.props.accessibilityLabel).toBe('Food: $7.50, 100% of expenses');
    expect(screen.getByText('Food')).toBeTruthy();
  });

  it('names preloaded categories in the chosen language and keeps custom ones', async () => {
    useSettings.getState().setLocale('es');
    const custom = await createCategory(db, { name: 'Food truck', kind: 'expense', icon: 'star' });
    for (const categoryId of ['cat_food', custom.id]) {
      await createTransaction(db, { accountId: 'acc_cash', categoryId, kind: 'expense', amountCents: 500, note: '', occurredOn: Date.now() });
    }
    const screen = render(<AnalyticsSheet db={db} visible onClose={jest.fn<() => void>()} accountIds={['acc_cash']} />);
    expect((await screen.findByTestId('analytics-legend-cat_food')).props.accessibilityLabel).toContain('Comida');
    expect(screen.getByTestId(`analytics-legend-${custom.id}`).props.accessibilityLabel).toContain('Food truck');
  });

  it('never mixes currencies: shows one chip per currency and switches totals', async () => {
    const euro = await createAccount(db, { name: 'Euro wallet', currency: 'EUR' });
    await createTransaction(db, {
      accountId: euro.id,
      categoryId: 'cat_food',
      kind: 'expense',
      amountCents: 900,
      occurredOn: Date.now(),
    });
    await createTransaction(db, {
      accountId: 'acc_cash',
      categoryId: 'cat_food',
      kind: 'expense',
      amountCents: 300,
      occurredOn: Date.now(),
    });
    const screen = render(
      <AnalyticsSheet db={db} visible onClose={jest.fn<() => void>()} />,
    );

    await waitFor(() => expect(screen.getByTestId('analytics-currency-EUR')).toBeTruthy());
    // Divisa por defecto: EUR (orden alfabético). Gasto 9,00 €.
    expect(screen.getAllByText('€9.00').length).toBeGreaterThan(0);

    fireEvent.press(screen.getByTestId('analytics-currency-USD'));
    await waitFor(() => expect(screen.getAllByText('$3.00').length).toBeGreaterThan(0));
  });

  it('navigates between periods and switches month/year', async () => {
    const screen = render(
      <AnalyticsSheet db={db} visible onClose={jest.fn<() => void>()} accountId="acc_cash" />,
    );

    const monthLabel = await screen.findByTestId('analytics-period-label');
    const before = monthLabel.props.children;
    fireEvent.press(screen.getByTestId('analytics-prev'));
    await waitFor(() =>
      expect(screen.getByTestId('analytics-period-label').props.children).not.toBe(before),
    );

    fireEvent.press(screen.getByTestId('analytics-period-year'));
    await waitFor(() =>
      expect(screen.getByTestId('analytics-period-year').props.accessibilityState).toMatchObject({
        selected: true,
      }),
    );
  });

  it('shows the empty state for a scope without movements', async () => {
    const empty = await createAccount(db, { name: 'Empty' });
    const screen = render(
      <AnalyticsSheet db={db} visible onClose={jest.fn<() => void>()} accountId={empty.id} />,
    );
    expect(await screen.findByText('No movements in this period')).toBeTruthy();
  });

  it('reports onClose through the page header', async () => {
    const onClose = jest.fn<() => void>();
    const screen = render(
      <AnalyticsSheet db={db} visible onClose={onClose} accountId="acc_cash" />,
    );
    await screen.findByTestId('analytics-prev');
    fireEvent.press(screen.getByTestId('analytics-close'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('renders nothing when not visible', () => {
    const screen = render(
      <AnalyticsSheet db={db} visible={false} onClose={jest.fn<() => void>()} accountId="acc_cash" />,
    );
    expect(screen.queryByTestId('analytics-prev')).toBeNull();
  });
});
