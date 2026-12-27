import { useEffect, useRef } from 'react';
import { renderAvatarCanvas } from '../game/pixelSprites';
import type { AvatarConfig, Direction } from '../types/famon';

interface AvatarPreviewProps {
  avatar: AvatarConfig;
  direction?: Direction;
}

/**
 * Pure 2D canvas preview (no second WebGL/Pixi context) so opening/closing the
 * Avatar tab never interferes with the main room's GPU textures or WebGL context.
 */
export function AvatarPreview({ avatar, direction = 'down' }: AvatarPreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const sprite = renderAvatarCanvas(avatar, direction, 'stand', 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = false;

    // Soft pixel ground shadow
    ctx.fillStyle = 'rgba(59, 30, 14, 0.25)';
    ctx.fillRect(36, 94, 48, 8);

    // Draw 18x24 sprite at exact 4x integer scale (72x96) centered
    const scale = 4;
    const dw = sprite.width * scale;
    const dh = sprite.height * scale;
    const dx = Math.floor((canvas.width - dw) / 2);
    const dy = Math.floor((canvas.height - dh) / 2) - 2;
    ctx.drawImage(sprite, dx, dy, dw, dh);
  }, [avatar, direction]);

  return (
    <div className="w-[120px] h-[112px] sdv-card flex items-center justify-center shrink-0">
      <canvas
        ref={canvasRef}
        width={120}
        height={112}
        className="w-[120px] h-[112px]"
        style={{ imageRendering: 'pixelated' }}
      />
    </div>
  );
}
