import type { ColorMatrix } from 'pixi.js';
import { hsbToRgb } from '../game/stardewSprites';
import type { HsbColor } from '../types/famon';

export type ColorblindMode = 'none' | 'protanopia' | 'deuteranopia' | 'tritanopia';

export interface ColorblindModeOption {
  id: ColorblindMode;
  label: string;
  shortTag: string;
  description: string;
}

export interface NamedHsbPreset {
  name: string;
  color: HsbColor;
}

export const COLORBLIND_STORAGE_KEY = 'famon_colorblind_mode_v1';

export const COLORBLIND_MODES: readonly ColorblindModeOption[] = [
  {
    id: 'none',
    label: 'Normal',
    shortTag: 'Sin filtro',
    description: 'Colores originales sin corrección',
  },
  {
    id: 'protanopia',
    label: 'Protanopía',
    shortTag: 'Rojo-Verde (R)',
    description: 'Corrige deficiencia de rojo separando rojos, verdes y violetas',
  },
  {
    id: 'deuteranopia',
    label: 'Deuteranopía',
    shortTag: 'Rojo-Verde (V)',
    description: 'Corrige deficiencia de verde diferenciando verdes, rojos y marrones',
  },
  {
    id: 'tritanopia',
    label: 'Tritanopía',
    shortTag: 'Azul-Amarillo',
    description: 'Corrige deficiencia de azul diferenciando azules, verdes y amarillos',
  },
] as const;

type Matrix3x3 = readonly [
  readonly [number, number, number],
  readonly [number, number, number],
  readonly [number, number, number],
];

/**
 * Derivación matemática de matrices de DALTONIZACIÓN (corrección, NO simulación):
 *
 * 1. Partimos de las matrices fisiológicas de simulación dicromática
 *    de Machado, Oliveira & Fernandes (IEEE TVCG, 2009, severidad = 1.0):
 *      C_sim = S · C_orig
 *    Todas las filas de S suman 1.0, preservando blancos y grises neutros.
 *
 * 2. Calculamos el error cromático que el ojo dicromático pierde respecto al color real:
 *      E = C_orig - C_sim = (I - S) · C_orig
 *    Para cualquier tono neutro (R = G = B), E = (0, 0, 0).
 *
 * 3. Desplazamos el error E hacia canales que la persona SÍ percibe con nitidez
 *    mediante una matriz de redistribución M_shift (principio de daltonización de
 *    Fidaner, Lin & Ozguven, 2005):
 *      C_corr = C_orig + M_shift · E = [I + M_shift · (I - S)] · C_orig
 *
 * 4. La misma matriz D se aplica de forma unificada en:
 *    - PixiJS `ColorMatrixFilter` (GPU nativo para la casa y avatares en sala)
 *    - Canvas 2D (`AvatarPreview` y miniaturas del customizador)
 *    - Colores CSS / swatches / paleta Stardew del menú UI
 *    Evita por completo CSS `filter: url(#...)`, que en macOS WKWebView omite capas
 *    WebGL y congela repintados dentro de contenedores con scroll (`overflow-y: auto`).
 */
const SIMULATION_MATRICES: Record<Exclude<ColorblindMode, 'none'>, Matrix3x3> = {
  protanopia: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  deuteranopia: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
  tritanopia: [
    [1.255528, -0.076749, -0.178779],
    [-0.078411, 0.930809, 0.147602],
    [0.004733, 0.691367, 0.3039],
  ],
};

const ERROR_SHIFT_MATRICES: Record<Exclude<ColorblindMode, 'none'>, Matrix3x3> = {
  protanopia: [
    [0, 0, 0],
    [0.7, 1, 0],
    [0.7, 0, 1],
  ],
  deuteranopia: [
    [0, 0, 0],
    [0.7, 1, 0],
    [0.7, 0, 1],
  ],
  tritanopia: [
    [0, 0, 0.7],
    [0, 0, 0.7],
    [0, 0, 0],
  ],
};

function deriveDaltonizationMatrix(sim: Matrix3x3, shift: Matrix3x3): Matrix3x3 {
  const err = [0, 1, 2].map((i) =>
    [0, 1, 2].map((j) => (i === j ? 1 : 0) - sim[i][j]),
  );

  const rows = [0, 1, 2].map((i) =>
    [0, 1, 2].map((j) => {
      const shifted =
        shift[i][0] * err[0][j] + shift[i][1] * err[1][j] + shift[i][2] * err[2][j];
      return Number(((i === j ? 1 : 0) + shifted).toFixed(6));
    }),
  );

  return [
    [rows[0][0], rows[0][1], rows[0][2]],
    [rows[1][0], rows[1][1], rows[1][2]],
    [rows[2][0], rows[2][1], rows[2][2]],
  ] as const;
}

export const DALTONIZATION_MATRICES: Record<Exclude<ColorblindMode, 'none'>, Matrix3x3> = {
  protanopia: deriveDaltonizationMatrix(
    SIMULATION_MATRICES.protanopia,
    ERROR_SHIFT_MATRICES.protanopia,
  ),
  deuteranopia: deriveDaltonizationMatrix(
    SIMULATION_MATRICES.deuteranopia,
    ERROR_SHIFT_MATRICES.deuteranopia,
  ),
  tritanopia: deriveDaltonizationMatrix(
    SIMULATION_MATRICES.tritanopia,
    ERROR_SHIFT_MATRICES.tritanopia,
  ),
};

