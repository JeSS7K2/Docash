import { StyleSheet } from 'react-native';
import { IOS, type Palette } from '../../theme';

export const makeStyles = (c: Palette) =>
  StyleSheet.create({
    content: { paddingHorizontal: 16, paddingTop: 8, gap: 8 },
    nav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 },
    navButton: { width: 44, height: 44, marginHorizontal: -10, alignItems: 'center', justifyContent: 'center' },
    monthLabel: { fontSize: 16, fontWeight: '600', color: c.ink },
    grid: { gap: 4 },
    week: { flexDirection: 'row' },
    weekDay: { flex: 1, fontSize: 12, fontWeight: '600', color: c.muted, textAlign: 'center' },
    cell: { flex: 1, height: IOS ? 42 : 46, borderRadius: 21, alignItems: 'center', justifyContent: 'center', gap: 2 },
    cellSelected: { backgroundColor: c.primarySoft },
    cellNumber: { fontSize: 14, color: c.ink },
    cellNumberMuted: { color: c.muted },
    cellNumberToday: { color: c.primary, fontWeight: '700' },
    dots: { flexDirection: 'row', gap: 3, height: 5 },
    dot: { width: 5, height: 5, borderRadius: 3 },
    list: IOS ? { gap: 8 } : {},
    card: IOS ? { backgroundColor: c.faint, borderRadius: 20, paddingHorizontal: 14 } : {},
    amount: { fontSize: IOS ? 17 : 16, fontWeight: IOS ? '600' : '500' },
    empty: { fontSize: 14, color: c.muted, paddingVertical: 24, textAlign: 'center' },
    error: { fontSize: 14, color: c.expense },
  });
