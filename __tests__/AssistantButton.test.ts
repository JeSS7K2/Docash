import { dropButton, placeButton } from '../src/ui/components/assistantButtonPosition';

const bounds = { width: 400, baseTop: 600 };

it('queda en su sitio de base a la izquierda', () => {
  expect(placeButton('left', 0, bounds, 72)).toEqual({ x: 0, y: 0, lift: 0 });
});

it('se pega al lado más cercano al soltarlo', () => {
  expect(dropButton({ x: 0, y: 0 }, 250, -200, bounds, 72)).toEqual({ side: 'right', x: 312, y: -200, lift: 200 });
  expect(dropButton({ x: 312, y: -200 }, -250, 0, bounds, 72)).toEqual({ side: 'left', x: 0, y: -200, lift: 200 });
});

it('no sale de la pantalla ni tapa el botón de anotar', () => {
  expect(dropButton({ x: 0, y: 0 }, 0, -5000, bounds, 72).lift).toBe(584);
  expect(dropButton({ x: 0, y: 0 }, 0, 500, bounds, 72).lift).toBe(0);
  expect(dropButton({ x: 0, y: 0 }, 300, 500, bounds, 72).lift).toBe(72);
});
