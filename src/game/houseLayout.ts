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

export type FurnitureKind = string;

export interface FurnitureItem {
  id: string;
  kind: FurnitureKind;
  x: number;
  y: number;
  w?: number;
  h?: number;
  facing?: Direction;
  walkable?: boolean;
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
 * Empty room — no interior furniture yet.
 */
export const FURNITURE: FurnitureItem[] = [];

const ALL_ACTIVITIES: ActivityCategory[] = [
  'coding',
  'gaming',
  'music',
  'meeting',
  'studying',
  'eating',
  'chill',
  'afk',
];

/**
 * Evenly spaced standing spots across the 14x9 floor so 10+ friends never overlap.
 */
export const SEAT_SLOTS: SeatSlot[] = [
  { id: 'spot_1', pos: { x: 6, y: 4 }, facing: 'down', pose: 'stand', primary: ALL_ACTIVITIES, priority: 1 },
  { id: 'spot_2', pos: { x: 8, y: 4 }, facing: 'down', pose: 'stand', primary: ALL_ACTIVITIES, priority: 1 },
  { id: 'spot_3', pos: { x: 4, y: 5 }, facing: 'down', pose: 'stand', primary: ALL_ACTIVITIES, priority: 1 },
  { id: 'spot_4', pos: { x: 10, y: 5 }, facing: 'down', pose: 'stand', primary: ALL_ACTIVITIES, priority: 1 },
  { id: 'spot_5', pos: { x: 7, y: 6 }, facing: 'down', pose: 'stand', primary: ALL_ACTIVITIES, priority: 2 },
  { id: 'spot_6', pos: { x: 5, y: 3 }, facing: 'down', pose: 'stand', primary: ALL_ACTIVITIES, priority: 2 },
  { id: 'spot_7', pos: { x: 9, y: 3 }, facing: 'down', pose: 'stand', primary: ALL_ACTIVITIES, priority: 2 },
  { id: 'spot_8', pos: { x: 3, y: 4 }, facing: 'right', pose: 'stand', primary: ALL_ACTIVITIES, priority: 2 },
  { id: 'spot_9', pos: { x: 11, y: 4 }, facing: 'left', pose: 'stand', primary: ALL_ACTIVITIES, priority: 2 },
  { id: 'spot_10', pos: { x: 5, y: 7 }, facing: 'up', pose: 'stand', primary: ALL_ACTIVITIES, priority: 3 },
  { id: 'spot_11', pos: { x: 9, y: 7 }, facing: 'up', pose: 'stand', primary: ALL_ACTIVITIES, priority: 3 },
  { id: 'spot_12', pos: { x: 2, y: 6 }, facing: 'right', pose: 'stand', primary: ALL_ACTIVITIES, priority: 3 },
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

  for (const m of sorted) {
    if (!m.online) continue;
    if (m.seatId) {
      const existing = SEAT_SLOTS.find((s) => s.id === m.seatId);
      if (existing && !used.has(existing.id)) {
        assignments.set(m.id, existing);
        used.add(existing.id);
      }
    }
  }

  for (const m of sorted) {
    if (!m.online || assignments.has(m.id)) continue;
    const chosen = SEAT_SLOTS.find((s) => !used.has(s.id));
    if (chosen) {
      assignments.set(m.id, chosen);
      used.add(chosen.id);
    }
  }

  return assignments;
}
