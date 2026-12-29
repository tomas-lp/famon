import {
  Application,
  ColorMatrixFilter,
  Container,
  Graphics,
  Sprite,
  Text,
  TextStyle,
  Texture,
} from 'pixi.js';
import coffeeSvg from 'pixelarticons/svg/coffee.svg?raw';
import gamepadSvg from 'pixelarticons/svg/gamepad.svg?raw';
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
  areStardewSpritesLoaded,
  loadStardewSprites,
  subscribeStardewSpritesLoaded,
} from './stardewSprites';
import {
  getDaltonizationColorMatrix,
  type ColorblindMode,
} from '../lib/colorAccessibility';
import {
  ACTIVITY_META,
  avatarCacheKey,
  type ActivityCategory,
  type Direction,
  type GridPos,
  type HouseHitbox,
  type HouseMember,
} from '../types/famon';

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

interface AvatarEntity {
  id: string;
  member: HouseMember;
  pos: GridPos;
  path: GridPos[];
  direction: Direction;
  pose: SeatPose;
  targetDirection: Direction;
  targetPose: SeatPose;
  seatOffset: { x: number; y: number };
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
  private thoughtTextures = new Map<ActivityCategory, Texture>();
  private blocked = buildBlockedSet();
  private time = 0;

  private width = 440;
  private height = 340;
  private expanded = false;
  private selectedId: string | null = null;
  private callbacks: HouseEngineCallbacks;
  private initialized = false;
  private pendingMembers: HouseMember[] | null = null;
  private unsubscribeSprites: (() => void) | null = null;
  private spriteRetryTimer: ReturnType<typeof setTimeout> | null = null;
  private destroyed = false;
  private lastHitboxKey = '';
  private currentResolution = 1;
  private dprCleanup: (() => void) | null = null;
  private colorblindMode: ColorblindMode = 'none';
  private colorblindFilter: ColorMatrixFilter | null = null;

  constructor(callbacks: HouseEngineCallbacks = {}) {
    this.app = new Application();
    this.callbacks = callbacks;
  }

  private getTargetResolution(): number {
    // Never drop below 1x backing resolution even when WebView zoom < 1 lowers devicePixelRatio
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    return Math.min(Math.max(dpr, 1), 2);
  }

  private watchDevicePixelRatio(): void {
    this.dprCleanup?.();
    this.dprCleanup = null;
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;

    const dpr = window.devicePixelRatio || 1;
    const mql = window.matchMedia(`(resolution: ${dpr}dppx)`);
    const onChange = () => {
      if (this.destroyed) return;
      this.resize(this.width, this.height, this.expanded);
      this.watchDevicePixelRatio();
    };
    mql.addEventListener('change', onChange, { once: true });
    this.dprCleanup = () => mql.removeEventListener('change', onChange);
  }

