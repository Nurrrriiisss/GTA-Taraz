// Sitting down. On a bench he walks to the front of it, turns round and sits; elsewhere he sits
// on the ground where he is.
import { clearReach } from './combat';
import { headFor } from './footing';
import { TARAZ_BENCHES, type BenchSpec } from './tarazMapData';
import type { InputState, PlayerFootState } from './types';
import type { WorldSimState } from './vehiclePhysics';

/** On the way to a bench. */
export interface Resting {
  bench: BenchSpec;
  /** In front of it and turning round. */
  there: boolean;
  spent: number;
  /** Movement keys that were held when it began. Only new ones interrupt it. */
  held: string;
}
const REACH = 5.5,
  /** Between the middle of the bench and the feet of somebody about to sit, metres. */
  FRONT = 0.56,
  GIVE_UP = 4;
const front = (b: BenchSpec) => ({ x: b.x + Math.sin(b.yaw) * FRONT, z: b.z + Math.cos(b.yaw) * FRONT });
export const keysOf = (i: InputState) =>
  (i.forward ? 'w' : '') + (i.backward ? 's' : '') + (i.left ? 'a' : '') + (i.right ? 'd' : '');

export function nearestBench(p: { x: number; z: number }) {
  let best: BenchSpec | null = null,
    reach = REACH;
  for (const b of TARAZ_BENCHES) {
    const d = Math.hypot(b.x - p.x, b.z - p.z);
    if (d < reach) {
      reach = d;
      best = b;
    }
  }
  return best;
}

/** Z: to the bench if there is one, or down on the ground. */
export function startResting(sim: WorldSimState, input: InputState) {
  const p = sim.player,
    bench = nearestBench(p);
  // A bench behind a wall or a parked car is none.
  if (bench && clearReach(sim, p, front(bench), 0, bench.id))
    p.resting = { bench, there: false, spent: 0, held: keysOf(input) };
  else sit(sim, null);
}
function sit(sim: WorldSimState, bench: BenchSpec | null) {
  const p = sim.player;
  p.resting = undefined;
  if (bench) {
    p.x = bench.x;
    p.z = bench.z;
    p.yaw = bench.yaw;
  }
  p.sitBenchLabel = bench?.label ?? 'Taraz Plaza';
  p.isSitting = true;
  p.vx = p.vz = 0;
  p.hp = Math.min(p.maxHp, p.hp + 5);
  sim.toastText = bench
    ? `Sitting on ${bench.label} — press [Z] or move to stand`
    : 'Sitting & resting in Taraz — press [Z] or move to stand';
  sim.toastTimer = 3;
}
export function standUp(p: PlayerFootState) {
  p.resting = undefined;
  if (!p.isSitting) return;
  // A bench is solid, so he stands clear of it.
  if (p.sitBenchLabel?.includes('Bench')) {
    p.x += Math.sin(p.yaw) * 0.95;
    p.z += Math.cos(p.yaw) * 0.95;
  }
  p.isSitting = false;
  p.sitBenchLabel = null;
}

/** One step on the way. Returns true while the body is busy. */
export function stepResting(sim: WorldSimState, input: InputState, dt: number): boolean {
  const p = sim.player,
    r = p.resting;
  if (!r) return false;
  const now = keysOf(input),
    stop = [...now].some((k) => !r.held.includes(k)) || !!input.jumpJustPressed || !p.isGrounded;
  r.held = [...r.held].filter((k) => now.includes(k)).join('');
  r.spent += dt;
  if (stop) {
    p.resting = undefined;
    return false;
  }
  const { bench } = r,
    spot = front(bench),
    c = Math.cos(bench.yaw),
    s = Math.sin(bench.yaw),
    dx = p.x - bench.x,
    dz = p.z - bench.z,
    aside = dx * c - dz * s,
    ahead = dx * s + dz * c,
    left = Math.hypot(spot.x - p.x, spot.z - p.z);
  // Somebody or something keeps him from it.
  if (r.spent > GIVE_UP) {
    p.resting = undefined;
    return false;
  }
  if (!r.there && left > 0.12) {
    // From behind he goes round the end of the bench.
    const behind = ahead < 0.45,
      end = Math.sign(aside || 1) * 1.55,
      goal = behind
        ? Math.abs(aside) < 1.42
          ? { x: bench.x + end * c + ahead * s, z: bench.z - end * s + ahead * c }
          : { x: bench.x + end * c + 0.7 * s, z: bench.z - end * s + 0.7 * c }
        : spot;
    headFor(p, goal.x, goal.z, behind ? 3 : Math.min(3.6, 0.9 + left * 2.6), dt);
    return true;
  }
  r.there = true;
  p.vx = p.vz = 0;
  const turn = Math.atan2(Math.sin(bench.yaw - p.yaw), Math.cos(bench.yaw - p.yaw));
  p.yaw += Math.max(-7.5 * dt, Math.min(7.5 * dt, turn));
  if (Math.abs(turn) < 0.4) sit(sim, bench);
  return true;
}
