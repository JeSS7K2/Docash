import { StyleSheet } from 'react-native';
import { IOS, type Palette } from '../theme';

export const makeStyles = (c: Palette) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: IOS ? 12 : 16,
      paddingHorizontal: IOS ? 16 : 0,
      minHeight: IOS ? 62 : 64,
      backgroundColor: IOS ? c.faint : c.paper,
    },
    separator: { position: 'absolute', top: 0, left: 66, right: 0, height: 1, backgroundColor: c.border },
    iconWrap: {
      width: IOS ? 38 : 40,
      height: IOS ? 38 : 40,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
    },
    iconIncome: { backgroundColor: c.incomeSoft },
    iconExpense: { backgroundColor: c.expenseSoft },
    iconTransfer: { backgroundColor: c.faint },
    meta: { flex: 1, gap: 2 },
    title: { fontSize: IOS ? 17 : 16, color: c.ink },
    subtitle: { fontSize: 14, color: c.muted },
    amount: { fontSize: IOS ? 17 : 16, fontWeight: IOS ? '600' : '500' },
    deleteAction: {
      width: IOS ? 62 : 72,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: IOS ? c.faint : c.expense,
    },
    deleteCircle: IOS
      ? { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: c.expense }
      : {},
  });
