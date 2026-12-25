/**
 * Líneas del informe PDF (P8-02): resumen por divisa y periodo, texto puro
 * listo para paginación nativa (Android PdfDocument / iOS UIGraphicsPDFRenderer).
 * Contrato: cada divisa genera una línea de resumen y una línea por
 * movimiento; orden determinista (código de divisa, luego occurred_on/id);
 * ninguna línea supera MAX_LINE_CHARS (el nativo dibuja texto sin ajuste).
 */
import type { ReportRow } from '../db/reportCsv';
import { formatCents, sumSafeCents } from '../utils/currency';
import { reportT, type ReportLocale } from '../i18n/report';

export const MAX_LINE_CHARS = 92;

const clamp = (text: string): string =>
  text.length <= MAX_LINE_CHARS ? text : text.slice(0, MAX_LINE_CHARS - 1) + '…';

const byCode = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Líneas del PDF para las filas del informe. La primera línea es el
 * encabezado del documento; el resto es resumen + detalle por divisa.
 */
export function buildReportPdfLines(
  rows: ReportRow[],
  locale: ReportLocale,
  periodLabel: string,
): string[] {
  const lines: string[] = ['Docash', periodLabel];
  const currencies = [...new Set(rows.map(r => r.currency))].sort(byCode);
  for (const currency of currencies) {
    const group = rows.filter(r => r.currency === currency);
    const scale = group[0].scale;
    const signed = group.map(r => r.amountSigned);
    lines.push(
      clamp(
        `${currency} · ${reportT(locale, 'report.income')} ${formatCents(
          sumSafeCents(group.filter(r => r.amountSigned > 0).map(r => r.amountSigned)),
          currency,
          locale,
          scale,
        )} · ${reportT(locale, 'report.expense')} ${formatCents(
          -sumSafeCents(group.filter(r => r.amountSigned < 0).map(r => r.amountSigned)),
          currency,
          locale,
          scale,
        )} · ${reportT(locale, 'report.net')} ${formatCents(
          sumSafeCents(signed),
          currency,
          locale,
          scale,
        )} · ${group.length} ${reportT(locale, 'report.movements')}`,
      ),
    );
    for (const r of group) {
      lines.push(
        clamp(
          `${r.dateKey} ${r.kind} ${r.account} ${r.category} ${formatCents(
            r.amountSigned,
            currency,
            locale,
            r.scale,
          )}`,
        ),
      );
    }
    lines.push('');
  }
  return lines;
}
