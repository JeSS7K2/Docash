/* eslint-disable react-native/no-inline-styles -- el widget exige style inline */
import React from 'react';
import { FlexWidget, TextWidget } from 'react-native-android-widget';
import { formatWidgetMoney, type WidgetSnapshot } from '../../state/widgetData';
import type { WidgetPalette } from '../theme';
import { settingsT } from '../../i18n/screens/settings';
import { monthTotals, plainAmount } from './money';

export function BalanceCard({ snapshot, p }: { snapshot: WidgetSnapshot; p: WidgetPalette }) {
  const amount = snapshot.showBalance
    ? formatWidgetMoney(snapshot.balanceCents, snapshot.currency, snapshot.rate, snapshot.locale)
    : '••••';
  const totals = monthTotals(snapshot);
  return (
    <FlexWidget
      style={{ height: 'match_parent', width: 'match_parent', flexDirection: 'column', justifyContent: 'center' }}>
      <TextWidget text={settingsT(snapshot.locale, 'widgetTotal')} style={{ fontSize: 13, color: p.muted }} />
      <TextWidget
        text={amount}
        style={{ fontSize: 34, color: p.ink, fontWeight: '700', marginTop: 6 }}
      />
      {snapshot.showBalance ? (
        <FlexWidget style={{ flexDirection: 'row', flexGap: 16, marginTop: 6 }}>
          <TextWidget text={`↑ ${plainAmount(totals.income, snapshot)}`} style={{ fontSize: 14, fontWeight: '600', color: p.income }} />
          <TextWidget text={`↓ ${plainAmount(totals.expense, snapshot)}`} style={{ fontSize: 14, fontWeight: '600', color: p.expense }} />
        </FlexWidget>
      ) : null}
    </FlexWidget>
  );
}
