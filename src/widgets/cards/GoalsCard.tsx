/* eslint-disable react-native/no-inline-styles -- el widget exige style inline */
import React from 'react';
import { FlexWidget, TextWidget } from 'react-native-android-widget';
import type { WidgetSnapshot } from '../../state/widgetData';
import type { WidgetPalette } from '../theme';

export function GoalsCard({ snapshot, p }: { snapshot: WidgetSnapshot; p: WidgetPalette }) {
  const goals = snapshot.goals.slice(0, 3);
  const single = goals.length === 1;
  return (
    <FlexWidget
      style={{ height: 'match_parent', width: 'match_parent', flexDirection: 'column', justifyContent: 'center' }}>
      {goals.map(g => {
        const pct = g.targetCents > 0 ? Math.min(Math.max(Math.floor((g.progressCents * 100) / g.targetCents), 0), 100) : 0;
        const reached = g.progressCents >= g.targetCents;
        return (
          <FlexWidget key={g.name} style={{ width: 'match_parent', flexDirection: 'column', marginBottom: 6 }}>
            <TextWidget text={g.name} maxLines={1} truncate="END" style={{ fontSize: 12, color: p.muted }} />
            <TextWidget
              text={`${pct} %`}
              style={{ fontSize: single ? 30 : 18, fontWeight: '700', color: reached ? p.income : p.primary }}
            />
          </FlexWidget>
        );
      })}
    </FlexWidget>
  );
}
