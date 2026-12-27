import { Application, Container, Graphics, Sprite, Text, TextStyle, Texture } from 'pixi.js';
import handSvg from 'pixelarticons/svg/hand.svg?raw';
import fireSvg from 'pixelarticons/svg/fire.svg?raw';
import laughSvg from 'pixelarticons/svg/laugh.svg?raw';
import coffeeSvg from 'pixelarticons/svg/coffee.svg?raw';
import gamepadSvg from 'pixelarticons/svg/gamepad.svg?raw';
import heartSvg from 'pixelarticons/svg/heart.svg?raw';
import musicSvg from 'pixelarticons/svg/music.svg?raw';
import moonSvg from 'pixelarticons/svg/moon.svg?raw';
import laptopSvg from 'pixelarticons/svg/laptop.svg?raw';
import headphoneSvg from 'pixelarticons/svg/headphone.svg?raw';
import micSvg from 'pixelarticons/svg/mic.svg?raw';
import bookOpenSvg from 'pixelarticons/svg/book-open.svg?raw';
import sofaSvg from 'pixelarticons/svg/sofa.svg?raw';
import {
  FURNITURE,
  GRID_COLS,
  GRID_ROWS,
  ROOM_NATIVE_H,
  ROOM_NATIVE_W,
  TILE_PX,
  assignSeats,
  buildBlockedSet,
  gridToTopLeft,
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
  REACTION_META,
  type ActivityCategory,
  type Direction,
  type FloatingReaction,
  type GridPos,
  type HouseHitbox,
  type HouseMember,
  type ReactionId,
} from '../types/famon';

type ParticleKind = ReactionId | 'music' | 'afk';

const PARTICLE_SVG: Record<ParticleKind, { raw: string; color: string }> = {
  wave: { raw: handSvg, color: REACTION_META.wave.color },
  fire: { raw: fireSvg, color: REACTION_META.fire.color },
  laugh: { raw: laughSvg, color: REACTION_META.laugh.color },
  coffee: { raw: coffeeSvg, color: REACTION_META.coffee.color },
  gaming: { raw: gamepadSvg, color: REACTION_META.gaming.color },
  heart: { raw: heartSvg, color: REACTION_META.heart.color },
  music: { raw: musicSvg, color: '#2c7a2c' },
  afk: { raw: moonSvg, color: '#5a5248' },
};

const ACTIVITY_THOUGHT_SVG: Record<ActivityCategory, { raw: string; color: string }> = {
  coding: { raw: laptopSvg, color: ACTIVITY_META.coding.color },
  gaming: { raw: gamepadSvg, color: ACTIVITY_META.gaming.color },
  music: { raw: headphoneSvg, color: ACTIVITY_META.music.color },
  meeting: { raw: micSvg, color: ACTIVITY_META.meeting.color },
  studying: { raw: bookOpenSvg, color: ACTIVITY_META.studying.color },
  eating: { raw: coffeeSvg, color: ACTIVITY_META.eating.color },
  chill: { raw: sofaSvg, color: ACTIVITY_META.chill.color },
  afk: { raw: moonSvg, color: ACTIVITY_META.afk.color },
};

/**
 * Renders a 16-bit pixel thought-cloud bubble (18x20 native pixels) containing
 * the activity's pixelarticons icon, with two tiny trailing thought dots underneath.
 */
