import { MathUtils, Quaternion, Vector3 } from 'three';
import { reach } from './ik';
import {
  ANKLE,
  ARM,
  at,
  BALL,
  CLAVI,
  FOOT,
  FORE,
  FOREARM,
  Frame,
  GRIP,
  HAND,
  HEEL,
  LEG,
  OUT,
  Pose,
  SHANK,
  SHIN,
  SIDES,
  type Side,
  THIGH,
  TOE,
  UPPER_ARM,
} from './skeleton';

// The exposure sheet: a pose as a row of plain numbers an animator can read. Angles are degrees,
// lengths metres. Rows are cheap to blend, so walks, clips and layers meet here. draw() turns the
// final row into joint rotations.

const CORE = [
  'x', 'y', 'z',
  'hipsPitch', 'hipsYaw', 'hipsLean',
  'spinePitch', 'spineYaw', 'spineLean',
  'chestPitch', 'chestYaw', 'chestLean',
  'neckPitch', 'neckYaw', 'neckLean',
  'headPitch', 'headYaw', 'headLean',
] as const;
const LIMB = [
  // Arm by angles
  'lift', 'push', 'armFlex', 'armOut', 'armTurn', 'elbow', 'palm', 'wristBend', 'wristTilt', 'grip',
  // or by the place of the wrist. `reach` 1 uses the place, 0 the angles.
  'reach', 'handOut', 'handUp', 'handFwd', 'handSpace', 'flare',
  // Leg by angles
  'legFlex', 'legOut', 'legTurn', 'knee', 'ankle', 'toe',
  // or by the place of the foot on the ground.
  'plant', 'footOut', 'footUp', 'footFwd', 'footTurn', 'footPitch', 'footRoll', 'kneeOut',
] as const;
type Core = (typeof CORE)[number];
type Limb = (typeof LIMB)[number];
const index = <K extends string>(names: readonly K[]) =>
  Object.fromEntries(names.map((n, i) => [n, i])) as Record<K, number>;
/** Columns of the trunk, and of one limb counted from LIMBS[side]. */
export const C: Record<Core, number> = index(CORE);
export const M: Record<Limb, number> = index(LIMB);
export const LIMBS = [CORE.length, CORE.length + LIMB.length] as const;
export const COLUMNS = CORE.length + LIMB.length * 2;

export type Row = Float64Array;
export const row = (): Row => new Float64Array(COLUMNS);

/** Forward, to the left, leaning left. */
type Turn = [pitch: number, yaw?: number, lean?: number];
export interface LimbLook {
  /** Shoulder blade: up, forward. */
  clavi?: [lift: number, push?: number];
  /** Forward, away from the body, turned outwards. */
  arm?: [flex: number, out?: number, turn?: number];
  elbow?: number;
  /** Turns the palm from the thigh to the ground. */
  palm?: number;
  wrist?: [bend: number, tilt?: number];
  /** 0 open hand, 1 fist. */
  grip?: number;
  /** Wrist seen from the chest joint, from the ground, or from the middle of the head: out, up, forward. */
  hand?: [number, number, number];
  touch?: [number, number, number];
  face?: [number, number, number];
  /** Like touch, but the hand then stays with the chest. For blows that must land straight ahead. */
  aim?: [number, number, number];
  /** Elbow: 0 points down, 90 out to the side. */
  flare?: number;
  leg?: [flex: number, out?: number, turn?: number];
  knee?: number;
  /** Toes up. */
  ankle?: number;
  toe?: number;
  /** Foot on the ground: out, forward, toes turned out, height, heel up. */
  foot?: [out: number, fwd: number, turn?: number, up?: number, pitch?: number];
  kneeOut?: number;
}
export interface Look {
  /** Hips against the rest pose: left, up, forward. */
  hips?: [number, number, number];
  tilt?: Turn;
  spine?: Turn;
  chest?: Turn;
  neck?: Turn;
  head?: Turn;
  R?: LimbLook;
  L?: LimbLook;
}
const trunk = [
  ['tilt', C.hipsPitch],
  ['spine', C.spinePitch],
  ['chest', C.chestPitch],
  ['neck', C.neckPitch],
  ['head', C.headPitch],
] as const;

