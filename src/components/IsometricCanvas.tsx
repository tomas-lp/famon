import { useEffect, useLayoutEffect, useRef } from 'react';
import { HouseEngine } from '../game/HouseEngine';
import type { ColorblindMode } from '../lib/colorAccessibility';
import { setHouseHitbox, startWindowDrag } from '../lib/tauriBridge';
import type { GridPos, HouseMember } from '../types/famon';

interface IsometricCanvasProps {
  expanded: boolean;
  members: HouseMember[];
  selectedMemberId: string | null;
  colorblindMode?: ColorblindMode;
  onSelectMember: (id: string | null) => void;
  onTileClick: (pos: GridPos) => void;
  onExpandWidget: () => void;
}

export function IsometricCanvas({
  expanded,
  members,
  selectedMemberId,
  colorblindMode = 'none',
  onSelectMember,
  onTileClick,
  onExpandWidget,
}: IsometricCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<HouseEngine | null>(null);
  const pointerDownRef = useRef<{ x: number; y: number; dragged: boolean } | null>(null);
  const expandedRef = useRef(expanded);
  const membersRef = useRef(members);
  const selectedMemberIdRef = useRef(selectedMemberId);
  const colorblindModeRef = useRef(colorblindMode);
  const onSelectRef = useRef(onSelectMember);
  const onTileRef = useRef(onTileClick);

  useLayoutEffect(() => {
    expandedRef.current = expanded;
    membersRef.current = members;
    selectedMemberIdRef.current = selectedMemberId;
    colorblindModeRef.current = colorblindMode;
    onSelectRef.current = onSelectMember;
    onTileRef.current = onTileClick;
  }, [expanded, members, selectedMemberId, colorblindMode, onSelectMember, onTileClick]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    let cancelled = false;
    const engine = new HouseEngine({
      onSelectMember: (id) => onSelectRef.current(id),
      onTileClick: (pos) => onTileRef.current(pos),
      onHitboxChange: (hb) => {
        if (!expandedRef.current) {
          void setHouseHitbox(hb);
        }
      },
    });
    engineRef.current = engine;

    let observer: ResizeObserver | null = null;
    void engine.init(el, expandedRef.current).then(() => {
      if (cancelled) return;
      engine.syncMembers(membersRef.current);
      engine.setSelectedMember(selectedMemberIdRef.current);
      engine.setColorblindMode(colorblindModeRef.current);
      if (el.clientWidth > 0 && el.clientHeight > 0) {
        engine.resize(el.clientWidth, el.clientHeight, expandedRef.current);
      }
      observer = new ResizeObserver((entries) => {
        const rect = entries[0]?.contentRect;
        if (rect && rect.width > 0 && rect.height > 0) {
          engine.resize(rect.width, rect.height, expandedRef.current);
        }
      });
      observer.observe(el);
    });

    return () => {
      cancelled = true;
      observer?.disconnect();
      engine.destroy();
      if (engineRef.current === engine) {
        engineRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (engineRef.current && el) {
      engineRef.current.resize(el.clientWidth, el.clientHeight, expanded);
    }
  }, [expanded]);

  useEffect(() => {
    engineRef.current?.syncMembers(members);
  }, [members]);

  useEffect(() => {
    engineRef.current?.setSelectedMember(selectedMemberId);
  }, [selectedMemberId]);

  useEffect(() => {
    engineRef.current?.setColorblindMode(colorblindMode);
  }, [colorblindMode]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (expanded || e.button !== 0) return;
    pointerDownRef.current = { x: e.screenX, y: e.screenY, dragged: false };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (expanded || !pointerDownRef.current || pointerDownRef.current.dragged) return;
    const dist = Math.hypot(
      e.screenX - pointerDownRef.current.x,
      e.screenY - pointerDownRef.current.y,
    );
    if (dist > 5) {
      pointerDownRef.current.dragged = true;
      void startWindowDrag();
    }
  };

  const handlePointerUp = () => {
    if (expanded || !pointerDownRef.current) return;
    const wasDrag = pointerDownRef.current.dragged;
    pointerDownRef.current = null;
    if (!wasDrag) {
      onExpandWidget();
    }
  };

  return (
    <div
      ref={containerRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={() => {
        pointerDownRef.current = null;
      }}
      className={`w-full h-full relative ${expanded ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing'}`}
      title={expanded ? 'Click en un amigo para ver detalles o en el piso para caminar' : 'Click para expandir · Arrastrá para mover'}
    />
  );
}
