import './structuredClone';
import { Avatar, Style, type StyleDefinition } from '@dicebear/core';
import { MMKV } from 'react-native-mmkv';
import lorelei from './lorelei.json';
import { AVATAR_EMOTIONS, AVATAR_MOTIONS, AVATAR_PARTS, MAX_PERSONA_DESCRIPTION, MAX_PERSONA_NAME, PERSONA_DEFAULT_NAMES, PERSONA_PRESET_IDS } from './avatarCatalog';

export type Emotion = (typeof AVATAR_EMOTIONS)[number];
export type Motion = (typeof AVATAR_MOTIONS)[number];
export type PersonaPresetId = (typeof PERSONA_PRESET_IDS)[number];
type Part<K extends keyof typeof AVATAR_PARTS> = keyof (typeof AVATAR_PARTS)[K];

export interface Face { eyes: Part<'eyes'>; brows: Part<'brows'>; mouth: Part<'mouth'> }

export interface AvatarSpec {
  hair: Part<'hair'>;
  hairColor: Part<'hairColor'>;
  skin: Part<'skin'>;
  background: Part<'background'>;
  glasses: boolean;
  earrings: boolean;
  flowers: boolean;
  motion: Motion;
  faces: Record<Emotion, Face>;
}

export type Persona =
  | { id: PersonaPresetId; name: string }
  | { id: 'custom'; name: string; description: string; avatar: AvatarSpec };

const face = (eyes: Face['eyes'], brows: Face['brows'], mouth: Face['mouth']): Face => ({ eyes, brows, mouth });
const faces = (neutral: Face, happy: Face, thinking: Face, worried: Face, surprised: Face) => ({ neutral, happy, thinking, worried, surprised });

/** Avatares hechos a mano para las personalidades predefinidas. */
export const PERSONA_PRESETS: Record<PersonaPresetId, AvatarSpec> = {
  friendly: {
    hair: 'shaggy', hairColor: 'brown', skin: 'medium', background: 'mint', glasses: false, earrings: false, flowers: false, motion: 'lively',
    faces: faces(face('calm', 'soft', 'smile'), face('closed', 'arched', 'grin'), face('up', 'arched', 'soft'), face('calm', 'worried', 'frown'), face('wide', 'raised', 'oh')),
  },
  strict: {
    hair: 'bun', hairColor: 'grey', skin: 'light', background: 'slate', glasses: true, earrings: false, flowers: false, motion: 'sharp',
    faces: faces(face('narrow', 'flat', 'flat'), face('calm', 'flat', 'smirk'), face('side', 'frown', 'flat'), face('narrow', 'frown', 'frown'), face('wide', 'raised', 'skeptical')),
  },
  girlsGirl: {
    hair: 'longWavy', hairColor: 'pink', skin: 'medium', background: 'rose', glasses: false, earrings: true, flowers: true, motion: 'lively',
    faces: faces(face('bright', 'arched', 'smile'), face('wink', 'raised', 'open'), face('up', 'arched', 'smirk'), face('bright', 'worried', 'pout'), face('wide', 'raised', 'gasp')),
  },
  comedian: {
    hair: 'spiky', hairColor: 'red', skin: 'light', background: 'sand', glasses: false, earrings: false, flowers: false, motion: 'lively',
    faces: faces(face('side', 'arched', 'smirk'), face('wink', 'raised', 'tongue'), face('up', 'raised', 'smirk'), face('half', 'worried', 'skeptical'), face('wide', 'raised', 'gasp')),
  },
  coach: {
    hair: 'short', hairColor: 'black', skin: 'deep', background: 'coral', glasses: false, earrings: false, flowers: false, motion: 'sharp',
    faces: faces(face('bright', 'thick', 'smile'), face('bright', 'raised', 'grin'), face('side', 'thick', 'soft'), face('calm', 'worried', 'flat'), face('wide', 'raised', 'open')),
  },
  zen: {
    hair: 'bald', hairColor: 'black', skin: 'tan', background: 'lilac', glasses: false, earrings: false, flowers: false, motion: 'calm',
    faces: faces(face('closed', 'soft', 'soft'), face('closed', 'arched', 'smile'), face('closed', 'soft', 'flat'), face('half', 'worried', 'flat'), face('calm', 'raised', 'oh')),
  },
};

const has = (table: object, key: unknown): boolean => typeof key === 'string' && Object.hasOwn(table, key);

/**
 * Valida el avatar que propone la IA. Lo que no esté en el catálogo se sustituye
 * por el valor por defecto; sin ninguna cara reconocible se rechaza.
 */
