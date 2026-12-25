import { describe, expect, it } from '@jest/globals';
import { CSV_HEADER, guardFormulaCell, parseCsv, toCsv } from '../../src/utils/reportCsv';

describe('guardFormulaCell', () => {
  it.each([
    ['=SUM(A1)', "'=SUM(A1)"],
    ['+2+3', "'+2+3"],
    ['-2+3|cmd', "'-2+3|cmd"],
    ['@macro', "'@macro"],
    ['\tX', "'\tX"],
    ['2026-10-05', '2026-10-05'],
    ['lunch', 'lunch'],
  ])('guards %p', (input, expected) => {
    expect(guardFormulaCell(input)).toBe(expected);
  });
});

describe('toCsv', () => {
  it('emits BOM, CRLF line endings and fixed header', () => {
    const csv = toCsv([['2026-10-01', 'expense', 'Cash', 'USD', 1, 'Food', 'lunch', 1000, -1000]]);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv.endsWith('\r\n')).toBe(true);
    expect(csv).not.toContain('\n\r');
    const lines = csv.slice(1).split('\r\n');
    expect(lines[0]).toBe([...CSV_HEADER].join(','));
  });

  it('escapes commas, quotes and newlines; serializes numbers raw', () => {
    const csv = toCsv([
      ['a,b', 'he said "hi"', 'line1\nline2', -1000],
    ]);
    const dataLine = csv.slice(1).split('\r\n')[1];
    expect(dataLine).toBe('"a,b","he said ""hi""","line1\nline2",-1000');
  });

  it('golden fixture: fixed input → exact CSV', () => {
    const rows = [
      ['2026-10-01', 'expense', 'Cash', 'USD', 1, 'Food', 'lunch', 1000, -1000],
      ['2026-10-02', 'income', 'Cash', 'USD', 1, 'Salary', 'pay=day, "ok"', 200000, 200000],
      ['2026-10-03', 'expense', 'Bank', 'EUR', 1, '', '=SUM(A1)', 500, -500],
    ];
    const expected =
      '\uFEFFdate_key,kind,account,currency,rate,category,note,amount_cents,amount_signed,currency_scale,original_currency,original_minor,rate_at,rate_method,rate_target\r\n' +
      '2026-10-01,expense,Cash,USD,1,Food,lunch,1000,-1000\r\n' +
      '2026-10-02,income,Cash,USD,1,Salary,"pay=day, ""ok""",200000,200000\r\n' +
      "2026-10-03,expense,Bank,EUR,1,,'=SUM(A1),500,-500\r\n";
    expect(toCsv(rows)).toBe(expected);
  });

  it('roundtrip: parseCsv(toCsv(rows)) returns header and guarded cells', () => {
    const rows = [
      ['2026-10-01', 'expense', 'Cash', 'USD', 1, 'Food', 'lunch', 1000, -1000],
      ['2026-10-02', 'income', 'Cash', 'USD', 1, 'Salary', 'pay=day, "ok"', 200000, 200000],
      ['2026-10-03', 'expense', 'Bank', 'EUR', 1, '', '=SUM(A1)', 500, -500],
    ];
    const parsed = parseCsv(toCsv(rows));
    expect(parsed[0]).toEqual([...CSV_HEADER]);
    expect(parsed[1]).toEqual(['2026-10-01', 'expense', 'Cash', 'USD', '1', 'Food', 'lunch', '1000', '-1000']);
    expect(parsed[2]).toEqual(['2026-10-02', 'income', 'Cash', 'USD', '1', 'Salary', 'pay=day, "ok"', '200000', '200000']);
    // El guard deja la fórmula como texto literal al reabrir el archivo.
    expect(parsed[3]).toEqual(['2026-10-03', 'expense', 'Bank', 'EUR', '1', '', "'=SUM(A1)", '500', '-500']);
    expect(parsed).toHaveLength(4);
  });

  it('is deterministic: same rows → same string', () => {
    const rows = [['2026-10-01', 'expense', 'Cash', 'USD', 1, '', 'a"b', 1, -1]];
    expect(toCsv(rows)).toBe(toCsv(rows.slice()));
  });
});
