import { AVATAR_EMOTIONS, PERSONA_PRESET_IDS } from '../../src/assistant/avatarCatalog';
import { PERSONA_PRESETS, renderAvatarSvg, validateAvatarSpec } from '../../src/assistant/persona';

describe('persona avatars', () => {
  it('renders every preset and emotion locally, with a distinct face per emotion', () => {
    for (const id of PERSONA_PRESET_IDS) {
      const faces = AVATAR_EMOTIONS.map(emotion => renderAvatarSvg(PERSONA_PRESETS[id], emotion));
      expect(faces.every(svg => svg.startsWith('<svg') && !svg.includes('<metadata'))).toBe(true);
      expect(new Set(faces).size).toBe(AVATAR_EMOTIONS.length);
    }
  });

  it('never reuses SVG ids between different faces, which would mix their parts on the web', () => {
    const ids = AVATAR_EMOTIONS.flatMap(emotion => [...renderAvatarSvg(PERSONA_PRESETS.strict, emotion).matchAll(/ id="([^"]+)"/g)].map(match => match[1]));
    expect(ids.length).toBeGreaterThan(0);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('keeps only catalog values from what the AI proposes', () => {
    expect(validateAvatarSpec(null)).toBeNull();
    expect(validateAvatarSpec({ faces: { neutral: { eyes: 'laser', mouth: '<svg/>' } } })).toBeNull();
    const spec = validateAvatarSpec({ hair: 'constructor', glasses: 'yes', motion: 'spin', faces: { neutral: { eyes: 'wink', mouth: 'grin', brows: 'x' } } });
    expect(spec).toMatchObject({ hair: PERSONA_PRESETS.friendly.hair, glasses: false, motion: PERSONA_PRESETS.friendly.motion });
    expect(spec?.faces.neutral).toEqual({ eyes: 'wink', mouth: 'grin', brows: PERSONA_PRESETS.friendly.faces.neutral.brows });
  });
});

it('draws avatars without structuredClone, as on Hermes', () => {
  const host = globalThis as { structuredClone?: unknown };
  const native = host.structuredClone;
  delete host.structuredClone;
  try {
    jest.isolateModules(() => {
      const fresh = require('../../src/assistant/persona') as typeof import('../../src/assistant/persona');
      expect(fresh.renderAvatarSvg(fresh.PERSONA_PRESETS.zen, 'happy')).toContain('<svg');
    });
  } finally {
    host.structuredClone = native;
  }
});
