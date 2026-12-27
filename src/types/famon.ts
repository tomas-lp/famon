export type ActivityCategory =
  | 'coding'
  | 'gaming'
  | 'music'
  | 'meeting'
  | 'studying'
  | 'eating'
  | 'chill'
  | 'afk';

export type Gender = 'male' | 'female';
export type Direction = 'down' | 'up' | 'left' | 'right';

export interface HsbColor {
  /** Hue 0..360 */
  h: number;
  /** Saturation 0..100 */
  s: number;
  /** Brightness 0..100 */
  b: number;
}

export interface AvatarConfig {
  version: 2;
  gender: Gender;
  /** Skin tone index (0..23) */
  skin: number;
  /** Eye color in Stardew HSB */
  eyeColor: HsbColor;
  /** Hairstyle index (0..73: 56 base + 18 extended) */
  hair: number;
  /** Hair color in Stardew HSB */
  hairColor: HsbColor;
  /** Shirt index (0..295) */
  shirt: number;
  /** Shirt dye color in Stardew HSB */
  shirtColor: HsbColor;
  /** Pants/skirt index (0..16) */
  pants: number;
  /** Pants dye color in Stardew HSB */
  pantsColor: HsbColor;
  /** Hat index (-1 = none, 0..93) */
  hat: number;
}

export interface GridPos {
  x: number;
  y: number;
}

export interface HouseMember {
  id: string;
  name: string;
  handle: string;
  isSelf?: boolean;
  isDemo?: boolean;
  online: boolean;
  activity: ActivityCategory;
  manualOverride: boolean;
  detail: string;
  appName?: string;
  nowPlaying?: string | null;
  since: number; // unix ms
  avatar: AvatarConfig;
  seatId?: string;
  targetPos?: GridPos;
  speech?: {
    text: string;
    expiresAt: number;
  };
  pokeAt?: number;
}

export interface ChatMessage {
  id: string;
  memberId: string;
  memberName: string;
  color: string;
  text: string;
  timestamp: number;
  kind: 'chat' | 'poke' | 'system';
}

export type ReactionId = 'wave' | 'fire' | 'laugh' | 'coffee' | 'gaming' | 'heart';

export interface FloatingReaction {
  id: string;
  memberId: string;
  reaction: ReactionId;
  createdAt: number;
}

export interface WindowSettings {
  expanded: boolean;
  alwaysOnTop: boolean;
  privacyPaused: boolean;
  clickThroughEnabled: boolean;
}

export interface SystemActivity {
  appName: string;
  windowTitle: string;
  category: ActivityCategory;
  idleSecs: number;
  nowPlaying: string | null;
  detail: string;
}

export interface HouseHitbox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const ACTIVITY_META: Record<
  ActivityCategory,
  { label: string; short: string; emoji: string; color: string; bg: string }
> = {
  coding: {
    label: 'Programando',
    short: 'Dev',
    emoji: '💻',
    color: '#1d5b8c',
    bg: '#dbeeff',
  },
  gaming: {
    label: 'Jugando',
    short: 'Gaming',
    emoji: '🎮',
    color: '#6b2fa0',
    bg: '#f0e2ff',
  },
  music: {
    label: 'Escuchando música',
    short: 'Música',
    emoji: '🎧',
    color: '#2c7a2c',
    bg: '#dff7d8',
  },
  meeting: {
    label: 'En reunión',
    short: 'Call',
    emoji: '🎙️',
    color: '#9c5611',
    bg: '#ffedd0',
  },
  studying: {
    label: 'Estudiando',
    short: 'Estudio',
    emoji: '📚',
    color: '#1f6f78',
    bg: '#d9f4f6',
  },
  eating: {
    label: 'Comiendo / Café',
    short: 'Café',
    emoji: '☕',
    color: '#a3441b',
    bg: '#ffe5d4',
  },
  chill: {
    label: 'Chill en casa',
    short: 'Chill',
    emoji: '🛋️',
    color: '#6e4726',
    bg: '#f2e0be',
  },
  afk: {
    label: 'AFK / Durmiendo',
    short: 'AFK',
    emoji: '💤',
    color: '#5a5248',
    bg: '#e6dfd3',
  },
};

export const REACTION_IDS: ReactionId[] = ['wave', 'fire', 'laugh', 'coffee', 'gaming', 'heart'];

export const REACTION_META: Record<ReactionId, { label: string; color: string }> = {
  wave: { label: 'Saludo', color: '#b45309' },
  fire: { label: 'Fuego', color: '#ea580c' },
  laugh: { label: 'Risa', color: '#b45309' },
  coffee: { label: 'Café', color: '#7c2d12' },
  gaming: { label: 'Jugar', color: '#7e22ce' },
  heart: { label: 'Corazón', color: '#dc2626' },
};

export const STARDEW_COUNTS = {
  skins: 24,
  hairs: 74, // 56 base (hairstyle.png) + 18 extended (hairstyles2.png)
  shirts: 296,
  pants: 17,
  hats: 94,
} as const;

export const DEFAULT_AVATAR: AvatarConfig = {
  version: 2,
  gender: 'male',
  skin: 0,
  eyeColor: { h: 11, s: 57, b: 47 },
  hair: 0,
  hairColor: { h: 14, s: 74, b: 75 },
  shirt: 0,
  shirtColor: { h: 0, s: 0, b: 100 },
  pants: 0,
  pantsColor: { h: 220, s: 74, b: 71 },
  hat: -1,
};

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, Math.round(val)));
}

