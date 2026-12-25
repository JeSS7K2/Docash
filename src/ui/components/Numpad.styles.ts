import { StyleSheet } from 'react-native';
import { IOS, type Palette } from '../../theme';

export const makeStyles = (c: Palette) =>
  StyleSheet.create({
    root: { alignSelf: 'stretch', gap: 6 },
    grid: { flexDirection: 'row', gap: 6 },
    key: { flex: 1, height: 52, borderRadius: IOS ? 12 : 26, backgroundColor: IOS && c.surface === c.faint ? c.raised : c.faint, alignItems: 'center', justifyContent: 'center' },
    keyBack: { backgroundColor: IOS ? 'transparent' : c.raised },
    spacer: { flex: 1 },
    digit: { fontSize: 24, fontWeight: '400', color: c.ink },
  });
