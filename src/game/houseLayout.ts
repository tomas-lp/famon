import type { ActivityCategory, Direction, GridPos, HouseMember } from '../types/famon';

/**
 * 16-bit Stardew Valley style 4-room cozy house grid (18x12 walkable/furnished tiles).
 * Rooms:
 *  - Top-Left  (x 0..9,  y 0..5): Sala PC / Trabajo & Gaming (10 PCs)
 *  - Top-Right (x 11..17, y 0..5): Dormitorio (4 camas)
 *  - Bot-Left  (x 0..8,  y 7..11): Comedor (mesa grande + 10 sillas)
 *  - Bot-Right (x 10..17, y 7..11): Sala de Estar (6 puffs + mesita)
 */
export const GRID_COLS = 18;
export const GRID_ROWS = 12;
export const TILE_PX = 16;
export const WALL_ROWS = 2; // 32px back wall in 3/4 oblique view
export const FRAME_PX = 8; // outer rustic timber beam

export const ROOM_NATIVE_W = GRID_COLS * TILE_PX + FRAME_PX * 2; // 304px
export const ROOM_NATIVE_H = (GRID_ROWS + WALL_ROWS) * TILE_PX + FRAME_PX * 2; // 240px

export type FurnitureKind =
  | 'wall_h'
  | 'wall_v'
  | 'lan_rug'
  | 'lan_desk'
  | 'lan_chair'
  | 'lan_switch'
  | 'bedroom_rug'
  | 'bed_frame'
  | 'bed_quilt'
  | 'nightstand'
  | 'dining_rug'
  | 'dining_table'
  | 'dining_chair'
  | 'sideboard'
  | 'lounge_rug'
  | 'coffee_table'
  | 'puff'
  | 'plant'
  | 'bookshelf';

export interface FurnitureItem {
  id: string;
  kind: FurnitureKind;
  x: number;
  y: number;
  w?: number;
  h?: number;
  facing?: Direction;
  variant?: number; // color / style variant (e.g. bed quilts, puff colors)
  walkable?: boolean;
  floorLayer?: boolean;
  /** Depth bias in tile rows so blankets can overlay sleepers and chairs sit behind seated avatars */
  depthBias?: number;
}

export type SeatPose = 'sit' | 'typing' | 'gaming' | 'music' | 'sleep' | 'bed_sleep' | 'eat' | 'stand';

export interface SeatSlot {
  id: string;
  zone: 'pc' | 'bedroom' | 'dining' | 'lounge';
  pos: GridPos;
  facing: Direction;
  pose: SeatPose;
  primary: ActivityCategory[];
  /** Optional priority override per activity (lower = preferred first) */
  priorityByActivity?: Partial<Record<ActivityCategory, number>>;
  /** Native pixel offset applied when seated so characters tuck right up to tables */
  seatOffset?: { x: number; y: number };
  priority: number;
}

