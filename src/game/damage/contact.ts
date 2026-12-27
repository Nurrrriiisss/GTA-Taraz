import { fromCar } from '../bodywork';
import { vehicleSpec } from '../response';
import type { TrainTouch } from '../transit';
import type { AABB, VehicleState } from '../types';
import type { WorldSimState } from '../vehiclePhysics';
import { anatomyOf, WHEELS } from './anatomy';
import { damageOf } from './state';
import { cornersOf, hullOf, metalOf, poleOf, reachAhead, roundOf, scrape, strike, yieldAt, type Contact, type Report } from './crash';

// Turns the contacts that the physics in vehiclePhysics.ts finds into blows for the bodywork.

const axes = (v: VehicleState, x: number, z: number): [number, number] => {
  const c = Math.cos(v.yaw),
    s = Math.sin(v.yaw);
  return [x * c - z * s, x * s + z * c];
};
/** Damage that the driver sees in the health bar. The player's own car keeps its old rule. */
function drain(v: VehicleState, r: Report | null) {
  if (!r || v.occupiedByPlayer || v.wreck || v.aiRole === 'target' || r.depth <= 0.02) return;
  // Other cars get weaker as well, but they never blow up from a crash alone.
  v.hp = Math.max(Math.min(v.hp, v.maxHp * 0.2), v.hp - v.maxHp * r.depth * 0.75);
}

/** Share of the usual bounce that is left when the metal has given way. */
export const spring = (r: Report | null) => (r ? Math.exp(-r.depth * 6) : 1);
/** Turning that a blow past the middle causes, radians per second. */
function spin(v: VehicleState, lever: number, change: number) {
  const { length, width } = vehicleSpec(v);
  v.angularVel += Math.max(-3.4, Math.min(3.4, ((lever * change * 12) / (length ** 2 + width ** 2)) * 0.6));
}

/** A house or a wall. (x, z) is where they touch, (nx, nz) points away from it. */
export function wallContact(sim: WorldSimState, v: VehicleState, box: Pick<AABB, 'height'>, outline: Contact['outline'], x: number, z: number, nx: number, nz: number, speed: number, along: number, dt: number) {
  if (speed <= 0.7 && Math.abs(along) < 2.5) return null;
  const c: Contact = { nx, nz, x, y: v.y + 0.55, z, speed, slide: along, outline, lo: 0, hi: box.height, surface: 'stone' },
    r = strike(sim, v, c);
  drain(v, r);
  if (!r || r.grade < 2) scrape(sim, v, c, dt);
  return r;
}

/**
 * Trunks and poles. The vehicle is a rectangle here, with the dents it already has, so that the pole
 * comes to rest inside the dent it has made. Returns the speed of the impact.
 */
export function poleContact(sim: WorldSimState, v: VehicleState, box: AABB, r: number, dt: number) {
  const px = (box.minX + box.maxX) / 2,
    pz = (box.minZ + box.maxZ) / 2,
    b = anatomyOf(v.specId),
    p = fromCar(v, { x: px, z: pz });
  if (Math.abs(p.x) > b.W + r || Math.abs(p.z) > b.L + r) return 0;
  const o = v.damage?.outline,
    ahead = reachAhead(v, p.x, 1),
    back = reachAhead(v, p.x, -1),
    left = b.W - (o?.left ?? 0),
    right = b.W - (o?.right ?? 0),
    // How far it would have to move out of the way in each direction.
    ways: [number, number, number][] = [
      [ahead + r - p.z, 0, -1],
      [back + r + p.z, 0, 1],
      [left + r - p.x, -1, 0],
      [right + r + p.x, 1, 0],
    ];
  let best = ways[0];
  for (const w of ways) if (w[0] < best[0]) best = w;
  let [out, ux, uz] = best;
  if (out <= 0) return 0;
  // Over a corner the way out leads past it.
  const cx = Math.max(-right, Math.min(left, p.x)),
    cz = Math.max(-back, Math.min(ahead, p.z)),
    dx = cx - p.x,
    dz = cz - p.z,
    d = Math.hypot(dx, dz);
  if (dx && dz) {
    if (d >= r) return 0;
    out = r - d;
    ux = dx / d;
    uz = dz / d;
  }
  const c = Math.cos(v.yaw),
    s = Math.sin(v.yaw),
    nx = ux * c + uz * s,
    nz = -ux * s + uz * c,
    vn = v.vx * nx + v.vz * nz;
  v.x += nx * out;
  v.z += nz * out;
  const hit = {
    nx,
    nz,
    x: px + nx * r,
    y: v.y + 0.55,
    z: pz + nz * r,
    speed: Math.max(0, -vn),
    slide: v.vx * nz - v.vz * nx,
    outline: roundOf(px, pz, r),
    lo: 0,
    hi: box.height,
    surface: r > 0.2 ? ('wood' as const) : ('metal' as const),
  };
  if (vn < 0) {
    const at = fromCar(v, hit),
      lever = at.z * ux - at.x * uz,
      res = strike(sim, v, hit),
      // Struck past the middle, the car swings round the pole and keeps some of its speed.
      felt = 1 / (yieldAt(v, lever) * vehicleSpec(v).mass),
      change = -vn * (1 + 0.28 * spring(res)) * Math.max(0.55, felt);
    drain(v, res);
    v.vx += change * nx;
    v.vz += change * nz;
    if (-vn > 2) spin(v, lever, change);
    // What gives way lets the pole in.
    if (res) {
      v.x -= nx * res.depth * 0.9;
      v.z -= nz * res.depth * 0.9;
    }
    if (!res || res.grade < 2) scrape(sim, v, hit, dt);
  }
  return Math.max(0, -vn);
}
export { poleOf };

