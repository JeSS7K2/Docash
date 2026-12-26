/**
 * PDF de reportes con la marca de Docash: A4, logo vectorial, texto seleccionable, encabezados de tabla
 * repetidos, páginas numeradas y metadatos. Escrito aquí para que salga igual en web, Android y iOS.
 */
import { APP_LOGO_SVG } from '../assets/logo';
import type { ReportDocument, ReportTable } from './reportDocument';

const PAGE = { width: 595.28, height: 841.89 };
const MARGIN = 40;
const CONTENT = PAGE.width - MARGIN * 2;
const BOTTOM = 56;
const ROW = 17;

// Tema claro de DESIGN.md: el documento se imprime sobre blanco.
const COLOR = { ink: '#0D1A33', muted: '#525F73', primary: '#0D62D0', faint: '#EBF0F7', border: '#DCE3EC', expense: '#C62828', income: '#1B7534', white: '#FFFFFF' };

/** Anchos de Helvetica (AFM) de los caracteres 32 a 126, en milésimas. */
const WIDTHS = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
  1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,
  333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
/** Lo que WinAnsi guarda fuera de Latin-1. */
const ANSI: Record<string, number> = { '€': 0x80, '‚': 0x82, '„': 0x84, '…': 0x85, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97 };

const clean = (text: string) => text.replace(/[\s  ]+/g, ' ').replace(/−/g, '-').replace(/→/g, '->');

export function textWidth(text: string, size: number, bold = false): number {
  let total = 0;
  for (const char of clean(text)) {
    const code = char.normalize('NFD').charCodeAt(0);
    total += WIDTHS[code - 32] ?? 556;
  }
  return (total * size * (bold ? 1.06 : 1)) / 1000;
}

/** Cadena literal de PDF en WinAnsi; lo que la fuente no tiene sale como «?». */
function literal(text: string): string {
  let out = '';
  for (const char of clean(text)) {
    const code = ANSI[char] ?? char.codePointAt(0)!;
    if (char === '(' || char === ')' || char === '\\') out += `\\${char}`;
    else if (code >= 32 && code < 127) out += char;
    else if (code >= 128 && code < 256) out += `\\${code.toString(8)}`;
    else out += '?';
  }
  return `(${out})`;
}

export function fitText(text: string, width: number, size: number, bold = false): string {
  if (textWidth(text, size, bold) <= width) return text;
  let out = text;
  while (out.length && textWidth(`${out}…`, size, bold) > width) out = out.slice(0, -1);
  return `${out}…`;
}

/** Los metadatos no usan WinAnsi: van en UTF-16. */
const unicode = (text: string) => `<FEFF${[...Array(clean(text).length).keys()].map(at => clean(text).charCodeAt(at).toString(16).padStart(4, '0')).join('').toUpperCase()}>`;

const n = (value: number) => Number(value.toFixed(3)).toString();
const rgb = (hex: string) => [1, 3, 5].map(at => n(parseInt(hex.slice(at, at + 2), 16) / 255)).join(' ');

/** Rectángulo redondeado en coordenadas de PDF. */
function rounded(x: number, y: number, w: number, h: number, r: number): string {
  const k = r * 0.4477;
  return `${n(x + r)} ${n(y)} m ${n(x + w - r)} ${n(y)} l ${n(x + w - k)} ${n(y)} ${n(x + w)} ${n(y + k)} ${n(x + w)} ${n(y + r)} c ` +
    `${n(x + w)} ${n(y + h - r)} l ${n(x + w)} ${n(y + h - k)} ${n(x + w - k)} ${n(y + h)} ${n(x + w - r)} ${n(y + h)} c ` +
    `${n(x + r)} ${n(y + h)} l ${n(x + k)} ${n(y + h)} ${n(x)} ${n(y + h - k)} ${n(x)} ${n(y + h - r)} c ` +
    `${n(x)} ${n(y + r)} l ${n(x)} ${n(y + k)} ${n(x + k)} ${n(y)} ${n(x + r)} ${n(y)} c h`;
}

