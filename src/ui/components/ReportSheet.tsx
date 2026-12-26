import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import type { Database } from '@nozbe/watermelondb';
import { buildReportRows, exportReportCsv, type ReportRow } from '../../db/reportCsv';
import { shiftAnchor, labelForPeriod, type PeriodKind } from '../../utils/dateRange';
import {
  cleanupReportExports,
  exportReportCsvFile,
  exportReportPdfFile,
  exportReportXlsxFile,
} from '../../export/reportExport';
import { useTranslation, intlLocale } from '../../i18n';
import { reportT } from '../../i18n/report';
import { sumSafeCents } from '../../utils/currency';
import { formatAmount } from '../../utils/analytics';
import { usePalette, useThemedStyles } from '../../theme';
import { Icon } from '../icons';
import { useToast } from '../Toast';
import { Body, Button, Footer, Segmented, SectionLabel, Stat } from './kit';
import SheetScaffold from './SheetScaffold';
import { makeStyles } from './ReportSheet.styles';

const PERIODS = ['day', 'week', 'month', 'year', 'all'] as const;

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
  const { t, locale } = useTranslation();
  const { showToast } = useToast();
  const [period, setPeriod] = useState<PeriodKind>('month');
  const [anchorMs, setAnchorMs] = useState(() => Date.now());
  const [rows, setRows] = useState<ReportRow[] | null>(null);
  const [busy, setBusy] = useState<null | 'pdf' | 'xlsx' | 'csv'>(null);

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

  const onExportDocument = useCallback((kind: 'pdf' | 'xlsx') => {
    setBusy(kind);
    const share = kind === 'pdf' ? exportReportPdfFile : exportReportXlsxFile;
    buildReportRows(db, { period, anchorMs, accountIds })
      .then(next => share(next, { locale: locale === 'es' ? 'es' : 'en', period: periodLabel }, `docash-report-${period}-${stamp}.${kind}`))
      .then(() => showToast(reportT(locale, 'report.shared'), 'success'))
      .catch(() => showToast(reportT(locale, 'report.error')))
      .finally(() => setBusy(null));
  }, [db, period, anchorMs, accountIds, stamp, locale, periodLabel, showToast]);

  // Una fila de totales por divisa: nunca se suman importes de divisas distintas.
  const currencies = [...new Set((rows ?? []).map(r => r.currency))].sort();
  const totals = currencies.map(currency => {
    const group = (rows ?? []).filter(r => r.currency === currency);
    const sum = (kind: ReportRow['kind']) => formatAmount(
      sumSafeCents(group.filter(r => r.kind === kind).map(r => r.amountCents)), intlLocale(locale), group[0].scale,
    );
    return { currency, income: sum('income'), expense: sum('expense'), count: group.length };
  });
  const accountsLabel = accountIds.length > 0
    ? reportT(locale, 'report.accountCount', { count: accountIds.length })
    : reportT(locale, 'report.allAccounts');
  const fullLabel = period === 'all' ? t('period.allTime') : labelForPeriod(period, anchorMs, intlLocale(locale));
  const shownLabel = fullLabel.charAt(0).toUpperCase() + fullLabel.slice(1);
  const nothingToExport = busy !== null || rows === null || rows.length === 0;

  const arrow = (direction: 1 | -1) => (
    <Pressable
      testID={direction === 1 ? 'period-next' : 'period-prev'}
      accessibilityRole="button"
      accessibilityLabel={t(direction === 1 ? 'period.next' : 'period.prev')}
      disabled={period === 'all'}
      style={[styles.navButton, period === 'all' && styles.hidden]}
      onPress={() => setAnchorMs(shiftAnchor(period, anchorMs, direction))}>
      <Icon name={direction === 1 ? 'ChevronRight' : 'ChevronLeft'} color={direction === 1 ? palette.muted : palette.ink} size={24} />
    </Pressable>
  );

  if (!visible) {
    return null;
  }

  return (
    <View style={styles.layer} accessibilityViewIsModal>
      <SheetScaffold
        isOpen
        onClose={onClose}
        title={reportT(locale, 'report.title')}
        accent={palette.primary}
        accentSoft={palette.primarySoft}
        presentation="page"
        pageHeaderMode="close"
        closeTestID="report-close"
        footer={(
          <Footer>
            <Text style={styles.privacy}>{reportT(locale, 'report.privacy')}</Text>
            <Button
              testID="report-export-pdf"
              label={reportT(locale, 'report.exportPdf')}
              disabled={nothingToExport}
              onPress={() => onExportDocument('pdf')}
            />
            <Button
              testID="report-export-xlsx"
              kind="outline"
              label={reportT(locale, 'report.exportXlsx')}
              disabled={nothingToExport}
              onPress={() => onExportDocument('xlsx')}
            />
            <Button
              testID="report-export-csv"
              kind="outline"
              label={reportT(locale, 'report.exportCsv')}
              disabled={nothingToExport}
              onPress={onExportCsv}
            />
          </Footer>
        )}>
        <Body style={styles.body}>
          <Segmented
            testIDPrefix="period"
            options={PERIODS.map(id => ({ id, label: t(`period.${id}`) }))}
            value={period}
            onChange={setPeriod}
          />
          <View style={styles.nav}>
            {arrow(-1)}
            <Text style={styles.periodLabel} testID="period-label" numberOfLines={1}>{shownLabel}</Text>
            {arrow(1)}
          </View>
          <SectionLabel>{reportT(locale, 'report.accounts')}</SectionLabel>
          <Text style={styles.accounts}>{accountsLabel}</Text>
          {rows !== null && rows.length === 0 ? (
            <Text style={styles.empty}>{reportT(locale, 'report.empty')}</Text>
          ) : null}
          {totals.map(total => (
            <React.Fragment key={total.currency}>
              {totals.length > 1 ? <Text style={styles.currency}>{total.currency}</Text> : null}
              <View style={styles.stats} testID={`report-stats-${total.currency}`}>
                <Stat value={total.income} label={reportT(locale, 'report.income')} color={palette.income} />
                <Stat value={total.expense} label={reportT(locale, 'report.expense')} color={palette.expense} />
                <Stat value={String(total.count)} label={reportT(locale, 'report.movements')} />
              </View>
            </React.Fragment>
          ))}
        </Body>
      </SheetScaffold>
    </View>
  );
}
