import { Matrix4, Quaternion, Vector3 } from 'three';
import { reach } from './ik';
import { ARM, at, FOOT, FORE, FOREARM, Frame, HAND, LEG, OFFSET, OUT, Pose, REST, SHANK, SHIN, SIDES, THIGH, TOE, UPPER_ARM, type Side } from './skeleton';
import type { Ground } from './stride';

// A body without control. Sixteen points hold it together: bones keep their length, joints only
// bend the way they can, the ground stops and slows every point. It starts with the pose and the
// speed of the animation and hands a pose back in every frame, so both can take turns.

const HIP = [0, 1],
  SHOULDER = [2, 3],
  KNEE = [4, 5],
  ANKLE_ = [6, 7],
  ELBOW = [8, 9],
  WRIST = [10, 11],
  NECK = 12,
  SKULL = 13,
  WAIST = 14,
  CHEST = 15,
  COUNT = 16;
/** Thickness of the body around each point, metres. */
const THICK = [0.11, 0.11, 0.09, 0.09, 0.075, 0.075, 0.07, 0.07, 0.055, 0.055, 0.045, 0.045, 0.08, 0.12, 0.13, 0.14];
/** Share of the weight. */
const HEAVY = [3, 3, 2.4, 2.4, 1.6, 1.6, 1, 1, 0.9, 0.9, 0.6, 0.6, 1.8, 1.7, 4, 4];

interface Link {
  a: number;
  b: number;
  length: number;
  /** 1 rigid, less gives way. */
  stiff: number;
  /** Only pushes apart. */
  least?: boolean;
}
const rest = (i: number): Vector3 => {
  if (i < 2) return REST[LEG[i]];
  if (i < 4) return REST[ARM[i - 2]];
  if (i < 6) return REST[SHIN[i - 4]];
  if (i < 8) return REST[FOOT[i - 6]];
  if (i < 10) return REST[FORE[i - 8]];
  if (i < 12) return REST[HAND[i - 10]];
  return [new Vector3(0, 1.45, -0.01), new Vector3(0, 1.66, 0.01), new Vector3(0, 1.02, -0.02), new Vector3(0, 1.22, -0.02)][i - 12];
};
const links: Link[] = [];
const tie = (a: number, b: number, stiff = 1) => links.push({ a, b, length: rest(a).distanceTo(rest(b)), stiff });
const apart = (a: number, b: number, length: number) => links.push({ a, b, length, stiff: 0.6, least: true });
// Pelvis and rib cage are firm blocks, the waist between them bends.
tie(HIP[0], HIP[1]);
tie(SHOULDER[0], SHOULDER[1]);
for (const s of SIDES) {
  tie(HIP[s], WAIST);
  tie(SHOULDER[s], NECK);
  tie(SHOULDER[s], CHEST);
  tie(WAIST, SHOULDER[s], 0.5);
  tie(HIP[s], CHEST, 0.35);
  tie(HIP[s], SHOULDER[s], 0.12);
  tie(HIP[s], KNEE[s]);
  tie(KNEE[s], ANKLE_[s]);
  tie(SHOULDER[s], ELBOW[s]);
  tie(ELBOW[s], WRIST[s]);
  tie(SHOULDER[s], SKULL, 0.16);
}
tie(WAIST, CHEST);
tie(CHEST, NECK);
tie(NECK, SKULL);
tie(CHEST, SKULL, 0.12);
// Limbs do not fold flat and do not pass through the body.
for (const s of SIDES) {
  apart(HIP[s], ANKLE_[s], 0.3);
  apart(SHOULDER[s], WRIST[s], 0.2);
  apart(KNEE[s], CHEST, 0.34);
  apart(WRIST[s], WAIST, 0.2);
  apart(WRIST[s], CHEST, 0.2);
  apart(ELBOW[s], WAIST, 0.2);
  apart(WRIST[s], SKULL, 0.17);
  apart(WRIST[s], HIP[s], 0.13);
}
apart(KNEE[0], KNEE[1], 0.16);
apart(ANKLE_[0], ANKLE_[1], 0.13);
apart(SKULL, WAIST, 0.42);

type Block = (p: Vector3, old: Vector3, thick: number, step: number) => void;
const STEP = 1 / 120;
const _d = new Vector3(),
  _x = new Vector3(),
  _y = new Vector3(),
  _z = new Vector3(),
  _m = new Matrix4(),
  _q = new Quaternion(),
  _r = new Quaternion(),
  _pole = new Vector3();