export const FURNITURE: FurnitureItem[] = [
  // ── INTERIOR PARTITION WALLS (separate the 4 rooms with wide 2-tile archways) ──
  // Vertical wall between Sala PC (left) and Dormitorio (right) at x=10, doorway at y=2..3
  { id: 'wall_top_a', kind: 'wall_v', x: 10, y: 0, w: 1, h: 2 },
  { id: 'wall_top_b', kind: 'wall_v', x: 10, y: 4, w: 1, h: 2 },

  // Horizontal divider wall at y=6 with left doorway (x=4..5) and right doorway (x=13..14)
  { id: 'wall_mid_l', kind: 'wall_h', x: 0, y: 6, w: 4, h: 1 },
  { id: 'wall_mid_c', kind: 'wall_h', x: 6, y: 6, w: 7, h: 1 },
  { id: 'wall_mid_r', kind: 'wall_h', x: 15, y: 6, w: 3, h: 1 },

  // Vertical wall between Comedor (left) and Sala de Estar (right) at x=9, doorway at y=8..9
  { id: 'wall_bot_a', kind: 'wall_v', x: 9, y: 7, w: 1, h: 1 },
  { id: 'wall_bot_b', kind: 'wall_v', x: 9, y: 10, w: 1, h: 2 },

  // ── 1. SALA PC / LAN PARTY — ONE DOUBLE-WIDE FACE-TO-FACE TABLE (x 0..9, y 0..5) ──
  { id: 'lan_rug', kind: 'lan_rug', x: 1, y: 1, w: 6, h: 4, walkable: true, floorLayer: true },
  { id: 'pc_plant', kind: 'plant', x: 8, y: 0, w: 1, h: 1 },
  { id: 'pc_shelf', kind: 'bookshelf', x: 9, y: 0, w: 1, h: 1 },

  // Top row: 5 gaming chairs facing DOWN (tucked snugly toward the table)
  { id: 'lan_chair_1', kind: 'lan_chair', x: 1, y: 1, facing: 'down', walkable: true, depthBias: -0.15 },
  { id: 'lan_chair_2', kind: 'lan_chair', x: 2, y: 1, facing: 'down', walkable: true, depthBias: -0.15 },
  { id: 'lan_chair_3', kind: 'lan_chair', x: 3, y: 1, facing: 'down', walkable: true, depthBias: -0.15 },
  { id: 'lan_chair_4', kind: 'lan_chair', x: 4, y: 1, facing: 'down', walkable: true, depthBias: -0.15 },
  { id: 'lan_chair_5', kind: 'lan_chair', x: 5, y: 1, facing: 'down', walkable: true, depthBias: -0.15 },

  // Single big face-to-face LAN table (5x2 tiles) with 10 back-to-back PCs + switch hub at the end
  { id: 'lan_desk_main', kind: 'lan_desk', x: 1, y: 2, w: 5, h: 2 },
  { id: 'lan_switch', kind: 'lan_switch', x: 6, y: 2, w: 1, h: 1 },

  // Bottom row: 5 gaming chairs facing UP (tucked snugly toward the table)
  { id: 'lan_chair_6', kind: 'lan_chair', x: 1, y: 4, facing: 'up', walkable: true, depthBias: -0.15 },
  { id: 'lan_chair_7', kind: 'lan_chair', x: 2, y: 4, facing: 'up', walkable: true, depthBias: -0.15 },
  { id: 'lan_chair_8', kind: 'lan_chair', x: 3, y: 4, facing: 'up', walkable: true, depthBias: -0.15 },
  { id: 'lan_chair_9', kind: 'lan_chair', x: 4, y: 4, facing: 'up', walkable: true, depthBias: -0.15 },
  { id: 'lan_chair_10', kind: 'lan_chair', x: 5, y: 4, facing: 'up', walkable: true, depthBias: -0.15 },

  // ── 2. DORMITORIO — 4 CAMAS (x 11..17, y 0..5) ──
  { id: 'bedroom_rug_top', kind: 'bedroom_rug', x: 11, y: 0, w: 7, h: 2, walkable: true, floorLayer: true },
  { id: 'bedroom_rug_bot', kind: 'bedroom_rug', x: 11, y: 3, w: 7, h: 2, walkable: true, floorLayer: true },

  // Bed 1 (top-left)
  { id: 'ns_1', kind: 'nightstand', x: 11, y: 0, w: 1, h: 1 },
  { id: 'bed_1_frame', kind: 'bed_frame', x: 12, y: 0, w: 1, h: 2, variant: 0, walkable: true, depthBias: -0.25 },
  { id: 'bed_1_quilt', kind: 'bed_quilt', x: 12, y: 0, w: 1, h: 2, variant: 0, walkable: true, depthBias: 0.25 },

  // Bed 2 (top-right)
  { id: 'bed_2_frame', kind: 'bed_frame', x: 15, y: 0, w: 1, h: 2, variant: 1, walkable: true, depthBias: -0.25 },
  { id: 'bed_2_quilt', kind: 'bed_quilt', x: 15, y: 0, w: 1, h: 2, variant: 1, walkable: true, depthBias: 0.25 },
  { id: 'ns_2', kind: 'nightstand', x: 16, y: 0, w: 1, h: 1 },

  // Bed 3 (bottom-left)
  { id: 'ns_3', kind: 'nightstand', x: 11, y: 3, w: 1, h: 1 },
  { id: 'bed_3_frame', kind: 'bed_frame', x: 12, y: 3, w: 1, h: 2, variant: 2, walkable: true, depthBias: -0.25 },
  { id: 'bed_3_quilt', kind: 'bed_quilt', x: 12, y: 3, w: 1, h: 2, variant: 2, walkable: true, depthBias: 0.25 },

  // Bed 4 (bottom-right)
  { id: 'bed_4_frame', kind: 'bed_frame', x: 15, y: 3, w: 1, h: 2, variant: 3, walkable: true, depthBias: -0.25 },
  { id: 'bed_4_quilt', kind: 'bed_quilt', x: 15, y: 3, w: 1, h: 2, variant: 3, walkable: true, depthBias: 0.25 },
  { id: 'ns_4', kind: 'nightstand', x: 16, y: 3, w: 1, h: 1 },

  // ── 3. COMEDOR — MESA GRANDE & 10 SILLAS (x 0..8, y 7..11) ──
  { id: 'dining_rug', kind: 'dining_rug', x: 1, y: 7, w: 6, h: 4, walkable: true, floorLayer: true },
  { id: 'dining_sideboard', kind: 'sideboard', x: 0, y: 7, w: 1, h: 2 },
  { id: 'dining_plant', kind: 'plant', x: 8, y: 7, w: 1, h: 1 },

  // Large 4x2 wooden dining table
  { id: 'dining_table', kind: 'dining_table', x: 2, y: 8, w: 4, h: 2 },

  // 4 top chairs (facing down)
  { id: 'dchair_1', kind: 'dining_chair', x: 2, y: 7, facing: 'down', walkable: true, depthBias: -0.15 },
  { id: 'dchair_2', kind: 'dining_chair', x: 3, y: 7, facing: 'down', walkable: true, depthBias: -0.15 },
  { id: 'dchair_3', kind: 'dining_chair', x: 4, y: 7, facing: 'down', walkable: true, depthBias: -0.15 },
  { id: 'dchair_4', kind: 'dining_chair', x: 5, y: 7, facing: 'down', walkable: true, depthBias: -0.15 },

  // 4 bottom chairs (facing up)
  { id: 'dchair_5', kind: 'dining_chair', x: 2, y: 10, facing: 'up', walkable: true, depthBias: -0.15 },
  { id: 'dchair_6', kind: 'dining_chair', x: 3, y: 10, facing: 'up', walkable: true, depthBias: -0.15 },
  { id: 'dchair_7', kind: 'dining_chair', x: 4, y: 10, facing: 'up', walkable: true, depthBias: -0.15 },
  { id: 'dchair_8', kind: 'dining_chair', x: 5, y: 10, facing: 'up', walkable: true, depthBias: -0.15 },

  // 2 end chairs (left & right)
  { id: 'dchair_9', kind: 'dining_chair', x: 1, y: 8, facing: 'right', walkable: true, depthBias: -0.15 },
  { id: 'dchair_10', kind: 'dining_chair', x: 6, y: 8, facing: 'left', walkable: true, depthBias: -0.15 },

  // ── 4. SALA DE ESTAR CON PUFFS (x 10..17, y 7..11) ──
  { id: 'lounge_rug', kind: 'lounge_rug', x: 11, y: 8, w: 6, h: 3, walkable: true, floorLayer: true },
  { id: 'lounge_shelf', kind: 'bookshelf', x: 10, y: 7, w: 1, h: 1 },
  { id: 'lounge_plant', kind: 'plant', x: 17, y: 7, w: 1, h: 1 },
  { id: 'lounge_table', kind: 'coffee_table', x: 13, y: 9, w: 2, h: 1 },

  // 6 colorful cozy beanbag puffs
  { id: 'puff_1', kind: 'puff', x: 11, y: 8, facing: 'right', variant: 0, walkable: true, depthBias: -0.15 },
  { id: 'puff_2', kind: 'puff', x: 13, y: 8, facing: 'down', variant: 1, walkable: true, depthBias: -0.15 },
  { id: 'puff_3', kind: 'puff', x: 15, y: 8, facing: 'down', variant: 2, walkable: true, depthBias: -0.15 },
  { id: 'puff_4', kind: 'puff', x: 16, y: 9, facing: 'left', variant: 3, walkable: true, depthBias: -0.15 },
  { id: 'puff_5', kind: 'puff', x: 12, y: 10, facing: 'up', variant: 4, walkable: true, depthBias: -0.15 },
  { id: 'puff_6', kind: 'puff', x: 15, y: 10, facing: 'up', variant: 5, walkable: true, depthBias: -0.15 },
];