/** A wagon has pushed the vehicle aside. Caught on the track, it takes the full weight of the train. */
export function trainContact(sim: WorldSimState, v: VehicleState, t: TrainTouch, trainSpeed: number, dt: number) {
  const c = Math.cos(t.yaw),
    s = Math.sin(t.yaw),
    at = (along: number, across: number) => ({ x: t.x + along * c + across * s, z: t.z - along * s + across * c }),
    outline = [at(-9.86, -1.81), at(9.86, -1.81), at(9.86, 1.81), at(-9.86, 1.81)],
    // A step to the side of more than this is no brush past the wagons: it was standing on the rails.
    caught = t.shift > 0.35 ? Math.abs(trainSpeed) * 0.6 : 0;
  wallContact(sim, v, { height: 3.6 }, outline, v.x - t.nx, v.z - t.nz, t.nx, t.nz, Math.max(t.speed, caught), trainSpeed, dt);
}

/** Two vehicles. (nx, nz) points from a to b, `speed` is how fast they close in. */
export function carContact(sim: WorldSimState, a: VehicleState, b: VehicleState, x: number, z: number, nx: number, nz: number, speed: number, along: number, dt: number) {
  const pa = fromCar(a, { x, z }),
    pb = fromCar(b, { x, z }),
    [ax, az] = axes(a, -nx, -nz),
    [bx, bz] = axes(b, nx, nz),
    A = anatomyOf(a.specId),
    B = anatomyOf(b.specId),
    la = pa.z * ax - pa.x * az,
    lb = pb.z * bx - pb.x * bz,
    ya = yieldAt(a, la),
    yb = yieldAt(b, lb),
    // The softer side takes more.
    ka = metalOf(A, ax, 0, az)[1],
    kb = metalOf(B, bx, 0, bz)[1],
    top = (v: VehicleState, d: number) => {
      const q = anatomyOf(v.specId);
      return v.y + (q.tall || q.bike ? q.H : Math.abs(d) > 0.7 ? q.belt : q.belt + 0.12);
    },
    y = Math.max(a.y, b.y) + 0.55;
  const hullA = hullOf(a),
    hullB = hullOf(b),
    ca = { nx: -nx, nz: -nz, x, y, z, speed, slide: along, outline: hullB, lo: b.y + B.sill * 0.8, hi: top(b, bz), yields: yb, share: kb / (ka + kb), surface: 'metal' as const },
    cb = { nx, nz, x, y, z, speed, slide: along, outline: hullA, lo: a.y + A.sill * 0.8, hi: top(a, az), yields: ya, share: ka / (ka + kb), surface: 'metal' as const },
    ra = strike(sim, a, ca),
    rb = strike(sim, b, cb);
  drain(a, ra);
  drain(b, rb);
  if (speed > 3) {
    const push = (1.3 * speed) / (ya + yb);
    spin(a, la, push / A.mass);
    spin(b, lb, push / B.mass);
  }
  if ((!ra || ra.grade < 2) && Math.abs(along) > 4) {
    scrape(sim, a, ca, dt);
    scrape(sim, b, cb, dt);
  }
  // Both bodies give way, so they end up closer to each other.
  const give = (ra?.give ?? 0) + (rb?.give ?? 0),
    part = B.mass / (A.mass + B.mass);
  a.x += nx * give * part;
  a.z += nz * give * part;
  b.x -= nx * give * (1 - part);
  b.z -= nz * give * (1 - part);
  return Math.min(spring(ra), spring(rb));
}

/** `upper` comes down on the roof of `lower`. */
export function roofContact(sim: WorldSimState, upper: VehicleState, lower: VehicleState, speed: number) {
  const m = vehicleSpec(upper).mass,
    U = anatomyOf(upper.specId),
    foot = [
      [-U.W, -U.axle - 0.4],
      [U.W, -U.axle - 0.4],
      [U.W, U.axle + 0.4],
      [-U.W, U.axle + 0.4],
    ].map(([x, z]) => ({ x: upper.x + x * Math.cos(upper.yaw) + z * Math.sin(upper.yaw), z: upper.z - x * Math.sin(upper.yaw) + z * Math.cos(upper.yaw) }));
  const r = strike(sim, lower, { nx: 0, ny: -1, nz: 0, x: upper.x, y: lower.y + vehicleSpec(lower).height, z: upper.z, speed, outline: foot, lo: 0, hi: 9, yields: 1 / m, share: 0.8, surface: 'metal' });
  drain(lower, r);
  return r;
}
/** Back on the wheels after a jump. One hard landing is nothing, many of them wear the suspension out. */
export function landing(v: VehicleState, speed: number) {
  if (speed < 9 || vehicleSpec(v).twoWheels) return;
  const d = damageOf(v),
    b = anatomyOf(v.specId);
  WHEELS.forEach((id, i) => {
    const c = d.corners[i],
      p = b.parts.find((q) => q.id === id)!;
    if (c.off) return;
    d.harm[id] += ((speed - 9) * 0.007) / Math.max(1, p.off / 0.4);
    if (d.harm[id] > 0.045) c.sag = Math.min(0.12, Math.max(c.sag, (d.harm[id] - 0.045) * 0.32));
  });
  d.version++;
}
