import { Quaternion, Vector3 } from 'three';
import { BONE_COUNT, type Pose } from './skeleton';

// Springs that give the same result at any frame rate, and the blending of everything built on them.
// When a figure changes from one action to another, the new action takes over at once. What is left
// of the old pose, and the speed it had, fades out on a spring. Nothing ever snaps, however often
// or early an action is interrupted, and only one action has to be worked out at a time.

const LN = 0.69314718056;
/** A blend of so many seconds is 95 % done at its end when its spring has this half-life. */
export const halfLife = (seconds: number) => Math.max(1e-4, seconds * 0.2925);

/** One number on a spring towards a goal, without overshoot. */
export class Spring {
  v = 0;
  constructor(
    public x = 0,
    public half = 0.08
  ) {}
  to(goal: number, dt: number, half = this.half) {
    const y = (2 * LN) / half,
      j0 = this.x - goal,
      j1 = this.v + j0 * y,
      e = Math.exp(-y * dt);
    this.x = e * (j0 + j1 * dt) + goal;
    this.v = e * (this.v - j1 * y * dt);
    return this.x;
  }
  set(x: number) {
    this.x = x;
    this.v = 0;
    return x;
  }
}
/** The same for an angle: always takes the short way round. */
export class Turning extends Spring {
  to(goal: number, dt: number, half = this.half) {
    const near = this.x + Math.atan2(Math.sin(goal - this.x), Math.cos(goal - this.x));
    super.to(near, dt, half);
    if (Math.abs(this.x) > 12) this.x = Math.atan2(Math.sin(this.x), Math.cos(this.x));
    return this.x;
  }
}
/** A weight on a loose spring: it gives way, swings back and comes to rest. */
export class Bounce {
  x = 0;
  v = 0;
  to(goal: number, dt: number, stiff: number, damp: number) {
    // Small steps keep it steady at low frame rates.
    const n = Math.max(1, Math.ceil(dt / 0.008)),
      h = dt / n;
    for (let i = 0; i < n; i++) {
      this.v += ((goal - this.x) * stiff - this.v * damp) * h;
      this.x += this.v * h;
    }
    return this.x;
  }
}

function fade(x: Vector3, v: Vector3, half: number, dt: number) {
  const y = (2 * LN) / half,
    e = Math.exp(-y * dt);
  const j = (a: number, b: number) => b + a * y;
  const jx = j(x.x, v.x),
    jy = j(x.y, v.y),
    jz = j(x.z, v.z);
  x.set(e * (x.x + jx * dt), e * (x.y + jy * dt), e * (x.z + jz * dt));
  v.set(e * (v.x - jx * y * dt), e * (v.y - jy * y * dt), e * (v.z - jz * y * dt));
}
/** Rotation as an axis times an angle in radians, the short way round. */
export function toVector(q: Quaternion, out: Vector3) {
  const flip = q.w < 0 ? -1 : 1,
    s = Math.hypot(q.x, q.y, q.z);
  if (s < 1e-7) return out.set(2 * q.x * flip, 2 * q.y * flip, 2 * q.z * flip);
  const k = (2 * Math.atan2(s, q.w * flip) * flip) / s;
  return out.set(q.x * k, q.y * k, q.z * k);
}
export function fromVector(v: Vector3, out: Quaternion) {
  const a = v.length();
  if (a < 1e-7) return out.set(v.x / 2, v.y / 2, v.z / 2, 1).normalize();
  const s = Math.sin(a / 2) / a;
  return out.set(v.x * s, v.y * s, v.z * s, Math.cos(a / 2));
}

const _q = new Quaternion();
/** Keeps what is left of earlier poses and fades it out. */
export class Settle {
  private rest = Array.from({ length: BONE_COUNT }, () => ({ x: new Vector3(), v: new Vector3(), half: 0.05, live: false }));
  private hips = { x: new Vector3(), v: new Vector3(), half: 0.05, live: false };
  private before: Quaternion[] = Array.from({ length: BONE_COUNT }, () => new Quaternion());
  private earlier: Quaternion[] = Array.from({ length: BONE_COUNT }, () => new Quaternion());
  private hipsBefore = new Vector3();
  private hipsEarlier = new Vector3();
  private lastDt = 1 / 60;
  private known = 0;

