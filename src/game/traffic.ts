// Ambient traffic. The fixed bus loop covers one ring of a city that is over four
// kilometres wide, so other districts looked abandoned. Recycle a small fleet
// around the player and let every civilian driver see what is in front of the bumper.
import type { VehicleArchetypeId, VehicleState } from './types';
import type { WorldSimState, createVehicle } from './vehiclePhysics';
import { inCity, linkWidth, roadEnds, streetAccess, type RoadNode } from './navigation';
import { roadsByCell } from './tarazMapData';
import { vehicleSpec } from './response';
import { clearReach } from './combat';

type Point = { x: number; z: number };
export interface AmbientRoute {
  from: RoadNode;
  to: RoadNode;
  next: RoadNode | null;
}
export interface Driver {
  blocked: number;
  pass: number;
  horn: number;
  stuck: number;
  reverse: number;
  hold: number;
}
const FLEET_TYPES: VehicleArchetypeId[] = [
  'silk_sedan',
  'taraz_taxi',
  'hatch_sport',
  'steppe_suv',
  'marshrutka_van',
  'silk_sedan',
  'steppe_pickup',
  'bazaar_delivery',
  'tolebi_gt',
];
// Civilian paint, so a queue at a crossing is not five identical sedans.
const PAINT = [0xe8e6df, 0x23272d, 0x8d949b, 0x7b1f24, 0x1f3f5c, 0x51604a, 0xb9a27c, 0x34565a];
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
// Kazakhstan drives on the right. Yaw increases to the left, so right is (-cos, sin).
export const laneOffset = (width: number) => (width < 5.5 ? 0.9 : Math.min(3.1, width * 0.24));

let serial = 0;
export function recycleTraffic(
  sim: WorldSimState,
  make: typeof createVehicle,
  target: number,
  random: () => number = Math.random
) {
  const p = sim.player;
  const viewX = Math.sin(p.yaw),
    viewZ = Math.cos(p.yaw);
  let count = 0;
  sim.vehicles = sim.vehicles.filter((v) => {
    if (!v.id.startsWith('ambient_') || v.occupiedByPlayer) return true;
    const dx = v.x - p.x,
      dz = v.z - p.z,
      d = Math.hypot(dx, dz);
    const ahead = dx * viewX + dz * viewZ > d * 0.25;
    if (d > (ahead ? 320 : 230)) return false;
    // A driver wedged somewhere out of the way is quietly replaced.
    if (d > 50 && (v.driver?.stuck ?? 0) > 9) return false;
    // A car the player stole and left behind no longer counts as traffic.
    if (v.aiRole === 'traffic') count++;
    return true;
  });
  if (count >= target) return;
  for (let attempt = 0; attempt < 6; attempt++) {
    const angle = random() * Math.PI * 2;
    const ahead = Math.sin(angle) * viewX + Math.cos(angle) * viewZ > 0.25;
    // Join out of sight: behind the player, or deep in the haze ahead.
    const reach = ahead ? 215 + random() * 70 : 75 + random() * 120;
    const at = { x: p.x + Math.sin(angle) * reach, z: p.z + Math.cos(angle) * reach };
    if (!inCity(at)) continue;
    const roads = [...roadsByCell.range(at.x, at.z, 40)].filter(
      (r) => r.width >= 6 && Math.hypot(r.x2 - r.x1, r.z2 - r.z1) > 18
    );
    if (!roads.length) continue;
    const road = roads[Math.floor(random() * roads.length) % roads.length];
    const ends = roadEnds(road);
    // Three cars out of four approach, so the streets around the player stay busy.
    const away =
      (ends[1].x - ends[0].x) * (p.x - at.x) + (ends[1].z - ends[0].z) * (p.z - at.z) < 0;
    if (away === random() < 0.75) ends.reverse();
    const [from, to] = ends;
    const yaw = Math.atan2(to.x - from.x, to.z - from.z);
    const k = 0.3 + random() * 0.4,
      lane = laneOffset(road.width);
    const x = from.x + (to.x - from.x) * k - Math.cos(yaw) * lane,
      z = from.z + (to.z - from.z) * k + Math.sin(yaw) * lane;
    const d = Math.hypot(x - p.x, z - p.z);
    if (d < (ahead ? 200 : 70) || !inCity({ x, z })) continue;
    if (sim.vehicles.some((v) => Math.hypot(v.x - x, v.z - z) < 15)) continue;
    if (!clearReach(sim, { x, z }, { x, z: z + 0.01 }, 1.3)) continue;
    const type = FLEET_TYPES[Math.floor(random() * FLEET_TYPES.length) % FLEET_TYPES.length];
    const v = make('ambient_' + serial++, type, x, z, yaw, 'traffic');
    if (type !== 'taraz_taxi' && type !== 'marshrutka_van')
      v.customColor = PAINT[Math.floor(random() * PAINT.length) % PAINT.length];
    v.aiSpeedTarget = 10.5 + random() * 4.5;
    v.vx = Math.sin(yaw) * 8;
    v.vz = Math.cos(yaw) * 8;
    v.ambient = { from, to, next: null };
    sim.vehicles.push(v);
    return;
  }
}

