import { StyleSheet } from 'react-native';
import { IOS, iosGroup, type, type Palette } from '../../theme';

// Medidas de "11 Análisis" (docash-ux.pen) y "15 Análisis" (docash-ios.pen).
export const makeStyles = (c: Palette) => {
  const inset = IOS ? 4 : 0;
  return StyleSheet.create({
    body: { paddingHorizontal: 16, gap: 18, paddingBottom: 16, marginTop: IOS ? 0 : -8 },
    nav: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      minHeight: 48,
      marginHorizontal: IOS ? 4 : -12,
      marginVertical: IOS ? -11 : 0,
    },
    navButton: { minWidth: IOS ? 44 : 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
    arrows: { flexDirection: 'row', marginRight: -12 },
    periodLabel: {
      flex: 1,
      fontSize: IOS ? 20 : 16,
      fontWeight: IOS ? '600' : '500',
      color: c.ink,
      textAlign: IOS ? 'left' : 'center',
    },
    saved: { gap: IOS ? 3 : 2, paddingHorizontal: inset },
    savedLabel: { fontSize: IOS ? 15 : 14, color: c.muted },
    savedAmount: {
      fontSize: IOS ? 40 : 45,
      fontWeight: IOS ? '700' : '500',
      letterSpacing: IOS ? -1.3 : -0.5,
      color: c.ink,
    },
    flows: { gap: 12, paddingHorizontal: inset },
    flow: { gap: 6 },
    flowLine: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
    flowName: { fontSize: IOS ? 17 : 14, color: c.ink },
    flowAmount: { fontSize: IOS ? 17 : 14, fontWeight: IOS ? '600' : '500' },
    flowBar: { height: IOS ? 12 : 16, borderRadius: IOS ? 6 : 8 },
    card: { gap: 10, padding: 16, borderRadius: IOS ? 20 : 12, backgroundColor: IOS ? c.faint : c.surface },
    cardTitle: { fontSize: 16, fontWeight: '700', color: c.ink },
    line: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
    lineLabel: { flexShrink: 1, fontSize: 14, color: c.muted },
    lineValue: { fontSize: 14, fontWeight: '600', color: c.ink },
    meta: { fontSize: 12, color: c.muted },
    categories: { gap: IOS ? 10 : 12 },
    categoriesHeader: { minHeight: IOS ? undefined : 40, justifyContent: 'center', paddingHorizontal: inset },
    categoriesTitle: { fontSize: IOS ? 20 : 16, fontWeight: IOS ? '600' : '500', color: c.ink },
    categoryList: IOS ? { ...iosGroup(c), borderRadius: 26 } : { gap: 12 },
    categoryRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: IOS ? 14 : 16,
      ...(IOS ? { minHeight: 58, paddingLeft: 16 } : {}),
    },
    categoryBody: { flex: 1, gap: 6, ...(IOS ? { alignSelf: 'stretch', justifyContent: 'center', paddingRight: 16, paddingVertical: 8 } : {}) },
    categoryDivider: IOS ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border } : {},
    categoryLine: { flexDirection: 'row', alignItems: 'center', gap: IOS ? 10 : 12 },
    categoryName: { flex: 1, fontSize: IOS ? 17 : 16, color: c.ink },
    categoryShare: { fontSize: IOS ? 15 : 14, color: c.muted },
    categoryAmount: { fontSize: IOS ? 17 : 14, fontWeight: IOS ? '600' : '500', color: c.expense },
    categoryBar: { height: IOS ? 5 : 6, borderRadius: 3, backgroundColor: c.expense },
    empty: { fontSize: type.bodySize, color: c.muted, paddingVertical: 16, textAlign: 'center' },
    error: { fontSize: type.bodySize, color: c.expense },
  });
};
