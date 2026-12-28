import { PART } from '../damage/anatomy';
import { across, blend, breadth, reachOf, skinAt, type Frame } from '../damage/cage';
import type { Damage, Dent } from '../damage/state';
import { SOFT, SPAN, type Dense } from './dense';

// From the list of blows to the shape of the metal. The cage says how far the structure has gone. On
// top of that every blow leaves the print of what struck: flat behind a wall, narrow around a pole.
// Behind it the sheet metal folds up. Only the vertices around the new blow are worked out again.

const STEPS = 32;
/** A blow with everything prepared that is asked for thousands of vertices. */
interface Print {
  dent: Dent;
  ux: number;
  uy: number;
  uz: number;
  vx: number;
  vy: number;
  vz: number;
  from: number;
  to: number;
  /** Surface of the obstacle and of the sound body, along the blow. */
  reach: Float32Array;
  skin: Float32Array;
  above: boolean;
}
const prints = new WeakMap<Dent, Print>();
function printOf(f: Frame, d: Dent): Print {
  let p = prints.get(d);
  if (p) return p;
  const axes = new Float32Array(6),
    above = Math.abs(d.dy) > 0.7;
  across(d, axes);
  const half = above ? f.body.W : breadth(f.body, d.dx, d.dz),
    from = Math.max(-half, d.shape[0]),
    to = Math.min(half, d.shape[d.shape.length - 2]),
    reach = new Float32Array(STEPS + 1),
    skin = new Float32Array(STEPS + 1);
  let last = 0;
  for (let i = 0; i <= STEPS; i++) {
    const a = from + ((to - from) * i) / STEPS,
      s = above ? -f.body.H : skinAt(f.body, d.dx, d.dz, axes[0], axes[2], a);
    reach[i] = reachOf(d.shape, a) + d.shift;
    skin[i] = Number.isFinite(s) ? (last = s) : last;
  }
  const [ux, uy, uz, vx, vy, vz] = axes;
  prints.set(d, (p = { dent: d, ux, uy, uz, vx, vy, vz, from, to, reach, skin, above }));
  return p;
}
const along = (list: Float32Array, k: number) => {
  const x = Math.max(0, Math.min(STEPS - 1e-4, k * STEPS)),
    i = x | 0;
  return list[i] + (list[i + 1] - list[i]) * (x - i);
};
/** Smooth and always the same, between -1 and 1. */
const wave = (x: number, y: number, z: number, s: number) =>
  Math.sin(x * 11.3 + s * 37 + 1.7 * Math.sin(z * 7.1 + s * 11)) * Math.cos(y * 13.7 - z * 9.2 + s * 23 + Math.sin(x * 5.3));

