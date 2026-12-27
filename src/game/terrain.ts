import { INTERIORS, localPoint } from './interiors';
import { GROUNDS, inGround, LANDMARKS } from './landmarks';
import {
  ABAI_ROUNDABOUT,
  roadsByCell,
  stationPoint,
  TARAZ_COURTYARDS,
  TARAZ_PAYNSPRAYS,
  TARAZ_STATION_YAW,
  TARAZ_STUNT_RAMPS,
} from './tarazMapData';

// The height of the ground as it is drawn. Driving and walking are simulated on a flat plane, but
// pavements, lawns, floors and steps differ by a few centimetres and more. Feet are placed by this.

const inside = (x: number, z: number, at: { x: number; z: number; yaw: number }, w: number, d: number) => {
  const c = Math.cos(at.yaw),
    s = Math.sin(at.yaw),
    dx = x - at.x,
    dz = z - at.z,
    u = dx * c - dz * s,
    v = dx * s + dz * c;
  return Math.abs(u) <= w / 2 && Math.abs(v) <= d / 2 ? { u, v } : null;
};
const SOIL = -0.06,
  LAWN = -0.02,
  PAVEMENT = -0.011,
  ROAD = 0.012,
  PLATFORM = 0.034;
const platform = { ...stationPoint(0, -15.35), yaw: TARAZ_STATION_YAW };

/** Raised slabs of the landmarks, with the reach of each site to skip it quickly. */
const slabs = LANDMARKS.filter((s) => s.steps).map((s) => ({
  site: s,
  steps: s.steps!,
  reach: Math.max(...s.steps!.map(([u, v, w, d]) => Math.hypot(Math.abs(u) + w / 2, Math.abs(v) + d / 2))),
}));
/** Round paving that belongs to a landmark. */
const discs = [
  ['dostyk_house', 20.4, 0.012],
  ['kone_taraz', 10.6, 0.014],
].map(([id, r, y]) => ({ ...LANDMARKS.find((s) => s.id === id)!, r: r as number, y: y as number }));
/** Height of a stunt ramp at a place, or 0. */
export function rampAt(x: number, z: number) {
  for (const r of TARAZ_STUNT_RAMPS) {
    if (Math.abs(x - r.x) > r.length || Math.abs(z - r.z) > r.length) continue;
    const q = inside(x, z, r, r.width, r.length);
    if (q) return ((q.v + r.length / 2) / r.length) * r.height;
  }
  return 0;
}
/** What the ground is made of. Tyres, bullets and blasts throw up something else from each. */
export type Ground = 'asphalt' | 'stone' | 'floor' | 'grass' | 'soil' | 'metal';
let kind: Ground = 'soil';
/** Material of the ground at a place, and its height. The result is reused by the next call. */
export function groundAt(x: number, z: number) {
  found.y = surfaceAt(x, z);
  found.kind = kind;
  return found;
}
const found = { y: 0, kind: 'soil' as Ground };
export function surfaceAt(x: number, z: number) {
  kind = 'floor';
  for (const r of INTERIORS) {
    if (Math.abs(x - r.x) > 32 || Math.abs(z - r.z) > 32) continue;
    const q = localPoint(r, { x, z });
    if (Math.abs(q.x) < r.w / 2 && Math.abs(q.z) < r.d / 2)
      return r.kind === 'hall' && Math.abs(q.x) < 1.95 ? 0.101 : 0.082;
    // The slab before the door.
    if (Math.abs(q.x) < 3.9 && q.z > 0 && q.z < r.d / 2 + 2.85) return 0.11;
  }
  const ramp = rampAt(x, z);
  kind = 'metal';
  if (ramp > 0) return ramp;
  let top = SOIL;
  kind = 'stone';
  for (const { site, steps, reach } of slabs) {
    if (Math.abs(x - site.x) > reach || Math.abs(z - site.z) > reach) continue;
    for (const [u, v, w, d, h] of steps) {
      if (h <= top) continue;
      const q = inside(x, z, site, 1e3, 1e3)!;
      if (Math.abs(q.u - u) <= w / 2 && Math.abs(q.v - v) <= d / 2) top = h;
    }
  }
  if (top > 0) return top;
  for (const p of TARAZ_PAYNSPRAYS) if (Math.abs(x - p.x) < 4.6 && Math.abs(z - p.z) < 4.6) return 0.08;
  for (const d of discs) if (Math.hypot(x - d.x, z - d.z) < d.r) return d.y;
  const ring = Math.hypot(x - ABAI_ROUNDABOUT.x, z - ABAI_ROUNDABOUT.z);
  if (inside(x, z, platform, 96, 26.5)) return PLATFORM;
  kind = ring < ABAI_ROUNDABOUT.innerRadius ? 'grass' : 'asphalt';
  if (ring < ABAI_ROUNDABOUT.outerRadius + 1.5) return ring < ABAI_ROUNDABOUT.innerRadius ? 0.43 : 0.02;
  for (const r of roadsByCell.at(x, z)) {
    const dx = r.x2 - r.x1,
      dz = r.z2 - r.z1,
      len = Math.hypot(dx, dz),
      along = ((x - r.x1) * dx + (z - r.z1) * dz) / len,
      aside = Math.abs((x - r.x1) * dz - (z - r.z1) * dx) / len;
    if (along < -r.width / 2 || along > len + r.width / 2) continue;
    if (aside < r.width / 2) return ROAD;
    if (!r.isBridge && aside < r.width / 2 + 2.55) top = PAVEMENT;
  }
  kind = 'stone';
  if (top > LAWN) return top;
  kind = 'grass';
  for (const [cx, cz, w, d] of TARAZ_COURTYARDS)
    if (Math.abs(x - cx) < w / 2 && Math.abs(z - cz) < d / 2) return LAWN;
  for (const g of GROUNDS)
    if (inGround(g, x, z)) {
      if (g.kind !== 'park') kind = 'stone';
      return LAWN;
    }
  kind = 'soil';
  return top;
}
