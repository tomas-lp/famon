import { Container, Graphics, Text, TextStyle } from 'pixi.js';
import {
  GRID_SIZE,
  WALL_HEIGHT,
  gridToIso,
  type FurnitureItem,
  type SeatPose,
} from './houseLayout';
import type { AvatarConfig, Direction } from '../types/famon';

function hexNum(hex: string): number {
  return parseInt(hex.replace('#', ''), 16);
}

function shadeHex(hex: string, factor: number): number {
  const n = hexNum(hex);
  const r = Math.min(255, Math.max(0, Math.round(((n >> 16) & 255) * factor)));
  const g = Math.min(255, Math.max(0, Math.round(((n >> 8) & 255) * factor)));
  const b = Math.min(255, Math.max(0, Math.round((n & 255) * factor)));
  return (r << 16) | (g << 8) | b;
}

export interface RoomShellRefs {
  container: Container;
  neonSign: Text;
  neonGlow: Graphics;
}

/**
 * Bare isometric Habbo-style room shell:
 * dark slate brick walls, beveled rim, tiled floor, soft shadow, and exterior FAMON sign.
 * No interior furniture or objects yet.
 */
export function buildRoomShell(): RoomShellRefs {
  const container = new Container();
  const g = new Graphics();

  const top = gridToIso(0, 0);
  const right = gridToIso(GRID_SIZE, 0);
  const bottom = gridToIso(GRID_SIZE, GRID_SIZE);
  const left = gridToIso(0, GRID_SIZE);
  const wallT = 12;

  // Soft drop shadow beneath the floating house
  const shadow = new Graphics();
  shadow.poly([
    top.x,
    top.y + 18,
    right.x + 8,
    right.y + 18,
    bottom.x,
    bottom.y + 24,
    left.x - 8,
    left.y + 18,
  ]);
  shadow.fill({ color: 0x030712, alpha: 0.45 });
  container.addChild(shadow);

  // Back-left wall
  g.poly([left.x, left.y, top.x, top.y, top.x, top.y - WALL_HEIGHT, left.x, left.y - WALL_HEIGHT]);
  g.fill({ color: 0x262b33 });
  g.stroke({ color: 0x0b0f17, width: 1.8 });

  // Back-right wall
  g.poly([top.x, top.y, right.x, right.y, right.x, right.y - WALL_HEIGHT, top.x, top.y - WALL_HEIGHT]);
  g.fill({ color: 0x303640 });
  g.stroke({ color: 0x0b0f17, width: 1.8 });

  // Subtle horizontal brick grooves
  for (let h = 10; h < WALL_HEIGHT; h += 10) {
    g.moveTo(left.x, left.y - h);
    g.lineTo(top.x, top.y - h);
    g.stroke({ color: h % 20 === 0 ? 0x181c22 : 0x1f242c, width: 1.1 });

    g.moveTo(top.x, top.y - h);
    g.lineTo(right.x, right.y - h);
    g.stroke({ color: h % 20 === 0 ? 0x1e232a : 0x252b34, width: 1.1 });
  }

  // Wall top bevel caps
  g.poly([
    left.x - wallT,
    left.y - WALL_HEIGHT - wallT * 0.5,
    top.x,
    top.y - WALL_HEIGHT - wallT,
    top.x,
    top.y - WALL_HEIGHT,
    left.x,
    left.y - WALL_HEIGHT,
  ]);
  g.fill({ color: 0x4b5563 });
  g.stroke({ color: 0x0b0f17, width: 1.6 });

  g.poly([
    top.x,
    top.y - WALL_HEIGHT - wallT,
    right.x + wallT,
    right.y - WALL_HEIGHT - wallT * 0.5,
    right.x,
    right.y - WALL_HEIGHT,
    top.x,
    top.y - WALL_HEIGHT,
  ]);
  g.fill({ color: 0x566171 });
  g.stroke({ color: 0x0b0f17, width: 1.6 });

  // Wall outer vertical trims
  g.poly([
    left.x - wallT,
    left.y - WALL_HEIGHT - wallT * 0.5,
    left.x,
    left.y - WALL_HEIGHT,
    left.x,
    left.y + 10,
    left.x - wallT,
    left.y + 4,
  ]);
  g.fill({ color: 0x1f242c });
  g.stroke({ color: 0x0b0f17, width: 1.6 });

  g.poly([
    right.x,
    right.y - WALL_HEIGHT,
    right.x + wallT,
    right.y - WALL_HEIGHT - wallT * 0.5,
    right.x + wallT,
    right.y + 4,
    right.x,
    right.y + 10,
  ]);
  g.fill({ color: 0x2a303a });
  g.stroke({ color: 0x0b0f17, width: 1.6 });

  // Floor slab thickness
  const slabH = 12;
  g.poly([left.x, left.y, bottom.x, bottom.y, bottom.x, bottom.y + slabH, left.x, left.y + slabH]);
  g.fill({ color: 0x2d343e });
  g.stroke({ color: 0x0b0f17, width: 1.8 });

  g.poly([
    bottom.x,
    bottom.y,
    right.x,
    right.y,
    right.x,
    right.y + slabH,
    bottom.x,
    bottom.y + slabH,
  ]);
  g.fill({ color: 0x3b4350 });
  g.stroke({ color: 0x0b0f17, width: 1.8 });

  // Floor surface diamond
  g.poly([top.x, top.y, right.x, right.y, bottom.x, bottom.y, left.x, left.y]);
  g.fill({ color: 0x3a404a });
  g.stroke({ color: 0x0b0f17, width: 1.6 });

  // Crisp isometric floor tile grid
  for (let i = 1; i < GRID_SIZE; i++) {
    const a = gridToIso(i, 0);
    const b = gridToIso(i, GRID_SIZE);
    g.moveTo(a.x, a.y);
    g.lineTo(b.x, b.y);
    g.stroke({ color: 0x2b313b, width: 0.9, alpha: 0.8 });

    const c = gridToIso(0, i);
    const d = gridToIso(GRID_SIZE, i);
    g.moveTo(c.x, c.y);
    g.lineTo(d.x, d.y);
    g.stroke({ color: 0x2b313b, width: 0.9, alpha: 0.8 });
  }

  // Subtle floor baseboard trim
  g.moveTo(left.x, left.y - 2);
  g.lineTo(top.x, top.y - 2);
  g.lineTo(right.x, right.y - 2);
  g.stroke({ color: 0x181c23, width: 2.2 });

  container.addChild(g);

  // Exterior neon FAMON sign above upper-right wall
  const neonGlow = new Graphics();
  const signPos = gridToIso(5.6, 0);
  neonGlow.ellipse(signPos.x + 6, signPos.y - WALL_HEIGHT - 22, 58, 18);
  neonGlow.fill({ color: 0x00e5ff, alpha: 0.14 });
  container.addChild(neonGlow);

  const neonSign = new Text({
    text: 'FAMON',
    style: new TextStyle({
      fontFamily: '"Silkscreen", monospace',
      fontSize: 22,
      fontWeight: '700',
      fill: '#e0f2fe',
      letterSpacing: 3,
      stroke: { color: '#00e5ff', width: 2.5 },
      dropShadow: {
        color: '#00e5ff',
        alpha: 0.95,
        blur: 14,
        distance: 0,
      },
    }),
  });
  neonSign.anchor.set(0.5);
  neonSign.position.set(signPos.x + 6, signPos.y - WALL_HEIGHT - 24);
  neonSign.skew.set(-0.08, 0.44);
  container.addChild(neonSign);

  return { container, neonSign, neonGlow };
}

