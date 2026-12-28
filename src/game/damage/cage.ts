import type { VehicleArchetypeId } from '../types';
import { anatomyOf, type Anatomy } from './anatomy';

// The body as a cage: some 160 nodes joined by beams. A blow pushes the nodes next to it inwards, as
// far as the energy reaches. Then the beams pull at their neighbours: metal folds up easily but does
// not stretch, so a crushed corner drags the hood and the fender along. What is left when everything
// has come to rest stays. The next blow starts from there.

/** Shared by all vehicles of a kind. */
export interface Frame {
  id: VehicleArchetypeId;
  body: Anatomy;
  xs: Float32Array;
  ys: Float32Array;
  zs: Float32Array;
  count: number;
  rest: Float32Array;
  /** How willingly a node moves: 1 a bumper, 0.1 the passenger cell. */
  give: Float32Array;
  /** Nodes in the air above the hood have no metal. They follow the node below them. */
  ghost: Uint8Array;
  beams: Uint16Array;
  span: Float32Array;
}
/** Shortest and longest that a beam can get. */
const SHORTEST = 0.4,
  LONGEST = 1.045;

const frames = new Map<VehicleArchetypeId, Frame>();
export function frameOf(id: VehicleArchetypeId): Frame {
  let f = frames.get(id);
  if (!f) frames.set(id, (f = build(anatomyOf(id))));
  return f;
}
export const indexOf = (f: Frame, i: number, j: number, k: number) => (k * f.ys.length + j) * f.xs.length + i;

function build(b: Anatomy): Frame {
  const { W, L, H, sill, belt } = b,
    n = Math.max(8, Math.min(17, Math.round((L * 2) / 0.47) + 1));
  const xs = Float32Array.from(b.bike ? [-W, 0, W] : [-W, -W * 0.45, W * 0.45, W]),
    ys = Float32Array.from([sill * 0.6, (sill + belt) / 2, belt, H]),
    // The ends fold first, so the nodes stand closer there.
    zs = Float32Array.from({ length: n }, (_, k) => {
      const t = (k / (n - 1)) * 2 - 1;
      return L * (t * 0.72 + 0.28 * Math.sin((t * Math.PI) / 2));
    });
  const count = xs.length * ys.length * zs.length,
    f: Frame = { id: b.id, body: b, xs, ys, zs, count, rest: new Float32Array(count * 3), give: new Float32Array(count), ghost: new Uint8Array(count), beams: new Uint16Array(), span: new Float32Array() };
  const beams: number[] = [];
  for (let k = 0; k < zs.length; k++)
    for (let j = 0; j < ys.length; j++)
      for (let i = 0; i < xs.length; i++) {
        const at = indexOf(f, i, j, k),
          z = zs[k];
        f.rest.set([xs[i], ys[j], z], at * 3);
        const cabin = z > Math.min(b.rearZ, b.roofBack) - 0.1 && z < b.frontZ + 0.1;
        f.ghost[at] = j === 3 && !cabin ? 1 : 0;
        // The cell around the people is stiff, and so is the engine. Everything outside is there to be crushed.
        const outer = i === 0 || i === xs.length - 1;
        let give = 1;
        if (z < b.frontZ && z > b.rearZ) give = outer ? (j === 3 ? 0.42 : 0.5) : 0.16;
        else if (z >= b.frontZ && z < b.axle + 0.1) give = outer ? 0.72 : 0.5;
        else if (z <= b.rearZ && z > -b.axle - 0.1) give = outer ? 0.75 : 0.6;
        f.give[at] = b.bike ? 0.8 : give;
        for (const [di, dj, dk] of [
          [1, 0, 0],
          [0, 1, 0],
          [0, 0, 1],
          [1, 0, 1],
          [-1, 0, 1],
          [0, 1, 1],
          [0, -1, 1],
          [1, 1, 0],
        ]) {
          const [p, q, r] = [i + di, j + dj, k + dk];
          if (p < 0 || q < 0 || p >= xs.length || q >= ys.length || r >= zs.length) continue;
          beams.push(at, indexOf(f, p, q, r));
        }
      }
  const real: number[] = [];
  for (let i = 0; i < beams.length; i += 2) if (!f.ghost[beams[i]] && !f.ghost[beams[i + 1]]) real.push(beams[i], beams[i + 1]);
  f.beams = Uint16Array.from(real);
  f.span = Float32Array.from({ length: real.length / 2 }, (_, i) => {
    const a = real[i * 2] * 3,
      c = real[i * 2 + 1] * 3;
    return Math.hypot(f.rest[a] - f.rest[c], f.rest[a + 1] - f.rest[c + 1], f.rest[a + 2] - f.rest[c + 2]);
  });
  return f;
}

