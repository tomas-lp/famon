import { Application, Container, Graphics, Text, TextStyle } from 'pixi.js';
import {
  FURNITURE,
  GRID_SIZE,
  TILE_H,
  TILE_W,
  WALL_HEIGHT,
  assignSeats,
  buildBlockedSet,
  gridToIso,
  isoToGrid,
  type SeatPose,
} from './houseLayout';
import { findPath, getDirection } from './pathfinding';
import {
  buildAvatarSprite,
  buildFurniture,
  buildRoomShell,
  type FurnitureVisual,
  type RoomShellRefs,
} from './pixelSprites';
import {
  ACTIVITY_META,
  type Direction,
  type FloatingReaction,
  type GridPos,
  type HouseHitbox,
  type HouseMember,
} from '../types/famon';

interface AvatarEntity {
  id: string;
  member: HouseMember;
  pos: GridPos;
  path: GridPos[];
  direction: Direction;
  pose: SeatPose;
  seatId?: string;
  walkPhase: number;
  container: Container;
  avatarKey: string;
  sprite: Container;
  tag: Text;
  statusDot: Graphics;
  bubbleContainer: Container;
  bubbleText: Text;
  bubbleBg: Graphics;
  lastSpeechText: string;
  pokeShake: number;
}

interface FloatingParticle {
  node: Text;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
}

export interface HouseEngineCallbacks {
  onSelectMember?: (memberId: string | null) => void;
  onTileClick?: (pos: GridPos) => void;
  onHitboxChange?: (hitbox: HouseHitbox) => void;
}

export class HouseEngine {
  private app: Application;
  private world = new Container();
  private floorItemsLayer = new Container();
  private depthLayer = new Container();
  private overlayLayer = new Container();
  private shell!: RoomShellRefs;
  private furnitureVisuals: { item: (typeof FURNITURE)[number]; visual: FurnitureVisual }[] = [];
  private entities = new Map<string, AvatarEntity>();
  private particles: FloatingParticle[] = [];
  private blocked = buildBlockedSet();

  private time = 0;
  private width = 440;
  private height = 340;
  private expanded = false;
  private selectedId: string | null = null;
  private callbacks: HouseEngineCallbacks;
  private destroyed = false;
  private lastHitboxKey = '';
  private seenReactionIds = new Set<string>();

  constructor(callbacks: HouseEngineCallbacks = {}) {
    this.app = new Application();
    this.callbacks = callbacks;
  }

  async init(containerEl: HTMLElement, expanded: boolean): Promise<void> {
    this.expanded = expanded;
    this.width = Math.max(containerEl.clientWidth || 440, 200);
    this.height = Math.max(containerEl.clientHeight || 340, 200);

    await this.app.init({
      width: this.width,
      height: this.height,
      backgroundAlpha: 0,
      antialias: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      autoDensity: true,
    });

    if (this.destroyed) {
      this.app.destroy(true);
      return;
    }

    const canvas = this.app.canvas as HTMLCanvasElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    containerEl.innerHTML = '';
    containerEl.appendChild(canvas);

    this.shell = buildRoomShell();
    this.world.addChild(this.shell.container);
    this.world.addChild(this.floorItemsLayer);
    this.world.addChild(this.depthLayer);
    this.world.addChild(this.overlayLayer);
    this.app.stage.addChild(this.world);

    this.world.eventMode = 'static';
    this.world.on('pointerdown', (e) => {
      if (!this.expanded) return;
      const local = this.world.toLocal(e.global);
      const grid = isoToGrid(local.x, local.y);
      if (
        grid.x >= 0 &&
        grid.y >= 0 &&
        grid.x < GRID_SIZE &&
        grid.y < GRID_SIZE &&
        !this.blocked.has(`${grid.x},${grid.y}`)
      ) {
        this.callbacks.onTileClick?.(grid);
      }
    });

    for (const item of FURNITURE) {
      const visual = buildFurniture(item);
      this.furnitureVisuals.push({ item, visual });
      const w = item.w ?? 1;
      const h = item.h ?? 1;
      const p = gridToIso(item.x + (w - 1) / 2, item.y + (h - 1) / 2);
      visual.container.position.set(p.x, p.y);
      if (item.depthOffset && item.depthOffset < 0) {
        this.floorItemsLayer.addChild(visual.container);
      } else {
        this.depthLayer.addChild(visual.container);
      }
    }

    this.layoutWorld();
    this.app.ticker.maxFPS = 30;
    this.app.ticker.add((ticker) => this.update(ticker.deltaTime / 60));
  }

