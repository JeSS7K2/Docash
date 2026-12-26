/** Reporte dentro del chat: barras, línea o dona, y exportar a PDF, Excel o CSV. */
import React, { useState } from 'react';
import { Text, View } from 'react-native';
import type { Database } from '@nozbe/watermelondb';
import Svg, { Circle, Polyline } from 'react-native-svg';
import type { ReportCardData, ReportSpec } from '../../assistant/agentReport';
import { buildReportRows, reportRowsToCsv } from '../../db/reportCsv';
import { exportReportCsvFile, exportReportPdfFile, exportReportXlsxFile } from '../../export/reportExport';
import { useTranslation } from '../../i18n';
import { usePalette, useThemedStyles } from '../../theme';
import PieChart from '../PieChart';
import { CardButton } from './AgentCards';

/** Las categorías propias comparten color: la dona usa su propia serie. */
const COLORS = ['#4C8DFF', '#FBB800', '#2E9E6B', '#E0564F', '#8E6CD8', '#1FA8B8', '#E8833A', '#D4609C', '#8A93A6'];
const HEIGHT = 120;

const startOf = (key: string, offset = 0) => {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day + offset).getTime();
};

async function exportRows(db: Database, spec: ReportSpec) {
  return buildReportRows(db, {
    period: 'month', anchorMs: startOf(spec.from), range: { from: startOf(spec.from), to: startOf(spec.to, 1) },
    accountIds: spec.accountId ? [spec.accountId] : [], categoryId: spec.categoryId,
    kinds: spec.type === 'both' ? ['expense', 'income'] : [spec.type],
  });
}

function Lines({ rows }: { rows: ReportCardData['rows'] }) {
  const palette = usePalette();
  const [width, setWidth] = useState(280);
  const max = Math.max(1, ...rows.flatMap(row => [row.amount, row.otherAmount ?? 0]));
  const x = (index: number) => 4 + (index * (width - 8)) / (rows.length - 1);
  const y = (value: number) => HEIGHT - 4 - (value / max) * (HEIGHT - 8);
  const series = [
    { color: palette.primary, values: rows.map(row => row.amount) },
    ...(rows[0].otherAmount === undefined ? [] : [{ color: palette.muted, values: rows.map(row => row.otherAmount ?? 0) }]),
  ];
  return <View onLayout={event => setWidth(event.nativeEvent.layout.width)}>
    <Svg width={width} height={HEIGHT}>
      {series.map((line, index) => <Polyline key={index} fill="none" stroke={line.color} strokeWidth={2}
        points={line.values.map((value, at) => `${x(at)},${y(value)}`).join(' ')} />)}
      {series.map((line, index) => line.values.map((value, at) => <Circle key={`${index}-${at}`} cx={x(at)} cy={y(value)} r={2.5} fill={line.color} />))}
    </Svg>
  </View>;
}

export default function ReportCard({ report, db }: { report: ReportCardData; db?: Database }) {
  const { t, locale } = useTranslation();
  const palette = usePalette();
  const styles = useThemedStyles(makeStyles);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const two = report.legend !== undefined;
  const max = Math.max(1, ...report.rows.flatMap(row => [row.amount, row.otherAmount ?? 0]));
  const bar = (amount: number, color: string) => <View style={[styles.track, { backgroundColor: palette.outline }]}>
    <View style={[styles.fill, { backgroundColor: color, width: `${amount > 0 ? Math.max(2, Math.round((amount / max) * 100)) : 0}%` }]} />
  </View>;
  const share = (kind: 'csv' | 'pdf' | 'xlsx') => {
    if (!db) return;
    setBusy(true); setFailed(false);
    const name = `docash-reporte-${report.spec.from}-${report.spec.to}.${kind}`;
    const context = {
      locale: locale === 'es' ? 'es' as const : 'en' as const, period: `${report.spec.from} – ${report.spec.to}`, title: report.title, type: report.spec.type,
      overview: { title: report.title, totals: report.totals, legend: report.legend, rows: report.rows },
    };
    exportRows(db, report.spec)
      .then(rows => (kind === 'csv' ? exportReportCsvFile(reportRowsToCsv(rows), name)
        : (kind === 'pdf' ? exportReportPdfFile : exportReportXlsxFile)(rows, context, name)))
      .catch(() => setFailed(true))
      .finally(() => setBusy(false));
  };

  return <View style={[styles.card, { backgroundColor: palette.faint }]}>
    <Text accessibilityRole="header" style={[styles.title, { color: palette.ink }]}>{report.title}</Text>
    {report.totals.map(line => <Text key={line} style={{ color: palette.ink }}>{line}</Text>)}
    {report.legend ? <View style={styles.row}>
      {report.legend.map((name, index) => <Text key={name} style={{ color: index ? palette.muted : palette.primary }}>● {name}</Text>)}
    </View> : null}
    {report.chart === 'donut' ? <View style={styles.center}>
      <PieChart size={160} slices={report.rows.map((row, index) => ({ categoryId: String(index), name: row.label, color: COLORS[index % COLORS.length], totalCents: row.amount }))} />
    </View> : null}
    {report.chart === 'line' ? <Lines rows={report.rows} /> : null}
    {report.rows.map((row, index) => <View key={`${row.label}-${index}`} style={styles.item}>
      <View style={styles.label}>
        {report.chart === 'donut' ? <View style={[styles.dot, { backgroundColor: COLORS[index % COLORS.length] }]} /> : null}
        <Text numberOfLines={1} style={[styles.grow, { color: palette.ink }]}>{row.label}</Text>
        <Text style={{ color: palette.ink }}>{row.value}</Text>
        {two ? <Text style={{ color: palette.muted }}>{row.other}</Text> : null}
      </View>
      {report.chart === 'bars' ? bar(row.amount, palette.primary) : null}
      {report.chart === 'bars' && two ? bar(row.otherAmount ?? 0, palette.muted) : null}
    </View>)}
    {db ? <View style={styles.row}>
      <CardButton label={t('agent.report.pdf')} disabled={busy} onPress={() => share('pdf')} />
      <CardButton label={t('agent.report.xlsx')} disabled={busy} onPress={() => share('xlsx')} />
      <CardButton label={t('agent.report.csv')} disabled={busy} onPress={() => share('csv')} />
    </View> : null}
    {failed ? <Text accessibilityRole="alert" style={{ color: palette.expense }}>{t('agent.report.failed')}</Text> : null}
  </View>;
}

const makeStyles = () => ({
  card: { gap: 8, padding: 12, borderRadius: 16, marginTop: 8, alignSelf: 'stretch' as const },
  title: { fontSize: 16, fontWeight: '700' as const },
  row: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: 8 },
  center: { alignItems: 'center' as const },
  item: { gap: 4 },
  label: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 8 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  grow: { flex: 1 },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' as const },
  fill: { height: 6 },
});
