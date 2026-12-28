import * as T from 'three';
import { cabOf } from '../bodywork';
import { anatomyOf, PART, WHEELS } from '../damage/anatomy';
import { buildCabin, buildVehicleMesh, SIGN, type KitPlan, type VehicleVisualRig } from '../fleet';
import { Sculpt } from '../sculpt';
import type { ProceduralTextureSet } from '../textures';
import type { VehicleHandlingSpec } from '../types';
import { signSheet } from './signs';

// The models from fleet.ts are groups of meshes with a material for each kind of surface. That is right
// for the studio, but every car in the street would cost some fifteen draw calls. Here a model becomes
// one list of vertices. Every vertex knows its kind of surface, its part and its pane, so that one
// shader can paint, turn, hide and light all of them, and the whole traffic is drawn at once.

/** Kinds of surface. The shader in paint.ts has a line for each. */
export const KIND = { paint: 0, trim: 1, glass: 2, head: 3, tail: 4, red: 5, blue: 6, sign: 7, dull: 8 } as const;
/** Parts that move but are never broken off, after those of damage/anatomy.ts. */
export const JOINT = { busDoorA: 19, busDoorB: 20, wheel: 21, driver: 22 } as const;

export interface Soup {
  count: number;
  position: Float32Array;
  normal: Float32Array;
  hue: Float32Array;
  /** Kind, part, pane and whether it lies inside, four bytes for each vertex. */
  kit: Uint8Array;
  spot: Float32Array;
  index: Uint32Array;
}
export interface Kit {
  spec: VehicleHandlingSpec;
  /** Row in the table of hinges. */
  row: number;
  /** Everything, from 45 metres on, from 130 metres on. */
  levels: [Soup, Soup, Soup];
  /** Point and line around which the lids, the doors and the wheels turn. */
  hinges: Float32Array;
}
export const JOINTS = 24;

/** Collects triangles, corner by corner. */
class Heap {
  position: number[] = [];
  normal: number[] = [];
  hue: number[] = [];
  kit: number[] = [];
  spot: number[] = [];
  add(mesh: T.Mesh, kind: number, part: number, glow?: T.Color, inside = 0) {
    const g = mesh.geometry,
      p = g.attributes.position,
      n = g.attributes.normal,
      c = g.attributes.color,
      mark = g.attributes.mark,
      uv = kind === KIND.sign ? g.attributes.uv : null,
      m = mesh.matrixWorld,
      nm = new T.Matrix3().getNormalMatrix(m),
      tint = glow ?? (c ? null : (mesh.material as T.MeshStandardMaterial).color),
      v = new T.Vector3(),
      seen = new Set<number>(),
      list = g.index ? g.index.array : Array.from({ length: p.count }, (_, i) => i);
    // Panes consist of quads. The first one is the pane, what follows are reflections painted on it.
    const main = new Map<number, number>();
    if (kind === KIND.glass && mark)
      for (let i = 0; i < p.count; i += 4) if (!main.has(mark.getY(i))) main.set(mark.getY(i), i);
    for (const i of list) {
      seen.add(i);
      v.fromBufferAttribute(p, i).applyMatrix4(m);
      this.position.push(v.x, v.y, v.z);
      v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize();
      this.normal.push(v.x, v.y, v.z);
      if (tint) this.hue.push(tint.r, tint.g, tint.b);
      else this.hue.push(c.getX(i), c.getY(i), c.getZ(i));
      const pane = mark ? mark.getY(i) : 0,
        corner = i - (main.get(pane) ?? -9);
      this.kit.push(kind, (mark && mark.getX(i)) || part, pane, inside);
      if (uv) this.spot.push(uv.getX(i), uv.getY(i));
      else if (corner >= 0 && corner < 4) this.spot.push(corner === 1 || corner === 2 ? 1 : 0, corner > 1 ? 1 : 0);
      else this.spot.push(0.5, 0.5);
    }
  }
}

