import { Application, Container, Graphics, Text, TextStyle } from 'pixi.js';
import {
  FURNITURE,
  GRID_COLS,
  GRID_ROWS,
  ROOM_NATIVE_H,
  ROOM_NATIVE_W,
  assignSeats,
  buildBlockedSet,
  gridToWorld,
  worldToGrid,
  type SeatPose,
} from './houseLayout';
import { findPath, getDirection } from './pathfinding';
import {
  buildAvatarSprite,
  buildFurniture,
  buildRoomShell,
  clearAvatarTextureCache,
  type FurnitureVisual,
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
  lastWalkFrame: 0 | 1 | 2;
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
  private depthLayer = new Container();
  private overlayLayer = new Container();
  private furnitureVisuals: { item: (typeof FURNITURE)[number]; visual: FurnitureVisual }[] = [];
  private entities = new Map<string, AvatarEntity>();
  private particles: FloatingParticle[] = [];
  private blocked = buildBlockedSet();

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
      antialias: false,
      roundPixels: true,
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
    canvas.style.imageRendering = 'pixelated';
    containerEl.innerHTML = '';
    containerEl.appendChild(canvas);

    const shell = buildRoomShell();
    this.world.addChild(shell.container);
    this.world.addChild(this.depthLayer);
    this.world.addChild(this.overlayLayer);
    this.app.stage.addChild(this.world);

    this.world.eventMode = 'static';
    this.world.on('pointerdown', (e) => {
      if (!this.expanded) return;
      const local = this.world.toLocal(e.global);
      const grid = worldToGrid(local.x, local.y);
      if (
        grid.x >= 0 &&
        grid.y >= 0 &&
        grid.x < GRID_COLS &&
        grid.y < GRID_ROWS &&
        !this.blocked.has(`${grid.x},${grid.y}`)
      ) {
        this.callbacks.onTileClick?.(grid);
      }
    });

    for (const item of FURNITURE) {
      const visual = buildFurniture(item);
      this.furnitureVisuals.push({ item, visual });
      const p = gridToWorld(item.x, item.y);
      visual.container.position.set(p.x, p.y);
      this.depthLayer.addChild(visual.container);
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
    const padX = this.expanded ? 28 : 14;
    const padY = this.expanded ? 28 : 26;
    const maxScale = Math.min(
      (this.width - padX) / ROOM_NATIVE_W,
      (this.height - padY) / ROOM_NATIVE_H,
    );
    // Prefer crisp half-integer / integer pixel scale so 16-bit pixels stay razor sharp
    const scale = Math.max(1, Math.floor(maxScale * 2) / 2);

    const renderedW = ROOM_NATIVE_W * scale;
    const renderedH = ROOM_NATIVE_H * scale;
    const ox = Math.floor((this.width - renderedW) / 2);
    const oy = Math.floor((this.height - renderedH) / 2) - (this.expanded ? 0 : 8);

    this.world.scale.set(scale);
    this.world.position.set(ox, oy);

    const hb: HouseHitbox = {
      x: ox,
      y: oy,
      width: renderedW,
      height: renderedH,
    };

    const key = `${hb.x}-${hb.y}-${Math.round(hb.width)}-${Math.round(hb.height)}`;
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
      const goal: GridPos = m.targetPos ?? seat?.pos ?? { x: 6, y: 4 };
      const targetFacing: Direction = seat?.facing ?? 'down';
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

        this.refreshEntitySprite(entity, entity.path.length > 0 ? entity.lastWalkFrame : 0);

        entity.statusDot.clear();
        entity.statusDot.circle(0, 0, 1.8);
        entity.statusDot.fill({ color: parseInt(ACTIVITY_META[m.activity].color.replace('#', ''), 16) });
        entity.statusDot.stroke({ color: 0x1a120f, width: 0.7 });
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

  private refreshEntitySprite(entity: AvatarEntity, walkFrame: 0 | 1 | 2): void {
    const avatarKey =
      JSON.stringify(entity.member.avatar) +
      `|${entity.direction}|${entity.pose}|${walkFrame}|${entity.member.isSelf ? 1 : 0}`;
    if (avatarKey === entity.avatarKey) return;

    entity.container.removeChild(entity.sprite);
    entity.sprite.destroy({ children: true });
    entity.sprite = buildAvatarSprite(
      entity.member.avatar,
      entity.direction,
      entity.pose,
      walkFrame,
      entity.member.isSelf,
    );
    entity.container.addChildAt(entity.sprite, 0);
    entity.avatarKey = avatarKey;
    entity.lastWalkFrame = walkFrame;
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
    statusDot.circle(0, 0, 1.8);
    statusDot.fill({ color: parseInt(ACTIVITY_META[member.activity].color.replace('#', ''), 16) });
    statusDot.stroke({ color: 0x1a120f, width: 0.7 });

    const tag = new Text({
      text: member.name,
      style: new TextStyle({
        fontFamily: '"Pixelify Sans", monospace',
        fontSize: 15,
        fontWeight: '700',
        fill: member.isSelf ? '#fef08a' : '#fffbeb',
        stroke: { color: '#26140c', width: 3.5 },
      }),
    });
    tag.scale.set(0.45);
    tag.anchor.set(0.5, 1);
    tag.position.set(0, -24);
    statusDot.position.set(-tag.width / 2 - 3.5, -26.5);
    container.addChild(tag, statusDot);

    const bubbleContainer = new Container();
    const bubbleBg = new Graphics();
    const bubbleText = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: '"Pixelify Sans", monospace',
        fontSize: 15,
        fontWeight: '600',
        fill: '#3b1e0e',
        wordWrap: true,
        wordWrapWidth: 160,
      }),
    });
    bubbleText.scale.set(0.45);
    bubbleText.anchor.set(0.5, 1);
    bubbleContainer.addChild(bubbleBg, bubbleText);
    bubbleContainer.position.set(0, -32);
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
      walkPhase: 0,
      lastWalkFrame: 0,
      container,
      avatarKey: JSON.stringify(member.avatar) + `|${direction}|${pose}|0|${member.isSelf ? 1 : 0}`,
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
    const p = gridToWorld(pos.x, pos.y);
    const node = new Text({
      text: emoji,
      style: new TextStyle({ fontSize: 18 }),
    });
    node.scale.set(0.55);
    node.anchor.set(0.5);
    node.position.set(p.x + (Math.random() - 0.5) * 6, p.y - 26);
    this.overlayLayer.addChild(node);
    this.particles.push({
      node,
      vx: (Math.random() - 0.5) * 6,
      vy: -14 - Math.random() * 6,
      life: 0,
      maxLife: 1.6,
    });
  }

  private update(dt: number): void {
    if (this.destroyed) return;
    const clampedDt = Math.min(dt, 0.05);
    const now = Date.now();

    for (const ent of this.entities.values()) {
      const speed = 3.2;
      let walkFrame: 0 | 1 | 2 = 0;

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
        ent.walkPhase += clampedDt * 8;
        const cycle = Math.floor(ent.walkPhase) % 4;
        walkFrame = cycle === 1 ? 1 : cycle === 3 ? 2 : 0;
      } else {
        ent.walkPhase = 0;
        walkFrame = 0;
      }

      this.refreshEntitySprite(ent, walkFrame);

      const worldPos = gridToWorld(ent.pos.x, ent.pos.y);
      let shakeX = 0;
      if (ent.pokeShake > 0) {
        ent.pokeShake = Math.max(0, ent.pokeShake - clampedDt);
        shakeX = Math.sin(ent.pokeShake * 45) * 2 * ent.pokeShake;
      }
      ent.container.position.set(Math.round(worldPos.x + shakeX), Math.round(worldPos.y));

      const speech = ent.member.speech;
      if (speech && speech.expiresAt > now) {
        ent.bubbleContainer.visible = true;
        ent.bubbleContainer.position.set(worldPos.x + shakeX, worldPos.y - 31);
        if (ent.lastSpeechText !== speech.text) {
          ent.lastSpeechText = speech.text;
          ent.bubbleText.text = speech.text;
          const padX = 4.5;
          const padY = 3;
          const bw = Math.max(20, ent.bubbleText.width + padX * 2);
          const bh = ent.bubbleText.height + padY * 2;
          ent.bubbleBg.clear();
          ent.bubbleBg.roundRect(-bw / 2, -bh, bw, bh, 3.5);
          ent.bubbleBg.fill({ color: 0xfffbeb, alpha: 0.96 });
          ent.bubbleBg.stroke({ color: 0x3b1e0e, width: 1 });
          ent.bubbleBg.poly([-2.5, 0, 2.5, 0, 0, 3.5]);
          ent.bubbleBg.fill({ color: 0xfffbeb, alpha: 0.96 });
          ent.bubbleText.position.set(0, -padY);
        }
        const remaining = (speech.expiresAt - now) / 1000;
        ent.bubbleContainer.alpha = remaining < 1 ? Math.max(0, remaining) : 1;
      } else {
        ent.bubbleContainer.visible = false;
      }

      ent.tag.visible = this.expanded || ent.id === this.selectedId || !!ent.member.isSelf;
      ent.statusDot.visible = ent.tag.visible;
      ent.statusDot.position.set(-ent.tag.width / 2 - 3.5, -26.5);

      if (ent.member.activity === 'afk' && Math.random() < clampedDt * 0.45) {
        this.spawnEmojiBurst(ent.pos, '💤');
      } else if (ent.member.activity === 'music' && Math.random() < clampedDt * 0.45) {
        this.spawnEmojiBurst(ent.pos, Math.random() > 0.5 ? '🎵' : '🎶');
      }

      // Top-down 3/4 Y-sorting!
      (ent.container as Container & { __depth?: number }).__depth = ent.pos.y + 0.1;
    }

    for (const { item, visual } of this.furnitureVisuals) {
      const h = item.h ?? 1;
      (visual.container as Container & { __depth?: number }).__depth = item.y + h - 1;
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
    clearAvatarTextureCache();
    try {
      this.app.destroy(true, { children: true });
    } catch {
      // ignore if init did not finish
    }
  }
}
