import { StyleSheet } from 'react-native';
import { IOS, type Palette } from '../../theme';

export const makeStyles = (c: Palette) =>
  StyleSheet.create({
    days: { gap: IOS ? 16 : 4 },
    day: { gap: IOS ? 8 : 0 },
    header: {
      flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
      minHeight: IOS ? 20 : 32, paddingHorizontal: IOS ? 16 : 0,
    },
    title: { color: c.muted, fontSize: IOS ? 15 : 14, fontWeight: IOS ? '600' : '500' },
    net: { color: c.expense, fontSize: IOS ? 15 : 14 },
    netIncome: { color: c.income },
  });
