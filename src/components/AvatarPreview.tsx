import { useEffect, useRef } from 'react';
import { Application, Container } from 'pixi.js';
import { buildAvatarSprite } from '../game/pixelSprites';
import type { AvatarConfig, Direction } from '../types/famon';

interface AvatarPreviewProps {
  avatar: AvatarConfig;
  direction?: Direction;
}

export function AvatarPreview({ avatar, direction = 'se' }: AvatarPreviewProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const appRef = useRef<Application | null>(null);
  const stageRef = useRef<Container | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const app = new Application();
    let mounted = true;

    void app
      .init({
        width: 120,
        height: 112,
        backgroundAlpha: 0,
        antialias: true,
        resolution: Math.min(window.devicePixelRatio || 1, 2),
        autoDensity: true,
      })
      .then(() => {
        if (!mounted) {
          app.destroy(true);
          return;
        }
        el.innerHTML = '';
        el.appendChild(app.canvas as HTMLCanvasElement);
        const container = new Container();
        container.position.set(60, 96);
        container.scale.set(1.55);
        app.stage.addChild(container);
        appRef.current = app;
        stageRef.current = container;
        container.addChild(buildAvatarSprite(avatar, direction, 'stand', 0, false));
      });

    return () => {
      mounted = false;
      appRef.current?.destroy(true, { children: true });
      appRef.current = null;
      stageRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const container = stageRef.current;
    if (!container) return;
    container.removeChildren().forEach((c) => c.destroy({ children: true }));
    container.addChild(buildAvatarSprite(avatar, direction, 'stand', 0, false));
  }, [avatar, direction]);

  return (
    <div className="w-[120px] h-[112px] rounded-2xl bg-slate-900/70 border border-cyan-400/20 flex items-center justify-center shrink-0">
      <div ref={ref} className="w-[120px] h-[112px]" />
    </div>
  );
}
