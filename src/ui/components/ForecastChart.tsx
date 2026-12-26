import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { IOS, usePalette, useThemedStyles, type Palette } from '../../theme';

export interface ChartDot {
  /** Posición en `scheduled` (0 = hoy). */
  index: number;
  kind: 'income' | 'expense';
  label?: string;
}

interface ForecastChartProps {
  /** Saldos con hoy delante: solo programado, y con el estimado. */
  scheduled: number[];
  likely: number[];
  dots: ChartDot[];
  startLabel: string;
  endLabel: string;
  accessibilityLabel: string;
}

const PLOT = IOS ? 164 : 168;
const TOP = 24;
const BOTTOM = 120;
const LABEL_WIDTH = 120;

/** Saldo previsto en escalones: cada movimiento programado es un salto. */
export default function ForecastChart({
  scheduled, likely, dots, startLabel, endLabel, accessibilityLabel,
}: ForecastChartProps) {
  const palette = usePalette();
  const styles = useThemedStyles(makeStyles);
  const [width, setWidth] = useState(IOS ? 362 : 372);
  const all = scheduled.concat(likely);
  const min = all.reduce((a, b) => Math.min(a, b));
  const max = all.reduce((a, b) => Math.max(a, b));
  const x = (index: number) => (index / Math.max(1, scheduled.length - 1)) * width;
  const y = (value: number) =>
    max === min ? (TOP + BOTTOM) / 2 : BOTTOM - ((value - min) / (max - min)) * (BOTTOM - TOP);
  const step = (values: number[]) => values.reduce(
    (path, value, index) =>
      index === 0 ? `M0 ${y(value)}` : `${path}H${x(index).toFixed(1)}V${y(value).toFixed(1)}`,
    '',
  );

  return (
    <View style={styles.box}>
      <View
        testID="forecast-chart"
        accessible
        accessibilityRole="image"
        accessibilityLabel={accessibilityLabel}
        onLayout={event => {
          const next = Math.round(event.nativeEvent.layout.width);
          if (next > 0) {
            setWidth(next);
          }
        }}>
        <Svg width={width} height={PLOT} style={styles.svg}>
          <Path d={step(likely)} stroke={palette.muted} strokeWidth={2} fill="none" />
          <Path d={step(scheduled)} stroke={palette.primary} strokeWidth={2.5} strokeDasharray="5 4" fill="none" />
          <Rect x={0} y={0} width={1} height={PLOT} fill={palette.muted} />
          {dots.map(dot => (
            <Circle
              key={`${dot.index}-${dot.kind}`}
              cx={x(dot.index)}
              cy={y(scheduled[dot.index])}
              r={4}
              fill={dot.kind === 'income' ? palette.income : palette.expense}
            />
          ))}
          <Circle cx={0} cy={y(scheduled[0])} r={7} fill={palette.primary} stroke={palette.paper} strokeWidth={3} />
        </Svg>
        {dots.filter(dot => dot.label).map(dot => (
          <Text
            key={dot.kind}
            numberOfLines={1}
            maxFontSizeMultiplier={1.2}
            style={[styles.label, {
              color: dot.kind === 'income' ? palette.income : palette.expense,
              left: Math.min(Math.max(0, x(dot.index) - LABEL_WIDTH / 2), width - LABEL_WIDTH),
              // El ingreso se rotula encima de su punto; el gasto, debajo.
              top: dot.kind === 'income'
                ? Math.max(0, y(scheduled[dot.index]) - 22)
                : Math.min(PLOT - 16, y(scheduled[dot.index]) + 30),
            }]}>
            {dot.label}
          </Text>
        ))}
      </View>
      <View style={styles.axis}>
        <Text style={styles.axisStart}>{startLabel}</Text>
        <Text style={styles.axisEnd}>{endLabel}</Text>
      </View>
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    box: { paddingLeft: IOS ? 4 : 8, paddingRight: IOS ? 4 : 0, gap: 7 },
    // El punto de hoy sobresale por la izquierda.
    svg: { overflow: 'visible' },
    label: {
      position: 'absolute', width: LABEL_WIDTH, textAlign: 'center',
      fontSize: 12, fontWeight: IOS ? '600' : '500',
    },
    axis: { flexDirection: 'row', justifyContent: 'space-between' },
    axisStart: { fontSize: 12, fontWeight: IOS ? '600' : '700', color: c.ink },
    axisEnd: { fontSize: 12, color: c.muted },
  });
