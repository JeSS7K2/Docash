import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { Database } from '@nozbe/watermelondb';
import { useTranslation } from '../i18n';
import { translateForecast } from '../i18n/forecast';
import { reportT } from '../i18n/report';
import AnalyticsSheet from './components/AnalyticsSheet';
import ForecastSheet from './components/ForecastSheet';
import PrimaryTabs from './components/PrimaryTabs';
import TopBar from './components/TopBar';

interface AnalysisScreenProps {
  db: Database;
  accountIds: string[];
  onExport: () => void;
  initialTab?: 'summary' | 'forecast';
}

const noop = () => undefined;

/** Análisis: qué pasó (Resumen) y qué viene (Previsión). */
export default function AnalysisScreen({ db, accountIds, onExport, initialTab = 'summary' }: AnalysisScreenProps) {
  const { t, locale } = useTranslation();
  const [tab, setTab] = useState<'summary' | 'forecast'>(initialTab);
  const ready = accountIds.length > 0;
  return (
    <View style={styles.root}>
      <TopBar
        title={t('nav.analysis')}
        actions={[{
          icon: 'download', label: reportT(locale, 'report.title'), testID: 'open-report', disabled: !ready, onPress: onExport,
        }]}
      />
      <PrimaryTabs
        testIDPrefix="analysis-tab"
        active={tab}
        onChange={setTab}
        tabs={[
          { id: 'summary', label: t('analysis.summary') },
          { id: 'forecast', label: translateForecast(locale, 'forecast.title') },
        ]}
      />
      {!ready ? null : tab === 'summary' ? (
        <AnalyticsSheet db={db} visible accountIds={accountIds} onClose={noop} presentation="embedded" />
      ) : (
        <ForecastSheet db={db} visible accountIds={accountIds} onClose={noop} presentation="embedded" />
      )}
    </View>
  );
}

const styles = StyleSheet.create({ root: { flex: 1 } });
