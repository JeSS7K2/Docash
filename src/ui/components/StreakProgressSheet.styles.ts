import { StyleSheet } from 'react-native';
import { type Palette } from '../../theme';

export const makeStyles = (c: Palette) =>
  StyleSheet.create({
    body: { gap: 10 },
    stats: { flexDirection: 'row', gap: 8 },
    week: { flexDirection: 'row' },
    day: { flex: 1, alignItems: 'center', gap: 4 },
    dot: { width: 32, height: 32, borderRadius: 16, borderWidth: 1, borderColor: c.outline, alignItems: 'center', justifyContent: 'center' },
    confirmed: { backgroundColor: c.primary, borderColor: c.primary },
    rest: { backgroundColor: c.primarySoft, borderColor: c.primarySoft },
    missed: { backgroundColor: c.expenseSoft, borderColor: c.expenseSoft },
    dayLabel: { color: c.muted, fontSize: 11 },
    helper: { color: c.muted, fontSize: 12, lineHeight: 17 },
  });
