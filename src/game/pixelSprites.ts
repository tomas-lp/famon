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
import type { AvatarConfig, Direction } from '../types/famon';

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

function shade(hex: string, factor: number): string {
  const [r, g, b] = parseHex(hex);
  return rgbStr(r * factor, g * factor, b * factor);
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

/**
 * Builds the 16-bit Stardew Valley style empty room (240x208 native pixels):
 * warm honey-oak vertical timber back wall, rustic wooden frame with corner pegs,
 * warm horizontal floorboards with staggered seams and grain, and soft 3/4 wall shadow.
 */
export function buildRoomShell(): { container: Container; texture: Texture } {
  const canvas = document.createElement('canvas');
  canvas.width = ROOM_NATIVE_W;
  canvas.height = ROOM_NATIVE_H;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  const px = (x: number, y: number, w: number, h: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(Math.floor(x), Math.floor(y), Math.floor(w), Math.floor(h));
  };

  const innerX = FRAME_PX;
  const innerY = FRAME_PX;
  const innerW = GRID_COLS * TILE_PX;
  const wallH = WALL_ROWS * TILE_PX;
  const floorY = innerY + wallH;
  const floorH = GRID_ROWS * TILE_PX;

  // 1. Outer rustic dark-wood cabin border (8px thick with 16-bit bevel)
  px(0, 0, ROOM_NATIVE_W, ROOM_NATIVE_H, '#26140c'); // outer pixel outline
  px(1, 1, ROOM_NATIVE_W - 2, ROOM_NATIVE_H - 2, '#6b3b1e'); // mid timber
  px(2, 2, ROOM_NATIVE_W - 4, ROOM_NATIVE_H - 4, '#9a5b2c'); // warm highlight beam
  px(2, ROOM_NATIVE_H - 4, ROOM_NATIVE_W - 4, 2, '#4a2612'); // bottom shade
  px(ROOM_NATIVE_W - 4, 2, 2, ROOM_NATIVE_H - 4, '#4a2612'); // right shade
  px(FRAME_PX - 1, FRAME_PX - 1, innerW + 2, wallH + floorH + 2, '#2b160d'); // inner border outline

  // Decorative wooden joints along the outer beam
  for (let x = 24; x < ROOM_NATIVE_W - 16; x += 28) {
    px(x, 1, 1, 6, '#3e2010');
    px(x + 1, 2, 1, 4, '#b8763e');
    px(x, ROOM_NATIVE_H - 7, 1, 6, '#3e2010');
  }
  for (let y = 24; y < ROOM_NATIVE_H - 16; y += 28) {
    px(1, y, 6, 1, '#3e2010');
    px(ROOM_NATIVE_W - 7, y, 6, 1, '#3e2010');
  }
  // Corner timber pegs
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

  // 2. Cozy Stardew vertical timber back wall (48px tall)
  const wallPlankW = 8;
  const wallTones = ['#c98842', '#be7c39', '#d2934c', '#b77433'];
  for (let i = 0; i < Math.ceil(innerW / wallPlankW); i++) {
    const x = innerX + i * wallPlankW;
    const w = Math.min(wallPlankW, innerX + innerW - x);
    const tone = wallTones[i % wallTones.length];
    px(x, innerY, w, wallH, tone);
    // Plank seam on right edge
    px(x + w - 1, innerY, 1, wallH, '#7d4821');
    // Warm sunlit left highlight
    px(x, innerY, 1, wallH, mixHex(tone, '#f4cf8e', 0.28));
    // Subtle wood grain knots
    const grainY = innerY + 8 + ((i * 13) % 24);
    px(x + 2, grainY, 2, 1, '#8c5124');
    px(x + 3, grainY + 6, 1, 3, '#a6642c');
  }

  // Top crown molding under ceiling beam
  px(innerX, innerY, innerW, 2, '#5e3319');
  px(innerX, innerY + 2, innerW, 2, '#8a5027');
  px(innerX, innerY + 4, innerW, 1, '#e0a965');

  // Cozy wooden wainscot / baseboard trim along bottom of back wall
  const baseY = floorY - 9;
  px(innerX, baseY, innerW, 1, '#4b2713');
  px(innerX, baseY + 1, innerW, 2, '#a86732');
  px(innerX, baseY + 3, innerW, 5, '#7c4520');
  px(innerX, baseY + 8, innerW, 1, '#3b1e0e');
  // Subtle vertical baseboard segments
  for (let x = innerX + 16; x < innerX + innerW; x += 16) {
    px(x, baseY + 3, 1, 5, '#593016');
  }

  // 3. Warm honey-oak horizontal floorboards (14x9 tiles, 8px plank height)
  const plankH = 8;
  const floorTones = ['#d99b52', '#cf8f46', '#e0a55c', '#c8863e'];
  for (let row = 0; row < floorH / plankH; row++) {
    const y = floorY + row * plankH;
    const tone = floorTones[row % floorTones.length];
    px(innerX, y, innerW, plankH, tone);
    // Top warm highlight & bottom seam
    px(innerX, y, innerW, 1, mixHex(tone, '#f7d99c', 0.3));
    px(innerX, y + plankH - 1, innerW, 1, '#995c29');

    // Staggered vertical plank joints
    const offset = (row % 3) * 16 + 12;
    for (let x = innerX + offset; x < innerX + innerW - 4; x += 40) {
      px(x, y, 1, plankH, '#8c5123');
      // Tiny nail pixels on either side of seam
      px(x - 2, y + 2, 1, 1, '#7a451d');
      px(x - 2, y + 5, 1, 1, '#7a451d');
      px(x + 2, y + 2, 1, 1, '#7a451d');
      px(x + 2, y + 5, 1, 1, '#7a451d');
    }

    // Subtle wood grain speckles
    for (let g = 0; g < 5; g++) {
      const gx = innerX + ((row * 37 + g * 43) % (innerW - 8)) + 3;
      const gy = y + 2 + ((row + g) % 4);
      px(gx, gy, 3 + (g % 3), 1, mixHex(tone, '#8f5525', 0.28));
    }
  }

  // Soft 3/4 ambient shadows along top wall & side walls
  px(innerX, floorY, innerW, 3, 'rgba(38, 20, 12, 0.28)');
  px(innerX, floorY + 3, innerW, 2, 'rgba(38, 20, 12, 0.12)');
  px(innerX, floorY, 2, floorH, 'rgba(38, 20, 12, 0.22)');
  px(innerX + innerW - 2, floorY, 2, floorH, 'rgba(38, 20, 12, 0.22)');

  // Subtle Stardew-style warm wooden threshold notch at bottom center
  const doorW = 28;
  const doorX = Math.floor((ROOM_NATIVE_W - doorW) / 2);
  px(doorX, ROOM_NATIVE_H - FRAME_PX, doorW, FRAME_PX - 1, '#8c5025');
  px(doorX + 1, ROOM_NATIVE_H - FRAME_PX, doorW - 2, 2, '#c88642');
  px(doorX, ROOM_NATIVE_H - FRAME_PX, 1, FRAME_PX - 1, '#3b1e0e');
  px(doorX + doorW - 1, ROOM_NATIVE_H - FRAME_PX, 1, FRAME_PX - 1, '#3b1e0e');

  const texture = makePixelTexture(canvas);
  const sprite = new Sprite(texture);
  const container = new Container();

  // Soft floating shadow directly beneath the room
  const shadow = new Graphics();
  shadow.roundRect(3, 5, ROOM_NATIVE_W - 2, ROOM_NATIVE_H - 1, 4);
  shadow.fill({ color: 0x120a06, alpha: 0.42 });

  container.addChild(shadow, sprite);
  return { container, texture };
}

export interface FurnitureVisual {
  container: Container;
  animated?: Graphics;
}

export function buildFurniture(_item: FurnitureItem): FurnitureVisual {
  return { container: new Container() };
}

// Cache generated 16-bit chibi character textures for zero-cost 30fps animation
const avatarTextureCache = new Map<string, Texture>();

export function clearAvatarTextureCache(): void {
  for (const tex of avatarTextureCache.values()) {
    tex.destroy(true);
  }
  avatarTextureCache.clear();
}

/**
 * Renders an authentic 16-bit chibi pixel-art character (18x24 native pixels)
 * onto an HTMLCanvasElement (with crisp 1px dark silhouette outline).
 * Can be used directly in 2D UI previews without spinning up a second WebGL context.
 */
export function renderAvatarCanvas(
  avatar: AvatarConfig,
  direction: Direction,
  _pose: SeatPose,
  walkFrame: 0 | 1 | 2,
): HTMLCanvasElement {
  const W = 18;
  const H = 24;
  // Draw onto an un-outlined buffer first, then stamp a crisp 1px dark outline around non-transparent pixels!
  const buf = document.createElement('canvas');
  buf.width = W;
  buf.height = H;
  const c = buf.getContext('2d')!;
  c.imageSmoothingEnabled = false;

  const p = (x: number, y: number, w: number, h: number, color: string) => {
    c.fillStyle = color;
    c.fillRect(Math.floor(x), Math.floor(y), Math.floor(w), Math.floor(h));
  };

  const skinBase = avatar.skin;
  const skinShade = shade(avatar.skin, 0.84);
  const skinBlush = mixHex(avatar.skin, '#e86a6a', 0.34);
  const hairBase = avatar.hairColor;
  const hairLight = mixHex(avatar.hairColor, '#ffffff', 0.22);
  const hairDark = shade(avatar.hairColor, 0.72);
  const shirtBase = avatar.shirt;
  const shirtDark = shade(avatar.shirt, 0.76);
  const shirtLight = mixHex(avatar.shirt, '#ffffff', 0.18);
  const pantsBase = avatar.pants;
  const pantsDark = shade(avatar.pants, 0.75);
  const shoesBase = avatar.shoes;

  const isBack = direction === 'up';
  const isLeft = direction === 'left';
  const isRight = direction === 'right';
  const isSide = isLeft || isRight;
  const bobY = walkFrame === 0 ? 0 : -1;

  // ── LEGS & SHOES (y = 18..22) ──
  const leftStep = walkFrame === 1 ? -1 : 0;
  const rightStep = walkFrame === 2 ? -1 : 0;
  if (isSide) {
    const stride = walkFrame === 1 ? -1 : walkFrame === 2 ? 1 : 0;
    p(7 + stride, 18, 3, 2, pantsBase);
    p(7 + stride, 20, 3, 2, shoesBase);
    p(8 - stride, 18, 3, 2, pantsDark);
    p(8 - stride, 20, 3, 2, shoesBase);
  } else {
    // Left leg
    p(6, 18 + leftStep, 2, 2, pantsBase);
    p(6, 20 + leftStep, 2, 2, shoesBase);
    // Right leg
    p(10, 18 + rightStep, 2, 2, pantsDark);
    p(10, 20 + rightStep, 2, 2, shoesBase);
    // Waistband
    p(6, 17, 6, 1, pantsBase);
  }

  // ── TORSO & ARMS (y = 13..17) ──
  const ty = 13 + bobY;
  if (isSide) {
    p(6, ty, 6, 5, shirtBase);
    p(6, ty, 2, 5, shirtDark);
    p(9, ty + 1, 2, 3, shirtLight);
    // Swinging side arm
    const armShift = walkFrame === 1 ? -1 : walkFrame === 2 ? 1 : 0;
    p(8 + armShift, ty + 1, 2, 3, shirtDark);
    p(8 + armShift, ty + 4, 2, 1, skinBase);
  } else {
    // Torso
    p(6, ty, 6, 5, shirtBase);
    p(6, ty, 1, 5, shirtDark);
    p(11, ty, 1, 5, shirtDark);
    p(7, ty + 1, 4, 1, shirtLight);
    // Tiny collar pixel
    if (!isBack) {
      p(8, ty, 2, 1, skinShade);
    }
    // Arms
    const lArmY = ty + 1 + (walkFrame === 1 ? -1 : 0);
    const rArmY = ty + 1 + (walkFrame === 2 ? -1 : 0);
    p(4, lArmY, 2, 3, shirtBase);
    p(4, lArmY + 3, 2, 1, skinBase);
    p(12, rArmY, 2, 3, shirtDark);
    p(12, rArmY + 3, 2, 1, skinShade);
  }

  // ── BIG CHIBI HEAD (x = 4..13, y = 4..12) ──
  const hy = 4 + bobY;
  // Back hair drape for 'long' style behind head
  if (avatar.hairStyle === 'long') {
    p(3, hy + 2, 12, 11, hairDark);
  }

  // Face oval (10x9 px)
  p(4, hy + 1, 10, 8, skinBase);
  p(5, hy, 8, 9, skinBase);
  // Subtle lower jaw / side shading
  p(4, hy + 7, 10, 2, skinShade);
  p(5, hy + 8, 8, 1, skinShade);
  // Cute little ears on front/back views
  if (!isSide) {
    p(3, hy + 5, 1, 2, skinShade);
    p(14, hy + 5, 1, 2, skinShade);
  }

  // Face features (eyes & cheeks)
  if (!isBack) {
    const eyeShift = isLeft ? -1 : isRight ? 1 : 0;
    if (isSide) {
      const ex = isLeft ? 5 : 11;
      p(ex, hy + 5, 1, 2, '#1a120f');
      p(ex + (isLeft ? 1 : -1), hy + 7, 1, 1, skinBlush);
    } else {
      // Crisp 2px tall 16-bit eyes (signature look from Image 1!)
      p(6 + eyeShift, hy + 5, 1, 2, '#1a120f');
      p(11 + eyeShift, hy + 5, 1, 2, '#1a120f');
      // Soft rosy cheeks
      p(5 + eyeShift, hy + 7, 1, 1, skinBlush);
      p(12 + eyeShift, hy + 7, 1, 1, skinBlush);
    }
  }

  // ── HAIR LAYER (3-tone 16-bit shading) ──
  switch (avatar.hairStyle) {
    case 'spiky':
      p(4, hy - 1, 10, 4, hairBase);
      p(3, hy + 1, 12, 3, hairBase);
      p(5, hy - 2, 2, 2, hairBase);
      p(8, hy - 2, 2, 2, hairBase);
      p(11, hy - 2, 2, 2, hairBase);
      p(6, hy, 6, 1, hairLight);
      if (isBack) {
        p(4, hy + 2, 10, 7, hairBase);
        p(4, hy + 7, 10, 2, hairDark);
      } else {
        // Bang tufts
        p(4, hy + 3, 2, 2, hairDark);
        p(8, hy + 3, 2, 1, hairDark);
        p(12, hy + 3, 2, 2, hairDark);
      }
      break;

    case 'short':
      p(4, hy - 1, 10, 4, hairBase);
      p(5, hy - 1, 8, 1, hairLight);
      p(3, hy + 1, 2, 3, hairDark);
      p(13, hy + 1, 2, 3, hairDark);
      if (isBack) {
        p(4, hy + 2, 10, 7, hairBase);
        p(4, hy + 7, 10, 2, hairDark);
      } else {
        p(5, hy + 2, 8, 1, hairDark);
      }
      break;

    case 'curly':
      p(4, hy - 2, 10, 5, hairBase);
      p(3, hy, 12, 4, hairBase);
      p(5, hy - 1, 2, 1, hairLight);
      p(9, hy - 1, 3, 1, hairLight);
      p(3, hy + 3, 2, 3, hairDark);
      p(13, hy + 3, 2, 3, hairDark);
      if (isBack) {
        p(3, hy + 2, 12, 7, hairBase);
        p(4, hy + 7, 10, 2, hairDark);
      }
      break;

    case 'long':
      p(4, hy - 1, 10, 4, hairBase);
      p(5, hy, 8, 1, hairLight);
      p(3, hy + 1, 2, 10, hairBase);
      p(13, hy + 1, 2, 10, hairBase);
      if (isBack) {
        p(3, hy + 1, 12, 11, hairBase);
        p(4, hy + 9, 10, 3, hairDark);
      } else {
        p(5, hy + 2, 3, 1, hairDark);
        p(10, hy + 2, 3, 1, hairDark);
      }
      break;

    case 'bob':
      p(4, hy - 1, 10, 4, hairBase);
      p(5, hy, 8, 1, hairLight);
      p(3, hy + 1, 2, 8, hairBase);
      p(13, hy + 1, 2, 8, hairBase);
      p(3, hy + 7, 2, 2, hairDark);
      p(13, hy + 7, 2, 2, hairDark);
      if (isBack) {
        p(3, hy + 1, 12, 8, hairBase);
        p(3, hy + 7, 12, 2, hairDark);
      } else {
        p(5, hy + 2, 8, 1, hairDark);
      }
      break;

    case 'beanie':
      p(4, hy - 2, 10, 5, hairBase);
      p(6, hy - 3, 6, 1, hairLight);
      p(3, hy + 2, 12, 2, hairDark);
      p(6, hy - 1, 6, 1, hairLight);
      if (isBack) {
        p(4, hy + 3, 10, 5, hairDark);
      }
      break;
  }

  // ── ACCESSORIES ──
  if (avatar.accessory === 'headphones') {
    p(4, hy - 2, 10, 1, '#27272a');
    p(3, hy - 1, 1, 5, '#27272a');
    p(14, hy - 1, 1, 5, '#27272a');
    p(2, hy + 4, 2, 3, '#38bdf8');
    p(14, hy + 4, 2, 3, '#38bdf8');
  } else if (avatar.accessory === 'glasses' && !isBack && !isSide) {
    // Crisp 16-bit glasses like Image 1!
    p(5, hy + 4, 3, 3, '#1e293b');
    p(10, hy + 4, 3, 3, '#1e293b');
    p(8, hy + 5, 2, 1, '#1e293b');
    p(6, hy + 5, 1, 1, '#e0f2fe');
    p(11, hy + 5, 1, 1, '#e0f2fe');
  } else if (avatar.accessory === 'cap') {
    p(4, hy - 2, 10, 4, '#1e293b');
    p(6, hy - 1, 6, 1, '#38bdf8');
    const brimX = isLeft ? 2 : isRight ? 10 : 4;
    p(brimX, hy + 2, 10, 1, '#0f172a');
  } else if (avatar.accessory === 'catears') {
    p(4, hy - 3, 2, 2, '#1e293b');
    p(12, hy - 3, 2, 2, '#1e293b');
    p(5, hy - 2, 1, 1, '#f472b6');
    p(12, hy - 2, 1, 1, '#f472b6');
  }

  // ── AUTO 1px DARK 16-BIT OUTLINE PASS ──
  const out = document.createElement('canvas');
  out.width = W;
  out.height = H;
  const octx = out.getContext('2d')!;
  octx.imageSmoothingEnabled = false;

  const srcData = c.getImageData(0, 0, W, H).data;
  const hasPixel = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= W || y >= H) return false;
    return srcData[(y * W + x) * 4 + 3] > 20;
  };

  // Draw outline pixels in #1a120f wherever an empty pixel touches an opaque pixel (4-neighborhood)
  octx.fillStyle = '#1a120f';
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (hasPixel(x, y)) continue;
      if (hasPixel(x - 1, y) || hasPixel(x + 1, y) || hasPixel(x, y - 1) || hasPixel(x, y + 1)) {
        octx.fillRect(x, y, 1, 1);
      }
    }
  }
  octx.drawImage(buf, 0, 0);
  return out;
}

