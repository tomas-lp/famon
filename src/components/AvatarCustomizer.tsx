import { useEffect, useMemo, useRef, useState } from 'react';
import {
  HATS_DATA,
  PANTS_DATA,
  SHIRT_DATA,
  areStardewSpritesLoaded,
  drawHairThumb,
  drawHatThumb,
  drawPantsThumb,
  drawShirtThumb,
  drawSkinThumb,
  loadStardewSprites,
  randomizeStardewAvatar,
  subscribeStardewSpritesLoaded,
} from '../game/stardewSprites';
import {
  daltonizeCanvas2d,
  daltonizeHex,
  daltonizeHsbToCss,
  describeHsbColor,
  isHsbNear,
  isLightDisplayedHsb,
  type ColorblindMode,
  type NamedHsbPreset,
} from '../lib/colorAccessibility';
import {
  STARDEW_COUNTS,
  type AvatarConfig,
  type Direction,
  type Gender,
  type HsbColor,
} from '../types/famon';
import { AvatarPreview } from './AvatarPreview';

type CategoryId = 'body' | 'hair' | 'shirt' | 'pants' | 'hat';

interface AvatarCustomizerProps {
  avatar: AvatarConfig;
  name: string;
  colorblindMode?: ColorblindMode;
  onChangeAvatar: (avatar: AvatarConfig) => void;
  onChangeName: (name: string) => void;
}

const DIRECTIONS: readonly Direction[] = ['down', 'right', 'up', 'left'];

const UI_SPRITE_RECTS = {
  hat: { x: 0, y: 30, w: 20, h: 20 },
  hair: { x: 20, y: 30, w: 20, h: 20 },
  shirt: { x: 40, y: 30, w: 20, h: 20 },
  pants: { x: 60, y: 30, w: 20, h: 20 },
  body: { x: 80, y: 30, w: 20, h: 20 },
  shuffle: { x: 90, y: 0, w: 10, h: 10 },
  male: { x: 0, y: 50, w: 14, h: 16 },
  female: { x: 14, y: 50, w: 14, h: 16 },
  left: { x: 28, y: 50, w: 12, h: 11 },
  right: { x: 40, y: 50, w: 12, h: 11 },
  turnLeft: { x: 52, y: 50, w: 20, h: 12 },
  turnRight: { x: 72, y: 50, w: 20, h: 12 },
} as const;

type UiSpriteName = keyof typeof UI_SPRITE_RECTS;

function SdvUiIcon({
  name,
  scale = 1,
  className = '',
}: {
  name: UiSpriteName;
  scale?: number;
  className?: string;
}) {
  const { x, y, w, h } = UI_SPRITE_RECTS[name];
  return (
    <span
      aria-hidden="true"
      className={`inline-block shrink-0 ${className}`}
      style={{
        width: w * scale,
        height: h * scale,
        backgroundImage: 'url("/sprites/stardew/ui.png")',
        backgroundRepeat: 'no-repeat',
        backgroundSize: `${100 * scale}px ${66 * scale}px`,
        backgroundPosition: `${-x * scale}px ${-y * scale}px`,
        imageRendering: 'pixelated',
      }}
    />
  );
}

const CATEGORIES: { id: CategoryId; label: string; icon: UiSpriteName }[] = [
  { id: 'body', label: 'Piel', icon: 'body' },
  { id: 'hair', label: 'Pelo', icon: 'hair' },
  { id: 'shirt', label: 'Camisa', icon: 'shirt' },
  { id: 'pants', label: 'Pantalón', icon: 'pants' },
  { id: 'hat', label: 'Sombrero', icon: 'hat' },
];

const EYE_PRESETS: readonly NamedHsbPreset[] = [
  { name: 'Castaño', color: { h: 11, s: 57, b: 47 } },
  { name: 'Azul océano', color: { h: 210, s: 70, b: 65 } },
  { name: 'Verde bosque', color: { h: 135, s: 65, b: 50 } },
  { name: 'Ámbar avellana', color: { h: 35, s: 75, b: 62 } },
  { name: 'Violeta amatista', color: { h: 280, s: 60, b: 62 } },
  { name: 'Gris carbón', color: { h: 0, s: 0, b: 22 } },
];