export function validateAvatarSpec(value: unknown): AvatarSpec | null {
  if (!value || typeof value !== 'object') return null;
  const input = value as Record<string, unknown>;
  const base = PERSONA_PRESETS.friendly;
  const rawFaces = input.faces && typeof input.faces === 'object' ? input.faces as Record<string, unknown> : null;
  if (!rawFaces) return null;
  let recognised = 0;
  const part = <K extends keyof typeof AVATAR_PARTS>(table: K, key: unknown, fallback: Part<K>): Part<K> =>
    has(AVATAR_PARTS[table], key) ? key as Part<K> : fallback;
  const parsedFaces = {} as AvatarSpec['faces'];
  for (const emotion of AVATAR_EMOTIONS) {
    const raw = (rawFaces[emotion] ?? {}) as Record<string, unknown>;
    if (has(AVATAR_PARTS.eyes, raw.eyes) && has(AVATAR_PARTS.mouth, raw.mouth)) recognised++;
    parsedFaces[emotion] = {
      eyes: part('eyes', raw.eyes, base.faces[emotion].eyes),
      brows: part('brows', raw.brows, base.faces[emotion].brows),
      mouth: part('mouth', raw.mouth, base.faces[emotion].mouth),
    };
  }
  if (!recognised) return null;
  return {
    hair: part('hair', input.hair, base.hair),
    hairColor: part('hairColor', input.hairColor, base.hairColor),
    skin: part('skin', input.skin, base.skin),
    background: part('background', input.background, base.background),
    glasses: input.glasses === true,
    earrings: input.earrings === true,
    flowers: input.flowers === true,
    motion: AVATAR_MOTIONS.includes(input.motion as Motion) ? input.motion as Motion : base.motion,
    faces: parsedFaces,
  };
}

export const avatarOf = (persona: Persona): AvatarSpec => (persona.id === 'custom' ? persona.avatar : PERSONA_PRESETS[persona.id]);

const style = new Style(lorelei as unknown as StyleDefinition);
const cache = new Map<string, string>();

/** SVG del avatar, generado en el dispositivo: no se llama a ningún servidor. */
export function renderAvatarSvg(spec: AvatarSpec, emotion: Emotion, blink = false): string {
  const current = spec.faces[emotion];
  const key = JSON.stringify([spec.hair, spec.hairColor, spec.skin, spec.background, spec.glasses, spec.earrings, spec.flowers, current, blink]);
  let svg = cache.get(key);
  if (!svg) {
    svg = new Avatar(style, {
      seed: 'docash',
      // En la web todos los SVG comparten documento: con ids repetidos, unos toman las piezas de otros.
      idRandomization: true,
      hairVariant: [AVATAR_PARTS.hair[spec.hair]],
      hairColor: [AVATAR_PARTS.hairColor[spec.hairColor]],
      skinColor: [AVATAR_PARTS.skin[spec.skin]],
      backgroundColor: [AVATAR_PARTS.background[spec.background]],
      headVariant: ['variant01'],
      noseVariant: ['variant01'],
      eyesVariant: [AVATAR_PARTS.eyes[blink ? 'closed' : current.eyes]],
      eyebrowsVariant: [AVATAR_PARTS.brows[current.brows]],
      mouthVariant: [AVATAR_PARTS.mouth[current.mouth]],
      glassesProbability: spec.glasses ? 100 : 0,
      earringsProbability: spec.earrings ? 100 : 0,
      hairAccessoriesProbability: spec.flowers ? 100 : 0,
      frecklesProbability: 0,
      beardProbability: 0,
      borderRadius: 50,
    } as never).toString()
      // react-native-svg no entiende los metadatos de licencia incrustados.
      .replace(/<metadata[\s\S]*?<\/metadata>/, '').replace(/<!--[\s\S]*?-->/g, '');
    cache.set(key, svg);
    if (cache.size > 80) cache.delete(cache.keys().next().value as string);
  }
  return svg;
}

const storage = new MMKV({ id: 'docash-assistant' });
const keyFor = (profile: string) => `persona:v1:${profile}`;

export function readPersona(profile: string): Persona | null {
  try {
    const saved = JSON.parse(storage.getString(keyFor(profile)) ?? 'null') as { id?: unknown; name?: unknown; description?: unknown; avatar?: unknown } | null;
    if (!saved) return null;
    const name = typeof saved.name === 'string' ? saved.name.trim().slice(0, MAX_PERSONA_NAME) : '';
    if (saved.id === 'custom') {
      const avatar = validateAvatarSpec(saved.avatar);
      return avatar && typeof saved.description === 'string' && saved.description.trim()
        ? { id: 'custom', name: name || 'Docash', description: saved.description.slice(0, MAX_PERSONA_DESCRIPTION), avatar } : null;
    }
    const id = saved.id as PersonaPresetId;
    return PERSONA_PRESET_IDS.includes(id) ? { id, name: name || PERSONA_DEFAULT_NAMES[id] } : null;
  } catch {
    return null;
  }
}

export function savePersona(profile: string, persona: Persona): void {
  storage.set(keyFor(profile), JSON.stringify(persona));
}

/** Lo que viaja al Worker: el identificador o la descripción, nunca el avatar. */
export const personaRequest = (persona: Persona) =>
  (persona.id === 'custom' ? { custom: persona.description, name: persona.name } : { preset: persona.id, name: persona.name });