function getAvatarTexture(
  avatar: AvatarConfig,
  direction: Direction,
  pose: SeatPose,
  walkFrame: 0 | 1 | 2,
): Texture {
  const cacheKey = `${avatar.skin}|${avatar.hairColor}|${avatar.hairStyle}|${avatar.shirt}|${avatar.pants}|${avatar.shoes}|${avatar.accessory}|${direction}|${pose}|${walkFrame}`;
  const cached = avatarTextureCache.get(cacheKey);
  if (cached) return cached;

  const out = renderAvatarCanvas(avatar, direction, pose, walkFrame);
  const tex = makePixelTexture(out);
  avatarTextureCache.set(cacheKey, tex);
  return tex;
}

/**
 * Returns a crisp Pixi Container anchored at the character's feet (0, 0) in native pixel space.
 */
export function buildAvatarSprite(
  avatar: AvatarConfig,
  direction: Direction,
  pose: SeatPose,
  walkFrame: 0 | 1 | 2 = 0,
  isSelf = false,
): Container {
  const root = new Container();

  // Soft pixel oval shadow on wooden floorboards
  const shadow = new Graphics();
  shadow.ellipse(0, 0, 6, 2.5);
  shadow.fill({ color: 0x26140c, alpha: 0.36 });
  if (isSelf) {
    shadow.ellipse(0, 0, 7.5, 3.2);
    shadow.stroke({ color: 0xfde047, width: 1, alpha: 0.75 });
  }
  root.addChild(shadow);

  const tex = getAvatarTexture(avatar, direction, pose, walkFrame);
  const sprite = new Sprite(tex);
  sprite.anchor.set(0.5, 0.94);
  sprite.position.set(0, 0);
  root.addChild(sprite);

  return root;
}
