import React, { useCallback, useMemo, useState } from 'react';
import { PanResponder, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { IOS, usePalette, useThemedStyles, type Palette } from '../../theme';

export interface ChartPoint {
  date: number;
  cents: number;
}

export interface ChartEvent {
  /** Índice en `future`. */
  index: number;
  netCents: number;
  /** Solo en los movimientos destacados, p. ej. «Salario +440». */
  label?: string;
}

interface FlowChartProps {
  /** Saldo al cierre de cada día, hasta hoy. */
  past: ChartPoint[];
  /** Saldo previsto desde hoy. Vacío: sin parte futura. */
  future: ChartPoint[];
  events?: ChartEvent[];
  startLabel: string;
  todayLabel: string;
  endLabel: string;
  accessibilityLabel: string;
  initialWidth: number;
  onSelectDay?: (point: ChartPoint | null) => void;
}

const PLOT = IOS ? 140 : 136;
const TOP = 24;
const BOTTOM = PLOT - 14;
// Hoy cae donde en el diseño: el resto es la previsión.
const TODAY_AT = 0.444;
const LABEL_WIDTH = 110;

/** Saldo pasado (área) y previsto (línea discontinua), en escalones. */
export default function FlowChart({ past, future, events = [], startLabel, todayLabel, endLabel, accessibilityLabel, initialWidth, onSelectDay }: FlowChartProps) {
  const palette = usePalette();
  const styles = useThemedStyles(makeStyles);
  const [width, setWidth] = useState(initialWidth);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const allPoints = useMemo(() => [...past, ...future], [past, future]);
  const todayX = future.length ? width * TODAY_AT : width - 8;
  const values = [...past, ...future].map(point => point.cents);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const y = (cents: number) => (max === min ? (TOP + BOTTOM) / 2 : BOTTOM - ((cents - min) / (max - min)) * (BOTTOM - TOP));
  const xPast = (i: number) => (past.length < 2 ? 0 : (i / (past.length - 1)) * todayX);
  const xFuture = (i: number) => (future.length < 2 ? todayX : todayX + (i / (future.length - 1)) * (width - todayX - 4));
  const steps = (points: ChartPoint[], x: (i: number) => number) =>
    points.map((point, i) => (i ? `H${x(i)}V${y(point.cents)}` : `M${x(0)} ${y(point.cents)}`)).join('');
  const pastPath = past.length ? steps(past, xPast) : '';
  const now = past.length ? past[past.length - 1].cents : 0;
  const futurePath = future.length ? `M${todayX} ${y(now)}V${y(future[0].cents)}${steps(future, xFuture).replace(/^M[^HV]*/, '')}` : '';
  const pointX = (index: number) => index < past.length
    ? xPast(index)
    : todayX + ((index - past.length) / Math.max(1, future.length - 1)) * (width - todayX - 4);
  const selectAt = useCallback((x: number) => {
    if (!allPoints.length) return;
    const pastEnd = width * TODAY_AT;
    const index = x <= pastEnd
      ? Math.max(0, Math.min(past.length - 1, Math.round((x / Math.max(1, pastEnd)) * Math.max(0, past.length - 1))))
      : past.length + Math.max(0, Math.min(future.length - 1, Math.round(((x - pastEnd) / Math.max(1, width - pastEnd)) * Math.max(0, future.length - 1))));
    setSelectedIndex(index);
    onSelectDay?.(allPoints[index]);
  }, [allPoints, future.length, onSelectDay, past.length, width]);
  const responder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: event => selectAt(event.nativeEvent.locationX),
    onPanResponderMove: event => selectAt(event.nativeEvent.locationX),
    onPanResponderRelease: () => undefined,
    onPanResponderTerminate: () => undefined,
  }), [selectAt]);

  return (
    <View
      testID="flow-chart"
      accessible
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}
      style={styles.root}
      onLayout={event => setWidth(event.nativeEvent.layout.width)}
      {...responder.panHandlers}>
      <Svg width={width} height={PLOT}>
        {pastPath ? <Path d={`${pastPath}V${PLOT}H0Z`} fill={palette.primarySoft} /> : null}
        {pastPath ? <Path d={pastPath} fill="none" stroke={palette.primary} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" /> : null}
        {futurePath ? <Path d={futurePath} fill="none" stroke={palette.primary} strokeWidth={2.5} strokeLinejoin="round" strokeDasharray="5 4" /> : null}
        <Line x1={todayX} y1={IOS ? 0 : 8} x2={todayX} y2={PLOT} stroke={palette.muted} strokeWidth={1} />
        {events.map(event => (
          <Circle key={event.index} cx={xFuture(event.index)} cy={y(future[event.index].cents)} r={4}
            fill={event.netCents < 0 ? palette.expense : palette.income} />
        ))}
        <Line x1={selectedIndex === null ? todayX : pointX(selectedIndex)} y1={IOS ? 0 : 8} x2={selectedIndex === null ? todayX : pointX(selectedIndex)} y2={PLOT} stroke={palette.muted} strokeWidth={1} />
        <Circle cx={selectedIndex === null ? todayX : pointX(selectedIndex)} cy={y(selectedIndex === null ? now : allPoints[selectedIndex]?.cents ?? now)} r={7} fill={palette.primary} stroke={palette.paper} strokeWidth={3} />
      </Svg>
      {events.filter(event => event.label).map(event => (
        <Text
          key={event.index}
          numberOfLines={1}
          style={[styles.event, {
            color: event.netCents < 0 ? palette.expense : palette.income,
            left: Math.max(0, Math.min(width - LABEL_WIDTH, xFuture(event.index) - LABEL_WIDTH / 2)),
            top: event.netCents < 0
              ? Math.min(PLOT - 16, y(future[event.index].cents) + 8)
              : Math.max(0, y(future[event.index].cents) - 22),
          }]}>
          {event.label}
        </Text>
      ))}
      <View style={styles.axis}>
        <Text style={styles.axisText}>{startLabel}</Text>
        <Text style={[styles.axisToday, { left: Math.max(0, Math.min(width - 60, todayX - 30)) }]}>{todayLabel}</Text>
        <Text style={styles.axisText}>{future.length ? endLabel : ''}</Text>
      </View>
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    root: { alignSelf: 'stretch', overflow: 'hidden' },
    event: { position: 'absolute', width: LABEL_WIDTH, textAlign: 'center', fontSize: 12, fontWeight: IOS ? '600' : '500' },
    axis: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 8, minHeight: 16 },
    axisText: { fontSize: 12, color: c.muted },
    axisToday: { position: 'absolute', width: 60, textAlign: 'center', fontSize: 12, fontWeight: IOS ? '600' : '700', color: c.ink },
  });
