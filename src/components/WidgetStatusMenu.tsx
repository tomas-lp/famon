import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ACTIVITY_META, type ActivityCategory } from '../types/famon';
import { PxActivityIcon, PxUndo } from './PixelIcons';

interface WidgetStatusMenuProps {
  x: number;
  y: number;
  containerWidth: number;
  containerHeight: number;
  currentActivity: ActivityCategory;
  manualOverride: boolean;
  onSelect: (cat: ActivityCategory) => void;
  onResetAuto: () => void;
  onClose: () => void;
  onReposition: (x: number, y: number) => void;
}

const PAD_X = 22;
const PAD_Y = 12;

export function WidgetStatusMenu({
  x,
  y,
  containerWidth,
  containerHeight,
  currentActivity,
  manualOverride,
  onSelect,
  onResetAuto,
  onClose,
  onReposition,
}: WidgetStatusMenuProps) {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState({ left: x, top: y });

  useLayoutEffect(() => {
    const el = menuRef.current;
    const menuW = el?.offsetWidth ?? 188;
    const menuH = el?.offsetHeight ?? 240;
    const minX = Math.min(PAD_X, Math.max(4, (containerWidth - menuW) / 2));
    const maxX = Math.max(minX, containerWidth - menuW - PAD_X);
    const minY = Math.min(PAD_Y, Math.max(4, (containerHeight - menuH) / 2));
    const maxY = Math.max(minY, containerHeight - menuH - PAD_Y);

    setPos({
      left: Math.round(Math.min(Math.max(x, minX), maxX)),
      top: Math.round(Math.min(Math.max(y, minY), maxY)),
    });
  }, [x, y, containerWidth, containerHeight, manualOverride]);

  useEffect(() => {
    const onBlur = () => onClose();
    window.addEventListener('blur', onBlur);
    return () => window.removeEventListener('blur', onBlur);
  }, [onClose]);

  const stop = (e: React.SyntheticEvent) => {
    e.stopPropagation();
  };

  return (
    <div
      className="absolute inset-0 z-40"
      onPointerDown={(e) => {
        e.stopPropagation();
        if (e.button === 0) onClose();
      }}
      onPointerUp={stop}
      onClick={stop}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        const rect = e.currentTarget.getBoundingClientRect();
        onReposition(e.clientX - rect.left, e.clientY - rect.top);
      }}
    >
      <div
        ref={menuRef}
        role="menu"
        aria-label="Cambiar estado"
        style={{ left: pos.left, top: pos.top }}
        onPointerDown={stop}
        onPointerUp={stop}
        onClick={stop}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        className="absolute w-48 sdv-card p-1.5 shadow-lg space-y-0.5"
      >
        <div className="px-2 pb-1 mb-0.5 border-b-2 border-[#dfc28d]">
          <span className="font-pixel text-[8px] text-[#6e3f1d] tracking-wider">
            ESTADO
          </span>
        </div>

        {(Object.keys(ACTIVITY_META) as ActivityCategory[]).map((cat) => {
          const meta = ACTIVITY_META[cat];
          const active = currentActivity === cat;
          return (
            <button
              key={cat}
              type="button"
              role="menuitemradio"
              aria-checked={active}
              onClick={() => onSelect(cat)}
              className={`w-full px-2 py-0.5 text-left text-xs font-bold flex items-center justify-between gap-2 cursor-pointer ${
                active
                  ? 'sdv-card-active text-[#3b1e0e]'
                  : 'hover:bg-[#f2dfb4] text-[#5c3116] rounded-[2px]'
              }`}
            >
              <span className="flex items-center gap-2 truncate">
                <PxActivityIcon category={cat} className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{meta.label}</span>
              </span>
              {active && (
                <span className="font-pixel text-[8px] text-[#3b1e0e] shrink-0">●</span>
              )}
            </button>
          );
        })}

        {manualOverride && (
          <button
            type="button"
            role="menuitem"
            onClick={onResetAuto}
            className="w-full mt-1 pt-1 border-t-2 border-[#d4ae72] px-2 py-0.5 text-left text-[11px] font-bold text-[#2c5c19] hover:bg-[#e7f5d9] rounded-[2px] flex items-center gap-1.5 cursor-pointer"
          >
            <PxUndo className="w-3.5 h-3.5 shrink-0" />
            <span>Automático</span>
          </button>
        )}
      </div>
    </div>
  );
}
