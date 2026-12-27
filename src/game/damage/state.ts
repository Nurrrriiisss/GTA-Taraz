import type { VehicleState } from '../types';
import { anatomyOf, PANE, PART, PARTS, WHEELS } from './anatomy';
import { frameOf, type Blow, type Pressed } from './cage';

// What is broken on a vehicle. An undamaged one carries nothing of this at all.

/** One blow as the body remembers it. The picture is dented from this list. */
export interface Dent extends Blow, Pressed {
  /** Length of the crumple zone behind it. */
  zone: number;
  /** How far it sprang back at once. Small knocks are nothing else. */
  flex: number;
  /** Sliding along the obstacle, metres per second, positive along the first axis across. */
  slide: number;
  seed: number;
  /** Moment by the clock of the simulation. */
  t: number;
}
/** One wheel and what holds it: front left, rear left, front right, rear right. */
export interface Corner {
  /** Turned inwards or outwards, and leaning, in radians. */
  toe: number;
  camber: number;
  /** How far the body has come down on it, metres. */
  sag: number;
  /** Air in the tyre, 1 is full, and how much of it escapes every second. */
  air: number;
  leak: number;
  off: boolean;
}
/** A crack or a hole in a pane, on the pane itself. */
export interface Crack {
  x: number;
  y: number;
  z: number;
  /** Reach in metres. */
  r: number;
  seed: number;
}
export interface Pane {
  id: number;
  /** 0 whole, 1 cracked, 2 gone. */
  state: 0 | 1 | 2;
  cracks: Crack[];
}
/** A hinge that is no longer locked: hood, trunk, doors, a bumper that hangs on one side. */
export interface Swing {
  /** Radians from the closed position, and per second. */
  angle: number;
  speed: number;
  /** For bumpers: the end that still holds, 1 is the left one. */
  side: number;
}
export interface Damage {
  /** Way of every node of the cage. */
  move: Float32Array;
  dents: Dent[];
  /** Goes up with every change that can be seen. */
  version: number;
  /** Harm per part, and what became of it: 0 holds, 1 loose, 2 gone. */
  harm: Float32Array;
  state: Uint8Array;
  swing: (Swing | null)[];
  panes: Pane[];
  corners: Corner[];
  /** Health of the machinery, 1 is as new. */
  engine: number;
  radiator: number;
  steering: number;
  /** Water left in the cooling, and heat above normal: from 1 on the engine suffers. */
  coolant: number;
  heat: number;
  /** The engine will not run again. */
  dead: boolean;
  /** How far the ends and the sides have come in, for the collision with everything else. */
  outline: { front: number; rear: number; left: number; right: number };
  /** Energy that went into the body, joules. */
  absorbed: number;
  /** Metres that each side has slid along something: nose, tail, left, right. */
  scratched: [number, number, number, number];
  /** Told to the player already. */
  told: Set<string>;
}

export function damageOf(v: VehicleState): Damage {
  if (v.damage) return v.damage;
  const f = frameOf(v.specId),
    body = anatomyOf(v.specId);
  return (v.damage = {
    move: new Float32Array(f.count * 3),
    dents: [],
    version: 0,
    harm: new Float32Array(PARTS.length),
    state: new Uint8Array(PARTS.length),
    swing: PARTS.map(() => null),
    panes: body.panes.map((p): Pane => ({ id: p.id, state: 0, cracks: [] })),
    corners: WHEELS.map(() => ({ toe: 0, camber: 0, sag: 0, air: 1, leak: 0, off: false })),
    engine: 1,
    radiator: 1,
    steering: 1,
    coolant: 1,
    heat: 0,
    dead: false,
    outline: { front: 0, rear: 0, left: 0, right: 0 },
    absorbed: 0,
    scratched: [0, 0, 0, 0],
    told: new Set(),
  });
}
export const gone = (d: Damage | undefined, part: number) => !!d && part < PANE && d.state[part] === 2;
export const paneOf = (d: Damage | undefined, id: number) => d?.panes.find((p) => p.id === id);
/** A front door after a crash: bent into its frame it sticks, without its lock it swings, or it is gone. */
export function doorOf(v: VehicleState, side: 1 | -1): 'sound' | 'stuck' | 'loose' | 'gone' {
  const d = v.damage,
    id = side > 0 ? PART.doorL : PART.doorR,
    p = d && anatomyOf(v.specId).parts.find((q) => q.id === id);
  if (!d || !p) return 'sound';
  return d.state[id] === 2 ? 'gone' : d.state[id] === 1 ? 'loose' : d.harm[id] > p.loose * 0.5 ? 'stuck' : 'sound';
}
/** A vehicle leaves the workshop, or a new one takes its place. */
export function restore(v: VehicleState) {
  v.damage = undefined;
}

