/* eslint-disable react-native/no-inline-styles -- el widget exige style inline */
import React from 'react';
import { FlexWidget, TextWidget } from 'react-native-android-widget';
import type { WidgetSnapshot } from '../../state/widgetData';
import type { WidgetPalette } from '../theme';
import { translate } from '../../i18n';
import { settingsT } from '../../i18n/screens/settings';
import { plainAmount } from './money';

export function BudgetsCard({ snapshot, p }: { snapshot: WidgetSnapshot; p: WidgetPalette }) {
  const loc = snapshot.locale;
  return (
    <FlexWidget
      style={{ height: 'match_parent', width: 'match_parent', flexDirection: 'column', justifyContent: 'center' }}>
      <TextWidget
        text={translate(loc, 'budgets.title')}
        style={{ fontSize: 14, fontWeight: '700', color: p.ink }}
      />
      {snapshot.budgets.slice(0, 3).map(b => {
        const over = b.spentCents > b.limitCents;
        return (
          <FlexWidget key={b.categoryId} style={{ flexDirection: 'row', justifyContent: 'space-between', width: 'match_parent', marginTop: 8 }}>
            <TextWidget text={b.name} maxLines={1} truncate="END" style={{ fontSize: 14, color: p.muted }} />
            <TextWidget
              text={settingsT(loc, over ? 'widgetOver' : 'widgetLeft', { amount: plainAmount(Math.abs(b.limitCents - b.spentCents), snapshot) })}
              style={{ fontSize: 14, fontWeight: '600', color: over ? p.expense : p.ink }}
            />
          </FlexWidget>
        );
      })}
    </FlexWidget>
  );
}
