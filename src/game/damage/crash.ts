import { fromCar, onCar } from '../bodywork';
import { vehicleSpec } from '../response';
import type { AABB, SimEvent, VehicleState } from '../types';
import type { WorldSimState } from '../vehiclePhysics';
import { anatomyOf, isPane, PART, PARTS, WHEELS, type Anatomy, type PartSpec } from './anatomy';
import { across, breadth, crush, facing, frameOf, outlineOf, reachOf, shiftAt, touch, type Blow } from './cage';
import { letGo } from './loose';
import { damageOf, paneOf, type Damage, type Dent } from './state';

// What a blow does to a vehicle. The energy of the crash decides how deep the metal is pushed in, by
// the same rule that real crash investigators use: a body resists with a certain force from the first
// centimetre on, and with more force for every further one. Speed alone means nothing here. A heavy
// car against a wall, a light one against a bus and a narrow pole all give different dents.

type Point = { x: number; z: number };
export interface Contact {
  /** Direction from the obstacle into the vehicle, in the world. */
  nx: number;
  ny?: number;
  nz: number;
  /** Where they touch. */
  x: number;
  y: number;
  z: number;
  /** Speed at which they approach each other, and at which they slide along, metres per second. */
  speed: number;
  slide?: number;
  /** Corners of the obstacle in the world, and the heights between which it stands. */
  outline: Point[];
  lo: number;
  hi: number;
  /** 1 / kg of the other side, as it feels at the point of contact. 0 for a wall. */
  yields?: number;
  /** Share of the energy that this vehicle takes. */
  share?: number;
  /** What the other side is made of. */
  surface?: SimEvent['surface'];
}
/** Newton per metre of width at the first centimetre, and more for every metre further in. */
const METAL = {
  front: [46e3, 430e3],
  rear: [38e3, 340e3],
  side: [22e3, 300e3],
  roof: [16e3, 330e3],
} as const;
const BOUNCE = 0.28;
/** Knocks that leave no trace: the panel springs back. Metres. */
export const YIELD = 0.011;
const MOST_DENTS = 26;

/** Resistance of the body in a direction, for one metre of width. */
export function metalOf(b: Anatomy, dx: number, dy: number, dz: number): [first: number, more: number] {
  if (Math.abs(dy) > 0.7) return [...METAL.roof];
  const side = Math.abs(dx),
    end = Math.abs(dz),
    sum = side + end || 1,
    e = dz < 0 ? METAL.front : METAL.rear,
    k = (b.mass / 1450) ** 0.75;
  return [(k * (METAL.side[0] * side + e[0] * end)) / sum, (k * (METAL.side[1] * side + e[1] * end)) / sum];
}
/** Depth that an energy crushes into a body that has already given way by `before`. */
export function depthFor(energy: number, wide: number, [first, more]: readonly [number, number], before = 0) {
  const start = first + more * before;
  return (Math.sqrt(start * start + (2 * more * energy) / Math.max(0.2, wide)) - start) / more;
}
/** 1 / kg that a blow feels which passes the middle of the vehicle at a distance of `lever`, turning included. */
export function yieldAt(v: VehicleState, lever: number) {
  const { mass, length, width } = vehicleSpec(v);
  return 1 / mass + (lever * lever * 12) / (mass * (length * length + width * width));
}
/** Between 0 and 1, always the same for the same car and part. */
export function lot(id: string, n: number) {
  let h = 2166136261 ^ (n * 16777619);
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  h ^= h >>> 13;
  h = Math.imul(h, 0x5bd1e995);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}
/** 0 a knock, 1 scratches, 2 bent panels, 3 crushed bodywork, 4 the structure itself. */
export const gradeOf = (depth: number): 0 | 1 | 2 | 3 | 4 => (depth <= 0 ? 0 : depth < 0.035 ? 1 : depth < 0.14 ? 2 : depth < 0.36 ? 3 : 4);

let _still = new Float32Array(0);
const still = (count: number) => (_still.length >= count * 3 ? _still : (_still = new Float32Array(count * 3)));
const _axes = new Float32Array(6),
  _was = new Float32Array(3),
  _now = new Float32Array(3);