/** How a damaged vehicle drives. All ones and zeros is a sound one. */
export interface Handicap {
  power: number;
  top: number;
  grip: number;
  steer: number;
  /** Pull to one side, as a share of full lock: positive steers to the right. */
  pull: number;
  /** Extra resistance, metres per second squared. */
  drag: number;
}
export const SOUND: Readonly<Handicap> = { power: 1, top: 1, grip: 1, steer: 1, pull: 0, drag: 0 };
const _h: Handicap = { ...SOUND };
export function handicapOf(v: VehicleState): Readonly<Handicap> {
  const d = v.damage;
  if (!d) return SOUND;
  const h = _h;
  h.power = d.dead ? 0 : 0.3 + 0.7 * d.engine;
  h.top = d.dead ? 1 : 0.45 + 0.55 * d.engine;
  h.steer = 0.35 + 0.65 * d.steering;
  h.grip = 1;
  h.pull = h.drag = 0;
  d.corners.forEach((c, i) => {
    const front = i % 2 === 0,
      // The left wheels come first. Whatever drags on the left turns the nose to the left.
      left = i < 2 ? -1 : 1,
      flat = 1 - c.air,
      bent = Math.min(1, Math.abs(c.toe) * 3.2 + Math.abs(c.camber) * 1.6);
    if (c.off) {
      h.grip *= 0.72;
      h.drag += 3.4;
      h.pull += left * 0.3;
      h.steer *= front ? 0.55 : 0.92;
      h.top *= 0.62;
      return;
    }
    h.grip *= 1 - 0.16 * flat - 0.1 * bent - 0.35 * Math.min(0.2, c.sag);
    h.drag += 1.1 * flat + 1.3 * bent;
    h.pull += left * (0.1 * flat + 0.03 * bent) + (front ? -c.toe * 0.55 : 0);
    h.top *= 1 - 0.2 * flat - 0.12 * bent;
    if (front) h.steer *= 1 - 0.12 * flat;
  });
  h.pull = Math.max(-0.6, Math.min(0.6, h.pull));
  return h;
}
/** How the body stands on what is left of its wheels: lower by `drop`, leaning by `roll` and `pitch`. */
export function stanceOf(v: VehicleState, out: { drop: number; roll: number; pitch: number }) {
  out.drop = out.roll = out.pitch = 0;
  const d = v.damage;
  if (!d) return out;
  const { axle, W, R } = anatomyOf(v.specId),
    low = d.corners.map((c) => (c.off ? R * 0.62 : c.sag + (1 - c.air) * 0.055));
  out.drop = (low[0] + low[1] + low[2] + low[3]) / 4;
  // Left wheels first, front before rear.
  out.roll = (low[2] + low[3] - low[0] - low[1]) / 4 / (W - 0.1);
  out.pitch = (low[0] + low[2] - low[1] - low[3]) / 4 / axle;
  return out;
}
/** What the driver would call it. For the HUD. */
export function conditionOf(d: Damage | undefined) {
  if (!d) return null;
  return {
    engine: d.dead ? 0 : d.engine,
    coolant: d.coolant,
    hot: d.heat > 0.7,
    steering: d.steering,
    tyres: d.corners.map((c) => (c.off ? -1 : c.air)),
  };
}
export const partGone = (v: VehicleState, name: keyof typeof PART) => gone(v.damage, PART[name]);