const HAIR_PRESETS: readonly NamedHsbPreset[] = [
  { name: 'Castaño cobrizo', color: { h: 14, s: 74, b: 75 } },
  { name: 'Marrón café', color: { h: 28, s: 72, b: 42 } },
  { name: 'Rubio dorado', color: { h: 45, s: 68, b: 92 } },
  { name: 'Negro azabache', color: { h: 220, s: 18, b: 20 } },
  { name: 'Gris plateado', color: { h: 215, s: 12, b: 88 } },
  { name: 'Rosa intenso', color: { h: 335, s: 65, b: 92 } },
  { name: 'Celeste cielo', color: { h: 195, s: 75, b: 85 } },
  { name: 'Lila lavanda', color: { h: 272, s: 62, b: 82 } },
];

const CLOTHING_PRESETS: readonly NamedHsbPreset[] = [
  { name: 'Rojo carmesí', color: { h: 0, s: 75, b: 85 } },
  { name: 'Naranja mandarina', color: { h: 28, s: 82, b: 90 } },
  { name: 'Amarillo girasol', color: { h: 48, s: 80, b: 92 } },
  { name: 'Verde hoja', color: { h: 130, s: 62, b: 68 } },
  { name: 'Azul mezclilla', color: { h: 215, s: 74, b: 71 } },
  { name: 'Violeta ciruela', color: { h: 270, s: 58, b: 78 } },
  { name: 'Blanco crema', color: { h: 0, s: 0, b: 96 } },
  { name: 'Gris carbón', color: { h: 220, s: 18, b: 24 } },
];