// Prefer carrying straight on. Turn back only at the end of a street.
function chooseNext(from: RoadNode, to: RoadNode, seed: number): RoadNode {
  const heading = Math.atan2(to.x - from.x, to.z - from.z);
  let best = from,
    score = -Infinity;
  let i = 0;
  for (const node of to.edges.keys()) {
    i++;
    if (node === from || !inCity(node)) continue;
    const turn = Math.abs(wrap(Math.atan2(node.x - to.x, node.z - to.z) - heading));
    const luck = Math.abs(Math.sin((to.x + to.z * 1.7 + seed * 13.1 + i * 7.3) * 12.9898)) * 1.5;
    const s = luck - turn * 0.95 + Math.min(12, linkWidth(to, node)) * 0.08 - (turn > 2.5 ? 6 : 0);
    if (s > score) {
      score = s;
      best = node;
    }
  }
  return best;
}

/** What the last look ahead has found: metres to it, and whether it is the player or another car. */
const ahead = { gap: Infinity, player: false, other: null as VehicleState | null };
// Distance to the nearest thing in the lane, measured from the front bumper. The answer is reused by the next call.
export function gapAhead(sim: WorldSimState, v: VehicleState, range: number) {
  const fx = Math.sin(v.yaw),
    fz = Math.cos(v.yaw),
    spec = vehicleSpec(v),
    nose = spec.length / 2,
    wide = spec.width / 2,
    { vehicles, npcs, player: p } = sim;
  ahead.gap = Infinity;
  ahead.player = false;
  ahead.other = null;
  for (let i = 0; i < vehicles.length; i++) {
    const o = vehicles[i],
      dx = o.x - v.x,
      dz = o.z - v.z;
    if (dx > 50 || dx < -50 || dz > 50 || dz < -50 || o === v || o.y > 2) continue;
    const along = dx * fx + dz * fz;
    if (along < 0.5) continue;
    const s = vehicleSpec(o),
      // Project the other body onto this lane, whichever way it points.
      c = Math.abs(Math.cos(o.yaw - v.yaw)),
      k = Math.abs(Math.sin(o.yaw - v.yaw));
    note(along, Math.abs(dx * fz - dz * fx), wide + (s.width * c + s.length * k) / 2 + 0.25, nose + (s.length * c + s.width * k) / 2, range, o.occupiedByPlayer, o);
  }
  if (!p.inVehicleId && p.y < 1.6) {
    const dx = p.x - v.x,
      dz = p.z - v.z;
    note(dx * fx + dz * fz, Math.abs(dx * fz - dz * fx), wide + 0.75, nose + 0.4, range, true, null);
  }
  for (let i = 0; i < npcs.length; i++) {
    const n = npcs[i],
      dx = n.x - v.x,
      dz = n.z - v.z;
    if (dx > 30 || dx < -30 || dz > 30 || dz < -30 || n.inPlayerVehicle || n.isDead) continue;
    note(dx * fx + dz * fz, Math.abs(dx * fz - dz * fx), wide + 0.45, nose + 0.4, range, false, null);
  }
  return ahead;
}
function note(along: number, aside: number, wide: number, long: number, range: number, player: boolean, other: VehicleState | null) {
  if (along < 0.5 || along - long > range || aside > wide) return;
  const d = Math.max(0, along - long);
  if (d >= ahead.gap) return;
  ahead.gap = d;
  ahead.player = player;
  ahead.other = other;
}

// Brake for obstacles, sound the horn at the player and eventually pull around.
export function yieldToTraffic(sim: WorldSimState, v: VehicleState, desired: number, dt: number) {
  const speed = Math.hypot(v.vx, v.vz);
  const driver = (v.driver ??= { blocked: 0, pass: 0, horn: 0, stuck: 0, reverse: 0, hold: 0 });
  driver.horn = Math.max(0, driver.horn - dt);
  driver.pass = Math.max(0, driver.pass - dt);
  driver.hold = Math.max(0, driver.hold - dt);
  const { gap, player, other } = gapAhead(sim, v, 7 + speed * 1.35);
  if (driver.pass > 0) return Math.min(desired, gap < 1 && player ? 0 : 5);
  const safe = Math.sqrt(Math.max(0, gap - 2.4) * 17);
  if (safe < 1.2) {
    driver.blocked += dt;
    if (player && driver.blocked > 0.7 && !driver.horn) {
      driver.horn = 2.4 + (v.aiSpeedTarget % 1);
      sim.events.push({ type: 'horn', x: v.x, z: v.z, intensity: v.specId === 'city_bus' ? 2 : 1 });
    }
    // Two drivers nose to nose at a crossing: one backs off and lets the other through.
    if (v.ambient && other?.driver && other.driver.blocked > 0.3 && driver.blocked > 0.8 && v.id > other.id) {
      driver.reverse = 1.15;
      driver.hold = 3.4;
      driver.blocked = 0;
      return 0;
    }
    if (driver.hold > 0) return 0;
    // Nobody waits forever.
    if (driver.blocked > (player ? 6 : 3.5)) {
      driver.pass = 3.2;
      driver.blocked = 0;
    }
  } else driver.blocked = Math.max(0, driver.blocked - dt * 2);
  return driver.hold > 0 ? 0 : Math.min(desired, safe);
}