export interface Report {
  energy: number;
  /** Depth of the new dent, and how much of it sprang back. */
  depth: number;
  flex: number;
  grade: 0 | 1 | 2 | 3 | 4;
  /** Change of speed, metres per second. */
  jolt: number;
  /** How far the vehicle comes closer to the obstacle because its body has given way, metres. */
  give: number;
}

/** One blow. Bends the body, breaks parts and glass, hurts the machinery and tells the world about it. */
export function strike(sim: WorldSimState, v: VehicleState, c: Contact): Report | null {
  if (c.speed < 0.7) return null;
  const f = frameOf(v.specId),
    { body } = f,
    s = Math.sin(v.yaw),
    co = Math.cos(v.yaw),
    dy = c.ny ?? 0,
    dx = c.nx * co - c.nz * s,
    dz = c.nx * s + c.nz * co;
  // Leaning against a wall is no crash.
  if (0.5 * body.mass * c.speed ** 2 < 160) return null;
  across({ dx, dy, dz }, _axes);
  const above = Math.abs(dy) > 0.7,
    outline = c.outline.map((p): [number, number] => {
      const q = fromCar(v, p);
      return above ? [q.x, 0] : [q.x * _axes[0] + q.z * _axes[2], q.x * dx + q.z * dz];
    }),
    shape = facing(outline),
    zs = above ? c.outline.map((p) => fromCar(v, p).z) : [];
  const blow: Blow = {
    dx,
    dy,
    dz,
    shape,
    lo: above ? Math.min(...zs) : c.lo - v.y,
    hi: above ? Math.max(...zs) : c.hi - v.y,
    depth: 0.05,
  };
  if (shape.length < 4 || shape[shape.length - 2] < -breadth(body, dx, dz) || shape[0] > breadth(body, dx, dz)) return null;
  const seen = touch(f, v.damage?.move ?? still(f.count), blow, v.damage?.dents),
    // A blow past the middle turns the vehicle instead of stopping it, and leaves less energy for the metal.
    own = above ? 1 / body.mass : yieldAt(v, seen.a),
    // Both sides give way at the same time.
    mass = 1 / (own + (c.yields ?? 0)),
    energy = 0.5 * mass * c.speed ** 2 * (1 - BOUNCE ** 2) * (c.share ?? 1),
    jolt = (mass * (1 + BOUNCE) * c.speed) / body.mass,
    metal = metalOf(body, dx, dy, dz),
    room = above ? body.room.roof : (Math.abs(dx) * body.room.side + Math.abs(dz) * (dz < 0 ? body.room.front : body.room.rear)) / (Math.abs(dx) + Math.abs(dz)),
    // A pole takes more of the structure along than its own width.
    wide = Math.min(2 * breadth(body, dx, dz), seen.wide + 0.32),
    before = Math.max(0, seen.sunk),
    raw = depthFor(energy, above ? 1.3 : wide, metal, before),
    left = Math.max(0.015, room - before),
    whole = left * (1 - Math.exp(-raw / left)),
    // Every blow springs back a little, and a light one completely.
    flex = whole < YIELD ? whole : Math.min(0.02, YIELD * 0.6 + whole * 0.07),
    depth = Math.max(0, whole - flex),
    grade = gradeOf(depth);
  // The bumper gives and comes back. Nobody will ever know.
  if (grade === 0) return { energy, depth: 0, flex, grade, jolt, give: 0 };
  const d = damageOf(v);
  d.absorbed += energy;
  const dent: Dent = {
    ...blow,
    depth,
    ...seen,
    zone: Math.max(0.55, depth * 2.1 + 0.25),
    flex,
    slide: c.slide ?? 0,
    seed: lot(v.id, d.dents.length + d.version * 7),
    t: sim.elapsedTime,
  };
  const harmed = depth > 0 ? partsNow(body, f, d) : null;
  let give = 0;
  if (depth > 0) {
    Object.assign(dent, crush(f, d.move, { ...blow, depth }, d.dents));
    const was = d.outline,
      now = (d.outline = outlineOf(f, d.move));
    if (!above) give = Math.abs(dz) * (dz < 0 ? now.front - was.front : now.rear - was.rear) + (Math.abs(dx) * (now.left + now.right - was.left - was.right)) / 2;
  } else dent.shift = seen.shift - 0.05;
  remember(d, dent);
  d.version++;
  const x = c.x,
    y = Math.max(v.y + 0.25, Math.min(c.y, v.y + body.H)),
    z = c.z;
  const report: Report = { energy, depth, flex, grade, jolt, give };
  if (grade > 0) {
    sim.events.push({ type: 'crash', x, y, z, intensity: c.speed, nx: c.nx, ny: dy, nz: c.nz, car: v.id, depth, grade, surface: c.surface });
    if (harmed) harmParts(sim, v, d, body, harmed, dent, jolt);
    breakGlass(sim, v, d, body, dent, jolt);
    hurtMachine(sim, v, d, body, dent, jolt);
  }
  return report;
}
/** The list stays short: two small dents close together become one. */
function remember(d: Damage, dent: Dent) {
  if (d.dents.length >= MOST_DENTS) {
    let least = 0;
    for (let i = 1; i < d.dents.length; i++) if (d.dents[i].depth < d.dents[least].depth) least = i;
    d.dents.splice(least, 1);
  }
  d.dents.push(dent);
}
/** Where every part is now, to find out how far a blow carries it. */
function partsNow(body: Anatomy, f: ReturnType<typeof frameOf>, d: Damage) {
  const list = new Float32Array(body.parts.length * 3);
  body.parts.forEach((p, i) => shiftAt(f, d.move, p.x, Math.min(p.y, body.H), p.z, list, i * 3));
  return list;
}
/** Place of a dent on the body: the middle of the contact, before any damage. */
export function spotOf(body: Anatomy, dent: Dent) {
  across(dent, _axes);
  if (Math.abs(dent.dy) > 0.7) return { x: dent.a, y: body.H, z: dent.b };
  // Back along the blow until the outline is reached.
  let x = _axes[0] * dent.a,
    z = _axes[2] * dent.a;
  const t = Math.min(
    Math.abs(dent.dx) > 1e-6 ? (body.W + Math.sign(dent.dx) * x) / Math.abs(dent.dx) : Infinity,
    Math.abs(dent.dz) > 1e-6 ? (body.L + Math.sign(dent.dz) * z) / Math.abs(dent.dz) : Infinity
  );
  x -= dent.dx * t;
  z -= dent.dz * t;
  return { x, y: dent.b, z };
}
const reach = (p: PartSpec, q: { x: number; y: number; z: number }) =>
  Math.hypot(Math.max(0, Math.abs(p.x - q.x) - p.w), Math.max(0, Math.abs(p.y - q.y) - p.h) * 0.6, Math.max(0, Math.abs(p.z - q.z) - p.d));