export function AvatarCustomizer({
  avatar,
  name,
  colorblindMode = 'none',
  onChangeAvatar,
  onChangeName,
}: AvatarCustomizerProps) {
  const [category, setCategory] = useState<CategoryId>('body');
  const [dirIdx, setDirIdx] = useState(0);
  const [walking, setWalking] = useState(false);
  const [spritesReady, setSpritesReady] = useState(() => areStardewSpritesLoaded());
  const gridRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (spritesReady) return;
    void loadStardewSprites().catch(() => {});
    return subscribeStardewSpritesLoaded(() => setSpritesReady(true));
  }, [spritesReady]);

  const direction = DIRECTIONS[dirIdx];

  const turnLeft = () => setDirIdx((i) => (i + 1) % DIRECTIONS.length);
  const turnRight = () => setDirIdx((i) => (i + DIRECTIONS.length - 1) % DIRECTIONS.length);

  const handleGender = (gender: Gender) => {
    if (avatar.gender === gender) return;
    onChangeAvatar({ ...avatar, gender });
  };

  const handleRandomize = () => {
    onChangeAvatar(randomizeStardewAvatar(avatar.gender));
  };

  // Item indices for each category
  const itemIndices = useMemo(() => {
    switch (category) {
      case 'body':
        return Array.from({ length: STARDEW_COUNTS.skins }, (_, i) => i);
      case 'hair':
        return Array.from({ length: STARDEW_COUNTS.hairs }, (_, i) => i);
      case 'shirt':
        return Array.from({ length: STARDEW_COUNTS.shirts }, (_, i) => i);
      case 'pants':
        return Array.from({ length: STARDEW_COUNTS.pants }, (_, i) => i);
      case 'hat':
        return [-1, ...Array.from({ length: STARDEW_COUNTS.hats }, (_, i) => i)];
    }
  }, [category]);

  const currentValue =
    category === 'body'
      ? avatar.skin
      : category === 'hair'
        ? avatar.hair
        : category === 'shirt'
          ? avatar.shirt
          : category === 'pants'
            ? avatar.pants
            : avatar.hat;

  const setItemValue = (val: number) => {
    switch (category) {
      case 'body':
        onChangeAvatar({ ...avatar, skin: val });
        break;
      case 'hair':
        onChangeAvatar({ ...avatar, hair: val });
        break;
      case 'shirt':
        onChangeAvatar({ ...avatar, shirt: val });
        break;
      case 'pants':
        onChangeAvatar({ ...avatar, pants: val });
        break;
      case 'hat':
        onChangeAvatar({ ...avatar, hat: val });
        break;
    }
  };

  const stepItem = (delta: number) => {
    if (itemIndices.length === 0) return;
    const pos = itemIndices.indexOf(currentValue);
    const nextPos =
      pos === -1
        ? 0
        : (pos + delta + itemIndices.length) % itemIndices.length;
    setItemValue(itemIndices[nextPos]);
  };

  // Keep selected tile visible when switching category or stepping
  useEffect(() => {
    const container = gridRef.current;
    if (!container) return;
    const activeEl = container.querySelector<HTMLElement>('[data-active="true"]');
    if (activeEl) {
      activeEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [category, currentValue]);

  // Active item metadata & color slider config
  const shirtMeta = SHIRT_DATA[avatar.shirt] ?? SHIRT_DATA[0];
  const pantsMeta = PANTS_DATA[avatar.pants] ?? PANTS_DATA[0];
  const hatMeta = avatar.hat >= 0 ? HATS_DATA[avatar.hat] ?? null : null;

  const currentPosLabel = (() => {
    if (category === 'hat') {
      return avatar.hat < 0 ? 'Sin sombrero' : `Sombrero #${avatar.hat + 1} / ${STARDEW_COUNTS.hats}`;
    }
    const labelMap: Record<Exclude<CategoryId, 'hat'>, string> = {
      body: 'Piel',
      hair: 'Pelo',
      shirt: 'Camisa',
      pants: 'Pantalón',
    };
    const totalMap: Record<Exclude<CategoryId, 'hat'>, number> = {
      body: STARDEW_COUNTS.skins,
      hair: STARDEW_COUNTS.hairs,
      shirt: STARDEW_COUNTS.shirts,
      pants: STARDEW_COUNTS.pants,
    };
    return `${labelMap[category]} #${currentValue + 1} / ${totalMap[category]}`;
  })();

  return (
    <div className="flex-1 min-h-0 flex flex-col p-2.5 gap-2 overflow-hidden">
      {/* ── TOP HERO: STARDEW PORTRAIT STAGE + IDENTITY ── */}
      <div className="sdv-card p-2 flex gap-2.5 shrink-0">
        {/* Portrait + Turn / Walk / Randomize controls */}
        <div className="flex flex-col items-center gap-1.5 shrink-0">
          <div className="relative">
            <AvatarPreview
              avatar={avatar}
              direction={direction}
              walking={walking}
              colorblindMode={colorblindMode}
            />
            <button
              type="button"
              onClick={handleRandomize}
              className="absolute -top-1.5 -right-1.5 w-7 h-7 sdv-btn flex items-center justify-center cursor-pointer"
              title="Personaje aleatorio"
            >
              <SdvUiIcon name="shuffle" scale={1.8} />
            </button>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={turnLeft}
              className="h-6 px-1.5 sdv-btn flex items-center justify-center cursor-pointer"
              title="Girar a la izquierda"
            >
              <SdvUiIcon name="turnLeft" scale={1.1} />
            </button>
            <button
              type="button"
              onClick={() => setWalking((w) => !w)}
              className={`h-6 px-1.5 font-pixel text-[8px] cursor-pointer ${
                walking ? 'sdv-btn-green' : 'sdv-btn text-[#6e3f1d]'
              }`}
              title={walking ? 'Detener caminata' : 'Previsualizar caminata'}
            >
              {walking ? '⏸' : '▶'}
            </button>
            <button
              type="button"
              onClick={turnRight}
              className="h-6 px-1.5 sdv-btn flex items-center justify-center cursor-pointer"
              title="Girar a la derecha"
            >
              <SdvUiIcon name="turnRight" scale={1.1} />
            </button>
          </div>
        </div>

        {/* Name + Gender */}
        <div className="flex-1 min-w-0 flex flex-col justify-center gap-3 py-0.5">
          <div className="space-y-1">
            <label className="block font-pixel text-[8px] text-[#6e3f1d] tracking-wide">
              TU NOMBRE
            </label>
            <input
              value={name}
              onChange={(e) => onChangeName(e.target.value.slice(0, 16))}
              placeholder="Granjero"
              className="w-full sdv-input px-2 py-1 text-sm font-bold outline-none"
            />
          </div>

          <div className="space-y-1">
            <span className="block font-pixel text-[8px] text-[#6e3f1d] tracking-wide">
              CUERPO
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => handleGender('male')}
                className={`h-8 flex items-center justify-center gap-1.5 text-xs font-bold cursor-pointer ${
                  avatar.gender === 'male'
                    ? 'sdv-card-active text-[#3b1e0e] ring-1 ring-[#b45309]'
                    : 'sdv-btn text-[#6e3f1d] opacity-75 hover:opacity-100'
                }`}
              >
                <SdvUiIcon name="male" scale={1.15} />
                <span>Chico</span>
              </button>
              <button
                type="button"
                onClick={() => handleGender('female')}
                className={`h-8 flex items-center justify-center gap-1.5 text-xs font-bold cursor-pointer ${
                  avatar.gender === 'female'
                    ? 'sdv-card-active text-[#3b1e0e] ring-1 ring-[#b45309]'
                    : 'sdv-btn text-[#6e3f1d] opacity-75 hover:opacity-100'
                }`}
              >
                <SdvUiIcon name="female" scale={1.15} />
                <span>Chica</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* ── CATEGORY BAR (5 OFFICIAL STARDEW SPRITE ICONS) ── */}
      <div className="grid grid-cols-5 gap-1 shrink-0">
        {CATEGORIES.map((cat) => {
          const active = category === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategory(cat.id)}
              className={`py-1.5 px-0.5 flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
                active ? 'sdv-card-active text-[#3b1e0e]' : 'sdv-btn text-[#6e3f1d]'
              }`}
              title={cat.label}
            >
              <SdvUiIcon name={cat.icon} scale={1.1} />
              <span className="font-pixel text-[7px] leading-none truncate max-w-full">
                {cat.label}
              </span>
            </button>
          );
        })}
      </div>

      {/* ── ACTIVE CATEGORY WORKSPACE ── */}
      <div className="flex-1 min-h-0 sdv-card p-2 flex flex-col gap-2 overflow-hidden">
        {/* Stepper */}
        <div className="flex items-center justify-between gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => stepItem(-1)}
            className="w-7 h-7 sdv-btn flex items-center justify-center cursor-pointer shrink-0"
            title="Anterior"
          >
            <SdvUiIcon name="left" scale={1.3} />
          </button>

          <span className="min-w-0 flex-1 text-center font-pixel text-[9px] text-[#3b1e0e] truncate">
            {currentPosLabel}
          </span>

          <button
            type="button"
            onClick={() => stepItem(1)}
            className="w-7 h-7 sdv-btn flex items-center justify-center cursor-pointer shrink-0"
            title="Siguiente"
          >
            <SdvUiIcon name="right" scale={1.3} />
          </button>
        </div>

        {/* Scrollable Sprite Grid */}
        <div
          ref={gridRef}
          className={`flex-1 min-h-0 overflow-y-auto famon-scroll pr-1 grid gap-1.5 content-start ${
            category === 'body' ? 'grid-cols-6' : 'grid-cols-5'
          }`}
        >
          {itemIndices.map((idx) => {
            const isSelected = idx === currentValue;
            return (
              <SpriteGridTile
                key={`${category}-${idx}`}
                category={category}
                index={idx}
                selected={isSelected}
                spritesReady={spritesReady}
                gender={avatar.gender}
                hairColor={avatar.hairColor}
                shirtColor={avatar.shirtColor}
                pantsColor={avatar.pantsColor}
                colorblindMode={colorblindMode}
                onSelect={() => setItemValue(idx)}
              />
            );
          })}
        </div>

        {/* ── CONTEXTUAL STARDEW HSB COLOR MIXER ── */}
        {category === 'body' && (
          <HsbColorPanel
            title="COLOR DE OJOS"
            color={avatar.eyeColor}
            presets={EYE_PRESETS}
            colorblindMode={colorblindMode}
            onChange={(eyeColor) => onChangeAvatar({ ...avatar, eyeColor })}
          />
        )}

        {category === 'hair' && (
          <HsbColorPanel
            title="COLOR DE PELO"
            color={avatar.hairColor}
            presets={HAIR_PRESETS}
            colorblindMode={colorblindMode}
            onChange={(hairColor) => onChangeAvatar({ ...avatar, hairColor })}
          />
        )}

        {category === 'shirt' && shirtMeta.dyeable && !shirtMeta.prismatic && (
          <HsbColorPanel
            title="COLOR DE CAMISA"
            color={avatar.shirtColor}
            presets={CLOTHING_PRESETS}
            colorblindMode={colorblindMode}
            onChange={(shirtColor) => onChangeAvatar({ ...avatar, shirtColor })}
          />
        )}

        {category === 'shirt' && shirtMeta.prismatic && (
          <div className="pt-1.5 border-t-2 border-[#dfc28d] text-[11px] text-[#7a4b25] shrink-0">
            Esta camisa cambia de color prismáticamente.
          </div>
        )}

        {category === 'pants' && pantsMeta.dyeable && !pantsMeta.prismatic && (
          <HsbColorPanel
            title="COLOR DE PANTALÓN"
            color={avatar.pantsColor}
            presets={CLOTHING_PRESETS}
            colorblindMode={colorblindMode}
            onChange={(pantsColor) => onChangeAvatar({ ...avatar, pantsColor })}
          />
        )}

        {category === 'pants' && pantsMeta.prismatic && (
          <div className="pt-1.5 border-t-2 border-[#dfc28d] text-[11px] text-[#7a4b25] shrink-0">
            Este pantalón tiene efecto prismático animado.
          </div>
        )}

        {category === 'hat' && hatMeta?.prismatic && (
          <div className="pt-1.5 border-t-2 border-[#dfc28d] text-[11px] text-[#7a4b25] shrink-0">
            Sombrero prismático con brillo arcoíris.
          </div>
        )}
      </div>
    </div>
  );
}

