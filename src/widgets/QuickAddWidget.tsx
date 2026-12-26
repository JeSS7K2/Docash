/* eslint-disable react-native/no-inline-styles -- el widget exige style inline */
import React from 'react';
import { FlexWidget, TextWidget } from 'react-native-android-widget';
import type { WidgetSnapshot } from '../state/widgetData';
import { widgetPalette, type WidgetPalette } from './theme';
import { settingsT } from '../i18n/screens/settings';

function actionPill(text: string, uri: string, p: WidgetPalette) {
  return (
    <FlexWidget
      clickAction="OPEN_URI"
      clickActionData={{ uri }}
      style={{
        flex: 1,
        height: 48,
        borderRadius: 24,
        backgroundColor: p.primarySoft,
        justifyContent: 'center',
        alignItems: 'center',
      }}>
      <TextWidget text={text} style={{ fontSize: 14, fontWeight: '500', color: p.ink }} />
    </FlexWidget>
  );
}

/** Widget de entrada rápida: dos botones gasto/ingreso (abren DETALLES). No
 * enseña importes, y con bloqueo activo el deep link se ignora en la app
 * mientras esté bloqueada (App.tsx), así el widget nunca filtra ni salta el lock. */
export function QuickAddWidget({ snapshot }: { snapshot: WidgetSnapshot }) {
  const p = widgetPalette(snapshot.dark);
  const loc = snapshot.locale;
  return (
    <FlexWidget style={{ height: 'match_parent', width: 'match_parent', justifyContent: 'center' }}>
      <FlexWidget style={{ flexDirection: 'row', flexGap: 12, width: 'match_parent' }}>
        {actionPill(settingsT(loc, 'widgetExpense'), 'docash://add?kind=expense', p)}
        {actionPill(settingsT(loc, 'widgetIncome'), 'docash://add?kind=income', p)}
      </FlexWidget>
    </FlexWidget>
  );
}
