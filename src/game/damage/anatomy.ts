import { cabOf, isTall, panesOf, profiles, sillOf } from '../bodywork';
import { VEHICLE_SPECS } from '../tarazMapData';
import type { VehicleArchetypeId } from '../types';

// What a vehicle consists of, as far as a crash is concerned: the parts that can come off, the panes
// that can break, where they sit, and how much each of them takes. Metres, seen from the middle of the
// vehicle on the ground: +X is its left, +Z ahead. The model builder in fleet.ts marks every triangle
// with the number of its part, so the picture and the simulation talk about the same things.

export const PART = {
  body: 0,
  bumperF: 1,
  bumperR: 2,
  hood: 3,
  trunk: 4,
  doorR: 5,
  doorL: 6,
  mirrorR: 7,
  mirrorL: 8,
  lampFR: 9,
  lampFL: 10,
  lampRR: 11,
  lampRL: 12,
  spoiler: 13,
  sign: 14,
  wheelFL: 15,
  wheelRL: 16,
  wheelFR: 17,
  wheelRR: 18,
} as const;
export type PartName = keyof typeof PART;
export const PARTS = Object.keys(PART) as PartName[];
/** Panes follow after the parts: front, back, then the side windows from back to front, right and left. */
export const PANE = 24;
export const PANE_BACK = PANE + 1;
export const paneAt = (side: number, j: number) => PANE + 2 + j * 2 + (side < 0 ? 0 : 1);
export const isPane = (part: number) => part >= PANE;
/** Wheels in the order of the model: front left, rear left, front right, rear right. */
export const WHEELS = [PART.wheelFL, PART.wheelRL, PART.wheelFR, PART.wheelRR] as const;

export interface PartSpec {
  id: number;
  name: PartName;
  /** Middle and half the size. */
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  mass: number;
  /** Harm at which the mount gives way on one side, and at which the part flies off. */
  loose: number;
  off: number;
}
export interface PaneSpec {
  id: number;
  x: number;
  y: number;
  z: number;
  /** Half its size along the car and upwards. */
  long: number;
  high: number;
  /** Laminated glass cracks and stays. The others burst into crumbs. */
  laminated: boolean;
  /** Which door it sits in, 0 for none. */
  door: number;
}
export interface Anatomy {
  id: VehicleArchetypeId;
  W: number;
  L: number;
  H: number;
  sill: number;
  belt: number;
  /** Foot of the rear window and of the windscreen, and the ends of the roof. */
  rearZ: number;
  frontZ: number;
  roofBack: number;
  roofFront: number;
  axle: number;
  R: number;
  mass: number;
  tall: boolean;
  /** How deep each side can be crushed: nose, tail, flank, roof. */
  room: { front: number; rear: number; side: number; roof: number };
  parts: PartSpec[];
  panes: PaneSpec[];
  /** Bikes have a frame and two wheels and nothing else that could come off. */
  bike: boolean;
}

const known = new Map<VehicleArchetypeId, Anatomy>();
export function anatomyOf(id: VehicleArchetypeId): Anatomy {
  let a = known.get(id);
  if (!a) known.set(id, (a = build(id)));
  return a;
}