export interface Corners {
  position: number[];
  normal: number[];
  hue: number[];
  kit: number[];
  spot: number[];
}
export function weld(h: Corners): Soup {
  const run = weldSlowly(h);
  for (;;) {
    const r = run.next();
    if (r.done) return r.value;
  }
}
/** Corners that agree in everything become one vertex. */
export function* weldSlowly(h: Corners): Generator<void, Soup> {
  const n = h.position.length / 3,
    size = 2 ** Math.ceil(Math.log2(n * 2 + 2)),
    table = new Int32Array(size).fill(-1),
    index = new Uint32Array(n),
    keep: number[] = [],
    q = (x: number, k: number) => Math.round(x * k);
  const same = (a: number, b: number) => {
    for (let c = 0; c < 3; c++) {
      if (Math.abs(h.position[a * 3 + c] - h.position[b * 3 + c]) > 2e-4) return false;
      if (Math.abs(h.normal[a * 3 + c] - h.normal[b * 3 + c]) > 0.02) return false;
      if (Math.abs(h.hue[a * 3 + c] - h.hue[b * 3 + c]) > 2e-3) return false;
    }
    for (let c = 0; c < 4; c++) if (h.kit[a * 4 + c] !== h.kit[b * 4 + c]) return false;
    return Math.abs(h.spot[a * 2] - h.spot[b * 2]) < 1e-4 && Math.abs(h.spot[a * 2 + 1] - h.spot[b * 2 + 1]) < 1e-4;
  };
  for (let i = 0; i < n; i++) {
    if (i % 6000 === 5999) yield;
    let hash = 17;
    for (let c = 0; c < 3; c++) hash = Math.imul(hash ^ q(h.position[i * 3 + c], 500), 0x9e3779b1) ^ q(h.normal[i * 3 + c], 8);
    hash = Math.imul(hash ^ (h.kit[i * 4] * 7919 + h.kit[i * 4 + 1] * 31 + h.kit[i * 4 + 2]), 0x85ebca6b);
    let at = (hash ^ (hash >>> 15)) & (size - 1);
    for (;;) {
      const other = table[at];
      if (other < 0) {
        table[at] = keep.length;
        index[i] = keep.length;
        keep.push(i);
        break;
      }
      if (same(keep[other], i)) {
        index[i] = other;
        break;
      }
      at = (at + 1) & (size - 1);
    }
  }
  const m = keep.length;
  const pick = <A extends Float32Array | Uint8Array>(from: number[], k: number, to: A) => {
    for (let j = 0; j < m; j++) for (let c = 0, i = keep[j] * k; c < k; c++) to[j * k + c] = from[i + c];
    return to;
  };
  yield;
  return {
    count: m,
    position: pick(h.position, 3, new Float32Array(m * 3)),
    normal: pick(h.normal, 3, new Float32Array(m * 3)),
    hue: pick(h.hue, 3, new Float32Array(m * 3)),
    kit: pick(h.kit, 4, new Uint8Array(m * 4)),
    spot: pick(h.spot, 2, new Float32Array(m * 2)),
    index,
  };
}

function kindOf(rig: VehicleVisualRig, m: T.Material): number {
  if (m === rig.paintMaterial) return KIND.paint;
  if (m === rig.glass) return KIND.glass;
  if (m === rig.headlightMaterial) return KIND.head;
  if (m === rig.tailLightMaterial) return KIND.tail;
  if (rig.sirenBar && m === rig.sirenBar.red.material) return KIND.red;
  if (rig.sirenBar && m === rig.sirenBar.blue.material) return KIND.blue;
  if (m === SIGN) return KIND.sign;
  return (m as T.MeshStandardMaterial).roughness > 0.8 ? KIND.dull : KIND.trim;
}
const GLOWS = new Set<number>([KIND.head, KIND.tail, KIND.red, KIND.blue]);
const noTextures = new Proxy({}, { get: () => null }) as ProceduralTextureSet;

function collect(spec: VehicleHandlingSpec, detail: KitPlan['detail'], heap: Heap) {
  const rig = buildVehicleMesh(spec, noTextures, false, { detail, sign: signSheet.place });
  rig.root.updateMatrixWorld(true);
  const wheels = rig.wheels as T.Object3D[],
    bike = !!spec.twoWheels;
  rig.root.traverse((o) => {
    if (!(o instanceof T.Mesh) || o.name === 'Contact') return;
    let part = 0;
    for (let up: T.Object3D | null = o; up; up = up.parent) {
      const w = wheels.indexOf(up);
      if (w >= 0) part = bike ? [PART.wheelFL, PART.wheelRL][w] : WHEELS[w];
      else if (up.userData.half !== undefined) part = up.userData.half ? JOINT.busDoorB : JOINT.busDoorA;
      else if (up.userData.part) part = up.userData.part;
      if (part) break;
    }
    const kind = kindOf(rig, o.material as T.Material);
    heap.add(o, kind, part, GLOWS.has(kind) ? (o.material as T.MeshStandardMaterial).emissive : undefined);
    o.geometry.dispose();
  });
}

