import React from 'react';
import Svg, { Line as SvgLine, Path as SvgPath, Rect as SvgRect } from 'react-native-svg';

// Subconjunto de Skia que usan las gráficas, dibujado con SVG. Evita descargar
// CanvasKit (varios MB) en la PWA.
class PathBuilder {
  d = '';
  moveTo(x, y) { this.d += `M${x} ${y}`; return this; }
  lineTo(x, y) { this.d += `L${x} ${y}`; return this; }
  cubicTo(a, b, c, d, x, y) { this.d += `C${a} ${b} ${c} ${d} ${x} ${y}`; return this; }
  close() { this.d += 'Z'; return this; }
  addArc(oval, start, sweep) {
    const rx = oval.width / 2;
    const ry = oval.height / 2;
    const at = degrees => {
      const angle = (degrees * Math.PI) / 180;
      return `${oval.x + rx + rx * Math.cos(angle)} ${oval.y + ry + ry * Math.sin(angle)}`;
    };
    // SVG no dibuja un arco cuyo inicio y fin coinciden: el círculo va en dos.
    const parts = Math.abs(sweep) >= 360 ? 2 : 1;
    const step = sweep / parts;
    this.d += `M${at(start)}`;
    for (let i = 1; i <= parts; i++) {
      this.d += `A${rx} ${ry} 0 ${Math.abs(step) > 180 ? 1 : 0} ${step > 0 ? 1 : 0} ${at(start + step * i)}`;
    }
    return this;
  }
}

export const Skia = { Path: { Make: () => new PathBuilder() } };
export const vec = (x, y) => ({ x, y });
export const Canvas = ({ style, testID, children }) => (
  <Svg width={style?.width} height={style?.height} testID={testID}>{children}</Svg>
);
export const Path = ({ path, color, style, strokeWidth, strokeCap, strokeJoin }) => (
  <SvgPath
    d={typeof path === 'string' ? path : path.d}
    fill={style === 'stroke' ? 'none' : color}
    stroke={style === 'stroke' ? color : undefined}
    strokeWidth={strokeWidth}
    strokeLinecap={strokeCap}
    strokeLinejoin={strokeJoin}
  />
);
export const Line = ({ p1, p2, color, strokeWidth }) => (
  <SvgLine x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} stroke={color} strokeWidth={strokeWidth} />
);
export const Rect = ({ x, y, width, height, color }) => (
  <SvgRect x={x} y={y} width={width} height={height} fill={color} />
);
