import React from 'react';
import { Alert, Platform } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { describe, expect, it, jest, beforeEach } from '@jest/globals';
import EntrySheet from '../src/ui/components/EntrySheet';
import { seedDatabase } from '../src/db/seed';
import { createTestDatabase } from '../src/db/testDb';
import { useEntry } from '../src/state/useEntry';
import { useSettings } from '../src/state/useSettings';
import { createTransaction } from '../src/db/operations';
import { saveManualRate, clearFxRateCache } from '../src/services/fxRates';
import type Transaction from '../src/db/models/Transaction';
import type TransactionFxEdit from '../src/db/models/TransactionFxEdit';
import type { Database } from '@nozbe/watermelondb';

jest.mock('@gluestack-ui/themed', () => jest.requireActual('./helpers/gluestackMock'));
jest.mock('@react-native-community/datetimepicker', () => ({
  __esModule: true,
  default: () => null,
  DateTimePickerAndroid: { open: jest.fn() },
}));

jest.mock('../src/db/database', () => ({
  ensurePerformanceSetup: jest.fn<() => Promise<void>>().mockResolvedValue(undefined),
}));

/**
 * P2-03 · UI de captura FX: divisa de captura, tasa manual offline,
 * confirmación de tasa stale, edición con antes/después y movimientos
 * ordinarios sin confirmación FX.
 */

const NOW = Date.now();
const STALE_AT = NOW - 25 * 60 * 60 * 1000; // >24 h ⇒ stale (D-04)

async function seededDb(): Promise<Database> {
  const db = createTestDatabase();
  await seedDatabase(db);
  return db;
}

type AlertSpy = ReturnType<typeof jest.spyOn>;

function alertButtons(spy: AlertSpy): Array<{ text?: string; onPress?: () => void }> {
  const calls = spy.mock.calls as Array<[string, string, Array<{ text?: string; onPress?: () => void }>]>;
  return calls[calls.length - 1][2];
}

async function openExpenseWithCategory(screen: ReturnType<typeof render>) {
  fireEvent.press(screen.getByTestId('category-select'));
  const option = await waitFor(() => screen.getByTestId('category-option-cat_food'));
  fireEvent.press(option);
}