/** Traduce el `d` de un path SVG (M H V L C S Q Z absolutos) a operadores de PDF. */
export function svgPath(d: string): string {
  const out: string[] = [];
  let x = 0; let y = 0; let cx = 0; let cy = 0; let startX = 0; let startY = 0;
  const curve = (x1: number, y1: number, x2: number, y2: number, x3: number, y3: number) => {
    out.push(`${n(x1)} ${n(y1)} ${n(x2)} ${n(y2)} ${n(x3)} ${n(y3)} c`);
    cx = x2; cy = y2; x = x3; y = y3;
  };
  for (const [, command, args] of d.matchAll(/([MHVLCSQZ])([^MHVLCSQZ]*)/g)) {
    const a = (args.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
    if (command === 'Z') { out.push('h'); x = startX; y = startY; continue; }
    const size = { M: 2, H: 1, V: 1, L: 2, C: 6, S: 4, Q: 4 }[command as 'M'];
    for (let at = 0; at < a.length; at += size) {
      const p = a.slice(at, at + size);
      if (command === 'C') curve(p[0], p[1], p[2], p[3], p[4], p[5]);
      else if (command === 'S') curve(2 * x - cx, 2 * y - cy, p[0], p[1], p[2], p[3]);
      else if (command === 'Q') curve(x + (2 / 3) * (p[0] - x), y + (2 / 3) * (p[1] - y), p[2] + (2 / 3) * (p[0] - p[2]), p[3] + (2 / 3) * (p[1] - p[3]), p[2], p[3]);
      else {
        if (command === 'H') x = p[0];
        else if (command === 'V') y = p[0];
        else { [x, y] = p; }
        cx = x; cy = y;
        const move = command === 'M' && at === 0;
        if (move) { startX = x; startY = y; }
        out.push(`${n(x)} ${n(y)} ${move ? 'm' : 'l'}`);
      }
    }
  }
  return out.join(' ');
}

/** El icono de la app (viewBox 512) dibujado como vectores, con la esquina superior izquierda en (x, y). */
function logo(x: number, y: number, size: number): string {
  const [first, inner, serif] = [...APP_LOGO_SVG.matchAll(/ d="([^"]+)"/g)].map(match => match[1]);
  const scale = size / 512;
  const circle = rounded(79, 71, 38, 38, 19);
  return `q ${n(scale)} 0 0 ${n(-scale)} ${n(x)} ${n(y)} cm ${rgb('#E9EDFF')} rg ${rounded(0, 0, 512, 512, 112)} f ` +
    `q 2 0 0 2 -8 0 cm ${rgb('#3B5BFF')} rg ${svgPath(first)} f ${rgb('#E9EDFF')} rg ${svgPath(inner)} f ${circle} f ` +
    `q 0.013994 0 0 -0.013994 87.946 98.816 cm ${rgb('#3B5BFF')} rg ${svgPath(serif)} f Q Q Q`;
}

class Layout {
  readonly pages: string[][] = [];
  y = 0;
  constructor(private doc: ReportDocument) { this.page(); }
  get ops() { return this.pages[this.pages.length - 1]; }
  text(value: string, x: number, y: number, size: number, color = COLOR.ink, bold = false, align: 'left' | 'right' = 'left') {
    const at = align === 'right' ? x - textWidth(value, size, bold) : x;
    this.ops.push(`BT /${bold ? 'F2' : 'F1'} ${n(size)} Tf ${rgb(color)} rg ${n(at)} ${n(y)} Td ${literal(value)} Tj ET`);
  }
  box(x: number, y: number, w: number, h: number, color: string, r = 0) {
    this.ops.push(`${rgb(color)} rg ${r ? rounded(x, y, w, h, r) : `${n(x)} ${n(y)} ${n(w)} ${n(h)} re`} f`);
  }
  page() {
    this.pages.push([]);
    const first = this.pages.length === 1;
    this.ops.push(logo(MARGIN, PAGE.height - MARGIN, first ? 40 : 22));
    if (first) {
      this.text('Docash', MARGIN + 50, PAGE.height - MARGIN - 17, 18, COLOR.ink, true);
      this.text(this.doc.tagline, MARGIN + 50, PAGE.height - MARGIN - 33, 9, COLOR.muted);
      this.text(this.doc.generated, PAGE.width - MARGIN, PAGE.height - MARGIN - 17, 9, COLOR.muted, false, 'right');
      this.box(MARGIN, PAGE.height - MARGIN - 52, CONTENT, 2, COLOR.primary);
      this.y = PAGE.height - MARGIN - 80;
      this.text(fitText(this.doc.title, CONTENT, 16, true), MARGIN, this.y, 16, COLOR.ink, true);
      this.y -= 16;
      this.text(this.doc.period, MARGIN, this.y, 10, COLOR.muted);
      this.y -= 22;
    } else {
      this.text(fitText(`${this.doc.title} · ${this.doc.period}`, CONTENT - 32, 9), MARGIN + 30, PAGE.height - MARGIN - 14, 9, COLOR.muted);
      this.box(MARGIN, PAGE.height - MARGIN - 30, CONTENT, 0.8, COLOR.border);
      this.y = PAGE.height - MARGIN - 52;
    }
  }
  /** Abre página si no caben `height` puntos. */
  need(height: number): boolean {
    if (this.y - height >= BOTTOM) return false;
    this.page();
    return true;
  }
  kpis() {
    for (let at = 0; at < this.doc.kpis.length; at += 3) {
      this.need(52);
      const row = this.doc.kpis.slice(at, at + 3);
      const width = (CONTENT - 16) / 3;
      row.forEach((kpi, index) => {
        const x = MARGIN + index * (width + 8);
        this.box(x, this.y - 40, width, 46, COLOR.faint, 8);
        this.text(fitText(kpi.label, width - 16, 8), x + 8, this.y - 9, 8, COLOR.muted);
        this.text(fitText(kpi.value, width - 16, 13, true), x + 8, this.y - 29, 13, kpi.tone ? COLOR[kpi.tone] : COLOR.ink, true);
      });
      this.y -= 54;
    }
  }
  heading(title: string, keep: number) {
    this.need(22 + keep);
    this.y -= 6;
    this.text(title, MARGIN, this.y, 12, COLOR.ink, true);
    this.y -= 19;
  }
  chart(chart: NonNullable<ReportDocument['charts']>[number]) {
    const two = !!chart.legend;
    const height = two ? 24 : 17;
    this.heading(chart.title, height * Math.min(3, chart.bars.length) + 14);
    if (chart.legend) {
      chart.legend.forEach((name, index) => {
        this.box(MARGIN + index * 170, this.y - 1, 7, 7, index ? COLOR.muted : COLOR.primary, 1);
        this.text(fitText(name, 150, 8), MARGIN + index * 170 + 11, this.y, 8, COLOR.muted);
      });
      this.y -= 14;
    }
    const max = Math.max(1, ...chart.bars.flatMap(bar => [bar.amount, bar.other ?? 0]));
    for (const bar of chart.bars) {
      this.need(height);
      this.text(fitText(bar.label, 120, 9), MARGIN, this.y - (two ? 5 : 0), 9);
      const width = CONTENT - 240;
      const draw = (amount: number, y: number, color: string) => {
        if (amount > 0) this.box(MARGIN + 128, y, Math.max(1.5, (amount / max) * width), two ? 6 : 8, color);
      };
      draw(bar.amount, this.y - 1, COLOR.primary);
      if (two) draw(bar.other ?? 0, this.y - 9, COLOR.muted);
      this.text(bar.display, PAGE.width - MARGIN, this.y - (two ? 1 : 0), 9, COLOR.ink, false, 'right');
      if (two && bar.otherDisplay) this.text(bar.otherDisplay, PAGE.width - MARGIN, this.y - 10, 8, COLOR.muted, false, 'right');
      this.y -= height;
    }
    this.y -= 8;
  }
  table(table: ReportTable) {
    const total = table.columns.reduce((sum, column) => sum + column.width, 0);
    const widths = table.columns.map(column => (column.width / total) * CONTENT);
    const cells = (values: string[], size: number, color: string, bold: boolean, amountColor?: boolean) => {
      let x = MARGIN;
      values.forEach((value, index) => {
        const column = table.columns[index];
        const text = fitText(value, widths[index] - 8, size, bold);
        const tone = amountColor && column.amount ? (value.trim().startsWith('-') ? COLOR.expense : COLOR.income) : color;
        this.text(text, column.align === 'right' ? x + widths[index] - 4 : x + 4, this.y, size, tone, bold, column.align);
        x += widths[index];
      });
    };
    const header = () => {
      this.box(MARGIN, this.y - 5, CONTENT, ROW, COLOR.primary);
      cells(table.columns.map(column => column.header), 8.5, COLOR.white, true);
      this.y -= ROW;
    };
    this.heading(table.title, ROW * 3);
    header();
    table.rows.forEach((row, index) => {
      if (this.need(ROW)) header();
      if (index % 2) this.box(MARGIN, this.y - 5, CONTENT, ROW, COLOR.faint);
      cells(row, 8.5, COLOR.ink, false, true);
      this.y -= ROW;
    });
    this.y -= 10;
  }
}

const stamp = (date: Date) => `D:${date.toISOString().replace(/[-:T]/g, '').slice(0, 14)}Z`;

/** Devuelve el archivo como cadena de un byte por carácter. */
export function renderPdf(doc: ReportDocument): string {
  const layout = new Layout(doc);
  layout.kpis();
  doc.charts?.forEach(chart => layout.chart(chart));
  doc.tables.forEach(table => layout.table(table));
  if (doc.note) { layout.need(24); layout.text(fitText(doc.note, CONTENT, 8), MARGIN, layout.y, 8, COLOR.muted); }

  const pages = layout.pages.map((ops, index) => {
    const footer = [
      `${rgb(COLOR.border)} rg ${MARGIN} 40 ${n(CONTENT)} 0.8 re f`,
      `BT /F1 8 Tf ${rgb(COLOR.muted)} rg ${MARGIN} 28 Td ${literal(doc.footer)} Tj ET`,
    ];
    const label = doc.pageLabel(index + 1, layout.pages.length);
    footer.push(`BT /F1 8 Tf ${rgb(COLOR.muted)} rg ${n(PAGE.width - MARGIN - textWidth(label, 8))} 28 Td ${literal(label)} Tj ET`);
    return [...ops, ...footer].join('\n');
  });
  const objects = [
    `<< /Type /Catalog /Pages 2 0 R /Lang (${doc.lang}) /ViewerPreferences << /DisplayDocTitle true >> >>`,
    `<< /Type /Pages /Kids [${pages.map((_, i) => `${6 + i * 2} 0 R`).join(' ')}] /Count ${pages.length} >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
    `<< /Title ${unicode(`${doc.title} · ${doc.period}`)} /Author (Docash) /Creator (Docash) /Producer (Docash) /CreationDate (${stamp(doc.createdAt)}) >>`,
  ];
  pages.forEach((stream, i) => {
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE.width} ${PAGE.height}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${7 + i * 2} 0 R >>`,
      `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    );
  });
  let pdf = '%PDF-1.7\n';
  const offsets = objects.map((object, i) => {
    const offset = pdf.length;
    pdf += `${i + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  pdf += offsets.map(offset => `${String(offset).padStart(10, '0')} 00000 n \n`).join('');
  return `${pdf}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
}
