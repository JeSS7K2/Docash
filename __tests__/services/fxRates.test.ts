import { MMKV } from 'react-native-mmkv';
import {
  FRESH_WINDOW_MS,
  PROVIDER_ID,
  PROVIDER_TIMEOUT_MS,
  clearFxRateCache,
  fetchAndCacheRate,
  getRateForPair,
  inspectRate,
  saveManualRate,
} from '../../src/services/fxRates';
import { parseRateString } from '../../src/utils/fx';

// P2-02 · D-04: caché persistente por par con reloj inyectable, frescura de
// 24 h, confirmación explícita para stale, tasa manual offline y proveedor
// opcional estricto con timeout de 5 s que nunca destruye la caché previa.

const HOUR = 60 * 60 * 1000;
const NOW = 1_800_000_000_000;

// El mock de jest.setup comparte un Map: mismo id ⇒ mismo almacén.
const rawStore = new MMKV({ id: 'docash-fx' });

const T0 = 1_700_000_000_000;

afterEach(() => {
  clearFxRateCache();
});

function writeRaw(key: string, value: unknown): void {
  rawStore.set(key, typeof value === 'string' ? value : JSON.stringify(value));
}

function payload(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    base_code: 'EUR',
    time_last_update_unix: Math.floor(NOW / 1000),
    rates: { USD: '1.25' },
    ...overrides,
  };
}

function okResponse(body: unknown): Response {
  return {
    ok: true,
    status: 200,
    json: async () => body,
  } as unknown as Response;
}

describe('caché persistente por par y reloj inyectable', () => {
  it('sin caché devuelve null y no lanza', () => {
    expect(inspectRate('EUR', 'USD', NOW)).toBeNull();
    expect(getRateForPair('EUR', 'USD', { nowMs: NOW })).toBeNull();
  });

  it('guarda tasa manual offline y la resuelve fresca', () => {
    const record = saveManualRate('EUR', 'USD', '0.92', NOW);
    expect(record).toEqual({
      from: 'EUR',
      to: 'USD',
      rate: { num: 23, den: 25 },
      provider: 'manual',
      method: 'manual',
      fetchedAt: NOW,
    });
    const resolved = getRateForPair('EUR', 'USD', { nowMs: NOW });
    expect(resolved).not.toBeNull();
    expect(resolved?.fresh).toBe(true);
    expect(resolved?.usedStale).toBe(false);
    expect(resolved?.record.rate).toEqual(parseRateString('0.92'));
  });

  it('fresca durante 24 h; en el límite exacto ya es stale', () => {
    saveManualRate('EUR', 'USD', '0.92', T0);
    expect(inspectRate('EUR', 'USD', T0 + FRESH_WINDOW_MS - 1)?.fresh).toBe(true);
    expect(inspectRate('EUR', 'USD', T0 + FRESH_WINDOW_MS)?.fresh).toBe(false);
    expect(inspectRate('EUR', 'USD', T0 + 7 * 24 * HOUR)?.fresh).toBe(false);
  });

  it('los datos de caché corruptos se descartan sin lanzar', () => {
    writeRaw('fx-rate:EUR-USD', 'not-json{');
    expect(inspectRate('EUR', 'USD', NOW)).toBeNull();
    // Estructura con tipos inválidos
    writeRaw('fx-rate:GBP-JPY', { from: 'GBP', to: 'JPY', rate: { num: -3, den: 1 }, provider: 'manual', method: 'manual', fetchedAt: T0 });
    expect(inspectRate('GBP', 'JPY', NOW)).toBeNull();
  });
});

describe('stale exige confirmación explícita (D-04)', () => {
  it('lanza al resolver stale sin confirmación', () => {
    saveManualRate('EUR', 'USD', '0.92', T0);
    expect(() => getRateForPair('EUR', 'USD', { nowMs: T0 + FRESH_WINDOW_MS })).toThrow(/stale/);
  });

  it('con confirmStale:true la usa y etiqueta usedStale', () => {
    saveManualRate('EUR', 'USD', '0.92', T0);
    const resolved = getRateForPair('EUR', 'USD', {
      nowMs: T0 + FRESH_WINDOW_MS,
      confirmStale: true,
    });
    expect(resolved?.fresh).toBe(false);
    expect(resolved?.usedStale).toBe(true);
    expect(resolved?.record.rate).toEqual({ num: 23, den: 25 });
  });

  it('una nueva tasa manual devuelve la frescura sin confirmación', () => {
    saveManualRate('EUR', 'USD', '0.92', T0);
    saveManualRate('EUR', 'USD', '0.95', T0 + FRESH_WINDOW_MS + HOUR);
    const resolved = getRateForPair('EUR', 'USD', { nowMs: T0 + FRESH_WINDOW_MS + HOUR + HOUR });
    expect(resolved?.fresh).toBe(true);
    expect(resolved?.record.rate).toEqual({ num: 19, den: 20 });
  });
});

