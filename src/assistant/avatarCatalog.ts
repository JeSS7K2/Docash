/**
 * Catálogo cerrado del avatar (estilo Lorelei de DiceBear, CC0). Lo comparten la
 * app y el Worker: la IA solo puede elegir claves de aquí, nunca dibujar.
 * Sin dependencias, para que ambos lo puedan importar.
 */
export const AVATAR_PARTS = {
  hair: {
    short: 'variant01', tousled: 'variant04', curly: 'variant05', shaggy: 'variant20', bob: 'variant19',
    long: 'variant16', longWavy: 'variant35', bun: 'variant14', spaceBuns: 'variant26', ponytail: 'variant33',
    sideSwept: 'variant40', spiky: 'variant27', buzz: 'variant28', bald: 'variant25',
  },
  hairColor: { black: '#1d1b22', brown: '#6b4226', blonde: '#e8b84a', red: '#b5452f', pink: '#e56ba8', blue: '#3f6fd1', purple: '#7a52c7', grey: '#9a9aa5' },
  skin: { light: '#ffe0c7', medium: '#eeb78f', tan: '#c68a63', deep: '#8a5a3c' },
  background: { sand: '#f6e3b4', sky: '#cfe4ff', mint: '#cdeedd', rose: '#ffd6e7', lilac: '#e4d9fb', coral: '#ffd5c7', slate: '#d5dbe6' },
  eyes: {
    calm: 'variant04', bright: 'variant09', wide: 'variant21', closed: 'variant19', wink: 'variant15',
    narrow: 'variant03', half: 'variant08', side: 'variant10', up: 'variant24', dots: 'variant16',
  },
  brows: { soft: 'variant01', arched: 'variant02', raised: 'variant05', flat: 'variant12', frown: 'variant13', thick: 'variant03', worried: 'variant10' },
  mouth: {
    smile: 'happy01', soft: 'happy02', open: 'happy05', grin: 'happy16', smirk: 'happy10', tongue: 'happy09',
    flat: 'sad03', frown: 'sad05', pout: 'sad04', oh: 'sad02', gasp: 'sad01', skeptical: 'sad09',
  },
} as const;

/** `calm`: respira despacio. `lively`: rebota. `sharp`: movimientos cortos y secos. */
export const AVATAR_MOTIONS = ['calm', 'lively', 'sharp'] as const;

export const AVATAR_EMOTIONS = ['neutral', 'happy', 'thinking', 'worried', 'surprised'] as const;

export const PERSONA_PRESET_IDS = ['friendly', 'strict', 'girlsGirl', 'comedian', 'coach', 'zen'] as const;

export const MAX_PERSONA_DESCRIPTION = 300;
export const MAX_PERSONA_NAME = 24;

/** Nombre inicial de cada predefinida; se puede cambiar. */
export const PERSONA_DEFAULT_NAMES: Record<(typeof PERSONA_PRESET_IDS)[number], string> = {
  friendly: 'Sol', strict: 'Olga', girlsGirl: 'Vale', comedian: 'Chispa', coach: 'Max', zen: 'Kai',
};
