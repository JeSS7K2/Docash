import React from 'react';
import { render, waitFor } from '@testing-library/react-native';
import { describe, expect, it, beforeEach, afterEach } from '@jest/globals';
import BudgetsSheet from '../src/ui/components/BudgetsSheet';
import { createAccount } from '../src/db/accounts';
import { setBudget } from '../src/db/budgets';
import { createTransaction } from '../src/db/operations';
import { seedDatabase } from '../src/db/seed';
import { createTestDatabase } from '../src/db/testDb';
import { saveManualRate, clearFxRateCache } from '../src/services/fxRates';
import { useSettings } from '../src/state/useSettings';

jest.mock('@gluestack-ui/themed', () => jest.requireActual('./helpers/gluestackMock'));

const BASE = { locale: 'en' as const, currency: 'USD' as const };

beforeEach(() => {
  useSettings.setState(BASE);
});

afterEach(() => {
  clearFxRateCache();
  useSettings.setState(BASE);
});

describe('BudgetsSheet scope (P2-05 · D-11)', () => {
  it('shows one row per scope with the accounting-currency amounts', async () => {
    const db = createTestDatabase();
    await seedDatabase(db);
    const eur = await createAccount(db, { name: 'Euro', currency: 'EUR' });
    const now = Date.now();
    await createTransaction(db, { accountId: 'acc_cash', categoryId: 'cat_food', kind: 'expense', amountCents: 2000, occurredOn: now });
    await createTransaction(db, { accountId: eur.id, categoryId: 'cat_food', kind: 'expense', amountCents: 2500, occurredOn: now });
    await setBudget(db, 'cat_food', 20000);
    await setBudget(db, 'cat_food', 8000, 'monthly', 1, 'day', { accountId: eur.id, currency: 'EUR' });

    const view = render(<BudgetsSheet db={db} isOpen onClose={() => {}} />);

    await waitFor(() => expect(view.getByTestId('budget-row-cat_food-all')).toBeTruthy());
    await waitFor(() => expect(view.getByTestId(`budget-row-cat_food-${eur.id}`)).toBeTruthy());
    // Cada fila en su divisa contable; sin sumas entre divisas.
    expect(view.getByText('20.00 of 200.00')).toBeTruthy();
    expect(view.getByText('25.00 of 80.00')).toBeTruthy();
    expect(view.getByText('All accounts · USD')).toBeTruthy();
    expect(view.getByText('Euro · EUR')).toBeTruthy();
    // Lo que queda, agrupado por divisa: 200.00 - 20.00 y 80.00 - 25.00.
    expect(view.getByText('$180.00')).toBeTruthy();
    expect(view.getByText('€55.00')).toBeTruthy();
    // Sin tasa cacheada USD→EUR: el equivalente se oculta.
    expect(view.queryByText(/≈/)).toBeNull();
  });

  it('shows the labeled equivalent without changing progress when a rate exists', async () => {
    useSettings.setState({ currency: 'EUR' });
    const db = createTestDatabase();
    await seedDatabase(db);
    const now = Date.now();
    await createTransaction(db, { accountId: 'acc_cash', categoryId: 'cat_food', kind: 'expense', amountCents: 2000, occurredOn: now });
    await setBudget(db, 'cat_food', 20000);
    saveManualRate('USD', 'EUR', '0.9', now);

    const view = render(<BudgetsSheet db={db} isOpen onClose={() => {}} />);
    await waitFor(() => expect(view.getByTestId('budget-row-cat_food-all')).toBeTruthy());

    // Equivalente informativo de $20.00 con tasa 0.9 + antigüedad etiquetada.
    expect(view.getByText('≈ €18.00 · rate from 0 h')).toBeTruthy();
    // El progreso sigue en la divisa contable: 20.00 de 200.00 (10 %).
    expect(view.getByText('20.00 of 200.00')).toBeTruthy();

    // Cambiar la tasa y recargar: el equivalente se actualiza (solo etiqueta)
    // pero el progreso nunca se reconvierte (D-11).
    saveManualRate('USD', 'EUR', '2', now);
    view.rerender(<BudgetsSheet db={db} isOpen={false} onClose={() => {}} />);
    view.rerender(<BudgetsSheet db={db} isOpen onClose={() => {}} />);
    await waitFor(() => expect(view.getByText('≈ €40.00 · rate from 0 h')).toBeTruthy());
    expect(view.getByText('20.00 of 200.00')).toBeTruthy();
  });

  it('labels scope and rate age in Spanish', async () => {
    useSettings.setState({ locale: 'es', currency: 'EUR' });
    const db = createTestDatabase();
    await seedDatabase(db);
    const now = Date.now();
    await createTransaction(db, { accountId: 'acc_cash', categoryId: 'cat_food', kind: 'expense', amountCents: 2000, occurredOn: now });
    await setBudget(db, 'cat_food', 20000);
    saveManualRate('USD', 'EUR', '0.9', now);

    const view = render(<BudgetsSheet db={db} isOpen onClose={() => {}} />);
    await waitFor(() => expect(view.getByTestId('budget-row-cat_food-all')).toBeTruthy());

    expect(view.getByText('Todas las cuentas · USD')).toBeTruthy();
    // En es-ES el EUR se formatea con coma decimal y sufijo.
    expect(view.getByText('≈ 18,00 € · tasa de hace 0 h')).toBeTruthy();
  });
});
