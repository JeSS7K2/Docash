/**
 * Contrato P8-02: puente de exportación nativo y líneas del PDF.
 * El módulo nativo no corre en Jest: se prueba el contrato JS (llamadas,
 * nombre de archivo, rechazo sin módulo) y el contenido de las líneas.
 */
import { beforeEach, afterEach, describe, expect, it, jest } from '@jest/globals';
import { NativeModules } from 'react-native';
import type { ReportRow } from '../../src/db/reportCsv';
import { buildReportPdfLines, MAX_LINE_CHARS } from '../../src/export/reportPdf';
import {
  cleanupReportExports,
  exportReportCsvFile,
  exportReportPdfFile,
} from '../../src/export/reportExport';

const mockExport = {
  exportCsv: jest.fn(async () => '/exports/report.csv'),
  exportPdf: jest.fn(async () => '/exports/report.pdf'),
  cleanup: jest.fn(async () => undefined),
};

beforeEach(() => {
  (NativeModules as Record<string, unknown>).ReportExport = mockExport;
  mockExport.exportCsv.mockClear();
  mockExport.exportPdf.mockClear();
  mockExport.cleanup.mockClear();
});

afterEach(() => {
  (NativeModules as Record<string, unknown>).ReportExport = undefined;
});

function row(overrides: Partial<ReportRow> = {}): ReportRow {
  return {
    dateKey: '2026-12-15',
    kind: 'expense',
    account: 'Cash',
    currency: 'USD',
    rate: 1,
    scale: 2,
    originalCurrency: '',
    originalAmount: '',
    rateAt: '',
    rateMethod: '',
    rateTarget: 'USD',
    category: 'Food',
    note: 'lunch',
    amountCents: 1000,
    amountSigned: -1000,
    ...overrides,
  };
}

describe('reportExport bridge (P8-02)', () => {
  it('passes the CSV string and filename to the native module', async () => {
    await expect(exportReportCsvFile('\uFEFFdate_key\r\n', 'report.csv')).resolves.toBe(
      '/exports/report.csv',
    );
    expect(mockExport.exportCsv).toHaveBeenCalledWith('\uFEFFdate_key\r\n', 'report.csv');
  });

  it('passes the PDF lines and filename to the native module', async () => {
    await expect(exportReportPdfFile(['Docash'], 'report.pdf')).resolves.toBe(
      '/exports/report.pdf',
    );
    expect(mockExport.exportPdf).toHaveBeenCalledWith(['Docash'], 'report.pdf');
  });

  it('cleans up through the native module', async () => {
    await expect(cleanupReportExports()).resolves.toBeUndefined();
    expect(mockExport.cleanup).toHaveBeenCalled();
  });

  it('rejects when the native module is unavailable', async () => {
    (NativeModules as Record<string, unknown>).ReportExport = undefined;
    try {
      await expect(exportReportCsvFile('x', 'y.csv')).rejects.toThrow('ReportExport unavailable');
      await expect(exportReportPdfFile(['x'], 'y.pdf')).rejects.toThrow('ReportExport unavailable');
      await expect(cleanupReportExports()).rejects.toThrow('ReportExport unavailable');
    } finally {
      (NativeModules as Record<string, unknown>).ReportExport = mockExport;
    }
  });
});

describe('buildReportPdfLines (P8-02)', () => {
  it('summarizes per currency in deterministic order with income, expense, net and count', () => {
    const rows = [
      row({ currency: 'EUR', amountCents: 2000, amountSigned: 2000, dateKey: '2026-12-14' }),
      row({ currency: 'EUR', amountCents: 500, amountSigned: -500, dateKey: '2026-12-15' }),
      row({ currency: 'USD', amountCents: 1000, amountSigned: -1000 }),
    ];
    const lines = buildReportPdfLines(rows, 'es', 'diciembre de 2026');
    expect(lines[0]).toBe('Docash');
    expect(lines[1]).toBe('diciembre de 2026');
    const euroSummary = lines.find(l => l.startsWith('EUR ·'))!;
    // Intl usa espacio sin salto: se compara con \s.
    expect(euroSummary).toMatch(/Ingresos 20,00\s*€/);
    expect(euroSummary).toMatch(/Gastos 5,00\s*€/);
    expect(euroSummary).toMatch(/Neto 15,00\s*€/);
    expect(euroSummary).toContain('2 Movimientos');
    const usdSummary = lines.find(l => l.startsWith('USD ·'))!;
    expect(usdSummary).toContain('1 Movimiento');
    // Orden determinista de divisas y de movimientos (entradas tal cual).
    expect(lines.indexOf(lines.find(l => l.startsWith('EUR ·'))!)).toBeLessThan(
      lines.indexOf(usdSummary),
    );
  });

  it('includes one movement line per row and blank separators between currencies', () => {
    const rows = [
      row(),
      row({ currency: 'EUR', amountCents: 2000, amountSigned: 2000, kind: 'income' }),
    ];
    const lines = buildReportPdfLines(rows, 'en', 'December 2026');
    expect(lines.filter(l => l.startsWith('2026-12-15'))).toHaveLength(2);
    expect(lines.filter(l => l === '')).toHaveLength(2);
  });

  it('clamps every line to the native draw limit', () => {
    const rows = [row({ account: 'A'.repeat(200), note: 'n'.repeat(300) })];
    for (const line of buildReportPdfLines(rows, 'en', 'December 2026')) {
      expect(line.length).toBeLessThanOrEqual(MAX_LINE_CHARS);
    }
  });

  it('is deterministic for identical input', () => {
    const rows = [row(), row({ dateKey: '2026-12-14', amountCents: 250, amountSigned: -250 })];
    expect(buildReportPdfLines(rows, 'es', 'diciembre de 2026')).toEqual(
      buildReportPdfLines(rows, 'es', 'diciembre de 2026'),
    );
  });
});
