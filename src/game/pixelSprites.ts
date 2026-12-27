import { Container, Graphics, Sprite, Texture } from 'pixi.js';
import {
  FRAME_PX,
  GRID_COLS,
  GRID_ROWS,
  ROOM_NATIVE_H,
  ROOM_NATIVE_W,
  TILE_PX,
  WALL_ROWS,
  type FurnitureItem,
  type SeatPose,
} from './houseLayout';
import { avatarCacheKey, type AvatarConfig, type Direction } from '../types/famon';
import {
  areStardewSpritesLoaded,
  renderStardewAvatarCanvas,
} from './stardewSprites';

function parseHex(hex: string): [number, number, number] {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbStr(r: number, g: number, b: number, a = 1): string {
  const cr = Math.max(0, Math.min(255, Math.round(r)));
  const cg = Math.max(0, Math.min(255, Math.round(g)));
  const cb = Math.max(0, Math.min(255, Math.round(b)));
  return a >= 1 ? `rgb(${cr},${cg},${cb})` : `rgba(${cr},${cg},${cb},${a})`;
}

function mixHex(hexA: string, hexB: string, t: number): string {
  const [r1, g1, b1] = parseHex(hexA);
  const [r2, g2, b2] = parseHex(hexB);
  return rgbStr(r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t);
}

function makePixelTexture(canvas: HTMLCanvasElement): Texture {
  const tex = Texture.from(canvas);
  tex.source.scaleMode = 'nearest';
  return tex;
}

function makeCanvas(w: number, h: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  px: (x: number, y: number, w: number, h: number, col: string) => void;
} {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  const px = (x: number, y: number, rw: number, rh: number, col: string) => {
    ctx.fillStyle = col;
    ctx.fillRect(Math.floor(x), Math.floor(y), Math.floor(rw), Math.floor(rh));
  };
  return { canvas, ctx, px };
}

/**
 * Builds the 16-bit Stardew Valley 4-room house shell (304x240 native pixels):
 *  - Top-Left  (Sala PC): warm honey-oak timber back wall + sunlit windows + honey-oak planks
 *  - Top-Right (Dormitorio): cozy cream-sage striped wallpaper + birch planks
 *  - Bot-Left  (Comedor): warm terracotta & sandstone checkered dining tiles
 *  - Bot-Right (Sala de Estar): rich walnut-amber planks
 */
export function buildRoomShell(): { container: Container; texture: Texture } {
  const { canvas, px } = makeCanvas(ROOM_NATIVE_W, ROOM_NATIVE_H);

  const innerX = FRAME_PX;
  const innerY = FRAME_PX;
  const innerW = GRID_COLS * TILE_PX;
  const wallH = WALL_ROWS * TILE_PX; // 32px
  const floorY = innerY + wallH;
  const floorH = GRID_ROWS * TILE_PX;

  // 1. Outer rustic dark-wood cabin border (8px thick with 16-bit bevel)
  px(0, 0, ROOM_NATIVE_W, ROOM_NATIVE_H, '#26140c');
  px(1, 1, ROOM_NATIVE_W - 2, ROOM_NATIVE_H - 2, '#6b3b1e');
  px(2, 2, ROOM_NATIVE_W - 4, ROOM_NATIVE_H - 4, '#9a5b2c');
  px(2, ROOM_NATIVE_H - 4, ROOM_NATIVE_W - 4, 2, '#4a2612');
  px(ROOM_NATIVE_W - 4, 2, 2, ROOM_NATIVE_H - 4, '#4a2612');
  px(FRAME_PX - 1, FRAME_PX - 1, innerW + 2, wallH + floorH + 2, '#2b160d');

  for (let x = 24; x < ROOM_NATIVE_W - 16; x += 28) {
    px(x, 1, 1, 6, '#3e2010');
    px(x + 1, 2, 1, 4, '#b8763e');
    px(x, ROOM_NATIVE_H - 7, 1, 6, '#3e2010');
  }
  for (let y = 24; y < ROOM_NATIVE_H - 16; y += 28) {
    px(1, y, 6, 1, '#3e2010');
    px(ROOM_NATIVE_W - 7, y, 6, 1, '#3e2010');
  }
  const corners = [
    [3, 3],
    [ROOM_NATIVE_W - 5, 3],
    [3, ROOM_NATIVE_H - 5],
    [ROOM_NATIVE_W - 5, ROOM_NATIVE_H - 5],
  ];
  for (const [cx, cy] of corners) {
    px(cx, cy, 2, 2, '#3d1f0e');
    px(cx, cy, 1, 1, '#d39554');
  }

  // 2. Back wall (32px tall) — split at x=10 between Sala PC and Dormitorio
  const splitTopX = innerX + 10 * TILE_PX;

  // 2a. Left back wall (Sala PC): warm vertical honey-oak planks
  const wallTones = ['#c98842', '#be7c39', '#d2934c', '#b77433'];
  for (let i = 0; i < Math.ceil((splitTopX - innerX) / 8); i++) {
    const x = innerX + i * 8;
    const w = Math.min(8, splitTopX - x);
    const tone = wallTones[i % wallTones.length];
    px(x, innerY, w, wallH, tone);
    px(x + w - 1, innerY, 1, wallH, '#7d4821');
    px(x, innerY, 1, wallH, mixHex(tone, '#f4cf8e', 0.28));
  }

  // 2b. Right back wall (Dormitorio): cozy cream & sage vertical striped wallpaper
  for (let x = splitTopX; x < innerX + innerW; x += 4) {
    const w = Math.min(4, innerX + innerW - x);
    const isStripe = Math.floor((x - splitTopX) / 4) % 2 === 0;
    px(x, innerY, w, wallH, isStripe ? '#e4dec2' : '#d5d6b2');
  }
  // Vertical timber divider cap on back wall at x=10
  px(splitTopX + 4, innerY, 8, wallH, '#5c3116');
  px(splitTopX + 5, innerY, 6, wallH, '#8a5027');
  px(splitTopX + 5, innerY, 1, wallH, '#c98842');
  px(splitTopX + 4, innerY, 1, wallH, '#2b160d');
  px(splitTopX + 11, innerY, 1, wallH, '#2b160d');

  // Crown molding & wooden baseboard along entire back wall
  px(innerX, innerY, innerW, 2, '#5e3319');
  px(innerX, innerY + 2, innerW, 1, '#a66531');
  const baseY = floorY - 7;
  px(innerX, baseY, innerW, 1, '#4b2713');
  px(innerX, baseY + 1, innerW, 1, '#a86732');
  px(innerX, baseY + 2, innerW, 4, '#7c4520');
  px(innerX, baseY + 6, innerW, 1, '#3b1e0e');

  // Cozy sunlit Stardew windows on back wall
  const drawWindow = (wx: number, wy: number) => {
    px(wx, wy, 20, 16, '#3b1e0e');
    px(wx + 1, wy + 1, 18, 14, '#9a5b2c');
    px(wx + 2, wy + 2, 16, 11, '#7dd3fc');
    px(wx + 2, wy + 2, 16, 4, '#bae6fd');
    px(wx + 2, wy + 10, 16, 3, '#65a30d'); // distant green hills
    px(wx + 4, wy + 4, 4, 2, '#ffffff'); // tiny cloud
    px(wx + 9, wy + 2, 2, 11, '#8a5027'); // vertical mullion
    px(wx + 2, wy + 7, 16, 2, '#8a5027'); // horizontal mullion
    px(wx - 1, wy + 14, 22, 2, '#b87439'); // wooden sill
    px(wx - 1, wy + 16, 22, 1, '#3b1e0e');
  };
  drawWindow(innerX + 30, innerY + 5);
  drawWindow(innerX + 102, innerY + 5);
  drawWindow(innerX + 214, innerY + 5);

  // 3. Per-Room Flooring (18x12 tiles)
  const drawPlanksRect = (
    x0: number,
    y0: number,
    w: number,
    h: number,
    tones: string[],
    seamCol: string,
    hiCol: string,
  ) => {
    const plankH = 8;
    for (let row = 0; row < Math.ceil(h / plankH); row++) {
      const y = y0 + row * plankH;
      const rh = Math.min(plankH, y0 + h - y);
      const tone = tones[row % tones.length];
      px(x0, y, w, rh, tone);
      px(x0, y, w, 1, mixHex(tone, hiCol, 0.28));
      px(x0, y + rh - 1, w, 1, seamCol);

      const offset = (row % 3) * 14 + 10;
      for (let x = x0 + offset; x < x0 + w - 3; x += 36) {
        px(x, y, 1, rh, seamCol);
        if (rh >= 6) {
          px(x - 2, y + 2, 1, 1, seamCol);
          px(x + 2, y + 5, 1, 1, seamCol);
        }
      }
      for (let g = 0; g < 3; g++) {
        const gx = x0 + ((row * 31 + g * 47) % Math.max(4, w - 6)) + 2;
        const gy = y + 2 + ((row + g) % Math.max(1, rh - 3));
        px(gx, gy, 3, 1, mixHex(tone, seamCol, 0.25));
      }
    }
  };

  // 3a. Top-Left: Sala PC (x 0..10, y 0..6) — warm honey-oak planks
  drawPlanksRect(
    innerX,
    floorY,
    11 * TILE_PX,
    7 * TILE_PX,
    ['#d99b52', '#cf8f46', '#e0a55c', '#c8863e'],
    '#995c29',
    '#f7d99c',
  );

  // 3b. Top-Right: Dormitorio (x 10..17, y 0..6) — cozy light birch planks
  drawPlanksRect(
    innerX + 10 * TILE_PX,
    floorY,
    8 * TILE_PX,
    7 * TILE_PX,
    ['#e5c690', '#dcba80', '#ebd09e', '#d6b276'],
    '#a67f48',
    '#fff4d6',
  );

  // 3c. Bottom-Left: Comedor (x 0..9, y 6..11) — warm terracotta & sandstone checkered tiles
  const dinY = floorY + 6 * TILE_PX;
  for (let gx = 0; gx < 10; gx++) {
    for (let gy = 0; gy < 6; gy++) {
      const tx = innerX + gx * TILE_PX;
      const ty = dinY + gy * TILE_PX;
      const warm = (gx + gy) % 2 === 0;
      const base = warm ? '#e6c594' : '#d29e68';
      px(tx, ty, TILE_PX, TILE_PX, base);
      px(tx, ty, TILE_PX, 1, mixHex(base, '#fff4dc', 0.35));
      px(tx, ty, 1, TILE_PX, mixHex(base, '#fff4dc', 0.22));
      px(tx, ty + TILE_PX - 1, TILE_PX, 1, '#9c6b3b');
      px(tx + TILE_PX - 1, ty, 1, TILE_PX, '#9c6b3b');
    }
  }

  // 3d. Bottom-Right: Sala de Estar (x 9..17, y 6..11) — rich warm amber-walnut planks
  drawPlanksRect(
    innerX + 9 * TILE_PX,
    dinY,
    9 * TILE_PX,
    6 * TILE_PX,
    ['#c98340', '#be7836', '#d18e4a', '#b67030'],
    '#82491d',
    '#f2c583',
  );

  // Warm wooden threshold strips inside doorways
  const drawThresholdH = (gx: number, gy: number, tiles: number) => {
    const tx = innerX + gx * TILE_PX;
    const ty = floorY + gy * TILE_PX + 4;
    px(tx, ty, tiles * TILE_PX, 8, '#9a5b2c');
    px(tx, ty, tiles * TILE_PX, 1, '#4b2713');
    px(tx, ty + 1, tiles * TILE_PX, 1, '#d99b52');
    px(tx, ty + 7, tiles * TILE_PX, 1, '#4b2713');
  };
  drawThresholdH(4, 6, 2);
  drawThresholdH(13, 6, 2);

  // Soft 3/4 ambient shadows along outer edges & back wall
  px(innerX, floorY, innerW, 3, 'rgba(38, 20, 12, 0.26)');
  px(innerX, floorY + 3, innerW, 2, 'rgba(38, 20, 12, 0.10)');
  px(innerX, floorY, 2, floorH, 'rgba(38, 20, 12, 0.20)');
  px(innerX + innerW - 2, floorY, 2, floorH, 'rgba(38, 20, 12, 0.20)');

  // Bottom entrance wooden threshold notch
  const doorW = 32;
  const doorX = Math.floor((ROOM_NATIVE_W - doorW) / 2);
  px(doorX, ROOM_NATIVE_H - FRAME_PX, doorW, FRAME_PX - 1, '#8c5025');
  px(doorX + 1, ROOM_NATIVE_H - FRAME_PX, doorW - 2, 2, '#c88642');
  px(doorX, ROOM_NATIVE_H - FRAME_PX, 1, FRAME_PX - 1, '#3b1e0e');
  px(doorX + doorW - 1, ROOM_NATIVE_H - FRAME_PX, 1, FRAME_PX - 1, '#3b1e0e');

  const texture = makePixelTexture(canvas);
  const sprite = new Sprite(texture);
  const container = new Container();

  const shadow = new Graphics();
  shadow.roundRect(3, 5, ROOM_NATIVE_W - 2, ROOM_NATIVE_H - 1, 4);
  shadow.fill({ color: 0x120a06, alpha: 0.42 });

  container.addChild(shadow, sprite);
  return { container, texture };
}

export interface FurnitureVisual {
  container: Container;
  animated?: Graphics;
  texture?: Texture;
}

const BED_PALETTES = [
  { main: '#b83b3b', light: '#de5b5b', dark: '#7c2020' }, // Crimson quilt
  { main: '#3f8249', light: '#62ab6c', dark: '#24522b' }, // Forest green quilt
  { main: '#3c67a8', light: '#608fd4', dark: '#22406e' }, // Indigo blue quilt
  { main: '#cc8f2b', light: '#ebb654', dark: '#8c5c12' }, // Mustard gold quilt
] as const;

const PUFF_PALETTES = [
  { main: '#cc4b3e', light: '#eb7467', dark: '#8a2920' }, // Terracotta
  { main: '#db9c28', light: '#f5c256', dark: '#946210' }, // Mustard
  { main: '#4f915a', light: '#76ba81', dark: '#2d5c35' }, // Sage
  { main: '#4876b0', light: '#709ed6', dark: '#2a4a73' }, // Slate blue
  { main: '#8f4d87', light: '#b874b0', dark: '#5c2b56' }, // Plum
  { main: '#2f8a84', light: '#54b3ad', dark: '#1b5753' }, // Warm teal
] as const;

/**
 * Builds 16-bit Stardew Valley style furniture sprites in native pixel space (16px per tile).
 */
export function buildFurniture(item: FurnitureItem): FurnitureVisual {
  const wTiles = item.w ?? 1;
  const hTiles = item.h ?? 1;
  const container = new Container();

  // ── INTERIOR HORIZONTAL WOODEN PARTITION WALL ──
  if (item.kind === 'wall_h') {
    const W = wTiles * TILE_PX;
    const H = TILE_PX + 6; // rises 6px above tile for crisp 3/4 wall depth
    const { canvas, px } = makeCanvas(W, H);

    // Shadow cast onto the floor below
    px(0, H - 2, W, 2, 'rgba(38, 20, 12, 0.25)');
    // Outer outline
    px(0, 0, W, H - 2, '#2b160d');
    // Top timber beam cap
    px(1, 1, W - 2, 5, '#8a5027');
    px(1, 1, W - 2, 2, '#c88642');
    px(1, 5, W - 2, 1, '#4b2713');
    // Front paneling face
    px(1, 6, W - 2, 11, '#b87439');
    for (let x = 8; x < W - 2; x += 8) {
      px(x, 6, 1, 11, '#854c22');
      px(x + 1, 6, 1, 11, '#d39554');
    }
    // Baseboard trim
    px(1, 16, W - 2, 3, '#6b3b1e');
    px(1, 16, W - 2, 1, '#9a5b2c');
    // Doorway endcaps
    px(1, 1, 2, H - 4, '#5c3116');
    px(W - 3, 1, 2, H - 4, '#5c3116');

    const texture = makePixelTexture(canvas);
    const sprite = new Sprite(texture);
    sprite.position.set(0, -6);
    container.addChild(sprite);
    return { container, texture };
  }

  // ── INTERIOR VERTICAL WOODEN PARTITION BEAM ──
  if (item.kind === 'wall_v') {
    const W = TILE_PX;
    const H = hTiles * TILE_PX;
    const { canvas, px } = makeCanvas(W, H);

    // Right-side drop shadow
    px(12, 1, 3, H - 1, 'rgba(38, 20, 12, 0.24)');
    // Centered 8px timber wall beam (x = 4..11)
    px(4, 0, 8, H, '#2b160d');
    px(5, 0, 6, H, '#8a5027');
    px(5, 0, 2, H, '#c88642');
    px(10, 0, 1, H, '#5c3116');
    // Subtle wood plank joints along vertical beam
    for (let y = 12; y < H - 4; y += 16) {
      px(5, y, 6, 1, '#5c3116');
      px(5, y + 1, 6, 1, '#b57138');
    }
    // Bottom end-cap face
    px(4, H - 4, 8, 4, '#2b160d');
    px(5, H - 3, 6, 2, '#6b3b1e');

    const texture = makePixelTexture(canvas);
    container.addChild(new Sprite(texture));
    return { container, texture };
  }

  // ── WOVEN RUGS (LAN / BEDROOM / DINING / LOUNGE) ──
  if (item.kind === 'lan_rug') {
    const W = wTiles * TILE_PX;
    const H = hTiles * TILE_PX;
    const { canvas, px } = makeCanvas(W, H);

    px(2, 1, W - 4, H - 2, '#5a1e24');
    px(3, 2, W - 6, H - 4, '#8f3138');
    px(5, 4, W - 10, H - 8, '#d9a452');
    px(6, 5, W - 12, H - 10, '#74262d');
    for (let gx = 10; gx < W - 12; gx += 12) {
      for (let gy = 9; gy < H - 11; gy += 12) {
        px(gx, gy, 2, 2, '#a33c43');
        px(gx + 1, gy + 1, 1, 1, '#c88342');
      }
    }
    for (let y = 3; y < H - 3; y += 3) {
      px(0, y, 2, 1, '#f3d8a4');
      px(W - 2, y, 2, 1, '#f3d8a4');
    }

    const texture = makePixelTexture(canvas);
    container.addChild(new Sprite(texture));
    return { container, texture };
  }

  if (item.kind === 'bedroom_rug') {
    const W = wTiles * TILE_PX;
    const H = hTiles * TILE_PX;
    const { canvas, px } = makeCanvas(W, H);

    px(4, 3, W - 8, H - 6, '#5c6b57');
    px(5, 4, W - 10, H - 8, '#93a688');
    px(7, 6, W - 14, H - 12, '#efe5c8');
    px(8, 7, W - 16, H - 14, '#7d9474');
    for (let y = 5; y < H - 5; y += 3) {
      px(2, y, 2, 1, '#efe5c8');
      px(W - 4, y, 2, 1, '#efe5c8');
    }

    const texture = makePixelTexture(canvas);
    container.addChild(new Sprite(texture));
    return { container, texture };
  }

  if (item.kind === 'dining_rug') {
    const W = wTiles * TILE_PX;
    const H = hTiles * TILE_PX;
    const { canvas, px } = makeCanvas(W, H);

    px(2, 2, W - 4, H - 4, '#6e3b1e');
    px(3, 3, W - 6, H - 6, '#c76d44');
    px(5, 5, W - 10, H - 10, '#f3deb3');
    px(6, 6, W - 12, H - 12, '#b55b35');
    for (let x = 9; x < W - 10; x += 8) {
      px(x, 7, 3, 1, '#e8be7d');
      px(x, H - 8, 3, 1, '#e8be7d');
    }

    const texture = makePixelTexture(canvas);
    container.addChild(new Sprite(texture));
    return { container, texture };
  }

  if (item.kind === 'lounge_rug') {
    const W = wTiles * TILE_PX;
    const H = hTiles * TILE_PX;
    const { canvas, px } = makeCanvas(W, H);

    px(2, 1, W - 4, H - 2, '#6b421f');
    px(3, 2, W - 6, H - 4, '#e8cf99');
    px(5, 4, W - 10, H - 8, '#c77c32');
    px(6, 5, W - 12, H - 10, '#f3e1b8');
    for (let gx = 12; gx < W - 12; gx += 14) {
      for (let gy = 10; gy < H - 10; gy += 14) {
        px(gx, gy, 4, 2, '#d9a452');
        px(gx + 1, gy - 1, 2, 4, '#d9a452');
      }
    }
    for (let y = 3; y < H - 3; y += 3) {
      px(0, y, 2, 1, '#fff5dc');
      px(W - 2, y, 2, 1, '#fff5dc');
    }

    const texture = makePixelTexture(canvas);
    container.addChild(new Sprite(texture));
    return { container, texture };
  }

  // ── SALA PC FURNITURE (SINGLE DOUBLE-WIDE FACE-TO-FACE LAN TABLE + TUCKED CHAIRS) ──
  if (item.kind === 'lan_desk') {
    // 5x2 tiles = 80x32 native pixels, with 10 back-to-back monitors down the center spine!
    const W = wTiles * TILE_PX;
    const H = hTiles * TILE_PX + 4; // 36px (rises 2px above tile top for clean bezel)
    const { canvas, px } = makeCanvas(W, H);

    const tableTop = 2;
    const tableBodyH = H - 7; // 29px tabletop + apron

    // Ground shadow & glowing PC towers tucked under the table
    px(1, H - 3, W - 2, 3, 'rgba(38, 20, 12, 0.35)');
    // Table legs
    px(2, H - 7, 3, 6, '#2b160d');
    px(3, H - 6, 1, 4, '#6b3b1e');
    px(W - 5, H - 7, 3, 6, '#2b160d');
    px(W - 4, H - 6, 1, 4, '#6b3b1e');
    // Subtle glowing LAN PC tower peeking underneath left-center
    px(18, H - 6, 8, 5, '#1e293b');
    px(19, H - 5, 6, 3, '#334155');
    px(20, H - 4, 2, 1, '#38bdf8');
    px(23, H - 4, 1, 1, '#f43f5e');

    // Sturdy double-wide oak tabletop + front apron
    px(0, tableTop, W, tableBodyH, '#2b160d');
    px(1, tableTop + 1, W - 2, tableBodyH - 5, '#b87439');
    px(1, tableTop + 1, W - 2, 1, '#df9f57'); // top highlight
    // Center seam where the two LAN tables meet back-to-back
    px(1, tableTop + 12, W - 2, 1, '#8c5123');
    px(1, tableTop + 13, W - 2, 1, '#cfa062');
    // Front edge bevel & apron
    px(1, tableTop + tableBodyH - 4, W - 2, 3, '#7a441e');

    const screenColors = ['#38bdf8', '#4ade80', '#c084fc', '#fb923c', '#f472b6'];
    for (let i = 0; i < wTiles; i++) {
      const sx = i * TILE_PX;
      const scrColor = screenColors[(i + 1) % screenColors.length];
      if (i > 0) px(sx, tableTop + 1, 1, tableBodyH - 5, '#9a5b2c');

      // ── TOP PLAYER STATION (facing DOWN at the table) ──
      // Keyboard & mouse along top edge
      px(sx + 3, tableTop + 2, 8, 3, '#1e293b');
      px(sx + 4, tableTop + 3, 6, 1, '#94a3b8');
      px(sx + 12, tableTop + 3, 2, 2, '#334155');

      // Top monitor BACKS (facing top players, backs visible in center spine!)
      px(sx + 2, tableTop + 5, 12, 7, '#1a120f');
      px(sx + 3, tableTop + 6, 10, 5, '#475569');
      px(sx + 4, tableTop + 7, 8, 3, '#334155'); // rear casing panel
      px(sx + 6, tableTop + 8, 4, 1, '#64748b'); // rear vent highlight

      // ── BOTTOM PLAYER STATION (facing UP at the table) ──
      // Bottom monitor FRONTS (back-to-back right in front of top monitors!)
      px(sx + 2, tableTop + 11, 12, 10, '#1a120f');
      px(sx + 3, tableTop + 12, 10, 8, '#475569');
      px(sx + 4, tableTop + 13, 8, 6, '#0f172a');
      px(sx + 5, tableTop + 14, 6, 4, scrColor);
      px(sx + 5, tableTop + 14, 2, 1, '#ffffff');
      px(sx + 11, tableTop + 19, 1, 1, '#4ade80'); // power LED

      // Bottom keyboard & mouse right at the front edge
      px(sx + 3, tableTop + 22, 8, 3, '#1e293b');
      px(sx + 4, tableTop + 23, 6, 1, '#94a3b8');
      px(sx + 12, tableTop + 23, 2, 2, '#334155');
      px(sx + 12, tableTop + 23, 1, 1, scrColor);
    }

    // Little LAN party drinks / mugs between stations
    px(14, tableTop + 10, 2, 3, '#22c55e'); // soda bottle
    px(46, tableTop + 22, 2, 3, '#ef4444'); // soda can
    px(W - 4, tableTop + 2, 3, 3, '#fff8e6'); // mug

    const texture = makePixelTexture(canvas);
    const sprite = new Sprite(texture);
    sprite.position.set(0, -2);
    const animated = new Graphics();
    animated.position.set(0, -2);
    container.addChild(sprite, animated);
    return { container, animated, texture };
  }

  if (item.kind === 'lan_chair') {
    const facing = item.facing ?? 'up';
    const { canvas, px } = makeCanvas(TILE_PX, TILE_PX + 6);

    if (facing === 'down') {
      // Top-row gaming chair tucked downward (+5px) right up against the LAN table
      px(3, 15, 10, 3, 'rgba(38, 20, 12, 0.30)');
      // Tall ergonomic backrest behind the top player
      px(3, 4, 10, 8, '#1a120f');
      px(4, 5, 8, 6, '#27272a');
      px(5, 6, 6, 4, '#3f3f46');
      px(5, 5, 6, 1, '#dc2626'); // red gaming accent at top of backrest
      // Seat cushion tucked near table edge
      px(3, 11, 10, 6, '#1a120f');
      px(4, 12, 8, 4, '#3f3f46');
      px(5, 12, 6, 2, '#52525b');
      const texture = makePixelTexture(canvas);
      const sprite = new Sprite(texture);
      sprite.position.set(0, 2);
      container.addChild(sprite);
      return { container, texture };
    }

    // Bottom-row gaming chair tucked upward (-5px) right under the front edge of the LAN table
    px(3, 12, 10, 3, 'rgba(38, 20, 12, 0.30)');
    px(4, 12, 8, 2, '#27272a');
    px(7, 10, 2, 3, '#18181b');
    px(3, 5, 10, 6, '#1a120f');
    px(4, 6, 8, 4, '#3f3f46');
    px(5, 6, 6, 2, '#52525b');
    px(4, 9, 8, 1, '#dc2626');

    const texture = makePixelTexture(canvas);
    const sprite = new Sprite(texture);
    sprite.position.set(0, -5);
    container.addChild(sprite);
    return { container, texture };
  }

  if (item.kind === 'lan_switch') {
    const { canvas, px } = makeCanvas(TILE_PX, TILE_PX + 6);
    px(1, 6, 14, 15, '#2b160d');
    px(2, 7, 12, 13, '#9a5b2c');
    px(2, 7, 12, 2, '#cf8f46');
    px(3, 11, 10, 1, '#6b3b1e');
    px(3, 15, 10, 1, '#6b3b1e');

    px(2, 2, 12, 6, '#1a120f');
    px(3, 3, 10, 4, '#334155');
    px(4, 3, 8, 1, '#64748b');
    px(4, 0, 1, 3, '#1e293b');
    px(11, 0, 1, 3, '#1e293b');

    const texture = makePixelTexture(canvas);
    const sprite = new Sprite(texture);
    sprite.position.set(0, -6);
    const animated = new Graphics();
    animated.position.set(0, -6);
    container.addChild(sprite, animated);
    return { container, animated, texture };
  }

  // ── DORMITORIO: COZY STARDEW SINGLE BED (FRAME + TUCKED QUILT OVERLAY) ──
  if (item.kind === 'bed_frame') {
    const W = 20;
    const H = 36;
    const { canvas, px } = makeCanvas(W, H);

    // Soft ground shadow
    px(1, 33, 18, 3, 'rgba(38, 20, 12, 0.32)');
    // Wooden bed frame outline & headboard
    px(1, 0, 18, 34, '#2b160d');
    px(2, 1, 16, 7, '#7a441e'); // headboard
    px(2, 1, 16, 2, '#b87439'); // headboard sunlit top
    px(2, 0, 3, 3, '#2b160d'); // left post outline
    px(3, 1, 1, 2, '#df9f57');
    px(15, 0, 3, 3, '#2b160d'); // right post outline
    px(16, 1, 1, 2, '#df9f57');

    // Side wooden rails & cream sheet mattress
    px(2, 8, 16, 23, '#9a5b2c');
    px(3, 8, 14, 22, '#f5ecd4');
    px(3, 8, 14, 1, '#d9ccb0');

    // Plump white pillow
    px(4, 9, 12, 7, '#cbbda0');
    px(4, 8, 12, 7, '#fffdf7');
    px(5, 9, 10, 2, '#ffffff');
    px(6, 13, 8, 1, '#e6dcc5');

    // Footboard base
    px(2, 30, 16, 3, '#6b3b1e');
    px(2, 30, 16, 1, '#a66531');

    const texture = makePixelTexture(canvas);
    const sprite = new Sprite(texture);
    sprite.position.set(-2, -4);
    container.addChild(sprite);
    return { container, texture };
  }

  if (item.kind === 'bed_quilt') {
    const W = 20;
    const H = 36;
    const pal = BED_PALETTES[(item.variant ?? 0) % BED_PALETTES.length];
    const { canvas, px } = makeCanvas(W, H);

    // Folded cream sheet cuff at top of quilt (y = 17..19)
    px(2, 16, 16, 15, '#2b160d');
    px(3, 17, 14, 2, '#fff9eb');
    px(3, 19, 14, 1, '#d6c8aa');

    // Quilted blanket body covering sleeper's torso & legs (y = 20..29)
    px(3, 20, 14, 10, pal.main);
    px(3, 20, 14, 2, pal.light);
    px(3, 28, 14, 2, pal.dark);
    // Cozy quilted stitching pattern
    px(6, 23, 2, 2, pal.light);
    px(12, 23, 2, 2, pal.light);
    px(9, 25, 2, 2, pal.light);
    px(3, 20, 1, 10, pal.dark);
    px(16, 20, 1, 10, pal.dark);

    // Wooden footboard rail over blanket bottom
    px(1, 30, 18, 4, '#2b160d');
    px(2, 31, 16, 2, '#8a5027');
    px(2, 31, 16, 1, '#c88642');

    const texture = makePixelTexture(canvas);
    const sprite = new Sprite(texture);
    sprite.position.set(-2, -4);
    container.addChild(sprite);
    return { container, texture };
  }

  if (item.kind === 'nightstand') {
    const { canvas, px } = makeCanvas(TILE_PX, TILE_PX + 4);
    px(2, 17, 12, 3, 'rgba(38, 20, 12, 0.28)');
    px(2, 6, 12, 12, '#2b160d');
    px(3, 7, 10, 4, '#b87439');
    px(3, 7, 10, 1, '#e0a55c');
    px(3, 11, 10, 6, '#8a5027');
    px(4, 13, 8, 3, '#73401c');
    px(7, 14, 2, 1, '#f5c256'); // brass drawer knob

    // Tiny warm bedside lamp
    px(5, 1, 6, 5, '#3b1e0e');
    px(6, 2, 4, 3, '#fde68a');
    px(7, 2, 2, 2, '#fffbeb');
    px(7, 6, 2, 2, '#5c3116');

    const texture = makePixelTexture(canvas);
    const sprite = new Sprite(texture);
    sprite.position.set(0, -4);
    container.addChild(sprite);
    return { container, texture };
  }

  // ── COMEDOR: LARGE OAK DINING TABLE, DIRECTIONAL CHAIRS & SIDEBOARD ──
  if (item.kind === 'dining_table') {
    const W = wTiles * TILE_PX; // 64
    const H = hTiles * TILE_PX + 4; // 36
    const { canvas, px } = makeCanvas(W, H);

    // Soft ground shadow
    px(2, H - 3, W - 4, 3, 'rgba(38, 20, 12, 0.34)');
    // Sturdy wooden legs
    px(3, H - 8, 4, 6, '#2b160d');
    px(4, H - 7, 2, 4, '#6b3b1e');
    px(W - 7, H - 8, 4, 6, '#2b160d');
    px(W - 6, H - 7, 2, 4, '#6b3b1e');

    // Tabletop & front apron
    px(1, 2, W - 2, H - 7, '#2b160d');
    px(2, 3, W - 4, H - 12, '#b87439');
    px(2, 3, W - 4, 2, '#e0a55c');
    px(2, H - 9, W - 4, 3, '#7a441e');
    // Subtle wood plank seams
    px(2, 11, W - 4, 1, '#9c5f2b');
    px(2, 19, W - 4, 1, '#9c5f2b');

    // Woven cream & crimson center table runner
    px(8, 10, W - 16, 10, '#f5ebd1');
    px(8, 10, W - 16, 1, '#c4523b');
    px(8, 19, W - 16, 1, '#c4523b');

    // Plates, warm bread loaf, berry pie & coffee mugs!
    const drawPlate = (x: number, y: number) => {
      px(x, y, 6, 5, '#d6cbb8');
      px(x + 1, y + 1, 4, 3, '#fffdf7');
    };
    drawPlate(10, 5);
    drawPlate(26, 5);
    drawPlate(42, 5);
    drawPlate(16, 21);
    drawPlate(36, 21);
    drawPlate(48, 21);

    // Golden bread loaf
    px(17, 12, 8, 5, '#6b3b1e');
    px(18, 13, 6, 3, '#e09a43');
    px(19, 13, 4, 1, '#f7cf86');
    // Berry pie in the middle
    px(30, 11, 8, 7, '#6b3b1e');
    px(31, 12, 6, 5, '#d99b52');
    px(32, 13, 4, 3, '#b91c1c');
    px(33, 14, 2, 1, '#f59e0b');
    // Steaming mugs
    px(44, 13, 4, 4, '#fff8e6');
    px(45, 14, 2, 1, '#7c2d12');
    px(51, 12, 4, 4, '#e0f2fe');
    px(52, 13, 2, 1, '#7c2d12');

    const texture = makePixelTexture(canvas);
    const sprite = new Sprite(texture);
    sprite.position.set(0, -4);
    container.addChild(sprite);
    return { container, texture };
  }

  if (item.kind === 'dining_chair') {
    const { canvas, px } = makeCanvas(TILE_PX, TILE_PX + 4);
    const facing = item.facing ?? 'down';

    px(3, 16, 10, 3, 'rgba(38, 20, 12, 0.28)');
    // Legs
    px(4, 14, 2, 4, '#3b1e0e');
    px(10, 14, 2, 4, '#3b1e0e');

    if (facing === 'down') {
      // High wooden backrest behind the seat
      px(3, 2, 10, 9, '#2b160d');
      px(4, 3, 8, 7, '#9a5b2c');
      px(4, 3, 8, 2, '#cf8f46');
      px(6, 5, 1, 4, '#5c3116');
      px(9, 5, 1, 4, '#5c3116');
    } else if (facing === 'right') {
      px(3, 3, 4, 11, '#2b160d');
      px(4, 4, 2, 9, '#9a5b2c');
      px(4, 4, 2, 2, '#cf8f46');
    } else if (facing === 'left') {
      px(9, 3, 4, 11, '#2b160d');
      px(10, 4, 2, 9, '#9a5b2c');
      px(10, 4, 2, 2, '#cf8f46');
    }

    // Seat cushion
    px(3, 9, 10, 6, '#2b160d');
    px(4, 10, 8, 4, '#b87439');
    px(5, 10, 6, 3, '#c94c3e'); // cozy red seat pad
    px(5, 10, 6, 1, '#e67365');

    const texture = makePixelTexture(canvas);
    const sprite = new Sprite(texture);
    // Tuck chairs snugly up against the oak dining table from every side
    const ox = facing === 'right' ? 4 : facing === 'left' ? -4 : 0;
    const oy = facing === 'down' ? 1 : facing === 'up' ? -9 : -3;
    sprite.position.set(ox, oy);
    container.addChild(sprite);
    return { container, texture };
  }

  if (item.kind === 'sideboard') {
    const W = TILE_PX;
    const H = hTiles * TILE_PX + 4;
    const { canvas, px } = makeCanvas(W, H);

    px(1, 4, 14, H - 5, '#2b160d');
    px(2, 5, 12, H - 7, '#9a5b2c');
    px(2, 5, 12, 3, '#d99b52');
    px(3, 14, 10, 1, '#5c3116');
    px(3, 24, 10, 1, '#5c3116');
    // Coffee kettle & fruit bowl on counter
    px(4, 1, 7, 5, '#1e293b');
    px(5, 2, 5, 3, '#cbd5e1');
    px(5, 16, 6, 4, '#7a441e');
    px(6, 15, 2, 2, '#ef4444');
    px(8, 15, 2, 2, '#f59e0b');

    const texture = makePixelTexture(canvas);
    const sprite = new Sprite(texture);
    sprite.position.set(0, -4);
    container.addChild(sprite);
    return { container, texture };
  }

  // ── SALA DE ESTAR: COZY BEANBAG PUFFS & COFFEE TABLE ──
  if (item.kind === 'puff') {
    const pal = PUFF_PALETTES[(item.variant ?? 0) % PUFF_PALETTES.length];
    const { canvas, px } = makeCanvas(20, 18);

    // Wide plump beanbag shadow (extends slightly around seated farmer so puff stays clearly visible)
    px(2, 13, 16, 4, 'rgba(38, 20, 12, 0.30)');
    // Rounded 16-bit beanbag silhouette
    px(4, 1, 12, 14, '#2b160d');
    px(2, 3, 16, 11, '#2b160d');
    px(1, 5, 18, 7, '#2b160d');

    // Puff body
    px(4, 2, 12, 12, pal.main);
    px(3, 4, 14, 9, pal.main);
    px(2, 6, 16, 6, pal.main);
    // Plump sunlit cushion top + cozy dimple
    px(5, 2, 10, 4, pal.light);
    px(3, 4, 14, 3, pal.light);
    px(7, 7, 6, 2, pal.dark);
    // Rounded bottom curve shading
    px(4, 11, 12, 3, pal.dark);
    px(3, 10, 14, 2, pal.dark);
    px(5, 3, 3, 1, '#fff8e6');

    const texture = makePixelTexture(canvas);
    const sprite = new Sprite(texture);
    sprite.position.set(-2, -1);
    container.addChild(sprite);
    return { container, texture };
  }

  if (item.kind === 'coffee_table') {
    const W = wTiles * TILE_PX; // 32
    const H = TILE_PX + 2;
    const { canvas, px } = makeCanvas(W, H);

    px(2, H - 3, W - 4, 3, 'rgba(38, 20, 12, 0.30)');
    px(2, 2, W - 4, H - 5, '#2b160d');
    px(3, 3, W - 6, H - 9, '#b87439');
    px(3, 3, W - 6, 2, '#e0a55c');
    px(3, H - 6, W - 6, 2, '#7a441e');
    // Cozy candle & open magazine/boardgame
    px(7, 5, 6, 5, '#fffbeb');
    px(8, 6, 2, 3, '#38bdf8');
    px(10, 6, 2, 3, '#f59e0b');
    px(21, 4, 3, 4, '#fff8e6');
    px(22, 2, 1, 2, '#fbbf24');

    const texture = makePixelTexture(canvas);
    const sprite = new Sprite(texture);
    sprite.position.set(0, -2);
    container.addChild(sprite);
    return { container, texture };
  }

  // ── DECORATIVE STARDEW PLANT & BOOKSHELF ──
  if (item.kind === 'plant') {
    const { canvas, px } = makeCanvas(TILE_PX, TILE_PX + 8);
    px(3, 20, 10, 3, 'rgba(38, 20, 12, 0.28)');
    // Terracotta pot
    px(4, 14, 8, 7, '#2b160d');
    px(5, 15, 6, 5, '#c45b33');
    px(4, 14, 8, 2, '#e07a4f');
    px(5, 19, 6, 1, '#8c3a1c');
    // Lush Stardew foliage
    px(3, 5, 10, 9, '#1e3a1e');
    px(4, 4, 8, 9, '#2f6e31');
    px(2, 7, 12, 5, '#2f6e31');
    px(5, 5, 6, 5, '#4da342');
    px(4, 8, 3, 2, '#78c95b');
    px(9, 6, 3, 2, '#78c95b');
    px(7, 3, 2, 3, '#78c95b');

    const texture = makePixelTexture(canvas);
    const sprite = new Sprite(texture);
    sprite.position.set(0, -8);
    container.addChild(sprite);
    return { container, texture };
  }

  if (item.kind === 'bookshelf') {
    const { canvas, px } = makeCanvas(TILE_PX, TILE_PX + 10);
    px(1, 23, 14, 3, 'rgba(38, 20, 12, 0.30)');
    px(1, 1, 14, 23, '#2b160d');
    px(2, 2, 12, 21, '#8a5027');
    px(2, 2, 12, 2, '#cf8f46');
    // Two shelves of colorful pixel books
    px(3, 5, 10, 6, '#3b1e0e');
    px(3, 13, 10, 6, '#3b1e0e');
    const booksTop = ['#ef4444', '#3b82f6', '#eab308', '#22c55e', '#a855f7'];
    booksTop.forEach((col, i) => px(3 + i * 2, 6, 2, 5, col));
    const booksBot = ['#06b6d4', '#f97316', '#ec4899', '#84cc16', '#f8fafc'];
    booksBot.forEach((col, i) => px(3 + i * 2, 14, 2, 5, col));

    const texture = makePixelTexture(canvas);
    const sprite = new Sprite(texture);
    sprite.position.set(0, -10);
    container.addChild(sprite);
    return { container, texture };
  }

  return { container };
}

// Cache generated Stardew Valley farmer textures for zero-cost 30fps animation
const MAX_AVATAR_CACHE = 320;
const avatarTextureCache = new Map<string, Texture>();

export function clearAvatarTextureCache(): void {
  for (const tex of avatarTextureCache.values()) {
    tex.destroy(true);
  }
  avatarTextureCache.clear();
}

function getAvatarTexture(
  avatar: AvatarConfig,
  direction: Direction,
  pose: SeatPose,
  walkFrame: 0 | 1 | 2,
): Texture {
  if (!areStardewSpritesLoaded()) {
    return Texture.EMPTY;
  }

  const cacheKey = `${avatarCacheKey(avatar)}|${direction}|${pose}|${walkFrame}`;
  const cached = avatarTextureCache.get(cacheKey);
  if (cached) return cached;

  if (avatarTextureCache.size >= MAX_AVATAR_CACHE) {
    const oldestKey = avatarTextureCache.keys().next().value;
    if (oldestKey !== undefined) {
      avatarTextureCache.get(oldestKey)?.destroy(true);
      avatarTextureCache.delete(oldestKey);
    }
  }

  const out = renderStardewAvatarCanvas(avatar, direction, pose, walkFrame, 0);
  const tex = makePixelTexture(out);
  avatarTextureCache.set(cacheKey, tex);
  return tex;
}

/**
 * Returns a crisp Pixi Container anchored at the Stardew farmer's feet (0, 0) in native pixel space.
 */
export function buildAvatarSprite(
  avatar: AvatarConfig,
  direction: Direction,
  pose: SeatPose,
  walkFrame: 0 | 1 | 2 = 0,
  isSelf = false,
): Container {
  const root = new Container();

  const isBedSleep = pose === 'bed_sleep';
  const isSeated =
    pose === 'gaming' ||
    pose === 'typing' ||
    pose === 'sit' ||
    pose === 'eat' ||
    pose === 'sleep';

  // Soft pixel oval shadow on wooden floorboards (hidden while tucked inside bed)
  if (!isBedSleep) {
    const shadow = new Graphics();
    shadow.ellipse(0, 0, 6.5, 2.5);
    shadow.fill({ color: 0x26140c, alpha: 0.36 });
    if (isSelf) {
      shadow.ellipse(0, 0, 8, 3.2);
      shadow.stroke({ color: 0xfde047, width: 1, alpha: 0.78 });
    }
    root.addChild(shadow);
  }

  const tex = getAvatarTexture(avatar, direction, pose, walkFrame);
  const sprite = new Sprite(tex);
  sprite.anchor.set(0.5, 35 / 36);
  sprite.position.set(0, isBedSleep ? -4 : isSeated ? 2 : 0);
  root.addChild(sprite);

  return root;
}
