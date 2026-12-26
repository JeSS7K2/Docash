import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { NativeModules } from 'react-native';
import { beforeEach, afterEach, describe, expect, it, jest } from '@jest/globals';
import ReportSheet from '../src/ui/components/ReportSheet';
import { createTransaction } from '../src/db/operations';
import { seedDatabase } from '../src/db/seed';
import { createTestDatabase } from '../src/db/testDb';
import { reportDictionary } from '../src/i18n/report';
import { useSettings } from '../src/state/useSettings';

const mockExport = {
  exportCsv: jest.fn(async () => '/tmp/docash-exports/report.csv'),
  exportFile: jest.fn(async () => '/tmp/docash-exports/report.pdf'),
  cleanup: jest.fn(async () => undefined),
};

const mockShowToast = jest.fn();

jest.mock('../src/ui/Toast', () => ({
  useToast: () => ({ showToast: mockShowToast, showError: jest.fn() }),
}));

jest.mock('@gluestack-ui/themed', () => jest.requireActual('./helpers/gluestackMock'));

const NOW = new Date(2026, 11, 15, 12, 0, 0).getTime();

beforeEach(async () => {
  jest.spyOn(Date, 'now').mockReturnValue(NOW);
  (NativeModules as Record<string, unknown>).ReportExport = mockExport;
  mockExport.exportCsv.mockClear();
  mockExport.exportFile.mockClear();
  mockExport.cleanup.mockClear();
  mockShowToast.mockClear();
  useSettings.setState({ locale: 'es', theme: 'light', currency: 'USD' });
});

afterEach(() => {
  (Date.now as jest.Mock).mockRestore();
  (NativeModules as Record<string, unknown>).ReportExport = undefined;
});

async function seedOneExpense() {
  const db = createTestDatabase();
  await seedDatabase(db);
  await createTransaction(db, {
    accountId: 'acc_cash',
    categoryId: 'cat_food',
    kind: 'expense',
    amountCents: 1000,
    note: 'lunch',
    occurredOn: NOW - 60_000,
  });
  return db;
}

function renderSheet(db: Awaited<ReturnType<typeof seedOneExpense>>, accountIds: string[] = []) {
  const onClose = jest.fn();
  const screen = render(
    <ReportSheet db={db} visible onClose={onClose} accountIds={accountIds} />,
  );
  return { onClose, screen };
}

describe('ReportSheet (P8-02)', () => {
  it('renders ES labels and stats, and exports the CSV as a real file', async () => {
    const db = await seedOneExpense();
    const { screen } = renderSheet(db);

    await waitFor(() => expect(screen.getByTestId('report-stats-USD')).toBeTruthy());
    expect(screen.getByText('Compartir PDF')).toBeTruthy();
    expect(screen.getByText('Todas las cuentas')).toBeTruthy();

    fireEvent.press(screen.getByTestId('report-export-csv'));
    await waitFor(() => expect(mockExport.exportCsv).toHaveBeenCalled());
    const [csv, filename] = mockExport.exportCsv.mock.calls[0] as unknown as [string, string];
    expect(csv.startsWith('\uFEFFdate_key')).toBe(true);
    expect(csv).toContain(',expense,Efectivo,USD,1,Food,lunch,1000,-1000');
    expect(filename).toMatch(/^docash-report-month-2026-12-15\.csv$/);
    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith('Archivo compartido', 'success'),
    );
  });

  it('exports the branded PDF and the Excel file through the native module', async () => {
    const db = await seedOneExpense();
    const { screen } = renderSheet(db);

    await waitFor(() => expect(screen.getByTestId('report-stats-USD')).toBeTruthy());
    fireEvent.press(screen.getByTestId('report-export-pdf'));
    await waitFor(() => expect(mockExport.exportFile).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(mockShowToast).toHaveBeenCalled());
    fireEvent.press(screen.getByTestId('report-export-xlsx'));
    await waitFor(() => expect(mockExport.exportFile).toHaveBeenCalledTimes(2));
    const calls = mockExport.exportFile.mock.calls as unknown as Array<[string, string, string]>;
    expect(calls[0].slice(1)).toEqual(['docash-report-month-2026-12-15.pdf', 'application/pdf']);
    expect(calls[1][1]).toBe('docash-report-month-2026-12-15.xlsx');
  });

  it('shows an error toast when the native export fails', async () => {
    const db = await seedOneExpense();
    mockExport.exportCsv.mockRejectedValueOnce(new Error('boom'));
    const { screen } = renderSheet(db);
    await waitFor(() => expect(screen.getByTestId('report-stats-USD')).toBeTruthy());
    fireEvent.press(screen.getByTestId('report-export-csv'));
    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith('No se pudo generar el archivo'),
    );
  });

  it('renders EN labels with empty accounts list', async () => {
    const db = await seedOneExpense();
    useSettings.setState({ locale: 'en' });
    const { screen } = renderSheet(db);
    await waitFor(() => expect(screen.getByText('Share CSV')).toBeTruthy());
    expect(screen.getByText('Share PDF')).toBeTruthy();
    expect(screen.getByText('All accounts')).toBeTruthy();
    expect(screen.queryByText('Compartir CSV')).toBeNull();
  });

  it('shows count label when accountIds is provided', async () => {
    const db = await seedOneExpense();
    const { screen } = renderSheet(db, ['acc_cash']);
    await waitFor(() => expect(screen.getByText('1 cuentas')).toBeTruthy());
  });

  it('shows empty state for a filtered account without movements', async () => {
    const db = await seedOneExpense();
    const { screen } = renderSheet(db, ['acc_other']);
    await waitFor(() => expect(screen.getByText('No hay movimientos en esta selección')).toBeTruthy());
  });

  it('is a full page that closes from its header', async () => {
    const db = await seedOneExpense();
    const { screen, onClose } = renderSheet(db);
    await waitFor(() => expect(screen.getByTestId('report-stats-USD')).toBeTruthy());
    expect(screen.getByText('Informe')).toBeTruthy();
    expect(screen.getByText('Diciembre de 2026')).toBeTruthy();
    fireEvent.press(screen.getByTestId('report-close'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('report dictionary keeps en/es parity', () => {
    expect(Object.keys(reportDictionary.en).sort()).toEqual(Object.keys(reportDictionary.es).sort());
  });
});
