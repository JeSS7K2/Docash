/* eslint-disable react-native/no-inline-styles -- el widget exige style inline */
import React from 'react';
import { FlexWidget, SvgWidget, TextWidget } from 'react-native-android-widget';
import type { WidgetSnapshot } from '../../state/widgetData';
import type { WidgetPalette } from '../theme';
import { translate } from '../../i18n';
import { settingsT } from '../../i18n/screens/settings';
import { MATERIAL_ICONS } from '../../ui/materialIcons';

export function StreakMiniCard({ snapshot, p }: { snapshot: WidgetSnapshot; p: WidgetPalette }) {
  const loc = snapshot.locale;
  const s = snapshot.streak;
  if (!s || !s.enabled) {
    return <TextWidget text={translate(loc, 'streak.activateTitle')} style={{ fontSize: 14, color: p.ink }} />;
  }
  const flame = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -960 960 960"><path fill="${p.warn}" d="${MATERIAL_ICONS.local_fire_department}"/></svg>`;
  return (
    <FlexWidget
      style={{ height: 'match_parent', width: 'match_parent', flexDirection: 'column', justifyContent: 'center' }}>
      <SvgWidget svg={flame} style={{ width: 24, height: 24 }} />
      <TextWidget
        text={settingsT(loc, 'widgetDays', { count: s.currentStreak })}
        style={{ fontSize: 14, color: p.ink, fontWeight: '600', marginTop: 6 }}
      />
    </FlexWidget>
  );
}
