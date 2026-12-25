import { StyleSheet } from 'react-native';
import type { Palette } from '../../theme';

export const makeStyles = (c: Palette) =>
  StyleSheet.create({
    root: { alignSelf: 'stretch', gap: 6 },
    grid: { flexDirection: 'row', gap: 6 },
    key: { flex: 1, height: 52, borderRadius: 26, backgroundColor: c.faint, alignItems: 'center', justifyContent: 'center' },
    keyBack: { backgroundColor: c.raised },
    spacer: { flex: 1 },
    digit: { fontSize: 24, fontWeight: '400', color: c.ink },
  });