export class Ragdoll {
  readonly p = Array.from({ length: COUNT }, () => new Vector3());
  private old = Array.from({ length: COUNT }, () => new Vector3());
  private touching = new Uint8Array(COUNT);
  /** Where elbows and knees point, seen from chest and hips. A straight limb keeps its last direction. */
  private bends = [new Vector3(0, 0, -1), new Vector3(0, 0, -1), new Vector3(0, 0, 1), new Vector3(0, 0, 1)];
  private left = 0;
  private quiet = 0;
  /** Seconds since the fall began. */
  age = 0;
  /** At rest: nothing has to be worked out any more. */
  asleep = false;
  /** Metres per second squared. The game throws people with 21, a plain fall looks better slower. */
  gravity = 21;
  /** Pull of the muscles towards `goal`, 0 to 1 per step. A dead body has none. */
  tone = 0;
  goal: Vector3[] | null = null;

  /**
   * Let go of a figure. `frame` holds its joints seen from the root, `root` moves them into the
   * world, `before` is the same one frame earlier. The kick is given per point.
   */
  start(joints: Vector3[], speed: (i: number, at: Vector3) => Vector3, frame?: Frame, dt = STEP) {
    joints.forEach((j, i) => {
      this.p[i].copy(j);
      this.old[i].copy(j).addScaledVector(speed(i, j), -dt);
    });
    if (frame)
      for (const s of SIDES) {
        // Knees point forward and elbows back, seen from their own bone.
        this.bends[s].set(0, 0, -1).applyQuaternion(frame.rot[ARM[s]]).applyQuaternion(_q.copy(frame.rot[at.chest]).invert());
        this.bends[s + 2].set(0, 0, 1).applyQuaternion(frame.rot[LEG[s]]).applyQuaternion(_q.copy(frame.rot[at.hips]).invert());
      }
    this.touching.fill(0);
    this.left = this.age = this.quiet = 0;
    this.asleep = false;
  }
  /** Move everything without giving it any speed. */
  shift(by: Vector3) {
    for (let i = 0; i < COUNT; i++) {
      this.p[i].add(by);
      this.old[i].add(by);
    }
  }
  get middle() {
    return this.p[WAIST];
  }
  /** Face up or face down? */
  get supine() {
    this.pelvis(_x, _y, _z);
    return _z.y > 0;
  }
  /** Direction from the feet to the head, seen from above. */
  get heading() {
    _d.subVectors(this.p[NECK], this.p[HIP[0]]).add(this.p[NECK]).sub(this.p[HIP[1]]);
    return Math.atan2(_d.x, _d.z);
  }
  /** Average speed of the points, metres per second. */
  get speed() {
    let sum = 0;
    for (let i = 0; i < COUNT; i++) sum += this.p[i].distanceTo(this.old[i]);
    return sum / COUNT / STEP;
  }

  /** `block` keeps a point of a given thickness out of walls and cars. */
  update(dt: number, ground: Ground, pull?: { x: number; z: number; strength: number }, block?: Block) {
    this.age += dt;
    if (this.asleep) return;
    this.left = Math.min(this.left + dt, 0.1);
    while (this.left >= STEP) {
      this.left -= STEP;
      this.step(ground, pull);
      if (block) for (let i = 0; i < COUNT; i++) block(this.p[i], this.old[i], THICK[i], STEP);
    }
    this.quiet = this.speed < 0.12 && this.age > 0.4 ? this.quiet + dt : 0;
    if (this.quiet > 0.5) this.asleep = true;
  }

