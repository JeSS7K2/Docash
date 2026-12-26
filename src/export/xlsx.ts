/**
 * Libro de Excel (.xlsx) mínimo y válido: importes y fechas como números, encabezado con la marca,
 * primera fila fija, filtros y anchos de columna. Zip sin compresión, sin dependencias.
 */
export type Cell =
  | { text: string; style?: 'title' | 'muted' | 'bold' }
  | { number: number; decimals: number }
  | { date: string }
  | null;

export interface Sheet {
  name: string;
  widths: number[];
  /** Filas antes del encabezado (título del reporte). */
  intro?: Cell[][];
  header: string[];
  rows: Cell[][];
  filter?: boolean;
}

const escape = (text: string) => text
  // eslint-disable-next-line no-control-regex
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const columnName = (index: number): string => (index < 26 ? '' : columnName(Math.floor(index / 26) - 1)) + String.fromCharCode(65 + (index % 26));

/** Número de serie de Excel: días desde 1899-12-30. */
export const excelDate = (key: string): number => {
  const [year, month, day] = key.split('-').map(Number);
  return Math.round((Date.UTC(year, month - 1, day) - Date.UTC(1899, 11, 30)) / 86_400_000);
};

// Índices de cellXfs de styles.xml.
const STYLE = { header: 1, title: 2, muted: 3, bold: 4, date: 5, whole: 6, cents: 7, mills: 8 };

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="4"><numFmt numFmtId="164" formatCode="yyyy-mm-dd"/><numFmt numFmtId="165" formatCode="#,##0;[Red]-#,##0"/><numFmt numFmtId="166" formatCode="#,##0.00;[Red]-#,##0.00"/><numFmt numFmtId="167" formatCode="#,##0.000;[Red]-#,##0.000"/></numFmts>
<fonts count="5"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><b/><sz val="16"/><color rgb="FF0D62D0"/><name val="Calibri"/></font><font><sz val="10"/><color rgb="FF525F73"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FF0D1A33"/><name val="Calibri"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF0D62D0"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="9"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="166" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="167" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

function cellXml(cell: Cell, ref: string): string {
  if (!cell) return '';
  if ('number' in cell) return `<c r="${ref}" s="${cell.decimals === 0 ? STYLE.whole : cell.decimals === 3 ? STYLE.mills : STYLE.cents}"><v>${cell.number}</v></c>`;
  if ('date' in cell) return `<c r="${ref}" s="${STYLE.date}"><v>${excelDate(cell.date)}</v></c>`;
  // Cadena en línea: nunca se interpreta como fórmula.
  return `<c r="${ref}" t="inlineStr"${cell.style ? ` s="${STYLE[cell.style]}"` : ''}><is><t xml:space="preserve">${escape(cell.text)}</t></is></c>`;
}

function sheetXml(sheet: Sheet): string {
  const headerRow = (sheet.intro?.length ?? 0) + 1;
  const rows: Cell[][] = [...(sheet.intro ?? []), sheet.header.map(text => ({ text })), ...sheet.rows];
  const data = rows.map((row, r) => `<row r="${r + 1}">${row.map((cell, c) => (r + 1 === headerRow && cell && 'text' in cell
    ? `<c r="${columnName(c)}${r + 1}" t="inlineStr" s="${STYLE.header}"><is><t>${escape(cell.text)}</t></is></c>`
    : cellXml(cell, `${columnName(c)}${r + 1}`))).join('')}</row>`).join('');
  const cols = sheet.widths.map((width, i) => `<col min="${i + 1}" max="${i + 1}" width="${width}" customWidth="1"/>`).join('');
  const filter = sheet.filter ? `<autoFilter ref="A${headerRow}:${columnName(sheet.header.length - 1)}${rows.length}"/>` : '';
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<sheetViews><sheetView workbookViewId="0"><pane ySplit="${headerRow}" topLeftCell="A${headerRow + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` +
    `<sheetFormatPr defaultRowHeight="15"/><cols>${cols}</cols><sheetData>${data}</sheetData>${filter}` +
    `<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="portrait" fitToHeight="0"/></worksheet>`;
}

export function utf8(text: string): Uint8Array {
  const binary = unescape(encodeURIComponent(text));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

const CRC = Array.from({ length: 256 }, (_, i) => {
  let value = i;
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value >>> 0;
});
export const crc32 = (bytes: Uint8Array): number => {
  let value = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) value = CRC[(value ^ bytes[i]) & 0xff] ^ (value >>> 8);
  return (value ^ 0xffffffff) >>> 0;
};

function zip(files: Array<[string, string]>): Uint8Array {
  const out: number[] = [];
  const directory: number[] = [];
  const u16 = (list: number[], value: number) => list.push(value & 255, (value >>> 8) & 255);
  const u32 = (list: number[], value: number) => { u16(list, value); u16(list, value >>> 16); };
  const add = (list: number[], bytes: Uint8Array) => { for (let i = 0; i < bytes.length; i++) list.push(bytes[i]); };
  for (const [path, content] of files) {
    const name = utf8(path);
    const data = utf8(content);
    const offset = out.length;
    const common = (list: number[]) => {
      u16(list, 20); u16(list, 0x800); u16(list, 0); u16(list, 0); u16(list, 0x21);
      u32(list, crc32(data)); u32(list, data.length); u32(list, data.length); u16(list, name.length); u16(list, 0);
    };
    u32(out, 0x04034b50); common(out); add(out, name); add(out, data);
    u32(directory, 0x02014b50); u16(directory, 20); common(directory);
    u16(directory, 0); u16(directory, 0); u16(directory, 0); u32(directory, 0); u32(directory, offset); add(directory, name);
  }
  const start = out.length;
  for (const byte of directory) out.push(byte);
  u32(out, 0x06054b50); u16(out, 0); u16(out, 0); u16(out, files.length); u16(out, files.length);
  u32(out, directory.length); u32(out, start); u16(out, 0);
  return Uint8Array.from(out);
}

export function buildXlsx(sheets: Sheet[], { title, createdAt }: { title: string; createdAt: Date }): Uint8Array {
  const main = 'application/vnd.openxmlformats-officedocument';
  const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const names = sheets.map(sheet => escape(sheet.name.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31)));
  return zip([
    ['[Content_Types].xml', `${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${main}.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${main}.spreadsheetml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${main}.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels', `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`],
    ['docProps/core.xml', `${head}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${escape(title)}</dc:title><dc:creator>Docash</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${createdAt.toISOString().slice(0, 19)}Z</dcterms:created></cp:coreProperties>`],
    ['xl/workbook.xml', `${head}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${rel}"><sheets>${names.map((name, i) => `<sheet name="${name}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${rel}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${rel}/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', STYLES],
    ...sheets.map((sheet, i): [string, string] => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(sheet)]),
  ]);
}
