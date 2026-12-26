import { StyleSheet } from 'react-native';
import { IOS, iosGroup, iosSegment, type, type Palette } from '../../theme';

// Medidas de "12 Previsión" (docash-ux.pen) y "16 Previsión" (docash-ios.pen).
export const makeStyles = (c: Palette) => {
  const segment = iosSegment(c);
  const cardColor = IOS ? c.faint : c.surface;
  return StyleSheet.create({
    body: { paddingHorizontal: 16, gap: 18, paddingTop: IOS ? 0 : 4 },
    projected: { gap: IOS ? 3 : 2, paddingHorizontal: IOS ? 4 : 0 },
    projectedLabel: { fontSize: IOS ? 15 : 14, color: c.muted },
    projectedAmount: {
      fontSize: IOS ? 40 : 45,
      fontWeight: IOS ? '700' : '500',
      letterSpacing: IOS ? -1.3 : -0.5,
      color: c.ink,
    },
    negative: { color: c.expense },
    horizons: IOS ? segment.track : { flexDirection: 'row', gap: 2 },
    horizon: IOS
      ? segment.option
      : { flex: 1, height: 48, borderRadius: 8, backgroundColor: c.raised, alignItems: 'center', justifyContent: 'center' },
    horizonFirst: IOS ? {} : { borderTopLeftRadius: 24, borderBottomLeftRadius: 24 },
    horizonLast: IOS ? {} : { borderTopRightRadius: 24, borderBottomRightRadius: 24 },
    horizonSelected: IOS ? segment.selected : { backgroundColor: c.primary, borderRadius: 24 },
    horizonText: IOS ? { ...segment.text, fontSize: 14 } : { fontSize: 14, fontWeight: '500', color: c.ink },
    horizonTextSelected: IOS ? segment.selectedText : { color: c.onAction },
    breakdown: IOS ? { ...iosGroup(c), borderRadius: 26 } : {},
    breakdownRow: {
      flexDirection: 'row',
      alignItems: 'stretch',
      ...(IOS ? { paddingLeft: 16 } : {}),
    },
    breakdownBody: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: IOS ? 10 : 12,
      minHeight: IOS ? 46 : 44,
      paddingRight: IOS ? 16 : 0,
    },
    divider: {
      borderTopWidth: IOS ? StyleSheet.hairlineWidth : 1,
      borderTopColor: IOS ? c.border : c.outline,
    },
    breakdownLabel: { flex: 1, fontSize: IOS ? 17 : 14, color: c.ink },
    breakdownValue: { fontSize: IOS ? 17 : 14, fontWeight: IOS ? '400' : '500', color: c.ink },
    total: { fontSize: IOS ? 17 : 16, fontWeight: IOS ? '600' : '500' },
    runway: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: IOS ? 12 : 16,
      padding: 16,
      borderRadius: IOS ? 26 : 12,
      backgroundColor: cardColor,
    },
    runwayText: { flex: 1, fontSize: IOS ? 15 : 14, lineHeight: 20, color: c.ink },
    card: { gap: 10, padding: 16, borderRadius: IOS ? 20 : 12, backgroundColor: cardColor },
    cardHeader: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-end', gap: 8 },
    cardTitle: { fontSize: 16, fontWeight: '700', color: c.ink },
    score: { fontSize: 14, fontWeight: '700', color: c.ink },
    line: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
    lineLabel: { flexShrink: 1, fontSize: 14, color: c.muted },
    lineValue: { flexShrink: 1, fontSize: 14, fontWeight: '600', color: c.ink, textAlign: 'right' },
    good: { color: c.income },
    bad: { color: c.expense },
    muted: { fontWeight: '400', color: c.muted },
    recommendation: { fontSize: 14, color: c.ink },
    meta: { fontSize: 12, color: c.muted },
    error: { fontSize: type.bodySize, color: c.expense },
  });
};