/** Where a place lies between the nodes: the first node of its cell and three shares. */
export function cellOf(f: Frame, x: number, y: number, z: number, out: { at: number; u: number; v: number; w: number }) {
  const find = (list: Float32Array, q: number) => {
    let i = 0;
    while (i < list.length - 2 && q > list[i + 1]) i++;
    return i;
  };
  const i = find(f.xs, x),
    j = find(f.ys, y),
    k = find(f.zs, z),
    share = (list: Float32Array, n: number, q: number) => Math.max(0, Math.min(1, (q - list[n]) / (list[n + 1] - list[n])));
  out.at = indexOf(f, i, j, k);
  out.u = share(f.xs, i, x);
  out.v = share(f.ys, j, y);
  out.w = share(f.zs, k, z);
  return out;
}
const _cell = { at: 0, u: 0, v: 0, w: 0 };
/** How far the cage has moved a place on or in the body. */
export function shiftAt(f: Frame, move: Float32Array, x: number, y: number, z: number, out: Float32Array | number[], to = 0) {
  const c = cellOf(f, x, y, z, _cell);
  return blend(f, move, c.at, c.u, c.v, c.w, out, to);
}
export function blend(f: Frame, move: Float32Array, at: number, u: number, v: number, w: number, out: Float32Array | number[], to: number) {
  const row = f.xs.length * 3,
    layer = row * f.ys.length,
    a = at * 3;
  for (let c = 0; c < 3; c++) {
    const p = a + c,
      q = p + row,
      r = p + layer,
      s = r + row,
      near = (move[p] * (1 - u) + move[p + 3] * u) * (1 - v) + (move[q] * (1 - u) + move[q + 3] * u) * v,
      far = (move[r] * (1 - u) + move[r + 3] * u) * (1 - v) + (move[s] * (1 - u) + move[s + 3] * u) * v;
    out[to + c] = near * (1 - w) + far * w;
  }
  return out;
}

/**
 * What strikes the body, seen from the vehicle. `d` points into the body. Across it lie two axes: for
 * blows from the side the first is level and the second is up, for blows from above they are X and Z.
 */
export interface Blow {
  dx: number;
  dy: number;
  dz: number;
  /** Outline of the obstacle: place across and how far it reaches along d, from one end to the other. */
  shape: number[];
  /** Range on the second axis that the obstacle covers. */
  lo: number;
  hi: number;
  /** How deep it goes in, metres. */
  depth: number;
}
/** The two axes across the direction of a blow. */
export function across(b: Pick<Blow, 'dx' | 'dy' | 'dz'>, out: Float32Array | number[]) {
  if (Math.abs(b.dy) > 0.7) {
    out[0] = 1;
    out[1] = out[2] = out[3] = out[4] = 0;
    out[5] = 1;
  } else {
    const l = Math.hypot(b.dx, b.dz) || 1;
    out[0] = b.dz / l;
    out[1] = 0;
    out[2] = -b.dx / l;
    out[3] = 0;
    out[4] = 1;
    out[5] = 0;
  }
  return out;
}
/** How far the obstacle reaches at a place across. Beside it: nothing. */
export function reachOf(shape: number[], a: number) {
  const n = shape.length;
  if (a < shape[0] || a > shape[n - 2]) return -Infinity;
  for (let i = 2; i < n; i += 2)
    if (a <= shape[i]) {
      const a0 = shape[i - 2],
        k = shape[i] - a0 < 1e-6 ? 0 : (a - a0) / (shape[i] - a0);
      return shape[i - 1] + (shape[i + 1] - shape[i - 1]) * k;
    }
  return shape[n - 1];
}
/** Outline of a solid seen along d: the side that faces the body. Points are pairs (across, along). */
export function facing(points: [a: number, s: number][]) {
  const p = [...points].sort((q, r) => q[0] - r[0] || q[1] - r[1]),
    hull: [number, number][] = [];
  for (const q of p) {
    while (hull.length > 1) {
      const [a, b] = [hull[hull.length - 2], hull[hull.length - 1]];
      if ((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]) < 0) break;
      hull.pop();
    }
    // Straight above another point: only the higher one counts.
    if (hull.length && q[0] - hull[hull.length - 1][0] < 1e-6) {
      if (q[1] <= hull[hull.length - 1][1]) continue;
      hull.pop();
    }
    hull.push(q);
  }
  return hull.flat();
}

/** The structure that a narrow blow takes along with it, metres to each side. */
const WIDTH = 0.72;
const SAMPLES = 25;
const _axes = new Float32Array(6),
  _skin = new Float32Array(SAMPLES),
  _first = new Float32Array(SAMPLES),
  _press = new Float32Array(SAMPLES),
  _move = new Float32Array(3);

