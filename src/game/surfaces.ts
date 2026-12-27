import { profiles } from './bodywork';
import { vehicleSpec } from './response';
import { groundAt } from './terrain';
import { isPointInTalasRiver, TARAZ_BENCHES, TARAZ_URBAN_PROPS } from './tarazMapData';
import type { AABB, VehicleState } from './types';

// What a bullet strikes: the material, which way the surface faces and where exactly the hole is.
// The simulation shoots at plain boxes. Here the box of a car turns into a hood, windows and tyres,
// and the wall of a house into stone with windows in it.
export type Surface = 'stone' | 'asphalt' | 'metal' | 'glass' | 'rubber' | 'wood' | 'soil' | 'grass' | 'water' | 'cloth';
export interface Struck {
  surface: Surface;
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
}
type Point = { x: number; y: number; z: number };
/** Direction of flight: flat unit vector, and the rise per metre. */
type Way = { dx: number; dz: number; slope: number };

const props = new Map<string, Surface>([
  ...TARAZ_BENCHES.map((b): [string, Surface] => [b.id, 'wood']),
  ...TARAZ_URBAN_PROPS.map((p): [string, Surface] => [p.id, p.kind === 'planter' ? 'stone' : 'metal']),
]);

/** A shot into the ground. */
export function groundStruck(x: number, z: number): Struck {
  const water = isPointInTalasRiver(x, z, -0.23);
  if (water) return { surface: 'water', x, y: -0.14, z, nx: 0, ny: 1, nz: 0 };
  const g = groundAt(x, z);
  return {
    surface: g.kind === 'floor' ? 'stone' : g.kind,
    x,
    y: g.y,
    z,
    nx: 0,
    ny: 1,
    nz: 0,
  };
}

/** The face of a turned box that the point lies on, seen from the box. */
function face(u: number, q: number, w: number, d: number) {
  return Math.abs(u) - w > Math.abs(q) - d ? { u: Math.sign(u) || 1, q: 0 } : { u: 0, q: Math.sign(q) || 1 };
}

export function wallStruck(b: AABB, at: Point): Struck {
  const w = (b.maxX - b.minX) / 2,
    d = (b.maxZ - b.minZ) / 2,
    c = Math.cos(b.yaw ?? 0),
    s = Math.sin(b.yaw ?? 0),
    dx = at.x - b.minX - w,
    dz = at.z - b.minZ - d,
    u = dx * c - dz * s,
    q = dx * s + dz * c,
    n = face(u, q, w, d),
    out: Struck = { surface: 'stone', ...at, nx: n.u * c + n.q * s, ny: 0, nz: -n.u * s + n.q * c };
  if (b.id.startsWith('tree_')) {
    // The box is square and wider than the trunk. The hole belongs on the bark.
    const far = Math.hypot(dx, dz) || 1,
      thick = 0.24;
    Object.assign(out, { surface: 'wood', x: b.minX + w + (dx / far) * thick, z: b.minZ + d + (dz / far) * thick, nx: dx / far, nz: dz / far });
  } else if (b.id.startsWith('lamp_')) {
    const far = Math.hypot(dx, dz) || 1;
    Object.assign(out, { surface: 'metal', x: b.minX + w + (dx / far) * 0.09, z: b.minZ + d + (dz / far) * 0.09, nx: dx / far, nz: dz / far });
  } else if (props.has(b.id)) out.surface = props.get(b.id)!;
  else if (b.id.startsWith('osm_')) {
    const hole = openingAt(n.q ? w * 2 : d * 2, b.height, n.q ? u * n.q + w : -q * n.u + d, at.y, n.q !== 0);
    if (hole) out.surface = hole === 'door' ? 'wood' : 'glass';
  }
  return out;
}

/**
 * Window or door at a place on the wall of an ordinary house: `along` metres from its left edge and
 * `up` from the street. The pattern is the one drawn in render/facades.ts. Entrances are on the two
 * long sides, `front` says whether this is one of them.
 */
