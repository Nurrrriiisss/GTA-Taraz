import { Matrix4, Quaternion, Vector3 } from 'three';

const _dir = new Vector3(),
  _pole = new Vector3(),
  _x = new Vector3(),
  _y = new Vector3(),
  _z = new Vector3(),
  _m = new Matrix4();

/** Ease into full stretch instead of snapping straight: the last centimetres never quite arrive. */
export function softReach(d: number, length: number, give = 0.025) {
  const from = length - give;
  return d <= from ? d : length - give * Math.exp(-(d - from) / give);
}

/**
 * Two-bone reach. Finds the rotation of the upper bone, whose -Y runs along the limb, so that the
 * end of the lower bone comes to `to`. `pole` is the direction in which elbow or knee points.
 * Elbows close towards the front of the arm (`closes` 1), knees towards the back (-1).
 * Returns how far the joint is bent, in radians.
 */
export function reach(
  from: Vector3,
  to: Vector3,
  a: number,
  b: number,
  pole: Vector3,
  closes: 1 | -1,
  out: Quaternion
) {
  _dir.subVectors(to, from);
  const real = _dir.length();
  if (real < 1e-6) _dir.set(0, -1, 0);
  else _dir.divideScalar(real);
  const d = Math.max(Math.abs(a - b) + 0.02, softReach(real, a + b));
  _pole.copy(pole).addScaledVector(_dir, -pole.dot(_dir));
  if (_pole.lengthSq() < 1e-8) _pole.set(0, 0, -closes).addScaledVector(_dir, closes * _dir.z);
  _pole.normalize();
  const cos = Math.min(1, Math.max(-1, (a * a + d * d - b * b) / (2 * a * d))),
    sin = Math.sqrt(1 - cos * cos);
  _y.copy(_dir).multiplyScalar(-cos).addScaledVector(_pole, -sin);
  _z.copy(_pole)
    .multiplyScalar(cos)
    .addScaledVector(_dir, -sin)
    .multiplyScalar(-closes);
  _x.crossVectors(_y, _z);
  out.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
  return Math.PI - Math.acos(Math.min(1, Math.max(-1, (a * a + b * b - d * d) / (2 * a * b))));
}