function rasterizeThoughtBubble(raw: string, color: string): Promise<Texture> {
  return new Promise((resolve) => {
    const colored = raw.replaceAll('currentColor', color);
    const img = new Image();
    img.onload = () => {
      const W = 18;
      const H = 20;
      const canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d')!;
      ctx.imageSmoothingEnabled = false;

      const px = (x: number, y: number, w: number, h: number, c: string) => {
        ctx.fillStyle = c;
        ctx.fillRect(x, y, w, h);
      };

      // Pixel cloud silhouette outline (#3b1e0e)
      px(4, 0, 10, 1, '#3b1e0e');
      px(2, 1, 14, 1, '#3b1e0e');
      px(1, 2, 16, 10, '#3b1e0e');
      px(2, 12, 14, 1, '#3b1e0e');
      px(4, 13, 10, 1, '#3b1e0e');

      // Warm cream cloud interior (#fffdf5 + subtle bottom shade)
      px(4, 1, 10, 12, '#fffdf5');
      px(2, 2, 14, 10, '#fffdf5');
      px(3, 11, 12, 1, '#eeddb8');
      px(4, 12, 10, 1, '#eeddb8');

      // Trailing thought dots leading down to character head
      px(6, 15, 3, 3, '#3b1e0e');
      px(7, 16, 1, 1, '#fffdf5');
      px(4, 18, 2, 2, '#3b1e0e');

      // Crisp 10x10 pixelarticons activity icon centered inside cloud
      ctx.drawImage(img, 4, 2, 10, 10);

      const tex = Texture.from(canvas);
      tex.source.scaleMode = 'nearest';
      resolve(tex);
    };
    img.onerror = () => resolve(Texture.EMPTY);
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(colored)}`;
  });
}

function rasterizePixelIcon(raw: string, color: string): Promise<Texture> {
  return new Promise((resolve) => {
    const colored = raw.replaceAll('currentColor', color);
    const img = new Image();
    img.onload = () => {
      const size = 16;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d')!;
      ctx.imageSmoothingEnabled = false;
      // Crisp 1px parchment/wood pixel badge behind the icon so it pops over wood floors
      ctx.fillStyle = '#3b1e0e';
      ctx.fillRect(1, 0, size - 2, size);
      ctx.fillRect(0, 1, size, size - 2);
      ctx.fillStyle = '#fff8e6';
      ctx.fillRect(1, 1, size - 2, size - 2);
      ctx.drawImage(img, 2, 2, size - 4, size - 4);
      const tex = Texture.from(canvas);
      tex.source.scaleMode = 'nearest';
      resolve(tex);
    };
    img.onerror = () => resolve(Texture.EMPTY);
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(colored)}`;
  });
}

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
  thoughtSprite: Sprite;
  thoughtActivity: ActivityCategory;
  thoughtPhase: number;
  pokeShake: number;
}