const PC_ACTIVITIES: ActivityCategory[] = ['gaming', 'coding', 'meeting', 'studying'];

export const SEAT_SLOTS: SeatSlot[] = [
  // 10 Face-to-Face LAN PC seats — staggered across top & bottom sides, tucked right up to the table
  { id: 'lan_1', zone: 'pc', pos: { x: 2, y: 1 }, facing: 'down', pose: 'gaming', primary: PC_ACTIVITIES, seatOffset: { x: 0, y: 5 }, priority: 1 },
  { id: 'lan_2', zone: 'pc', pos: { x: 4, y: 4 }, facing: 'up', pose: 'gaming', primary: PC_ACTIVITIES, seatOffset: { x: 0, y: -5 }, priority: 1 },
  { id: 'lan_3', zone: 'pc', pos: { x: 4, y: 1 }, facing: 'down', pose: 'gaming', primary: PC_ACTIVITIES, seatOffset: { x: 0, y: 5 }, priority: 1 },
  { id: 'lan_4', zone: 'pc', pos: { x: 2, y: 4 }, facing: 'up', pose: 'gaming', primary: PC_ACTIVITIES, seatOffset: { x: 0, y: -5 }, priority: 1 },
  { id: 'lan_5', zone: 'pc', pos: { x: 1, y: 1 }, facing: 'down', pose: 'gaming', primary: PC_ACTIVITIES, seatOffset: { x: 0, y: 5 }, priority: 2 },
  { id: 'lan_6', zone: 'pc', pos: { x: 5, y: 4 }, facing: 'up', pose: 'gaming', primary: PC_ACTIVITIES, seatOffset: { x: 0, y: -5 }, priority: 2 },
  { id: 'lan_7', zone: 'pc', pos: { x: 5, y: 1 }, facing: 'down', pose: 'gaming', primary: PC_ACTIVITIES, seatOffset: { x: 0, y: 5 }, priority: 2 },
  { id: 'lan_8', zone: 'pc', pos: { x: 1, y: 4 }, facing: 'up', pose: 'gaming', primary: PC_ACTIVITIES, seatOffset: { x: 0, y: -5 }, priority: 2 },
  { id: 'lan_9', zone: 'pc', pos: { x: 3, y: 1 }, facing: 'down', pose: 'gaming', primary: PC_ACTIVITIES, seatOffset: { x: 0, y: 5 }, priority: 3 },
  { id: 'lan_10', zone: 'pc', pos: { x: 3, y: 4 }, facing: 'up', pose: 'gaming', primary: PC_ACTIVITIES, seatOffset: { x: 0, y: -5 }, priority: 3 },

  // 4 Bedroom beds — first 4 AFK/sleeping friends always take these!
  { id: 'bed_1', zone: 'bedroom', pos: { x: 12, y: 1 }, facing: 'down', pose: 'bed_sleep', primary: ['afk'], priority: 1 },
  { id: 'bed_2', zone: 'bedroom', pos: { x: 15, y: 1 }, facing: 'down', pose: 'bed_sleep', primary: ['afk'], priority: 1 },
  { id: 'bed_3', zone: 'bedroom', pos: { x: 12, y: 4 }, facing: 'down', pose: 'bed_sleep', primary: ['afk'], priority: 1 },
  { id: 'bed_4', zone: 'bedroom', pos: { x: 15, y: 4 }, facing: 'down', pose: 'bed_sleep', primary: ['afk'], priority: 1 },

  // 10 Dining table chairs — tucked snugly against the oak table edges
  { id: 'eat_1', zone: 'dining', pos: { x: 2, y: 7 }, facing: 'down', pose: 'eat', primary: ['eating'], seatOffset: { x: 0, y: 5 }, priority: 1 },
  { id: 'eat_2', zone: 'dining', pos: { x: 5, y: 7 }, facing: 'down', pose: 'eat', primary: ['eating'], seatOffset: { x: 0, y: 5 }, priority: 1 },
  { id: 'eat_3', zone: 'dining', pos: { x: 3, y: 10 }, facing: 'up', pose: 'eat', primary: ['eating'], seatOffset: { x: 0, y: -5 }, priority: 1 },
  { id: 'eat_4', zone: 'dining', pos: { x: 5, y: 10 }, facing: 'up', pose: 'eat', primary: ['eating'], seatOffset: { x: 0, y: -5 }, priority: 1 },
  { id: 'eat_5', zone: 'dining', pos: { x: 1, y: 8 }, facing: 'right', pose: 'eat', primary: ['eating'], seatOffset: { x: 4, y: 1 }, priority: 2 },
  { id: 'eat_6', zone: 'dining', pos: { x: 6, y: 8 }, facing: 'left', pose: 'eat', primary: ['eating'], seatOffset: { x: -4, y: 1 }, priority: 2 },
  { id: 'eat_7', zone: 'dining', pos: { x: 4, y: 7 }, facing: 'down', pose: 'eat', primary: ['eating'], seatOffset: { x: 0, y: 5 }, priority: 2 },
  { id: 'eat_8', zone: 'dining', pos: { x: 2, y: 10 }, facing: 'up', pose: 'eat', primary: ['eating'], seatOffset: { x: 0, y: -5 }, priority: 2 },
  { id: 'eat_9', zone: 'dining', pos: { x: 3, y: 7 }, facing: 'down', pose: 'eat', primary: ['eating'], seatOffset: { x: 0, y: 5 }, priority: 3 },
  { id: 'eat_10', zone: 'dining', pos: { x: 4, y: 10 }, facing: 'up', pose: 'eat', primary: ['eating'], seatOffset: { x: 0, y: -5 }, priority: 3 },

  // 6 Living Room puffs — primary for 'chill', overflow (priority 2) for 'afk' #5+!
  { id: 'puff_1', zone: 'lounge', pos: { x: 11, y: 8 }, facing: 'right', pose: 'sit', primary: ['chill', 'afk'], priorityByActivity: { chill: 1, afk: 2 }, priority: 1 },
  { id: 'puff_2', zone: 'lounge', pos: { x: 15, y: 10 }, facing: 'up', pose: 'sit', primary: ['chill', 'afk'], priorityByActivity: { chill: 1, afk: 2 }, priority: 1 },
  { id: 'puff_3', zone: 'lounge', pos: { x: 16, y: 9 }, facing: 'left', pose: 'sit', primary: ['chill', 'afk'], priorityByActivity: { chill: 1, afk: 2 }, priority: 1 },
  { id: 'puff_4', zone: 'lounge', pos: { x: 12, y: 10 }, facing: 'up', pose: 'sit', primary: ['chill', 'afk'], priorityByActivity: { chill: 1, afk: 2 }, priority: 1 },
  { id: 'puff_5', zone: 'lounge', pos: { x: 13, y: 8 }, facing: 'down', pose: 'sit', primary: ['chill', 'afk'], priorityByActivity: { chill: 1, afk: 2 }, priority: 1 },
  { id: 'puff_6', zone: 'lounge', pos: { x: 15, y: 8 }, facing: 'down', pose: 'sit', primary: ['chill', 'afk'], priorityByActivity: { chill: 1, afk: 2 }, priority: 1 },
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

function slotPriorityFor(slot: SeatSlot, activity: ActivityCategory): number {
  return slot.priorityByActivity?.[activity] ?? slot.priority;
}

const DOORWAY_TILES = new Set([
  '10,2',
  '10,3',
  '4,6',
  '5,6',
  '13,6',
  '14,6',
  '9,8',
  '9,9',
]);

function inferZoneForTile(x: number, y: number): SeatSlot['zone'] {
  if (y <= 5) return x <= 9 ? 'pc' : 'bedroom';
  return x <= 8 ? 'dining' : 'lounge';
}

function buildOverflowStandSlots(): SeatSlot[] {
  const blocked = buildBlockedSet();
  const seatTiles = new Set(SEAT_SLOTS.map((s) => `${s.pos.x},${s.pos.y}`));
  const primaryFloor: GridPos[] = [];
  const doorwayFloor: GridPos[] = [];

  for (let y = 0; y < GRID_ROWS; y++) {
    for (let x = 0; x < GRID_COLS; x++) {
      const k = `${x},${y}`;
      if (blocked.has(k) || seatTiles.has(k)) continue;
      if (DOORWAY_TILES.has(k)) {
        doorwayFloor.push({ x, y });
      } else {
        primaryFloor.push({ x, y });
      }
    }
  }

  const zoneOrder: Record<SeatSlot['zone'], number> = {
    lounge: 0,
    pc: 1,
    dining: 2,
    bedroom: 3,
  };
  primaryFloor.sort((a, b) => {
    const za = zoneOrder[inferZoneForTile(a.x, a.y)];
    const zb = zoneOrder[inferZoneForTile(b.x, b.y)];
    if (za !== zb) return za - zb;
    if (a.y !== b.y) return a.y - b.y;
    return a.x - b.x;
  });

  return [...primaryFloor, ...doorwayFloor].map((pos, idx) => ({
    id: `stand_${idx + 1}`,
    zone: inferZoneForTile(pos.x, pos.y),
    pos,
    facing: 'down',
    pose: 'stand',
    primary: [],
    priority: 100 + idx,
  }));
}

export const OVERFLOW_STAND_SLOTS: SeatSlot[] = buildOverflowStandSlots();

const NON_AFK_OVERFLOW_ZONE_ORDER: Record<SeatSlot['zone'], number> = {
  lounge: 0,
  dining: 1,
  pc: 2,
  bedroom: 3,
};

const AFK_OVERFLOW_ZONE_ORDER: Record<SeatSlot['zone'], number> = {
  bedroom: 0,
  lounge: 1,
  dining: 2,
  pc: 3,
};

/**
 * Assigns each online member to a seat matching their activity:
 * - 'music' is a secondary activity: keeps the member's current seat without moving them
 *   (or falls back to a lounge puff if they just joined).
 * - 'afk' sorts by `since` ascending so the first 4 AFK members claim the 4 bedroom beds
 *   and any additional AFK members sleep on the living room puffs.
 * - 'gaming', 'coding', 'meeting', 'studying' go to the PC room.
 * - 'eating' goes to the big dining table.
 * - 'chill' goes to the living room puffs.
 * - When all primary seats (or all 30 seats) are full, overflow members receive distinct
 *   secondary seats (never forcing non-AFK users into beds) or walkable standing floor spots
 *   so nobody ever stacks invisibly on top of another avatar.
 */
export function assignSeats(
  members: HouseMember[],
  currentSeats?: ReadonlyMap<string, string>,
): Map<string, SeatSlot> {
  const assignments = new Map<string, SeatSlot>();
  const used = new Set<string>();

  // Deduplicate online members by id defensively
  const onlineById = new Map<string, HouseMember>();
  for (const m of members) {
    if (m.online) onlineById.set(m.id, m);
  }
  const online = Array.from(onlineById.values());

  // Order members deterministically; for 'afk', earliest `since` gets first pick of beds
  const sorted = [...online].sort((a, b) => {
    if (a.activity === 'afk' && b.activity === 'afk' && a.since !== b.since) {
      return a.since - b.since;
    }
    return a.id.localeCompare(b.id);
  });

  // Pass 1: keep valid existing seat
  // - If activity === 'music', keep ANY existing real seat (music never moves you!)
  // - Otherwise keep existing seat if it matches the activity's highest-available zone
  for (const m of sorted) {
    const prevSeatId = currentSeats?.get(m.id) ?? m.seatId;
    if (!prevSeatId) continue;
    const existing = SEAT_SLOTS.find((s) => s.id === prevSeatId);
    if (!existing || used.has(existing.id)) continue;

    if (m.activity === 'music') {
      assignments.set(m.id, existing);
      used.add(existing.id);
    } else if (existing.primary.includes(m.activity)) {
      // For AFK members on a puff, only keep the puff if no bed is free; otherwise let pass 2 upgrade them
      if (m.activity === 'afk' && existing.zone !== 'bedroom') continue;
      assignments.set(m.id, existing);
      used.add(existing.id);
    }
  }

  // Pass 2: assign best free seat for each remaining member
  // Process 'afk' members first (ordered by `since`) so the first 4 always get the 4 beds!
  const remaining = sorted
    .filter((m) => !assignments.has(m.id))
    .sort((a, b) => {
      const aAfk = a.activity === 'afk' ? 0 : 1;
      const bAfk = b.activity === 'afk' ? 0 : 1;
      if (aAfk !== bAfk) return aAfk - bAfk;
      if (a.activity === 'afk' && b.activity === 'afk' && a.since !== b.since) {
        return a.since - b.since;
      }
      return a.id.localeCompare(b.id);
    });

  for (const m of remaining) {
    const effectiveActivity: ActivityCategory = m.activity === 'music' ? 'chill' : m.activity;
    const preferred = SEAT_SLOTS.filter(
      (s) => !used.has(s.id) && s.primary.includes(effectiveActivity),
    ).sort((a, b) => slotPriorityFor(a, effectiveActivity) - slotPriorityFor(b, effectiveActivity));

    let chosen: SeatSlot | undefined = preferred[0];

    if (!chosen) {
      const zoneOrder =
        m.activity === 'afk' ? AFK_OVERFLOW_ZONE_ORDER : NON_AFK_OVERFLOW_ZONE_ORDER;
      const secondarySeats = SEAT_SLOTS.filter(
        (s) => !used.has(s.id) && (m.activity === 'afk' || s.zone !== 'bedroom'),
      ).sort((a, b) => {
        const zDiff = zoneOrder[a.zone] - zoneOrder[b.zone];
        if (zDiff !== 0) return zDiff;
        return a.priority - b.priority;
      });
      chosen = secondarySeats[0];
    }

    if (!chosen) {
      // Keep existing overflow stand spot if still free so standing avatars don't jitter across syncs
      const prevSeatId = currentSeats?.get(m.id) ?? m.seatId;
      const prevStand = prevSeatId
        ? OVERFLOW_STAND_SLOTS.find((s) => s.id === prevSeatId && !used.has(s.id))
        : undefined;
      chosen = prevStand ?? OVERFLOW_STAND_SLOTS.find((s) => !used.has(s.id));
    }

    if (chosen) {
      assignments.set(m.id, chosen);
      used.add(chosen.id);
    }
  }

  return assignments;
}
