/**
 * Puente nativo de exportación (P8-02): módulo "ReportExport" escribe el
 * archivo en almacenamiento privado de la app (cache) y abre el share sheet
 * del sistema (FileProvider en Android, UIActivityViewController en iOS).
 * Sin permisos amplios ni red. Los archivos se limpian antes de cada
 * exportación y con cleanup() al cerrar la hoja.
 */
import { NativeModules } from 'react-native';
import type { ReportRow } from '../db/reportCsv';
import { renderPdf } from './pdf';
import { buildReportDocument, buildReportSheets, type ReportContext } from './reportDocument';
import { buildXlsx } from './xlsx';

export interface ReportExportNativeModule {
  exportCsv(csv: string, filename: string): Promise<string>;
  /** Archivo binario (PDF o Excel) en base64. */
  exportFile(base64: string, filename: string, mime: string): Promise<string>;
  cleanup(): Promise<void>;
}

const mod = (): ReportExportNativeModule | null =>
  (NativeModules.ReportExport as ReportExportNativeModule | undefined) ?? null;

/** Indica si el módulo nativo está disponible (falso en Jest/plataformas sin soporte). */
export function hasReportExport(): boolean {
  return mod() !== null;
}

function call<T>(action: (m: ReportExportNativeModule) => Promise<T>): Promise<T> {
  const m = mod();
  return m ? action(m) : Promise.reject(new Error('ReportExport unavailable'));
}

/** Escribe el CSV (UTF-8) en un archivo privado y lo comparte. Resuelve la ruta. */
export function exportReportCsvFile(csv: string, filename: string): Promise<string> {
  return call(m => m.exportCsv(csv, filename));
}

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function toBase64(bytes: Uint8Array): string {
  const out: string[] = [];
  for (let i = 0; i < bytes.length; i += 3) {
    const chunk = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    out.push(ALPHABET[chunk >> 18], ALPHABET[(chunk >> 12) & 63],
      i + 1 < bytes.length ? ALPHABET[(chunk >> 6) & 63] : '=', i + 2 < bytes.length ? ALPHABET[chunk & 63] : '=');
  }
  return out.join('');
}

/** PDF con la marca de Docash. */
export function exportReportPdfFile(rows: ReportRow[], context: ReportContext, filename: string): Promise<string> {
  const pdf = renderPdf(buildReportDocument(rows, context));
  // Un carácter por byte.
  const bytes = Uint8Array.from(pdf, char => char.charCodeAt(0));
  return call(m => m.exportFile(toBase64(bytes), filename, 'application/pdf'));
}

export function exportReportXlsxFile(rows: ReportRow[], context: ReportContext, filename: string): Promise<string> {
  const bytes = buildXlsx(buildReportSheets(rows, context), { title: context.title ?? 'Docash', createdAt: context.now ?? new Date() });
  return call(m => m.exportFile(toBase64(bytes), filename, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'));
}

/** Borra los archivos de exportación previos (llamado al cerrar la hoja). */
export function cleanupReportExports(): Promise<void> {
  return call(m => m.cleanup());
}
