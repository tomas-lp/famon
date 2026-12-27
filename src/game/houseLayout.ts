import type { ActivityCategory, Direction, GridPos, HouseMember } from '../types/famon';

export const GRID_SIZE = 12;
export const TILE_W = 52;
export const TILE_H = 26;
export const WALL_HEIGHT = 112;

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
  depthOffset?: number;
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
 * Empty room — no furniture yet. Items will be added incrementally.
 */
export const FURNITURE: FurnitureItem[] = [];

/**
 * Evenly spaced standing spots across the empty 12x12 floor so 10+ friends
 * never overlap while we keep the room bare.
 */
export const SEAT_SLOTS: SeatSlot[] = [
  { id: 'spot_1', pos: { x: 5, y: 5 }, facing: 'se', pose: 'stand', primary: ['coding', 'gaming', 'music', 'meeting', 'studying', 'eating', 'chill', 'afk'], priority: 1 },
  { id: 'spot_2', pos: { x: 6, y: 5 }, facing: 'sw', pose: 'stand', primary: ['coding', 'gaming', 'music', 'meeting', 'studying', 'eating', 'chill', 'afk'], priority: 1 },
  { id: 'spot_3', pos: { x: 5, y: 6 }, facing: 'ne', pose: 'stand', primary: ['coding', 'gaming', 'music', 'meeting', 'studying', 'eating', 'chill', 'afk'], priority: 1 },
  { id: 'spot_4', pos: { x: 6, y: 6 }, facing: 'nw', pose: 'stand', primary: ['coding', 'gaming', 'music', 'meeting', 'studying', 'eating', 'chill', 'afk'], priority: 1 },
  { id: 'spot_5', pos: { x: 4, y: 4 }, facing: 'se', pose: 'stand', primary: ['coding', 'gaming', 'music', 'meeting', 'studying', 'eating', 'chill', 'afk'], priority: 2 },
  { id: 'spot_6', pos: { x: 7, y: 4 }, facing: 'sw', pose: 'stand', primary: ['coding', 'gaming', 'music', 'meeting', 'studying', 'eating', 'chill', 'afk'], priority: 2 },
  { id: 'spot_7', pos: { x: 4, y: 7 }, facing: 'ne', pose: 'stand', primary: ['coding', 'gaming', 'music', 'meeting', 'studying', 'eating', 'chill', 'afk'], priority: 2 },
  { id: 'spot_8', pos: { x: 7, y: 7 }, facing: 'nw', pose: 'stand', primary: ['coding', 'gaming', 'music', 'meeting', 'studying', 'eating', 'chill', 'afk'], priority: 2 },
  { id: 'spot_9', pos: { x: 3, y: 5 }, facing: 'se', pose: 'stand', primary: ['coding', 'gaming', 'music', 'meeting', 'studying', 'eating', 'chill', 'afk'], priority: 3 },
  { id: 'spot_10', pos: { x: 8, y: 5 }, facing: 'sw', pose: 'stand', primary: ['coding', 'gaming', 'music', 'meeting', 'studying', 'eating', 'chill', 'afk'], priority: 3 },
  { id: 'spot_11', pos: { x: 5, y: 3 }, facing: 'se', pose: 'stand', primary: ['coding', 'gaming', 'music', 'meeting', 'studying', 'eating', 'chill', 'afk'], priority: 3 },
  { id: 'spot_12', pos: { x: 5, y: 8 }, facing: 'ne', pose: 'stand', primary: ['coding', 'gaming', 'music', 'meeting', 'studying', 'eating', 'chill', 'afk'], priority: 3 },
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

export function gridToIso(gx: number, gy: number): { x: number; y: number } {
  return {
    x: (gx - gy) * (TILE_W / 2),
    y: (gx + gy) * (TILE_H / 2),
  };
}

export function isoToGrid(sx: number, sy: number): GridPos {
  const gx = (sx / (TILE_W / 2) + sy / (TILE_H / 2)) / 2;
  const gy = (sy / (TILE_H / 2) - sx / (TILE_W / 2)) / 2;
  return { x: Math.floor(gx), y: Math.floor(gy) };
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
