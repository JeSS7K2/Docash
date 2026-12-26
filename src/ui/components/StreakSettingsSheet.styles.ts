import { StyleSheet } from 'react-native';
import { type Palette } from '../../theme';

export const makeStyles = (c: Palette) =>
  StyleSheet.create({
    body: { gap: 10 },
    time: { color: c.muted, fontSize: 14 },
    zone: { color: c.muted, fontSize: 13 },
  });
