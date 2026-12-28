import { PART } from '../damage/anatomy';
import { cellOf, frameOf, type Frame } from '../damage/cage';
import type { VehicleArchetypeId } from '../types';
import { JOINT, KIND, weldSlowly, type Corners, type Soup } from './kit';

// The model that can be bent: the same surfaces cut into pieces of a hand's breadth, with everything
// worked out in advance that a dent needs to know. The vertices lie in the order of the cells of the
// cage, so a blow only touches one stretch of the list and only that goes to the graphics card.

export interface Dense {
  frame: Frame;
  count: number;
  /** As it left the factory. */
  rest: Float32Array;
  normal: Int8Array;
  hue: Uint8Array;
  kit: Uint8Array;
  spot: Uint16Array;
  index: Uint16Array;
  /** Cell of the cage and place inside it. */
  cell: Uint16Array;
  share: Float32Array;
  /** First vertex of every cell, and one more. */
  cells: Uint32Array;
  /** How it takes a blow, see SOFT. */
  soft: Uint8Array;
  /** The way out of the body, the same for all vertices at a place, so that no seam opens. */
  out: Float32Array;
  /** Triangles around every vertex: first entry, and the list. */
  around: Uint32Array;
  corners: Uint16Array;
  /** What belongs to each part that can come off: its vertices, and its triangles made of them. */
  cuts: ({ list: number[]; index: number[] } | undefined)[];
}
/** Not at all, sheet metal, glass and lamps that only go along, things inside. */
export const SOFT = { rigid: 0, metal: 1, stiff: 2, inside: 3 } as const;

const longest = (kind: number, inside: number, coarse: number) =>
  coarse * (inside ? 0.8 : kind === KIND.paint ? 0.24 : kind === KIND.glass ? 0.45 : kind === KIND.sign ? 0.25 : 0.4);
const RIGID = new Set<number>([PART.wheelFL, PART.wheelFR, PART.wheelRL, PART.wheelRR, JOINT.wheel, JOINT.driver]);

/**
 * Cut every edge in half until none is too long. Neighbours cut the same edge at the same place.
 * Written as a generator: the work is spread over many frames, see chores.ts.
 */
function* divide(h: Corners, coarse: number): Generator<void, Corners> {
  const out: Corners = { position: [], normal: [], hue: [], kit: [], spot: [] },
    // Eleven numbers for a corner: place, normal, colour and place on its pane.
    v: number[] = [],
    stack: number[] = [];
  const pick = (i: number) => {
    const id = v.length / 11;
    v.push(h.position[i * 3], h.position[i * 3 + 1], h.position[i * 3 + 2], h.normal[i * 3], h.normal[i * 3 + 1], h.normal[i * 3 + 2]);
    v.push(h.hue[i * 3], h.hue[i * 3 + 1], h.hue[i * 3 + 2], h.spot[i * 2], h.spot[i * 2 + 1]);
    return id;
  };
  const middle = (a: number, b: number) => {
    const id = v.length / 11;
    for (let k = 0; k < 11; k++) v.push((v[a * 11 + k] + v[b * 11 + k]) / 2);
    return id;
  };
  const long = (a: number, b: number) => (v[a * 11] - v[b * 11]) ** 2 + (v[a * 11 + 1] - v[b * 11 + 1]) ** 2 + (v[a * 11 + 2] - v[b * 11 + 2]) ** 2;
  const total = h.position.length / 3;
  let work = 0;
  for (let t = 0; t < total; t += 3) {
    const k0 = h.kit[t * 4],
      k1 = h.kit[t * 4 + 1],
      k2 = h.kit[t * 4 + 2],
      k3 = h.kit[t * 4 + 3],
      rigid = RIGID.has(k1),
      most = longest(k0, k3, coarse) ** 2;
    v.length = 0;
    stack.push(pick(t), pick(t + 1), pick(t + 2));
    while (stack.length) {
      const c = stack.pop()!,
        b = stack.pop()!,
        a = stack.pop()!,
        ab = long(a, b),
        bc = long(b, c),
        ca = long(c, a),
        top = Math.max(ab, bc, ca);
      if (rigid || top <= most) {
        for (const q of [a, b, c]) {
          const o = q * 11;
          out.position.push(v[o], v[o + 1], v[o + 2]);
          out.normal.push(v[o + 3], v[o + 4], v[o + 5]);
          out.hue.push(v[o + 6], v[o + 7], v[o + 8]);
          out.spot.push(v[o + 9], v[o + 10]);
          out.kit.push(k0, k1, k2, k3);
        }
        if (++work % 1500 === 0) yield;
      } else if (top === ab) {
        const m = middle(a, b);
        stack.push(a, m, c, m, b, c);
      } else if (top === bc) {
        const m = middle(b, c);
        stack.push(a, b, m, a, m, c);
      } else {
        const m = middle(c, a);
        stack.push(a, b, m, m, b, c);
      }
    }
  }
  return out;
}