export function getDaltonizationColorMatrix(mode: ColorblindMode): ColorMatrix | null {
  if (mode === 'none') return null;
  const m = DALTONIZATION_MATRICES[mode];
  return [
    m[0][0], m[0][1], m[0][2], 0, 0,
    m[1][0], m[1][1], m[1][2], 0, 0,
    m[2][0], m[2][1], m[2][2], 0, 0,
    0, 0, 0, 1, 0,
  ];
}

function clampByte(v: number): number {
  if (v <= 0) return 0;
  if (v >= 255) return 255;
  return Math.round(v);
}

export function daltonizeRgb(
  r: number,
  g: number,
  b: number,
  mode: ColorblindMode,
): [number, number, number] {
  if (mode === 'none') return [clampByte(r), clampByte(g), clampByte(b)];
  const m = DALTONIZATION_MATRICES[mode];
  return [
    clampByte(m[0][0] * r + m[0][1] * g + m[0][2] * b),
    clampByte(m[1][0] * r + m[1][1] * g + m[1][2] * b),
    clampByte(m[2][0] * r + m[2][1] * g + m[2][2] * b),
  ];
}

export function daltonizeHex(hex: string, mode: ColorblindMode): string {
  if (mode === 'none') return hex;
  const clean = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return hex;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const [dr, dg, db] = daltonizeRgb(r, g, b, mode);
  return `#${dr.toString(16).padStart(2, '0')}${dg.toString(16).padStart(2, '0')}${db.toString(16).padStart(2, '0')}`;
}

export function daltonizeHsbToCss(color: HsbColor, mode: ColorblindMode): string {
  const [r, g, b] = hsbToRgb(color.h, color.s, color.b);
  const [dr, dg, db] = daltonizeRgb(r, g, b, mode);
  return `rgb(${dr}, ${dg}, ${db})`;
}

export function isLightDisplayedHsb(color: HsbColor, mode: ColorblindMode): boolean {
  const [r, g, b] = hsbToRgb(color.h, color.s, color.b);
  const [dr, dg, db] = daltonizeRgb(r, g, b, mode);
  const luma = (0.299 * dr + 0.587 * dg + 0.114 * db) / 255;
  return luma > 0.6;
}

export function daltonizeCanvas2d(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  mode: ColorblindMode,
): void {
  if (mode === 'none' || width <= 0 || height <= 0) return;
  const m = DALTONIZATION_MATRICES[mode];
  const m00 = m[0][0], m01 = m[0][1], m02 = m[0][2];
  const m10 = m[1][0], m11 = m[1][1], m12 = m[1][2];
  const m20 = m[2][0], m21 = m[2][1], m22 = m[2][2];

  const imgData = ctx.getImageData(0, 0, width, height);
  const d = imgData.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) continue;
    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];
    const nr = m00 * r + m01 * g + m02 * b;
    const ng = m10 * r + m11 * g + m12 * b;
    const nb = m20 * r + m21 * g + m22 * b;
    d[i] = nr <= 0 ? 0 : nr >= 255 ? 255 : Math.round(nr);
    d[i + 1] = ng <= 0 ? 0 : ng >= 255 ? 255 : Math.round(ng);
    d[i + 2] = nb <= 0 ? 0 : nb >= 255 ? 255 : Math.round(nb);
  }
  ctx.putImageData(imgData, 0, 0);
}

const UI_THEME_BASE_COLORS: Record<string, string> = {
  '--sdv-ink': '#3b1e0e',
  '--sdv-window-bg': '#f7e4bc',
  '--sdv-window-mid': '#9a5b2c',
  '--sdv-window-hi': '#d99b52',
  '--sdv-window-lo': '#5c3116',
  '--sdv-pill-hi': '#c88642',
  '--sdv-pill-lo': '#7a441e',
  '--sdv-card-bg': '#fff4d8',
  '--sdv-card-shadow': '#e3c185',
  '--sdv-card-active-bg': '#ffe8a3',
  '--sdv-card-active-hi': '#fff7d6',
  '--sdv-card-active-lo': '#d69c42',
  '--sdv-btn-bg': '#eed19b',
  '--sdv-btn-hover': '#f7dfad',
  '--sdv-btn-lo': '#b87e3c',
  '--sdv-btn-green-bg': '#5b9e38',
  '--sdv-btn-green-hover': '#6ab043',
  '--sdv-btn-green-border': '#264215',
  '--sdv-btn-green-hi': '#8ad158',
  '--sdv-btn-green-lo': '#39691f',
  '--sdv-header-bg': '#b56f36',
  '--sdv-header-hi': '#db9a54',
  '--sdv-header-lo': '#7a441e',
  '--sdv-input-bg': '#fff8e6',
  '--sdv-input-border': '#6b3b1e',
  '--sdv-input-shadow': '#e6cc98',
  '--sdv-scroll-track': '#e5c68f',
  '--sdv-scroll-border': '#8c5527',
  '--sdv-scroll-thumb': '#a4632f',
  '--sdv-scroll-thumb-hover': '#bd773c',
  '--sdv-canvas-bg': '#efe0b8',
  '--sdv-aside-bg': '#f3ddb0',
  '--sdv-nav-bg': '#dfbc7e',
};