describe('EntrySheet · captura FX (P2-03)', () => {
  beforeEach(() => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
    clearFxRateCache();
    useSettings.setState({ locale: 'en' });
  });

  it('registra en EUR con tasa manual y guarda el equivalente exacto en USD', async () => {
    const db = await seededDb();
    useEntry.getState().openSheet('expense');
    const screen = render(<EntrySheet db={db} />);
    await waitFor(() => expect(screen.getByTestId('fx-currency')).toBeTruthy());
    // La cuenta destino debe estar inicializada antes de poder guardar.
    await waitFor(() => expect(screen.getByText('Cash')).toBeTruthy());

    fireEvent.press(screen.getByTestId('fx-currency'));
    fireEvent.press(screen.getByTestId('fx-currency-option-EUR'));
    await waitFor(() => expect(screen.getByTestId('fx-rate')).toBeTruthy());
    fireEvent.changeText(screen.getByTestId('entry-amount'), '10');
    fireEvent.changeText(screen.getByTestId('fx-rate'), '0.92');
    await openExpenseWithCategory(screen);
    fireEvent.press(screen.getByTestId('entry-submit'));

    const [tx] = await waitFor(async () => {
      const rows = await db.get<Transaction>('transactions').query().fetch();
      expect(rows).toHaveLength(1);
      return rows;
    });
    expect(tx.currencyCode).toBe('USD');
    expect(tx.amountCents).toBe(920);
    expect(tx.originalCurrencyCode).toBe('EUR');
    expect(tx.originalAmountCents).toBe(1000);
    expect(tx.rateNum).toBe(23);
    expect(tx.rateDen).toBe(25);
    expect(tx.rateMethod).toBe('manual');
  });

  it('confirma explícitamente una tasa stale cacheada antes de usarla (D-04)', async () => {
    const db = await seededDb();
    saveManualRate('EUR', 'USD', '0.9', STALE_AT);
    useEntry.getState().openSheet('expense');
    const screen = render(<EntrySheet db={db} />);
    await waitFor(() => expect(screen.getByTestId('fx-currency')).toBeTruthy());
    await waitFor(() => expect(screen.getByText('Cash')).toBeTruthy());
    fireEvent.press(screen.getByTestId('fx-currency'));
    fireEvent.press(screen.getByTestId('fx-currency-option-EUR'));
    await waitFor(() => expect(screen.getByTestId('fx-rate').props.value).toBe('0.9'));
    fireEvent.changeText(screen.getByTestId('entry-amount'), '10');
    await openExpenseWithCategory(screen);

    const alertSpy = jest.spyOn(Alert, 'alert');
    fireEvent.press(screen.getByTestId('entry-submit'));
    await waitFor(() => expect(alertSpy.mock.calls.length).toBeGreaterThan(0));
    const [title] = alertSpy.mock.calls[alertSpy.mock.calls.length - 1] as unknown as [string];
    expect(title).toContain('outdated');
    const buttons = alertButtons(alertSpy);
    buttons[0]?.onPress?.(); // cancelar ⇒ no se escribe nada
    expect(await db.get<Transaction>('transactions').query().fetchCount()).toBe(0);

    fireEvent.press(screen.getByTestId('entry-submit'));
    await waitFor(() => expect((alertSpy.mock.calls as unknown[]).length).toBe(2));
    alertButtons(alertSpy)[1]?.onPress?.(); // usar de todos modos
    const [tx] = await waitFor(async () => {
      const rows = await db.get<Transaction>('transactions').query().fetch();
      expect(rows).toHaveLength(1);
      return rows;
    });
    expect(tx.amountCents).toBe(900);
    expect(tx.rateNum).toBe(9);
    expect(tx.rateDen).toBe(10);
    expect(tx.rateAt).toBe(STALE_AT); // se usó la tasa guardada, no "ahora"
    alertSpy.mockRestore();
  });

  it('edita un convertido con antes/después confirmado y auditoría atómica', async () => {
    const db = await seededDb();
    const tx = await createTransaction(db, {
      accountId: 'acc_cash', categoryId: 'cat_food', kind: 'expense', note: '',
      fx: { originalAmountCents: 1000, originalCurrencyCode: 'EUR', rateNum: 23, rateDen: 25, rateAt: NOW, rateMethod: 'manual' },
    });
    useEntry.getState().openEdit({ id: tx.id, kind: 'expense', amountCents: 920, categoryId: 'cat_food' });
    const screen = render(<EntrySheet db={db} />);
    // El importe editable es el ORIGINAL (10.00 EUR), no el convertido.
    await waitFor(() => expect(screen.getByTestId('entry-amount').props.value).toBe('10'));
    await waitFor(() => expect(screen.getByTestId('fx-rate').props.value).toBe('0.92'));

    fireEvent.changeText(screen.getByTestId('entry-amount'), '12');
    const alertSpy = jest.spyOn(Alert, 'alert');
    fireEvent.press(screen.getByTestId('entry-submit'));
    await waitFor(() => expect(alertSpy.mock.calls.length).toBe(1));
    const [title, body] = alertSpy.mock.calls[0] as unknown as [string, string];
    expect(title).toContain('Confirm');
    expect(body).toContain('10'); // antes
    expect(body).toContain('12'); // después
    alertButtons(alertSpy)[1]?.onPress?.();

    await waitFor(async () => {
      const updated = await db.get<Transaction>('transactions').find(tx.id);
      expect(updated.amountCents).toBe(1104);
      expect(updated.originalAmountCents).toBe(1200);
    });
    const audits = await db.get<TransactionFxEdit>('transaction_fx_edits').query().fetch();
    expect(audits).toHaveLength(1);
    expect(audits[0].beforeAmountCents).toBe(920);
    expect(audits[0].afterAmountCents).toBe(1104);
    expect(audits[0].beforeOriginalAmountCents).toBe(1000);
    expect(audits[0].afterOriginalAmountCents).toBe(1200);
    alertSpy.mockRestore();
  });

  it('edita metadatos de un convertido sin Alert ni auditoría (snapshot inmutable)', async () => {
    const db = await seededDb();
    const tx = await createTransaction(db, {
      accountId: 'acc_cash', categoryId: 'cat_food', kind: 'expense', note: 'lunch',
      fx: { originalAmountCents: 1000, originalCurrencyCode: 'EUR', rateNum: 23, rateDen: 25, rateAt: NOW, rateMethod: 'manual' },
    });
    useEntry.getState().openEdit({ id: tx.id, kind: 'expense', amountCents: 920, categoryId: 'cat_food', note: 'lunch' });
    const screen = render(<EntrySheet db={db} />);
    await waitFor(() => expect(screen.getByTestId('entry-amount').props.value).toBe('10'));
    const alertSpy = jest.spyOn(Alert, 'alert');
    fireEvent.press(screen.getByTestId('entry-submit'));
    await waitFor(async () => {
      const updated = await db.get<Transaction>('transactions').find(tx.id);
      expect(updated.note).toBe('lunch');
      expect(updated.amountCents).toBe(920);
    });
    expect(alertSpy.mock.calls.length).toBe(0);
    expect(await db.get<TransactionFxEdit>('transaction_fx_edits').query().fetchCount()).toBe(0);
    alertSpy.mockRestore();
  });

  it('no exige confirmación FX al editar un movimiento ordinario (regresión)', async () => {
    const db = await seededDb();
    const tx = await createTransaction(db, {
      accountId: 'acc_cash', categoryId: 'cat_food', kind: 'expense', amountCents: 1000,
    });
    useEntry.getState().openEdit({ id: tx.id, kind: 'expense', amountCents: 1000, categoryId: 'cat_food' });
    const screen = render(<EntrySheet db={db} />);
    await waitFor(() => expect(screen.getByTestId('entry-amount').props.value).toBe('10'));
    expect(screen.queryByTestId('fx-rate')).toBeNull();
    const alertSpy = jest.spyOn(Alert, 'alert');
    fireEvent.changeText(screen.getByTestId('entry-amount'), '25');
    fireEvent.press(screen.getByTestId('entry-submit'));
    await waitFor(async () => expect((await db.get<Transaction>('transactions').find(tx.id)).amountCents).toBe(2500));
    expect(alertSpy.mock.calls.length).toBe(0);
    alertSpy.mockRestore();
  });
});
