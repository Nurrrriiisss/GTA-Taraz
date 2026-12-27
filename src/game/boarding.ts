// Getting into and out of vehicles. It takes about a second: walk to the driver's door, open it,
// sit down. Leaving works the other way round, and out of a fast car it is a fall.
import { cabOf, fromCar, onCar } from './bodywork';
import { clearReach } from './combat';
import { doorOf } from './damage/state';
import { headFor } from './footing';
import { keysOf } from './resting';
import { VEHICLE_SPECS } from './tarazMapData';
import type { InputState, VehicleState } from './types';
import type { WorldSimState } from './vehiclePhysics';

type Point = { x: number; z: number };
export interface Boarding {
  car: string;
  act: 'enter' | 'leave';
  /** Door: 1 on the left, where the driver sits, -1 on the right. */
  side: 1 | -1;
  stage: 'go' | 'open' | 'in' | 'out' | 'shut';
  /** Seconds in this stage, and altogether. */
  t: number;
  spent: number;
  /** Movement keys that were held when it began. Only new ones interrupt it. */
  held: string;
  /** Seconds of pulling at a door that sticks. */
  stuck?: number;
}
/** Seconds per stage. Enter: open, in. Leave: out (with the door), shut. */
export const TIMES = {
  car: { open: 0.4, in: 0.62, out: 0.78, shut: 0.4 },
  bus: { open: 0.34, in: 0.95, out: 0.9, shut: 0.3 },
  bike: { open: 0.05, in: 0.52, out: 0.46, shut: 0.02 },
};
export const timesOf = (v: { specId: VehicleState['specId'] }) =>
  v.specId === 'city_bus' ? TIMES.bus : VEHICLE_SPECS[v.specId].twoWheels ? TIMES.bike : TIMES.car;
/** From this speed on nobody steps out of a car, they fall out of it. Metres per second. */
export const BAIL_SPEED = 6;
const GIVE_UP = 5,
  /** Seconds that a bent door holds out, and the moment of the pull at which the hand has the handle. */
  STUCK = 0.85,
  GRIP = 0.14;
/** How far the opening of the door has come, in the time that a sound one needs. */
export const opening = (b: Pick<Boarding, 't' | 'stuck'>) => (b.stuck ? (b.t < GRIP ? b.t : Math.max(GRIP, b.t - b.stuck)) : b.t);

/** Where one stands to open the door, in the space of the vehicle. */
export function standPoint(v: VehicleState, side: 1 | -1): Point {
  const { stand } = cabOf(v.specId);
  return { x: stand.x * side, z: stand.z };
}
/** Corners to walk around, in the space of the vehicle. */
function route(v: VehicleState, from: Point, to: Point): Point[] {
  const spec = VEHICLE_SPECS[v.specId],
    w = spec.width / 2 + 0.3,
    l = spec.length / 2 + 0.25;
  if (!crosses(from, to, w, l)) return [to];
  const x = spec.width / 2 + 0.62,
    z = spec.length / 2 + 0.6;
  let best: Point[] = [to],
    shortest = Infinity;
  for (const end of [z, -z]) {
    // Same end of the car on both sides; the near corner is left out when it is not needed.
    const near = { x: Math.sign(from.x || 1) * x, z: end },
      far = { x: Math.sign(to.x) * x, z: end };
    const way = [near, far, to].filter((_, i, all) => i > 0 || crosses(from, all[1], w, l));
    let d = 0,
      at = from;
    for (const p of way) {
      d += Math.hypot(p.x - at.x, p.z - at.z);
      at = p;
    }
    if (d < shortest) {
      shortest = d;
      best = way;
    }
  }
  return best;
}
/** Does the straight line cut through the box around the origin? */
function crosses(a: Point, b: Point, w: number, l: number) {
  let near = 0,
    far = 1;
  for (const [p, d, r] of [
    [a.x, b.x - a.x, w],
    [a.z, b.z - a.z, l],
  ]) {
    if (Math.abs(d) < 1e-6) {
      if (Math.abs(p) > r) return false;
      continue;
    }
    const t0 = (-r - p) / d,
      t1 = (r - p) / d;
    near = Math.max(near, Math.min(t0, t1));
    far = Math.min(far, Math.max(t0, t1));
    if (near > far) return false;
  }
  return far > 0.02 && near < 0.98;
}
const doorSides = (v: VehicleState): (1 | -1)[] => (v.specId === 'city_bus' ? [-1] : [1, -1]);
/** Can somebody stand at this door, and get there on foot? */
function reachable(sim: WorldSimState, v: VehicleState, side: 1 | -1) {
  const p = sim.player,
    spot = standPoint(v, side),
    at = onCar(v, spot.x, spot.z);
  if (!clearReach(sim, onCar(v, 0, spot.z), at, 0.3, v.id)) return false;
  let from: Point = { x: p.x, z: p.z };
  for (const q of route(v, fromCar(v, p), spot)) {
    const next = onCar(v, q.x, q.z);
    if (!clearReach(sim, from, next, 0.24, v.id)) return false;
    from = next;
  }
  return true;
}

