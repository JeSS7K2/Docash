/**
 * Puente nativo de exportación (P8-02): módulo "ReportExport" escribe el
 * archivo en almacenamiento privado de la app (cache) y abre el share sheet
 * del sistema (FileProvider en Android, UIActivityViewController en iOS).
 * Sin permisos amplios ni red. Los archivos se limpian antes de cada
 * exportación y con cleanup() al cerrar la hoja.
 */
import { NativeModules } from 'react-native';

export interface ReportExportNativeModule {
  exportCsv(csv: string, filename: string): Promise<string>;
  exportPdf(lines: string[], filename: string): Promise<string>;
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

/** Genera el PDF paginado con el módulo nativo y lo comparte. Resuelve la ruta. */
export function exportReportPdfFile(lines: string[], filename: string): Promise<string> {
  return call(m => m.exportPdf(lines, filename));
}

/** Borra los archivos de exportación previos (llamado al cerrar la hoja). */
export function cleanupReportExports(): Promise<void> {
  return call(m => m.cleanup());
}
