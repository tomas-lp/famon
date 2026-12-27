export type ActivityCategory =
  | 'coding'
  | 'gaming'
  | 'music'
  | 'meeting'
  | 'studying'
  | 'eating'
  | 'chill'
  | 'afk';

export type HairStyle = 'spiky' | 'short' | 'curly' | 'long' | 'bob' | 'beanie';
export type Accessory = 'none' | 'headphones' | 'glasses' | 'cap' | 'catears';
export type Direction = 'down' | 'up' | 'left' | 'right';

export interface AvatarConfig {
  skin: string;
  hairColor: string;
  hairStyle: HairStyle;
  shirt: string;
  pants: string;
  shoes: string;
  accessory: Accessory;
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

export const DEFAULT_AVATAR: AvatarConfig = {
  skin: '#f1c27d',
  hairColor: '#cbd5e1',
  hairStyle: 'spiky',
  shirt: '#ef4444',
  pants: '#1e293b',
  shoes: '#334155',
  accessory: 'headphones',
};

export const SKIN_PALETTE = ['#fce5cd', '#f1c27d', '#e0ac69', '#c68642', '#8d5524', '#5c3818'];
export const HAIR_PALETTE = [
  '#1e293b',
  '#451a03',
  '#7c2d12',
  '#ca8a04',
  '#cbd5e1',
  '#ec4899',
  '#06b6d4',
  '#a855f7',
];
export const CLOTHING_PALETTE = [
  '#ef4444',
  '#f97316',
  '#eab308',
  '#22c55e',
  '#06b6d4',
  '#3b82f6',
  '#6366f1',
  '#a855f7',
  '#ec4899',
  '#f8fafc',
  '#475569',
  '#1e293b',
];
