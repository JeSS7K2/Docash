import React from 'react';
import { Alert, Platform } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { describe, expect, it, jest } from '@jest/globals';
import TransfersSheet from '../src/ui/components/TransfersSheet';
import { createAccount, setAccountArchived } from '../src/db/accounts';
import { getAccountBalance } from '../src/db/queries';
import { seedDatabase } from '../src/db/seed';
import { createTestDatabase } from '../src/db/testDb';
import type Account from '../src/db/models/Account';

jest.mock('@gluestack-ui/themed', () => jest.requireActual('./helpers/gluestackMock'));
jest.mock('@react-native-community/datetimepicker', () => ({ __esModule: true, default: () => null, DateTimePickerAndroid: { open: jest.fn() } }));

describe('TransfersSheet', () => {
  it('creates, reopens, edits, and confirms deletion while updating both balances', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
    const db = createTestDatabase(); await seedDatabase(db); await createAccount(db, { name: 'Bank' });
    const view = render(<TransfersSheet db={db} visible onClose={() => {}} />);
    await waitFor(() => expect(view.getByTestId('transfer-amount')).toBeTruthy());
    // La carga de cuentas es asíncrona: guardar antes de listarlas es un no-op.
    await waitFor(() => expect(view.getByTestId('transfer-from-Cash')).toBeTruthy());
    fireEvent.changeText(view.getByTestId('transfer-amount'), '12.50');
    fireEvent.changeText(view.getByTestId('transfer-fee'), '0.25');
    fireEvent.changeText(view.getByTestId('transfer-note'), 'Rent');
    fireEvent.press(view.getByTestId('transfer-save'));
    await waitFor(() => expect(view.getByTestId(/transfer-row-/)).toBeTruthy());
    const [created] = await db.get('transfers').query().fetch();
    const [source, target] = await Promise.all([db.get<Account>('accounts').find('acc_cash'), db.get<Account>('accounts').query().fetch().then(rows => rows.find(a => a.name === 'Bank')!)]);
    expect(await getAccountBalance(db, source)).toBe(-1275);
    expect(await getAccountBalance(db, target)).toBe(1250);

    view.rerender(<TransfersSheet db={db} visible={false} onClose={() => {}} />);
    view.rerender(<TransfersSheet db={db} visible onClose={() => {}} />);
    await waitFor(() => expect(view.getByTestId(/transfer-row-/)).toBeTruthy());
    fireEvent.press(view.getByTestId(`transfer-edit-${created.id}`));
    // edit() es asíncrono: esperar a que el formulario tenga el importe cargado.
    await waitFor(() => expect(view.getByTestId('transfer-amount').props.value).toBe('12.50'));
    fireEvent.changeText(view.getByTestId('transfer-amount'), '20.00');
    fireEvent.press(view.getByTestId('transfer-save'));
    await waitFor(async () => expect(await getAccountBalance(db, source)).toBe(-2025));
    expect(await getAccountBalance(db, target)).toBe(2000);

    const alertSpy = jest.spyOn(Alert, 'alert');
    fireEvent.press(view.getByTestId(`transfer-delete-${created.id}`));
    const buttons = alertSpy.mock.calls.at(-1)?.[2] as Array<{ text?: string; onPress?: () => void }>;
    buttons[0]?.onPress?.();
    expect(await db.get('transfers').query().fetchCount()).toBe(1);
    buttons[1]?.onPress?.();
    await waitFor(async () => expect(await db.get('transfers').query().fetchCount()).toBe(0));
    expect(await getAccountBalance(db, source)).toBe(0);
    expect(await getAccountBalance(db, target)).toBe(0);
    alertSpy.mockRestore();
  });

  it('keeps history and rejects archived transfer accounts at save time', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
    const db = createTestDatabase(); await seedDatabase(db); const bank = await createAccount(db, { name: 'Bank' });
    const view = render(<TransfersSheet db={db} visible onClose={() => {}} />);
    await waitFor(() => expect(view.getByTestId('transfer-amount')).toBeTruthy());
    await waitFor(() => expect(view.getByTestId('transfer-from-Cash')).toBeTruthy());
    await setAccountArchived(db, bank.id, true);
    fireEvent.changeText(view.getByTestId('transfer-amount'), '10');
    fireEvent.press(view.getByTestId('transfer-save'));
    expect(await db.get('transfers').query().fetchCount()).toBe(0);
  });

  it('confirms an FX transfer, freezes both amounts and shows the history rate', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
    const db = createTestDatabase(); await seedDatabase(db);
    await createAccount(db, { name: 'Euro', currency: 'EUR' });
    const view = render(<TransfersSheet db={db} visible onClose={() => {}} />);
    await waitFor(() => expect(view.getByTestId('transfer-from-Cash')).toBeTruthy());
    // Selección USD → EUR abre el modo FX con campo de tasa.
    fireEvent.press(view.getByTestId('transfer-to-Euro'));
    await waitFor(() => expect(view.getByTestId('transfer-rate')).toBeTruthy());
    fireEvent.changeText(view.getByTestId('transfer-amount'), '10');
    fireEvent.changeText(view.getByTestId('transfer-rate'), '0.92');
    const alertSpy = jest.spyOn(Alert, 'alert');
    fireEvent.press(view.getByTestId('transfer-save'));
    // Confirmación explícita del pareo FX (D-06) con ambos importes.
    const calls = alertSpy.mock.calls.filter(call => call[0] === 'Confirm the currency transfer');
    expect(calls).toHaveLength(1);
    expect(calls[0][1]).toContain('$10.00');
    expect(calls[0][1]).toContain('€9.20');
    const buttons = calls[0][2] as Array<{ text?: string; onPress?: () => void }>;
    buttons.at(-1)?.onPress?.();
    await waitFor(() => expect(view.getByTestId(/transfer-row-/)).toBeTruthy());
    alertSpy.mockRestore();
    const [record] = await db.get('transfers').query().fetch() as unknown as Array<{ _raw: Record<string, unknown> }>;
    expect(record._raw).toMatchObject({ amount_cents: 1000, rate_num: 23, rate_den: 25, to_currency_code: 'EUR' });
    const legs = await db.get('transactions').query().fetch() as unknown as Array<{ amountSigned: number; currencyCode?: string }>;
    expect(legs.map(l => l.amountSigned).sort((a, b) => a - b)).toEqual([-1000, 920]);
  });
});
