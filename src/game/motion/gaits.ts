import { curve, wave } from './clip';
import { C, LIMBS, M, rollOver, type Row } from './sheet';
import { SIDES } from './skeleton';

// Walk, jog and sprint. Each gait is a hand-keyed cycle for the whole body: phase 0 is the moment
// the right foot lands, 0.5 the left one. The feet are keyed as paths and placed by stride.ts, so
// they stand still on the ground while the body travels over them.

/** Personal way of moving. 1 is neutral for scales, 0 for angles. */
export interface Style {
  /** Size of the arm swing, the turn of the shoulders and the roll of the hips. */
  arms: number;
  shoulders: number;
  hips: number;
  bounce: number;
  /** Length of the steps at the same speed. */
  stride: number;
  /** Extra room between the feet, and how far the toes point out. */
  width: number;
  toes: number;
  /** Degrees added all the time: bent back, head down, arms away from the body, bent elbows. */
  slouch: number;
  chin: number;
  elbows: number;
  flare: number;
}
export const plain: Style = {
  arms: 1,
  shoulders: 1,
  hips: 1,
  bounce: 1,
  stride: 1,
  width: 0,
  toes: 0,
  slouch: 0,
  chin: 0,
  elbows: 0,
  flare: 0,
};

type Points = readonly (readonly [number, number])[];
/** Keys of the flying foot: moment, ankle ahead of the hip joint, ankle height, heel up. */
type Flight = readonly (readonly [s: number, z: number, y: number, pitch: number])[];
export interface Gait {
  /** Metres from one footprint to the next at a speed. */
  step: (speed: number) => number;
  /** How far the body travels over a standing foot, and which share of that lies ahead of the hips. */
  travel: number;
  ahead: number;
  /** Distance of the footprints from the middle line. */
  width: number;
  toes: number;
  /** Heel up in degrees while the foot stands, over its way from front to back. */
  roll: (u: number) => number;
  /** The flying foot between take-off (0) and landing (1), relative to the hips. */
  fly: { z: (s: number) => number; up: (s: number) => number; pitch: (s: number) => number };
  body: (phase: number, r: Row, size: number, style: Style) => void;
}

function flight(keys: Flight) {
  // Keys name the ankle. Convert to the spot below the foot, which is what gets planted.
  const spots = keys.map(([s, z, y, pitch]) => {
    const o = rollOver(pitch, { z: 0, y: 0 });
    return { s, z: z - o.z, up: Math.max(0, y - o.y), pitch };
  });
  const of = (k: 'z' | 'up' | 'pitch') => curve(spots.map((p) => [p.s, p[k]] as const));
  return { z: of('z'), up: of('up'), pitch: of('pitch') };
}
/** A curve that repeats with every step, and one that mirrors with every step. */
const even = (...k: [number, number, number, number]) => wave([...k, ...k]);
const odd = (...k: [number, number, number, number]) => wave([...k, ...k.map((v) => -v)]);

