import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { jest } from '@jest/globals';
import BudgetsSheet from '../../src/ui/components/BudgetsSheet';
import RecurringSheet from '../../src/ui/components/RecurringSheet';
import { createTestDatabase } from '../../src/db/testDb';
import { seedDatabase } from '../../src/db/seed';
import { createGoal } from '../../src/db/goals';
import { createRecurringRule } from '../../src/db/recurring';
import { useSettings } from '../../src/state/useSettings';
import { monthlyPaceCents, monthProgress, monthsUntil } from '../../src/utils/budgetDisplay';
import { dayLabel, weeksFrom } from '../../src/utils/calendar';
import type Goal from '../../src/db/models/Goal';
import type { Database } from '@nozbe/watermelondb';

jest.mock('@gluestack-ui/themed', () => jest.requireActual('../helpers/gluestackMock'));

let db: Database;

beforeEach(async () => {
  db = createTestDatabase();
  await seedDatabase(db);
  useSettings.setState({ locale: 'en', currency: 'USD' });
});

describe('plan math', () => {
  const now = new Date(2026, 11, 25, 12).getTime();

  it('counts today in the days left and the months to a deadline', () => {
    expect(monthProgress(now)).toEqual({ day: 25, days: 31, left: 7 });
    expect(monthsUntil(new Date(2027, 5, 30).getTime(), now)).toBe(6);
    expect(monthsUntil(now, now)).toBe(1);
  });

  it('rounds the monthly pace up in cents', () => {
    expect(monthlyPaceCents(82230, 6)).toBe(13705);
    expect(monthlyPaceCents(100, 3)).toBe(34);
    expect(monthlyPaceCents(-5, 3)).toBe(0);
  });

  it('builds Monday-first weeks from the current one and labels other months', () => {
    const grid = weeksFrom(now, 5);
    expect(grid).toHaveLength(5);
    expect(new Date(grid[0][0].date).getDate()).toBe(21);
    expect(new Date(grid[4][6].date).getDate()).toBe(24);
    expect(dayLabel(new Date(2027, 0, 2).getTime(), 'en-US', now)).toBe('Saturday 2 Jan');
  });
});

describe('Plan tabs', () => {
  it('offers the three ways to start when the plan is empty', async () => {
    const view = render(<BudgetsSheet db={db} isOpen onClose={() => {}} presentation="embedded" section="budgets" />);
    await waitFor(() => expect(view.getByTestId('plan-empty-goal')).toBeTruthy());
    expect(view.getByTestId('budget-set-limit')).toBeTruthy();
    expect(view.getByTestId('plan-empty-recurring')).toBeTruthy();
    fireEvent.press(view.getByTestId('plan-empty-goal'));
    expect(await view.findByTestId('goal-target')).toBeTruthy();
  });

  it('creates a goal and only lets a reached one be raised', async () => {
    const view = render(<BudgetsSheet db={db} isOpen onClose={() => {}} presentation="embedded" section="goals" />);
    fireEvent.press(await view.findByTestId('goal-add'));
    fireEvent.changeText(view.getByTestId('goal-target'), '900');
    fireEvent.changeText(view.getByTestId('goal-name'), 'Laptop');
    fireEvent.press(view.getByTestId('goal-save'));
    expect(await view.findByText('$900.00 to go')).toBeTruthy();

    const [goal] = await db.get<Goal>('goals').query().fetch();
    expect(goal.targetCents).toBe(90000);
    fireEvent.press(view.getByTestId(`goal-row-${goal.id}`));
    fireEvent.press(view.getByTestId('goal-edit'));
    fireEvent.changeText(await view.findByTestId('goal-target'), '800');
    fireEvent.press(view.getByTestId('goal-save'));
    expect(await view.findByText('The new amount must be higher than $900.00.')).toBeTruthy();
    fireEvent.changeText(view.getByTestId('goal-target'), '1000');
    fireEvent.press(view.getByTestId('goal-save'));
    await waitFor(() => expect(goal.targetCents).toBe(100000));
    expect(await db.get('goals').query().fetchCount()).toBe(1);
  });

  it('shows the monthly pace of a goal with a deadline', async () => {
    const now = new Date();
    await createGoal(db, {
      name: 'Trip', targetCents: 60000, deadline: new Date(now.getFullYear(), now.getMonth() + 6, 1).getTime(),
    });
    const view = render(<BudgetsSheet db={db} isOpen onClose={() => {}} presentation="embedded" section="goals" />);
    expect(await view.findByText('Save $100.00 a month to get there on time')).toBeTruthy();
  });

  it('lists what is coming and deletes a rule from its detail', async () => {
    const rule = await createRecurringRule(db, {
      accountId: 'acc_cash', categoryId: 'cat_home', kind: 'expense', amountCents: 60000,
      note: 'Rent', frequency: 'monthly', scheduleDay: 15,
    });
    const view = render(<RecurringSheet db={db} isOpen onClose={() => {}} presentation="embedded" />);
    expect(await view.findByText('Rent')).toBeTruthy();
    expect(view.getByText('−600.00')).toBeTruthy();
    fireEvent.press(view.getByTestId(`recurring-row-${rule.id}`));
    fireEvent.press(view.getByTestId(`recurring-delete-${rule.id}`));
    await waitFor(async () => expect(await db.get('recurring_rules').query().fetchCount()).toBe(0));
  });

  it('saves a new recurring rule with its note', async () => {
    const view = render(<RecurringSheet db={db} isOpen onClose={() => {}} presentation="embedded" />);
    fireEvent.press(await view.findByTestId('recurring-add'));
    fireEvent.changeText(view.getByTestId('recurring-amount'), '45');
    fireEvent.changeText(view.getByTestId('recurring-note'), 'Internet');
    fireEvent.press(view.getByTestId('recurring-category'));
    fireEvent.press(await view.findByTestId('category-option-cat_bills'));
    fireEvent.press(view.getByTestId('recurring-save'));
    expect(await view.findByText('Internet')).toBeTruthy();
    expect(view.getByText('−45.00')).toBeTruthy();
  });
});
