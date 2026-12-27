import type { ActivityCategory, Direction, GridPos, HouseMember } from '../types/famon';

/**
 * 16-bit Stardew Valley style top-down 3/4 oblique room grid.
 * Native pixel space: each tile is 16x16 logical pixels, scaled cleanly with nearest-neighbor.
 */
export const GRID_COLS = 14;
export const GRID_ROWS = 9;
export const TILE_PX = 16;
export const WALL_ROWS = 3; // 48px tall back wall in 3/4 perspective
export const FRAME_PX = 8; // outer wooden beam border

export const ROOM_NATIVE_W = GRID_COLS * TILE_PX + FRAME_PX * 2; // 240px
export const ROOM_NATIVE_H = (GRID_ROWS + WALL_ROWS) * TILE_PX + FRAME_PX * 2; // 208px

export type FurnitureKind =
  | 'lan_rug'
  | 'lan_desk'
  | 'lan_chair'
  | 'lan_switch';

export interface FurnitureItem {
  id: string;
  kind: FurnitureKind;
  x: number;
  y: number;
  w?: number;
  h?: number;
  facing?: Direction;
  walkable?: boolean;
  floorLayer?: boolean;
}

export type SeatPose = 'sit' | 'typing' | 'gaming' | 'music' | 'sleep' | 'eat' | 'stand';

export interface SeatSlot {
  id: string;
  pos: GridPos;
  facing: Direction;
  pose: SeatPose;
  primary: ActivityCategory[];
  priority: number;
}

/**
 * LAN Party zone (left side, x = 1..6, y = 1..5):
 * Two 5-PC wooden LAN tables + 10 gaming chairs + woven rug + LAN switch hub.
 * Supports up to 10 friends gaming simultaneously!
 */
export const FURNITURE: FurnitureItem[] = [
  // Woven rug beneath the entire LAN party area
  { id: 'lan_rug', kind: 'lan_rug', x: 1, y: 1, w: 6, h: 5, walkable: true, floorLayer: true },

  // Top LAN table (5 PCs) + network switch hub on the right end
  { id: 'lan_desk_top', kind: 'lan_desk', x: 1, y: 1, w: 5, h: 1 },
  { id: 'lan_switch', kind: 'lan_switch', x: 6, y: 1, w: 1, h: 1 },

  // 5 gaming chairs for top table
  { id: 'lan_chair_1', kind: 'lan_chair', x: 1, y: 2, facing: 'up', walkable: true },
  { id: 'lan_chair_2', kind: 'lan_chair', x: 2, y: 2, facing: 'up', walkable: true },
  { id: 'lan_chair_3', kind: 'lan_chair', x: 3, y: 2, facing: 'up', walkable: true },
  { id: 'lan_chair_4', kind: 'lan_chair', x: 4, y: 2, facing: 'up', walkable: true },
  { id: 'lan_chair_5', kind: 'lan_chair', x: 5, y: 2, facing: 'up', walkable: true },

  // Bottom LAN table (5 PCs)
  { id: 'lan_desk_bot', kind: 'lan_desk', x: 1, y: 4, w: 5, h: 1 },

  // 5 gaming chairs for bottom table
  { id: 'lan_chair_6', kind: 'lan_chair', x: 1, y: 5, facing: 'up', walkable: true },
  { id: 'lan_chair_7', kind: 'lan_chair', x: 2, y: 5, facing: 'up', walkable: true },
  { id: 'lan_chair_8', kind: 'lan_chair', x: 3, y: 5, facing: 'up', walkable: true },
  { id: 'lan_chair_9', kind: 'lan_chair', x: 4, y: 5, facing: 'up', walkable: true },
  { id: 'lan_chair_10', kind: 'lan_chair', x: 5, y: 5, facing: 'up', walkable: true },
];

const OTHER_ACTIVITIES: ActivityCategory[] = [
  'music',
  'meeting',
  'studying',
  'eating',
  'chill',
  'afk',
];

/**
 * 10 dedicated LAN Party PC seats (used for both 'gaming' and 'coding')
 * + 10 open floor spots on the right side for other activities.
 */