  resize(width: number, height: number, expanded: boolean): void {
    if (this.destroyed || !this.app.renderer) return;
    this.width = Math.max(width, 200);
    this.height = Math.max(height, 200);
    this.expanded = expanded;
    this.app.renderer.resize(this.width, this.height);
    this.layoutWorld();
  }

  private layoutWorld(): void {
    const rawW = GRID_SIZE * TILE_W + 34;
    const rawH = GRID_SIZE * TILE_H + WALL_HEIGHT + 68;

    const padX = this.expanded ? 36 : 16;
    const padY = this.expanded ? 30 : 12;
    const scale = Math.min((this.width - padX) / rawW, (this.height - padY) / rawH);

    this.world.scale.set(scale);
    const centerYOffset = -WALL_HEIGHT * 0.42 + GRID_SIZE * TILE_H * 0.46;
    this.world.position.set(this.width / 2, this.height / 2 - centerYOffset * scale);

    const center = gridToIso(GRID_SIZE / 2, GRID_SIZE / 2);
    const hb: HouseHitbox = {
      cx: this.world.position.x + center.x * scale,
      cy: this.world.position.y + center.y * scale,
      rx: (GRID_SIZE * TILE_W * 0.5 + 16) * scale,
      ry: (GRID_SIZE * TILE_H * 0.5 + 14) * scale,
      wallHeight: (WALL_HEIGHT + 34) * scale,
    };

    const key = `${Math.round(hb.cx)}-${Math.round(hb.cy)}-${Math.round(hb.rx)}-${Math.round(hb.ry)}-${Math.round(hb.wallHeight)}`;
    if (key !== this.lastHitboxKey) {
      this.lastHitboxKey = key;
      this.callbacks.onHitboxChange?.(hb);
    }
  }

  setSelectedMember(memberId: string | null): void {
    this.selectedId = memberId;
  }

  syncMembers(members: HouseMember[]): void {
    if (this.destroyed) return;
    const seatAssignments = assignSeats(members);
    const aliveIds = new Set<string>();

    for (const m of members) {
      if (!m.online) continue;
      aliveIds.add(m.id);

      const seat = seatAssignments.get(m.id);
      const goal: GridPos = m.targetPos ?? seat?.pos ?? { x: 5, y: 5 };
      const targetFacing: Direction = seat?.facing ?? 'se';
      const targetPose: SeatPose = m.targetPos
        ? 'stand'
        : seat?.pose ?? (m.activity === 'afk' ? 'sleep' : 'stand');

      let entity = this.entities.get(m.id);
      if (!entity) {
        entity = this.createEntity(m, goal, targetFacing, targetPose, seat?.id);
        this.entities.set(m.id, entity);
        this.depthLayer.addChild(entity.container);
      } else {
        const prevPoke = entity.member.pokeAt ?? 0;
        entity.member = m;
        entity.seatId = seat?.id;

        if ((m.pokeAt ?? 0) > prevPoke) {
          entity.pokeShake = 0.65;
          this.spawnEmojiBurst(entity.pos, '👋');
        }

        const curGoal = entity.path[entity.path.length - 1] ?? {
          x: Math.round(entity.pos.x),
          y: Math.round(entity.pos.y),
        };
        if (Math.round(curGoal.x) !== Math.round(goal.x) || Math.round(curGoal.y) !== Math.round(goal.y)) {
          entity.path = findPath(entity.pos, goal, this.blocked);
          if (entity.path.length === 0) {
            entity.pos = { ...goal };
          }
        }
        entity.direction = entity.path.length > 0 ? entity.direction : targetFacing;
        entity.pose = entity.path.length > 0 ? 'stand' : targetPose;

        const avatarKey = JSON.stringify(m.avatar) + `|${entity.direction}|${entity.pose}|${m.isSelf ? 1 : 0}`;
        if (avatarKey !== entity.avatarKey) {
          entity.container.removeChild(entity.sprite);
          entity.sprite.destroy({ children: true });
          entity.sprite = buildAvatarSprite(m.avatar, entity.direction, entity.pose, entity.walkPhase, m.isSelf);
          entity.container.addChildAt(entity.sprite, 0);
          entity.avatarKey = avatarKey;
        }

        entity.statusDot.clear();
        entity.statusDot.circle(0, 0, 2.8);
        entity.statusDot.fill({ color: parseInt(ACTIVITY_META[m.activity].color.replace('#', ''), 16) });
        entity.statusDot.stroke({ color: 0x0b0f17, width: 1 });
        entity.tag.text = m.name;
      }
    }

    for (const [id, ent] of this.entities.entries()) {
      if (!aliveIds.has(id)) {
        this.depthLayer.removeChild(ent.container);
        this.overlayLayer.removeChild(ent.bubbleContainer);
        ent.container.destroy({ children: true });
        ent.bubbleContainer.destroy({ children: true });
        this.entities.delete(id);
      }
    }
  }

