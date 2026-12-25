import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import type { Database } from '@nozbe/watermelondb';
import { buildReportRows, exportReportCsv, type ReportRow } from '../../db/reportCsv';
import { shiftAnchor, labelForPeriod, type PeriodKind } from '../../utils/dateRange';
import { buildReportPdfLines } from '../../export/reportPdf';
import {
  cleanupReportExports,
  exportReportCsvFile,
  exportReportPdfFile,
} from '../../export/reportExport';
import { useTranslation } from '../../i18n';
import { reportT } from '../../i18n/report';
import { formatCents, sumSafeCents } from '../../utils/currency';
import { usePalette, useThemedStyles } from '../../theme';
import { useToast } from '../Toast';
import PeriodFilter from './PeriodFilter';
import SheetScaffold from './SheetScaffold';
import { makeStyles } from './ReportSheet.styles';

interface ReportSheetProps {
  db: Database;
  visible: boolean;
  onClose: () => void;
  /** Cuentas incluidas en el informe; vacío = todas. */
  accountIds: string[];
}

/**
 * Informe offline (P8-02): filtro por periodo y cuentas, resumen por divisa y
 * exportación a archivo real (CSV UTF-8 / PDF paginado) compartido con el
 * share sheet del sistema desde almacenamiento privado de la app.
 */
export default function ReportSheet({ db, visible, onClose, accountIds }: ReportSheetProps) {
  const styles = useThemedStyles(makeStyles);
  const palette = usePalette();
  const { locale } = useTranslation();
  const { showToast } = useToast();
  const [period, setPeriod] = useState<PeriodKind>('month');
  const [anchorMs, setAnchorMs] = useState(() => Date.now());
  const [rows, setRows] = useState<ReportRow[] | null>(null);
  const [busy, setBusy] = useState<null | 'pdf' | 'csv'>(null);

  useEffect(() => {
    if (!visible) {
      // Limpieza de archivos de exportación previos (no bloquea el cierre).
      cleanupReportExports().catch(() => undefined);
      return;
    }
    let cancelled = false;
    setRows(null);
    buildReportRows(db, { period, anchorMs, accountIds })
      .then(next => {
        if (!cancelled) {
          setRows(next);
        }
      })
      .catch(() => {
        if (!cancelled) {
          showToast(reportT(locale, 'report.error'));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [db, visible, period, anchorMs, accountIds, locale, showToast]);

  const stamp = new Date(anchorMs).toISOString().slice(0, 10);
  const periodLabel = labelForPeriod(period, anchorMs, locale === 'es' ? 'es' : 'en-US');

  const onExportCsv = useCallback(() => {
    setBusy('csv');
    exportReportCsv(db, { period, anchorMs, accountIds })
      .then(csv => exportReportCsvFile(csv, `docash-report-${period}-${stamp}.csv`))
      .then(() => showToast(reportT(locale, 'report.shared'), 'success'))
      .catch(() => showToast(reportT(locale, 'report.error')))
      .finally(() => setBusy(null));
  }, [db, period, anchorMs, accountIds, stamp, locale, showToast]);

  const onExportPdf = useCallback(() => {
    setBusy('pdf');
    buildReportRows(db, { period, anchorMs, accountIds })
      .then(next => exportReportPdfFile(
        buildReportPdfLines(next, locale, periodLabel),
        `docash-report-${period}-${stamp}.pdf`,
      ))
      .then(() => showToast(reportT(locale, 'report.shared'), 'success'))
      .catch(() => showToast(reportT(locale, 'report.error')))
      .finally(() => setBusy(null));
  }, [db, period, anchorMs, accountIds, stamp, locale, periodLabel, showToast]);

  const money = (amount: number) => formatCents(amount, rows?.[0]?.currency, locale, rows?.[0]?.scale);
  const incomeCents = sumSafeCents((rows ?? []).filter(r => r.kind === 'income').map(r => r.amountCents));
  const expenseCents = sumSafeCents((rows ?? []).filter(r => r.kind === 'expense').map(r => r.amountCents));
  const accountsLabel = accountIds.length > 0
    ? reportT(locale, 'report.accountCount', { count: accountIds.length })
    : reportT(locale, 'report.allAccounts');

  return (
    <SheetScaffold
      isOpen={visible}
      onClose={onClose}
      title={reportT(locale, 'report.title')}
      accent={palette.primary}
      accentSoft={palette.primarySoft}>
      <View style={styles.body}>
        <PeriodFilter
          period={period}
          anchorMs={anchorMs}
          onPeriodChange={setPeriod}
          onShift={direction => setAnchorMs(shiftAnchor(period, anchorMs, direction))}
        />
        <Text style={styles.section}>{reportT(locale, 'report.accounts')}</Text>
        <Text style={styles.meta}>{accountsLabel}</Text>
        {rows === null ? null : rows.length === 0 ? (
          <Text style={styles.empty}>{reportT(locale, 'report.empty')}</Text>
        ) : (
          <>
            <View style={styles.stats}>
              <View style={[styles.stat, styles.statIncome]}>
                <Text style={[styles.statValue, { color: palette.income }]}>{money(incomeCents)}</Text>
                <Text style={styles.statLabel}>{reportT(locale, 'report.income')}</Text>
              </View>
              <View style={[styles.stat, styles.statExpense]}>
                <Text style={[styles.statValue, { color: palette.expense }]}>{money(expenseCents)}</Text>
                <Text style={styles.statLabel}>{reportT(locale, 'report.expense')}</Text>
              </View>
              <View style={styles.stat}>
                <Text style={styles.statValue}>{rows.length}</Text>
                <Text style={styles.statLabel}>{reportT(locale, 'report.movements')}</Text>
              </View>
            </View>
            <Pressable
              testID="report-export-pdf"
              accessibilityRole="button"
              accessibilityLabel={reportT(locale, 'report.exportPdf')}
              accessibilityState={{ busy: busy === 'pdf' }}
              disabled={busy !== null}
              style={styles.exportButton}
              onPress={onExportPdf}>
              <Text style={styles.exportText}>{reportT(locale, 'report.exportPdf')}</Text>
            </Pressable>
            <Pressable
              testID="report-export-csv"
              accessibilityRole="button"
              accessibilityLabel={reportT(locale, 'report.exportCsv')}
              accessibilityState={{ busy: busy === 'csv' }}
              disabled={busy !== null}
              style={[styles.exportButton, styles.exportSecondary]}
              onPress={onExportCsv}>
              <Text style={styles.exportText}>{reportT(locale, 'report.exportCsv')}</Text>
            </Pressable>
          </>
        )}
        <Text style={styles.privacy}>{reportT(locale, 'report.privacy')}</Text>
      </View>
    </SheetScaffold>
  );
}