interface Cycle {
  y: (p: number) => number;
  x: (p: number) => number;
  hips: [pitch: (p: number) => number, yaw: (p: number) => number, lean: (p: number) => number];
  /** Forward lean of waist and chest. */
  spine: number;
  chest: number;
  /** Degrees the shoulders turn against the hips, seen from above. */
  twist: number;
  /** Arm of the right side: swing, elbow. Keys start with the arm at the back. */
  arm: (p: number) => number;
  elbow: (p: number) => number;
  out: number;
  inward: number;
  palm: number;
  grip: number;
  /** Keep the eyes on the road. */
  head: number;
}
/** Turn a cycle into columns. `size` shrinks everything for slow, short steps. */
const act = (c: Cycle) => (phase: number, r: Row, size: number, k: Style) => {
  const p = phase,
    turn = c.hips[1](p) * size * k.hips,
    lean = c.hips[2](p) * size * k.hips,
    twist = c.hips[1](p + 0.015) * size * k.shoulders,
    pitch = c.hips[0](p);
  r[C.x] = c.x(p) * size;
  r[C.y] = c.y(p) * (0.35 + 0.65 * size * k.bounce);
  r[C.hipsPitch] = pitch;
  r[C.hipsYaw] = turn;
  r[C.hipsLean] = lean;
  // The shoulders answer the hips a little later than the waist.
  r[C.spinePitch] = c.spine + k.slouch * 0.4;
  r[C.spineYaw] = -turn * 0.55 - twist * c.twist * 0.4;
  r[C.spineLean] = -lean * 0.75;
  r[C.chestPitch] = c.chest + k.slouch * 0.6;
  r[C.chestYaw] = -turn * 0.45 - twist * c.twist * 0.6;
  r[C.chestLean] = -c.hips[2](p - 0.04) * size * k.shoulders * 0.55;
  // Head and eyes stay level.
  const over = pitch + c.spine + c.chest + k.slouch;
  r[C.neckPitch] = c.head * 0.5 - over * 0.32 + k.slouch * 0.35;
  r[C.headPitch] = c.head * 0.5 - over * 0.42 + k.chin + (pitch - c.hips[0](p - 0.12)) * 0.9;
  r[C.neckYaw] = twist * c.twist * 0.45;
  r[C.headYaw] = c.hips[1](p - 0.02) * size * k.shoulders * c.twist * 0.42;
  r[C.neckLean] = lean * 0.1;
  r[C.headLean] = -lean * 0.12;
  for (const s of SIDES) {
    const o = LIMBS[s],
      q = p + s * 0.5,
      swing = c.arm(q) * size * k.arms,
      late = c.arm(q - 0.045) * size * k.arms;
    r[o + M.armFlex] = swing + (c.elbow(q) > 60 ? -6 : 2);
    r[o + M.armOut] = c.out + k.flare + Math.abs(swing) * 0.06;
    r[o + M.armTurn] = -c.inward - swing * 0.12;
    r[o + M.elbow] = c.elbow(q - 0.03) * (0.6 + 0.4 * size) + k.elbows;
    r[o + M.palm] = c.palm;
    r[o + M.wristBend] = 9;
    r[o + M.wristTilt] = (swing - late) * 1.1;
    r[o + M.grip] = c.grip;
    r[o + M.lift] = 1 + Math.abs(swing) * 0.05;
    r[o + M.push] = swing * 0.14;
    r[o + M.reach] = 0;
  }
};
const lengths = (points: Points) => curve(points);