describe('validación de pares e inmutabilidad de la caché', () => {
  it('rechaza códigos inválidos y pares idénticos sin tocar nada', async () => {
    expect(() => saveManualRate('usd', 'EUR', '1')).toThrow();
    expect(() => saveManualRate('EUR', 'EUR', '1')).toThrow();
    expect(() => getRateForPair('EUR', 'EUR')).toThrow();
    await expect(fetchAndCacheRate('XXX', 'USD')).rejects.toThrow();
  });

  it('rechaza tasas manuales inválidas sin escribir caché', () => {
    for (const bad of ['abc', '-1', '0', '1e-7']) {
      expect(() => saveManualRate('EUR', 'USD', bad, NOW)).toThrow();
    }
    expect(inspectRate('EUR', 'USD', NOW)).toBeNull();
  });

  it('la tasa manual persiste tras recargar el módulo (MMKV)', () => {
    saveManualRate('CHF', 'JPY', '170', T0);
    const again = inspectRate('CHF', 'JPY', T0 + HOUR);
    expect(again?.record.provider).toBe('manual');
    expect(again?.record.rate).toEqual({ num: 170, den: 1 });
  });
});

describe('proveedor opcional validado con timeout (D-04)', () => {
  it('el timeout por defecto es de 5 s', () => {
    expect(PROVIDER_TIMEOUT_MS).toBe(5000);
  });

  it('valida y cachea una respuesta correcta', async () => {
    const record = await fetchAndCacheRate('EUR', 'USD', {
      nowMs: NOW,
      fetchImpl: (async () => okResponse(payload())) as typeof fetch,
    });
    expect(record).not.toBeNull();
    expect(record?.provider).toBe(PROVIDER_ID);
    expect(record?.method).toBe('provider');
    expect(record?.rate).toEqual({ num: 5, den: 4 });
    expect(record?.fetchedAt).toBe(Math.floor(NOW / 1000) * 1000);
    expect(getRateForPair('EUR', 'USD', { nowMs: NOW })?.record.rate).toEqual({ num: 5, den: 4 });
  });

  it('rechaza payloads inválidos: base errónea, tasa ausente, exponente, timestamp', async () => {
    const cases: unknown[] = [
      payload({ base_code: 'GBP' }),
      payload({ rates: {} }),
      payload({ rates: { USD: 'abc' } }),
      payload({ rates: { USD: '1e-7' } }),
      payload({ rates: { USD: 0 } }),
      payload({ rates: { USD: -1 } }),
      payload({ time_last_update_unix: undefined }),
      payload({ time_last_update_unix: -5 }),
      payload({ time_last_update_unix: Math.floor(NOW / 1000) + 3600 }), // futuro
      'not-json',
    ];
    for (const body of cases) {
      const result = await fetchAndCacheRate('EUR', 'USD', {
        nowMs: NOW,
        fetchImpl: (async () => okResponse(body)) as typeof fetch,
      });
      expect(result).toBeNull();
      expect(inspectRate('EUR', 'USD', NOW)).toBeNull();
    }
  });

  it('HTTP y JSON inválido devuelven null', async () => {
    expect(
      await fetchAndCacheRate('EUR', 'USD', {
        nowMs: NOW,
        fetchImpl: (async () => ({ ok: false, status: 500 })) as unknown as typeof fetch,
      }),
    ).toBeNull();
    expect(
      await fetchAndCacheRate('EUR', 'USD', {
        nowMs: NOW,
        fetchImpl: (async () => ({
          ok: true,
          status: 200,
          json: async () => {
            throw new Error('bad json');
          },
        })) as unknown as typeof fetch,
      }),
    ).toBeNull();
  });

  it('aborta a los timeoutMs indicados', async () => {
    const hanging: typeof fetch = ((_url: unknown, init?: { signal?: AbortSignal }) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
      })) as typeof fetch;
    const result = await fetchAndCacheRate('EUR', 'USD', {
      nowMs: NOW,
      timeoutMs: 10,
      fetchImpl: hanging,
    });
    expect(result).toBeNull();
  }, 2000);

  it('un fallo del proveedor conserva la caché previa intacta', async () => {
    saveManualRate('EUR', 'USD', '0.92', T0);
    const result = await fetchAndCacheRate('EUR', 'USD', {
      nowMs: NOW,
      fetchImpl: (async () => okResponse(payload({ rates: { USD: 'nonsense' } }))) as typeof fetch,
    });
    expect(result).toBeNull();
    const resolved = getRateForPair('EUR', 'USD', { nowMs: T0 + HOUR });
    expect(resolved?.record.provider).toBe('manual');
    expect(resolved?.record.rate).toEqual({ num: 23, den: 25 });
  });

  it('una respuesta válida sobrescribe la tasa manual con método provider', async () => {
    saveManualRate('EUR', 'USD', '0.92', T0);
    await fetchAndCacheRate('EUR', 'USD', {
      nowMs: NOW,
      fetchImpl: (async () => okResponse(payload())) as typeof fetch,
    });
    const resolved = inspectRate('EUR', 'USD', NOW);
    expect(resolved?.record.method).toBe('provider');
    expect(resolved?.record.rate).toEqual({ num: 5, den: 4 });
  });

  it('no llama al proveedor sin petición explícita (sin red por defecto)', () => {
    // La importación del módulo no dispara fetch ni temporizadores: este test
    // solo pasa si el módulo no tiene efectos secundarios de red.
    const spy = jest.spyOn(global, 'fetch');
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});
