// Pruebas de UI de ForecastSheet (P5-01 + P6-01): supuestos visibles,
// score de salud, cambio de horizonte, ES/EN y accesibilidad básica.
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { jest } from '@jest/globals';
import ForecastSheet from '../src/ui/components/ForecastSheet';
import { createTestDatabase } from '../src/db/testDb';
import { seedDatabase } from '../src/db/seed';
import { createRecurringRule } from '../src/db/recurring';
import { createAccount } from '../src/db/accounts';
import { createTransaction } from '../src/db/operations';
import { useSettings } from '../src/state/useSettings';
import type { Database } from '@nozbe/watermelondb';

jest.mock('@gluestack-ui/themed', () => jest.requireActual('./helpers/gluestackMock'));

let db: Database;

const DAY = 24 * 60 * 60 * 1000;

beforeEach(async () => {
  db = createTestDatabase();
  await seedDatabase(db);
  useSettings.getState().setLocale('en');
});

afterEach(() => {
  useSettings.getState().setLocale('en');
});

/** Datos deterministas relativos a "ahora" real (el sheet consulta Date.now()). */
async function seedForecastData(database: Database) {
  const now = new Date();
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  // 45×24h exactos antes de medianoche: la cobertura es 45 días sea cual sea
  // el DST del último mes (el dominio mide cobertura en ms).
  const histDay = midnight - 45 * DAY;
  // Historial: +45000/−22500 en 45 días de cobertura → media 1000/500 por día.
  await createTransaction(database, {
    accountId: 'acc_cash',
    categoryId: 'cat_salary',
    kind: 'income',
    amountCents: 45000,
    note: 'Salary',
    occurredOn: histDay,
  });
  await createTransaction(database, {
    accountId: 'acc_cash',
    categoryId: 'cat_food',
    kind: 'expense',
    amountCents: 22500,
    note: 'Big shop',
    occurredOn: histDay,
  });
  // Real de hoy (dentro de la ventana).
  await createTransaction(database, {
    accountId: 'acc_cash',
    categoryId: 'cat_food',
    kind: 'expense',
    amountCents: 500,
    note: 'Coffee',
    occurredOn: now.getTime(),
  });
  // Real posfechado.
  await createTransaction(database, {
    accountId: 'acc_cash',
    categoryId: 'cat_salary',
    kind: 'income',
    amountCents: 700,
    note: 'Refund',
    occurredOn: midnight + 5 * DAY,
  });
  // Programada diaria: 29 ocurrencias × 300 en 30 días.
  await createRecurringRule(database, {
    accountId: 'acc_cash',
    categoryId: 'cat_home',
    kind: 'expense',
    amountCents: 300,
    note: 'Gym',
    frequency: 'daily',
    nextRun: midnight + 1 * DAY + 10 * 60 * 60 * 1000,
  });
  return midnight;
}

