import {
  CURRENCY_SCALES,
  ROUNDING_METHOD,
  convertCents,
  currencyScale,
  isValidCurrencyCode,
  normalizeRate,
  parseMinorUnits,
  parseRateString,
  rateToNumber,
  rateToString,
} from '../../src/utils/fx';

// P2-02 · D-02/D-03: núcleo FX puro. Tabla de casos de redondeo (con signo,
// half-away-from-zero), escalas cruzadas, límites de entero seguro y
// validación estricta de tasas. Sin red ni reloj: módulo determinista.

describe('currencyScale (D-02)', () => {
  it('devuelve la escala ISO 4217 estática', () => {
    expect(currencyScale('USD')).toBe(2);
    expect(currencyScale('EUR')).toBe(2);
    expect(currencyScale('JPY')).toBe(0);
    expect(currencyScale('KWD')).toBe(3);
  });

  it('rechaza códigos desconocidos o mal formados', () => {
    expect(() => currencyScale('XYZ')).toThrow();
    expect(() => currencyScale('usd')).toThrow();
    expect(() => currencyScale('')).toThrow();
    expect(isValidCurrencyCode('USD')).toBe(true);
    expect(isValidCurrencyCode('EURO')).toBe(false);
    expect(isValidCurrencyCode('xyz')).toBe(false);
  });

  it('las escalas están acotadas (0..4) en la tabla estática', () => {
    for (const scale of Object.values(CURRENCY_SCALES)) {
      expect(scale).toBeGreaterThanOrEqual(0);
      expect(scale).toBeLessThanOrEqual(4);
    }
  });
});

describe('tasas racionales reducidas (D-03)', () => {
  it('parsea strings decimales y reduce a fracción canónica', () => {
    expect(parseRateString('0.92')).toEqual({ num: 23, den: 25 });
    expect(parseRateString('1')).toEqual({ num: 1, den: 1 });
    expect(parseRateString('2')).toEqual({ num: 2, den: 1 });
    expect(parseRateString('1.50')).toEqual({ num: 3, den: 2 });
    expect(parseRateString('0.0000000001')).toEqual({ num: 1, den: 10_000_000_000 });
    expect(parseRateString(' 0.92 ')).toEqual({ num: 23, den: 25 });
  });

  it('rechaza strings no decimales estrictos', () => {
    for (const bad of ['', 'abc', '1e-7', '0', '0.0', '-1', '+1', '1.', '.5', '1,5', '12abc', '1..2', '00.5']) {
      expect(() => parseRateString(bad)).toThrow();
    }
  });

  it('rechaza tasas cuyo numerador o denominador salen del entero seguro', () => {
    // Entero gigante: numerador fuera de rango
    expect(() => parseRateString(`1${'0'.repeat(30)}`)).toThrow();
    // Tasa minúscula: denominador fuera de rango
    expect(() => parseRateString(`0.${'0'.repeat(30)}1`)).toThrow();
  });

  it('normalizeRate reduce y valida fracciones', () => {
    expect(normalizeRate(4, 8)).toEqual({ num: 1, den: 2 });
    expect(normalizeRate(1, 1)).toEqual({ num: 1, den: 1 });
    for (const [num, den] of [[0, 1], [1, 0], [-1, 2], [1, -2], [1.5, 2], [Number.MAX_SAFE_INTEGER + 1, 1]] as const) {
      expect(() => normalizeRate(num, den)).toThrow();
    }
  });

  it('la representación para UI es solo eco decimal', () => {
    expect(rateToString({ num: 23, den: 25 })).toBe('0.92');
    expect(rateToString({ num: 1, den: 1 })).toBe('1');
    expect(rateToString({ num: 3, den: 2 })).toBe('1.5');
    expect(rateToNumber({ num: 23, den: 25 })).toBeCloseTo(0.92, 10);
    expect(ROUNDING_METHOD).toBe('half-away-from-zero');
  });
});

