import { useEffect, useRef } from 'react';
import { HouseEngine } from '../game/HouseEngine';
import { setHouseHitbox, startWindowDrag } from '../lib/tauriBridge';
import type { FloatingReaction, GridPos, HouseMember } from '../types/famon';

interface IsometricCanvasProps {
  expanded: boolean;
  members: HouseMember[];
  reactions: FloatingReaction[];
  selectedMemberId: string | null;
  onSelectMember: (id: string | null) => void;
  onTileClick: (pos: GridPos) => void;
  onExpandWidget: () => void;
}

export function IsometricCanvas({
  expanded,
  members,
  reactions,
  selectedMemberId,
  onSelectMember,
  onTileClick,
  onExpandWidget,
}: IsometricCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<HouseEngine | null>(null);
  const pointerDownRef = useRef<{ x: number; y: number; dragged: boolean } | null>(null);
  const expandedRef = useRef(expanded);
  const onSelectRef = useRef(onSelectMember);
  const onTileRef = useRef(onTileClick);

  useEffect(() => {
    expandedRef.current = expanded;
    onSelectRef.current = onSelectMember;
    onTileRef.current = onTileClick;
  }, [expanded, onSelectMember, onTileClick]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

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
      engine.syncMembers(members);
      engine.setSelectedMember(selectedMemberId);
      observer = new ResizeObserver((entries) => {
        const rect = entries[0]?.contentRect;
        if (rect && rect.width > 0 && rect.height > 0) {
          engine.resize(rect.width, rect.height, expandedRef.current);
        }
      });
      observer.observe(el);
    });

    return () => {
      observer?.disconnect();
      engine.destroy();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
    engineRef.current?.syncReactions(reactions);
  }, [reactions]);

  useEffect(() => {
    engineRef.current?.setSelectedMember(selectedMemberId);
  }, [selectedMemberId]);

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