export const SEAT_SLOTS: SeatSlot[] = [
  // 10 LAN Party PC seats (prioritized for 'gaming' and 'coding')
  { id: 'lan_1', pos: { x: 3, y: 2 }, facing: 'up', pose: 'gaming', primary: ['gaming', 'coding'], priority: 1 },
  { id: 'lan_2', pos: { x: 2, y: 2 }, facing: 'up', pose: 'gaming', primary: ['gaming', 'coding'], priority: 1 },
  { id: 'lan_3', pos: { x: 4, y: 2 }, facing: 'up', pose: 'gaming', primary: ['gaming', 'coding'], priority: 1 },
  { id: 'lan_4', pos: { x: 1, y: 2 }, facing: 'up', pose: 'gaming', primary: ['gaming', 'coding'], priority: 1 },
  { id: 'lan_5', pos: { x: 5, y: 2 }, facing: 'up', pose: 'gaming', primary: ['gaming', 'coding'], priority: 1 },
  { id: 'lan_6', pos: { x: 3, y: 5 }, facing: 'up', pose: 'gaming', primary: ['gaming', 'coding'], priority: 2 },
  { id: 'lan_7', pos: { x: 2, y: 5 }, facing: 'up', pose: 'gaming', primary: ['gaming', 'coding'], priority: 2 },
  { id: 'lan_8', pos: { x: 4, y: 5 }, facing: 'up', pose: 'gaming', primary: ['gaming', 'coding'], priority: 2 },
  { id: 'lan_9', pos: { x: 1, y: 5 }, facing: 'up', pose: 'gaming', primary: ['gaming', 'coding'], priority: 2 },
  { id: 'lan_10', pos: { x: 5, y: 5 }, facing: 'up', pose: 'gaming', primary: ['gaming', 'coding'], priority: 2 },

  // General room standing spots on the right half (until we add more activity zones)
  { id: 'spot_1', pos: { x: 9, y: 4 }, facing: 'down', pose: 'stand', primary: OTHER_ACTIVITIES, priority: 1 },
  { id: 'spot_2', pos: { x: 11, y: 4 }, facing: 'down', pose: 'stand', primary: OTHER_ACTIVITIES, priority: 1 },
  { id: 'spot_3', pos: { x: 10, y: 5 }, facing: 'down', pose: 'stand', primary: OTHER_ACTIVITIES, priority: 1 },
  { id: 'spot_4', pos: { x: 8, y: 5 }, facing: 'down', pose: 'stand', primary: OTHER_ACTIVITIES, priority: 1 },
  { id: 'spot_5', pos: { x: 12, y: 5 }, facing: 'left', pose: 'stand', primary: OTHER_ACTIVITIES, priority: 2 },
  { id: 'spot_6', pos: { x: 9, y: 2 }, facing: 'down', pose: 'stand', primary: OTHER_ACTIVITIES, priority: 2 },
  { id: 'spot_7', pos: { x: 11, y: 2 }, facing: 'down', pose: 'stand', primary: OTHER_ACTIVITIES, priority: 2 },
  { id: 'spot_8', pos: { x: 8, y: 7 }, facing: 'up', pose: 'stand', primary: OTHER_ACTIVITIES, priority: 2 },
  { id: 'spot_9', pos: { x: 10, y: 7 }, facing: 'up', pose: 'stand', primary: OTHER_ACTIVITIES, priority: 3 },
  { id: 'spot_10', pos: { x: 12, y: 7 }, facing: 'left', pose: 'stand', primary: OTHER_ACTIVITIES, priority: 3 },
];

export function buildBlockedSet(): Set<string> {
  const blocked = new Set<string>();
  for (const item of FURNITURE) {
    if (item.walkable) continue;
    const w = item.w ?? 1;
    const h = item.h ?? 1;
    for (let dx = 0; dx < w; dx++) {
      for (let dy = 0; dy < h; dy++) {
        blocked.add(`${item.x + dx},${item.y + dy}`);
      }
    }
  }
  return blocked;
}

/**
 * Convert tile coordinates (gx, gy) to native pixel center-bottom (feet position) inside the room.
 */
export function gridToWorld(gx: number, gy: number): { x: number; y: number } {
  return {
    x: FRAME_PX + (gx + 0.5) * TILE_PX,
    y: FRAME_PX + (WALL_ROWS + gy + 0.85) * TILE_PX,
  };
}

/**
 * Convert tile top-left coordinates (gx, gy) to native pixel top-left inside the room.
 */
export function gridToTopLeft(gx: number, gy: number): { x: number; y: number } {
  return {
    x: FRAME_PX + gx * TILE_PX,
    y: FRAME_PX + (WALL_ROWS + gy) * TILE_PX,
  };
}

/**
 * Convert native pixel coordinates inside the room to tile coordinates.
 */
export function worldToGrid(wx: number, wy: number): GridPos {
  const gx = Math.floor((wx - FRAME_PX) / TILE_PX);
  const gy = Math.floor((wy - FRAME_PX - WALL_ROWS * TILE_PX) / TILE_PX);
  return { x: gx, y: gy };
}

export function assignSeats(members: HouseMember[]): Map<string, SeatSlot> {
  const assignments = new Map<string, SeatSlot>();
  const used = new Set<string>();
  const sorted = [...members].sort((a, b) => a.id.localeCompare(b.id));

  // Pass 1: keep valid existing seat if it still matches the member's activity
  for (const m of sorted) {
    if (!m.online) continue;
    if (m.seatId) {
      const existing = SEAT_SLOTS.find((s) => s.id === m.seatId);
      if (existing && !used.has(existing.id) && existing.primary.includes(m.activity)) {
        assignments.set(m.id, existing);
        used.add(existing.id);
      }
    }
  }

  // Pass 2: assign best free seat matching activity
  for (const m of sorted) {
    if (!m.online || assignments.has(m.id)) continue;
    const preferred = SEAT_SLOTS.filter((s) => !used.has(s.id) && s.primary.includes(m.activity))
      .sort((a, b) => a.priority - b.priority);
    const chosen = preferred[0] ?? SEAT_SLOTS.find((s) => !used.has(s.id));
    if (chosen) {
      assignments.set(m.id, chosen);
      used.add(chosen.id);
    }
  }

  return assignments;
}
