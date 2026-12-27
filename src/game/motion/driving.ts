import { MathUtils, Vector3 } from 'three';
import { cabOf, type Cab, type placesOf } from '../bodywork';
import { opening, TIMES, timesOf, type Boarding } from '../boarding';
import { VEHICLE_SPECS } from '../tarazMapData';
import type { VehicleState } from '../types';
import type { Actor } from './actor';
import { clip, fromRows, sample, type Clip, type Key } from './clip';
import { NEUTRAL, pose } from './poses';
import { C, flip, LIMBS, M, type LimbLook, type Row } from './sheet';
import { OUT, SIDES } from './skeleton';

// In, on and out of vehicles. All of these poses are drawn in the space of the vehicle: the origin
// is the ground below its middle, +Z the front, +X the driver's side. They are built from the
// measures of each model, so a hand finds the handle of the bus as well as that of the racing car.

const smooth = MathUtils.smoothstep,
  RAD = MathUtils.DEG2RAD;

/** A foot at a place in the space of the vehicle; `yaw` is where the toes point. */
const foot = (side: 0 | 1, x: number, y: number, z: number, yaw = 0, pitch = 0): LimbLook => ({
  foot: [OUT[side] * x, z, OUT[side] * yaw, y, pitch],
});
const hand = (side: 0 | 1, x: number, y: number, z: number): LimbLook => ({ touch: [OUT[side] * x, y, z] });
/** Hips at a place: height is that of the hip joints. */
const hips = (x: number, y: number, z: number): [number, number, number] => [x, y - 0.84, z];

/** Behind the wheel, both hands on it. */
function seated({ seat }: Cab): Row {
  const { x, y, z, recline, wheel, floor, pedals } = seat;
  return pose({
    hips: hips(x, y, z),
    tilt: [-recline * 0.62, 0, 0],
    spine: [-recline * 0.1 + 2, 0, 0],
    chest: [-recline * 0.28 + 3, 0, 0],
    neck: [recline * 0.42 + 2, 0, 0],
    head: [recline * 0.4 - 4, 0, 0],
    R: { clavi: [0, 8], ...hand(0, x - wheel.r * 0.9, wheel.y + 0.06, wheel.z - 0.02), flare: 34, palm: 30, wrist: [0, 0], grip: 0.85, ...foot(0, x - 0.1, floor + 0.03, z + pedals, 4, -30), kneeOut: 8 },
    L: { clavi: [0, 8], ...hand(1, x + wheel.r * 0.9, wheel.y + 0.06, wheel.z - 0.02), flare: 34, palm: 30, wrist: [0, 0], grip: 0.85, ...foot(1, x + 0.12, floor + 0.03, z + pedals - 0.08, -6, -26), kneeOut: 14 },
  });
}
/** On another seat, hands on the knees. */
export function passenger(cab: Cab, place: ReturnType<typeof placesOf>[number], pillion: boolean): Row {
  const { x, y, z, recline } = place,
    { floor } = cab.seat;
  if (pillion)
    return pose({
      hips: hips(x, y, z),
      tilt: [2, 0, 0],
      spine: [4],
      chest: [4],
      R: { clavi: [0, 10], ...hand(0, -0.2, y + 0.12, z + 0.3), flare: 40, palm: 60, grip: 0.7, ...foot(0, -0.24, floor + 0.06, z + 0.3, -14, 6), kneeOut: 24 },
      L: { clavi: [0, 10], ...hand(1, 0.2, y + 0.12, z + 0.3), flare: 40, palm: 60, grip: 0.7, ...foot(1, 0.24, floor + 0.06, z + 0.3, 14, 6), kneeOut: 24 },
    });
  return pose({
    hips: hips(x, y, z),
    tilt: [-recline * 0.62, 0, 0],
    spine: [-recline * 0.1 + 3, 0, 0],
    chest: [-recline * 0.28 + 5, 0, 0],
    neck: [recline * 0.42 + 2, 0, 0],
    head: [recline * 0.4 - 4, 0, 0],
    R: { ...hand(0, x - 0.11, y + 0.13, z + 0.26), flare: 28, palm: 74, wrist: [6, 0], grip: 0.3, ...foot(0, x - 0.11, floor + 0.02, z + 0.46, -4, 0), kneeOut: 8 },
    L: { ...hand(1, x + 0.11, y + 0.13, z + 0.23), flare: 28, palm: 74, wrist: [6, 0], grip: 0.3, ...foot(1, x + 0.12, floor + 0.02, z + 0.42, 6, 0), kneeOut: 10 },
  });
}
/** On the saddle, leaning over to the bars. */
function mounted({ seat }: Cab): Row {
  const { y, z, wheel, floor } = seat;
  return pose({
    hips: hips(0, y, z),
    tilt: [-seat.recline * 0.72, 0, 0],
    spine: [10, 0, 0],
    chest: [9, 0, 0],
    neck: [-14, 0, 0],
    head: [-18, 0, 0],
    R: { clavi: [2, 14], ...hand(0, -wheel.r, wheel.y + 0.05, wheel.z - 0.03), flare: 52, palm: 70, wrist: [0, 0], grip: 0.95, ...foot(0, -0.19, floor + 0.02, -0.1, -10, 6), kneeOut: 14 },
    L: { clavi: [2, 14], ...hand(1, wheel.r, wheel.y + 0.05, wheel.z - 0.03), flare: 52, palm: 70, wrist: [0, 0], grip: 0.95, ...foot(1, 0.19, floor + 0.02, -0.1, 10, 6), kneeOut: 14 },
  });
}