export const WALK: Gait = {
  step: lengths([
    [0, 0.3],
    [0.5, 0.42],
    [0.95, 0.53],
    [1.4, 0.64],
    [2, 0.77],
    [2.6, 0.88],
  ]),
  travel: 0,
  ahead: 0.47,
  width: 0.083,
  toes: 8,
  roll: curve([
    [0, -20],
    [0.1, -6],
    [0.17, 0],
    [0.5, 0],
    [0.64, 6],
    [0.8, 22],
    [0.92, 44],
    [1, 60],
  ]),
  fly: flight([
    [0, -0.262, 0.146, 60],
    [0.1, -0.224, 0.176, 61],
    [0.2, -0.166, 0.186, 54],
    [0.3, -0.095, 0.176, 44],
    [0.4, -0.01, 0.152, 31],
    [0.5, 0.08, 0.13, 17],
    [0.6, 0.176, 0.119, 2],
    [0.7, 0.26, 0.124, -11],
    [0.8, 0.312, 0.134, -19],
    [0.9, 0.334, 0.131, -23],
    [1, 0.314, 0.107, -20],
  ]),
  body: act({
    y: even(-0.044, -0.041, -0.022, -0.025),
    x: odd(-0.004, -0.018, -0.024, -0.017),
    hips: [even(4.5, 3, 2.5, 4), odd(5.5, 4, 0, -4), odd(0.5, 4, 3, 1)],
    spine: -1,
    chest: 1,
    twist: 1.1,
    arm: wave([-21, -16, -3, 13, 23, 17, 2, -14]),
    elbow: wave([15, 14, 17, 25, 33, 32, 26, 19]),
    out: 8,
    inward: 6,
    palm: 18,
    grip: 0.34,
    head: 1,
  }),
};
export const JOG: Gait = {
  step: lengths([
    [0, 0.5],
    [1.8, 0.82],
    [3, 1.1],
    [4.8, 1.5],
    [6.2, 1.82],
    [8, 2.16],
    [10.5, 2.5],
  ]),
  travel: 0.76,
  ahead: 0.45,
  width: 0.058,
  toes: 5,
  roll: curve([
    [0, -10],
    [0.14, 0],
    [0.42, 0],
    [0.6, 13],
    [0.8, 34],
    [1, 52],
  ]),
  fly: flight([
    [0, -0.3, 0.143, 52],
    [0.1, -0.372, 0.22, 72],
    [0.2, -0.35, 0.3, 84],
    [0.3, -0.27, 0.35, 87],
    [0.4, -0.155, 0.345, 74],
    [0.5, -0.03, 0.31, 53],
    [0.6, 0.115, 0.262, 28],
    [0.7, 0.27, 0.23, 4],
    [0.8, 0.382, 0.212, -13],
    [0.9, 0.415, 0.176, -18],
    [1, 0.342, 0.102, -10],
  ]),
  body: act({
    y: even(-0.036, -0.054, -0.002, 0.018),
    x: odd(-0.006, -0.013, -0.008, 0),
    hips: [even(8, 10, 10.5, 8.5), odd(7, 5.5, 1.5, -4), odd(2, 5, 1.5, -1)],
    spine: 3,
    chest: 3,
    twist: 1.7,
    arm: wave([-41, -30, -4, 18, 27, 21, 0, -26]),
    elbow: wave([80, 79, 86, 98, 104, 100, 92, 85]),
    out: 13,
    inward: 26,
    palm: 24,
    grip: 0.7,
    head: 2,
  }),
};
export const SPRINT: Gait = {
  step: lengths([
    [0, 0.6],
    [4, 1.4],
    [6.2, 1.85],
    [8, 2.2],
    [10.5, 2.55],
    [14, 2.95],
  ]),
  travel: 0.78,
  ahead: 0.4,
  width: 0.042,
  toes: 3,
  roll: curve([
    [0, 3],
    [0.2, 2],
    [0.45, 7],
    [0.65, 24],
    [0.85, 46],
    [1, 58],
  ]),
  fly: flight([
    [0, -0.27, 0.145, 58],
    [0.1, -0.415, 0.25, 79],
    [0.2, -0.425, 0.43, 103],
    [0.3, -0.29, 0.485, 104],
    [0.4, -0.13, 0.48, 88],
    [0.5, 0.03, 0.44, 58],
    [0.6, 0.235, 0.405, 22],
    [0.7, 0.44, 0.39, -9],
    [0.8, 0.525, 0.355, -22],
    [0.9, 0.47, 0.245, -16],
    [1, 0.3, 0.09, 3],
  ]),
  body: act({
    y: even(-0.034, -0.048, 0.01, 0.028),
    x: odd(-0.004, -0.009, -0.005, 0),
    hips: [even(11, 13.5, 14, 11.5), odd(9.5, 7.5, 2, -5.5), odd(1, 4.5, 1.5, -0.5)],
    spine: 5,
    chest: 4,
    twist: 1.75,
    arm: wave([-61, -46, -6, 32, 47, 38, 4, -38]),
    elbow: wave([66, 68, 84, 108, 118, 110, 92, 76]),
    out: 11,
    inward: 20,
    palm: 8,
    grip: 0.95,
    head: 4,
  }),
};
/** From slow to fast, with the speed in metres per second at which each one looks its best. */
export const GAITS = [WALK, JOG, SPRINT] as const;