interface FloatingParticle {
  node: Sprite;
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
  private floorLayer = new Container();
  private depthLayer = new Container();
  private overlayLayer = new Container();
  private furnitureVisuals: { item: (typeof FURNITURE)[number]; visual: FurnitureVisual }[] = [];
  private entities = new Map<string, AvatarEntity>();
  private particles: FloatingParticle[] = [];
  private particleTextures = new Map<ParticleKind, Texture>();
  private thoughtTextures = new Map<ActivityCategory, Texture>();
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
    this.world.addChild(this.floorLayer);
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
      const p = gridToTopLeft(item.x, item.y);
      visual.container.position.set(p.x, p.y);
      if (item.floorLayer) {
        this.floorLayer.addChild(visual.container);
      } else {
        this.depthLayer.addChild(visual.container);
      }
    }

    // Preload crisp 16-bit pixelarticons textures for reactions, ambient particles & thought bubbles
    const kinds = Object.keys(PARTICLE_SVG) as ParticleKind[];
    const actKinds = Object.keys(ACTIVITY_THOUGHT_SVG) as ActivityCategory[];
    await Promise.all([
      ...kinds.map(async (k) => {
        const tex = await rasterizePixelIcon(PARTICLE_SVG[k].raw, PARTICLE_SVG[k].color);
        if (!this.destroyed) {
          this.particleTextures.set(k, tex);
        } else {
          tex.destroy(true);
        }
      }),
      ...actKinds.map(async (act) => {
        const tex = await rasterizeThoughtBubble(
          ACTIVITY_THOUGHT_SVG[act].raw,
          ACTIVITY_THOUGHT_SVG[act].color,
        );
        if (!this.destroyed) {
          this.thoughtTextures.set(act, tex);
        } else {
          tex.destroy(true);
        }
      }),
    ]);

    if (this.destroyed) return;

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
        : seat?.pose === 'gaming' && m.activity === 'coding'
          ? 'typing'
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
          this.spawnParticle(entity.pos, 'wave');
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

        if (entity.thoughtActivity !== m.activity) {
          entity.thoughtActivity = m.activity;
          const tex = this.thoughtTextures.get(m.activity);
          if (tex) entity.thoughtSprite.texture = tex;
        }
      }
    }

    for (const [id, ent] of this.entities.entries()) {
      if (!aliveIds.has(id)) {
        this.depthLayer.removeChild(ent.container);
        this.overlayLayer.removeChild(ent.bubbleContainer);
        this.overlayLayer.removeChild(ent.thoughtSprite);
        ent.container.destroy({ children: true });
        ent.bubbleContainer.destroy({ children: true });
        ent.thoughtSprite.destroy();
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
        ent.pokeShake = Math.max(ent.pokeShake, 0.55);
        this.spawnParticle(ent.pos, r.reaction);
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

    const thoughtTex = this.thoughtTextures.get(member.activity) ?? Texture.EMPTY;
    const thoughtSprite = new Sprite(thoughtTex);
    thoughtSprite.anchor.set(0.5, 1);
    thoughtSprite.scale.set(0.85);
    this.overlayLayer.addChild(thoughtSprite);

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
      thoughtSprite,
      thoughtActivity: member.activity,
      thoughtPhase: Math.random() * Math.PI * 2,
      pokeShake: 0,
    };
  }

  private spawnParticle(pos: GridPos, kind: ParticleKind): void {
    const tex = this.particleTextures.get(kind);
    if (!tex || tex === Texture.EMPTY) return;
    const p = gridToWorld(pos.x, pos.y);
    const node = new Sprite(tex);
    node.anchor.set(0.5);
    node.scale.set(0.8);
    node.position.set(p.x + (Math.random() - 0.5) * 6, p.y - 26);
    this.overlayLayer.addChild(node);
    this.particles.push({
      node,
      vx: (Math.random() - 0.5) * 5,
      vy: -13 - Math.random() * 5,
      life: 0,
      maxLife: 1.6,
    });
  }

  private update(dt: number): void {
    if (this.destroyed) return;
    const clampedDt = Math.min(dt, 0.05);
    this.time += clampedDt;
    const now = Date.now();

    // Animate LAN Party monitor pixels & network switch LEDs
    for (const { item, visual } of this.furnitureVisuals) {
      if (!visual.animated) continue;
      const ag = visual.animated;
      ag.clear();
      if (item.kind === 'lan_switch') {
        for (let led = 0; led < 4; led++) {
          const on = Math.sin(this.time * (5 + led * 1.7) + led) > 0;
          ag.rect(4 + led * 2, 5, 1, 1);
          ag.fill({ color: on ? (led === 0 ? 0x4ade80 : 0xfbbf24) : 0x1e293b });
        }
      } else if (item.kind === 'lan_desk') {
        const wTiles = item.w ?? 1;
        for (let i = 0; i < wTiles; i++) {
          const pulse = Math.sin(this.time * 4 + i * 1.3 + item.y) > 0.2;
          if (pulse) {
            ag.rect(i * TILE_PX + 6, 3, 3, 2);
            ag.fill({ color: 0xffffff, alpha: 0.45 });
          }
        }
      }
    }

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
      } else if (ent.pose === 'gaming' || ent.pose === 'typing') {
        ent.walkPhase += clampedDt * 5;
        const cycle = Math.floor(ent.walkPhase) % 3;
        walkFrame = cycle as 0 | 1 | 2;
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
      const isSpeaking = !!(speech && speech.expiresAt > now);
      if (isSpeaking && speech) {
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

      // Floating activity thought bubble above the character's head (hides temporarily while speaking)
      if (!isSpeaking) {
        const tex = this.thoughtTextures.get(ent.member.activity);
        if (tex && ent.thoughtSprite.texture !== tex) {
          ent.thoughtSprite.texture = tex;
        }
        const bob = Math.sin(this.time * 2.6 + ent.thoughtPhase) * 1.1;
        const offsetY = ent.tag.visible ? 31 : 25;
        ent.thoughtSprite.visible = true;
        ent.thoughtSprite.position.set(Math.round(worldPos.x + shakeX + 3), Math.round(worldPos.y - offsetY + bob));
      } else {
        ent.thoughtSprite.visible = false;
      }

      ent.tag.visible = this.expanded || ent.id === this.selectedId || !!ent.member.isSelf;
      ent.statusDot.visible = ent.tag.visible;
      ent.statusDot.position.set(-ent.tag.width / 2 - 3.5, -26.5);

      if (ent.member.activity === 'afk' && Math.random() < clampedDt * 0.45) {
        this.spawnParticle(ent.pos, 'afk');
      } else if (ent.member.activity === 'music' && Math.random() < clampedDt * 0.45) {
        this.spawnParticle(ent.pos, 'music');
      }

      // Top-down 3/4 Y-sorting!
      (ent.container as Container & { __depth?: number }).__depth = ent.pos.y + 0.1;
    }

    for (const { item, visual } of this.furnitureVisuals) {
      if (item.floorLayer) continue;
      const h = item.h ?? 1;
      const bias = item.kind === 'lan_chair' ? -0.15 : 0;
      (visual.container as Container & { __depth?: number }).__depth = item.y + h - 1 + bias;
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
    for (const tex of this.particleTextures.values()) tex.destroy(true);
    this.particleTextures.clear();
    for (const tex of this.thoughtTextures.values()) tex.destroy(true);
    this.thoughtTextures.clear();
    clearAvatarTextureCache();
    try {
      this.app.destroy(true, { children: true });
    } catch {
      // ignore if init did not finish
    }
  }
}