const _trunk = new Pose(),
  _joints = new Frame(),
  _place = new Vector3(),
  _turn = new Quaternion();
/** Write the given parts of a look over a row. Everything else keeps its value. */
export function write(to: Row, look: Look): Row {
  if (look.hips) to.set(look.hips, C.x);
  for (const [name, c] of trunk) {
    const t = look[name];
    if (!t) continue;
    to[c] = t[0];
    to[c + 1] = t[1] ?? 0;
    to[c + 2] = t[2] ?? 0;
  }
  for (const side of SIDES) {
    const l = side ? look.L : look.R,
      o = LIMBS[side];
    if (!l) continue;
    const put = (m: number, v: number | undefined) => {
      if (v !== undefined) to[o + m] = v;
    };
    if (l.clavi) {
      put(M.lift, l.clavi[0]);
      put(M.push, l.clavi[1] ?? 0);
    }
    if (l.arm) {
      put(M.armFlex, l.arm[0]);
      put(M.armOut, l.arm[1] ?? 0);
      put(M.armTurn, l.arm[2] ?? 0);
      put(M.reach, 0);
    }
    put(M.elbow, l.elbow);
    put(M.palm, l.palm);
    if (l.wrist) {
      put(M.wristBend, l.wrist[0]);
      put(M.wristTilt, l.wrist[1] ?? 0);
    }
    put(M.grip, l.grip);
    const place = l.hand ?? l.touch ?? l.face;
    if (place) {
      to.set(place, o + M.handOut);
      put(M.reach, 1);
      put(M.handSpace, l.hand ? 0 : l.touch ? 1 : 2);
    }
    if (l.aim) {
      trunkOf(to, _trunk, _joints);
      _place.set(OUT[side] * l.aim[0], l.aim[1], l.aim[2]).sub(_joints.pos[at.chest]);
      _place.applyQuaternion(_turn.copy(_joints.rot[at.chest]).invert());
      to.set([OUT[side] * _place.x, _place.y, _place.z], o + M.handOut);
      put(M.reach, 1);
      put(M.handSpace, 0);
    }
    put(M.flare, l.flare);
    if (l.leg) {
      put(M.legFlex, l.leg[0]);
      put(M.legOut, l.leg[1] ?? 0);
      put(M.legTurn, l.leg[2] ?? 0);
      put(M.plant, 0);
    }
    put(M.knee, l.knee);
    put(M.ankle, l.ankle);
    put(M.toe, l.toe);
    if (l.foot) {
      put(M.footOut, l.foot[0]);
      put(M.footFwd, l.foot[1]);
      put(M.footTurn, l.foot[2] ?? 0);
      put(M.footUp, l.foot[3] ?? 0);
      put(M.footPitch, l.foot[4] ?? 0);
      put(M.plant, 1);
    }
    put(M.kneeOut, l.kneeOut);
  }
  return to;
}
const mirrored = new Set<number>([C.x]);
for (const [, c] of trunk) mirrored.add(c + 1).add(c + 2);
/** The same pose seen in a mirror. */
export function flip(from: Row, to: Row = row()): Row {
  for (let i = 0; i < CORE.length; i++) to[i] = mirrored.has(i) ? -from[i] : from[i];
  for (let i = 0; i < LIMB.length; i++) {
    const r = from[LIMBS[0] + i],
      l = from[LIMBS[1] + i];
    to[LIMBS[0] + i] = l;
    to[LIMBS[1] + i] = r;
  }
  return to;
}

/** Columns that belong to hands and feet in space. They only count where they are in use. */
const PLACES = SIDES.flatMap((s) => [
  { on: LIMBS[s] + M.reach, from: LIMBS[s] + M.handOut, to: LIMBS[s] + M.handSpace + 1 },
  { on: LIMBS[s] + M.plant, from: LIMBS[s] + M.footOut, to: LIMBS[s] + M.footRoll + 1 },
]);
/** Which columns a layer may touch. */
export const ARMS_ONLY = new Uint8Array(COLUMNS),
  TORSO = new Uint8Array(COLUMNS),
  LEGS_ONLY = new Uint8Array(COLUMNS);