  /** Forget the past: the next pose is taken as it is. */
  cut() {
    this.known = 0;
    for (const r of this.rest) r.live = false;
    this.hips.live = false;
  }
  /** The action has changed to `pose`. Start from the last picture, for all bones or some. */
  change(pose: Pose, seconds: number, mask?: readonly boolean[]) {
    if (!this.known) return;
    const half = halfLife(seconds),
      dt = Math.max(1e-3, this.lastDt);
    for (let i = 0; i < BONE_COUNT; i++) {
      if (mask && !mask[i]) continue;
      const r = this.rest[i];
      // Carry on with some of the speed the joint had.
      if (this.known > 1) {
        toVector(_q.copy(this.earlier[i]).invert().premultiply(this.before[i]), r.v).multiplyScalar(0.7 / dt);
        r.v.clampLength(0, 14);
      } else r.v.set(0, 0, 0);
      toVector(_q.copy(pose.q[i]).invert().premultiply(this.before[i]), r.x);
      r.half = half;
      r.live = true;
    }
    if (mask && !mask[0]) return;
    this.hips.x.subVectors(this.hipsBefore, pose.hips);
    if (this.known > 1) this.hips.v.subVectors(this.hipsBefore, this.hipsEarlier).multiplyScalar(0.7 / dt).clampLength(0, 3);
    else this.hips.v.set(0, 0, 0);
    this.hips.half = half;
    this.hips.live = true;
  }
  /** Add what is left of the past to a pose. */
  apply(pose: Pose, dt: number) {
    for (let i = 0; i < BONE_COUNT; i++) {
      const r = this.rest[i];
      if (r.live) {
        fade(r.x, r.v, r.half, dt);
        if (r.x.lengthSq() < 1e-7 && r.v.lengthSq() < 1e-5) r.live = false;
        else pose.q[i].premultiply(fromVector(r.x, _q));
      }
    }
    if (this.hips.live) {
      fade(this.hips.x, this.hips.v, this.hips.half, dt);
      if (this.hips.x.lengthSq() < 1e-8 && this.hips.v.lengthSq() < 1e-6) this.hips.live = false;
      else pose.hips.add(this.hips.x);
    }
  }
  /** The figure got another origin: turn and move what is remembered of the hips along. */
  rebase(turn: Quaternion, move: (hips: Vector3) => void) {
    for (const q of [this.before[0], this.earlier[0]]) q.premultiply(turn);
    move(this.hipsBefore);
    move(this.hipsEarlier);
    // What is still fading turns along.
    for (const v of [this.rest[0].x, this.rest[0].v, this.hips.x, this.hips.v]) v.applyQuaternion(turn);
  }
  /**
   * The last word: whatever the poses, the ground and the hands ask for, no joint turns faster than
   * this. Returns whether something had to wait.
   */
  limit(pose: Pose, dt: number, most: number) {
    if (!this.known) return false;
    let late = false;
    for (let i = 1; i < BONE_COUNT; i++) {
      const q = pose.q[i],
        turn = this.before[i].angleTo(q);
      if (turn <= most * dt) continue;
      q.copy(_q.copy(this.before[i]).slerp(q, (most * dt) / turn));
      late = true;
    }
    return late;
  }
  /** Keep the finished picture, feet and all. The next change starts from it. */
  remember(pose: Pose, dt: number) {
    for (let i = 0; i < BONE_COUNT; i++) {
      this.earlier[i].copy(this.before[i]);
      this.before[i].copy(pose.q[i]);
    }
    this.hipsEarlier.copy(this.hipsBefore);
    this.hipsBefore.copy(pose.hips);
    this.lastDt = dt;
    this.known = Math.min(2, this.known + 1);
  }
}

/** A point that glides to a new place after a change, for hands and feet. */
export class Glide {
  private x = new Vector3();
  private v = new Vector3();
  private half = 0.05;
  private live = false;
  readonly last = new Vector3();
  private known = false;
  cut() {
    this.live = this.known = false;
  }
  change(to: Vector3, seconds: number) {
    if (!this.known) return;
    this.x.subVectors(this.last, to);
    this.v.set(0, 0, 0);
    this.half = halfLife(seconds);
    this.live = true;
  }
  apply(p: Vector3, dt: number) {
    if (this.live) {
      fade(this.x, this.v, this.half, dt);
      if (this.x.lengthSq() < 1e-7) this.live = false;
      else p.add(this.x);
    }
    this.last.copy(p);
    this.known = true;
    return p;
  }
  /** The point moved with something else: turned about the origin, then shifted. */
  carry(turn: Quaternion, by: Vector3) {
    this.last.applyQuaternion(turn).add(by);
    this.x.applyQuaternion(turn);
    this.v.applyQuaternion(turn);
  }
}

/** The same for a direction, given as a rotation. */
export class Swivel {
  private x = new Vector3();
  private v = new Vector3();
  private half = 0.05;
  /** Something of the old direction is left. */
  live = false;
  readonly last = new Quaternion();
  private known = false;
  private wait = 0;
  cut() {
    this.live = this.known = false;
    this.wait = 0;
  }
  /** Fade to whatever the next call of apply() brings. */
  change(seconds: number) {
    if (this.known) this.wait = seconds;
  }
  apply(q: Quaternion, dt: number) {
    if (this.wait) {
      toVector(_q.copy(q).invert().premultiply(this.last), this.x);
      this.v.set(0, 0, 0);
      this.half = halfLife(this.wait);
      this.live = true;
      this.wait = 0;
    }
    if (this.live) {
      fade(this.x, this.v, this.half, dt);
      if (this.x.lengthSq() < 1e-5) this.live = false;
      else q.premultiply(fromVector(this.x, _q));
    }
    return this.keep(q);
  }
  carry(turn: Quaternion) {
    this.last.premultiply(turn);
    this.x.applyQuaternion(turn);
    this.v.applyQuaternion(turn);
  }
  /** Remember a direction that something else has given. */
  keep(q: Quaternion) {
    this.last.copy(q);
    this.known = true;
    return q;
  }
}