describe('ForecastSheet', () => {
  it('shows current balance, projection and visible assumptions for 30 days', async () => {
    await seedForecastData(db);
    const screen = render(<ForecastSheet db={db} visible onClose={jest.fn<() => void>()} accountIds={['acc_cash']} />);

    await waitFor(() => expect(screen.getByTestId('forecast-summary')).toBeTruthy());
    // Saldo real con lo de hoy: +45000 − 22500 − 500 = 22000 → $220.00.
    // El ingreso posfechado (+700) solo cuenta en la proyección.
    expect(screen.getByText('$220.00')).toBeTruthy();
    // Proyección 30d: 22500 + 700 − 500 − 8700 + 30000 − 6300 = 37700
    expect(screen.getByTestId('forecast-projected').props.children).toBe('$377.00');
    // Supuestos visibles.
    expect(screen.getByText('Historical average over 45 days: +$10.00 / -$5.00 per day')).toBeTruthy();
    expect(screen.getByText('29 scheduled rules in the horizon: +$0.00 / -$2.90 per day on average')).toBeTruthy();
    expect(screen.getByText('Estimated = historical average minus scheduled average (never below 0)')).toBeTruthy();
    expect(screen.getByText('Forecasts are projections: they are never recorded as movements')).toBeTruthy();
    // Desglose por capas: real +700/−500, programado −8700, estimado +30000/−6000.
    expect(screen.getByTestId('forecast-real-incomeCents').props.children).toBe('$7.00');
    expect(screen.getByTestId('forecast-real-expenseCents').props.children).toBe('$5.00');
    expect(screen.getByTestId('forecast-scheduled-expenseCents').props.children).toBe('$87.00');
    expect(screen.getByTestId('forecast-estimated-incomeCents').props.children).toBe('$300.00');
    expect(screen.getByTestId('forecast-estimated-expenseCents').props.children).toBe('$63.00');
  });

  it('renders the explainable versioned health report with uncertainty and recommendations', async () => {
    await seedForecastData(db);
    const screen = render(<ForecastSheet db={db} visible onClose={jest.fn<() => void>()} accountIds={['acc_cash']} />);

    await waitFor(() => expect(screen.getByTestId('forecast-health')).toBeTruthy());
    // Runway floor(22000/500)=44 → 49; ahorro 50% → 100; pronóstico ≥0 → 100.
    // Media = round(249/3) = 83. Cobertura 45 días → incertidumbre media.
    expect(screen.getByTestId('forecast-health-score').props.children).toBe('Score 83/100');
    expect(screen.getByText('Uncertainty: Medium')).toBeTruthy();
    expect(screen.getByTestId('forecast-health-runway').props.children[1].props.children).toBe('44 days of expenses covered');
    expect(screen.getByTestId('forecast-health-savingsRate').props.children[1].props.children).toBe('50% of income');
    // Todo dentro de umbral: sin recomendaciones, y así se dice (nada inventado).
    expect(screen.getByText('No recommendations: nothing out of threshold')).toBeTruthy();
  });

  it('recomputes the projection when the horizon changes, without new queries', async () => {
    await seedForecastData(db);
    const screen = render(<ForecastSheet db={db} visible onClose={jest.fn<() => void>()} accountIds={['acc_cash']} />);
    await waitFor(() => expect(screen.getByTestId('forecast-projected')).toBeTruthy());

    fireEvent.press(screen.getByTestId('forecast-horizon-7'));
    // 7 días: 6 ocurrencias ×300 = 1800 (257/día); estimado (500−257)×7 = 1701.
    // 22500 + 700 − 500 − 1800 + 7000 − 1701 = 26199
    expect(screen.getByTestId('forecast-projected').props.children).toBe('$261.99');

    fireEvent.press(screen.getByTestId('forecast-horizon-365'));
    // 365 días: toda la regla diaria (364×300) más el estimado anual.
    const projected365 = screen.getByTestId('forecast-projected').props.children;
    expect(projected365).not.toBe('$377.00');
    expect(projected365).not.toBe('$261.99');
  });

  it('localizes to Spanish with the locale setting', async () => {
    await seedForecastData(db);
    useSettings.getState().setLocale('es');
    const screen = render(<ForecastSheet db={db} visible onClose={jest.fn<() => void>()} accountIds={['acc_cash']} />);

    await waitFor(() => expect(screen.getByText('Saldo actual (real)')).toBeTruthy());
    expect(screen.getByText('Supuestos')).toBeTruthy();
    expect(screen.getByText('Salud financiera')).toBeTruthy();
    await waitFor(() =>
      expect(screen.getByTestId('forecast-health-score').props.children).toBe('Puntuación 83/100'),
    );
  });

  it('keeps the horizon chips accessible', async () => {
    await seedForecastData(db);
    const screen = render(<ForecastSheet db={db} visible onClose={jest.fn<() => void>()} accountIds={['acc_cash']} />);
    const chip = screen.getByTestId('forecast-horizon-30');
    expect(chip.props.accessibilityRole).toBe('button');
    expect(chip.props.accessibilityState).toMatchObject({ selected: true });
    expect(screen.getByTestId('forecast-horizon-7').props.accessibilityRole).toBe('button');
  });

  it('reports onClose through the page header', async () => {
    const onClose = jest.fn<() => void>();
    const screen = render(
      <ForecastSheet db={db} visible onClose={onClose} accountIds={['acc_cash']} />,
    );
    fireEvent.press(screen.getByTestId('forecast-close'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('renders nothing when not visible', () => {
    const screen = render(
      <ForecastSheet db={db} visible={false} onClose={jest.fn<() => void>()} accountIds={['acc_cash']} />,
    );
    expect(screen.queryByTestId('forecast-horizon-30')).toBeNull();
  });

  it('shows an error instead of mixing currencies', async () => {
    await createAccount(db, { name: 'Euro', currency: 'EUR' });
    const accounts = await db.get('accounts').query().fetch();
    const accountIds = accounts.map((a: { id: string }) => a.id);
    const screen = render(
      <ForecastSheet db={db} visible onClose={jest.fn<() => void>()} accountIds={accountIds} />,
    );
    await waitFor(() => expect(screen.getByText('The selected accounts use different currencies')).toBeTruthy());
    expect(screen.queryByTestId('forecast-summary')).toBeNull();
  });
});
