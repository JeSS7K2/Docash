import { StyleSheet } from 'react-native';
import { IOS, iosGroup, type Palette } from '../../theme';

export const makeStyles = (c: Palette) =>
  StyleSheet.create({
    amountBlock: { alignItems: 'center', gap: 12, paddingVertical: 16 },
    amountLabel: { color: c.muted, fontSize: 14 },
    stepperRow: { flexDirection: 'row', alignItems: 'center', gap: 24 },
    stepper: { width: 40, height: 40, borderRadius: 20, backgroundColor: c.primarySoft, alignItems: 'center', justifyContent: 'center' },
    amount: { fontSize: 45, fontWeight: '600' },
    categoryRow: {
      minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 10,
      ...(IOS ? { ...iosGroup(c), borderRadius: 20, paddingHorizontal: 14 } : {}),
    },
    leading: { width: 40, height: 40, borderRadius: IOS ? 10 : 20, alignItems: 'center', justifyContent: 'center' },
    categoryName: { flex: 1, color: c.ink, fontSize: 16, fontWeight: '500' },
    notes: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    noteChip: { minHeight: 40, maxWidth: 220, paddingHorizontal: 14, borderRadius: 20, borderWidth: 1, borderColor: c.outline, justifyContent: 'center' },
    noteChipText: { color: c.ink, fontSize: 13, fontWeight: '500' },
  });
