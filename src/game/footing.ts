// A body on foot has weight: it takes a moment to get going, needs room to stop, keeps its
// speed in the air and pays for a hard landing.
import type { PlayerFootState } from './types';

export interface Footing {
  /** Seconds until the feet leave the ground after Jump was pressed. */
  windup: number;
  /** Speed of the last touch-down in metres per second, and seconds since. */
  impact: number;
  landed: number;
  /** How fast the body turns, radians per second. */
  turn: number;
}
export const footing = (): Footing => ({ windup: 0, impact: 0, landed: 99, turn: 0 });
export const footingOf = (p: PlayerFootState): Footing => (p.footing ??= footing());

/** Speeds in metres per second. */
export const PACE = { walk: 1.75, jog: 6.2, back: 4.4, turn: 3.2 };
/** Landings: up to `soft` the run goes on, up to `hard` it stumbles, beyond that the knees give way. */
export const LANDING = { soft: 9.6, hard: 13, hurt: 16.5 };

/** Share of the normal speed that is left after a landing. */
export function recovery(f: Footing) {
  if (f.impact <= LANDING.soft) return 1;
  const [stuck, free] = f.impact <= LANDING.hard ? [0, 0.3] : f.impact <= LANDING.hurt ? [0.42, 0.8] : [0.62, 1.05];
  if (f.landed >= free) return 1;
  const from = f.impact <= LANDING.hard ? 0.45 : 0;
  return f.landed <= stuck ? from : from + (1 - from) * ((f.landed - stuck) / (free - stuck));
}

/** Turn with a short run-up, so a tap is a small correction and a hold is a full turn. */
export function steer(f: Footing, want: number, dt: number) {
  const goal = want * PACE.turn,
    // Letting go stops the turn faster than starting it.
    most = (goal === 0 || goal * f.turn < 0 ? 46 : 30) * dt,
    before = f.turn;
  f.turn += Math.max(-most, Math.min(most, goal - f.turn));
  return ((before + f.turn) / 2) * dt;
}

type Speed = { vx: number; vz: number };
/**
 * Bring the speed towards the wanted one. On the ground sideways drift is lost quickly, so turns
 * stay tight. In the air there is little to push against.
 */
export function accelerate(p: Speed, wantX: number, wantZ: number, grip: 'ground' | 'air' | 'water' | 'glide' | 'burst', dt: number) {
  const want = Math.hypot(wantX, wantZ),
    now = Math.hypot(p.vx, p.vz);
  if (grip === 'air' || grip === 'water' || grip === 'glide') {
    const most = (grip === 'air' ? (want > 0.1 ? 11 : 1.5) : grip === 'water' ? 7 : 26) * dt,
      dx = wantX - p.vx,
      dz = wantZ - p.vz,
      d = Math.hypot(dx, dz),
      k = d > most ? most / d : 1;
    p.vx += dx * k;
    p.vz += dz * k;
    return;
  }
  // The direction to work along: the wanted one, or the way to a stop.
  const ux = want > 0.01 ? wantX / want : now > 0.01 ? p.vx / now : 0,
    uz = want > 0.01 ? wantZ / want : now > 0.01 ? p.vz / now : 0,
    along = p.vx * ux + p.vz * uz,
    fade = Math.exp(-17 * dt),
    sideX = (p.vx - ux * along) * fade,
    sideZ = (p.vz - uz * along) * fade;
  const gain = grip === 'burst' ? 90 : along < 0 ? 30 : along < 5 ? 27 : along < 8 ? 16 : 10.5,
    brake = now > 7 ? 21 : now > 2.4 ? 20 : 11,
    next = along < want ? Math.min(want, along + gain * dt) : Math.max(want, along - brake * dt);
  p.vx = ux * next + sideX;
  p.vz = uz * next + sideZ;
}

/** Walk towards a spot, facing the way. `vx, vz` is the speed of the spot itself. */
export function headFor(p: PlayerFootState, x: number, z: number, pace: number, dt: number, vx = 0, vz = 0) {
  const dx = x - p.x,
    dz = z - p.z,
    d = Math.hypot(dx, dz) || 1;
  accelerate(p, (dx / d) * pace + vx, (dz / d) * pace + vz, 'ground', dt);
  const want = Math.atan2(p.vx, p.vz),
    turn = Math.atan2(Math.sin(want - p.yaw), Math.cos(want - p.yaw));
  p.yaw += Math.max(-10 * dt, Math.min(10 * dt, turn));
  p.x += p.vx * dt;
  p.z += p.vz * dt;
  p.walkCycle += Math.hypot(p.vx, p.vz) * dt * 1.6;
}