  async init(containerEl: HTMLElement, expanded: boolean): Promise<void> {
    this.expanded = expanded;
    this.width = Math.max(containerEl.clientWidth || 440, 160);
    this.height = Math.max(containerEl.clientHeight || 340, 140);
    this.currentResolution = this.getTargetResolution();

    await this.app.init({
      width: this.width,
      height: this.height,
      backgroundAlpha: 0,
      antialias: false,
      roundPixels: true,
      resolution: this.currentResolution,
      autoDensity: true,
    });

    if (this.destroyed) {
      this.app.destroy(true);
      return;
    }

    this.watchDevicePixelRatio();

    const canvas = this.app.canvas as HTMLCanvasElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.imageRendering = 'pixelated';
    containerEl.innerHTML = '';
    containerEl.appendChild(canvas);

    const shell = buildRoomShell();
    this.depthLayer.sortableChildren = true;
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
        const h = item.h ?? 1;
        const bias = item.depthBias ?? 0;
        visual.container.zIndex = item.y + h - 1 + bias;
        this.depthLayer.addChild(visual.container);
      }
    }

    // Preload Stardew Valley character sprite sheets + activity thought bubble textures
    const actKinds = Object.keys(ACTIVITY_THOUGHT_SVG) as ActivityCategory[];
    await Promise.all([
      loadStardewSprites().catch(() => {}),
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

    this.unsubscribeSprites = subscribeStardewSpritesLoaded(() => {
      if (!this.destroyed) {
        this.refreshAllEntitySprites();
      }
    });

    if (!areStardewSpritesLoaded()) {
      this.spriteRetryTimer = setTimeout(() => {
        this.spriteRetryTimer = null;
        if (!this.destroyed) {
          void loadStardewSprites().catch(() => {});
        }
      }, 1500);
    }

    this.layoutWorld();
    this.initialized = true;
    this.applyColorblindFilter();

    if (this.pendingMembers) {
      const queued = this.pendingMembers;
      this.pendingMembers = null;
      this.syncMembers(queued);
    }

    this.app.ticker.maxFPS = 30;
    this.app.ticker.add((ticker) => this.update(ticker.deltaTime / 60));
  }

  resize(width: number, height: number, expanded: boolean): void {
    if (this.destroyed || !this.app.renderer) return;
    this.width = Math.max(width, 160);
    this.height = Math.max(height, 140);
    this.expanded = expanded;
    const nextResolution = this.getTargetResolution();
    if (Math.abs(nextResolution - this.currentResolution) > 0.01) {
      this.currentResolution = nextResolution;
      this.app.renderer.resize(this.width, this.height, nextResolution);
    } else {
      this.app.renderer.resize(this.width, this.height);
    }
    if (this.colorblindFilter) {
      this.colorblindFilter.resolution = this.currentResolution;
      this.app.stage.filterArea = this.app.screen;
    }
    this.layoutWorld();
  }

  setColorblindMode(mode: ColorblindMode): void {
    if (this.colorblindMode === mode && (mode === 'none') === (this.colorblindFilter === null)) {
      return;
    }
    this.colorblindMode = mode;
    if (!this.initialized || this.destroyed || !this.app.renderer) return;
    this.applyColorblindFilter();
  }

  private applyColorblindFilter(): void {
    if (this.destroyed || !this.app.renderer) return;
    if (this.colorblindFilter) {
      this.app.stage.filters = null;
      this.colorblindFilter.destroy();
      this.colorblindFilter = null;
    }

    const matrix = getDaltonizationColorMatrix(this.colorblindMode);
    if (!matrix) {
      this.app.stage.filters = null;
      this.app.stage.filterArea = undefined;
      return;
    }

    const filter = new ColorMatrixFilter({
      resolution: this.currentResolution,
      antialias: 'off',
    });
    filter.matrix = matrix;
    this.colorblindFilter = filter;
    this.app.stage.filterArea = this.app.screen;
    this.app.stage.filters = [filter];
  }

  private layoutWorld(): void {
    const padX = this.expanded ? 20 : 14;
    const padY = this.expanded ? 22 : 26;
    const maxScale = Math.min(
      (this.width - padX) / ROOM_NATIVE_W,
      (this.height - padY) / ROOM_NATIVE_H,
    );
    // Prefer crisp integer/half/quarter pixel scale so 16-bit pixels stay sharp across expanded & compact views,
    // while gracefully shrinking below 1x only if the viewport is smaller than the native room size.
    const scale =
      maxScale < 1
        ? Math.max(0.5, Math.floor(maxScale * 8) / 8)
        : this.expanded
          ? Math.max(1, Math.floor(maxScale * 2) / 2)
          : Math.max(1, Math.floor(maxScale * 4) / 4);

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

  private resolveActivity(activity: ActivityCategory): ActivityCategory {
    return Object.prototype.hasOwnProperty.call(ACTIVITY_META, activity) ? activity : 'chill';
  }

  private sanitizeTargetPos(pos: GridPos | undefined): GridPos | undefined {
    if (!pos || !Number.isFinite(pos.x) || !Number.isFinite(pos.y)) return undefined;
    const x = Math.round(pos.x);
    const y = Math.round(pos.y);
    if (x < 0 || y < 0 || x >= GRID_COLS || y >= GRID_ROWS) return undefined;
    if (this.blocked.has(`${x},${y}`)) return undefined;
    return { x, y };
  }

  syncMembers(members: HouseMember[]): void {
    if (this.destroyed) return;
    if (!this.initialized) {
      this.pendingMembers = members;
      return;
    }

    const currentSeats = new Map<string, string>();
    for (const [id, ent] of this.entities.entries()) {
      if (ent.seatId) currentSeats.set(id, ent.seatId);
    }
    const seatAssignments = assignSeats(members, currentSeats);
    const aliveIds = new Set<string>();

    for (const rawMember of members) {
      if (!rawMember.online) continue;
      const activity = this.resolveActivity(rawMember.activity);
      const m: HouseMember =
        activity === rawMember.activity ? rawMember : { ...rawMember, activity };
      aliveIds.add(m.id);

      const validTarget = this.sanitizeTargetPos(m.targetPos);
      const seat = seatAssignments.get(m.id);
      const goal: GridPos = validTarget ?? seat?.pos ?? { x: 11, y: 11 };
      const targetFacing: Direction = validTarget ? 'down' : (seat?.facing ?? 'down');
      const targetPose: SeatPose = validTarget
        ? 'stand'
        : m.activity === 'afk'
          ? seat?.zone === 'bedroom'
            ? 'bed_sleep'
            : 'sleep'
          : seat?.pose === 'bed_sleep'
            ? 'sit'
            : seat?.pose === 'gaming' && (m.activity === 'coding' || m.activity === 'studying')
              ? 'typing'
              : seat?.pose ?? 'stand';

      const seatOffset = validTarget ? { x: 0, y: 0 } : (seat?.seatOffset ?? { x: 0, y: 0 });

      let entity = this.entities.get(m.id);
      if (!entity) {
        entity = this.createEntity(m, goal, targetFacing, targetPose, seatOffset, seat?.id);
        this.entities.set(m.id, entity);
        this.depthLayer.addChild(entity.container);
      } else {
        entity.member = m;
        entity.seatId = seat?.id;
        entity.targetDirection = targetFacing;
        entity.targetPose = targetPose;
        entity.seatOffset = seatOffset;

        const curGoal = entity.path[entity.path.length - 1] ?? {
          x: Math.round(entity.pos.x),
          y: Math.round(entity.pos.y),
        };
        if (Math.round(curGoal.x) !== Math.round(goal.x) || Math.round(curGoal.y) !== Math.round(goal.y)) {
          entity.path = findPath(entity.pos, goal, this.blocked);
          if (entity.path.length === 0) {
            entity.pos = { ...goal };
          }
        } else if (entity.path.length === 0) {
          entity.pos = { ...goal };
        }
        entity.direction = entity.path.length > 0 ? entity.direction : targetFacing;
        entity.pose = entity.path.length > 0 ? 'stand' : targetPose;
        entity.container.zIndex = entity.pos.y + 0.1;

        this.refreshEntitySprite(entity, entity.path.length > 0 ? entity.lastWalkFrame : 0);

        entity.statusDot.clear();
        entity.statusDot.circle(0, 0, 1.8);
        entity.statusDot.fill({ color: parseInt(ACTIVITY_META[m.activity].color.replace('#', ''), 16) });
        entity.statusDot.stroke({ color: 0x1a120f, width: 0.7 });
        entity.tag.text = m.name;

        if (entity.thoughtActivity !== m.activity || entity.thoughtSprite.texture === Texture.EMPTY) {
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

  private refreshAllEntitySprites(): void {
    for (const ent of this.entities.values()) {
      this.refreshEntitySprite(ent, ent.path.length > 0 ? ent.lastWalkFrame : 0);
    }
  }

  private refreshEntitySprite(entity: AvatarEntity, walkFrame: 0 | 1 | 2): void {
    const avatarKey =
      `${avatarCacheKey(entity.member.avatar)}|${entity.direction}|${entity.pose}|${walkFrame}|${entity.member.isSelf ? 1 : 0}|${areStardewSpritesLoaded() ? 1 : 0}`;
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

  private createEntity(
    member: HouseMember,
    pos: GridPos,
    direction: Direction,
    pose: SeatPose,
    seatOffset: { x: number; y: number },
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
        fontFamily: '"Space Grotesk", sans-serif',
        fontSize: 15,
        fontWeight: '700',
        fill: member.isSelf ? '#fef08a' : '#fffbeb',
        stroke: { color: '#26140c', width: 3.5 },
      }),
    });
    tag.scale.set(0.45);
    tag.anchor.set(0.5, 1);
    tag.position.set(0, -32);
    statusDot.position.set(-tag.width / 2 - 3.5, -34.5);
    container.addChild(tag, statusDot);

    const bubbleContainer = new Container();
    const bubbleBg = new Graphics();
    const bubbleText = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: '"Space Grotesk", sans-serif',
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
    bubbleContainer.position.set(0, -39);
    bubbleContainer.visible = false;
    this.overlayLayer.addChild(bubbleContainer);

    const thoughtTex = this.thoughtTextures.get(member.activity) ?? Texture.EMPTY;
    const thoughtSprite = new Sprite(thoughtTex);
    thoughtSprite.anchor.set(0.5, 1);
    thoughtSprite.scale.set(0.85);
    this.overlayLayer.addChild(thoughtSprite);

    const worldPos = gridToWorld(pos.x, pos.y);
    const drawX = Math.round(worldPos.x + seatOffset.x);
    const drawY = Math.round(worldPos.y + seatOffset.y);
    container.position.set(drawX, drawY);
    container.zIndex = pos.y + 0.1;

    const showTag = this.expanded || member.id === this.selectedId || !!member.isSelf;
    tag.visible = showTag;
    statusDot.visible = showTag;
    thoughtSprite.position.set(drawX + 3, drawY - (showTag ? 38 : 32));

    return {
      id: member.id,
      member,
      pos: { ...pos },
      path: [],
      direction,
      pose,
      targetDirection: direction,
      targetPose: pose,
      seatOffset,
      seatId,
      walkPhase: 0,
      lastWalkFrame: 0,
      container,
      avatarKey: `${avatarCacheKey(member.avatar)}|${direction}|${pose}|0|${member.isSelf ? 1 : 0}|${areStardewSpritesLoaded() ? 1 : 0}`,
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
    };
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
            // Shimmer on the front-facing bottom row screens (tableTop=2, screen y=16..20)
            ag.rect(i * TILE_PX + 6, 17, 3, 2);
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
          if (ent.path.length === 0) {
            ent.direction = ent.targetDirection;
            ent.pose = ent.targetPose;
          }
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
        walkFrame = ent.path.length === 0 ? 0 : cycle === 1 ? 1 : cycle === 3 ? 2 : 0;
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
      const isAtSeat = ent.path.length === 0;
      const drawX = worldPos.x + (isAtSeat ? ent.seatOffset.x : 0);
      const drawY = worldPos.y + (isAtSeat ? ent.seatOffset.y : 0);
      ent.container.position.set(Math.round(drawX), Math.round(drawY));

      const speech = ent.member.speech;
      const isSpeaking = !!(speech && speech.expiresAt > now);
      if (isSpeaking && speech) {
        ent.bubbleContainer.visible = true;
        ent.bubbleContainer.position.set(drawX, drawY - 38);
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
        const offsetY = ent.tag.visible ? 38 : 32;
        ent.thoughtSprite.visible = true;
        ent.thoughtSprite.position.set(Math.round(drawX + 3), Math.round(drawY - offsetY + bob));
      } else {
        ent.thoughtSprite.visible = false;
      }

      ent.tag.visible = this.expanded || ent.id === this.selectedId || !!ent.member.isSelf;
      ent.statusDot.visible = ent.tag.visible;
      ent.statusDot.position.set(-ent.tag.width / 2 - 3.5, -34.5);

      // Top-down 3/4 Y-sorting via PixiJS v8 sortableChildren + zIndex
      ent.container.zIndex = ent.pos.y + 0.1;
    }
  }

  destroy(): void {
    this.destroyed = true;
    this.initialized = false;
    this.pendingMembers = null;
    if (this.spriteRetryTimer) {
      clearTimeout(this.spriteRetryTimer);
      this.spriteRetryTimer = null;
    }
    this.unsubscribeSprites?.();
    this.unsubscribeSprites = null;
    this.dprCleanup?.();
    this.dprCleanup = null;
    if (this.colorblindFilter) {
      this.app.stage.filters = null;
      this.colorblindFilter.destroy();
      this.colorblindFilter = null;
    }
    this.entities.clear();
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
