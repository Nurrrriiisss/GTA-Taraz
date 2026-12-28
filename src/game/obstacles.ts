import { cornersOf, poleOf } from './damage/crash';
import { indexBox, SpatialIndex } from './spatial';
import type { AABB } from './types';

// Everything that stands still and is hard, prepared for the question that is asked thousands of times
// a second: does this circle touch it? The answer comes back in one shared object, so that a busy
// street leaves nothing behind for the garbage collector.

export interface Obstacle {
  box: AABB;
  x: number;
  z: number;
  hx: number;
  hz: number;
  c: number;
  s: number;
  /** Radius of the circle around all of it. */
  far: number;
  /** Radius of a trunk or a pole, 0 for everything else. */
  pole: number;
  outline: { x: number; z: number }[] | null;
}
const indexes = new WeakMap<AABB[], SpatialIndex<Obstacle>>();
export function obstacleIndex(boxes: AABB[]) {
  let grid = indexes.get(boxes);
  if (!grid) {
    grid = new SpatialIndex<Obstacle>();
    for (const box of boxes) {
      const hx = (box.maxX - box.minX) / 2,
        hz = (box.maxZ - box.minZ) / 2,
        yaw = box.yaw ?? 0;
      const q: Obstacle = {
        box,
        x: (box.minX + box.maxX) / 2,
        z: (box.minZ + box.maxZ) / 2,
        hx,
        hz,
        c: yaw ? Math.cos(yaw) : 1,
        s: yaw ? Math.sin(yaw) : 0,
        far: Math.hypot(hx, hz),
        pole: poleOf(box),
        outline: null,
      };
      indexBox(grid, box, q);
    }
    indexes.set(boxes, grid);
  }
  return grid;
}
export const outlineOf = (q: Obstacle) => (q.outline ??= cornersOf(q.box));

/** Result of the last `push`: where the circle has to go, and which way that is. */
export const pushed = { x: 0, z: 0, nx: 0, nz: 0 };
/** Moves a circle out of a box. False when they do not touch. */
export function push(q: Obstacle, x: number, z: number, radius: number) {
  const rx = x - q.x,
    rz = z - q.z,
    reach = q.far + radius;
  if (rx * rx + rz * rz >= reach * reach) return false;
  const lx = rx * q.c - rz * q.s,
    lz = rx * q.s + rz * q.c,
    dx = lx - Math.max(-q.hx, Math.min(q.hx, lx)),
    dz = lz - Math.max(-q.hz, Math.min(q.hz, lz)),
    d2 = dx * dx + dz * dz;
  if (d2 >= radius * radius) return false;
  let nx = 0,
    nz = 0,
    overlap = 0;
  if (d2 > 1e-6) {
    const d = Math.sqrt(d2);
    nx = dx / d;
    nz = dz / d;
    overlap = radius - d;
  } else {
    // The middle is inside: out over the nearest edge.
    const a = Math.abs(lx + q.hx),
      b = Math.abs(q.hx - lx),
      c = Math.abs(lz + q.hz),
      d = Math.abs(q.hz - lz),
      least = Math.min(a, b, c, d);
    if (least === a) nx = -1;
    else if (least === b) nx = 1;
    else if (least === c) nz = -1;
    else nz = 1;
    overlap = least + radius;
  }
  pushed.nx = nx * q.c + nz * q.s;
  pushed.nz = -nx * q.s + nz * q.c;
  pushed.x = x + pushed.nx * overlap;
  pushed.z = z + pushed.nz * overlap;
  return true;
}
