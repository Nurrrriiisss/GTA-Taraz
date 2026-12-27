import { MathUtils, Vector3 } from 'three';
import { surfaceAt } from '../terrain';
import type { Actor } from './actor';
import { sample } from './clip';
import { DUCK, RISE_BACK, RISE_FRONT } from './social';
import { pointsOf, POINTS, Ragdoll } from './ragdoll';
import { draw } from './sheet';
import { Frame, Pose } from './skeleton';
import { pushOut, type Solid } from './solids';

const clamp = MathUtils.clamp;
/** Seconds it takes to get up again. */
export const RISE = 1.12;
/** What a body braces for while it falls: the arms come up. */
const brace: Vector3[] = pointsOf(new Frame().solve(draw(DUCK, new Pose(), new Frame())));
const HIGH = new Set([...POINTS.SHOULDER, POINTS.NECK, POINTS.SKULL, POINTS.CHEST, ...POINTS.ELBOW]);
const _d = new Vector3();
/** Radians per second. */
const FASTEST = 34;

export interface Push {
  /** Speed of the whole body, metres per second. */
  vx: number;
  vy: number;
  vz: number;
  /** Something hit the legs away and the trunk rolls over them. */
  thrown: boolean;
  /** A blow to the upper body: direction it goes to, how hard, and how much of it is a twist. */
  dx?: number;
  dz?: number;
  hard?: number;
  low?: number;
  twist?: number;
  spin?: number;
  dead?: boolean;
}

/** From losing one's footing to standing again: physics on the way down, a clip on the way up. */
export class Fall {
  readonly doll = new Ragdoll();
  faceUp = true;
  private dead = false;
  /** Still to be moved, for example out of the door of a car. */
  private slip = new Vector3();
  private slipTime = 0;

  /** Let go of the figure as it stands, sits or runs. */
  start(a: Actor, f: Push) {
    const { doll } = this,
      b = a.body,
      k = 1 / a.scale,
      s = Math.sin(b.yaw),
      c = Math.cos(b.yaw),
      joints = pointsOf(a.frame);
    // The joints of the last picture, in the world. The figure's own size is taken out.
    for (const j of joints) j.set(b.x * k + j.x * c + j.z * s, a.y * k + j.y, b.z * k - j.x * s + j.z * c);
    const middle = joints[POINTS.WAIST],
      speed = Math.hypot(f.vx, f.vz) || 1,
      spin = f.spin ?? 0,
      floor = surfaceAt(middle.x / k, middle.z / k) * k;
    doll.gravity = f.thrown ? 21 : 13.5;
    doll.start(joints, (i, at) => {
      if (f.thrown) {
        const low = clamp((0.95 - (at.y - floor)) / 0.95, -0.8, 1);
        _d.set((f.vx / speed) * (speed + low * 4.5), f.vy + low * 0.8, (f.vz / speed) * (speed + low * 4.5));
      } else {
        const high = HIGH.has(i),
          push = high ? (f.hard ?? 0) : (f.low ?? 0.35),
          twist = (f.twist ?? 0) * (high ? 1 : 0.1);
        _d.set(f.vx + (f.dx ?? 0) * push + (f.dz ?? 0) * twist, f.vy + (high ? 0.35 : 0), f.vz + (f.dz ?? 0) * push - (f.dx ?? 0) * twist);
      }
      return _d.set(_d.x - spin * (at.z - middle.z), _d.y, _d.z + spin * (at.x - middle.x)).multiplyScalar(k);
    }, a.frame);
    doll.goal = brace;
    this.dead = !!f.dead;
    this.slipTime = 0;
    this.shown = false;
  }
  /** Carry the falling body to another place within a moment. */
  carry(x: number, z: number, seconds: number) {
    this.slip.set(x, 0, z);
    this.slipTime = seconds;
  }
  /**
   * One frame of falling and lying. `x, z` is where the game has the person, `flying` whether it
   * still moves them. The root of the actor goes along, so it is culled where it is seen.
   */
  update(a: Actor, x: number, z: number, flying: boolean, loose: boolean, dt: number, solids: readonly Solid[] = []) {
    const { doll } = this,
      k = a.scale;
    if (this.slipTime > 0) {
      const u = Math.min(1, dt / this.slipTime);
      doll.shift(_d.copy(this.slip).multiplyScalar(u / k));
      this.slip.multiplyScalar(1 - u);
      this.slipTime -= dt;
    }
    doll.tone = this.dead || doll.age > 1.4 ? 0 : 0.022 * Math.max(0.15, 1 - doll.age * 1.6);
    doll.update(dt, (px, pz) => surfaceAt(px * k, pz * k) / k, {
      x: x / k,
      z: z / k,
      strength: this.slipTime > 0 ? 0 : flying ? 0.03 : loose ? 0.012 : 0,
    }, solids.length && this.slipTime <= 0 ? (p, old, r, step) => pushOut(p, old, r, solids, step, k) : undefined);
    const m = doll.middle;
    a.place(m.x * k, surfaceAt(m.x * k, m.z * k), m.z * k, a.body.yaw);
    const b = a.body;
    doll.read(a.limp, a.frame, b.x / k, a.y / k, b.z / k, b.yaw);
    // Loose limbs are fast, but not faster than an eye can follow.
    const most = FASTEST * dt;
    a.limp.q.forEach((q, i) => {
      if (this.shown && i > 0) {
        const turn = this.last.q[i].angleTo(q);
        if (turn > most) q.copy(this.last.q[i].slerp(q, most / turn));
      }
      this.last.q[i].copy(q);
    });
    this.shown = true;
  }
  private last = new Pose();
  private shown = false;
  /** Turn the origin of the figure so that getting up starts where and how the body lies. */
  findFeet(a: Actor) {
    const { doll } = this,
      k = a.scale,
      m = doll.middle;
    this.faceUp = doll.supine;
    const head = doll.heading,
      yaw = this.faceUp ? head + Math.PI : head,
      // The hips lie this far behind the place where the feet will stand.
      back = this.faceUp ? -0.4 : -0.2,
      x = (m.x - Math.sin(yaw) * back) * k,
      z = (m.z - Math.cos(yaw) * back) * k;
    a.place(x, surfaceAt(x, z), z, Math.atan2(Math.sin(yaw), Math.cos(yaw)));
  }
  rise(a: Actor, t: number) {
    const c = this.faceUp ? RISE_BACK : RISE_FRONT;
    sample(c, (t / RISE) * c.length, a.row);
  }
}
