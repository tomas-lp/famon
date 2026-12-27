import { GRID_SIZE } from './houseLayout';
import type { Direction, GridPos } from '../types/famon';

function key(x: number, y: number): string {
  return `${x},${y}`;
}

export function getDirection(from: GridPos, to: GridPos): Direction {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0 ? 'se' : 'nw';
  }
  return dy >= 0 ? 'sw' : 'ne';
}

export function findPath(
  start: GridPos,
  goal: GridPos,
  blocked: Set<string>,
): GridPos[] {
  const sx = Math.max(0, Math.min(GRID_SIZE - 1, Math.round(start.x)));
  const sy = Math.max(0, Math.min(GRID_SIZE - 1, Math.round(start.y)));
  const gx = Math.max(0, Math.min(GRID_SIZE - 1, Math.round(goal.x)));
  const gy = Math.max(0, Math.min(GRID_SIZE - 1, Math.round(goal.y)));

  if (sx === gx && sy === gy) return [];

  const open: GridPos[] = [{ x: sx, y: sy }];
  const cameFrom = new Map<string, GridPos>();
  const gScore = new Map<string, number>([[key(sx, sy), 0]]);
  const fScore = new Map<string, number>([[key(sx, sy), Math.abs(gx - sx) + Math.abs(gy - sy)]]);
  const closed = new Set<string>();

  const dirs: GridPos[] = [
    { x: 1, y: 0 },
    { x: -1, y: 0 },
    { x: 0, y: 1 },
    { x: 0, y: -1 },
  ];

  let iterations = 0;
  while (open.length > 0 && iterations++ < 400) {
    let bestIdx = 0;
    let bestF = fScore.get(key(open[0].x, open[0].y)) ?? Infinity;
    for (let i = 1; i < open.length; i++) {
      const f = fScore.get(key(open[i].x, open[i].y)) ?? Infinity;
      if (f < bestF) {
        bestF = f;
        bestIdx = i;
      }
    }

    const current = open.splice(bestIdx, 1)[0];
    const ck = key(current.x, current.y);

    if (current.x === gx && current.y === gy) {
      const path: GridPos[] = [current];
      let curKey = ck;
      while (cameFrom.has(curKey)) {
        const prev = cameFrom.get(curKey)!;
        path.unshift(prev);
        curKey = key(prev.x, prev.y);
      }
      // Drop starting tile
      path.shift();
      return path;
    }

    closed.add(ck);

    for (const d of dirs) {
      const nx = current.x + d.x;
      const ny = current.y + d.y;
      if (nx < 0 || ny < 0 || nx >= GRID_SIZE || ny >= GRID_SIZE) continue;
      const nk = key(nx, ny);
      if (closed.has(nk)) continue;
      if (blocked.has(nk) && !(nx === gx && ny === gy)) continue;

      const tentativeG = (gScore.get(ck) ?? Infinity) + 1;
      if (tentativeG < (gScore.get(nk) ?? Infinity)) {
        cameFrom.set(nk, current);
        gScore.set(nk, tentativeG);
        fScore.set(nk, tentativeG + Math.abs(gx - nx) + Math.abs(gy - ny));
        if (!open.some((p) => p.x === nx && p.y === ny)) {
          open.push({ x: nx, y: ny });
        }
      }
    }
  }

  return [];
}