function harmParts(sim: WorldSimState, v: VehicleState, d: Damage, body: Anatomy, was: Float32Array, dent: Dent, jolt: number) {
  const f = frameOf(v.specId),
    spot = spotOf(body, dent);
  body.parts.forEach((p, i) => {
    if (d.state[p.id] === 2) return;
    shiftAt(f, d.move, p.x, Math.min(p.y, body.H), p.z, _now);
    const moved = Math.hypot(_now[0] - was[i * 3], _now[1] - was[i * 3 + 1], _now[2] - was[i * 3 + 2]),
      far = reach(p, spot);
    // Bent along with the body, struck directly, or torn loose by the jolt.
    d.harm[p.id] += moved + dent.depth * 0.7 * Math.exp(-((far / 0.35) ** 2)) + (jolt / 260) * Math.exp(-far / 0.9);
    if (p.id === PART.mirrorL || p.id === PART.mirrorR) {
      // A mirror sticks out. Sliding along anything on its side is enough.
      if (far < 0.8 && Math.sign(p.x) === Math.sign(-dent.dx) && Math.abs(dent.dx) > 0.5) d.harm[p.id] += 0.06;
    }
    const luck = 0.85 + 0.3 * lot(v.id, p.id);
    if (p.id >= WHEELS[0]) return;
    if (d.harm[p.id] > p.off * luck) tearOff(sim, v, d, p.id, jolt);
    else if (d.harm[p.id] > p.loose * luck && d.state[p.id] === 0) loosen(sim, v, d, p.id, spot.x);
  });
}
const HINGED = new Set<number>([PART.hood, PART.trunk, PART.doorL, PART.doorR, PART.bumperF, PART.bumperR]);
/** A mount gives way: bumpers hang on one side, lids and doors are no longer locked, lamps are blind. */
export function loosen(sim: WorldSimState, v: VehicleState, d: Damage, part: number, side: number) {
  const p = anatomyOf(v.specId).parts.find((q) => q.id === part);
  if (!p || d.state[part]) return;
  d.state[part] = 1;
  if (HINGED.has(part)) d.swing[part] = { angle: 0, speed: 0, side: side > 0 ? -1 : 1 };
  d.version++;
  const at = onCar(v, p.x, p.z);
  sim.events.push({ type: 'part_loose', x: at.x, y: v.y + p.y, z: at.z, intensity: 1, car: v.id, part });
}
/** The part leaves the vehicle and goes its own way. */
export function tearOff(sim: WorldSimState, v: VehicleState, d: Damage, part: number, force: number) {
  if (d.state[part] === 2) return;
  const p = anatomyOf(v.specId).parts.find((q) => q.id === part);
  if (!p) return;
  d.state[part] = 2;
  d.version++;
  const swing = d.swing[part];
  d.swing[part] = null;
  const at = letGo(sim, v, d, p, force, swing);
  sim.events.push({ type: 'part_off', x: at.x, y: at.y, z: at.z, intensity: force, car: v.id, part });
  // The window goes with its door.
  for (const g of anatomyOf(v.specId).panes) if (g.door === part) paneOf(d, g.id)!.state = 2;
}