export function applyUiColorblindPalette(mode: ColorblindMode): void {
  if (typeof document === 'undefined') return;
  const rootStyle = document.documentElement.style;
  for (const [varName, baseHex] of Object.entries(UI_THEME_BASE_COLORS)) {
    if (mode === 'none') {
      rootStyle.removeProperty(varName);
    } else {
      rootStyle.setProperty(varName, daltonizeHex(baseHex, mode));
    }
  }
}

export const REFERENCE_COLOR_SWATCHES: readonly { name: string; hex: string }[] = [
  { name: 'Rojo', hex: '#d93636' },
  { name: 'Naranja', hex: '#e68029' },
  { name: 'Amarillo', hex: '#ebc52f' },
  { name: 'Verde', hex: '#42ad54' },
  { name: 'Azul', hex: '#2f67b5' },
  { name: 'Violeta', hex: '#8f54c7' },
];

export function isValidColorblindMode(value: unknown): value is ColorblindMode {
  return (
    value === 'none' ||
    value === 'protanopia' ||
    value === 'deuteranopia' ||
    value === 'tritanopia'
  );
}

export function loadColorblindMode(): ColorblindMode {
  try {
    const raw = localStorage.getItem(COLORBLIND_STORAGE_KEY);
    if (isValidColorblindMode(raw)) {
      return raw;
    }
  } catch {
    // Ignore storage access errors
  }
  return 'none';
}

export function saveColorblindMode(mode: ColorblindMode): void {
  try {
    localStorage.setItem(COLORBLIND_STORAGE_KEY, mode);
  } catch {
    // Ignore storage access errors
  }
}

/**
 * Compara dos colores HSB tolerando pequeñas diferencias de redondeo y
 * gestionando la circularidad del tono (0° == 360°) y los tonos acromáticos (S ~ 0).
 */
export function isHsbNear(a: HsbColor, b: HsbColor, tolerance = 4): boolean {
  if (Math.abs(a.s - b.s) > tolerance || Math.abs(a.b - b.b) > tolerance) {
    return false;
  }
  if (a.s <= tolerance && b.s <= tolerance) {
    return true;
  }
  const rawDiff = Math.abs((((a.h % 360) + 360) % 360) - (((b.h % 360) + 360) % 360));
  const hueDiff = Math.min(rawDiff, 360 - rawDiff);
  return hueDiff <= tolerance;
}

/**
 * Genera un nombre descriptivo legible en español para cualquier color HSB
 * personalizado (cuando el usuario mueve los sliders T/S/B fuera de un preset).
 */
export function describeHsbColor(color: HsbColor): string {
  const h = ((Math.round(color.h) % 360) + 360) % 360;
  const s = Math.max(0, Math.min(100, Math.round(color.s)));
  const b = Math.max(0, Math.min(100, Math.round(color.b)));

  // Neutros / acromáticos
  if (b <= 12) return 'Negro';
  if (s <= 12 || (s <= 18 && b <= 24)) {
    if (b >= 90) return 'Blanco';
    if (b >= 70) return 'Gris claro';
    if (b >= 35) return 'Gris';
    return 'Gris oscuro';
  }

  // Casos perceptuales especiales (marrón, beige, crema, oliva)
  if (h >= 12 && h < 45) {
    if (b <= 32) return 'Marrón oscuro';
    if (b <= 58 && s >= 25) return 'Marrón';
    if (b >= 80 && s <= 35) return 'Beige';
  }
  if (h >= 45 && h < 75) {
    if (b <= 58 && s >= 25) return 'Verde oliva';
    if (b >= 85 && s <= 32) return 'Crema';
  }

  // Clasificación cromática por matiz (H)
  let base: string;
  if (h < 12 || h >= 345) {
    base = b >= 75 && s <= 48 ? 'Rosa' : 'Rojo';
  } else if (h < 38) {
    base = 'Naranja';
  } else if (h < 66) {
    base = 'Amarillo';
  } else if (h < 95) {
    base = 'Verde lima';
  } else if (h < 155) {
    base = 'Verde';
  } else if (h < 185) {
    base = 'Turquesa';
  } else if (h < 210) {
    base = b >= 72 && s >= 35 ? 'Azul cielo' : 'Celeste';
  } else if (h < 248) {
    base = 'Azul';
  } else if (h < 285) {
    base = 'Violeta';
  } else if (h < 318) {
    base = 'Púrpura';
  } else {
    base = 'Rosa';
  }

  // Calificador de brillo / claridad (sin duplicar si ya es compuesto)
  if (base === 'Azul cielo' || base === 'Verde lima') {
    return base;
  }
  if (b <= 42) {
    return `${base} oscuro`;
  }
  if (b >= 80 && s <= 42) {
    return `${base} claro`;
  }
  return base;
}
