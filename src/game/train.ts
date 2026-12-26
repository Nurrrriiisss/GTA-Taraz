import * as T from 'three';
import { trainDistance, stationMetres, railPoint } from './transit';
import { TRAIN_STOP, FOLLOW_SHOT } from './introTiming';
import type { WorldSimState } from './vehiclePhysics';

// A braking curve with zero speed at the stop. Gameplay starts at the same point on the line.
export function approachDistance(seconds: number) {
  return stationMetres + 8.6 * Math.max(0, TRAIN_STOP - seconds) ** 2;
}
export function animateExpress(group: T.Group, s: WorldSimState) {
  const intro = s.phase === 'intro';
  followLine(group, intro ? approachDistance(s.introElapsed) : trainDistance(s.elapsedTime));
  const door = group.children[2]?.getObjectByName('platform-door');
  if (!door) return;
  // Close the doors before the camera cuts behind the passengers.
  const t = s.introElapsed;
  const open =
    T.MathUtils.smoothstep(t, TRAIN_STOP, TRAIN_STOP + 0.36) *
    (1 - T.MathUtils.smoothstep(t, FOLLOW_SHOT - 0.58, FOLLOW_SHOT - 0.1));
  door.position.x = intro ? -1.52 * open : 0;
}
/** Put every carriage on the mapped line, with coach 02 near `metres` from its west end. */
export function followLine(group: T.Group, metres: number) {
  group.position.set(0, 0, 0);
  group.rotation.y = 0;
  group.children.forEach((coach, i) => {
    const offset = i === 0 ? -36 : -17.5 + (i - 1) * 19.6;
    const p = railPoint(metres + offset),
      front = railPoint(metres + offset - 6),
      back = railPoint(metres + offset + 6);
    coach.position.set(p.x, 0.21, p.z);
    coach.rotation.y = Math.atan2(front.z - back.z, back.x - front.x);
  });
}