/** Laminated glass gets a web of cracks around the blow. The other panes burst. */
export function crackPane(sim: WorldSimState, v: VehicleState, d: Damage, id: number, x: number, y: number, z: number, r: number) {
  const pane = paneOf(d, id),
    spec = anatomyOf(v.specId).panes.find((p) => p.id === id);
  if (!pane || !spec || pane.state === 2) return;
  const near = pane.cracks.find((c) => Math.hypot(c.x - x, c.y - y, c.z - z) < 0.25);
  // Struck again, a crack runs on.
  if (near) near.r = Math.min(1.7, near.r + r * 0.7);
  else if (pane.cracks.length < 4) pane.cracks.push({ x, y, z, r, seed: lot(v.id, id * 31 + pane.cracks.length) });
  const all = pane.cracks.reduce((sum, c) => sum + c.r, 0);
  if (spec.laminated ? all > 3.4 : r > 0.16 || all > 0.3) {
    pane.state = 2;
    const at = onCar(v, spec.x, spec.z);
    sim.events.push({ type: 'glass', x: at.x, y: v.y + spec.y, z: at.z, intensity: Math.hypot(v.vx, v.vz), car: v.id, part: id });
  } else {
    pane.state = 1;
    const at = onCar(v, x, z);
    sim.events.push({ type: 'glass', x: at.x, y: v.y + y, z: at.z, intensity: -1, car: v.id, part: id });
  }
  d.version++;
}
function breakGlass(sim: WorldSimState, v: VehicleState, d: Damage, body: Anatomy, dent: Dent, jolt: number) {
  const f = frameOf(v.specId),
    spot = spotOf(body, dent);
  for (const g of body.panes) {
    const pane = paneOf(d, g.id)!;
    if (pane.state === 2) continue;
    // Glass does not bend: what counts is how far its frame has been pulled out of shape.
    shiftAt(f, d.move, g.x, body.belt, g.z, _was);
    shiftAt(f, d.move, g.x, body.H, g.z, _now);
    const bent = Math.hypot(_now[0] - _was[0], _now[1] - _was[1], _now[2] - _was[2]),
      far = Math.hypot(Math.max(0, Math.abs(g.x - spot.x) - (Math.abs(g.x) < 0.1 ? g.long : 0.1)), Math.max(0, Math.abs(g.z - spot.z) - (Math.abs(g.x) < 0.1 ? 0.25 : g.long))),
      stress = bent * 2.4 + dent.depth * 1.5 * Math.exp(-far / 0.6) + jolt * 0.012 * Math.exp(-far / 1.6);
    if (g.laminated) {
      if (stress < 0.16) continue;
      const x = Math.max(-g.long * 0.8, Math.min(g.long * 0.8, spot.x * 0.7)),
        low = lot(v.id, d.dents.length) * 0.6 - 0.45;
      crackPane(sim, v, d, g.id, x, g.y + g.high * low, g.z, Math.min(1.5, 0.35 + stress * 2.2));
    } else if (stress > 0.2 * (0.85 + 0.3 * lot(v.id, g.id))) crackPane(sim, v, d, g.id, g.x, g.y, g.z, 1);
  }
}
function hurtMachine(sim: WorldSimState, v: VehicleState, d: Damage, body: Anatomy, dent: Dent, jolt: number) {
  const f = frameOf(v.specId),
    bus = v.specId === 'city_bus',
    // The engine sits behind the grille. A bus carries it in the back.
    [ex, ez] = bus ? [0, -body.L + 0.9] : body.bike ? [0, 0] : [0, (body.frontZ + body.L) / 2 + 0.1],
    end = bus ? -1 : 1,
    spot = spotOf(body, dent);
  shiftAt(f, d.move, ex, body.sill + 0.25, ez, _now);
  const squeezed = Math.max(0, -end * _now[2]),
    side = Math.abs(spot.x - ex) < body.W * 0.9 && Math.abs(spot.z - ez) < 1.1 ? dent.depth : 0;
  // It stands behind some empty space, so the first dents cost nothing.
  const block = Math.max(0, squeezed - 0.07) * 1.5 + Math.max(0, side - 0.2) * 0.5;
  d.engine = Math.max(0, Math.min(d.engine, 1 - block * block * 2.6 - block * 0.25));
  shiftAt(f, d.move, 0, body.sill + 0.25, end * body.L, _now);
  const grille = Math.max(0, -end * _now[2]);
  if (!body.bike) d.radiator = Math.max(0, Math.min(d.radiator, 1 - Math.max(0, grille - 0.1) * 3.1));
  if (d.engine < 0.12) d.dead = true;
  WHEELS.forEach((id, i) => {
    const p = body.parts.find((q) => q.id === id),
      c = d.corners[i];
    if (!p || c.off) return;
    shiftAt(f, d.move, p.x, p.y, p.z, _now);
    const moved = Math.hypot(_now[0], _now[2]),
      near = Math.hypot(Math.max(0, Math.abs(p.x - spot.x) - 0.1), Math.max(0, Math.abs(p.z - spot.z) - p.d)),
      struck = dent.depth * Math.exp(-((near / 0.45) ** 2)),
      out = Math.sign(p.x) || 1,
      luck = 0.85 + 0.3 * lot(v.id, id);
    d.harm[id] = Math.max(d.harm[id], moved * 0.9) + struck * 0.8 + (jolt / 420) * Math.exp(-near / 0.7);
    const h = d.harm[id];
    if (h < 0.045) return;
    if (h > p.off * luck) {
      c.off = true;
      c.air = 0;
      tearOff(sim, v, d, id, jolt);
      return;
    }
    // Pushed back it turns outwards, pushed in at the side it leans.
    const turn = lot(v.id, id + 40) - 0.5;
    c.toe = Math.max(-0.42, Math.min(0.42, c.toe + (dent.dz * out * 0.5 + turn * 0.6) * struck * 2.2));
    c.camber = Math.max(-0.4, Math.min(0.4, c.camber + (dent.dx * -out * 0.9 + 0.25) * struck * 1.8 * out));
    c.sag = Math.min(0.16, Math.max(c.sag, (h - 0.045) * 0.32));
    if (i % 2 === 0) d.steering = Math.max(0.12, Math.min(d.steering, 1 - (h - 0.045) * 2));
    // A rim that is driven into something cuts the tyre.
    if (c.air === 1 && struck > 0.07 * luck) puncture(sim, v, d, i, 0.25 + struck * 4);
  });
}
/** A bullet goes through a pane, or into a tyre. */
export function bulletHole(sim: WorldSimState, v: VehicleState, surface: string, at: { x: number; y: number; z: number }) {
  if (surface !== 'glass' && surface !== 'rubber') return;
  const body = anatomyOf(v.specId),
    p = fromCar(v, at),
    y = at.y - v.y;
  if (surface === 'rubber') {
    const i = WHEELS.findIndex((id) => {
      const w = body.parts.find((q) => q.id === id);
      return w && Math.hypot(w.x - p.x, w.z - p.z) < w.d * 1.4;
    });
    if (i >= 0) puncture(sim, v, damageOf(v), i, 0.35);
    return;
  }
  let near: (typeof body.panes)[number] | null = null,
    least = 0.9;
  for (const g of body.panes) {
    const flat = Math.abs(g.x) < 0.1,
      far = Math.hypot(Math.max(0, Math.abs(g.x - p.x) - (flat ? g.long : 0.12)), Math.max(0, Math.abs(g.z - p.z) - (flat ? 0.45 : g.long)));
    if (far < least) {
      least = far;
      near = g;
    }
  }
  if (near) crackPane(sim, v, damageOf(v), near.id, p.x, y, p.z, near.laminated ? 0.3 : 0.15);
}
/** Air leaves a tyre, all at once or within some seconds. */
export function puncture(sim: WorldSimState, v: VehicleState, d: Damage, corner: number, leak: number) {
  const c = d.corners[corner];
  if (!c || c.off || c.leak >= leak) return;
  c.leak = leak;
  d.version++;
  const p = anatomyOf(v.specId).parts.find((q) => q.id === WHEELS[corner]);
  if (!p) return;
  const at = onCar(v, p.x, p.z);
  sim.events.push({ type: 'tyre', x: at.x, y: v.y + 0.2, z: at.z, intensity: leak, car: v.id, part: WHEELS[corner] });
}