let rows = 0;
const kits = new Map<string, Kit>();
/** The model of a vehicle, ready to be drawn many times. Built once for each kind. */
export function kitOf(spec: VehicleHandlingSpec): Kit {
  let kit = kits.get(spec.name);
  if (kit) return kit;
  const level = (detail: 0 | 1 | 2) => {
    const heap = new Heap();
    collect(spec, detail, heap);
    return weld(heap);
  };
  kit = { spec, row: rows++, levels: [level(0), level(1), level(2)], hinges: hingesOf(spec) };
  kits.set(spec.name, kit);
  return kit;
}

/** For each joint: the point it turns around, and a number that some of them need. */
function hingesOf(spec: VehicleHandlingSpec) {
  const b = anatomyOf(spec.id),
    h = new Float32Array(JOINTS * 4),
    put = (part: number, x: number, y: number, z: number, w = 0) => h.set([x, y, z, w], part * 4);
  for (const p of b.parts) if ((WHEELS as readonly number[]).includes(p.id)) put(p.id, p.x, p.y, p.z, Math.sign(p.x) || 1);
  if (b.bike) return h;
  const cab = cabOf(spec.id);
  for (const s of [-1, 1]) put(s < 0 ? PART.doorR : PART.doorL, s * (b.W - 0.02), 0, cab.door.hinge, s);
  put(PART.hood, 0, b.belt + 0.01, b.frontZ - 0.05);
  put(PART.trunk, 0, b.belt + 0.01, b.rearZ + 0.05);
  // Bumpers hang from their left end. The shader turns the sign for the other one.
  put(PART.bumperF, b.W * 0.9, b.sill + 0.12, b.L);
  put(PART.bumperR, b.W * 0.9, b.sill + 0.12, -b.L);
  const { x, y, z, tilt } = cab.seat.wheel;
  put(JOINT.wheel, x, y, z, (tilt * Math.PI) / 180);
  return h;
}

// ---- What only shows when a car is open or broken
const dark = 0x14161b,
  iron = 0x3a4757,
  steel = 0x677c8b,
  skin = 0xa8764f;