/** Where the body begins when one comes along d at `a` across, before any damage. */
export function skinAt(b: Anatomy, dx: number, dz: number, ux: number, uz: number, a: number) {
  // Enter the rectangle W by L along (dx, dz), on the line through a times u.
  let near = -Infinity,
    far = Infinity;
  for (let k = 0; k < 2; k++) {
    const o = (k ? uz : ux) * a,
      d = k ? dz : dx,
      r = k ? b.L : b.W;
    if (Math.abs(d) < 1e-6) {
      if (Math.abs(o) > r + 1e-4) return Infinity;
      continue;
    }
    const p = (-r - o) / d,
      q = (r - o) / d;
    near = Math.max(near, Math.min(p, q));
    far = Math.min(far, Math.max(p, q));
  }
  return near <= far ? near : Infinity;
}

/** Half of what the body measures across the direction of a blow. */
export const breadth = (b: Anatomy, dx: number, dz: number) => Math.abs(dz) * b.W + Math.abs(dx) * b.L;

export interface Pressed {
  /** How far the obstacle has been moved along d so that it stands as deep as asked. */
  shift: number;
  /** Middle of the contact across and up, and its width. */
  a: number;
  b: number;
  wide: number;
  /** How deep the body was dented there before. */
  sunk: number;
}
/** Earlier dents, as far as they matter for the next one. */
type Before = readonly (Blow & { shift: number })[];
/** Find out where the obstacle touches the body as it is now, without moving anything. */
export function touch(f: Frame, move: Float32Array, blow: Blow, before: Before = []): Pressed {
  across(blow, _axes);
  const { body } = f,
    [ux, uy, uz, vx, vy, vz] = _axes,
    { dx, dy, dz, shape } = blow,
    above = Math.abs(dy) > 0.7,
    half = above ? body.W : breadth(body, dx, dz),
    from = Math.max(-half, shape[0]),
    to = Math.min(half, shape[shape.length - 2]),
    b = above ? (Math.max(blow.lo, body.roofBack) + Math.min(blow.hi, body.roofFront)) / 2 : Math.max(blow.lo, Math.min(blow.hi, (body.sill + body.belt) * 0.5));
  let gap = Infinity,
    sunk = 0;
  const y0 = above ? body.H : b;
  for (let i = 0; i < SAMPLES; i++) {
    const a = from + ((to - from) * i) / (SAMPLES - 1),
      s = above ? -body.H : skinAt(body, dx, dz, ux, uz, a);
    _first[i] = s;
    if (!Number.isFinite(s)) {
      _skin[i] = Infinity;
      continue;
    }
    const x = dx * s + ux * a + vx * b,
      y = above ? y0 : dy * s + uy * a + vy * b,
      z = dz * s + uz * a + vz * b;
    shiftAt(f, move, x, y, z, _move);
    _skin[i] = s + _move[0] * dx + _move[1] * dy + _move[2] * dz;
    // The cage is coarse. What a pole has left between two nodes is known from the list.
    for (const q of before)
      if (q.depth > 0.01 && q.dx * dx + q.dy * dy + q.dz * dz > 0.85) _skin[i] = Math.max(_skin[i], reachOf(q.shape, a) + q.shift);
    const clear = _skin[i] - reachOf(shape, a);
    if (clear < gap) {
      gap = clear;
      sunk = _skin[i] - s;
    }
  }
  const shift = gap + blow.depth;
  let sum = 0,
    weight = 0,
    lo = Infinity,
    hi = -Infinity;
  for (let i = 0; i < SAMPLES; i++) {
    const a = from + ((to - from) * i) / (SAMPLES - 1),
      p = Math.max(0, reachOf(shape, a) + shift - _skin[i]);
    _press[i] = Number.isFinite(p) ? p : 0;
    if (_press[i] <= 0) continue;
    sum += a * _press[i];
    weight += _press[i];
    lo = Math.min(lo, a);
    hi = Math.max(hi, a);
  }
  const step = (to - from) / (SAMPLES - 1);
  return { shift, a: weight ? sum / weight : (from + to) / 2, b, wide: hi >= lo ? Math.max(step, hi - lo) : Math.max(0, to - from), sunk };
}

