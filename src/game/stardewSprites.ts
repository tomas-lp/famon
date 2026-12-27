import skinDataRaw from '../data/stardew/skinData.json';
import hairstyleDataRaw from '../data/stardew/hairstyleData.json';
import hatsDataRaw from '../data/stardew/hatsData.json';
import shirtDataRaw from '../data/stardew/shirtData.json';
import sleeveDataRaw from '../data/stardew/sleeveData.json';
import pantsDataRaw from '../data/stardew/pantsData.json';
import {
  STARDEW_COUNTS,
  type AvatarConfig,
  type Direction,
  type Gender,
  type HsbColor,
} from '../types/famon';
import type { SeatPose } from './houseLayout';

export interface SkinTone {
  light: number;
  mid: number;
  dark: number;
}

export interface HatMeta {
  hairDrawType: 0 | 1 | 2; // 0=original, 1=covered, 2=hide (bald)
  ignoreHairstyleOffset: boolean;
  isMask: boolean;
  prismatic: boolean;
}

export interface ShirtMeta {
  name: string;
  male: number;
  female: number;
  color: [number, number, number];
  dyeable: boolean;
  sleeveless: boolean;
  prismatic: boolean;
}

export interface SleeveMeta {
  light: number;
  mid: number;
  dark: number;
  dyeable: number; // bitmask: 4=light, 2=mid, 1=dark
}

export interface PantsMeta {
  name: string;
  sheetIndex: number;
  color: [number, number, number];
  dyeable: boolean;
  prismatic: boolean;
}

export interface ExtraHairMeta {
  sheet: 'hairstyles2';
  tileX: number;
  tileY: number;
  useUniqueLeft: boolean;
  coveredHair: number;
  isBald: boolean;
}

export const SKIN_DATA = skinDataRaw as SkinTone[];
export const HATS_DATA = hatsDataRaw as HatMeta[];
export const SHIRT_DATA = shirtDataRaw as ShirtMeta[];
export const SLEEVE_DATA = sleeveDataRaw as SleeveMeta[];
export const PANTS_DATA = pantsDataRaw as PantsMeta[];
export const EXTRA_HAIR_DATA = hairstyleDataRaw as Record<string, ExtraHairMeta>;

const BASIC_HAIR_COUNT = 56; // 8 cols x 7 rows in hairstyle.png (128x672)
const EXTENDED_HAIR_IDS: number[] = Object.keys(EXTRA_HAIR_DATA)
  .map((k) => Number(k))
  .filter((n) => n >= 0)
  .sort((a, b) => a - b);

const COVERED_HAIR_TABLE: readonly number[] = [
  7, 1, 7, 11, 7, 5, 6, 7,
  7, 9, 7, 11, 7, 7, 7, 7,
  30, 17, 23, 23, 20, 23, 30, 23,
  24, 25, 30, 27, 28, 29, 30, 23,
  32, 33, 34, 30, 36, 30, 30, 39,
  30, 41, 46, 43, 44, 45, 46, 47,
  6, 52, 50, 51, 52, 53, 54, 55,
];

// Default masked RGB keys inside Stardew Valley's farmer_base*.png sheets
const BASE_SKIN_KEYS = [0xf9ae89, 0xe06b65, 0x6b003a] as const;
const BASE_EYE_KEYS = [0x682b0f, 0x2d1206] as const;
const BASE_SLEEVE_KEYS = [0x8e1f0c, 0x701718, 0x4a0c06] as const;

const PRISMATIC_STOPS = [0xff0000, 0xff7800, 0xffd900, 0x00ff00, 0x00ffff, 0xee82ee] as const;

// ── COLOR UTILITIES (Exact Stardew Valley HSB & Brightness math) ──

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function hsbToRgb(hue: number, saturation: number, brightness: number): [number, number, number] {
  const S = clamp(saturation, 0, 100) / 100;
  const B = clamp(brightness, 0, 100) / 100;
  const h = ((hue % 360) + 360) % 360;
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    return B * (1 - S * Math.max(0, Math.min(k, 4 - k, 1)));
  };
  return [Math.floor(255 * f(5)), Math.floor(255 * f(3)), Math.floor(255 * f(1))];
}