const _q = new Float32Array(3);
/** One vertex: its place after the first `n` blows of the list, and how its paint looks now. */
function place(q: Dense, i: number, move: Float32Array, list: readonly Print[], n: number, out: Float32Array, wear: Uint8Array) {
  const o = i * 3,
    x0 = q.rest[o],
    y0 = q.rest[o + 1],
    z0 = q.rest[o + 2],
    soft = q.soft[i];
  if (soft === SOFT.rigid) {
    // Wheels and the driver keep their shape and go where the body around them goes.
    out[o] = x0;
    out[o + 1] = y0;
    out[o + 2] = z0;
    return;
  }
  blend(q.frame, move, q.cell[i], q.share[o], q.share[o + 1], q.share[o + 2], _q, 0);
  let x = x0 + _q[0],
    y = y0 + _q[1],
    z = z0 + _q[2],
    scratch = 0,
    bare = 0,
    crease = 0;
  if (soft !== SOFT.inside) {
    const nx = q.out[o],
      ny = q.out[o + 1],
      nz = q.out[o + 2],
      part = q.kit[i * 4 + 1],
      hood = part === PART.hood || part === PART.trunk;
    for (let e = 0; e < n; e++) {
      const p = list[e],
        d = p.dent,
        b = x * p.vx + y * p.vy + z * p.vz,
        off = Math.max(0, d.lo - b, b - d.hi);
      if (off > 0.3) continue;
      const a = x * p.ux + y * p.uy + z * p.uz,
        beside = Math.max(0, p.from - a, a - p.to);
      if (beside > 0.45) continue;
      const k = (a - p.from) / Math.max(1e-3, p.to - p.from),
        s = x * d.dx + y * d.dy + z * d.dz,
        // How far this place lies behind the skin of a sound car.
        behind = Math.max(0, x0 * d.dx + y0 * d.dy + z0 * d.dz - along(p.skin, k)),
        rim = 1 - off / 0.3,
        // Next to the obstacle the metal is drawn in like cloth.
        front = along(p.reach, k) - beside * 1.35;
      if (behind > d.zone) continue;
      const face = -(nx * d.dx + ny * d.dy + nz * d.dz),
        need = front + Math.min(behind, 0.5) * 0.2 - s;
      if (d.depth > 0 && need > 0) {
        const push = Math.min(need, d.depth) * rim;
        x += d.dx * push;
        y += d.dy * push;
        z += d.dz * push;
      }
      if (d.depth > 0.03 && soft === SOFT.metal && face < 0.6) {
        // The surfaces that run along the blow fold up, outwards more than inwards.
        const deep = behind / d.zone,
          far = Math.max(0, 1 - beside / 0.45),
          bow = Math.sin(Math.PI * Math.min(1, deep * 1.08)),
          ripple = Math.sin((behind * 6.283) / 0.34 + d.seed * 6 + wave(x0 * 0.4, y0 * 0.3, z0 * 0.2, d.seed) * 1.6),
          // A narrow blow wrinkles the metal around it, not the whole width of the car.
          near = d.wide > 1 ? 1 : Math.exp(-(((a - d.a) / (d.wide * 0.5 + 0.42)) ** 2)),
          size = Math.min(hood ? 0.2 : 0.055, d.depth * (hood ? 0.42 : 0.2)) * far * rim * near * bow * (hood ? 0.72 + 0.28 * ripple : 0.4 + 0.6 * ripple);
        x += nx * size;
        y += ny * size;
        z += nz * size;
        crease = Math.max(crease, Math.min(1, (d.depth * bow * near * (0.55 - 0.45 * ripple)) / 0.22));
      }
      const touch = 1 - Math.min(1, Math.max(0, x * d.dx + y * d.dy + z * d.dz - front - 0.012) / 0.06);
      if (face > 0.15 && touch > 0 && beside < 0.12) {
        const hard = touch * rim * (0.6 + 0.4 * wave(x0 * 2, y0 * 2, z0 * 2, d.seed));
        if (soft === SOFT.metal && d.depth > 0) {
          // Nothing stays flat when it has been crushed.
          const size = Math.min(0.016, d.depth * 0.09) * wave(x0 * 1.7, y0 * 1.9, z0 * 1.6, d.seed + 0.4);
          x += d.dx * (size + 0.008);
          y += d.dy * (size + 0.008);
          z += d.dz * (size + 0.008);
        }
        scratch = Math.max(scratch, hard * Math.min(1, 0.45 + d.depth * 4));
        bare = Math.max(bare, hard * Math.min(1, Math.abs(d.slide) / 13 + Math.max(0, d.depth - 0.16) * 1.8));
      }
    }
  }
  // Nothing hangs below the road.
  out[o] = x;
  out[o + 1] = Math.max(0.045, y);
  out[o + 2] = z;
  wear[i * 4] = Math.max(wear[i * 4], scratch * 255);
  wear[i * 4 + 1] = Math.max(wear[i * 4 + 1], bare * 255);
  wear[i * 4 + 2] = crease * 255;
}

const SETTLE = 0.24,
  /** Vertices between two stretches that are not worth a second transfer. */
  GAP = 420;