/** Metres that the largest number stands for. Two bytes for a place are exact to a sixth of a millimetre. */
export const SPAN = 5.5;
/** Places as the graphics card gets them, `at` is the first vertex to write. */
export function shrink(from: Float32Array, to: Int16Array, at = 0, first = 0, last = from.length / 3) {
  const k = 32767 / SPAN;
  for (let i = first, o = (at + first) * 4, a = first * 3; i < last; i++, o += 4, a += 3) {
    to[o] = from[a] * k;
    to[o + 1] = from[a + 1] * k;
    to[o + 2] = from[a + 2] * k;
  }
  return to;
}
/** Bytes as the graphics card wants them. Colours are stored as roots, so that dark ones keep their steps. */
export function pack(s: Soup) {
  const n = s.count,
    normal = new Int8Array(n * 4),
    hue = new Uint8Array(n * 4),
    spot = new Uint16Array(n * 2);
  for (let i = 0; i < n; i++) {
    const l = Math.hypot(s.normal[i * 3], s.normal[i * 3 + 1], s.normal[i * 3 + 2]) || 1;
    for (let c = 0; c < 3; c++) {
      normal[i * 4 + c] = Math.round((s.normal[i * 3 + c] / l) * 127);
      hue[i * 4 + c] = Math.round(Math.min(1, Math.sqrt(s.hue[i * 3 + c] / 1.6)) * 255);
    }
    for (let c = 0; c < 2; c++) spot[i * 2 + c] = Math.round(Math.max(0, Math.min(1, s.spot[i * 2 + c])) * 65535);
  }
  return { normal, hue, spot };
}