export function rgbToHsb(red: number, green: number, blue: number): HsbColor {
  const r = clamp(red, 0, 255) / 255;
  const g = clamp(green, 0, 255) / 255;
  const b = clamp(blue, 0, 255) / 255;
  const min = Math.min(r, g, b);
  const max = Math.max(r, g, b);
  const delta = max - min;
  const brightness = Math.floor(max * 100);
  if (delta === 0) return { h: 0, s: 0, b: brightness };
  const saturation = Math.floor((delta / max) * 100);
  let hue: number;
  if (r === max) hue = (g - b) / delta;
  else if (g === max) hue = 2 + (b - r) / delta;
  else hue = 4 + (r - g) / delta;
  hue *= 60;
  if (hue < 0) hue += 360;
  return { h: Math.floor(hue), s: saturation, b: brightness };
}

export function hsbToCss(color: HsbColor): string {
  const [r, g, b] = hsbToRgb(color.h, color.s, color.b);
  return `rgb(${r}, ${g}, ${b})`;
}

export function rgbToHexInt(rgb: readonly [number, number, number]): number {
  return ((rgb[0] & 0xff) << 16) | ((rgb[1] & 0xff) << 8) | (rgb[2] & 0xff);
}

export function hexIntToRgb(hex: number): [number, number, number] {
  return [(hex >> 16) & 0xff, (hex >> 8) & 0xff, hex & 0xff];
}

function multiplyHexByRgb(hex: number, rgb: readonly [number, number, number]): number {
  const [r1, g1, b1] = hexIntToRgb(hex);
  const r = Math.round((r1 / 255) * (rgb[0] / 255) * 255);
  const g = Math.round((g1 / 255) * (rgb[1] / 255) * 255);
  const b = Math.round((b1 / 255) * (rgb[2] / 255) * 255);
  return (r << 16) | (g << 8) | b;
}

/** Exact decompiled Stardew Valley FarmerRenderer.changeBrightness() */
function changeBrightness(hex: number, delta: number): number {
  const [r0, g0, b0] = hexIntToRgb(hex);
  const blueDelta = Math.floor(delta > 0 ? (delta * 5) / 6 : (delta * 8) / 7);
  const r = clamp(r0 + delta, 0, 255);
  const g = clamp(g0 + delta, 0, 255);
  const b = clamp(b0 + blueDelta, 0, 255);
  return (r << 16) | (g << 8) | b;
}

export function getPrismaticRgb(phase01: number): [number, number, number] {
  const p = ((phase01 % 1) + 1) % 1;
  const scaled = p * PRISMATIC_STOPS.length;
  const idx = Math.floor(scaled) % PRISMATIC_STOPS.length;
  const next = (idx + 1) % PRISMATIC_STOPS.length;
  const t = scaled - Math.floor(scaled);
  const [r1, g1, b1] = hexIntToRgb(PRISMATIC_STOPS[idx]);
  const [r2, g2, b2] = hexIntToRgb(PRISMATIC_STOPS[next]);
  return [
    Math.round(r1 + (r2 - r1) * t),
    Math.round(g1 + (g2 - g1) * t),
    Math.round(b1 + (b2 - b1) * t),
  ];
}

export function avatarHasPrismatic(avatar: AvatarConfig): boolean {
  const hat = avatar.hat >= 0 ? HATS_DATA[avatar.hat] : null;
  const shirt = SHIRT_DATA[avatar.shirt];
  const pants = PANTS_DATA[avatar.pants];
  return Boolean(hat?.prismatic || shirt?.prismatic || pants?.prismatic);
}

// ── SPRITE SHEET PRELOADER & PIXEL BUFFERS ──

type BodySheetKey = 'body_male' | 'body_male_bald' | 'body_female' | 'body_female_bald';
type SheetKey =
  | BodySheetKey
  | 'hairstyle'
  | 'hairstyles2'
  | 'hats'
  | 'shirts'
  | 'pants'
  | 'body_icon'
  | 'playerbg';

const SHEET_URLS: Record<SheetKey, string> = {
  body_male: '/sprites/stardew/farmer_base.png',
  body_male_bald: '/sprites/stardew/farmer_base_bald.png',
  body_female: '/sprites/stardew/farmer_girl_base.png',
  body_female_bald: '/sprites/stardew/farmer_girl_base_bald.png',
  hairstyle: '/sprites/stardew/hairstyle.png',
  hairstyles2: '/sprites/stardew/hairstyles2.png',
  hats: '/sprites/stardew/hats.png',
  shirts: '/sprites/stardew/shirts.png',
  pants: '/sprites/stardew/pants.png',
  body_icon: '/sprites/stardew/body_icon.png',
  playerbg: '/sprites/stardew/playerbg.png',
};