/** Set off for the driver's door. The other door will do when that one is blocked. */
export function startEntering(sim: WorldSimState, v: VehicleState, input: InputState) {
  // A door that sticks is only used when there is no better one.
  const side = doorSides(v)
    .filter((s) => reachable(sim, v, s))
    .sort((a, b) => Number(doorOf(v, a) === 'stuck') - Number(doorOf(v, b) === 'stuck'))[0];
  if (!side) return false;
  sim.player.boarding = { car: v.id, act: 'enter', side, stage: 'go', t: 0, spent: 0, held: keysOf(input) };
  sim.player.isSitting = false;
  sim.player.sitBenchLabel = null;
  sim.player.resting = undefined;
  return true;
}
export function startLeaving(sim: WorldSimState, v: VehicleState, side: 1 | -1, input: InputState) {
  sim.player.boarding = { car: v.id, act: 'leave', side, stage: 'out', t: 0, spent: 0, held: keysOf(input) };
}

/**
 * One step. Returns true while the body is busy, so that keys do not move it.
 * `sit` is called at the moment the player is in the seat.
 */
export function stepBoarding(
  sim: WorldSimState,
  input: InputState,
  dt: number,
  sit: (v: VehicleState) => void,
  /** Called when the door of a car with somebody in it is pulled open. */
  evict?: (v: VehicleState, side: 1 | -1) => void
): boolean {
  const p = sim.player,
    b = p.boarding;
  if (!b) return false;
  const v = sim.vehicles.find((c) => c.id === b.car),
    end = () => {
      p.boarding = undefined;
      return false;
    };
  if (!v || v.hp <= 0) return end();
  b.t += dt;
  b.spent += dt;
  const time = timesOf(v),
    now = keysOf(input),
    pressed = [...now].some((k) => !b.held.includes(k));
  b.held = [...b.held].filter((k) => now.includes(k)).join('');
  if (b.act === 'leave') {
    p.vx = p.vz = 0;
    if (b.stage === 'out') {
      if (b.t >= time.out) {
        b.stage = 'shut';
        b.t = 0;
      }
      return true;
    }
    // Shutting the door is a courtesy. Any key ends it, and the door falls shut by itself.
    return b.t >= time.shut || now.length > 0 || !!input.jumpJustPressed || !!input.hitJustPressed ? end() : true;
  }
  // The door is only held for a car that stands or rolls slowly.
  const speed = Math.hypot(v.vx, v.vz),
    spot = standPoint(v, b.side),
    at = onCar(v, spot.x, spot.z);
  if (b.stage === 'go') {
    if (pressed || input.jumpJustPressed || !p.isGrounded || b.spent > GIVE_UP) return end();
    const here = fromCar(v, p),
      left = Math.hypot(spot.x - here.x, spot.z - here.z);
    if (left > 9) return end();
    if (left < 0.22 && speed < 1.5) {
      b.stage = 'open';
      b.t = 0;
      if (doorOf(v, b.side) === 'stuck') {
        b.stuck = STUCK;
        sim.events.push({ type: 'part_loose', x: at.x, y: 0.9, z: at.z, intensity: 1, car: v.id });
      }
      if (v.aiRole === 'traffic') evict?.(v, b.side);
    } else {
      const next = route(v, here, spot),
        q = onCar(v, next[0].x, next[0].z);
      // Slow down for the door, not for the corners.
      headFor(p, q.x, q.z, next.length === 1 ? Math.min(5.4, 1.3 + left * 3.4) : 5.4, dt, v.vx, v.vz);
      return true;
    }
  }
  // At the door: the body goes with the car.
  p.x += (at.x - p.x) * (1 - Math.exp(-18 * dt));
  p.z += (at.z - p.z) * (1 - Math.exp(-18 * dt));
  p.vx = p.vz = 0;
  p.yaw = v.yaw;
  if (b.stage === 'open' && opening(b) >= time.open) {
    b.stage = 'in';
    b.t = 0;
  } else if (b.stage === 'in' && b.t >= time.in) {
    p.boarding = undefined;
    sit(v);
  }
  return true;
}
/** A driver stops for somebody who is about to open the door, and a car left behind is braked. */
export const heldByPlayer = (sim: WorldSimState, v: VehicleState) => sim.player.boarding?.car === v.id;