for (let i = C.spinePitch; i <= C.headLean; i++) TORSO[i] = 1;
for (const s of SIDES)
  for (let i = 0; i < LIMB.length; i++)
    if (i < M.legFlex) TORSO[LIMBS[s] + i] = ARMS_ONLY[LIMBS[s] + i] = 1;
    else LEGS_ONLY[LIMBS[s] + i] = 1;
for (let i = 0; i < C.spinePitch; i++) LEGS_ONLY[i] = 1;

/** Blend a row towards another one. */
export function blend(to: Row, from: Row, t: number, mask?: Uint8Array) {
  if (t <= 0) return to;
  // A hand that is only placed in one of the rows takes the place from there.
  for (const p of PLACES) {
    if (mask && !mask[p.on]) continue;
    const a = to[p.on] * (1 - t),
      b = from[p.on] * t,
      k = a + b > 1e-6 ? b / (a + b) : 0;
    if (k > 0) for (let i = p.from; i < p.to; i++) to[i] += (from[i] - to[i]) * k;
  }
  let place = 0;
  for (let i = 0; i < COLUMNS; i++) {
    if (i === PLACES[place]?.from) {
      i = PLACES[place++].to - 1;
      continue;
    }
    if (!mask || mask[i]) to[i] += (from[i] - to[i]) * t;
  }
  return to;
}

const RAD = MathUtils.DEG2RAD,
  X = new Vector3(1, 0, 0),
  Y = new Vector3(0, 1, 0),
  Z = new Vector3(0, 0, 1);
const _q = new Quaternion(),
  _r = new Quaternion(),
  _to = new Vector3(),
  _pole = new Vector3(),
  _v = new Vector3();
const turn = (q: Quaternion, axis: Vector3, degrees: number) =>
  degrees ? q.multiply(_q.setFromAxisAngle(axis, degrees * RAD)) : q;

/**
 * Where the ankle is when the foot stands on a spot and rolls: over the ball when the heel is up,
 * over the heel when the toes are up. In the direction of the foot: forward and height.
 */
export function rollOver(pitch: number, out: { z: number; y: number }) {
  const a = pitch * RAD,
    pivot = pitch > 0 ? BALL : HEEL,
    c = Math.cos(a),
    s = Math.sin(a);
  out.y = ANKLE * c + pivot * s;
  out.z = pivot + ANKLE * s - pivot * c;
  return out;
}
const _roll = { z: 0, y: 0 };