describe('convertCents: redondeo half-away-from-zero con signo (D-03)', () => {
  it('convierto con fracción reducida en la misma escala', () => {
    expect(convertCents(100, { num: 23, den: 25 }, 2, 2)).toBe(92);
    expect(convertCents(-100, { num: 23, den: 25 }, 2, 2)).toBe(-92);
    expect(convertCents(0, { num: 23, den: 25 }, 2, 2)).toBe(0);
  });

  it('empates a .5 redondean away-from-zero, también en negativo', () => {
    // 1 * 1/2 → 0.5 → 1 ; -1 * 1/2 → -0.5 → -1
    expect(convertCents(1, { num: 1, den: 2 }, 2, 2)).toBe(1);
    expect(convertCents(-1, { num: 1, den: 2 }, 2, 2)).toBe(-1);
    // 3 * 1/2 → 1.5 → 2 ; -3 * 1/2 → -1.5 → -2
    expect(convertCents(3, { num: 1, den: 2 }, 2, 2)).toBe(2);
    expect(convertCents(-3, { num: 1, den: 2 }, 2, 2)).toBe(-2);
    // por debajo del empate trunca hacia cero: 1/3 → 0
    expect(convertCents(1, { num: 1, den: 3 }, 2, 2)).toBe(0);
    expect(convertCents(-1, { num: 1, den: 3 }, 2, 2)).toBe(0);
  });

  it('cruza escalas USD(2) → JPY(0) con BigInt intermedio', () => {
    // $100.50 × 150 = ¥15 075 exacto
    expect(convertCents(10_050, { num: 150, den: 1 }, 2, 0)).toBe(15_075);
  });

  it('cruza escalas KWD(3) → USD(2) redondeando a céntimos', () => {
    // 1.000 KWD × 3.267 = 3.267 USD → 327 céntimos
    expect(convertCents(1_000, { num: 3267, den: 1000 }, 3, 2)).toBe(327);
  });

  it('tasa identidad 1/1 conserva importe y signo', () => {
    expect(convertCents(123, { num: 1, den: 1 }, 2, 2)).toBe(123);
    expect(convertCents(-123, { num: 1, den: 1 }, 2, 2)).toBe(-123);
  });

  it('rechaza resultados fuera del entero seguro', () => {
    const maxSafe = Number.MAX_SAFE_INTEGER;
    expect(() => convertCents(maxSafe, { num: 2, den: 1 }, 2, 2)).toThrow(/safe integer/);
    expect(() => convertCents(-maxSafe, { num: 2, den: 1 }, 2, 2)).toThrow(/safe integer/);
    // En el límite exacto sí cabe
    expect(convertCents(maxSafe, { num: 1, den: 1 }, 2, 2)).toBe(maxSafe);
  });

  it('rechaza entradas inválidas', () => {
    expect(() => convertCents(1.5, { num: 1, den: 2 }, 2, 2)).toThrow();
    expect(() => convertCents(NaN, { num: 1, den: 2 }, 2, 2)).toThrow();
    expect(() => convertCents(100, { num: 0, den: 1 }, 2, 2)).toThrow();
    expect(() => convertCents(100, { num: 1, den: 0 }, 2, 2)).toThrow();
    expect(() => convertCents(100, { num: 1, den: 2 }, -1, 2)).toThrow();
    expect(() => convertCents(100, { num: 1, den: 2 }, 2, 5)).toThrow();
    expect(() => convertCents(100, { num: 1.5, den: 2 }, 2, 2)).toThrow();
  });
});

describe('parseMinorUnits: entrada consciente de escala (D-02)', () => {
  it('parsea a la unidad menor de la escala', () => {
    expect(parseMinorUnits('10.00', 2)).toBe(1000);
    expect(parseMinorUnits('10', 2)).toBe(1000);
    expect(parseMinorUnits('0.5', 2)).toBe(50);
    expect(parseMinorUnits('10.5', 2)).toBe(1050);
    expect(parseMinorUnits('1234', 0)).toBe(1234);
    expect(parseMinorUnits('1.234', 3)).toBe(1234);
    expect(parseMinorUnits('$1,234.56', 2)).toBe(123_456);
  });

  it('rechaza más decimales que la escala en lugar de redondear', () => {
    expect(() => parseMinorUnits('1.5', 0)).toThrow();
    expect(() => parseMinorUnits('1.234', 2)).toThrow();
  });

  it('rechaza entrada inválida o fuera de rango', () => {
    expect(() => parseMinorUnits('abc', 2)).toThrow();
    expect(() => parseMinorUnits('-5', 2)).toThrow();
    expect(() => parseMinorUnits('', 2)).toThrow();
    expect(() => parseMinorUnits('999999999999999', 2)).toThrow(/safe integer/);
  });
});
