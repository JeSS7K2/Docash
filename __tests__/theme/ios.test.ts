const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 Version/26.0 Mobile/15E148 Safari/604.1';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/26.0 Safari/605.1.15';
const ANDROID = 'Mozilla/5.0 (Linux; Android 16) AppleWebKit/537.36 Chrome/140.0 Mobile Safari/537.36';

function load(navigator: object) {
  const store: Record<string, string> = {};
  (globalThis as any).window = {
    navigator,
    matchMedia: () => ({ matches: false }),
    localStorage: { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; } },
  };
  let mod: typeof import('../../src/theme/ios');
  jest.isolateModules(() => { mod = require('../../src/theme/ios.web'); });
  return mod!;
}

describe('estilo de iPhone en la PWA', () => {
  const previous = (globalThis as any).window;
  afterEach(() => { (globalThis as any).window = previous; });

  it('reconoce iPhone y iPad, no Mac ni Android', () => {
    expect(load({ userAgent: IPHONE, platform: 'iPhone', maxTouchPoints: 5 }).IOS).toBe(true);
    expect(load({ userAgent: MAC, platform: 'MacIntel', maxTouchPoints: 5 }).IOS).toBe(true);
    expect(load({ userAgent: MAC, platform: 'MacIntel', maxTouchPoints: 0 }).IOS).toBe(false);
    expect(load({ userAgent: ANDROID, platform: 'Linux', maxTouchPoints: 5 }).IOS).toBe(false);
  });

  it('pide instalar solo dentro de Safari y recuerda que se ocultó', () => {
    const tab = load({ userAgent: IPHONE, platform: 'iPhone', standalone: false });
    expect(tab.NEEDS_INSTALL).toBe(true);
    expect(tab.isInstallHintHidden()).toBe(false);
    tab.hideInstallHint();
    expect(tab.isInstallHintHidden()).toBe(true);
    expect(load({ userAgent: IPHONE, platform: 'iPhone', standalone: true }).NEEDS_INSTALL).toBe(false);
    expect(load({ userAgent: ANDROID, platform: 'Linux' }).NEEDS_INSTALL).toBe(false);
  });

  it('no cambia la app nativa', () => {
    const native = require('../../src/theme/ios');
    expect(native.IOS).toBe(false);
    expect(native.safeBottom(16)).toBe(16);
  });
});