/**
 * Standing at a spot, facing `yaw`, seen from the vehicle. The hand on the side of the door hangs
 * at a place too, so that it moves to the handle in a straight line.
 */
function standing(x: number, z: number, yaw: number, reaching = false): Key {
  const s = Math.sin(yaw * RAD),
    c = Math.cos(yaw * RAD),
    arm: LimbLook = { arm: [1, 9, 2], elbow: 17, palm: 22, wrist: [8, 0], grip: 0.36 };
  return {
    t: 0,
    hips: [x, -0.02, z],
    tilt: [3, yaw, 0],
    spine: [0],
    chest: [3],
    neck: [3],
    head: [-3],
    R: { ...arm, ...foot(0, x - 0.105 * c, 0, z + 0.105 * s, yaw - 9), kneeOut: 3 },
    L: { ...(reaching ? { ...hand(1, x + 0.27 * c + 0.09 * s, 0.89, z - 0.27 * s + 0.09 * c), flare: 16, palm: 22, wrist: [8, 0] as [number, number], grip: 0.36 } : arm), ...foot(1, x + 0.115 * c, 0, z - 0.115 * s, yaw + 12), kneeOut: 3 },
  };
}

function enterCar(cab: Cab): Clip {
  const { seat: s, door: d, stand } = cab,
    W = d.x,
    { open } = TIMES.car,
    in_ = TIMES.car.in,
    grip = [W + 0.1, d.belt - 0.12, d.back + 0.12] as const;
  const at = (u: number) => open + in_ * u;
  return clip('get in', NEUTRAL, [
    standing(stand.x, stand.z, -52, true),
    { t: 0.13, hips: [stand.x - 0.03, -0.045, stand.z + 0.03], tilt: [9, -50, 0], head: [4, 4, 0], L: { clavi: [2, 14], ...hand(1, ...grip), flare: 30, palm: 20, grip: 0.8 } },
    { t: open, hips: [stand.x + 0.03, -0.03, stand.z - 0.02], tilt: [5, -44, 0], L: { clavi: [2, 12], ...hand(1, W + 0.42, d.belt, d.back + 0.42), flare: 40 }, head: [2, -4, 0] },
    { t: at(0.3), hips: hips(W + 0.2, 0.74, s.z - 0.24), tilt: [22, -28, -12], spine: [14, 0, -5], chest: [8, 0, 0], neck: [10], head: [6], R: { clavi: [0, 14], ...hand(0, s.x + 0.04, s.wheel.y + 0.04, s.wheel.z - 0.08), flare: 40, palm: 40, grip: 0.7, ...foot(0, s.x + 0.06, s.floor + 0.1, s.z + 0.34, -14, 6) }, L: { ...hand(1, W + 0.44, d.belt + 0.04, d.hinge - 0.5), ...foot(1, W + 0.34, 0, s.z - 0.1, -18) } },
    { t: at(0.62), hips: hips(s.x + 0.2, s.y + 0.1, s.z - 0.07), tilt: [12, -9, -9], spine: [12, 0, -4], chest: [8], neck: [14], head: [8], R: { ...hand(0, s.x - 0.12, s.wheel.y + 0.05, s.wheel.z - 0.03), ...foot(0, s.x - 0.06, s.floor + 0.04, s.z + s.pedals * 0.92, 0, -16) }, L: { ...hand(1, W + 0.36, d.belt - 0.04, d.hinge - 0.5), flare: 40, ...foot(1, W + 0.26, 0, s.z + 0.12, -8, 20) } },
    { t: at(0.86), hips: hips(s.x + 0.01, s.y + 0.01, s.z), tilt: [-s.recline * 0.3, 0, -2], spine: [6], chest: [5], neck: [s.recline * 0.3 + 6], head: [s.recline * 0.3], L: { ...hand(1, W + 0.3, d.belt - 0.12, d.hinge - 0.55), ...foot(1, W - 0.06, s.floor + 0.17, s.z + 0.4, 4, 0) } },
    { t: at(1), hips: hips(s.x, s.y, s.z), tilt: [-s.recline * 0.5, 0, 0], spine: [2], chest: [0], neck: [s.recline * 0.4 + 3], head: [s.recline * 0.36], L: { ...hand(1, W + 0.28, d.belt - 0.16, d.hinge - 0.58), ...foot(1, s.x + 0.12, s.floor + 0.04, s.z + s.pedals - 0.1, -6, -18) } },
  ]);
}
function leaveCar(cab: Cab): Clip {
  const { seat: s, door: d, stand } = cab,
    W = d.x,
    T = TIMES.car.out,
    end = standing(W + 0.72, stand.z, 16);
  return clip('get out', seated(cab), [
    { t: 0 },
    { t: 0.16 * T, tilt: [-s.recline * 0.4, 8, 0], chest: [0, 10, 0], head: [s.recline * 0.3, 20, 0], L: { clavi: [0, 12], ...hand(1, W - 0.06, d.belt - 0.2, d.hinge - 0.52), flare: 30, palm: 20, grip: 0.7 } },
    { t: 0.36 * T, hips: hips(s.x + 0.05, s.y + 0.01, s.z), tilt: [4, 20, 3], spine: [8], chest: [6, 6, 0], neck: [10], head: [6, 14, 0], L: { ...hand(1, W + 0.36, d.belt - 0.08, d.hinge - 0.42), ...foot(1, W - 0.02, s.floor + 0.16, s.z + 0.3, 24, 0) } },
    { t: 0.54 * T, hips: hips(s.x + 0.22, s.y + 0.07, s.z - 0.05), tilt: [24, 32, 6], spine: [14], chest: [10], neck: [12], head: [4, 6, 0], R: { clavi: [4, -4], ...hand(0, s.x - 0.06, s.y + 0.06, s.z - 0.08), flare: 50, palm: 60, grip: 0.2 }, L: { ...hand(1, W + 0.46, d.belt + 0.02, d.hinge - 0.46), ...foot(1, W + 0.3, 0, s.z + 0.04, 30) } },
    { t: 0.76 * T, hips: hips(W + 0.26, 0.72, s.z - 0.2), tilt: [30, 34, 2], spine: [12], chest: [8], neck: [-2], head: [-8, 0, 0], R: { arm: [-10, 24, 0], elbow: 40, palm: 24, grip: 0.4, ...foot(0, W + 0.02, s.floor + 0.08, s.z + 0.12, 30, 26) }, L: { ...hand(1, W + 0.62, d.belt + 0.05, d.hinge - 0.5), flare: 36 } },
    { ...end, t: T, L: { ...end.L, clavi: [4, 10], ...hand(1, W + 1.0, d.belt + 0.05, d.hinge - 0.55), flare: 40, palm: 30, grip: 0.6 } },
  ]);
}
/** Through the front door of the bus, up two steps and round to the driver's seat. */
function enterBus(cab: Cab): Clip {
  const { seat: s, door: d, stand } = cab,
    W = d.x,
    { open } = TIMES.bus,
    z = stand.z;
  const at = (u: number) => open + TIMES.bus.in * u;
  return clip('board the bus', NEUTRAL, [
    standing(-stand.x, z, 90),
    { t: open, hips: [-stand.x + 0.04, -0.03, z], tilt: [6, 90, 0], head: [-6] },
    { t: at(0.24), hips: [-W - 0.16, 0.05, z], tilt: [16, 88, 0], spine: [8], L: { ...foot(1, -W + 0.06, 0.36, z + 0.09, 90), arm: [20, 12, 0], elbow: 40 }, R: { clavi: [4, 8], ...hand(0, -W + 0.06, 1.32, z - 0.42), flare: 40, grip: 0.9, ...foot(0, -W - 0.42, 0, z - 0.1, 90, 24) } },
    { t: at(0.48), hips: [-W + 0.26, 0.42, z], tilt: [14, 84, 0], spine: [6], R: { ...hand(0, -W + 0.1, 1.5, z - 0.42), ...foot(0, -W + 0.48, 0.72, z - 0.1, 84) }, L: { ...foot(1, -W + 0.06, 0.36, z + 0.09, 90, 28) } },
    { t: at(0.7), hips: [-0.28, 0.7, z - 0.08], tilt: [6, 74, 0], spine: [2], R: { arm: [-8, 12, 0], elbow: 30, grip: 0.4, ...foot(0, -W + 0.5, 0.72, z - 0.1, 80, 30) }, L: { arm: [16, 12, 0], elbow: 34, ...foot(1, -0.08, 0.72, z - 0.02, 70) } },
    { t: at(0.88), hips: hips(s.x - 0.22, s.y + 0.16, s.z + 0.02), tilt: [14, 26, 6], spine: [6], R: { ...hand(0, s.x - 0.16, s.wheel.y + 0.04, s.wheel.z), flare: 40, ...foot(0, s.x - 0.26, s.floor, s.z + 0.3, 20, 10) }, L: { ...hand(1, s.x + 0.16, s.wheel.y + 0.04, s.wheel.z), flare: 40, ...foot(1, s.x + 0.1, s.floor, s.z + 0.4, 10) } },
    { t: at(1), hips: hips(s.x, s.y, s.z), tilt: [-s.recline * 0.5, 0, 0], spine: [2], chest: [2], R: { ...foot(0, s.x - 0.1, s.floor + 0.03, s.z + s.pedals, 4, -24) }, L: { ...foot(1, s.x + 0.12, s.floor + 0.03, s.z + s.pedals - 0.08, -6, -20) } },
  ]);
}
function leaveBus(cab: Cab): Clip {
  const { seat: s, door: d, stand } = cab,
    W = d.x,
    T = TIMES.bus.out,
    z = stand.z;
  return clip('leave the bus', seated(cab), [
    { t: 0 },
    { t: 0.2 * T, hips: hips(s.x - 0.24, s.y + 0.18, s.z + 0.04), tilt: [16, -40, -4], spine: [6], neck: [2], head: [-4, -10, 0], R: { arm: [10, 16, 0], elbow: 40, grip: 0.4, ...foot(0, 0.16, s.floor, z - 0.12, -60) }, L: { ...hand(1, s.x + 0.12, s.wheel.y, s.wheel.z), ...foot(1, s.x - 0.04, s.floor, s.z + 0.3, -40, 16) } },
    { t: 0.44 * T, hips: [-0.42, 0.69, z - 0.04], tilt: [8, -86, 0], spine: [2], R: { ...foot(0, -0.72, 0.72, z + 0.1, -90) }, L: { arm: [20, 12, 0], elbow: 36, ...foot(1, -0.12, 0.72, z - 0.1, -90, 30) } },
    { t: 0.64 * T, hips: [-W + 0.02, 0.36, z], tilt: [6, -90, 0], R: { arm: [-10, 14, 0], ...foot(0, -0.74, 0.72, z + 0.1, -90, 34) }, L: { ...foot(1, -W - 0.04, 0.36, z - 0.1, -90) } },
    { t: 0.84 * T, hips: [-W - 0.36, 0.02, z], tilt: [6, -90, 0], R: { arm: [14, 12, 0], ...foot(0, -W - 0.56, 0, z + 0.1, -90, -6) }, L: { arm: [-10, 12, 0], ...foot(1, -W - 0.04, 0.36, z - 0.1, -90, 30) } },
    { ...standing(-W - 0.72, z, -80), t: T },
  ]);
}
/** Swing the right leg over the saddle. Played backwards to get off. */
function mount(cab: Cab): Clip {
  const { seat: s, stand } = cab,
    T = TIMES.bike.open + TIMES.bike.in,
    grips = (k: number) => ({
      R: { clavi: [2, 14] as [number, number], ...hand(0, -s.wheel.r + 0.02, s.wheel.y + 0.05, s.wheel.z - 0.03), flare: 50, palm: 60 * k, wrist: [0, 0] as [number, number], grip: 0.9 },
      L: { clavi: [2, 14] as [number, number], ...hand(1, s.wheel.r, s.wheel.y + 0.05, s.wheel.z - 0.03), flare: 50, palm: 60 * k, wrist: [0, 0] as [number, number], grip: 0.9 },
    });
  const g = grips(1);
  return clip('mount', NEUTRAL, [
    standing(stand.x, stand.z, -24),
    { t: 0.26 * T, hips: [0.4, -0.08, s.z + 0.02], tilt: [26, -10, -6], spine: [10], chest: [8], neck: [-8], head: [-10], R: { ...g.R, ...foot(0, 0.34, 0.16, s.z - 0.36, -10, 40) }, L: { ...g.L, ...foot(1, 0.46, 0, s.z + 0.12, 4) } },
    { t: 0.5 * T, hips: hips(0.26, s.y + 0.02, s.z - 0.02), tilt: [34, -12, -16], spine: [8], R: { ...g.R, ...foot(0, 0.02, s.y + 0.02, s.z - 0.72, 20, 30) }, L: { ...g.L, ...foot(1, 0.42, 0, s.z + 0.14, 6, 14) } },
    { t: 0.72 * T, hips: hips(0.1, s.y + 0.06, s.z - 0.02), tilt: [30, 0, -8], R: { ...g.R, ...foot(0, -0.34, s.y - 0.12, s.z - 0.42, 0, 20) }, L: { ...g.L, ...foot(1, 0.38, 0, s.z + 0.16, 6, 24) } },
    { t: 0.9 * T, hips: hips(0.01, s.y, s.z), tilt: [28, 0, 0], R: { ...g.R, ...foot(0, -0.26, s.floor + 0.02, -0.12, -8, 8) }, L: { ...g.L, ...foot(1, 0.3, 0.1, s.z + 0.2, 8, 16) } },
    { t: T, tilt: [-s.recline * 0.72, 0, 0], neck: [-14], head: [-18], R: { ...foot(0, -0.19, s.floor + 0.02, -0.1, -10, 6) }, L: { ...foot(1, 0.19, s.floor + 0.02, -0.1, 10, 6) } },
  ]);
}

