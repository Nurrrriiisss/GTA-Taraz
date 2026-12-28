import { INTERIORS } from './interiors';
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
/** Parks and squares, with the rectangle around each of them. */
const lawns = GROUNDS.map((ground) => {
  const xs = ground.edge.map(([x]) => x),
    zs = ground.edge.map(([, z]) => z);
  return { ground, x0: Math.min(...xs), z0: Math.min(...zs), x1: Math.max(...xs), z1: Math.max(...zs) };
});
/** Height of a stunt ramp at a place, or 0. */
export function rampAt(x: number, z: number) {
  for (let i = 0; i < TARAZ_STUNT_RAMPS.length; i++) {
    const r = TARAZ_STUNT_RAMPS[i];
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
  // This is asked for every foot, tyre and piece of scrap, so it leaves nothing for the garbage collector.
  for (let i = 0; i < INTERIORS.length; i++) {
    const r = INTERIORS[i],
      dx = x - r.x,
      dz = z - r.z;
    if (dx > 32 || dx < -32 || dz > 32 || dz < -32) continue;
    const c = Math.cos(r.yaw),
      s = Math.sin(r.yaw),
      u = Math.abs(dx * c - dz * s),
      v = dx * s + dz * c;
    if (u < r.w / 2 && Math.abs(v) < r.d / 2) return r.kind === 'hall' && u < 1.95 ? 0.101 : 0.082;
    // The slab before the door.
    if (u < 3.9 && v > 0 && v < r.d / 2 + 2.85) return 0.11;
  }
  const ramp = rampAt(x, z);
  kind = 'metal';
  if (ramp > 0) return ramp;
  let top = SOIL;
  kind = 'stone';
  for (let i = 0; i < slabs.length; i++) {
    const { site, steps, reach } = slabs[i],
      dx = x - site.x,
      dz = z - site.z;
    if (dx > reach || dx < -reach || dz > reach || dz < -reach) continue;
    const c = Math.cos(site.yaw),
      s = Math.sin(site.yaw),
      u = dx * c - dz * s,
      v = dx * s + dz * c;
    for (let k = 0; k < steps.length; k++) {
      const q = steps[k];
      if (q[4] > top && Math.abs(u - q[0]) <= q[2] / 2 && Math.abs(v - q[1]) <= q[3] / 2) top = q[4];
    }
  }
  if (top > 0) return top;
  for (let i = 0; i < TARAZ_PAYNSPRAYS.length; i++) {
    const p = TARAZ_PAYNSPRAYS[i];
    if (Math.abs(x - p.x) < 4.6 && Math.abs(z - p.z) < 4.6) return 0.08;
  }
  for (let i = 0; i < discs.length; i++) {
    const d = discs[i];
    if ((x - d.x) ** 2 + (z - d.z) ** 2 < d.r * d.r) return d.y;
  }
  const rx = x - ABAI_ROUNDABOUT.x,
    rz = z - ABAI_ROUNDABOUT.z,
    ring = Math.sqrt(rx * rx + rz * rz);
  if (Math.abs(x - platform.x) < 60 && Math.abs(z - platform.z) < 60 && inside(x, z, platform, 96, 26.5)) return PLATFORM;
  kind = ring < ABAI_ROUNDABOUT.innerRadius ? 'grass' : 'asphalt';
  if (ring < ABAI_ROUNDABOUT.outerRadius + 1.5) return ring < ABAI_ROUNDABOUT.innerRadius ? 0.43 : 0.02;
  const roads = roadsByCell.at(x, z);
  for (let i = 0; i < roads.length; i++) {
    const r = roads[i],
      dx = r.x2 - r.x1,
      dz = r.z2 - r.z1,
      len = Math.sqrt(dx * dx + dz * dz),
      along = ((x - r.x1) * dx + (z - r.z1) * dz) / len,
      aside = Math.abs((x - r.x1) * dz - (z - r.z1) * dx) / len;
    if (along < -r.width / 2 || along > len + r.width / 2) continue;
    if (aside < r.width / 2) return ROAD;
    if (!r.isBridge && aside < r.width / 2 + 2.55) top = PAVEMENT;
  }
  kind = 'stone';
  if (top > LAWN) return top;
  kind = 'grass';
  for (let i = 0; i < TARAZ_COURTYARDS.length; i++) {
    const yard = TARAZ_COURTYARDS[i];
    if (Math.abs(x - yard[0]) < yard[2] / 2 && Math.abs(z - yard[1]) < yard[3] / 2) return LAWN;
  }
  for (let i = 0; i < lawns.length; i++) {
    const { ground, x0, z0, x1, z1 } = lawns[i];
    if (x < x0 || x > x1 || z < z0 || z > z1 || !inGround(ground, x, z)) continue;
    if (ground.kind !== 'park') kind = 'stone';
    return LAWN;
  }
  kind = 'soil';
  return top;
}