/** Sliding along something with little pressure: paint and a mirror are lost, the shape stays. */
export function scrape(sim: WorldSimState, v: VehicleState, c: Contact, dt: number) {
  const slide = Math.abs(c.slide ?? 0);
  if (slide < 2.5) return;
  const d = damageOf(v),
    body = anatomyOf(v.specId);
  sim.events.push({ type: 'scrape', x: c.x, y: Math.max(v.y + 0.35, Math.min(c.y, v.y + 0.9)), z: c.z, intensity: slide, nx: c.nx, nz: c.nz, car: v.id });
  if (body.bike) return;
  // The first metre leaves a mark, and then ever longer stretches make it deeper.
  const s = Math.sin(v.yaw),
    q = Math.cos(v.yaw),
    dx = c.nx * q - c.nz * s,
    dz = c.nx * s + c.nz * q,
    side = Math.abs(dz) > Math.abs(dx) ? (dz < 0 ? 0 : 1) : dx < 0 ? 2 : 3,
    was = d.scratched[side],
    now = (d.scratched[side] = was + slide * dt);
  const level = (m: number) => (m < 1 ? 0 : 1 + Math.floor(Math.log2(m) / 1.6));
  if (level(now) > level(was)) strikeLightly(sim, v, d, { ...c, slide: (c.slide! < 0 ? -1 : 1) * Math.min(14, 3 + level(now) * 2.6) });
}
function strikeLightly(sim: WorldSimState, v: VehicleState, d: Damage, c: Contact) {
  const s = Math.sin(v.yaw),
    co = Math.cos(v.yaw),
    dx = c.nx * co - c.nz * s,
    dz = c.nx * s + c.nz * co,
    f = frameOf(v.specId),
    body = f.body;
  across({ dx, dy: 0, dz }, _axes);
  const shape = facing(
    c.outline.map((p): [number, number] => {
      const q = fromCar(v, p);
      return [q.x * _axes[0] + q.z * _axes[2], q.x * dx + q.z * dz];
    })
  );
  if (shape.length < 4) return;
  const blow: Blow = { dx, dy: 0, dz, shape, lo: c.lo - v.y, hi: Math.min(c.hi - v.y, body.belt + 0.1), depth: 0.004 },
    seen = touch(f, d.move, blow, d.dents);
  remember(d, { ...blow, ...seen, zone: 0.5, flex: 0, slide: c.slide ?? 0, seed: lot(v.id, d.version), t: sim.elapsedTime });
  d.version++;
  for (const id of [PART.mirrorL, PART.mirrorR]) {
    const p = body.parts.find((q) => q.id === id);
    if (p && Math.sign(p.x) === Math.sign(-dx) && Math.abs(dx) > 0.6 && c.hi - v.y > p.y - 0.1) {
      d.harm[id] += 0.03;
      if (d.harm[id] > p.off) tearOff(sim, v, d, id, 2);
    }
  }
}

