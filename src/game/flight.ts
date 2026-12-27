// Height on foot: rooftops, falling, the parachute and the jetpack.
import { INTERIORS, localPoint } from './interiors';
import { footingOf } from './footing';
import { collisionIndex } from './spatial';
import { stationPoint, TARAZ_STATION_YAW } from './tarazMapData';
import { rampAt } from './terrain';
import type { WorldSimState } from './vehiclePhysics';
import type { AABB, InputState } from './types';

export const CEILING = 95;
/** Walk-in halls: open at the front, solid above. The last one is the passage through the station. */
const HALLS = [
  ...INTERIORS.map((r) => ({
    x: r.x,
    z: r.z,
    yaw: r.yaw,
    w: r.w,
    d: r.d,
    inside: r.h,
    roof: r.id === 'mart' ? 12.8 : r.id === 'dostyk' ? 15 : r.h + 0.3,
  })),
  { ...stationPoint(0, -20), yaw: TARAZ_STATION_YAW, w: 10.2, d: 12, inside: 5, roof: 13.4 },
];
const hallAt = (p: { x: number; z: number }) =>
  HALLS.find((r) => {
    if (Math.abs(p.x - r.x) > 32 || Math.abs(p.z - r.z) > 32) return false;
    const q = localPoint(r, p);
    return Math.abs(q.x) < r.w / 2 && Math.abs(q.z) < r.d / 2;
  });
/** The tallest thing under the player's feet that they are standing on or above. */
export function groundUnder(sim: WorldSimState) {
  const p = sim.player;
  // Stunt ramps can be walked up from the low end.
  const ramp = rampAt(p.x, p.z);
  let ground = ramp <= p.y + STEP_UP ? ramp : 0;
  if (p.y < 0.3 && p.vy <= 0) return ground;
  for (const b of collisionIndex(sim.aabbs).at(p.x, p.z)) {
    if (b.height <= ground || !standsOn(b, p.y)) continue;
    const hx = (b.maxX - b.minX) / 2,
      hz = (b.maxZ - b.minZ) / 2;
    if (hx < 1 || hz < 1) continue; // Poles, trunks and posts are no platform.
    const dx = p.x - b.minX - hx,
      dz = p.z - b.minZ - hz,
      c = Math.cos(b.yaw ?? 0),
      s = Math.sin(b.yaw ?? 0);
    if (Math.abs(dx * c - dz * s) < hx + 0.15 && Math.abs(dx * s + dz * c) < hz + 0.15) ground = b.height;
  }
  const hall = hallAt(p);
  if (hall && p.y >= hall.roof - 0.7) ground = Math.max(ground, hall.roof);
  return ground;
}
/** What a person can step up or down without falling. */
export const STEP_UP = 0.4;
/** Walls stop mattering once the feet are at roof level. */
export const standsOn = (b: AABB, y: number) => y > 0.3 && y >= b.height - 0.45;

export function stepHeight(sim: WorldSimState, input: InputState, dt: number, hurt: (n: number) => void) {
  const p = sim.player,
    f = sim.street.flight;
  const ground = groundUnder(sim);
  if (f.jetpack) {
    const want = input.handbrake ? 9 : input.descend ? -8 : 0;
    p.vy += (want - p.vy) * (1 - Math.exp(-4 * dt));
    const hall = hallAt(p),
      top = hall && p.y < hall.roof - 0.7 ? hall.inside - 2 : CEILING;
    p.y = Math.max(ground, Math.min(top, p.y + p.vy * dt));
    if (p.y >= top) p.vy = Math.min(0, p.vy);
    p.isGrounded = p.y <= ground + 0.02;
    if (p.isGrounded && p.vy < 0) p.vy = 0;
    return;
  }
  if (p.isGrounded && p.y <= ground + STEP_UP && p.vy <= 0) {
    p.y = ground;
    p.vy = 0;
    return;
  }
  p.isGrounded = false;
  if (f.canopy) {
    p.vy += (-3.4 - p.vy) * (1 - Math.exp(-5 * dt));
  } else {
    p.vy = Math.max(-46, p.vy - 19.5 * dt);
    if (input.jumpJustPressed && f.parachute && p.vy < -6 && p.y - ground > 5) {
      f.canopy = true;
      sim.toastText = 'Parachute open · steer with WASD';
      sim.toastTimer = 2.4;
      sim.events.push({ type: 'melee_swing', x: p.x, z: p.z, intensity: 1 });
    }
  }
  p.y += p.vy * dt;
  if (p.y > ground) return;
  const impact = -p.vy,
    feet = footingOf(p);
  feet.impact = impact;
  feet.landed = 0;
  p.y = ground;
  p.vy = 0;
  p.isGrounded = true;
  if (!f.canopy && impact > 16.5) {
    hurt(Math.round((impact - 15) * 8));
    sim.cameraTrauma = Math.min(1, sim.cameraTrauma + 0.5);
    sim.events.push({ type: 'player_hit', x: p.x, z: p.z, intensity: impact });
  }
  f.canopy = false;
}
/** Horizontal speed while airborne, or null when walking rules apply. */
export function airSpeed(sim: WorldSimState, sprint: boolean) {
  const f = sim.street.flight;
  if (f.jetpack && sim.player.y > 0.4) return sprint ? 27 : 16;
  if (f.canopy) return 9.5;
  return null;
}
