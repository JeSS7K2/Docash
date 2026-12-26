import { StyleSheet } from 'react-native';
import { IOS, iosGroup, type Palette } from '../../theme';

export const makeStyles = (c: Palette) =>
  StyleSheet.create({
    body: { paddingHorizontal: 16, gap: 16 },
    fabSpace: { height: IOS ? 0 : 72 },

    weekdays: { flexDirection: 'row', height: 28 },
    weekday: { flex: 1, textAlign: 'center', color: c.muted, fontSize: IOS ? 12 : 14, fontWeight: IOS ? '600' : '400' },
    week: { flexDirection: 'row', height: 48 },
    day: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    dayCircle: { width: IOS ? 34 : 40, height: IOS ? 34 : 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
    dayText: { color: c.ink, fontSize: IOS ? 19 : 14 },
    dayMuted: { color: c.muted },
    dayStrong: { fontWeight: '700' },
    todayRing: { borderWidth: 1, borderColor: c.primary },
    todayFill: { backgroundColor: c.primary },
    todayRingText: { color: c.primary, fontWeight: '700' },
    todayFillText: { color: c.onAction, fontWeight: '700' },
    dots: { flexDirection: 'row', gap: 3, height: 6 },
    dot: { width: 6, height: 6, borderRadius: 3 },

    legend: { flexDirection: 'row', gap: 16 },
    legendItem: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    legendText: { color: c.muted, fontSize: IOS ? 13 : 12 },

    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    chip: {
      height: 32, borderRadius: 8, borderWidth: 1, borderColor: c.outline, paddingHorizontal: 16,
      flexDirection: 'row', alignItems: 'center', gap: 8,
    },
    chipSelected: { backgroundColor: c.primarySoft, borderColor: c.primarySoft, paddingLeft: 8 },
    chipText: { color: c.ink, fontSize: 14, fontWeight: '500' },

    sectionLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 40 },
    sectionTitle: { color: c.ink, fontSize: IOS ? 20 : 16, fontWeight: IOS ? '700' : '500' },
    filterLink: { minHeight: 44, justifyContent: 'center' },
    filterText: { color: c.primary, fontSize: 17 },
    list: IOS ? { ...iosGroup(c), paddingHorizontal: 16 } : {},
    amount: { fontSize: IOS ? 17 : 16, fontWeight: IOS ? '600' : '500', color: c.ink },

    amountBlock: { paddingVertical: 8, alignItems: 'center' },
    fields: IOS ? { ...iosGroup(c), paddingHorizontal: 16 } : {},
    value: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    valueText: { color: c.muted, fontSize: 14 },
    error: { color: c.expense, fontSize: 14, textAlign: 'center' },
  });
