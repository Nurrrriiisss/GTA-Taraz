import type { Clip } from './clip';
import { sample } from './clip';
import { NEUTRAL, REST_LEFT, REST_RIGHT, WAITS } from './poses';
import { Spring } from './settle';
import { blend, C, LIMBS, M, row, TORSO, type Row } from './sheet';
import { SIDES } from './skeleton';

/** A tiny random generator, so every person has their own rhythm and tests repeat. */
export function dice(seed: number) {
  let n = (Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) >>> 0) + 1;
  return () => {
    n = (Math.imul(n, 48271) + 11) >>> 0;
    n ^= n >>> 13;
    return (n >>> 0) / 4294967296;
  };
}

/** Standing around: breathing, shifting the weight, and small things to do now and then. */
export class Idle {
  /** 0 fresh, 1 out of breath. */
  tired = 0;
  private roll: () => number;
  private side = new Spring(0, 0.24);
  private goal = 0;
  private shiftIn: number;
  private lungs: number;
  private sway: number;
  private act: Clip | null = null;
  private since = 0;
  private actIn: number;
  private last = -1;
  private rowA = row();
  /** What there is to do, and the pause between two of them in seconds. */
  acts: readonly Clip[] = WAITS;
  pause = [5, 9];
  constructor(seed: number) {
    this.roll = dice(seed);
    this.goal = this.roll() < 0.5 ? 0 : 1;
    this.side.set(this.goal);
    this.shiftIn = 2 + this.roll() * 5;
    this.actIn = 3 + this.roll() * 11;
    this.lungs = this.roll() * 6;
    this.sway = this.roll() * 50;
  }
  /** Name of the small action that is running, for tests. */
  get doing() {
    return this.act?.name ?? '';
  }
  /** Drop what the hands are doing, for example to walk off. */
  stop() {
    this.act = null;
    this.actIn = this.pause[0] + this.roll() * this.pause[1];
  }
  /** Switch to another set of small acts, for example when a talk begins. */
  use(acts: readonly Clip[], least: number, more: number) {
    if (this.acts === acts) return;
    this.acts = acts;
    this.pause = [least, more];
    this.actIn = Math.min(this.actIn, least + this.roll() * more);
    this.last = -1;
  }
  /** Write the standing pose. `still` 0 to 1 says how much the figure really stands. */
  draw(out: Row, dt: number, still: number, busy = false): Row {
    this.sway += dt;
    if (still > 0.9) {
      this.shiftIn -= dt;
      if (this.shiftIn <= 0) {
        this.goal = 1 - this.goal;
        this.shiftIn = 3.5 + this.roll() * 6;
      }
      if (!busy && !this.act && (this.actIn -= dt) <= 0) {
        let i = Math.floor(this.roll() * this.acts.length) % this.acts.length;
        if (i === this.last) i = (i + 1) % this.acts.length;
        this.last = i;
        this.act = this.acts[i];
        this.since = 0;
      }
    }
    if (this.act && (busy || still < 0.5)) this.stop();
    const w = this.side.to(this.goal, dt);
    out.set(NEUTRAL);
    blend(out, REST_RIGHT, 1 - w);
    blend(out, REST_LEFT, w);
    // The middle of a shift passes over both feet.
    out[C.y] -= 0.008 * Math.sin(Math.PI * w);
    // Nobody stands like a statue.
    out[C.x] += 0.0045 * Math.sin(this.sway * 0.9);
    out[C.headYaw] += 2.2 * Math.sin(this.sway * 0.31) + 1.2 * Math.sin(this.sway * 0.77);
    out[C.headPitch] += 1.1 * Math.sin(this.sway * 0.43);
    out[C.chestLean] += 0.5 * Math.sin(this.sway * 0.37);
    if (this.act) {
      this.since += dt;
      const { length } = this.act,
        t = this.since;
      sample(this.act, t, this.rowA);
      const edge = Math.min(1, t / 0.3, (length - t) / 0.3);
      blend(out, this.rowA, Math.max(0, edge) * Math.max(0, edge) * (3 - 2 * Math.max(0, edge)), TORSO);
      if (t >= length) this.stop();
    }
    return out;
  }
  /** Lift the chest and the shoulders with every breath. Goes over any pose. */
  breathe(r: Row, dt: number, effort: number) {
    this.tired += (effort > 0.5 ? 0.12 : -0.09) * dt;
    this.tired = Math.max(0, Math.min(1, this.tired));
    const k = this.tired;
    this.lungs += dt * (1.45 + 2.9 * k);
    // In quickly, out slowly.
    const s = Math.sin(this.lungs - 0.35 * Math.sin(this.lungs)),
      deep = 1 + 1.7 * k;
    r[C.chestPitch] -= 1.25 * s * deep;
    r[C.spinePitch] += 0.45 * s * deep;
    r[C.neckPitch] += 0.5 * s * deep;
    r[C.y] += 0.0016 * s * deep;
    for (const side of SIDES) {
      r[LIMBS[side] + M.lift] += 1.3 * s * deep;
      r[LIMBS[side] + M.armOut] += 0.6 * s * deep;
    }
  }
}