  private step(ground: Ground, pull?: { x: number; z: number; strength: number }) {
    const { p, old, touching } = this;
    let shiftX = 0,
      shiftZ = 0;
    if (pull) {
      // Stay with the place the game thinks the person is at.
      shiftX = (pull.x - p[WAIST].x) * pull.strength;
      shiftZ = (pull.z - p[WAIST].z) * pull.strength;
    }
    for (let i = 0; i < COUNT; i++) {
      const a = p[i],
        o = old[i],
        slow = touching[i] ? 0.86 : 0.9985;
      const vx = (a.x - o.x) * slow,
        vy = (a.y - o.y) * (touching[i] ? 0.94 : 0.9985),
        vz = (a.z - o.z) * slow;
      o.copy(a);
      a.x += vx + shiftX;
      a.y += vy - this.gravity * STEP * STEP;
      a.z += vz + shiftZ;
      o.x += shiftX;
      o.z += shiftZ;
    }
    if (this.tone > 0 && this.goal) this.tense(this.goal, this.tone);
    for (let k = 0; k < 7; k++) {
      for (const l of links) {
        const a = p[l.a],
          b = p[l.b];
        _d.subVectors(b, a);
        const d = _d.length() || 1e-6;
        if (l.least && d >= l.length) continue;
        const wa = 1 / HEAVY[l.a],
          wb = 1 / HEAVY[l.b],
          move = ((d - l.length) / d / (wa + wb)) * l.stiff;
        a.addScaledVector(_d, move * wa);
        b.addScaledVector(_d, -move * wb);
      }
      this.hinges();
      for (let i = 0; i < COUNT; i++) {
        const floor = ground(p[i].x, p[i].z) + THICK[i];
        const hit = p[i].y < floor;
        if (hit) p[i].y = floor;
        if (k === 0) touching[i] = hit ? 1 : 0;
        else if (hit) touching[i] = 1;
      }
    }
  }
  /** Knees stay in front of the leg, elbows behind the arm. */
  private hinges() {
    const { p } = this;
    this.pelvis(_x, _y, _z);
    for (const s of SIDES) this.bendTo(HIP[s], KNEE[s], ANKLE_[s], _z, 0.012);
    _x.subVectors(p[SHOULDER[1]], p[SHOULDER[0]]);
    _y.subVectors(p[NECK], p[CHEST]);
    _z.crossVectors(_x, _y).normalize().negate();
    for (const s of SIDES) this.bendTo(SHOULDER[s], ELBOW[s], WRIST[s], _z, 0.008);
  }
  private bendTo(a: number, joint: number, b: number, front: Vector3, least: number) {
    const { p } = this;
    _d.addVectors(p[a], p[b]).multiplyScalar(-0.5).add(p[joint]);
    // Only what is square to the limb counts.
    _y.subVectors(p[b], p[a]).normalize();
    const along = front.dot(_y),
      off = _d.dot(front) - _d.dot(_y) * along,
      square = 1 - along * along;
    if (square < 0.2 || off >= least) return;
    const push = (least - off) * 0.5;
    p[joint].addScaledVector(front, push * 0.5);
    p[a].addScaledVector(front, -push * 0.22);
    p[b].addScaledVector(front, -push * 0.28);
  }
  /** Pull every point towards a pose that hangs on the pelvis. */
  private tense(goal: Vector3[], k: number) {
    this.pelvis(_x, _y, _z);
    _q.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
    const { p } = this,
      base = goal[WAIST];
    for (let i = 0; i < COUNT; i++) {
      if (i === WAIST) continue;
      _d.subVectors(goal[i], base).applyQuaternion(_q).add(p[WAIST]).sub(p[i]);
      p[i].addScaledVector(_d, k);
    }
  }
  /** Axes of the pelvis: to the left, up the spine, out of the belly. */
  private pelvis(x: Vector3, y: Vector3, z: Vector3) {
    const { p } = this;
    x.subVectors(p[HIP[1]], p[HIP[0]]).normalize();
    y.copy(p[WAIST]).addScaledVector(p[HIP[0]], -0.5).addScaledVector(p[HIP[1]], -0.5);
    y.addScaledVector(x, -y.dot(x)).normalize();
    z.crossVectors(x, y);
  }