function build(id: VehicleArchetypeId): Anatomy {
  const spec = VEHICLE_SPECS[id],
    [rear, back, fore, front, belt, axle, R] = profiles[id],
    W = spec.width / 2,
    L = spec.length / 2,
    H = spec.height,
    bike = !!spec.twoWheels,
    tall = isTall(id),
    bus = id === 'city_bus',
    sill = bike ? 0.25 : sillOf(id),
    B = bike ? 0.95 : belt,
    rearZ = L * rear,
    frontZ = L * front,
    parts: PartSpec[] = [],
    panes: PaneSpec[] = [];
  const add = (name: PartName, x: number, y: number, z: number, w: number, h: number, d: number, mass: number, loose: number, off: number) =>
    parts.push({ id: PART[name], name, x, y, z, w, h, d, mass, loose, off });
  // Heavy vehicles are built stronger, so the same dent means less to their parts.
  const tough = Math.max(0.85, Math.min(1.7, (spec.mass / 1450) ** 0.4));
  const wheel = (name: PartName, x: number, z: number) => add(name, x, R, z, 0.12, R, R, bus ? 60 : bike ? 7 : 19, 0.16 * tough, 0.4 * tough);
  if (bike) {
    wheel('wheelFL', 0, L * axle);
    wheel('wheelRL', 0, -L * axle);
  } else {
    const track = W - (bus || id === 'steppe_pickup' || id === 'steppe_suv' ? 0.13 : 0.105),
      cab = cabOf(id);
    add('bumperF', 0, sill + 0.12, L, W * 0.93, 0.1, 0.05, 7, 0.09 * tough, 0.3 * tough);
    add('bumperR', 0, sill + 0.12, -L, W * 0.93, 0.1, 0.05, 7, 0.09 * tough, 0.3 * tough);
    if (L - frontZ > 0.55) add('hood', 0, B, (frontZ + L) / 2, W * 0.86, 0.04, (L - frontZ) / 2 - 0.05, 16, 0.13 * tough, 0.42 * tough);
    // A load bed or a cargo box has no lid.
    if (L + rearZ > 0.42 && id !== 'steppe_pickup' && id !== 'bazaar_delivery')
      add('trunk', 0, B, (rearZ - L) / 2, W * 0.86, 0.04, (L + rearZ) / 2 - 0.05, 13, 0.12 * tough, 0.4 * tough);
    if (!bus) {
      const { back: z0, hinge } = cab.door;
      for (const s of [-1, 1]) add(s < 0 ? 'doorR' : 'doorL', s * W, (sill + B) / 2 + 0.15, (z0 + hinge) / 2, 0.06, (B - sill) / 2 + 0.25, (hinge - z0) / 2, 24, 0.14 * tough, 0.36 * tough);
    }
    for (const s of [-1, 1]) {
      const y = bus ? 2.06 : B + 0.132;
      add(s < 0 ? 'mirrorR' : 'mirrorL', s * (W + 0.12), y, frontZ - 0.13, 0.11, 0.08, 0.08, 1.4, 0.035, 0.05);
      add(s < 0 ? 'lampFR' : 'lampFL', s * W * 0.69, B - 0.16, L, W * 0.24, 0.1, 0.04, 1.6, 0.055, 0.2);
      add(s < 0 ? 'lampRR' : 'lampRL', s * W * 0.69, B - 0.16, -L, W * 0.24, 0.1, 0.04, 1.2, 0.055, 0.2);
      wheel(s > 0 ? 'wheelFL' : 'wheelFR', s * track, L * axle);
      wheel(s > 0 ? 'wheelRL' : 'wheelRR', s * track, -L * axle);
    }
    const hatch = id === 'hatch_sport';
    if (hatch || id === 'silk_racer' || id === 'tolebi_gt')
      add('spoiler', 0, hatch ? H + 0.03 : B + 0.14, hatch ? L * back - 0.05 : -L + 0.19, W * 0.85, 0.05, 0.12, 5, 0.12, 0.26);
    if (id === 'taraz_taxi' || id === 'patrol_cruiser' || id === 'taraz_ambulance') {
      const mid = (L * back + L * fore) / 2;
      add('sign', 0, H + 0.09, id === 'taraz_ambulance' ? L * fore - 0.26 : mid, 0.55, 0.08, 0.13, 6, 0.1, 0.24);
    }
    // ---- Glass
    const mid = (z: number, roof: number) => (z + roof) / 2,
      high = (H - B) / 2 - 0.06,
      cy = (H + B) / 2;
    panes.push({ id: PANE, x: 0, y: cy, z: mid(frontZ, L * fore), long: W * 0.8, high, laminated: true, door: 0 });
    panes.push({ id: PANE_BACK, x: 0, y: cy, z: mid(rearZ, L * back), long: W * 0.8, high, laminated: false, door: 0 });
    const sports = id === 'silk_racer' || id === 'tolebi_gt',
      n = sports ? 2 : panesOf(id),
      split = (cab.door.back - rearZ) / (frontZ - rearZ);
    for (let j = 0; j < n; j++) {
      if (id === 'taraz_ambulance' && j < 2) continue;
      const u = sports ? (j ? (split + 1) / 2 : split / 2) : (j + 0.5) / n,
        long = ((frontZ - rearZ) * (sports ? (j ? 1 - split : split) : 1 / n)) / 2 - 0.03;
      for (const s of [-1, 1])
        panes.push({ id: paneAt(s, j), x: s * W * 0.86, y: cy, z: rearZ + (frontZ - rearZ) * u, long, high, laminated: false, door: !bus && j === n - 1 ? (s < 0 ? PART.doorR : PART.doorL) : 0 });
    }
  }
  const nose = L - frontZ,
    tail = L + rearZ;
  return {
    id,
    W,
    L,
    H,
    sill,
    belt: B,
    rearZ: bike ? -0.4 : rearZ,
    frontZ: bike ? 0.4 : frontZ,
    roofBack: bike ? -0.3 : L * back,
    roofFront: bike ? 0.3 : L * fore,
    axle: L * axle,
    R,
    mass: spec.mass,
    tall,
    room: {
      front: bike ? 0.28 : Math.max(bus ? 0.4 : 0.46, Math.min(0.78, nose * 0.62)),
      rear: bike ? 0.18 : Math.max(bus ? 0.38 : 0.34, Math.min(0.66, tail * 0.6)),
      side: bike ? 0.08 : Math.min(0.42, W * 0.36),
      roof: bike ? 0.1 : Math.min(0.42, (H - B) * 0.55),
    },
    parts,
    panes,
    bike,
  };
}
