import { profiles } from './bodywork';
import type { VehicleHandlingSpec, VehicleState } from './types';

// Engine speed, gears and sliding tyres, read off the motion of a vehicle. Nothing here acts back on
// the car: how it drives is decided in vehiclePhysics.ts alone. Exhaust, backfires, tyre smoke, skid
// marks and the sound of the engine all listen to these numbers.

/** Speeds in km/h at which the next gear goes in. The fifth has no end. */
export const GEARS = [32, 62, 94, 122] as const;
export function gearAt(kmh: number) {
  let g = 1;
  for (const top of GEARS) if (kmh >= top) g++;
  return g;
}
export const alongOf = (v: Pick<VehicleState, 'vx' | 'vz' | 'yaw'>) => v.vx * Math.sin(v.yaw) + v.vz * Math.cos(v.yaw);
export const acrossOf = (v: Pick<VehicleState, 'vx' | 'vz' | 'yaw'>) => v.vx * Math.cos(v.yaw) - v.vz * Math.sin(v.yaw);

export const IDLE = 0.15;
export interface Engine {
  gear: number;
  /** 0 is off, 0.15 idles, 1 is the red line. */
  rpm: number;
  /** How hard it works, 0 to 1. */
  load: number;
  /** Seconds left of a gear change. The clutch is open for that long. */
  shift: number;
  throttle: number;
  on: boolean;
}
export const engine = (): Engine => ({ gear: 1, rpm: 0, load: 0, shift: 0, throttle: 0, on: false });
/** What has just happened, for sounds and flames. */
export interface News {
  started: boolean;
  up: boolean;
  down: boolean;
  /** The foot has left the pedal at high revs. */
  lifted: boolean;
}
const news: News = { started: false, up: false, down: false, lifted: false };

/** The handbrake is on: braking, though no pedal asks for it. */
export function handbraked(v: VehicleState, along = alongOf(v)) {
  return v.braking && !(v.throttle < -0.1 && along > 1.5) && !(v.throttle > 0.1 && along < -1.5);
}
/** Wheels spinning on the spot: full power against the brake. */
export const burnout = (v: VehicleState, along = alongOf(v)) => v.throttle > 0.5 && Math.abs(along) < 4 && handbraked(v, along);

export function stepEngine(e: Engine, v: VehicleState, spec: VehicleHandlingSpec, running: boolean, dt: number): Readonly<News> {
  news.started = news.up = news.down = news.lifted = false;
  if (!running) {
    e.on = false;
    e.rpm = Math.max(0, e.rpm - dt * 0.9);
    e.load = e.throttle = e.shift = 0;
    e.gear = 1;
    return news;
  }
  if (!e.on) {
    e.on = true;
    news.started = true;
    e.rpm = IDLE * 0.5;
  }
  const along = alongOf(v),
    kmh = Math.abs(along) * 3.6,
    pedal = Math.abs(v.throttle),
    was = e.throttle;
  let gear = along < -0.6 ? 1 : gearAt(kmh);
  // A little slack downwards, or it would hunt between two gears.
  if (gear < e.gear && kmh > GEARS[e.gear - 2] - 5) gear = e.gear;
  if (gear !== e.gear) {
    news.up = gear > e.gear;
    news.down = !news.up;
    e.gear = gear;
    e.shift = news.up ? 0.17 : 0.12;
  }
  e.shift = Math.max(0, e.shift - dt);
  if (was > 0.65 && pedal < 0.2 && e.rpm > 0.58) news.lifted = true;
  e.throttle = pedal;
  const top = along < -0.6 ? spec.reverseSpeed * 3.6 : (GEARS[gear - 1] ?? Math.max(140, spec.maxSpeed * 4.2));
  let goal = Math.max(IDLE, kmh / top, IDLE + pedal * 0.32 * (1 - Math.min(1, kmh / 20)));
  if (burnout(v, along)) goal = 0.88 + 0.06 * Math.sin(e.rpm * 40);
  if (v.boosting) goal += 0.08;
  e.rpm += (Math.min(1, goal) - e.rpm) * (1 - Math.exp(-dt * (goal > e.rpm ? 9 : 7)));
  const work = e.shift > 0 ? 0 : v.braking && !burnout(v, along) ? 0 : pedal * (1 - 0.45 * Math.min(1, kmh / (spec.maxSpeed * 3.6)));
  e.load += (work - e.load) * (1 - Math.exp(-dt * 14));
  return news;
}

export interface Slide {
  /** Metres per second that the rubber moves over the road: along and across the car. */
  along: number;
  across: number;
  total: number;
  /** The wheel turns faster than the road passes. */
  spins: boolean;
}
/** Sliding of the front (1) or the rear (-1) wheels. */
export function slideOf(v: VehicleState, spec: VehicleHandlingSpec, axle: 1 | -1, out: Slide): Slide {
  const along = alongOf(v),
    speed = Math.abs(along),
    arm = (spec.length / 2) * profiles[v.specId][5];
  out.across = acrossOf(v) + v.angularVel * arm * axle * 0.35;
  out.along = 0;
  out.spins = false;
  if (handbraked(v, along)) {
    if (axle < 0) {
      if (burnout(v, along)) {
        out.along = 14;
        out.spins = true;
      } else if (speed > 1) out.along = speed;
    }
  } else if (v.braking) out.along = speed > 6 ? speed * 0.34 : 0;
  else if (axle < 0 && v.throttle > 0.1 && along > -0.5) {
    // More power than the tyres can take, until the car has caught up.
    const push = spec.accelForce * (1 + (v.tune?.engine ?? 0) * 0.11) * (v.boosting ? 1.58 : 1) * v.throttle - 19;
    if (push > 0 && along < 9) {
      out.along = push * 0.5 * (1 - Math.max(0, along) / 9);
      out.spins = out.along > 1;
    }
  }
  out.total = Math.hypot(out.along, out.across);
  return out;
}