  /** Read the pose, seen from a root at `x, y, z` turned by `yaw`. */
  read(pose: Pose, frame: Frame, x: number, y: number, z: number, yaw: number) {
    const { p } = this;
    _back.setFromAxisAngle(UP, -yaw);
    const see = (i: number, out: Vector3) => out.set(p[i].x - x, p[i].y - y, p[i].z - z).applyQuaternion(_back);
    for (let i = 0; i < COUNT; i++) see(i, _seen[i]);
    // Pelvis
    _x.subVectors(_seen[HIP[1]], _seen[HIP[0]]).normalize();
    _mid.addVectors(_seen[HIP[0]], _seen[HIP[1]]).multiplyScalar(0.5);
    _y.subVectors(_seen[WAIST], _mid);
    _y.addScaledVector(_x, -_y.dot(_x)).normalize();
    _z.crossVectors(_x, _y);
    const hips = pose.q[at.hips].setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
    // The hip joints lie below the middle of the pelvis.
    _d.copy(OFFSET[at.legR]).setX(0).applyQuaternion(hips);
    pose.hips.subVectors(_mid, _d).sub(OFFSET[at.hips]);
    // Rib cage; the waist takes half of the difference.
    _x.subVectors(_seen[SHOULDER[1]], _seen[SHOULDER[0]]).normalize();
    _y.subVectors(_seen[NECK], _seen[WAIST]);
    _y.addScaledVector(_x, -_y.dot(_x)).normalize();
    _z.crossVectors(_x, _y);
    _q.setFromRotationMatrix(_m.makeBasis(_x, _y, _z)).premultiply(_r.copy(hips).invert());
    pose.q[at.spine].identity().slerp(_q, 0.5);
    pose.q[at.chest].copy(pose.q[at.spine]).invert().multiply(_q);
    for (const i of [at.claviR, at.claviL, at.gripR, at.gripL, at.handR, at.handL, at.toeR, at.toeL]) pose.q[i].identity();
    pose.q[at.neck].identity();
    pose.q[at.head].identity();
    frame.solve(pose, 0, 5);
    // Head: along the line from neck to skull.
    _d.subVectors(_seen[SKULL], _seen[NECK]).applyQuaternion(_r.copy(frame.rot[at.chest]).invert()).normalize();
    _q.setFromUnitVectors(UP, _d);
    pose.q[at.neck].identity().slerp(_q, 0.45);
    pose.q[at.head].copy(pose.q[at.neck]).invert().multiply(_q);
    frame.solve(pose, at.neck, at.head + 1);
    for (const s of SIDES) {
      this.limb(pose, frame, s, SHOULDER[s], ELBOW[s], WRIST[s], ARM[s], UPPER_ARM, FOREARM, 1);
      this.limb(pose, frame, s, HIP[s], KNEE[s], ANKLE_[s], LEG[s], THIGH, SHANK, -1);
      // Hands half closed, feet hanging.
      pose.q[at.gripR + (s ? 5 : 0)].setFromAxisAngle(FORWARD, -OUT[s] * 0.7);
      frame.solve(pose, SHIN[s], FOOT[s]);
      const down = frame.rot[SHIN[s]];
      _d.set(0, -1, 0).applyQuaternion(down);
      pose.q[FOOT[s]].setFromAxisAngle(LEFT, 0.35 + 0.5 * Math.min(1, Math.hypot(_d.x, _d.z)));
      pose.q[TOE[s]].identity();
    }
    frame.solve(pose);
  }
  private limb(pose: Pose, frame: Frame, side: Side, a: number, joint: number, b: number, bone: number, l0: number, l1: number, closes: 1 | -1) {
    frame.solve(pose, bone - 1 === at.claviR || bone - 1 === at.claviL ? bone - 1 : bone, bone + 1);
    // Follow the drawn joint, so the limb stays attached to the body.
    const from = frame.pos[bone];
    _d.subVectors(_seen[b], _seen[a]).add(from);
    _pole.subVectors(_seen[joint], _seen[a]);
    _y.subVectors(_seen[b], _seen[a]).normalize();
    _pole.addScaledVector(_y, -_pole.dot(_y));
    const last = this.bends[closes > 0 ? side : side + 2],
      trunk = frame.rot[closes > 0 ? at.chest : at.hips];
    _z.copy(last).applyQuaternion(trunk);
    _z.addScaledVector(_y, -_z.dot(_y));
    if (_z.lengthSq() > 1e-4) _pole.addScaledVector(_z.normalize(), 0.07);
    if (_pole.lengthSq() < 1e-6) _pole.set(0, 0, -closes).applyQuaternion(trunk);
    last.copy(_pole).normalize().applyQuaternion(_r.copy(trunk).invert());
    const bend = reach(from, _d, l0, l1, _pole, closes, _q);
    pose.q[bone].copy(_q).premultiply(_r.copy(frame.rot[bone === LEG[0] || bone === LEG[1] ? at.hips : bone - 1]).invert());
    pose.q[bone + 1].setFromAxisAngle(LEFT, closes > 0 ? -bend : bend);
  }
}
const UP = new Vector3(0, 1, 0),
  LEFT = new Vector3(1, 0, 0),
  FORWARD = new Vector3(0, 0, 1);
const _back = new Quaternion(),
  _mid = new Vector3(),
  _seen = Array.from({ length: COUNT }, () => new Vector3());

/** The points of a pose, seen from the root. */
export function pointsOf(frame: Frame): Vector3[] {
  const mix = (a: number, b: number, up: number, fwd: number) =>
    frame.pos[a].clone().add(_d.set(0, up, fwd).applyQuaternion(frame.rot[b]));
  return Array.from({ length: COUNT }, (_, i) => {
    if (i < 2) return frame.pos[LEG[i]].clone();
    if (i < 4) return frame.pos[ARM[i - 2]].clone();
    if (i < 6) return frame.pos[SHIN[i - 4]].clone();
    if (i < 8) return frame.pos[FOOT[i - 6]].clone();
    if (i < 10) return frame.pos[FORE[i - 8]].clone();
    if (i < 12) return frame.pos[HAND[i - 10]].clone();
    if (i === NECK) return frame.pos[at.neck].clone();
    if (i === SKULL) return mix(at.head, at.head, 0.13, 0.01);
    if (i === WAIST) return mix(at.spine, at.spine, 0.02, -0.02);
    return mix(at.chest, at.chest, 0.03, -0.015);
  });
}
export const POINTS = { HIP, SHOULDER, KNEE, ANKLE: ANKLE_, ELBOW, WRIST, NECK, SKULL, WAIST, CHEST };