/** `coarse` above 1 makes a simpler one, for cars that are seen from further away. */
export function* makeDense(id: VehicleArchetypeId, heap: Corners, coarse = 1): Generator<void, Dense> {
  const f = frameOf(id),
    { W, L, H } = f.body,
    // A bus is cut into larger pieces than a car.
    cut = yield* divide(heap, coarse * Math.max(1, ((L * (H + W)) / 5.4) ** 0.6));
  yield;
  const s = yield* weldSlowly(cut);
  yield;
  const n = s.count,
    c = { at: 0, u: 0, v: 0, w: 0 },
    at = new Uint16Array(n),
    order = new Uint32Array(n),
    first = new Uint32Array(f.count + 1);
  for (let i = 0; i < n; i++) {
    at[i] = cellOf(f, s.position[i * 3], s.position[i * 3 + 1], s.position[i * 3 + 2], c).at;
    first[at[i] + 1]++;
  }
  for (let i = 0; i < f.count; i++) first[i + 1] += first[i];
  const next = first.slice(),
    place = new Uint32Array(n);
  for (let i = 0; i < n; i++) {
    const to = next[at[i]]++;
    order[to] = i;
    place[i] = to;
  }
  const sorted: Soup = {
    count: n,
    position: new Float32Array(n * 3),
    normal: new Float32Array(n * 3),
    hue: new Float32Array(n * 3),
    kit: new Uint8Array(n * 4),
    spot: new Float32Array(n * 2),
    index: new Uint32Array(0),
  };
  const index = Uint16Array.from(s.index, (i) => place[i]);
  yield;
  const cell = new Uint16Array(n),
    share = new Float32Array(n * 3),
    soft = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const o = order[i];
    for (let k = 0; k < 3; k++) {
      sorted.position[i * 3 + k] = s.position[o * 3 + k];
      sorted.normal[i * 3 + k] = s.normal[o * 3 + k];
      sorted.hue[i * 3 + k] = s.hue[o * 3 + k];
    }
    for (let k = 0; k < 4; k++) sorted.kit[i * 4 + k] = s.kit[o * 4 + k];
    for (let k = 0; k < 2; k++) sorted.spot[i * 2 + k] = s.spot[o * 2 + k];
    cellOf(f, sorted.position[i * 3], sorted.position[i * 3 + 1], sorted.position[i * 3 + 2], c);
    cell[i] = c.at;
    share.set([c.u, c.v, c.w], i * 3);
    const [kind, part, , inside] = sorted.kit.subarray(i * 4, i * 4 + 4);
    soft[i] =
      part >= PART.wheelFL && part <= PART.wheelRR
        ? SOFT.rigid
        : inside
          ? SOFT.inside
          : kind === KIND.paint || kind === KIND.trim
            ? SOFT.metal
            : SOFT.stiff;
  }
  yield;
  const around = new Uint32Array(n + 1);
  for (const i of index) around[i + 1]++;
  for (let i = 0; i < n; i++) around[i + 1] += around[i];
  const fill = around.slice(),
    corners = new Uint16Array(index.length);
  for (let t = 0; t < index.length; t++) corners[fill[index[t]]++] = (t / 3) | 0;
  yield;
  // Half of the surfaces are wound the other way round, so "outwards" has to be found out.
  const out = new Float32Array(n * 3),
    places = new Map<number, number>(),
    twin = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const x = sorted.position[i * 3],
      y = sorted.position[i * 3 + 1],
      z = sorted.position[i * 3 + 2],
      key = ((Math.round((x + 4) * 900) * 7919 + Math.round((y + 1) * 900)) * 7927 + Math.round((z + 8) * 900)) * 64 + sorted.kit[i * 4 + 1],
      at = places.get(key) ?? i;
    if (at === i) places.set(key, i);
    twin[i] = at;
    const a = sorted.normal[i * 3],
      b = sorted.normal[i * 3 + 1],
      c = sorted.normal[i * 3 + 2],
      side = a * x + b * (y - f.body.sill - (f.body.belt - f.body.sill) * 0.4) + c * z * 0.55 < 0 ? -1 : 1;
    out[at * 3] += a * side;
    out[at * 3 + 1] += b * side;
    out[at * 3 + 2] += c * side;
  }
  for (let i = 0; i < n; i++) {
    const o = twin[i] * 3;
    if (twin[i] === i) {
      const l = Math.hypot(out[o], out[o + 1], out[o + 2]) || 1;
      for (let k = 0; k < 3; k++) out[o + k] /= l;
    } else for (let k = 0; k < 3; k++) out[i * 3 + k] = out[o + k];
  }
  yield;
  const cuts: Dense['cuts'] = [],
    own = new Int32Array(n).fill(-1);
  for (let t = 0; t < index.length; t += 3) {
    const part = sorted.kit[index[t] * 4 + 1];
    if (part === PART.body || part > PART.wheelRR || sorted.kit[index[t] * 4] === KIND.glass) continue;
    const cut = (cuts[part] ??= { list: [], index: [] });
    for (let k = 0; k < 3; k++) {
      const i = index[t + k];
      if (own[i] < 0) own[i] = cut.list.push(i) - 1;
      cut.index.push(own[i]);
    }
  }
  yield;
  return { out, frame: f, count: n, rest: sorted.position, ...pack(sorted), kit: sorted.kit, index, cell, share, cells: first, soft, around, corners, cuts };
}