export function ambientInputs(sim: WorldSimState, v: VehicleState, dt: number) {
  const r = v.ambient!;
  const seed = v.aiSpeedTarget;
  // Shoved off the street, or squeezed out of a tiny roundabout: pick up the nearest road again.
  const near = Math.hypot(r.to.x - r.from.x, r.to.z - r.from.z) || 1;
  const across =
    ((v.x - r.from.x) * (r.to.z - r.from.z) - (v.z - r.from.z) * (r.to.x - r.from.x)) / near;
  const past = ((v.x - r.from.x) * (r.to.x - r.from.x) + (v.z - r.from.z) * (r.to.z - r.from.z)) / near;
  if (Math.abs(across) > 7 || past < -9 || past > near + 12) {
    const ends = roadEnds(streetAccess(v).road);
    if (Math.sin(v.yaw) * (ends[1].x - ends[0].x) + Math.cos(v.yaw) * (ends[1].z - ends[0].z) < 0) ends.reverse();
    [r.from, r.to] = ends;
    r.next = null;
  }
  for (let hops = 0; hops < 4; hops++) {
    r.next ??= chooseNext(r.from, r.to, seed);
    const len = Math.hypot(r.to.x - r.from.x, r.to.z - r.from.z) || 1;
    const along = ((v.x - r.from.x) * (r.to.x - r.from.x) + (v.z - r.from.z) * (r.to.z - r.from.z)) / len;
    if (along < len - 3.2) break;
    r.from = r.to;
    r.to = r.next;
    r.next = null;
  }
  r.next ??= chooseNext(r.from, r.to, seed);
  const dx = r.to.x - r.from.x,
    dz = r.to.z - r.from.z,
    len = Math.hypot(dx, dz) || 1;
  const ux = dx / len,
    uz = dz / len;
  const along = clamp((v.x - r.from.x) * ux + (v.z - r.from.z) * uz, 0, len);
  const speed = Math.hypot(v.vx, v.vz);
  const heading = Math.atan2(ux, uz);
  const turn = Math.abs(wrap(Math.atan2(r.next.x - r.to.x, r.next.z - r.to.z) - heading));
  const passing = (v.driver?.pass ?? 0) > 0;
  const lane = laneOffset(linkWidth(r.from, r.to)) * (passing ? -0.7 : 1);
  // Aim along the lane, then lead into the next street before the corner.
  let ahead = along + 5.5 + speed * 0.42,
    ax: number,
    az: number;
  if (ahead > len) {
    const nx = r.next.x - r.to.x,
      nz = r.next.z - r.to.z,
      nl = Math.hypot(nx, nz) || 1;
    const over = Math.min(ahead - len, nl, 7);
    const nextLane = laneOffset(linkWidth(r.to, r.next));
    ax = r.to.x + (nx / nl) * over - (nz / nl) * nextLane;
    az = r.to.z + (nz / nl) * over + (nx / nl) * nextLane;
  } else {
    ax = r.from.x + ux * ahead - uz * lane;
    az = r.from.z + uz * ahead + ux * lane;
  }
  const error = wrap(Math.atan2(ax - v.x, az - v.z) - v.yaw);
  const corner = Math.max(3.6, 6 / (turn + 0.12));
  let desired = Math.min(v.aiSpeedTarget, Math.sqrt(corner ** 2 + 13 * Math.max(0, len - along - 6)));
  if (Math.abs(error) > 0.7) desired = Math.min(desired, 4);
  desired = yieldToTraffic(sim, v, desired, dt);
  const driver = v.driver!;
  driver.stuck = speed < 0.6 && !driver.hold ? driver.stuck + dt : 0;
  driver.reverse = Math.max(0, driver.reverse - dt);
  if (desired > 2 && speed < 0.6 && driver.stuck > 1.6) driver.reverse = 1.3;
  const forward = v.vx * Math.sin(v.yaw) + v.vz * Math.cos(v.yaw);
  // Rolling backwards after a bump: brake first, since reverse gear would add speed.
  if (forward < -1 && driver.reverse <= 0) return { throttle: 0.6, steer: 0, handbrake: false };
  if (driver.reverse > 0) return { throttle: -0.55, steer: clamp(error * 2.4, -1, 1), handbrake: false };
  return {
    throttle: desired < 0.4 ? (speed > 1.05 ? -0.6 : 0) : speed < desired ? 0.62 : speed > desired + 2 ? -0.7 : -0.04,
    steer: clamp(-error * 2.4, -1, 1),
    handbrake: desired < 0.4 && speed < 1.2,
  };
}
