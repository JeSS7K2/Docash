/**
 * Contrato P8-02: puente de exportación nativo y contenido del PDF y del Excel.
 * El módulo nativo no corre en Jest: se prueba lo que recibe.
 */
import { beforeEach, afterEach, describe, expect, it, jest } from '@jest/globals';
import { NativeModules } from 'react-native';
import type { ReportRow } from '../../src/db/reportCsv';
import {
  cleanupReportExports,
  exportReportCsvFile,
  exportReportPdfFile,
  exportReportXlsxFile,
  toBase64,
} from '../../src/export/reportExport';
import { fitText, renderPdf, svgPath, textWidth } from '../../src/export/pdf';
import { buildReportDocument, buildReportSheets } from '../../src/export/reportDocument';
import { buildXlsx, columnName, crc32, excelDate, utf8 } from '../../src/export/xlsx';

const mockExport = {
  exportCsv: jest.fn(async () => '/exports/report.csv'),
  exportFile: jest.fn(async () => '/exports/report.bin'),
  cleanup: jest.fn(async () => undefined),
};

beforeEach(() => {
  (NativeModules as Record<string, unknown>).ReportExport = mockExport;
  mockExport.exportCsv.mockClear();
  mockExport.exportFile.mockClear();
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

const context = { locale: 'es' as const, period: 'diciembre de 2026', now: new Date(Date.UTC(2026, 11, 26, 12)) };
const rows = [
  row(),
  row({ kind: 'income', amountCents: 500000, amountSigned: 500000, note: '=HYPERLINK("x") <b>' }),
  row({ kind: 'transfer', amountCents: 700, amountSigned: -700, note: 'a ahorro' }),
  row({ currency: 'EUR', amountCents: 2000, amountSigned: -2000 }),
];

describe('reportExport bridge (P8-02)', () => {
  it('passes the CSV string and filename to the native module', async () => {
    await expect(exportReportCsvFile('\uFEFFdate_key\r\n', 'report.csv')).resolves.toBe('/exports/report.csv');
    expect(mockExport.exportCsv).toHaveBeenCalledWith('\uFEFFdate_key\r\n', 'report.csv');
  });

  it('sends PDF and Excel as base64 with their type', async () => {
    await exportReportPdfFile(rows, context, 'r.pdf');
    await exportReportXlsxFile(rows, context, 'r.xlsx');
    const calls = mockExport.exportFile.mock.calls as unknown as Array<[string, string, string]>;
    expect(calls[0][0].startsWith(toBase64(utf8('%PDF-1.7')).slice(0, 10))).toBe(true);
    expect(calls[0].slice(1)).toEqual(['r.pdf', 'application/pdf']);
    expect(calls[1][0].startsWith('UEsDB')).toBe(true);
    expect(calls[1][2]).toContain('spreadsheetml.sheet');
    expect(toBase64(utf8('Docash'))).toBe('RG9jYXNo');
    expect(toBase64(utf8('ab'))).toBe('YWI=');
  });

  it('cleans up, and rejects when the native module is unavailable', async () => {
    await expect(cleanupReportExports()).resolves.toBeUndefined();
    (NativeModules as Record<string, unknown>).ReportExport = undefined;
    await expect(exportReportCsvFile('x', 'y.csv')).rejects.toThrow('ReportExport unavailable');
    await expect(exportReportPdfFile(rows, context, 'y.pdf')).rejects.toThrow('ReportExport unavailable');
  });
});

describe('contenido del reporte', () => {
  it('totals per currency without counting transfers', () => {
    const doc = buildReportDocument(rows, context);
    expect(doc.kpis).toHaveLength(6);
    expect(doc.kpis[3].value).toMatch(/5000,00|5\.000,00/);
    expect(doc.kpis[4].value).toMatch(/10,00/);
    expect(doc.tables[0].rows).toHaveLength(4);
    expect(doc.note).toContain('transferencias');
  });

  it('writes a branded PDF with metadata, page numbers and repeated headers', () => {
    const many = Array.from({ length: 120 }, (_, index) => row({ note: `compra ${index} (ñ) €` }));
    const pdf = renderPdf(buildReportDocument(many, context));
    const pages = Number(/\/Count (\d+)/.exec(pdf)![1]);
    expect(pages).toBeGreaterThan(2);
    expect(pdf).toContain('/Title <FEFF0052');
    expect(buildReportDocument(many, { ...context, type: 'expense' }).kpis).toHaveLength(1);
    expect(pdf).toContain('/Lang (es)');
    expect(pdf).toContain(`(P\\341gina ${pages} de ${pages}) Tj`);
    expect(pdf.match(/\(Importe\) Tj/g)).toHaveLength(pages);
    expect([...pdf].every(char => char.charCodeAt(0) < 256)).toBe(true);
    // Los desplazamientos del índice apuntan a cada objeto.
    const xref = Number(/startxref\n(\d+)/.exec(pdf)![1]);
    pdf.slice(xref).split('\n').slice(3).filter(line => / n $/.test(line)).forEach((line, index) => {
      expect(pdf.slice(Number(line.slice(0, 10))).startsWith(`${index + 1} 0 obj`)).toBe(true);
    });
  });

  it('measures, truncates and draws the logo paths', () => {
    expect(textWidth('00', 10)).toBeCloseTo(11.12);
    expect(textWidth(fitText('x'.repeat(100), 50, 10), 10)).toBeLessThanOrEqual(50);
    expect(svgPath('M0 0H10V10Q10 16 4 16Z')).toBe('0 0 m 10 0 l 10 10 l 10 14 8 16 4 16 c h');
  });

  it('writes numbers and dates as such, and text never as a formula', () => {
    const sheets = buildReportSheets(rows, context);
    expect(sheets.map(sheet => sheet.name)).toEqual(['Resumen', 'Movimientos']);
    expect(sheets[1].rows[0][6]).toEqual({ number: -10, decimals: 2 });
    const xml = String.fromCharCode(...buildXlsx(sheets, { title: 't', createdAt: context.now }));
    expect(xml).toContain('<c r="A2" s="5"><v>' + excelDate('2026-12-15'));
    expect(xml).toContain('=HYPERLINK(&quot;x&quot;) &lt;b&gt;');
    expect(xml).not.toContain('<f>');
    expect(columnName(27)).toBe('AB');
    expect(crc32(utf8('123456789'))).toBe(0xcbf43926);
  });
});
