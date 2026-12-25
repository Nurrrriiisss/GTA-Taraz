// The lowrider contest: arrows roll in, hit each one on the line and the car bounces.
import type { WorldSimState } from './vehiclePhysics';

export type Beat = 'up' | 'down' | 'left' | 'right';
export interface Contest {
  time: number;
  notes: { at: number; dir: Beat; done: 0 | 1 | 2 | 3 }[];
  score: number;
  rival: number;
  streak: number;
  /** Last call: 3 perfect, 2 good, 1 miss. */
  call: number;
  callTimer: number;
}
const dirs: Beat[] = ['up', 'left', 'down', 'right'];
export const PERFECT = 0.095,
  GOOD = 0.21;
export function startContest(sim: WorldSimState) {
  const notes: Contest['notes'] = [];
  let at = 2.6,
    seed = 7 + sim.sideJobsCompleted * 13;
  for (let i = 0; i < 40; i++) {
    seed = (seed * 16807) % 2147483647;
    notes.push({ at, dir: dirs[seed % 4], done: 0 });
    // Doubles from the second half on.
    at += i > 16 && i % 4 === 1 ? 0.32 : 0.64;
  }
  sim.street.contest = { time: 0, notes, score: 0, rival: 0, streak: 0, call: 0, callTimer: 0 };
}
function call(c: Contest, value: number) {
  c.call = value;
  c.callTimer = 0.4;
  if (value === 1) c.streak = 0;
  else {
    c.streak++;
    c.score += (value === 3 ? 100 : 60) + Math.min(50, c.streak * 2);
  }
}
/** Returns true while the contest holds the controls. */
export function stepContest(sim: WorldSimState, beat: Beat | undefined, quit: boolean, dt: number) {
  const c = sim.street.contest;
  if (!c) return false;
  const car = sim.vehicles.find((v) => v.id === sim.player.inVehicleId);
  if (quit || !car) {
    sim.street.contest = null;
    sim.toastText = 'You left the contest';
    sim.toastTimer = 2;
    return false;
  }
  c.time += dt;
  c.callTimer = Math.max(0, c.callTimer - dt);
  for (const n of c.notes)
    if (!n.done && c.time > n.at + GOOD) {
      n.done = 1;
      call(c, 1);
    }
  if (beat) {
    const n = c.notes.find((q) => !q.done && Math.abs(q.at - c.time) <= GOOD);
    if (n) {
      const off = Math.abs(n.at - c.time),
        grade = n.dir !== beat ? 1 : off <= PERFECT ? 3 : 2;
      n.done = grade as 1 | 2 | 3;
      call(c, grade);
      if (grade > 1) {
        car.vy = 3.1;
        car.y = Math.max(car.y, 0.06);
        car.hydraulicBounce = 0.4;
        car.pitchAngle = beat === 'up' ? -0.2 : beat === 'down' ? 0.2 : car.pitchAngle;
        car.rollAngle = beat === 'left' ? 0.18 : beat === 'right' ? -0.18 : car.rollAngle;
        sim.events.push({ type: 'hydraulics', x: car.x, z: car.z, intensity: 1 });
      }
    }
  }
  const last = c.notes.at(-1)!.at;
  // The other car plays a steady, beatable set.
  c.rival = Math.round(Math.min(1, Math.max(0, c.time - 2.4) / (last - 2.4)) * 3300);
  if (c.time > last + 1.2) {
    const won = c.score >= c.rival,
      prize = won ? 12000 : 1500;
    sim.cashKzt += prize;
    sim.score += prize;
    sim.stats.respect = Math.min(100, sim.stats.respect + (won ? 6 : 1));
    if (won) sim.sideJobsCompleted++;
    sim.stuntBanner = {
      title: won ? 'CONTEST WON' : 'SECOND PLACE',
      rewardKzt: prize,
      note: won ? '+6 RESPECT' : '+1 RESPECT',
      remainingSec: 4,
    };
    sim.events.push({ type: 'stunt_bonus', x: car.x, z: car.z, intensity: 1 });
    sim.street.contest = null;
    return false;
  }
  return true;
}
