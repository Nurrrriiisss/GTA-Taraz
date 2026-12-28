import { Matrix4, Quaternion, Vector3 } from 'three';
import type { WeaponId } from '../arsenal';
import type { Cab } from '../bodywork';
import type { Actor } from './actor';
import { throughLeft } from './driving';
import { at } from './skeleton';

// Weapons decide where the hands are, not the other way round.

/** Carried with both hands. */
export const LONG: ReadonlySet<WeaponId> = new Set<WeaponId>(['shotgun', 'rifle', 'rocket', 'smg']);
const _m = new Matrix4(),
  _back = new Vector3();
/** How the hand of a weapon is turned: X to the left, -Y down the barrel, Z up. */
function gripOf(left: Vector3, barrel: Vector3, up: Vector3, out: Quaternion) {
  return out.setFromRotationMatrix(_m.makeBasis(left, _back.copy(barrel).negate(), up));
}
interface Hold {
  /** Right wrist: to the left, along the barrel and up, seen from a point below the eye. */
  x: number;
  far: number;
  up: number;
  flare: number;
  /** Left hand from there: along the barrel, up, to the left. */
  grip: number;
  under: number;
  over: number;
}
/** Where the hands hold a raised weapon: seen from below the eye. */
const PISTOL: Hold = { x: -0.05, far: 0.46, up: -0.1, flare: 38, grip: 0.02, under: -0.045, over: 0.055 };
const HOLDS: Partial<Record<WeaponId, Hold>> = {
  smg: { x: -0.09, far: 0.37, up: -0.13, flare: 46, grip: 0.13, under: -0.05, over: 0.03 },
  shotgun: { x: -0.13, far: 0.31, up: -0.15, flare: 62, grip: 0.33, under: -0.03, over: 0.035 },
  rifle: { x: -0.13, far: 0.31, up: -0.15, flare: 62, grip: 0.3, under: -0.03, over: 0.035 },
  rocket: { x: -0.19, far: 0.2, up: -0.21, flare: 55, grip: 0.24, under: 0.02, over: 0.06 },
};

const X = new Vector3(1, 0, 0),
  Y = new Vector3(0, 1, 0),
  _turn = new Quaternion(),
  _place = new Vector3(),
  _side = new Vector3(),
  _dir = new Vector3(),
  _up = new Vector3(),
  _palm = new Quaternion();
/** Sights up: the barrel points straight ahead of the figure, `pitch` radians upwards and `turn` to the left. */
export function raise(a: Actor, weapon: WeaponId, pitch: number, weight: number, kick = 0, turn = 0) {
  const hold = HOLDS[weapon] ?? PISTOL,
    eye = a.frame.pos[at.head];
  _dir.set(Math.cos(pitch) * Math.sin(turn), Math.sin(pitch), Math.cos(pitch) * Math.cos(turn));
  _up.set(-Math.sin(pitch) * Math.sin(turn), Math.cos(pitch), -Math.sin(pitch) * Math.cos(turn));
  _place
    .set(hold.x, eye.y + 0.1, eye.z * 0.4)
    .addScaledVector(_dir, hold.far - kick)
    .addScaledVector(_up, hold.up);
  _palm.setFromAxisAngle(X, -(Math.PI / 2 + pitch));
  if (turn) _palm.premultiply(_turn.setFromAxisAngle(Y, turn));
  a.hold(0, _place, weight, hold.flare, _palm);
  _side.copy(_place).addScaledVector(_dir, hold.grip).addScaledVector(_up, hold.under);
  _side.x += hold.over;
  a.hold(1, _side, weight, 24);
}
/** A long gun carried across the body, muzzle to the lower left. */
export function sling(a: Actor, weapon: WeaponId, weight: number) {
  const { frame } = a,
    chest = frame.rot[at.chest];
  _dir.set(0.62, weapon === 'rocket' ? 0.3 : -0.42, 0.66).normalize();
  _up.set(0.1, 1, 0.3);
  _up.addScaledVector(_dir, -_dir.dot(_up)).normalize();
  _side.crossVectors(_dir, _up).normalize().negate();
  gripOf(_side, _dir, _up, _palm).premultiply(chest);
  _place.copy(frame.pos[at.handR]);
  a.hold(0, _place, weight, 42, _palm);
  _dir.applyQuaternion(chest);
  _side.copy(frame.pos[at.handR]).addScaledVector(_dir, weapon === 'smg' ? 0.2 : 0.33);
  _side.y -= 0.03;
  a.hold(1, _side, weight, 30);
}
/** The left arm out of the window of a car, or free on a bike, towards `yaw` seen from the vehicle. */
export function lean(a: Actor, weapon: WeaponId, cab: Cab | null, yaw: number, recoil: number, weight: number) {
  const { frame } = a,
    long = weapon === 'smg';
  _dir.set(Math.sin(yaw), 0.04 + recoil * 0.05, Math.cos(yaw)).normalize();
  if (!cab) _place.copy(frame.pos[at.armL]).addScaledVector(_dir, long ? 0.38 : 0.45);
  else if (throughLeft(yaw))
    _place.set(cab.door.x + 0.13 + 0.1 * Math.max(0, _dir.x), cab.door.belt + 0.13, cab.seat.z + 0.16 + 0.2 * _dir.z);
  else _place.set(cab.seat.x - 0.12, cab.door.belt + 0.16, cab.seat.z + 0.42).addScaledVector(_dir, 0.08);
  _place.addScaledVector(_dir, -recoil * 0.035);
  _palm.setFromAxisAngle(X, -(Math.PI / 2 + 0.04)).premultiply(_turn.setFromAxisAngle(Y, yaw));
  a.hold(1, _place, weight, 62, _palm);
}
