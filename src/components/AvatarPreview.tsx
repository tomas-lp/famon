import { useEffect, useRef, useState } from 'react';
import {
  areStardewSpritesLoaded,
  avatarHasPrismatic,
  getPlayerBackdropImage,
  loadStardewSprites,
  renderStardewAvatarCanvas,
  subscribeStardewSpritesLoaded,
} from '../game/stardewSprites';
import {
  daltonizeCanvas2d,
  type ColorblindMode,
} from '../lib/colorAccessibility';
import type { AvatarConfig, Direction } from '../types/famon';

interface AvatarPreviewProps {
  avatar: AvatarConfig;
  direction?: Direction;
  walking?: boolean;
  colorblindMode?: ColorblindMode;
}

// 3x integer scale of Stardew Valley's 32x48 playerbg.png (trimmed 6px top/bottom for compact sidebar fit)
const PORTRAIT_W = 96;
const PORTRAIT_H = 128;
const WALK_CYCLE: readonly (0 | 1 | 2)[] = [0, 1, 0, 2];

/**
 * Pure 2D canvas Stardew Valley portrait preview (no second WebGL/Pixi context)
 * so opening/closing the Avatar tab never interferes with the main room's WebGL context.
 */
export function AvatarPreview({
  avatar,
  direction = 'down',
  walking = false,
  colorblindMode = 'none',
}: AvatarPreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [loaded, setLoaded] = useState(() => areStardewSpritesLoaded());
  const [walkStep, setWalkStep] = useState(0);
  const [prismaticPhase, setPrismaticPhase] = useState(0);

  const hasPrismatic = avatarHasPrismatic(avatar);

  useEffect(() => {
    if (loaded) return;
    void loadStardewSprites().catch(() => {});
    return subscribeStardewSpritesLoaded(() => setLoaded(true));
  }, [loaded]);

  useEffect(() => {
    if (!walking) return;
    const id = window.setInterval(() => {
      setWalkStep((s) => (s + 1) % WALK_CYCLE.length);
    }, 180);
    return () => window.clearInterval(id);
  }, [walking]);

  useEffect(() => {
    if (!hasPrismatic) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = now - last;
      if (dt >= 60) {
        last = now;
        setPrismaticPhase((p) => (p + dt / 3000) % 1);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [hasPrismatic]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, PORTRAIT_W, PORTRAIT_H);
    ctx.imageSmoothingEnabled = false;

    const bg = getPlayerBackdropImage();
    if (bg) {
      ctx.drawImage(bg, 0, 2, 32, 43, 0, 0, PORTRAIT_W, PORTRAIT_H);
    } else {
      ctx.fillStyle = '#e8c488';
      ctx.fillRect(0, 0, PORTRAIT_W, PORTRAIT_H);
    }

    if (!loaded) return;

    const frame = walking ? (WALK_CYCLE[walkStep] ?? 0) : 0;
    const sprite = renderStardewAvatarCanvas(
      avatar,
      direction,
      'stand',
      frame,
      hasPrismatic ? prismaticPhase : 0,
    );

    // Draw 20x36 farmer sprite at exact 3x integer scale (60x108), feet grounded on floor shadow
    const scale = 3;
    const dw = sprite.width * scale;
    const dh = sprite.height * scale;
    const dx = Math.floor((PORTRAIT_W - dw) / 2);
    const dy = PORTRAIT_H - dh - 10;
    ctx.drawImage(sprite, dx, dy, dw, dh);
    daltonizeCanvas2d(ctx, PORTRAIT_W, PORTRAIT_H, colorblindMode);
  }, [avatar, direction, loaded, walking, walkStep, hasPrismatic, prismaticPhase, colorblindMode]);

  return (
    <div className="relative w-[104px] h-[136px] p-1 bg-[#7a441e] border-2 border-[#3b1e0e] rounded-[3px] shadow-[inset_1px_1px_0_#d99b52,inset_-1px_-1px_0_#4a2612] shrink-0">
      <canvas
        ref={canvasRef}
        width={PORTRAIT_W}
        height={PORTRAIT_H}
        className="w-[96px] h-[128px] block rounded-[1px]"
        style={{ imageRendering: 'pixelated' }}
      />
    </div>
  );
}