  syncReactions(reactions: FloatingReaction[]): void {
    for (const r of reactions) {
      if (this.seenReactionIds.has(r.id)) continue;
      this.seenReactionIds.add(r.id);
      const ent = this.entities.get(r.memberId);
      if (ent) {
        this.spawnEmojiBurst(ent.pos, r.emoji);
      }
    }
  }

  private createEntity(
    member: HouseMember,
    pos: GridPos,
    direction: Direction,
    pose: SeatPose,
    seatId?: string,
  ): AvatarEntity {
    const container = new Container();
    container.eventMode = 'static';
    container.cursor = 'pointer';
    container.on('pointerdown', (e) => {
      if (!this.expanded) return;
      e.stopPropagation();
      this.callbacks.onSelectMember?.(member.id);
    });

    const sprite = buildAvatarSprite(member.avatar, direction, pose, 0, member.isSelf);
    container.addChild(sprite);

    const statusDot = new Graphics();
    statusDot.circle(0, 0, 2.8);
    statusDot.fill({ color: parseInt(ACTIVITY_META[member.activity].color.replace('#', ''), 16) });
    statusDot.stroke({ color: 0x0b0f17, width: 1 });

    const tag = new Text({
      text: member.name,
      style: new TextStyle({
        fontFamily: '"Space Grotesk", sans-serif',
        fontSize: 9.5,
        fontWeight: '700',
        fill: member.isSelf ? '#67e8f9' : '#f8fafc',
        stroke: { color: '#020617', width: 2.5 },
      }),
    });
    tag.anchor.set(0.5, 1);
    tag.position.set(0, -49);
    statusDot.position.set(-tag.width / 2 - 5, -53);
    container.addChild(tag, statusDot);

    const bubbleContainer = new Container();
    const bubbleBg = new Graphics();
    const bubbleText = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: '"Space Grotesk", sans-serif',
        fontSize: 9.5,
        fontWeight: '600',
        fill: '#0f172a',
        wordWrap: true,
        wordWrapWidth: 118,
      }),
    });
    bubbleText.anchor.set(0.5, 1);
    bubbleContainer.addChild(bubbleBg, bubbleText);
    bubbleContainer.position.set(0, -64);
    bubbleContainer.visible = false;
    this.overlayLayer.addChild(bubbleContainer);

    return {
      id: member.id,
      member,
      pos: { ...pos },
      path: [],
      direction,
      pose,
      seatId,
      walkPhase: Math.random() * Math.PI * 2,
      container,
      avatarKey: JSON.stringify(member.avatar) + `|${direction}|${pose}|${member.isSelf ? 1 : 0}`,
      sprite,
      tag,
      statusDot,
      bubbleContainer,
      bubbleText,
      bubbleBg,
      lastSpeechText: '',
      pokeShake: 0,
    };
  }

  private spawnEmojiBurst(pos: GridPos, emoji: string): void {
    const iso = gridToIso(pos.x, pos.y);
    const node = new Text({
      text: emoji,
      style: new TextStyle({ fontSize: 16 }),
    });
    node.anchor.set(0.5);
    node.position.set(iso.x + (Math.random() - 0.5) * 14, iso.y - 52);
    this.overlayLayer.addChild(node);
    this.particles.push({
      node,
      vx: (Math.random() - 0.5) * 14,
      vy: -26 - Math.random() * 14,
      life: 0,
      maxLife: 1.8,
    });
  }

  private update(dt: number): void {
    if (this.destroyed) return;
    const clampedDt = Math.min(dt, 0.05);
    this.time += clampedDt;

    const neonPulse = 0.85 + Math.sin(this.time * 2.2) * 0.15;
    this.shell.neonSign.alpha = neonPulse;
    this.shell.neonGlow.alpha = 0.65 + Math.sin(this.time * 2.2) * 0.35;

    const now = Date.now();
    for (const ent of this.entities.values()) {
      const speed = 2.6;
      if (ent.path.length > 0) {
        const target = ent.path[0];
        const dx = target.x - ent.pos.x;
        const dy = target.y - ent.pos.y;
        const dist = Math.hypot(dx, dy);
        if (dist <= speed * clampedDt) {
          ent.pos.x = target.x;
          ent.pos.y = target.y;
          ent.path.shift();
        } else {
          ent.pos.x += (dx / dist) * speed * clampedDt;
          ent.pos.y += (dy / dist) * speed * clampedDt;
          const newDir = getDirection(ent.pos, target);
          if (newDir !== ent.direction) {
            ent.direction = newDir;
          }
        }
        ent.walkPhase += clampedDt * 9.5;
      } else {
        ent.walkPhase += clampedDt * 2.4;
      }

      const iso = gridToIso(ent.pos.x, ent.pos.y);
      let shakeX = 0;
      if (ent.pokeShake > 0) {
        ent.pokeShake = Math.max(0, ent.pokeShake - clampedDt);
        shakeX = Math.sin(ent.pokeShake * 45) * 4 * ent.pokeShake;
      }
      ent.container.position.set(iso.x + shakeX, iso.y);

      const speech = ent.member.speech;
      if (speech && speech.expiresAt > now) {
        ent.bubbleContainer.visible = true;
        ent.bubbleContainer.position.set(iso.x + shakeX, iso.y - 62);
        if (ent.lastSpeechText !== speech.text) {
          ent.lastSpeechText = speech.text;
          ent.bubbleText.text = speech.text;
          const padX = 8;
          const padY = 5;
          const bw = Math.max(36, ent.bubbleText.width + padX * 2);
          const bh = ent.bubbleText.height + padY * 2;
          ent.bubbleBg.clear();
          ent.bubbleBg.roundRect(-bw / 2, -bh, bw, bh, 7);
          ent.bubbleBg.fill({ color: 0xf8fafc, alpha: 0.96 });
          ent.bubbleBg.stroke({ color: 0x0f172a, width: 1.5 });
          ent.bubbleBg.poly([-4, 0, 4, 0, 0, 6]);
          ent.bubbleBg.fill({ color: 0xf8fafc, alpha: 0.96 });
          ent.bubbleText.position.set(0, -padY);
        }
        const remaining = (speech.expiresAt - now) / 1000;
        ent.bubbleContainer.alpha = remaining < 1 ? Math.max(0, remaining) : 1;
      } else {
        ent.bubbleContainer.visible = false;
      }

      ent.tag.visible = this.expanded || ent.id === this.selectedId || !!ent.member.isSelf;
      ent.statusDot.visible = ent.tag.visible;
      ent.statusDot.position.set(-ent.tag.width / 2 - 5, -53);

      if (ent.member.activity === 'afk' && Math.random() < clampedDt * 0.45) {
        this.spawnEmojiBurst(ent.pos, '💤');
      } else if (ent.member.activity === 'music' && Math.random() < clampedDt * 0.45) {
        this.spawnEmojiBurst(ent.pos, Math.random() > 0.5 ? '🎵' : '🎶');
      }

      (ent.container as Container & { __depth?: number }).__depth = ent.pos.x + ent.pos.y + 0.15;
    }

    for (const { item, visual } of this.furnitureVisuals) {
      if (item.depthOffset && item.depthOffset < 0) continue;
      const w = item.w ?? 1;
      const h = item.h ?? 1;
      (visual.container as Container & { __depth?: number }).__depth =
        item.x + w - 1 + (item.y + h - 1) + (item.depthOffset ?? 0);
    }
    this.depthLayer.children.sort((a, b) => {
      const da = (a as Container & { __depth?: number }).__depth ?? 0;
      const db = (b as Container & { __depth?: number }).__depth ?? 0;
      return da - db;
    });

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += clampedDt;
      p.node.position.x += p.vx * clampedDt;
      p.node.position.y += p.vy * clampedDt;
      p.node.alpha = Math.max(0, 1 - p.life / p.maxLife);
      if (p.life >= p.maxLife) {
        this.overlayLayer.removeChild(p.node);
        p.node.destroy();
        this.particles.splice(i, 1);
      }
    }
  }

  destroy(): void {
    this.destroyed = true;
    for (const p of this.particles) p.node.destroy();
    this.particles = [];
    try {
      this.app.destroy(true, { children: true });
    } catch {
      // ignore if init did not finish
    }
  }
}