/** The model that is seen from some way off, without anything inside. */
export function plainHeap(spec: VehicleHandlingSpec): Corners {
  const heap = new Heap();
  collect(spec, 1, heap);
  return heap;
}
/** The complete model with everything inside it: cabin, engine, boot, brakes and a driver. */
export function fullHeap(spec: VehicleHandlingSpec): Corners {
  const heap = new Heap();
  collect(spec, 0, heap);
  if (spec.twoWheels) return heap;
  const b = anatomyOf(spec.id),
    { W, L, sill, belt, frontZ, rearZ, R, axle } = b,
    cab = cabOf(spec.id),
    own = new Set(b.parts.map((p) => p.id)),
    cabin = buildCabin(spec);
  cabin.root.updateMatrixWorld(true);
  cabin.root.traverse((o) => {
    if (!(o instanceof T.Mesh)) return;
    let turns = false;
    for (let up: T.Object3D | null = o; up; up = up.parent) turns ||= up === cabin.wheel;
    heap.add(o, KIND.dull, turns ? JOINT.wheel : 0, undefined, 1);
    o.geometry.dispose();
  });
  const metal = new Sculpt(),
    cloth = new Sculpt(),
    floor = sill + 0.1;
  /** An open box seen from above: four walls and a floor. */
  const tub = (z0: number, z1: number, wide: number, top: number, low: number) => {
    const x = W * wide;
    for (const s of [-1, 1]) metal.quad(dark, [s * x, low, z0], [s * x, low, z1], [s * x, top, z1], [s * x, top, z0], 1.6);
    for (const z of [z0, z1]) metal.quad(dark, [-x, low, z], [x, low, z], [x, top, z], [-x, top, z], 1.6);
    metal.quad(0x0d0f13, [-x, low, z0], [x, low, z0], [x, low, z1], [-x, low, z1]);
  };
  if (own.has(PART.hood)) {
    const z0 = frontZ - 0.03,
      z1 = L - 0.15,
      mid = (z0 + z1) / 2,
      deep = z1 - z0,
      top = belt - 0.05;
    tub(z0, z1, 0.84, top, floor);
    metal.box(0x7d8993, 0, floor + 0.17, mid - 0.02, 0.5, 0.3, deep * 0.6);
    metal.box(0xb5383a, 0, floor + 0.345, mid - 0.02, 0.36, 0.07, deep * 0.52);
    for (let i = 0; i < 4; i++) metal.box(dark, 0, floor + 0.385, mid - 0.02 + (i - 1.5) * deep * 0.12, 0.3, 0.02, 0.025);
    metal.box(0x39404a, -W * 0.52, floor + 0.3, mid + deep * 0.08, 0.26, 0.18, 0.3);
    metal.box(0x2f4a6a, W * 0.55, floor + 0.26, mid + deep * 0.2, 0.24, 0.2, 0.18);
    metal.box(0xb9bfc4, W * 0.55, floor + 0.37, mid + deep * 0.2, 0.2, 0.02, 0.05);
    metal.box(0xc9d3d6, W * 0.5, floor + 0.3, mid - deep * 0.26, 0.17, 0.16, 0.15);
    // Radiator with its fan, and the towers of the suspension.
    metal.box(steel, 0, floor + 0.17, z1 - 0.06, W * 1.18, 0.36, 0.05);
    for (const s of [-1, 1]) {
      metal.box(dark, s * W * 0.28, floor + 0.17, z1 - 0.1, 0.28, 0.28, 0.03);
      metal.box(iron, s * W * 0.72, floor + 0.28, Math.min(axle, z1 - 0.2), 0.2, 0.26, 0.2);
      metal.box(0x0f1114, s * 0.17, floor + 0.36, z1 - 0.2, 0.05, 0.05, 0.26, 0.3);
    }
  }
  if (own.has(PART.trunk)) {
    const z0 = -L + 0.15,
      z1 = Math.min(rearZ + 0.03, cab.door.back - 0.7);
    tub(z0, Math.max(z0 + 0.25, z1), 0.82, belt - 0.05, floor);
    metal.box(0x2a2d33, 0, floor + 0.04, (z0 + z1) / 2, W * 1.5, 0.05, Math.max(0.2, z1 - z0) * 0.92);
    metal.box(0x7d1c1c, -W * 0.5, floor + 0.13, z0 + 0.14, 0.16, 0.2, 0.1);
  }
  // Brake discs behind the wheels.
  for (const p of b.parts) {
    if (!(WHEELS as readonly number[]).includes(p.id)) continue;
    const s = Math.sign(p.x),
      n = 10,
      r = R * 0.5,
      at = (i: number, x: number): [number, number, number] => [p.x + s * x, R + Math.cos((i * Math.PI * 2) / n) * r, p.z + Math.sin((i * Math.PI * 2) / n) * r];
    for (let i = 0; i < n; i++) {
      metal.tri(0x8d9499, [p.x + s * 0.03, R, p.z], at(i, 0.03), at(i + 1, 0.03));
      metal.quad(steel, at(i, 0.03), at(i + 1, 0.03), at(i + 1, 0), at(i, 0));
    }
    metal.box(0x7a1f22, p.x + s * 0.02, R + r * 0.75, p.z - r * 0.35, 0.08, r * 0.5, r * 0.55);
    metal.box(dark, p.x - s * 0.1, R, p.z, 0.2, 0.06, 0.06);
  }
  if (spec.id !== 'city_bus') {
    const { x, y, z, recline } = cab.seat,
      { wheel } = cab.seat,
      lean = (recline * Math.PI) / 180,
      up = (h: number): [number, number] => [y - 0.02 + Math.cos(lean) * h, z - 0.02 - Math.sin(lean) * h];
    cloth.part = JOINT.driver;
    const [cy, cz] = up(0.34),
      [hy, hz] = up(0.76);
    cloth.box(0x353b46, x, cy, cz, 0.4, 0.56, 0.24, -lean);
    cloth.box(0x2d323b, x, y + 0.02, z + 0.24, 0.34, 0.15, 0.46, 0.06);
    cloth.oval(skin, x, hy, hz + 0.03, 0.085, 0.125, 0.105, 8);
    cloth.oval(0x1a1512, x, hy + 0.045, hz + 0.008, 0.095, 0.1, 0.108, 8);
    for (const s of [-1, 1]) {
      const from = up(0.52),
        to = [wheel.y, wheel.z - 0.03],
        dy = to[0] - from[0],
        dz = to[1] - from[1];
      cloth.box(0x353b46, x + s * 0.2, (from[0] + to[0]) / 2, (from[1] + to[1]) / 2, 0.095, 0.095, Math.hypot(dy, dz), -Math.atan2(dy, dz));
      cloth.box(skin, x + s * 0.17, to[0], to[1] + 0.02, 0.08, 0.08, 0.09);
    }
  }
  for (const [s, kind] of [
    [metal, KIND.trim],
    [cloth, KIND.dull],
  ] as const) {
    const m = new T.Mesh(s.geometry(true));
    heap.add(m, kind, 0, undefined, 1);
    m.geometry.dispose();
  }
  return heap;
}