interface Set_ {
  cab: Cab;
  seat: Row;
  enter: Clip;
  leave: Clip;
  enterRight: Clip;
  leaveRight: Clip;
}
const sets = new Map<string, Set_>();
const other = (c: Clip) => fromRows(c.name + ', right', [...c.times], c.rows.map((r) => flip(r)));
export function drivingSet(v: Pick<VehicleState, 'specId'>): Set_ {
  let s = sets.get(v.specId);
  if (s) return s;
  const cab = cabOf(v.specId),
    two = VEHICLE_SPECS[v.specId].twoWheels,
    bus = v.specId === 'city_bus',
    enter = two ? mount(cab) : bus ? enterBus(cab) : enterCar(cab),
    leave = two ? enter : bus ? leaveBus(cab) : leaveCar(cab);
  s = { cab, seat: two ? mounted(cab) : seated(cab), enter, leave, enterRight: bus ? enter : other(enter), leaveRight: bus ? leave : other(leave) };
  sets.set(v.specId, s);
  return s;
}

/** The pose on the way in or out, at the moment boarding.ts has reached. */
export function boardingPose(v: VehicleState, b: Boarding, out: Row): Row {
  const set = drivingSet(v),
    time = timesOf(v),
    left = b.side > 0;
  if (b.act === 'enter') return sample(left ? set.enter : set.enterRight, b.stage === 'open' ? opening(b) : time.open + b.t, out);
  const c = left ? set.leave : set.leaveRight;
  // Bikes: the same way back.
  if (time === TIMES.bike) return sample(c, c.length * (1 - b.t / time.out), out);
  return sample(c, b.t, out);
}
/** How far a door is open while somebody gets in or out, 0 to 1. */
export function doorAt(v: VehicleState, b: Boarding): number {
  const time = timesOf(v);
  if (b.act === 'enter') return b.stage === 'go' ? 0 : b.stage === 'open' ? smooth(opening(b), 0.11, time.open + 0.03) : 1;
  return b.stage === 'out' ? smooth(b.t, 0.05, time.out * 0.42) : 1 - smooth(b.t, 0.04, time.shut * 0.92);
}

