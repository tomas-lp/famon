import type { HsbColor } from '../types/famon';

export type ColorblindMode = 'none' | 'protanopia' | 'deuteranopia' | 'tritanopia';

export interface ColorblindModeOption {
  id: ColorblindMode;
  label: string;
  shortTag: string;
  description: string;
  filterId: string | null;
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
    filterId: null,
  },
  {
    id: 'protanopia',
    label: 'Protanopía',
    shortTag: 'Rojo-Verde (R)',
    description: 'Corrige deficiencia de rojo separando rojos, verdes y violetas',
    filterId: 'famon-daltonize-protanopia',
  },
  {
    id: 'deuteranopia',
    label: 'Deuteranopía',
    shortTag: 'Rojo-Verde (V)',
    description: 'Corrige deficiencia de verde diferenciando verdes, rojos y marrones',
    filterId: 'famon-daltonize-deuteranopia',
  },
  {
    id: 'tritanopia',
    label: 'Tritanopía',
    shortTag: 'Azul-Amarillo',
    description: 'Corrige deficiencia de azul diferenciando azules, verdes y amarillos',
    filterId: 'famon-daltonize-tritanopia',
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
 * 1. Partimos de las matrices fisiológicas de simulación dicromática en RGB lineal
 *    de Machado, Oliveira & Fernandes (IEEE TVCG, 2009, severidad = 1.0):
 *      C_sim = S · C_orig
 *    Todas las filas de S suman 1.0, preservando blancos y grises neutros.
 *
 * 2. Calculamos el error cromático que el ojo dicromático pierde respecto al color real:
 *      E = C_orig - C_sim = (I - S) · C_orig
 *    Para cualquier tono neutro (R = G = B), E = (0, 0, 0).
 *
 * 3. Desplazamos el error E hacia canales que la persona SÍ percibe con nitidez
 *    mediante una matriz de redistribución M_shift (principio de daltonización LMS de
 *    Fidaner, Lin & Ozguven, 2005):
 *      C_corr = C_orig + M_shift · E = [I + M_shift · (I - S)] · C_orig
 *
 *    - Protanopía (pérdida de conos L / rojo):
 *      M_shift = [[0, 0, 0], [0.7, 1, 0], [0.7, 0, 1]]
 *      Desplaza el error perdido del canal rojo hacia verde y azul perceptibles.
 *      Resultado D_protan:
 *        R' =  1.000000·R + 0.000000·G + 0.000000·B
 *        G' =  0.478897·R + 0.476911·G + 0.044192·B
 *        B' =  0.597282·R - 0.688692·G + 1.091410·B
 *
 *    - Deuteranopía (pérdida de conos M / verde):
 *      M_shift = [[0, 0, 0], [0.7, 1, 0], [0.7, 0, 1]]
 *      Traslada la confusión rojo-verde hacia el eje azul y contraste de luminancia.
 *      Resultado D_deutan:
 *        R' =  1.000000·R + 0.000000·G + 0.000000·B
 *        G' =  0.162790·R + 0.725047·G + 0.112165·B
 *        B' =  0.454695·R - 0.645392·G + 1.190697·B
 *
 *    - Tritanopía (pérdida de conos S / azul):
 *      M_shift = [[0, 0, 0.7], [0, 0, 0.7], [0, 0, 0]]
 *      Traslada el error perdido del canal azul hacia los canales rojo y verde intactos.
 *      Resultado D_tritan:
 *        R' =  0.996687·R - 0.483957·G + 0.487270·B
 *        G' = -0.003313·R + 0.516043·G + 0.487270·B
 *        B' =  0.000000·R + 0.000000·G + 1.000000·B
 *
 * 4. La fila alfa se mantiene como identidad (0 0 0 1 0) para conservar intacta
 *    la transparencia de la ventana (bg-transparent) y los sprites pixel art.
 *    Los filtros SVG utilizan color-interpolation-filters="linearRGB" para coincidir
 *    exactamente con el espacio lineal del modelo de Machado (2009).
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

function deriveDaltonizationFeColorMatrix(sim: Matrix3x3, shift: Matrix3x3): string {
  const err: number[][] = [0, 1, 2].map((i) =>
    [0, 1, 2].map((j) => (i === j ? 1 : 0) - sim[i][j]),
  );

  const correctedRows = [0, 1, 2].map((i) =>
    [0, 1, 2].map((j) => {
      const shifted =
        shift[i][0] * err[0][j] + shift[i][1] * err[1][j] + shift[i][2] * err[2][j];
      return (i === j ? 1 : 0) + shifted;
    }),
  );

  const fmt = (n: number) => Number(n.toFixed(6)).toString();
  const rgbRows = correctedRows.map((row) => `${fmt(row[0])} ${fmt(row[1])} ${fmt(row[2])} 0 0`);
  return [...rgbRows, '0 0 0 1 0'].join('\n');
}

export const DALTONIZATION_FILTER_DEFS: readonly {
  mode: Exclude<ColorblindMode, 'none'>;
  id: string;
  matrix: string;
}[] = (['protanopia', 'deuteranopia', 'tritanopia'] as const).map((mode) => ({
  mode,
  id: `famon-daltonize-${mode}`,
  matrix: deriveDaltonizationFeColorMatrix(SIMULATION_MATRICES[mode], ERROR_SHIFT_MATRICES[mode]),
}));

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

export function getColorblindFilterCss(mode: ColorblindMode): string | undefined {
  if (mode === 'none') return undefined;
  return `url(#famon-daltonize-${mode})`;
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