interface PixelSlice {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

interface LoadedAssets {
  images: Record<SheetKey, HTMLImageElement>;
  bodySlices: Record<BodySheetKey, PixelSlice>;
  bodyIconSlice: PixelSlice;
}

let loadedAssets: LoadedAssets | null = null;
let loadPromise: Promise<void> | null = null;
const loadedListeners = new Set<() => void>();

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load sprite sheet: ${src}`));
    img.src = src;
  });
}

function extractPixelSlice(img: HTMLImageElement, w: number, h: number): PixelSlice {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, 0, 0, w, h, 0, 0, w, h);
  const imgData = ctx.getImageData(0, 0, w, h);
  return { width: w, height: h, data: imgData.data };
}

export function areStardewSpritesLoaded(): boolean {
  return loadedAssets !== null;
}

export function subscribeStardewSpritesLoaded(cb: () => void): () => void {
  if (loadedAssets !== null) {
    cb();
    return () => {};
  }
  loadedListeners.add(cb);
  return () => {
    loadedListeners.delete(cb);
  };
}

export function loadStardewSprites(): Promise<void> {
  if (loadedAssets) return Promise.resolve();
  if (loadPromise) return loadPromise;

  const keys = Object.keys(SHEET_URLS) as SheetKey[];
  loadPromise = Promise.all(keys.map(async (k) => [k, await loadImage(SHEET_URLS[k])] as const))
    .then((entries) => {
      const images = Object.fromEntries(entries) as Record<SheetKey, HTMLImageElement>;
      // Extract only top 3 rows x 12 cols (192x96) of each body sheet (idle + walk1 + walk2 + arms)
      const bodySlices: Record<BodySheetKey, PixelSlice> = {
        body_male: extractPixelSlice(images.body_male, 192, 96),
        body_male_bald: extractPixelSlice(images.body_male_bald, 192, 96),
        body_female: extractPixelSlice(images.body_female, 192, 96),
        body_female_bald: extractPixelSlice(images.body_female_bald, 192, 96),
      };
      const bodyIconSlice = extractPixelSlice(images.body_icon, 16, 16);
      loadedAssets = { images, bodySlices, bodyIconSlice };
      for (const cb of loadedListeners) cb();
      loadedListeners.clear();
    })
    .catch((err) => {
      loadPromise = null;
      throw err;
    });

  return loadPromise;
}

// ── SCRATCH BUFFERS (reused to eliminate GC pressure during rendering) ──

let scratchCanvas: HTMLCanvasElement | null = null;
let scratchCtx: CanvasRenderingContext2D | null = null;

function getScratch(w: number, h: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  if (!scratchCanvas) {
    scratchCanvas = document.createElement('canvas');
    scratchCtx = scratchCanvas.getContext('2d', { willReadFrequently: true })!;
  }
  if (scratchCanvas.width !== w || scratchCanvas.height !== h) {
    scratchCanvas.width = w;
    scratchCanvas.height = h;
  }
  scratchCtx!.imageSmoothingEnabled = false;
  scratchCtx!.clearRect(0, 0, w, h);
  return { canvas: scratchCanvas, ctx: scratchCtx! };
}

function drawRecoloredSlice(
  destCtx: CanvasRenderingContext2D,
  slice: PixelSlice,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  dx: number,
  dy: number,
  replaceMap: Map<number, [number, number, number]>,
  flipped = false,
): void {
  const { canvas, ctx } = getScratch(sw, sh);
  const out = ctx.createImageData(sw, sh);
  const dst = out.data;
  const src = slice.data;
  const sliceW = slice.width;

  for (let row = 0; row < sh; row++) {
    const srcRowOffset = (sy + row) * sliceW;
    const dstRowOffset = row * sw;
    for (let col = 0; col < sw; col++) {
      const si = (srcRowOffset + sx + col) * 4;
      const a = src[si + 3];
      if (a === 0) continue;
      const dstCol = flipped ? sw - 1 - col : col;
      const di = (dstRowOffset + dstCol) * 4;
      const key = (src[si] << 16) | (src[si + 1] << 8) | src[si + 2];
      const rep = replaceMap.get(key);
      if (rep) {
        dst[di] = rep[0];
        dst[di + 1] = rep[1];
        dst[di + 2] = rep[2];
      } else {
        dst[di] = src[si];
        dst[di + 1] = src[si + 1];
        dst[di + 2] = src[si + 2];
      }
      dst[di + 3] = a;
    }
  }

  ctx.putImageData(out, 0, 0);
  destCtx.drawImage(canvas, dx, dy);
}

function drawTintedRegion(
  destCtx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  dx: number,
  dy: number,
  tintRgb: readonly [number, number, number] | null,
  flipped = false,
): void {
  if (!tintRgb && !flipped) {
    destCtx.drawImage(img, sx, sy, sw, sh, dx, dy, sw, sh);
    return;
  }

  const { canvas, ctx } = getScratch(sw, sh);
  if (flipped) {
    ctx.save();
    ctx.translate(sw, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
    ctx.restore();
  } else {
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
  }

  if (tintRgb && (tintRgb[0] !== 255 || tintRgb[1] !== 255 || tintRgb[2] !== 255)) {
    const imgData = ctx.getImageData(0, 0, sw, sh);
    const d = imgData.data;
    const tr = tintRgb[0] / 255;
    const tg = tintRgb[1] / 255;
    const tb = tintRgb[2] / 255;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] === 0) continue;
      d[i] = Math.round(d[i] * tr);
      d[i + 1] = Math.round(d[i + 1] * tg);
      d[i + 2] = Math.round(d[i + 2] * tb);
    }
    ctx.putImageData(imgData, 0, 0);
  }

  destCtx.drawImage(canvas, dx, dy);
}

// ── METADATA LOOKUP HELPERS ──

export function getHairInnerIndex(hairIndex: number): number {
  if (hairIndex < BASIC_HAIR_COUNT) return hairIndex;
  return EXTENDED_HAIR_IDS[hairIndex - BASIC_HAIR_COUNT] ?? 0;
}

function getCoveredHairIndex(innerIndex: number): number {
  const extra = EXTRA_HAIR_DATA[String(innerIndex)];
  if (extra) return extra.coveredHair;
  if (innerIndex >= BASIC_HAIR_COUNT) return 30;
  return COVERED_HAIR_TABLE[innerIndex] ?? innerIndex;
}

function hasUniqueLeftHair(innerIndex: number): boolean {
  const extra = EXTRA_HAIR_DATA[String(innerIndex)];
  return extra ? extra.useUniqueLeft : false;
}

function isBaldHair(innerIndex: number): boolean {
  const extra = EXTRA_HAIR_DATA[String(innerIndex)];
  if (extra) return extra.isBald;
  return innerIndex > 48 && innerIndex < 56;
}

function getHairSpriteLocation(innerIndex: number): { x: number; y: number; sheet: 'hairstyle' | 'hairstyles2' } {
  const extra = EXTRA_HAIR_DATA[String(innerIndex)];
  if (extra) {
    return { x: extra.tileX * 16, y: extra.tileY * 16, sheet: extra.sheet };
  }
  return {
    x: (innerIndex % 8) * 16,
    y: Math.floor(innerIndex / 8) * 96,
    sheet: 'hairstyle',
  };
}

function dirIdx3(direction: Direction): number {
  switch (direction) {
    case 'down': return 0;
    case 'right': return 1;
    case 'left': return 1;
    case 'up': return 2;
  }
}

function dirIdx4(direction: Direction): number {
  switch (direction) {
    case 'down': return 0;
    case 'right': return 1;
    case 'left': return 2;
    case 'up': return 3;
  }
}

// ── FULL FARMER COMPOSITOR (20 x 36 native pixels; body origin at x=2, y=4; feet at y=35) ──

export const STARDEW_AVATAR_W = 20;
export const STARDEW_AVATAR_H = 36;
const BODY_OX = 2;
const BODY_OY = 4;

export function renderStardewAvatarCanvas(
  avatar: AvatarConfig,
  direction: Direction,
  pose: SeatPose = 'stand',
  walkFrame: 0 | 1 | 2 = 0,
  prismaticPhase = 0,
): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = STARDEW_AVATAR_W;
  out.height = STARDEW_AVATAR_H;
  const ctx = out.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  if (!loadedAssets) return out;

  const isMale = avatar.gender !== 'female';
  const hatMeta = avatar.hat >= 0 ? HATS_DATA[avatar.hat] ?? null : null;
  const shirtMeta = SHIRT_DATA[avatar.shirt] ?? SHIRT_DATA[0];
  const pantsMeta = PANTS_DATA[avatar.pants] ?? PANTS_DATA[0];
  const skinTone = SKIN_DATA[avatar.skin] ?? SKIN_DATA[0];

  // Resolve effective hair index under hats
  const baseHairInner = getHairInnerIndex(avatar.hair);
  const hairDrawType = hatMeta?.hairDrawType ?? 0;
  let effectiveHairInner = baseHairInner;
  if (hairDrawType === 2) effectiveHairInner = 52; // bald hidden under full helmet/mask
  else if (hairDrawType === 1) effectiveHairInner = getCoveredHairIndex(baseHairInner);

  const isBald = hairDrawType !== 2 && isBaldHair(effectiveHairInner);
  const bodyKey: BodySheetKey = isMale
    ? isBald ? 'body_male_bald' : 'body_male'
    : isBald ? 'body_female_bald' : 'body_female';

  // Eye colors
  let eyeBaseHex = rgbToHexInt(hsbToRgb(avatar.eyeColor.h, avatar.eyeColor.s, avatar.eyeColor.b));
  const eyeDarkHex = changeBrightness(eyeBaseHex, -75);
  if (eyeBaseHex === eyeDarkHex) eyeBaseHex = Math.min(0xffffff, eyeBaseHex + 10);

  // Shirt & Sleeve colors
  const prismaticRgb = getPrismaticRgb(prismaticPhase);
  const shirtRgb = shirtMeta.prismatic
    ? prismaticRgb
    : hsbToRgb(avatar.shirtColor.h, avatar.shirtColor.s, avatar.shirtColor.b);

  const shirtSpriteIndex = isMale ? shirtMeta.male : shirtMeta.female;
  let sleeveColors: [number, number, number];
  if (shirtMeta.sleeveless) {
    sleeveColors = [skinTone.light, skinTone.mid, skinTone.dark];
  } else {
    const slv = SLEEVE_DATA[shirtSpriteIndex] ?? SLEEVE_DATA[0];
    let light = slv.light;
    let mid = slv.mid;
    let dark = slv.dark;
    if ((slv.dyeable & 4) !== 0) light = multiplyHexByRgb(light, shirtRgb);
    if ((slv.dyeable & 2) !== 0) mid = multiplyHexByRgb(mid, shirtRgb);
    if ((slv.dyeable & 1) !== 0) dark = multiplyHexByRgb(dark, shirtRgb);
    sleeveColors = [light, mid, dark];
  }

  // Build 8-color replacement map for farmer body & arms
  const bodyReplace = new Map<number, [number, number, number]>([
    [BASE_SKIN_KEYS[0], hexIntToRgb(skinTone.light)],
    [BASE_SKIN_KEYS[1], hexIntToRgb(skinTone.mid)],
    [BASE_SKIN_KEYS[2], hexIntToRgb(skinTone.dark)],
    [BASE_EYE_KEYS[0], hexIntToRgb(eyeBaseHex)],
    [BASE_EYE_KEYS[1], hexIntToRgb(eyeDarkHex)],
    [BASE_SLEEVE_KEYS[0], hexIntToRgb(sleeveColors[0])],
    [BASE_SLEEVE_KEYS[1], hexIntToRgb(sleeveColors[1])],
    [BASE_SLEEVE_KEYS[2], hexIntToRgb(sleeveColors[2])],
  ]);

  const isSeated =
    pose === 'gaming' ||
    pose === 'typing' ||
    pose === 'sit' ||
    pose === 'eat' ||
    pose === 'sleep' ||
    pose === 'bed_sleep';
  const bodyWalkCol = isSeated ? 0 : walkFrame;
  const armWalkCol = isSeated
    ? pose === 'gaming' || pose === 'typing'
      ? (walkFrame === 1 ? 1 : 0)
      : 0
    : walkFrame;
  const walkBob = bodyWalkCol === 0 ? 0 : 1;

  const isBack = direction === 'up';
  const isLeft = direction === 'left';
  const row3 = dirIdx3(direction);
  const bodySlice = loadedAssets.bodySlices[bodyKey];

  const drawArm = () => {
    drawRecoloredSlice(
      ctx,
      bodySlice,
      96 + armWalkCol * 16,
      row3 * 32,
      16,
      32,
      BODY_OX,
      BODY_OY,
      bodyReplace,
      isLeft,
    );
  };

  // zIndex -1: Arms behind body when facing UP
  if (isBack) drawArm();

  // zIndex 0: Body base
  drawRecoloredSlice(
    ctx,
    bodySlice,
    bodyWalkCol * 16,
    row3 * 32,
    16,
    32,
    BODY_OX,
    BODY_OY,
    bodyReplace,
    isLeft,
  );

  // zIndex 1: Pants
  const pantsIdx = pantsMeta.sheetIndex;
  const pantsX = (pantsIdx % 10) * 192 + (isMale ? 0 : 96) + bodyWalkCol * 16;
  const pantsY = Math.floor(pantsIdx / 10) * 688 + row3 * 32;
  const pantsTint: [number, number, number] | null = pantsMeta.prismatic
    ? prismaticRgb
    : pantsMeta.dyeable
      ? hsbToRgb(avatar.pantsColor.h, avatar.pantsColor.s, avatar.pantsColor.b)
      : null;
  drawTintedRegion(
    ctx,
    loadedAssets.images.pants,
    pantsX,
    pantsY,
    16,
    32,
    BODY_OX,
    BODY_OY,
    pantsTint,
    isLeft,
  );

  // zIndex 2: Shirt (uncolored overlay + dyeable colored layer)
  let shirtYOffset = 15;
  if (isBack) shirtYOffset -= 1;
  if (!isMale) shirtYOffset += 1;
  const shirtSx = (shirtSpriteIndex % 16) * 8;
  const shirtSy = Math.floor(shirtSpriteIndex / 16) * 32 + dirIdx4(direction) * 8;
  drawTintedRegion(
    ctx,
    loadedAssets.images.shirts,
    shirtSx,
    shirtSy,
    8,
    8,
    BODY_OX + 4,
    BODY_OY + shirtYOffset + walkBob,
    null,
    false,
  );
  drawTintedRegion(
    ctx,
    loadedAssets.images.shirts,
    shirtSx + 128,
    shirtSy,
    8,
    8,
    BODY_OX + 4,
    BODY_OY + shirtYOffset + walkBob,
    shirtRgb,
    false,
  );

  // Hat offset calculation (shared by zIndex 2.75 mask-back and zIndex 4 hat)
  let hatYOffset = -2;
  if (isBack) hatYOffset -= 1;
  if (hatMeta && !hatMeta.ignoreHairstyleOffset) {
    const hairType = effectiveHairInner % 16;
    if (hairType === 3 || hairType === 6 || hairType === 8) hatYOffset += 1;
  }
  if (!isMale) hatYOffset += 1;

  const hatSx = hatMeta ? (avatar.hat % 12) * 20 : 0;
  const hatSy = hatMeta ? Math.floor(avatar.hat / 12) * 80 + dirIdx4(direction) * 20 : 0;
  const hatTint = hatMeta?.prismatic ? prismaticRgb : null;
  const isMaskedBack = Boolean(hatMeta?.isMask && isBack);

  // zIndex 2.75: Upper portion of masks drawn behind hair when facing back
  if (hatMeta && isMaskedBack) {
    drawTintedRegion(
      ctx,
      loadedAssets.images.hats,
      hatSx,
      hatSy,
      20,
      11,
      BODY_OX - 2,
      BODY_OY + hatYOffset + walkBob,
      hatTint,
      false,
    );
  }

  // zIndex 3: Hair
  let hairYOffset = 1;
  if (effectiveHairInner >= 16) hairYOffset -= 1;
  if (!isMale) hairYOffset += 1;
  const hairLoc = getHairSpriteLocation(effectiveHairInner);
  const uniqueLeft = hasUniqueLeftHair(effectiveHairInner);
  let hairDirRow: number;
  if (uniqueLeft) {
    hairDirRow = direction === 'down' ? 0 : direction === 'right' ? 1 : direction === 'up' ? 2 : 3;
  } else {
    hairDirRow = row3;
  }
  const hairRgb = hsbToRgb(avatar.hairColor.h, avatar.hairColor.s, avatar.hairColor.b);
  drawTintedRegion(
    ctx,
    loadedAssets.images[hairLoc.sheet],
    hairLoc.x,
    hairLoc.y + hairDirRow * 32,
    16,
    32,
    BODY_OX,
    BODY_OY + hairYOffset + walkBob,
    hairRgb,
    uniqueLeft ? false : isLeft,
  );

  // zIndex 4: Hat (full, or lower 9px when masked back)
  if (hatMeta) {
    if (isMaskedBack) {
      drawTintedRegion(
        ctx,
        loadedAssets.images.hats,
        hatSx,
        hatSy + 11,
        20,
        9,
        BODY_OX - 2,
        BODY_OY + hatYOffset + 11 + walkBob,
        hatTint,
        false,
      );
    } else {
      drawTintedRegion(
        ctx,
        loadedAssets.images.hats,
        hatSx,
        hatSy,
        20,
        20,
        BODY_OX - 2,
        BODY_OY + hatYOffset + walkBob,
        hatTint,
        false,
      );
    }
  }

  // zIndex 5: Arms in front when facing front/left/right
  if (!isBack) drawArm();

  return out;
}

let thumbCanvas: HTMLCanvasElement | null = null;
let thumbCtx: CanvasRenderingContext2D | null = null;

function getThumbBuffer(w: number, h: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  if (!thumbCanvas) {
    thumbCanvas = document.createElement('canvas');
    thumbCtx = thumbCanvas.getContext('2d')!;
  }
  if (thumbCanvas.width !== w || thumbCanvas.height !== h) {
    thumbCanvas.width = w;
    thumbCanvas.height = h;
  }
  thumbCtx!.imageSmoothingEnabled = false;
  thumbCtx!.clearRect(0, 0, w, h);
  return { canvas: thumbCanvas, ctx: thumbCtx! };
}

// ── ITEM THUMBNAIL RENDERERS FOR THE CUSTOMIZER GRID ──

export function drawSkinThumb(ctx: CanvasRenderingContext2D, skinIndex: number, size: number): void {
  ctx.clearRect(0, 0, size, size);
  if (!loadedAssets) return;
  ctx.imageSmoothingEnabled = false;
  const skin = SKIN_DATA[skinIndex] ?? SKIN_DATA[0];
  const map = new Map<number, [number, number, number]>([
    [BASE_SKIN_KEYS[0], hexIntToRgb(skin.light)],
    [BASE_SKIN_KEYS[1], hexIntToRgb(skin.mid)],
    [BASE_SKIN_KEYS[2], hexIntToRgb(skin.dark)],
  ]);
  const { canvas: tmp, ctx: tctx } = getThumbBuffer(16, 16);
  drawRecoloredSlice(tctx, loadedAssets.bodyIconSlice, 0, 0, 16, 16, 0, 0, map, false);
  const scale = Math.max(1, Math.floor((size - 6) / 16));
  const dw = 16 * scale;
  const dh = 16 * scale;
  ctx.drawImage(tmp, Math.floor((size - dw) / 2), Math.floor((size - dh) / 2), dw, dh);
}

export function drawHairThumb(
  ctx: CanvasRenderingContext2D,
  hairIndex: number,
  hairColor: HsbColor,
  size: number,
): void {
  ctx.clearRect(0, 0, size, size);
  if (!loadedAssets) return;
  ctx.imageSmoothingEnabled = false;
  const inner = getHairInnerIndex(hairIndex);
  const loc = getHairSpriteLocation(inner);
  const rgb = hsbToRgb(hairColor.h, hairColor.s, hairColor.b);
  const { canvas: tmp, ctx: tctx } = getThumbBuffer(16, 20);
  drawTintedRegion(tctx, loadedAssets.images[loc.sheet], loc.x, loc.y, 16, 20, 0, 0, rgb, false);
  const scale = Math.max(1, Math.floor((size - 4) / 20));
  const dw = 16 * scale;
  const dh = 20 * scale;
  ctx.drawImage(tmp, Math.floor((size - dw) / 2), Math.floor((size - dh) / 2) + 2, dw, dh);
}

export function drawShirtThumb(
  ctx: CanvasRenderingContext2D,
  shirtIndex: number,
  gender: Gender,
  shirtColor: HsbColor,
  size: number,
  prismaticPhase = 0.25,
): void {
  ctx.clearRect(0, 0, size, size);
  if (!loadedAssets) return;
  ctx.imageSmoothingEnabled = false;
  const meta = SHIRT_DATA[shirtIndex] ?? SHIRT_DATA[0];
  const spriteIndex = gender === 'male' ? meta.male : meta.female;
  const sx = (spriteIndex % 16) * 8;
  const sy = Math.floor(spriteIndex / 16) * 32;
  const { canvas: tmp, ctx: tctx } = getThumbBuffer(8, 8);
  drawTintedRegion(tctx, loadedAssets.images.shirts, sx, sy, 8, 8, 0, 0, null, false);
  const tintRgb = meta.prismatic
    ? getPrismaticRgb(prismaticPhase)
    : hsbToRgb(shirtColor.h, shirtColor.s, shirtColor.b);
  drawTintedRegion(tctx, loadedAssets.images.shirts, sx + 128, sy, 8, 8, 0, 0, tintRgb, false);
  const scale = Math.max(2, Math.floor((size - 10) / 8));
  const dw = 8 * scale;
  const dh = 8 * scale;
  ctx.drawImage(tmp, Math.floor((size - dw) / 2), Math.floor((size - dh) / 2), dw, dh);
}

export function drawPantsThumb(
  ctx: CanvasRenderingContext2D,
  pantsIndex: number,
  pantsColor: HsbColor,
  size: number,
  prismaticPhase = 0.5,
): void {
  ctx.clearRect(0, 0, size, size);
  if (!loadedAssets) return;
  ctx.imageSmoothingEnabled = false;
  const meta = PANTS_DATA[pantsIndex] ?? PANTS_DATA[0];
  const sx = (meta.sheetIndex % 10) * 192;
  const sy = Math.floor(meta.sheetIndex / 10) * 688 + 672;
  const tintRgb: [number, number, number] | null = meta.prismatic
    ? getPrismaticRgb(prismaticPhase)
    : meta.dyeable
      ? hsbToRgb(pantsColor.h, pantsColor.s, pantsColor.b)
      : null;
  const { canvas: tmp, ctx: tctx } = getThumbBuffer(16, 16);
  drawTintedRegion(tctx, loadedAssets.images.pants, sx, sy, 16, 16, 0, 0, tintRgb, false);
  const scale = Math.max(1, Math.floor((size - 8) / 16));
  const dw = 16 * scale;
  const dh = 16 * scale;
  ctx.drawImage(tmp, Math.floor((size - dw) / 2), Math.floor((size - dh) / 2), dw, dh);
}

export function drawHatThumb(
  ctx: CanvasRenderingContext2D,
  hatIndex: number,
  size: number,
  prismaticPhase = 0.15,
): void {
  ctx.clearRect(0, 0, size, size);
  if (!loadedAssets || hatIndex < 0) return;
  ctx.imageSmoothingEnabled = false;
  const meta = HATS_DATA[hatIndex];
  if (!meta) return;
  const sx = (hatIndex % 12) * 20;
  const sy = Math.floor(hatIndex / 12) * 80;
  const tintRgb = meta.prismatic ? getPrismaticRgb(prismaticPhase) : null;
  const { canvas: tmp, ctx: tctx } = getThumbBuffer(20, 20);
  drawTintedRegion(tctx, loadedAssets.images.hats, sx, sy, 20, 20, 0, 0, tintRgb, false);
  const scale = Math.max(1, Math.floor((size - 4) / 20));
  const dw = 20 * scale;
  const dh = 20 * scale;
  ctx.drawImage(tmp, Math.floor((size - dw) / 2), Math.floor((size - dh) / 2) + 2, dw, dh);
}

export function getPlayerBackdropImage(): HTMLImageElement | null {
  return loadedAssets?.images.playerbg ?? null;
}

// ── RANDOMIZER (Authentic Stardew Valley proportions & harmonious colors) ──

function randInt(min: number, maxExclusive: number): number {
  return min + Math.floor(Math.random() * (maxExclusive - min));
}

function randomStardewColor(darken = false): HsbColor {
  let r = randInt(25, 255);
  let g = randInt(25, 255);
  let b = randInt(25, 255);
  if (darken) {
    r = Math.floor(r / 2);
    g = Math.floor(g / 2);
    b = Math.floor(b / 2);
  }
  if (Math.random() >= 0.5) r = randInt(15, 50);
  if (Math.random() >= 0.5) g = randInt(15, 50);
  if (Math.random() >= 0.5) b = randInt(15, 50);
  return rgbToHsb(r, g, b);
}

export function randomizeStardewAvatar(gender: Gender): AvatarConfig {
  const skin = Math.random() < 0.78 ? randInt(0, 7) : randInt(0, STARDEW_COUNTS.skins);
  const hat = Math.random() < 0.35 ? randInt(0, STARDEW_COUNTS.hats) : -1;
  const shirt = randInt(0, STARDEW_COUNTS.shirts);
  const pants = randInt(0, STARDEW_COUNTS.pants);
  return {
    version: 2,
    gender,
    skin,
    eyeColor: randomStardewColor(true),
    hair: randInt(0, STARDEW_COUNTS.hairs),
    hairColor: randomStardewColor(Math.random() < 0.5),
    shirt,
    shirtColor: randomStardewColor(Math.random() < 0.4),
    pants,
    pantsColor: randomStardewColor(Math.random() < 0.5),
    hat,
  };
}