function sanitizeHsb(val: unknown, fallback: HsbColor): HsbColor {
  if (!val || typeof val !== 'object') return { ...fallback };
  const obj = val as Record<string, unknown>;
  return {
    h: clampInt(obj.h, 0, 360, fallback.h),
    s: clampInt(obj.s, 0, 100, fallback.s),
    b: clampInt(obj.b, 0, 100, fallback.b),
  };
}

function hexToHsb(hex: string, fallback: HsbColor): HsbColor {
  const clean = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return { ...fallback };
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  const brightness = Math.round(max * 100);
  if (delta === 0) return { h: 0, s: 0, b: brightness };
  const saturation = Math.round((delta / max) * 100);
  let hue = 0;
  if (r === max) hue = (g - b) / delta;
  else if (g === max) hue = 2 + (b - r) / delta;
  else hue = 4 + (r - g) / delta;
  hue *= 60;
  if (hue < 0) hue += 360;
  return { h: Math.round(hue), s: saturation, b: brightness };
}

/**
 * Safely normalizes any stored/synced avatar payload (including legacy v1 hex avatars)
 * into a valid Stardew Valley v2 AvatarConfig.
 */
export function normalizeAvatarConfig(raw: unknown): AvatarConfig {
  if (!raw || typeof raw !== 'object') {
    return {
      ...DEFAULT_AVATAR,
      eyeColor: { ...DEFAULT_AVATAR.eyeColor },
      hairColor: { ...DEFAULT_AVATAR.hairColor },
      shirtColor: { ...DEFAULT_AVATAR.shirtColor },
      pantsColor: { ...DEFAULT_AVATAR.pantsColor },
    };
  }

  const obj = raw as Record<string, unknown>;

  if (obj.version === 2 || typeof obj.skin === 'number') {
    return {
      version: 2,
      gender: obj.gender === 'female' ? 'female' : 'male',
      skin: clampInt(obj.skin, 0, STARDEW_COUNTS.skins - 1, DEFAULT_AVATAR.skin),
      eyeColor: sanitizeHsb(obj.eyeColor, DEFAULT_AVATAR.eyeColor),
      hair: clampInt(obj.hair, 0, STARDEW_COUNTS.hairs - 1, DEFAULT_AVATAR.hair),
      hairColor: sanitizeHsb(obj.hairColor, DEFAULT_AVATAR.hairColor),
      shirt: clampInt(obj.shirt, 0, STARDEW_COUNTS.shirts - 1, DEFAULT_AVATAR.shirt),
      shirtColor: sanitizeHsb(obj.shirtColor, DEFAULT_AVATAR.shirtColor),
      pants: clampInt(obj.pants, 0, STARDEW_COUNTS.pants - 1, DEFAULT_AVATAR.pants),
      pantsColor: sanitizeHsb(obj.pantsColor, DEFAULT_AVATAR.pantsColor),
      hat: clampInt(obj.hat, -1, STARDEW_COUNTS.hats - 1, DEFAULT_AVATAR.hat),
    };
  }

  // Upgrade legacy v1 hex-based avatar gracefully
  const legacySkinMap: Record<string, number> = {
    '#fce5cd': 0,
    '#f1c27d': 1,
    '#e0ac69': 3,
    '#c68642': 4,
    '#8d5524': 5,
    '#5c3818': 6,
  };
  const legacyHairMap: Record<string, number> = {
    spiky: 0,
    short: 7,
    curly: 12,
    long: 16,
    bob: 19,
    beanie: 5,
  };
  const legacyHatMap: Record<string, number> = {
    none: -1,
    headphones: -1,
    glasses: -1,
    cap: 18,
    catears: 32,
  };

  const skinHex = typeof obj.skin === 'string' ? obj.skin.toLowerCase() : '';
  const hairStyle = typeof obj.hairStyle === 'string' ? obj.hairStyle : '';
  const accessory = typeof obj.accessory === 'string' ? obj.accessory : '';
  const hairHex = typeof obj.hairColor === 'string' ? obj.hairColor : '';
  const pantsHex = typeof obj.pants === 'string' ? obj.pants : '';

  return {
    version: 2,
    gender: hairStyle === 'long' || hairStyle === 'bob' ? 'female' : 'male',
    skin: legacySkinMap[skinHex] ?? DEFAULT_AVATAR.skin,
    eyeColor: { ...DEFAULT_AVATAR.eyeColor },
    hair: legacyHairMap[hairStyle] ?? DEFAULT_AVATAR.hair,
    hairColor: hexToHsb(hairHex, DEFAULT_AVATAR.hairColor),
    shirt: DEFAULT_AVATAR.shirt,
    shirtColor: { ...DEFAULT_AVATAR.shirtColor },
    pants: DEFAULT_AVATAR.pants,
    pantsColor: hexToHsb(pantsHex, DEFAULT_AVATAR.pantsColor),
    hat: hairStyle === 'beanie' ? 53 : (legacyHatMap[accessory] ?? -1),
  };
}

export function avatarCacheKey(a: AvatarConfig): string {
  return [
    a.gender === 'female' ? 'f' : 'm',
    a.skin,
    `${a.eyeColor.h},${a.eyeColor.s},${a.eyeColor.b}`,
    a.hair,
    `${a.hairColor.h},${a.hairColor.s},${a.hairColor.b}`,
    a.shirt,
    `${a.shirtColor.h},${a.shirtColor.s},${a.shirtColor.b}`,
    a.pants,
    `${a.pantsColor.h},${a.pantsColor.s},${a.pantsColor.b}`,
    a.hat,
  ].join('|');
}