// ── LAZY-PAINTED PIXEL SPRITE TILE ──

interface SpriteGridTileProps {
  category: CategoryId;
  index: number;
  selected: boolean;
  spritesReady: boolean;
  gender: Gender;
  hairColor: HsbColor;
  shirtColor: HsbColor;
  pantsColor: HsbColor;
  colorblindMode: ColorblindMode;
  onSelect: () => void;
}

const TILE_PX = 42;

function SpriteGridTile({
  category,
  index,
  selected,
  spritesReady,
  gender,
  hairColor,
  shirtColor,
  pantsColor,
  colorblindMode,
  onSelect,
}: SpriteGridTileProps) {
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = btnRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisible(true);
        }
      },
      { rootMargin: '80px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const shirtIsDyeable = category === 'shirt' && Boolean(SHIRT_DATA[index]?.dyeable);
  const pantsIsDyeable = category === 'pants' && Boolean(PANTS_DATA[index]?.dyeable);

  // Only re-paint when relevant color actually affects this tile!
  const tintKey =
    category === 'hair'
      ? `${hairColor.h},${hairColor.s},${hairColor.b}`
      : shirtIsDyeable
        ? `${shirtColor.h},${shirtColor.s},${shirtColor.b}`
        : pantsIsDyeable
          ? `${pantsColor.h},${pantsColor.s},${pantsColor.b}`
          : '';

  useEffect(() => {
    if (!visible || !spritesReady || index < 0) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    switch (category) {
      case 'body':
        drawSkinThumb(ctx, index, TILE_PX);
        break;
      case 'hair':
        drawHairThumb(ctx, index, hairColor, TILE_PX);
        break;
      case 'shirt':
        drawShirtThumb(ctx, index, gender, shirtColor, TILE_PX);
        break;
      case 'pants':
        drawPantsThumb(ctx, index, pantsColor, TILE_PX);
        break;
      case 'hat':
        drawHatThumb(ctx, index, TILE_PX);
        break;
    }
    daltonizeCanvas2d(ctx, TILE_PX, TILE_PX, colorblindMode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, spritesReady, category, index, gender, tintKey, colorblindMode]);

  const title =
    index < 0
      ? 'Sin sombrero'
      : category === 'body'
        ? `Tono de piel #${index + 1}`
        : category === 'hair'
          ? `Peinado #${index + 1}`
          : category === 'shirt'
            ? `Camisa #${index + 1}${SHIRT_DATA[index]?.dyeable ? ' (Teñible)' : ''}`
            : category === 'pants'
              ? `Pantalón #${index + 1}${PANTS_DATA[index]?.dyeable ? ' (Teñible)' : ''}`
              : `Sombrero #${index + 1}`;

  return (
    <button
      ref={btnRef}
      type="button"
      data-active={selected ? 'true' : undefined}
      onClick={onSelect}
      title={title}
      className={`aspect-square rounded-[3px] flex items-center justify-center relative cursor-pointer transition-transform ${
        selected
          ? 'bg-[#ffe08a] border-2 border-[#3b1e0e] shadow-[inset_1px_1px_0_#fff9db,inset_-1px_-1px_0_#c68526] ring-1 ring-[#b45309]'
          : 'bg-[#fdf1d4] border-2 border-[#b5874c] hover:bg-[#fff9e8] hover:border-[#6e3f1d]'
      }`}
    >
      {index < 0 ? (
        <span className="font-pixel text-xs text-[#8a5a30]">✕</span>
      ) : (
        <canvas
          ref={canvasRef}
          width={TILE_PX}
          height={TILE_PX}
          className="w-full h-full block"
          style={{ imageRendering: 'pixelated' }}
        />
      )}
      {shirtIsDyeable && (
        <span
          className="absolute bottom-0.5 right-0.5 w-2 h-2 rounded-[1px] border border-[#3b1e0e]/70"
          style={{ background: daltonizeHsbToCss(shirtColor, colorblindMode) }}
        />
      )}
      {pantsIsDyeable && (
        <span
          className="absolute bottom-0.5 right-0.5 w-2 h-2 rounded-[1px] border border-[#3b1e0e]/70"
          style={{ background: daltonizeHsbToCss(pantsColor, colorblindMode) }}
        />
      )}
    </button>
  );
}

// ── STARDEW HSB COLOR MIXER (PRESETS + H / S / B SLIDERS) ──

const HUE_STOPS = ['#ff0000', '#ffff00', '#00ff00', '#00ffff', '#0000ff', '#ff00ff', '#ff0000'] as const;

function HsbColorPanel({
  title,
  color,
  presets,
  colorblindMode,
  onChange,
}: {
  title: string;
  color: HsbColor;
  presets: readonly NamedHsbPreset[];
  colorblindMode: ColorblindMode;
  onChange: (next: HsbColor) => void;
}) {
  const [hoveredPreset, setHoveredPreset] = useState<NamedHsbPreset | null>(null);

  const activePreset = useMemo(
    () => presets.find((p) => isHsbNear(p.color, color)) ?? null,
    [presets, color],
  );

  const displayedPreset = hoveredPreset ?? activePreset;
  const displayedName = displayedPreset?.name ?? describeHsbColor(color);
  const currentCss = daltonizeHsbToCss(color, colorblindMode);
  const displayedSwatchCss = hoveredPreset
    ? daltonizeHsbToCss(hoveredPreset.color, colorblindMode)
    : currentCss;
  const hueGradient = `linear-gradient(90deg, ${HUE_STOPS.map((stop) => daltonizeHex(stop, colorblindMode)).join(', ')})`;
  const satLeft = daltonizeHsbToCss({ h: color.h, s: 0, b: color.b }, colorblindMode);
  const satRight = daltonizeHsbToCss({ h: color.h, s: 100, b: color.b }, colorblindMode);
  const briLeft = daltonizeHsbToCss({ h: color.h, s: color.s, b: 0 }, colorblindMode);
  const briRight = daltonizeHsbToCss({ h: color.h, s: color.s, b: 100 }, colorblindMode);

  return (
    <div className="pt-1.5 border-t-2 border-[#dfc28d] space-y-1.5 shrink-0">
      <div className="flex items-center justify-between gap-2 min-w-0">
        <span className="font-pixel text-[8px] text-[#6e3f1d] shrink-0">{title}</span>
        <div
          className="flex items-center gap-1.5 min-w-0 px-1.5 py-0.5 bg-[#f7e4bc] border border-[#b5874c] rounded-[2px]"
          aria-live="polite"
        >
          <span
            className="w-3 h-3 rounded-[2px] border border-[#3b1e0e] shrink-0"
            style={{ backgroundColor: displayedSwatchCss }}
          />
          <span className="text-[11px] font-bold text-[#3b1e0e] leading-tight truncate">
            {displayedName}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-1.5 flex-wrap">
        {presets.map((preset) => {
          const active = isHsbNear(preset.color, color);
          const checkStroke = isLightDisplayedHsb(preset.color, colorblindMode) ? '#3b1e0e' : '#fff8e6';
          return (
            <button
              key={preset.name}
              type="button"
              onClick={() => onChange({ ...preset.color })}
              onMouseEnter={() => setHoveredPreset(preset)}
              onMouseLeave={() =>
                setHoveredPreset((prev) => (prev?.name === preset.name ? null : prev))
              }
              onFocus={() => setHoveredPreset(preset)}
              onBlur={() =>
                setHoveredPreset((prev) => (prev?.name === preset.name ? null : prev))
              }
              className={`w-5 h-5 rounded-[2px] flex items-center justify-center cursor-pointer transition-transform ${
                active
                  ? 'border-2 border-[#3b1e0e] scale-110 ring-1 ring-[#fff8e6]'
                  : 'border border-[#6e3f1d] hover:scale-105 hover:border-[#3b1e0e]'
              }`}
              style={{ backgroundColor: daltonizeHsbToCss(preset.color, colorblindMode) }}
              title={preset.name}
              aria-label={preset.name}
              aria-pressed={active}
            >
              {active && (
                <svg
                  viewBox="0 0 12 12"
                  className="w-3 h-3 pointer-events-none"
                  aria-hidden="true"
                >
                  <path
                    d="M2.2 6.2 4.8 8.8 9.8 3.4"
                    fill="none"
                    stroke={checkStroke}
                    strokeWidth="2.2"
                    strokeLinecap="square"
                    strokeLinejoin="miter"
                  />
                </svg>
              )}
            </button>
          );
        })}
      </div>

      <div className="space-y-1">
        <SliderRow
          label="T"
          value={color.h}
          max={360}
          gradient={hueGradient}
          onChange={(h) => onChange({ ...color, h })}
        />
        <SliderRow
          label="S"
          value={color.s}
          max={100}
          gradient={`linear-gradient(90deg, ${satLeft}, ${satRight})`}
          onChange={(s) => onChange({ ...color, s })}
        />
        <SliderRow
          label="B"
          value={color.b}
          max={100}
          gradient={`linear-gradient(90deg, ${briLeft}, ${briRight})`}
          onChange={(b) => onChange({ ...color, b })}
        />
      </div>
    </div>
  );
}

function SliderRow({
  label,
  value,
  max,
  gradient,
  onChange,
}: {
  label: string;
  value: number;
  max: number;
  gradient: string;
  onChange: (val: number) => void;
}) {
  return (
    <label className="flex items-center gap-2">
      <span className="w-3 font-pixel text-[8px] text-[#6e3f1d] text-center shrink-0">
        {label}
      </span>
      <input
        type="range"
        min={0}
        max={max}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="sdv-range flex-1"
        style={{ background: gradient }}
      />
      <span className="w-7 text-right font-pixel text-[8px] text-[#5c3116] tabular-nums shrink-0">
        {value}
      </span>
    </label>
  );
}