export interface FurnitureVisual {
  container: Container;
  animated?: Graphics;
}

export function buildFurniture(_item: FurnitureItem): FurnitureVisual {
  return { container: new Container() };
}

/**
 * Draws a crisp layered Habbo-style pixel avatar anchored at the feet (0, 0).
 */
export function buildAvatarSprite(
  avatar: AvatarConfig,
  direction: Direction,
  pose: SeatPose,
  walkPhase = 0,
  isSelf = false,
): Container {
  const root = new Container();
  const g = new Graphics();

  const flip = direction === 'sw' || direction === 'nw' ? -1 : 1;
  const isBack = direction === 'nw' || direction === 'ne';
  const isSitting = pose === 'sit' || pose === 'typing' || pose === 'gaming';
  const isSleeping = pose === 'sleep';

  const skin = hexNum(avatar.skin);
  const skinShade = shadeHex(avatar.skin, 0.85);
  const hair = hexNum(avatar.hairColor);
  const hairShade = shadeHex(avatar.hairColor, 0.78);
  const shirt = hexNum(avatar.shirt);
  const shirtShade = shadeHex(avatar.shirt, 0.82);
  const pants = hexNum(avatar.pants);
  const shoes = hexNum(avatar.shoes);
  const outline = 0x0b0f17;

  // Ground shadow
  g.ellipse(0, 1, isSleeping ? 16 : 11, isSleeping ? 7 : 5.5);
  g.fill({ color: 0x030712, alpha: 0.42 });

  if (isSelf) {
    g.ellipse(0, 1, 13, 6.5);
    g.stroke({ color: 0x00e5ff, width: 1.5, alpha: 0.65 });
  }

  if (isSleeping) {
    g.roundRect(-14, -18, 22, 12, 4);
    g.fill({ color: shirt });
    g.stroke({ color: outline, width: 1.4 });
    g.circle(9, -15, 7.5);
    g.fill({ color: skin });
    g.stroke({ color: outline, width: 1.4 });
    g.arc(9, -17, 7.5, Math.PI, 0);
    g.fill({ color: hair });
    g.moveTo(6, -14);
    g.lineTo(10, -14);
    g.stroke({ color: outline, width: 1.3 });
    root.addChild(g);
    return root;
  }

  const bob = pose === 'music' ? Math.abs(Math.sin(walkPhase * 2)) * 2.5 : isSitting ? 0 : Math.abs(Math.sin(walkPhase)) * 1.6;
  const legSwing = isSitting ? 0 : Math.sin(walkPhase) * 3.5;
  const bodyY = (isSitting ? -6 : -10) - bob;

  const body = new Container();
  body.scale.x = flip;

  if (isSitting) {
    g.roundRect(-6, -10, 5, 7, 1.5);
    g.roundRect(1, -10, 5, 7, 1.5);
    g.fill({ color: pants });
    g.stroke({ color: outline, width: 1.2 });
    g.rect(-6, -4, 5, 3);
    g.rect(1, -4, 5, 3);
    g.fill({ color: shoes });
  } else {
    g.roundRect(-5.5, bodyY + 1, 4.5, 9 + legSwing * 0.4, 1);
    g.fill({ color: pants });
    g.stroke({ color: outline, width: 1.2 });
    g.roundRect(1, bodyY + 1, 4.5, 9 - legSwing * 0.4, 1);
    g.fill({ color: pants });
    g.stroke({ color: outline, width: 1.2 });
    g.rect(-6, -2 + legSwing * 0.35, 5.5, 3);
    g.rect(0.8, -2 - legSwing * 0.35, 5.5, 3);
    g.fill({ color: shoes });
  }

  const torsoTop = bodyY - 14;
  g.roundRect(-7.5, torsoTop, 15, 16, 2.5);
  g.fill({ color: shirt });
  g.stroke({ color: outline, width: 1.4 });
  g.rect(-7, torsoTop + 1, 4, 14);
  g.fill({ color: shirtShade });

  const armBounce = pose === 'typing' || pose === 'gaming' ? Math.sin(walkPhase * 4) * 1.5 : pose === 'music' ? Math.sin(walkPhase * 2) * 3 : 0;
  g.roundRect(-10.5, torsoTop + 2 + armBounce, 4, 11, 1.5);
  g.roundRect(6.5, torsoTop + 2 - armBounce, 4, 11, 1.5);
  g.fill({ color: shirt });
  g.stroke({ color: outline, width: 1.2 });
  g.circle(-8.5, torsoTop + 13 + armBounce, 2.2);
  g.circle(8.5, torsoTop + 13 - armBounce, 2.2);
  g.fill({ color: skin });

  if (pose === 'eat') {
    g.rect(8, torsoTop + 8, 4.5, 5.5);
    g.fill({ color: 0xf8fafc });
    g.stroke({ color: outline, width: 1 });
  }

  const headY = torsoTop - 11;
  g.roundRect(-8.5, headY - 8, 17, 17, 5);
  g.fill({ color: skin });
  g.stroke({ color: outline, width: 1.5 });
  g.rect(-8, headY - 6, 4, 13);
  g.fill({ color: skinShade, alpha: 0.45 });

  if (!isBack) {
    g.roundRect(-3.5, headY - 1.5, 2.5, 3.8, 0.8);
    g.roundRect(2.5, headY - 1.5, 2.5, 3.8, 0.8);
    g.fill({ color: 0x0f172a });
    g.rect(-3, headY - 1, 1, 1);
    g.rect(3, headY - 1, 1, 1);
    g.fill({ color: 0xffffff });
    g.moveTo(-1, headY + 4.5);
    g.lineTo(2.5, headY + 4.5);
    g.stroke({ color: 0x7c2d12, width: 1.2, alpha: 0.7 });
  }

  switch (avatar.hairStyle) {
    case 'spiky':
      g.poly([
        -9.5, headY - 3, -9.5, headY - 9, -6, headY - 13, -2, headY - 10,
        2, headY - 14, 6, headY - 10, 9.5, headY - 12, 9.5, headY - 3,
        6, headY - 6, -5, headY - 6,
      ]);
      g.fill({ color: hair });
      g.stroke({ color: outline, width: 1.3 });
      break;
    case 'short':
      g.roundRect(-9.2, headY - 10.5, 18.4, 7.5, 3.5);
      g.fill({ color: hair });
      g.stroke({ color: outline, width: 1.3 });
      break;
    case 'curly':
      g.circle(-5, headY - 9, 5.5);
      g.circle(0, headY - 11, 5.5);
      g.circle(5, headY - 9, 5.5);
      g.circle(-8, headY - 5, 4);
      g.circle(8, headY - 5, 4);
      g.fill({ color: hair });
      g.stroke({ color: outline, width: 1.1 });
      break;
    case 'long':
      g.roundRect(-10.5, headY - 8, 21, 20, 4);
      g.fill({ color: hairShade });
      g.roundRect(-9.5, headY - 10.5, 19, 8.5, 4);
      g.fill({ color: hair });
      g.stroke({ color: outline, width: 1.3 });
      break;
    case 'bob':
      g.roundRect(-10, headY - 10, 20, 15, 4);
      g.fill({ color: hair });
      g.stroke({ color: outline, width: 1.3 });
      if (!isBack) {
        g.roundRect(-6.5, headY - 3.5, 13.5, 11, 3);
        g.fill({ color: skin });
        g.roundRect(-3.5, headY - 1.5, 2.5, 3.8, 0.8);
        g.roundRect(2.5, headY - 1.5, 2.5, 3.8, 0.8);
        g.fill({ color: 0x0f172a });
      }
      break;
    case 'beanie':
      g.roundRect(-9.5, headY - 12, 19, 9.5, 4);
      g.fill({ color: hair });
      g.stroke({ color: outline, width: 1.3 });
      g.rect(-9.5, headY - 5, 19, 3.2);
      g.fill({ color: hairShade });
      g.stroke({ color: outline, width: 1.1 });
      break;
  }

  if (avatar.accessory === 'headphones') {
    g.arc(0, headY - 5, 10, Math.PI, 0);
    g.stroke({ color: 0x0f172a, width: 2.8 });
    g.roundRect(-11, headY - 3, 4, 7, 1.5);
    g.roundRect(7, headY - 3, 4, 7, 1.5);
    g.fill({ color: 0x00e5ff });
    g.stroke({ color: outline, width: 1.2 });
  } else if (avatar.accessory === 'glasses' && !isBack) {
    g.rect(-5, headY - 2.5, 5, 4.8);
    g.rect(1, headY - 2.5, 5, 4.8);
    g.stroke({ color: 0x0f172a, width: 1.5 });
    g.moveTo(0, headY - 0.5);
    g.lineTo(1, headY - 0.5);
    g.stroke({ color: 0x0f172a, width: 1.4 });
  } else if (avatar.accessory === 'cap') {
    g.roundRect(-9.5, headY - 11, 19, 6.5, 3);
    g.fill({ color: 0x0f172a });
    g.stroke({ color: 0x00e5ff, width: 1.2 });
    g.rect(0, headY - 6, 13, 2.8);
    g.fill({ color: 0x0f172a });
  } else if (avatar.accessory === 'catears') {
    g.poly([-8, headY - 9, -5, headY - 16, -2, headY - 9]);
    g.poly([2, headY - 9, 5, headY - 16, 8, headY - 9]);
    g.fill({ color: 0x1e293b });
    g.stroke({ color: 0xec4899, width: 1.2 });
  }

  body.addChild(g);
  root.addChild(body);
  return root;
}
