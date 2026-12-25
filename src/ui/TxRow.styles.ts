import { StyleSheet } from 'react-native';
import { IOS, spacing, type, type Palette } from '../theme';

export const makeStyles = (c: Palette) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: spacing.md,
      paddingHorizontal: IOS ? spacing.xl : 0,
      minHeight: 62,
      backgroundColor: IOS ? c.faint : c.paper,
    },
    separator: { position: 'absolute', top: 0, left: 64, right: 0, height: 1, backgroundColor: c.border },
    iconWrap: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: c.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: spacing.md,
    },
    iconIncome: { backgroundColor: c.incomeSoft },
    iconExpense: { backgroundColor: c.expenseSoft },
    iconTransfer: { backgroundColor: c.faint },
    meta: { flex: 1, marginRight: spacing.md },
    title: { fontSize: IOS ? 17 : 16, fontWeight: '400', color: c.ink },
    subtitle: { fontSize: type.metaSize, color: c.muted, marginTop: spacing.xs },
    amount: { fontSize: IOS ? 17 : 15, fontWeight: IOS ? '600' : '500' },
    deleteAction: {
      width: 72,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: c.expense,
    },
  });
