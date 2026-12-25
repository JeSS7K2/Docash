import React from 'react';
import { StyleSheet, View } from 'react-native';
import { IOS, iosGroup, useThemedStyles, type Palette } from '../../theme';

/** iPhone: filas seguidas en una sola tarjeta redondeada. En Android no cambia nada. */
export default function ListGroup({ children }: { children: React.ReactNode }) {
  const styles = useThemedStyles(makeStyles);
  // Cada fila trae su línea superior; la de la primera queda recortada.
  return IOS ? <View style={styles.group}><View style={styles.rows}>{children}</View></View> : <>{children}</>;
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    group: iosGroup(c),
    rows: { marginTop: -1 },
  });