const _at = new Vector3(),
  _to = new Vector3();
/** Left hand on the handle outside, on the edge or on the grip inside, wherever the door swings. */
export function holdDoor(a: Actor, cab: Cab, side: 1 | -1, open: number, where: 'handle' | 'edge' | 'inside', weight: number) {
  const { door: d } = cab,
    length = d.hinge - d.back,
    along = where === 'handle' ? length - 0.16 : where === 'edge' ? length - 0.02 : length * 0.62,
    off = where === 'handle' ? 0.07 : where === 'inside' ? -0.14 : 0.02,
    height = where === 'handle' ? d.belt - 0.13 : where === 'edge' ? d.belt - 0.02 : d.belt - 0.24,
    angle = open * 1.12,
    s = Math.sin(angle),
    c = Math.cos(angle);
  _at.set(side * (d.x + s * along + c * off), height, d.hinge - c * along + s * off);
  a.hold(side > 0 ? 1 : 0, _at, weight, 30);
}

/** Which window does a shot leave by? To the right it goes across the passenger seat. */
export const throughLeft = (yaw: number) => yaw > -0.7 || yaw < -2.7;

export interface Driving {
  /** Turn of the steering wheel in radians, positive to the right. */
  wheel: number;
  /** 0 looking ahead, 1 looking back over the shoulder. */
  back: number;
  /** Push of the car on the body: to the left and forward, in metres per second squared. */
  aside: number;
  push: number;
  /** A pistol in the left hand, 0 to 1, and where it points, seen from the vehicle. */
  aim: number;
  aimYaw: number;
}
/** Driver of a car: leans with the bends, turns round to reverse. */
export function driveRow(v: VehicleState, d: Driving, out: Row): Row {
  const { seat, cab } = drivingSet(v),
    { x, y, z } = cab.seat;
  out.set(seat);
  const roll = MathUtils.clamp(d.aside * 0.55, -9, 9),
    nod = MathUtils.clamp(-d.push * 0.45, -5, 7);
  out[C.hipsLean] += roll * 0.35;
  out[C.chestLean] += roll * 0.65;
  out[C.neckLean] -= roll * 0.6;
  out[C.headLean] -= roll * 0.55;
  out[C.spinePitch] += nod * 0.6;
  out[C.neckPitch] += nod * 0.6;
  // The eyes look into the bend.
  out[C.headYaw] -= MathUtils.clamp(d.wheel * 11, -24, 24) * (1 - d.back);
  if (d.aim > 0) {
    // Lean out of the window to shoot, except to the right.
    const k = d.aim,
      deg = MathUtils.clamp(d.aimYaw / RAD, -120, 150),
      out_ = throughLeft(d.aimYaw) ? 1 : 0;
    out[C.spineLean] += 9 * k * out_;
    out[C.chestLean] += 10 * k * out_;
    out[C.hipsLean] += 5 * k * out_;
    out[C.chestYaw] += MathUtils.clamp(deg * 0.3 - 16 * out_, -34, 34) * k;
    out[C.neckYaw] += deg * 0.2 * k;
    out[C.headYaw] += deg * 0.35 * k;
    out[LIMBS[1] + M.grip] += (1 - out[LIMBS[1] + M.grip]) * k;
  }
  if (d.back > 0) {
    // One arm on the backrest beside him, and a good look over the right shoulder.
    const k = d.back,
      o = LIMBS[0];
    out[C.hipsYaw] -= 10 * k;
    out[C.spineYaw] -= 22 * k;
    out[C.chestYaw] -= 34 * k;
    out[C.neckYaw] -= 32 * k;
    out[C.headYaw] -= 44 * k;
    out[C.chestPitch] += 6 * k;
    const to = [-(x - 0.42), y + 0.52, z - 0.16];
    for (let i = 0; i < 3; i++) out[o + M.handOut + i] += (to[i] - out[o + M.handOut + i]) * k;
    out[o + M.flare] += (78 - out[o + M.flare]) * k;
    out[o + M.lift] += 8 * k;
  }
  return out;
}
/** Hands on the rim. They turn with it, and slide once the arms would cross. */
export function holdWheel(a: Actor, v: VehicleState, d: Driving, weight = 1) {
  const { wheel: w } = cabOf(v.specId).seat,
    turn = MathUtils.clamp(d.wheel, -0.95, 0.95),
    s = Math.sin(w.tilt * RAD),
    c = Math.cos(w.tilt * RAD);
  for (const side of SIDES) {
    const base = side ? 0.32 : Math.PI - 0.32,
      // Reversing, the left hand steers alone from the top.
      angle = side ? base + (1.35 - base) * d.back + turn : base + turn,
      r = w.r,
      u = Math.cos(angle) * r,
      h = Math.sin(angle) * r;
    // The wrist lies behind and a little below the rim.
    _to.set(w.x + u * 1.06, w.y + h * c - 0.02, w.z + h * s - 0.075);
    a.hold(side, _to, weight * (side ? 1 : 1 - d.back), 30 + 24 * Math.max(0, Math.sin(angle)));
  }
}
/** Rider of a bike: pedals, foot on the ground when it stands. */
export function rideRow(v: VehicleState, d: Driving, still: number, out: Row): Row {
  const { seat, cab } = drivingSet(v),
    { wheel } = cab.seat,
    l = LIMBS[1];
  out.set(seat);
  if (v.specId === 'city_bmx') {
    const a = v.wheelSpin * 0.42;
    for (const s of SIDES) {
      const q = a + s * Math.PI,
        o = LIMBS[s];
      out[o + M.footFwd] = -0.06 + 0.14 * Math.sin(q);
      out[o + M.footUp] = 0.24 + 0.13 * Math.cos(q);
      out[o + M.footOut] = 0.13;
      out[o + M.footPitch] = 10 - 16 * Math.sin(q);
    }
    out[C.hipsLean] += 2.5 * Math.sin(a);
    // Out of the saddle at speed.
    const hard = smooth(Math.hypot(v.vx, v.vz), 7, 10) * (v.throttle > 0 ? 1 : 0);
    out[C.y] += 0.1 * hard;
    out[C.z] += 0.1 * hard;
  }
  if (still > 0) {
    // Left foot down.
    out[l + M.footOut] += (0.36 - out[l + M.footOut]) * still;
    out[l + M.footUp] += (0 - out[l + M.footUp]) * still;
    out[l + M.footFwd] += (0.02 - out[l + M.footFwd]) * still;
    out[l + M.footPitch] *= 1 - still;
    out[C.x] += 0.05 * still;
    out[C.hipsLean] += 5 * still;
    out[C.spineLean] -= 4 * still;
  }
  const push = MathUtils.clamp(-d.push * 0.5, -6, 8);
  out[C.spinePitch] += push;
  out[C.headPitch] -= push * 0.5;
  // Into the bend with the shoulders, the head stays level.
  out[C.chestYaw] -= d.wheel * 9;
  // The bars turn about the steering head.
  const yaw = -d.wheel * 0.5;
  for (const s of SIDES) {
    const o = LIMBS[s],
      x = OUT[s] * wheel.r,
      pivot = wheel.z + 0.06;
    _to.set(x, 0, wheel.z - 0.03 - pivot).applyAxisAngle(_up, yaw);
    out[o + M.handOut] = OUT[s] * _to.x;
    out[o + M.handFwd] = pivot + _to.z;
  }
  return out;
}
const _up = new Vector3(0, 1, 0);
