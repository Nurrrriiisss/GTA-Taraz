import type { AABB, RoadSegment } from './types';

// Static footprints can span multiple cells. Rotate their extents before insertion.
export class SpatialIndex<T> {
  private cells = new Map<number, T[]>();
  private cell(n: number) {
    return Math.floor(n / 48);
  }

  add(item: T, x: number, z: number, w: number, d: number) {
    for (let i = this.cell(x - w); i <= this.cell(x + w); i++) {
      for (let j = this.cell(z - d); j <= this.cell(z + d); j++) {
        const key = i * 65536 + j;
        const bucket = this.cells.get(key);
        if (bucket) bucket.push(item);
        else this.cells.set(key, [item]);
      }
    }
  }

  at(x: number, z: number): T[] {
    return this.cells.get(this.cell(x) * 65536 + this.cell(z)) ?? [];
  }

  range(x: number, z: number, radius: number) {
    const found = new Set<T>();
    for (let i = this.cell(x - radius); i <= this.cell(x + radius); i++) {
      for (let j = this.cell(z - radius); j <= this.cell(z + radius); j++) {
        for (const item of this.cells.get(i * 65536 + j) ?? []) found.add(item);
      }
    }
    return found;
  }
}

/** Enters a box, or something that stands for it, under all the squares it can be touched from. */
export function indexBox<T = AABB>(grid: SpatialIndex<T>, box: AABB, item: T = box as T) {
  const c = Math.abs(Math.cos(box.yaw ?? 0)),
    s = Math.abs(Math.sin(box.yaw ?? 0));
  const w = (box.maxX - box.minX) / 2,
    d = (box.maxZ - box.minZ) / 2;
  // Extra clearance covers the maximum vehicle collision radius.
  grid.add(item, box.minX + w, box.minZ + d, w * c + d * s + 4, w * s + d * c + 4);
}

const indexes = new WeakMap<AABB[], SpatialIndex<AABB>>();
export function collisionIndex(boxes: AABB[]) {
  let grid = indexes.get(boxes);
  if (!grid) {
    grid = new SpatialIndex<AABB>();
    for (const box of boxes) indexBox(grid, box);
    indexes.set(boxes, grid);
  }
  return grid;
}

export function roadIndex(roads: RoadSegment[]) {
  const grid = new SpatialIndex<RoadSegment>();
  for (const r of roads) {
    grid.add(
      r,
      (r.x1 + r.x2) / 2,
      (r.z1 + r.z2) / 2,
      Math.abs(r.x1 - r.x2) / 2 + r.width + 5,
      Math.abs(r.z1 - r.z2) / 2 + r.width + 5
    );
  }
  return grid;
}