// ---- Obstacles
/** Trunks and poles are thin, whatever box the rest of the game gives them. Radius in metres, or 0. */
export const poleOf = (box: AABB) => (box.id.startsWith('tree_') ? 0.25 : box.id.startsWith('lamp_') ? 0.1 : 0);
export function cornersOf(box: AABB): Point[] {
  const w = (box.maxX - box.minX) / 2,
    l = (box.maxZ - box.minZ) / 2,
    at = { x: box.minX + w, z: box.minZ + l, yaw: box.yaw ?? 0 };
  return [onCar(at, -w, -l), onCar(at, w, -l), onCar(at, w, l), onCar(at, -w, l)];
}
export const roundOf = (x: number, z: number, r: number): Point[] =>
  Array.from({ length: 10 }, (_, i) => ({ x: x + Math.cos((i * Math.PI) / 5) * r, z: z + Math.sin((i * Math.PI) / 5) * r }));
/** The outline of a vehicle as it is now, corners rounded off a little. */
export function hullOf(v: VehicleState): Point[] {
  const b = anatomyOf(v.specId),
    o = v.damage?.outline,
    f = b.L - (o?.front ?? 0),
    r = b.L - (o?.rear ?? 0),
    l = b.W - (o?.left ?? 0) * 0.6,
    q = b.W - (o?.right ?? 0) * 0.6,
    c = Math.min(0.22, b.W * 0.3);
  return (
    [
      [-q, -r + c],
      [-q + c, -r],
      [l - c, -r],
      [l, -r + c],
      [l, f - c],
      [l - c, f],
      [-q + c, f],
      [-q, f - c],
    ] as const
  ).map(([x, z]) => onCar(v, x, z));
}
/** How far the end of a vehicle reaches at a place across, dents included. `end` is 1 ahead, -1 behind. */
export function reachAhead(v: VehicleState, x: number, end: 1 | -1) {
  const b = anatomyOf(v.specId),
    d = v.damage;
  if (!d) return b.L;
  shiftAt(frameOf(v.specId), d.move, Math.max(-b.W, Math.min(b.W, x)), (b.sill + b.belt) / 2, end * b.L, _now);
  let long = b.L + end * _now[2];
  for (const q of d.dents) {
    if (q.dz * -end < 0.8 || q.depth <= 0.02) continue;
    // The axis across points the other way at the back.
    across(q, _axes);
    long = Math.min(long, -(reachOf(q.shape, _axes[0] * x + _axes[2] * end * b.L) + q.shift));
  }
  return Math.max(b.L * 0.5, long);
}
export { isPane, PARTS };