/** Push the nodes in and let the beams settle. Returns where it struck. */
export function crush(f: Frame, move: Float32Array, blow: Blow, before: Before = []): Pressed {
  const hit = touch(f, move, blow, before),
    { body, rest, give, ghost, beams, span, count } = f,
    { dx, dy, dz, shape, depth } = blow,
    [ux, uy, uz, vx, vy, vz] = _axes,
    above = Math.abs(dy) > 0.7,
    half = above ? body.W : breadth(body, dx, dz),
    from = Math.max(-half, shape[0]),
    to = Math.min(half, shape[shape.length - 2]),
    step = (to - from) / (SAMPLES - 1),
    // The crumple zone behind the dent folds up evenly. A deep dent needs a long one.
    zone = above ? (body.H - body.belt) * 1.05 : Math.max(0.55, depth * 2.1 + 0.25);
  const goal = _goal.length >= count ? _goal : (_goal = new Float32Array(count));
  goal.fill(-Infinity, 0, count);
  for (let n = 0; n < count; n++) {
    if (ghost[n]) continue;
    const o = n * 3,
      x = rest[o],
      y = rest[o + 1],
      z = rest[o + 2],
      a = x * ux + y * uy + z * uz,
      b = x * vx + y * vy + z * vz;
    // Above and below the obstacle the dent runs out.
    const off = Math.max(0, blow.lo - b, b - blow.hi),
      rim = Math.max(0, 1 - off / 0.42);
    if (rim <= 0) continue;
    const skin = above ? -body.H : skinAt(body, dx, dz, ux, uz, Math.max(-half, Math.min(half, a))),
      s = x * dx + y * dy + z * dz;
    if (skin === Infinity || s - skin > zone) continue;
    let most = 0;
    for (let i = 0; i < SAMPLES; i++) {
      if (_press[i] <= 0) continue;
      const side = Math.abs(from + step * i - a);
      if (side >= WIDTH) continue;
      // Metal further back than the place that was struck has nothing to do with it, even on the outside.
      const deep = Math.max(0, s - Math.min(skin, _first[i]));
      most = Math.max(most, _press[i] * (1 - side / WIDTH) * (1 - deep / zone));
    }
    if (most <= 0) continue;
    // Right behind the skin everything gives way. Further in it depends on what is there.
    const soft = give[n] + (1 - give[n]) * Math.max(0, 1 - Math.max(0, s - skin) / 0.3),
      push = most * rim * soft;
    move[o] += dx * push;
    move[o + 1] += dy * push;
    move[o + 2] += dz * push;
    // It may not slide back out while the beams pull.
    goal[n] = s + move[o] * dx + move[o + 1] * dy + move[o + 2] * dz - 0.01;
  }
  for (let pass = 0; pass < 9; pass++) {
    for (let i = 0; i < span.length; i++) {
      const p = beams[i * 2],
        q = beams[i * 2 + 1],
        a = p * 3,
        c = q * 3,
        x = rest[c] + move[c] - rest[a] - move[a],
        y = rest[c + 1] + move[c + 1] - rest[a + 1] - move[a + 1],
        z = rest[c + 2] + move[c + 2] - rest[a + 2] - move[a + 2],
        long = Math.sqrt(x * x + y * y + z * z),
        most = span[i] * LONGEST,
        least = span[i] * SHORTEST;
      if (long <= most && long >= least) continue;
      const k = (long - (long > most ? most : least)) / Math.max(1e-4, long) / (give[p] + give[q]),
        g = k * give[p],
        h = k * give[q];
      move[a] += x * g;
      move[a + 1] += y * g;
      move[a + 2] += z * g;
      move[c] -= x * h;
      move[c + 1] -= y * h;
      move[c + 2] -= z * h;
    }
    for (let n = 0; n < count; n++) {
      if (goal[n] === -Infinity) continue;
      const o = n * 3,
        short = goal[n] - ((rest[o] + move[o]) * dx + (rest[o + 1] + move[o + 1]) * dy + (rest[o + 2] + move[o + 2]) * dz);
      if (short <= 0) continue;
      move[o] += dx * short;
      move[o + 1] += dy * short;
      move[o + 2] += dz * short;
    }
  }
  settleGhosts(f, move);
  return hit;
}
let _goal = new Float32Array(200);
function settleGhosts(f: Frame, move: Float32Array) {
  const row = f.xs.length;
  for (let n = 0; n < f.count; n++)
    if (f.ghost[n]) for (let c = 0; c < 3; c++) move[n * 3 + c] = move[(n - row) * 3 + c];
}
/** Mean way that the nodes of one end or side have been pushed in, at the height of the bumpers. */
export function outlineOf(f: Frame, move: Float32Array) {
  const nx = f.xs.length,
    nz = f.zs.length,
    mean = (list: number[][], axis: number, sign: number) => {
      let sum = 0;
      for (const [i, j, k] of list) sum += Math.max(0, sign * move[indexOf(f, i, j, k) * 3 + axis]);
      return sum / list.length;
    };
  const end = (k: number) => Array.from({ length: nx * 2 }, (_, n) => [n % nx, n < nx ? 0 : 1, k]),
    flank = (i: number) => Array.from({ length: (nz - 2) * 2 }, (_, n) => [i, n % 2, 1 + (n >> 1)]);
  return { front: mean(end(nz - 1), 2, -1), rear: mean(end(0), 2, 1), left: mean(flank(nx - 1), 0, -1), right: mean(flank(0), 0, 1) };
}
