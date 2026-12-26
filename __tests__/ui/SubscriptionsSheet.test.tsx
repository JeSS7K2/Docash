import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { jest } from '@jest/globals';
import SubscriptionsSheet from '../../src/ui/components/SubscriptionsSheet';
import { createTestDatabase } from '../../src/db/testDb';
import { seedDatabase } from '../../src/db/seed';
import { createSubscription } from '../../src/db/subscriptions';
import { useSettings } from '../../src/state/useSettings';
import type { Database } from '@nozbe/watermelondb';

jest.mock('@gluestack-ui/themed', () => jest.requireActual('../helpers/gluestackMock'));

let db: Database;

beforeEach(async () => {
  db = createTestDatabase();
  await seedDatabase(db);
  useSettings.setState({ notifySubscriptions: false, subscriptionRemindDaysBefore: 1, currency: 'USD', rateUpdatedAt: 0 });
});

afterEach(() => {
  useSettings.setState({ notifySubscriptions: false, subscriptionRemindDaysBefore: 1 });
});

const FUTURE = Date.now() + 5 * 24 * 60 * 60 * 1000;

describe('SubscriptionsSheet', () => {
  it('lists subscriptions with status, frequency, next charge and accessibility', async () => {
    await createSubscription(db, {
      name: 'Spotify',
      amountCents: 999,
      currencyCode: 'USD',
      frequency: 'monthly',
      scheduleDay: new Date(FUTURE).getDate(),
      nextCharge: FUTURE,
    });
    const onClose = jest.fn<() => void>();
    const screen = render(<SubscriptionsSheet db={db} visible onClose={onClose} />);
    await waitFor(() => expect(screen.getByText('Spotify')).toBeTruthy());
    expect(screen.getAllByText(/9\.99/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Monthly · Next charge/).length).toBeGreaterThan(0);
    const add = screen.getByTestId('subs-add');
    expect(add.props.accessibilityRole).toBe('button');
    expect(add.props.accessibilityLabel).toBe('Add subscription');
  });

  it('shows monthly and annual totals for active subscriptions', async () => {
    await createSubscription(db, {
      name: 'Gym',
      amountCents: 3000,
      currencyCode: 'USD',
      frequency: 'monthly',
      scheduleDay: 10,
      nextCharge: FUTURE,
    });
    const screen = render(<SubscriptionsSheet db={db} visible onClose={jest.fn<() => void>()} />);
    await waitFor(() => expect(screen.getByText('$30.00')).toBeTruthy()); // mensual
    expect(screen.getByText('30.00')).toBeTruthy(); // fila, sin símbolo
    expect(screen.getByText('$360.00')).toBeTruthy(); // anual = 3000 × 12
  });

  it('creates a subscription through the form (scale-aware amount)', async () => {
    const screen = render(<SubscriptionsSheet db={db} visible onClose={jest.fn<() => void>()} />);
    await waitFor(() => expect(screen.getByTestId('subs-add')).toBeTruthy());
    fireEvent.press(screen.getByTestId('subs-add'));
    fireEvent.changeText(screen.getByTestId('subs-name'), 'Netflix');
    fireEvent.changeText(screen.getByTestId('subs-amount'), '15.50');
    fireEvent.press(screen.getByTestId('subs-save'));
    await waitFor(() => expect(screen.getByText('Netflix')).toBeTruthy());
    expect(screen.getAllByText(/15\.50/).length).toBeGreaterThan(0);
  });

  it('marks a charge and shows it in the history', async () => {
    const sub = await createSubscription(db, {
      name: 'Spotify',
      amountCents: 999,
      currencyCode: 'USD',
      frequency: 'monthly',
      scheduleDay: new Date(FUTURE).getDate(),
      nextCharge: FUTURE,
    });
    const screen = render(<SubscriptionsSheet db={db} visible onClose={jest.fn<() => void>()} />);
    await waitFor(() => expect(screen.getByTestId(`subs-charge-${sub.id}`)).toBeTruthy());
    fireEvent.press(screen.getByTestId(`subs-charge-${sub.id}`));
    await waitFor(() => expect(screen.getByTestId(`subs-open-history-${sub.id}`)).toBeTruthy());
    fireEvent.press(screen.getByTestId(`subs-open-history-${sub.id}`));
    // El historial registra el cobro con su fecha congelada; nunca crea
    // transacciones del ledger.
    await waitFor(() => expect(screen.getByTestId(`subs-charge-${FUTURE}`)).toBeTruthy());
    await expect(db.get('transactions').query().fetchCount()).resolves.toBe(0);
  });

  it('shows suggestions without merging: duplicate pair and untracked rule', async () => {
    await createSubscription(db, {
      name: 'Netflix',
      amountCents: 999,
      currencyCode: 'USD',
      frequency: 'monthly',
      scheduleDay: 10,
      nextCharge: FUTURE,
    });
    await createSubscription(db, {
      name: 'netflix',
      amountCents: 999,
      currencyCode: 'USD',
      frequency: 'monthly',
      scheduleDay: 10,
      nextCharge: FUTURE,
    });
    const screen = render(<SubscriptionsSheet db={db} visible onClose={jest.fn<() => void>()} />);
    await waitFor(() => expect(screen.getByText('Looks like the same subscription')).toBeTruthy());
  });

  it('pauses a subscription and shows the paused badge', async () => {
    const sub = await createSubscription(db, {
      name: 'Spotify',
      amountCents: 999,
      currencyCode: 'USD',
      frequency: 'monthly',
      scheduleDay: 10,
      nextCharge: FUTURE,
    });
    const screen = render(<SubscriptionsSheet db={db} visible onClose={jest.fn<() => void>()} />);
    await waitFor(() => expect(screen.getByTestId(`subs-pause-${sub.id}`)).toBeTruthy());
    fireEvent.press(screen.getByTestId(`subs-pause-${sub.id}`));
    await waitFor(() => expect(screen.getByText('Spotify · Paused')).toBeTruthy());
  });

  it('renders the opt-in reminder toggle and days-before input', async () => {
    const screen = render(<SubscriptionsSheet db={db} visible onClose={jest.fn<() => void>()} />);
    await waitFor(() => expect(screen.getByTestId('subs-notify-toggle')).toBeTruthy());
    expect(screen.getByText('Notify before a charge')).toBeTruthy();
    expect(screen.getByTestId('subs-days-before').props.defaultValue).toBe('1');
  });

  it('renders nothing when not visible', () => {
    const screen = render(<SubscriptionsSheet db={db} visible={false} onClose={jest.fn<() => void>()} />);
    expect(screen.queryByTestId('subs-add')).toBeNull();
  });
});