export function openingAt(wide: number, high: number, along: number, up: number, front: boolean): 'window' | 'door' | null {
  const house = high < 9,
    floors = house ? Math.max(1, Math.floor(high / 3.4)) : Math.max(1, Math.floor(high / 3 + 0.35)),
    columns = Math.max(1, Math.floor(wide / (house ? 3.7 : 3.2) + 0.35)),
    w = wide / columns,
    h = high / floors,
    column = Math.floor(along / w),
    x = along - column * w - w / 2,
    y = up - Math.floor(up / h) * h;
  if (!house && front && up < h && column % 4 === 2) return Math.abs(x) < 0.6 && y < 2.2 ? 'door' : null;
  return Math.abs(x) < Math.min(0.56, w / 2 - 0.36) && y > (house ? 1.33 : 1.03) && y < Math.min(house ? 2.66 : 2.34, h - 0.36) ? 'window' : null;
}

/** Where on a car the shot really ends. `at` lies on the box around it. */
export function carStruck(v: VehicleState, at: Point, way: Way): Struck {
  const spec = vehicleSpec(v),
    [rear, , , front, belt, axle, R] = profiles[v.specId],
    W = spec.width / 2,
    L = spec.length / 2,
    c = Math.cos(v.yaw),
    s = Math.sin(v.yaw),
    dx = at.x - v.x,
    dz = at.z - v.z,
    // Seen from the car: to its left, up, and ahead.
    p = { x: dx * c - dz * s, y: at.y - v.y, z: dx * s + dz * c },
    dir = { x: way.dx * c - way.dz * s, y: way.slope, z: way.dx * s + way.dz * c };
  const world = (surface: Surface, x: number, y: number, z: number, nx: number, ny: number, nz: number): Struck => ({
    surface,
    x: v.x + x * c + z * s,
    y: v.y + y,
    z: v.z - x * s + z * c,
    nx: nx * c + nz * s,
    ny,
    nz: -nx * s + nz * c,
  });
  if (spec.twoWheels) return world('metal', p.x * 0.3, p.y, p.z, Math.sign(p.x) || 1, 0, 0);
  if (p.y > belt) {
    // Over the hood: on to the cabin, which is narrower and shorter than the car.
    const hw = W * 0.86,
      z0 = L * rear,
      z1 = L * front,
      half = (z1 - z0) / 2,
      mid = (z1 + z0) / 2;
    let near = 0,
      far = Infinity;
    for (const [o, d, r] of [
      [p.x, dir.x, hw],
      [p.z - mid, dir.z, half],
    ]) {
      if (Math.abs(d) < 1e-6) {
        if (Math.abs(o) > r) near = Infinity;
        continue;
      }
      const a = (-r - o) / d,
        b = (r - o) / d;
      near = Math.max(near, Math.min(a, b));
      far = Math.min(far, Math.max(a, b));
    }
    if (near <= far && near < 20) {
      const x = p.x + dir.x * near,
        y = p.y + dir.y * near,
        z = p.z + dir.z * near,
        n = face(x, z - mid, hw, half);
      if (y > belt && y < spec.height) {
        // Pillars and roof edge are metal, the rest is glass.
        const pane = y < spec.height - 0.13 && y > belt + 0.04 && (n.u ? Math.abs(((z - z0) % 1.05) - 0.52) < 0.46 : Math.abs(x) < hw - 0.1);
        return world(pane ? 'glass' : 'metal', x, y, z, n.u, n.q ? 0.55 : 0.12, n.q);
      }
    }
    // It grazes the hood or the boot.
    return world('metal', p.x * 0.9, belt, Math.max(-L * 0.9, Math.min(L * 0.9, p.z + dir.z * 0.5)), 0, 1, 0);
  }
  const n = face(p.x, p.z, W, L),
    tyre = n.u !== 0 && Math.abs(Math.abs(p.z) - L * axle) < R * 0.95 && p.y < R * 1.9;
  return world(tyre ? 'rubber' : 'metal', p.x, p.y, p.z, n.u, 0, n.q);
}
