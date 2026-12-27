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
export type Direction = 'se' | 'sw' | 'ne' | 'nw';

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

export interface FloatingReaction {
  id: string;
  memberId: string;
  emoji: string;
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
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  wallHeight: number;
}

export const ACTIVITY_META: Record<
  ActivityCategory,
  { label: string; short: string; emoji: string; color: string; bg: string }
> = {
  coding: {
    label: 'Programando',
    short: 'Dev',
    emoji: '💻',
    color: '#00e5ff',
    bg: 'rgba(0, 229, 255, 0.14)',
  },
  gaming: {
    label: 'Jugando',
    short: 'Gaming',
    emoji: '🎮',
    color: '#a855f7',
    bg: 'rgba(168, 85, 247, 0.16)',
  },
  music: {
    label: 'Escuchando música',
    short: 'Música',
    emoji: '🎧',
    color: '#22c55e',
    bg: 'rgba(34, 197, 94, 0.15)',
  },
  meeting: {
    label: 'En reunión',
    short: 'Call',
    emoji: '🎙️',
    color: '#f59e0b',
    bg: 'rgba(245, 158, 11, 0.15)',
  },
  studying: {
    label: 'Estudiando',
    short: 'Estudio',
    emoji: '📚',
    color: '#38bdf8',
    bg: 'rgba(56, 189, 248, 0.15)',
  },
  eating: {
    label: 'Comiendo / Café',
    short: 'Café',
    emoji: '☕',
    color: '#fb923c',
    bg: 'rgba(251, 146, 60, 0.15)',
  },
  chill: {
    label: 'Chill en casa',
    short: 'Chill',
    emoji: '🛋️',
    color: '#94a3b8',
    bg: 'rgba(148, 163, 184, 0.15)',
  },
  afk: {
    label: 'AFK / Durmiendo',
    short: 'AFK',
    emoji: '💤',
    color: '#64748b',
    bg: 'rgba(100, 116, 139, 0.18)',
  },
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
