import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { jest } from '@jest/globals';
import CalendarSheet from '../src/ui/components/CalendarSheet';
import { createTestDatabase } from '../src/db/testDb';
import { seedDatabase } from '../src/db/seed';
import { createRecurringRule } from '../src/db/recurring';
import { createTransaction } from '../src/db/operations';
import type Transaction from '../src/db/models/Transaction';
import { localDayKey } from '../src/utils/calendar';
import type { Database } from '@nozbe/watermelondb';

jest.mock('@gluestack-ui/themed', () => jest.requireActual('./helpers/gluestackMock'));

let db: Database;

beforeEach(async () => {
  db = createTestDatabase();
  await seedDatabase(db);
});

describe('CalendarSheet', () => {
  it('shows the day detail with the real movement of today', async () => {
    await createTransaction(db, {
      accountId: 'acc_cash',
      categoryId: 'cat_food',
      kind: 'expense',
      amountCents: 500,
      note: 'Coffee',
      occurredOn: Date.now(),
    });
    const onClose = jest.fn<() => void>();
    const screen = render(<CalendarSheet db={db} visible onClose={onClose} accountId="acc_cash" />);

    await waitFor(() => expect(screen.getByText('Coffee')).toBeTruthy());
    expect(screen.queryAllByText(/5\.00/).length).toBeGreaterThan(0);
  });

  it('lists unmaterialized occurrences as scheduled, without creating transactions', async () => {
    const now = new Date();
    const runAt = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 10, 0).getTime();
    await createRecurringRule(db, {
      accountId: 'acc_cash',
      categoryId: 'cat_home',
      kind: 'expense',
      amountCents: 900,
      note: 'Rent',
      frequency: 'monthly',
      scheduleDay: now.getDate(),
      nextRun: runAt,
    });
    const onClose = jest.fn<() => void>();
    const screen = render(<CalendarSheet db={db} visible onClose={onClose} accountId="acc_cash" />);

    // Hoy es el día seleccionado por defecto: la regla vence hoy (pendiente de
    // materializar) y aparece como previsto.
    await waitFor(() => expect(screen.getByText('Rent')).toBeTruthy());
    expect(screen.getAllByText('Scheduled').length).toBeGreaterThan(0);
    await expect(db.get('transactions').query().fetchCount()).resolves.toBe(0);
  });

  it('deduplicates: a materialized occurrence shows once, as real', async () => {
    const now = new Date();
    const runAt = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 10, 0).getTime();
    const rule = await createRecurringRule(db, {
      accountId: 'acc_cash',
      categoryId: 'cat_home',
      kind: 'expense',
      amountCents: 900,
      note: 'Rent',
      frequency: 'monthly',
      scheduleDay: now.getDate(),
      nextRun: runAt,
    });
    await db.write(() =>
      db.get<Transaction>('transactions').create(t => {
        t.accountId = 'acc_cash';
        t.kind = 'expense';
        t.amountCents = 900;
        t.amountSigned = -900;
        t.note = 'Rent paid';
        t.occurredOn = runAt;
        t.monthKey = localDayKey(runAt).slice(0, 7);
        t.dateKey = localDayKey(runAt);
        t.occurrenceKey = `${rule.id}:${runAt}`;
        t.createdAt = now.getTime();
        t.updatedAt = now.getTime();
      }),
    );
    const screen = render(<CalendarSheet db={db} visible onClose={jest.fn<() => void>()} accountId="acc_cash" />);

    await waitFor(() => expect(screen.getByText('Rent paid')).toBeTruthy());
    // La ocurrencia cobrada no se repite como previsto: solo la fila real.
    expect(screen.queryByText(/^Rent$/)).toBeNull();
  });

  it('navigates months and shows an empty day detail in a month without events', async () => {
    await createTransaction(db, {
      accountId: 'acc_cash',
      categoryId: 'cat_food',
      kind: 'expense',
      amountCents: 500,
      note: 'Coffee',
      occurredOn: Date.now(),
    });
    const screen = render(<CalendarSheet db={db} visible onClose={jest.fn<() => void>()} accountId="acc_cash" />);
    await waitFor(() => expect(screen.getByText('Coffee')).toBeTruthy());

    fireEvent.press(screen.getByTestId('calendar-next'));
    fireEvent.press(screen.getByTestId(`calendar-day-${localDayKey(new Date(new Date().getFullYear(), new Date().getMonth() + 1, 1).getTime())}`));
    expect(await screen.findByText('Nothing on this day')).toBeTruthy();
  });

  it('exposes localized roles and selected state for accessibility', async () => {
    const screen = render(<CalendarSheet db={db} visible onClose={jest.fn<() => void>()} accountId="acc_cash" />);
    const prev = screen.getByTestId('calendar-prev');
    expect(prev.props.accessibilityRole).toBe('button');
    expect(prev.props.accessibilityLabel).toBe('Previous month');
    const todayKey = localDayKey(Date.now());
    const todayCell = screen.getByTestId(`calendar-day-${todayKey}`);
    expect(todayCell.props.accessibilityRole).toBe('button');
    expect(todayCell.props.accessibilityState).toMatchObject({ selected: true });
  });

  it('reports onClose through the page header', async () => {
    const onClose = jest.fn<() => void>();
    const screen = render(<CalendarSheet db={db} visible onClose={onClose} accountId="acc_cash" />);
    fireEvent.press(screen.getByTestId('calendar-close'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('renders nothing when not visible', () => {
    const screen = render(<CalendarSheet db={db} visible={false} onClose={jest.fn<() => void>()} accountId="acc_cash" />);
    expect(screen.queryByTestId('calendar-prev')).toBeNull();
  });
});
