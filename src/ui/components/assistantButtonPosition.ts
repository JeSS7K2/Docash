/** Posición del botón del asistente: pegado a un lado y subido `lift` puntos sobre su sitio de base. */
export type ButtonSide = 'left' | 'right';

export const BUTTON_SIZE = 56;
export const BUTTON_MARGIN = 16;

export interface Bounds {
  /** Ancho del área donde flota. */
  width: number;
  /** Distancia del borde superior al botón en su sitio de base. */
  baseTop: number;
}

export function placeButton(side: ButtonSide, lift: number, bounds: Bounds, rightFloor: number) {
  const max = Math.max(0, bounds.baseTop - BUTTON_MARGIN);
  // A la derecha no puede quedar encima del botón de anotar.
  const min = side === 'right' ? Math.min(rightFloor, max) : 0;
  const kept = Math.min(Math.max(lift, min), max);
  const x = side === 'right' ? Math.max(0, bounds.width - BUTTON_SIZE - 2 * BUTTON_MARGIN) : 0;
  return { x, y: kept ? -kept : 0, lift: kept };
}

/** Dónde queda al soltarlo tras moverlo `dx`, `dy` desde `from`. */
export function dropButton(from: { x: number; y: number }, dx: number, dy: number, bounds: Bounds, rightFloor: number) {
  const center = BUTTON_MARGIN + from.x + dx + BUTTON_SIZE / 2;
  const side: ButtonSide = center > bounds.width / 2 ? 'right' : 'left';
  return { side, ...placeButton(side, -(from.y + dy), bounds, rightFloor) };
}
