// Dimensions of the vehicles that more than one part of the game needs: the model builder, the
// simulation of getting in and out, and the pose of the driver. Metres, seen from the middle of
// the vehicle on the ground, +Z forward. The driver sits on the left, which is +X.
import { VEHICLE_SPECS } from './tarazMapData';
import type { VehicleArchetypeId, VehicleHandlingSpec } from './types';

// Profile stations are fractions of half the body length.
// Rear glass foot, rear roof, front roof, windscreen foot, belt, axle offset, wheel radius.
type Profile = [number, number, number, number, number, number, number];
export const profiles: Record<VehicleArchetypeId, Profile> = {
  silk_sedan: [-0.76, -0.42, 0.15, 0.52, 0.925, 0.614, 0.349],
  taraz_taxi: [-0.81, -0.48, 0.19, 0.54, 0.955, 0.632, 0.335],
  steppe_suv: [-0.94, -0.86, 0.31, 0.61, 1.135, 0.639, 0.425],
  tolebi_gt: [-0.81, -0.34, 0.074, 0.45, 0.845, 0.635, 0.36],
  patrol_cruiser: [-0.71, -0.45, 0.19, 0.535, 0.97, 0.623, 0.36],
  hatch_sport: [-0.92, -0.77, 0.18, 0.59, 0.912, 0.633, 0.34],
  steppe_pickup: [-0.22, -0.16, 0.28, 0.586, 1.154, 0.64, 0.422],
  marshrutka_van: [-0.97, -0.934, 0.529, 0.807, 1.081, 0.646, 0.362],
  bazaar_delivery: [0.16, 0.19, 0.55, 0.84, 1.093, 0.63, 0.372],
  silk_racer: [-0.68, -0.335, 0.047, 0.552, 0.799, 0.666, 0.342],
  taraz_ambulance: [-0.975, -0.955, 0.47, 0.804, 1.142, 0.621, 0.37],
  city_bus: [-0.984, -0.975, 0.931, 0.988, 1.045, 0.597, 0.46],
  // Two-wheelers only use the last pair: axle offset and wheel radius.
  steppe_bike: [0, 0, 0, 0, 0, 0.66, 0.32],
  city_bmx: [0, 0, 0, 0, 0, 0.66, 0.265],
};
export const wheelRadius = (id: VehicleArchetypeId) => profiles[id][6];

const TALL: ReadonlySet<VehicleArchetypeId> = new Set(['marshrutka_van', 'taraz_ambulance', 'city_bus', 'bazaar_delivery']);
export const isTall = (id: VehicleArchetypeId) => TALL.has(id);
/** Side windows on each side. */
export const panesOf = (id: VehicleArchetypeId) =>
  id === 'city_bus'
    ? 8
    : id === 'bazaar_delivery' || id === 'steppe_pickup' || id === 'silk_racer' || id === 'tolebi_gt'
      ? 1
      : id === 'marshrutka_van'
        ? 4
        : id === 'steppe_suv' || id === 'taraz_ambulance'
          ? 3
          : 2;
/** Lowest edge of the body between the wheels. */
export const sillOf = (id: VehicleArchetypeId) =>
  id === 'city_bus'
    ? 0.24
    : id === 'silk_racer' || id === 'tolebi_gt'
      ? 0.145
      : id === 'steppe_pickup' || id === 'steppe_suv'
        ? 0.29
        : 0.197;

/** End of an exhaust pipe, seen from the middle of the vehicle, and its radius. It points backwards. */
export interface Pipe {
  x: number;
  y: number;
  z: number;
  r: number;
}
const pipes = new Map<VehicleArchetypeId, readonly Pipe[]>();
/** One pipe on ordinary cars, two on fast ones, none on a bicycle. */
export function pipesOf(id: VehicleArchetypeId): readonly Pipe[] {
  let list = pipes.get(id);
  if (list) return list;
  const L = VEHICLE_SPECS[id].length / 2,
    y = sillOf(id) + 0.045,
    z = -L - 0.075,
    two = (x: number, r: number) => [-1, 1].map((s) => ({ x: s * x, y, z, r }));
  if (id === 'city_bmx') list = [];
  else if (id === 'steppe_bike') list = [{ x: 0.17, y: 0.4, z: -0.745, r: 0.042 }];
  else if (id === 'city_bus') list = [{ x: 0.86, y: y + 0.08, z, r: 0.062 }];
  else if (id === 'silk_racer' || id === 'tolebi_gt') list = two(0.644, 0.056);
  else if (id === 'steppe_suv') list = two(0.644, 0.046);
  else if (id === 'patrol_cruiser') list = two(0.56, 0.04);
  else if (id === 'hatch_sport') list = two(0.13, 0.045);
  else list = [{ x: id === 'taraz_taxi' ? 0.52 : -0.54, y, z, r: 0.034 }];
  pipes.set(id, list);
  return list;
}

export interface Seat {
  /** Hip joints of the driver, and how far the trunk leans back in degrees. */
  x: number;
  y: number;
  z: number;
  recline: number;
  /** Middle of the steering wheel (or handlebar), its radius, and how far it leans back. */
  wheel: { x: number; y: number; z: number; r: number; tilt: number };
  /** Floor under the feet, and how far ahead of the hips the pedals are. */
  floor: number;
  pedals: number;
}
/** Front door: from the pillar behind the seat to the hinge. */
export interface DoorFrame {
  back: number;
  hinge: number;
  /** Half the width of the body. */
  x: number;
  sill: number;
  belt: number;
  top: number;
}
export interface Cab {
  seat: Seat;
  door: DoorFrame;
  /** Where somebody stands to open the door: distance from the middle, and along the car. */
  stand: { x: number; z: number };
}