/** Turn a row into joint rotations. `frame` holds the joints of the trunk and shoulders afterwards. */
export function draw(r: Row, pose: Pose, frame: Frame): Pose {
  trunkOf(r, pose, frame);
  for (const side of SIDES) {
    drawArm(r, side, pose, frame);
    drawLeg(r, side, pose, frame);
  }
  return pose;
}
function trunkOf(r: Row, pose: Pose, frame: Frame) {
  pose.hips.set(r[C.x], r[C.y], r[C.z]);
  for (let i = 0; i < 5; i++) {
    const c = C.hipsPitch + i * 3,
      q = pose.q[i].identity();
    turn(q, Y, r[c + 1]);
    turn(q, X, r[c]);
    turn(q, Z, -r[c + 2]);
  }
  frame.solve(pose, 0, 5);
}
function drawArm(r: Row, side: Side, pose: Pose, frame: Frame) {
  const o = LIMBS[side],
    s = OUT[side],
    clavi = CLAVI[side],
    arm = pose.q[ARM[side]].identity(),
    fore = pose.q[FORE[side]].identity(),
    hand = pose.q[HAND[side]].identity(),
    k = Math.min(1, Math.max(0, r[o + M.reach]));
  const blade = pose.q[clavi].identity();
  turn(blade, Y, -s * r[o + M.push]);
  turn(blade, Z, s * r[o + M.lift]);
  let bent = r[o + M.elbow];
  if (k < 1) {
    turn(arm, X, -r[o + M.armFlex]);
    turn(arm, Z, s * r[o + M.armOut]);
    turn(arm, Y, s * r[o + M.armTurn]);
  }
  if (k > 0) {
    frame.solve(pose, clavi, ARM[side] + 1);
    const space = r[o + M.handSpace] < 0.5 ? at.chest : r[o + M.handSpace] > 1.5 ? at.head : -1;
    _to.set(s * r[o + M.handOut], r[o + M.handUp], r[o + M.handFwd]);
    if (space >= 0) _to.applyQuaternion(frame.rot[space]).add(frame.pos[space]);
    // The elbow hangs, a little behind, and swings outwards with the flare.
    const flare = r[o + M.flare] * RAD;
    _pole.set(s * Math.sin(flare), -Math.cos(flare), -0.45).applyQuaternion(frame.rot[at.chest]);
    const shoulder = frame.pos[ARM[side]];
    const angle = reach(shoulder, _to, UPPER_ARM, FOREARM, _pole, 1, _r) / RAD;
    _r.premultiply(_q.copy(frame.rot[clavi]).invert());
    if (k < 1) arm.slerp(_r, k);
    else arm.copy(_r);
    bent += (angle - bent) * k;
  }
  turn(fore, X, -bent);
  turn(fore, Y, -s * r[o + M.palm]);
  turn(hand, Z, -s * r[o + M.wristBend]);
  turn(hand, X, -r[o + M.wristTilt]);
  turn(pose.q[GRIP[side]].identity(), Z, -s * 96 * r[o + M.grip]);
}
function drawLeg(r: Row, side: Side, pose: Pose, frame: Frame) {
  const o = LIMBS[side],
    s = OUT[side],
    leg = pose.q[LEG[side]].identity(),
    shin = pose.q[SHIN[side]].identity(),
    foot = pose.q[FOOT[side]].identity(),
    k = Math.min(1, Math.max(0, r[o + M.plant]));
  turn(leg, X, -r[o + M.legFlex]);
  turn(leg, Z, s * r[o + M.legOut]);
  turn(leg, Y, s * r[o + M.legTurn]);
  turn(shin, X, r[o + M.knee]);
  turn(foot, X, -r[o + M.ankle]);
  turn(pose.q[TOE[side]].identity(), X, -(r[o + M.toe] + k * Math.max(0, r[o + M.footPitch])));
  if (k <= 0) return;
  const yaw = s * r[o + M.footTurn] * RAD,
    pitch = r[o + M.footPitch];
  rollOver(pitch, _roll);
  _to.set(s * r[o + M.footOut] + Math.sin(yaw) * _roll.z, r[o + M.footUp] + _roll.y, r[o + M.footFwd] + Math.cos(yaw) * _roll.z);
  frame.solve(pose, LEG[side], LEG[side] + 1);
  const open = yaw * 0.6 + s * r[o + M.kneeOut] * RAD + frameYaw(frame) * 0.4;
  _pole.set(Math.sin(open), 0.12, Math.cos(open));
  const angle = reach(frame.pos[LEG[side]], _to, THIGH, SHANK, _pole, -1, _r) / RAD;
  _r.premultiply(_q.copy(frame.rot[at.hips]).invert());
  if (k < 1) leg.slerp(_r, k);
  else leg.copy(_r);
  shin.identity();
  turn(shin, X, r[o + M.knee] + (angle - r[o + M.knee]) * k);
  // The sole keeps its own direction, whatever the shin does.
  frame.solve(pose, LEG[side], SHIN[side] + 1);
  _r.identity();
  _r.multiply(_q.setFromAxisAngle(Y, yaw));
  turn(_r, X, pitch);
  turn(_r, Z, -s * r[o + M.footRoll]);
  _r.premultiply(_q.copy(frame.rot[SHIN[side]]).invert());
  if (k < 1) foot.slerp(_r, k);
  else foot.copy(_r);
}
/** Direction the hips face, seen from above. */
function frameYaw(frame: Frame) {
  _v.set(0, 0, 1).applyQuaternion(frame.rot[0]);
  return Math.atan2(_v.x, _v.z);
}
