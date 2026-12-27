import type { Vector3 } from 'three';
import { VEHICLE_SPECS } from '../tarazMapData';
import { collisionIndex } from '../spatial';
import type { WorldSimState } from '../vehiclePhysics';

/** Something a falling body cannot pass: a box that stands on the ground. Speeds in metres per second. */
export interface Solid {
  x: number;
  z: number;
  cos: number;
  sin: number;
  /** Half its width and depth, and its height. */
  w: number;
  d: number;
  top: number;
  vx: number;
  vz: number;
}
/** Walls and cars around a place. */
export function solidsNear(sim: WorldSimState, x: number, z: number, reach = 2.2): Solid[] {
  const found: Solid[] = [];
  for (const v of sim.vehicles) {
    const spec = VEHICLE_SPECS[v.specId],
      far = spec.length / 2 + reach;
    if (Math.abs(v.x - x) > far || Math.abs(v.z - z) > far || v.y > 1.2) continue;
    const cos = Math.cos(v.yaw),
      sin = Math.sin(v.yaw),
      box = (w: number, d: number, top: number, ahead: number) =>
        found.push({ x: v.x + sin * ahead, z: v.z + cos * ahead, cos, sin, w, d, top, vx: v.vx, vz: v.vz });
    const { width, length, height } = spec;
    if (spec.twoWheels) box(0.2, length * 0.46, 0.8, 0);
    else if (v.specId === 'city_bus' || height > 1.95) box(width / 2, length / 2, height, 0);
    else {
      // Bonnet and boot are lower than the roof.
      box(width / 2, length / 2, height * 0.62, 0);
      box(width * 0.42, length * 0.24, height * 0.97, -length * 0.05);
    }
  }
  for (const b of collisionIndex(sim.aabbs).range(x, z, reach)) {
    if (b.kind === 'water') continue;
    const w = (b.maxX - b.minX) / 2,
      d = (b.maxZ - b.minZ) / 2,
      cx = b.minX + w,
      cz = b.minZ + d,
      cos = Math.cos(b.yaw ?? 0),
      sin = Math.sin(b.yaw ?? 0),
      dx = x - cx,
      dz = z - cz;
    if (Math.abs(dx * cos - dz * sin) > w + reach || Math.abs(dx * sin + dz * cos) > d + reach) continue;
    found.push({ x: cx, z: cz, cos, sin, w, d, top: b.height, vx: 0, vz: 0 });
  }
  return found;
}

/**
 * Keep a round point out of the solids. `old` is where it was one step ago, so the speed changes
 * with it: a wall stops it, a car takes it along, a roof lets it slide. `k` is the scale of the body.
 */
export function pushOut(p: Vector3, old: Vector3, r: number, solids: readonly Solid[], step: number, k = 1) {
  for (const s of solids) {
    const dx = p.x * k - s.x,
      dz = p.z * k - s.z,
      u = dx * s.cos - dz * s.sin,
      v = dx * s.sin + dz * s.cos,
      du = s.w + r - Math.abs(u),
      dv = s.d + r - Math.abs(v),
      dy = s.top + r - p.y * k;
    if (du <= 0 || dv <= 0 || dy <= 0) continue;
    const vx = p.x - old.x,
      vz = p.z - old.z,
      gx = (s.vx * step) / k,
      gz = (s.vz * step) / k;
    if (dy < 0.34 && dy < du && dy < dv) {
      p.y += dy / k;
      old.y = Math.max(old.y, p.y);
      old.x = p.x - (vx + (gx - vx) * 0.07);
      old.z = p.z - (vz + (gz - vz) * 0.07);
      continue;
    }
    const alongU = du < dv,
      side = Math.sign(alongU ? u : v) || 1,
      nx = (alongU ? s.cos : s.sin) * side,
      nz = (alongU ? -s.sin : s.cos) * side,
      depth = (alongU ? du : dv) / k,
      into = vx * nx + vz * nz,
      want = Math.max(into, gx * nx + gz * nz);
    p.x += nx * depth;
    p.z += nz * depth;
    old.x = p.x - ((vx - into * nx) * 0.94 + nx * want);
    old.z = p.z - ((vz - into * nz) * 0.94 + nz * want);
  }
}

/** Free way from a place in one direction at the height of the hands, up to `reach` metres. */
export function clearAhead(sim: WorldSimState, x: number, z: number, yaw: number, reach: number, height = 1.25) {
  const dx = Math.sin(yaw),
    dz = Math.cos(yaw);
  let free = reach;
  for (const s of solidsNear(sim, x, z, reach)) {
    if (s.top < height) continue;
    const px = x - s.x,
      pz = z - s.z,
      u = px * s.cos - pz * s.sin,
      v = px * s.sin + pz * s.cos,
      du = dx * s.cos - dz * s.sin,
      dv = dx * s.sin + dz * s.cos;
    let near = 0,
      far = free;
    for (const [at, way, half] of [
      [u, du, s.w],
      [v, dv, s.d],
    ]) {
      if (Math.abs(way) < 1e-6) {
        if (Math.abs(at) > half) far = -1;
        continue;
      }
      const a = (-half - at) / way,
        b = (half - at) / way;
      near = Math.max(near, Math.min(a, b));
      far = Math.min(far, Math.max(a, b));
    }
    if (near < far) free = near;
  }
  return free;
}