/** From hip joints to the top of a cap, sitting upright. */
const SITTING = 0.98;
function build(spec: VehicleHandlingSpec): Cab {
  const { id } = spec,
    W = spec.width / 2,
    L = spec.length / 2,
    H = spec.height,
    [rear, , roofFront, front, belt, axle, R] = profiles[id],
    sill = sillOf(id);
  if (id === 'steppe_bike' || id === 'city_bmx') {
    const motor = id === 'steppe_bike';
    return {
      seat: {
        x: 0,
        y: motor ? 0.92 : 0.79,
        z: motor ? -0.32 : -0.24,
        recline: motor ? -24 : -34,
        wheel: motor ? { x: 0, y: 1.03, z: 0.37, r: 0.29, tilt: 0 } : { x: 0, y: 0.965, z: 0.36, r: 0.24, tilt: 0 },
        floor: 0.33,
        pedals: motor ? 0.2 : 0.18,
      },
      door: { back: 0, hinge: 0, x: 0.3, sill: 0, belt: 0, top: 0 },
      stand: { x: W + 0.44, z: motor ? -0.2 : -0.16 },
    };
  }
  const tall = isTall(id),
    bus = id === 'city_bus',
    rearZ = L * rear,
    frontZ = L * front,
    arch = R + 0.061,
    step = (frontZ - rearZ) / panesOf(id);
  const hinge = tall ? frontZ - 0.12 : Math.min(frontZ - 0.05, L * axle - arch - 0.03),
    back =
      panesOf(id) > 1
        ? frontZ - step + 0.02
        : id === 'steppe_pickup' || id === 'bazaar_delivery'
          ? rearZ + 0.09
          : hinge - 1.24;
  // The head has to stay under the lining. Low cars lay the driver back.
  const lining = H - (bus ? 0.32 : tall ? 0.16 : 0.13),
    floor = bus ? 0.72 : sill + (tall ? 0.2 : 0.07),
    cushion = bus ? 0.52 : tall ? 0.4 : id === 'steppe_suv' || id === 'steppe_pickup' ? 0.32 : 0.22;
  const y = Math.min(floor + cushion + 0.11, lining - SITTING * Math.cos((6 * Math.PI) / 180)),
    low = Math.max(floor + (tall ? 0.3 : 0.15), Math.min(y, floor + cushion + 0.11)),
    recline = (Math.acos(Math.min(0.995, Math.max(0.66, (lining - low) / SITTING))) * 180) / Math.PI;
  const headZ = bus ? L - 1.35 : L * roofFront - (tall ? 0.24 : 0.17),
    z = headZ + SITTING * 0.86 * Math.sin((recline * Math.PI) / 180),
    x = bus ? 0.62 : W * 0.42;
  return {
    seat: {
      x,
      y: low,
      z,
      recline,
      wheel: bus
        ? { x, y: low + 0.3, z: z + 0.42, r: 0.235, tilt: 58 }
        : { x, y: Math.min(low + 0.36, belt + 0.06), z: z + (tall ? 0.4 : 0.44), r: tall ? 0.2 : 0.18, tilt: tall ? 40 : 24 },
      floor,
      pedals: tall ? 0.5 : 0.62,
    },
    door: { back, hinge, x: W, sill, belt, top: H - 0.1 },
    // The bus is entered through its front door on the right.
    stand: { x: W + 0.47, z: bus ? L - 0.95 : Math.max(back - 0.05, z - 0.62) },
  };
}
/** Places for friends: where they sit, and at which door they get out. Best one first. */
export function placesOf(id: VehicleArchetypeId): { x: number; y: number; z: number; recline: number; side: 1 | -1 }[] {
  const { seat, door } = cabOf(id),
    spec = VEHICLE_SPECS[id];
  if (id === 'city_bmx') return [];
  if (id === 'steppe_bike') return [{ x: 0, y: seat.y + 0.03, z: seat.z - 0.36, recline: 8, side: 1 }];
  if (id === 'city_bus')
    return [0, 1, 2].flatMap((k) => ([1, -1] as const).map((s) => ({ x: s * 0.78, y: 1.36, z: 1.9 - k * 1.25, recline: 6, side: -1 as const })));
  const places = [{ x: -seat.x, y: seat.y, z: seat.z, recline: seat.recline, side: -1 as 1 | -1 }],
    bench = door.back - 0.62;
  if ((spec.length / 2) * profiles[id][0] + 0.06 < bench - 0.3)
    for (const side of [-1, 1] as const) places.push({ x: side * seat.x, y: seat.y + 0.01, z: bench, recline: 18, side });
  return places;
}
const cabs = new Map<VehicleArchetypeId, Cab>();
export function cabOf(id: VehicleArchetypeId): Cab {
  let c = cabs.get(id);
  if (!c) cabs.set(id, (c = build(VEHICLE_SPECS[id])));
  return c;
}
/** A point of the vehicle in the world. */
export function onCar(v: { x: number; z: number; yaw: number }, x: number, z: number) {
  const c = Math.cos(v.yaw),
    s = Math.sin(v.yaw);
  return { x: v.x + x * c + z * s, z: v.z - x * s + z * c };
}
/** A place in the world, seen from the vehicle. */
export function fromCar(v: { x: number; z: number; yaw: number }, p: { x: number; z: number }) {
  const c = Math.cos(v.yaw),
    s = Math.sin(v.yaw),
    dx = p.x - v.x,
    dz = p.z - v.z;
  return { x: dx * c - dz * s, z: dx * s + dz * c };
}
