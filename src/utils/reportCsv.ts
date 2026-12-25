/**
 * CSV puro (P8-01), sin dependencias: escapado RFC-4180, protección de
 * inyección de fórmulas (OWASP), serialización UTF-8 con BOM + CRLF para que
 * Excel/Sheets lo abran correctamente, y un parser mínimo para el roundtrip
 * de tests. El orden de columnas es fijo para el fixture golden.
 */

const FORMULA_LEAD = /^(?:[\t\r\n]|\s*[=+\-@])/;

/**
 * Prefija ' si el texto podría interpretarse como fórmula al abrir el CSV
 * en Excel/Sheets (=SUM, +2, -2+3|cmd, @macro, tab/CR inicial). Los números
 * no pasan por aquí: se serializan crudos.
 */
export function guardFormulaCell(text: string): string {
  return FORMULA_LEAD.test(text) ? `'${text}` : text;
}

function escapeCell(value: string | number): string {
  if (typeof value === 'number') {
    return String(value);
  }
  const guarded = guardFormulaCell(value);
  return /[",\r\n]/.test(guarded) ? `"${guarded.replace(/"/g, '""')}"` : guarded;
}

/** Cabecera del informe (orden fijo, consumido por src/db/reportCsv.ts). */
export const CSV_HEADER = [
  'date_key',
  'kind',
  'account',
  'currency',
  'rate',
  'category',
  'note',
  'amount_cents',
  'amount_signed',
  'currency_scale', 'original_currency', 'original_minor', 'rate_at', 'rate_method', 'rate_target',
] as const;

/**
 * Serializa filas a CSV UTF-8: BOM inicial, CRLF entre líneas y CRLF final,
 * de modo que el archivo es idéntico ante la misma entrada (reproducible)
 * y parsea igual en roundtrip.
 */
export function toCsv(rows: (string | number)[][]): string {
  const lines = [CSV_HEADER, ...rows].map(row => row.map(escapeCell).join(','));
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

/** Parser mínimo para el roundtrip de tests: BOM, CRLF y celdas con comillas. */
export function parseCsv(csv: string): string[][] {
  const text = csv.charCodeAt(0) === 0xfeff ? csv.slice(1) : csv;
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const endRow = () => {
    row.push(cell);
    rows.push(row);
    row = [];
    cell = '';
  };
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r' && text[i + 1] === '\n') {
      endRow();
      i += 1;
    } else {
      cell += ch;
    }
  }
  if (cell !== '' || row.length > 0) {
    endRow();
  }
  return rows;
}