/** The shape of one damaged vehicle. */
export class Bodywork {
  /** Where every vertex is going to stay, and where it was when the last blow came. */
  goal: Float32Array;
  private was: Float32Array;
  readonly normal: Int8Array;
  readonly wear: Uint8Array;
  private move: Float32Array;
  private known = new WeakSet<Dent>();
  private dirty: Uint8Array;
  /** The stretches of vertices that are moving now, first and last in turn, and since when. */
  readonly runs: number[] = [];
  private span = { age: SETTLE, over: 0 };
  constructor(readonly dense: Dense) {
    const n = dense.count;
    this.goal = dense.rest.slice();
    this.was = dense.rest.slice();
    this.normal = dense.normal.slice();
    this.wear = new Uint8Array(n * 4);
    this.move = new Float32Array(dense.frame.count * 3);
    this.dirty = new Uint8Array(n);
  }
  reset() {
    this.job = null;
    this.fresh = false;
    this.goal.set(this.dense.rest);
    this.was.set(this.dense.rest);
    this.normal.set(this.dense.normal);
    this.wear.fill(0);
    this.move.fill(0);
    this.known = new WeakSet();
    this.span.age = SETTLE;
  }
  private job: Generator<void, boolean> | null = null;
  /** A blow is being worked on. Until it is done the shape that is shown must stay as it is. */
  get busy() {
    return !!this.job;
  }
  /** Takes note of what has happened to the car. The work itself is done by `go`. */
  begin(d: Damage, atOnce = false) {
    this.job = this.bend(d, atOnce);
  }
  /** Works on it until the clock says stop. */
  go(until = Infinity) {
    while (this.job) {
      const r = this.job.next();
      if (r.done) {
        this.job = null;
        this.fresh ||= r.value;
      }
      if (performance.now() >= until) break;
    }
  }
  /** There is a new shape that nobody has taken over yet. */
  get ready() {
    return this.fresh;
  }
  /** True once after every new shape, see `runs`. */
  take() {
    const { fresh } = this;
    this.fresh = false;
    return fresh;
  }
  private fresh = false;
  /** All of it now. `atOnce` is for cars that come into view with old damage. */
  follow(d: Damage, atOnce = false): boolean {
    this.begin(d, atOnce);
    this.go();
    return this.take();
  }
  /** Hands back control after every cell of the cage. By then the simulation may be further on. */
  private *bend(d: Damage, atOnce: boolean): Generator<void, boolean> {
    const q = this.dense,
      f = q.frame,
      nx = f.xs.length,
      row = nx * f.ys.length,
      cells = new Uint8Array(f.count);
    const mark = (n: number) => {
      // The node belongs to the cells before it as well.
      for (const c of [n, n - 1, n - nx, n - nx - 1, n - row, n - row - 1, n - row - nx, n - row - nx - 1]) if (c >= 0) cells[c] = 1;
    };
    let any = false;
    for (let n = 0; n < f.count; n++) {
      const o = n * 3;
      if (Math.abs(d.move[o] - this.move[o]) + Math.abs(d.move[o + 1] - this.move[o + 1]) + Math.abs(d.move[o + 2] - this.move[o + 2]) < 1.5e-3) continue;
      mark(n);
      any = true;
    }
    this.move.set(d.move);
    const list = this.list;
    list.length = 0;
    let flex = 0,
      depth = 0.02;
    for (const dent of d.dents) {
      const p = printOf(f, dent);
      list.push(p);
      if (this.known.has(dent)) continue;
      this.known.add(dent);
      any = true;
      flex = Math.max(flex, dent.flex);
      depth = Math.max(depth, dent.depth);
      const { ux, uy, uz, vx, vy, vz } = p;
      for (let n = 0; n < f.count; n++) {
        const x = f.rest[n * 3] + d.move[n * 3],
          y = f.rest[n * 3 + 1] + d.move[n * 3 + 1],
          z = f.rest[n * 3 + 2] + d.move[n * 3 + 2],
          a = x * ux + y * uy + z * uz,
          b = x * vx + y * vy + z * vz;
        if (a < p.from - 0.7 || a > p.to + 0.7 || b < dent.lo - 0.75 || b > dent.hi + 0.75) continue;
        const behind = f.rest[n * 3] * dent.dx + f.rest[n * 3 + 1] * dent.dy + f.rest[n * 3 + 2] * dent.dz - along(p.skin, (a - p.from) / Math.max(1e-3, p.to - p.from));
        if (behind < dent.zone + 0.5) mark(n);
      }
    }
    if (!any) return false;
    const { dirty, goal } = this;
    dirty.fill(0);
    // What still moves from the blow before goes on from where it is.
    if (this.span.age < SETTLE) {
      this.freeze(this.was);
      for (let r = 0; r < this.runs.length; r += 2) dirty.fill(3, this.runs[r], this.runs[r + 1]);
    } else this.was.set(goal);
    for (let c = 0; c < f.count; c++) {
      if (!cells[c] || q.cells[c] === q.cells[c + 1]) continue;
      const n = this.closeTo(c, this.move);
      for (let i = q.cells[c]; i < q.cells[c + 1]; i++) {
        place(q, i, this.move, _close, n, goal, this.wear);
        dirty[i] = 1;
      }
      yield;
    }
    // The light changes on the neighbours too.
    for (let i = 0; i < q.count; i++) {
      if (dirty[i] !== 1) continue;
      for (let e = q.around[i]; e < q.around[i + 1]; e++) {
        const t = q.corners[e] * 3;
        for (let k = 0; k < 3; k++) if (!dirty[q.index[t + k]]) dirty[q.index[t + k]] = 2;
      }
    }
    for (let i = 0, n = 0; i < q.count; i++) {
      if (!dirty[i] || dirty[i] > 2) continue;
      this.shade(i);
      if (++n % 400 === 0) yield;
    }
    const { runs } = this;
    runs.length = 0;
    for (let i = 0; i < q.count; i++) {
      if (!dirty[i]) continue;
      const last = runs.length - 1;
      // Small gaps are cheaper to send along than to leave out.
      if (last > 0 && i - runs[last] < GAP) runs[last] = i + 1;
      else runs.push(i, i + 1);
    }
    this.span.age = atOnce ? SETTLE : 0;
    this.span.over = Math.min(0.4, flex / depth);
    return true;
  }
  private list: Print[] = [];
  /** Puts together the blows that can have reached anything in a cell of the cage. */
  private closeTo(c: number, move: Float32Array) {
    const f = this.dense.frame,
      row = f.xs.length,
      far = c + row * f.ys.length + row + 1;
    let n = 0;
    if (far >= f.count) {
      for (const p of this.list) _close[n++] = p;
      return n;
    }
    // Two opposite corners say where the cell is and how large.
    const a = c * 3,
      b = far * 3,
      r = f.rest,
      x = (r[a] + move[a] + r[b] + move[b]) / 2,
      y = (r[a + 1] + move[a + 1] + r[b + 1] + move[b + 1]) / 2,
      z = (r[a + 2] + move[a + 2] + r[b + 2] + move[b + 2]) / 2,
      size = Math.hypot(r[a] - r[b], r[a + 1] - r[b + 1], r[a + 2] - r[b + 2]) / 2 + 0.2;
    for (const p of this.list) {
      const u = x * p.ux + y * p.uy + z * p.uz,
        w = x * p.vx + y * p.vy + z * p.vz,
        { lo, hi, dx, dy, dz, zone } = p.dent;
      if (w + size < lo - 0.3 || w - size > hi + 0.3 || u + size < p.from - 0.45 || u - size > p.to + 0.45) continue;
      // Whatever lies far behind the skin has not felt it.
      const behind = ((r[a] + r[b]) * dx + (r[a + 1] + r[b + 1]) * dy + (r[a + 2] + r[b + 2]) * dz) / 2 - along(p.skin, (u - p.from) / Math.max(1e-3, p.to - p.from));
      if (behind - size * 1.6 > zone) continue;
      _close[n++] = p;
    }
    return n;
  }
  private shade(i: number) {
    const q = this.dense,
      g = this.goal;
    if (q.soft[i] === SOFT.rigid) return;
    let nx = 0,
      ny = 0,
      nz = 0;
    for (let e = q.around[i]; e < q.around[i + 1]; e++) {
      const t = q.corners[e] * 3,
        a = q.index[t] * 3,
        b = q.index[t + 1] * 3,
        c = q.index[t + 2] * 3,
        x1 = g[b] - g[a],
        y1 = g[b + 1] - g[a + 1],
        z1 = g[b + 2] - g[a + 2],
        x2 = g[c] - g[a],
        y2 = g[c + 1] - g[a + 1],
        z2 = g[c + 2] - g[a + 2];
      nx += y1 * z2 - z1 * y2;
      ny += z1 * x2 - x1 * z2;
      nz += x1 * y2 - y1 * x2;
    }
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-9) return;
    this.normal[i * 4] = (nx / l) * 127;
    this.normal[i * 4 + 1] = (ny / l) * 127;
    this.normal[i * 4 + 2] = (nz / l) * 127;
  }
  get moving() {
    return this.span.age < SETTLE;
  }
  /** Lets the metal give way: most of it at once, a little too far, and back by what is elastic. */
  step(dt: number) {
    if (this.span.age < SETTLE) this.span.age = Math.min(SETTLE, this.span.age + dt);
  }
  /** How far the metal has gone at this moment: most of the way at once, a little too far, and back to 1. */
  private get gone() {
    const { age, over } = this.span,
      rise = Math.min(1, age / 0.055);
    return age >= SETTLE ? 1 : 0.5 + 0.5 * rise * (2 - rise) + over * Math.sin((Math.PI * age) / SETTLE) * (1 - age / SETTLE);
  }
  /** Where every vertex is at this moment, while the metal still moves. */
  private freeze(to: Float32Array) {
    const { was, goal, runs, gone } = this;
    for (let r = 0; r < runs.length; r += 2) for (let i = runs[r] * 3; i < runs[r + 1] * 3; i++) to[i] = was[i] + (goal[i] - was[i]) * gone;
  }
  /** The same as the graphics card wants it. `at` is the place of the first vertex in the large list. */
  show(to: Int16Array, at: number) {
    const { was, goal, runs, gone } = this,
      k = 32767 / SPAN;
    for (let r = 0; r < runs.length; r += 2)
      for (let v = runs[r], i = v * 3, o = (at + v) * 4; v < runs[r + 1]; v++, i += 3, o += 4) {
        to[o] = (was[i] + (goal[i] - was[i]) * gone) * k;
        to[o + 1] = (was[i + 1] + (goal[i + 1] - was[i + 1]) * gone) * k;
        to[o + 2] = (was[i + 2] + (goal[i + 2] - was[i + 2]) * gone) * k;
      }
  }
  /** Everything as it is now, for a part that comes off. */
  at(i: number, out: { x: number; y: number; z: number }) {
    out.x = this.goal[i * 3];
    out.y = this.goal[i * 3 + 1];
    out.z = this.goal[i * 3 + 2];
    return out;
  }
}
const _close: Print[] = [];
