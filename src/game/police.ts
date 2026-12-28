import { armed } from './arsenal';
import type { WorldSimState, createVehicle } from './vehiclePhysics';
import type { NpcState, VehicleState } from './types';
import { clearReach, resident } from './combat';
import { driveRoute, inCity, streetAccess } from './navigation';
import { isPointInTalasRiver } from './tarazMapData';

import { RESPONSE, FLEET, divisionFor, vehicleSpec, type Division } from './response';

type Point = { x: number; z: number };
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
const position = ({ x, z }: Point) => ({ x, z });
const offset = (p: Point, angle: number, d: number) => ({
  x: p.x + d * Math.sin(angle),
  z: p.z + d * Math.cos(angle),
});
const facing = (from: Point, to: Point) => Math.atan2(to.x - from.x, to.z - from.z);
export const responseNames = RESPONSE.map((t) => t.name);
export function wantedStars(heat: number) {
  for (let i = RESPONSE.length - 1; i > 0; i--) if (heat >= RESPONSE[i].heat) return i;
  return 0;
}
// One bribe removes exactly one lit star, including the narrow upper tiers.
export function reduceHeat(heat: number) {
  const level = wantedStars(heat);
  if (level <= 1) return 0;
  return Math.max(RESPONSE[level - 1].heat, Math.min(RESPONSE[level].heat - 1, heat - 25));
}
export function pursuitState() {
  return {
    last: { x: 0, z: 0 },
    hidden: 0,
    lostHeat: 0,
    arrest: 0,
    footDelay: 0,
    vehicleDelay: 0,
    serial: 0,
    lockout: 0,
    blockDelay: 0,
    reported: false,
    lastYaw: 0,
    trackingVehicle: false,
    probation: 0,
    suspendedHeat: 0,
    seen: false,
  };
}
export interface Officer {
  division: Division;
  home?: string;
  emerging: number;
  grabbing: boolean;
  aim: number;
  cooldown: number;
  flash: number;
  stun: number;
  shot: Point;
  running: boolean;
  side: number;
  turn: number;
}
export interface Patrol {
  block?: boolean;
  parked?: boolean;
  passenger?: string;
  stalled?: number;
  reverseFor?: number;
  age?: number;
  path: Point[];
  refresh: number;
  intercept: boolean;
}
export function reportPosition(sim: WorldSimState) {
  const s = sim.pursuit;
  s.last = position(sim.player);
  s.trackingVehicle = !!sim.player.inVehicleId;
  s.lastYaw =
    Math.hypot(sim.player.vx, sim.player.vz) > 3 ? Math.atan2(sim.player.vx, sim.player.vz) : sim.player.yaw;
  s.hidden = 0;
  s.lostHeat = sim.wantedHeat;
  s.seen = true;
}
export function standDown(sim: WorldSimState) {
  sim.wantedLevel = 0;
  sim.wantedHeat = 0;
  sim.pursuit = { ...pursuitState(), serial: sim.pursuit.serial };
  sim.vehicles = sim.vehicles.filter((v) => v.aiRole !== 'police');
  sim.npcs = sim.npcs.filter((n) => !n.officer);
}
function accessible(p: Point) {
  return inCity(p) && !isPointInTalasRiver(p.x, p.z, 0.36);
}
function deploy(sim: WorldSimState, at: Point, number: number, home?: VehicleState) {
  const s = sim.pursuit,
    p = sim.player;
  const division = home?.division ?? divisionFor(sim.wantedLevel, number);
  const n = resident(0, at, facing(at, s.last), [at]);
  delete n.routeId;
  n.id = 'unit_' + s.serial++;
  n.name = FLEET[division].kazakhTag + ' ' + (number + 1);
  n.appearance = 'officer';
  n.roleLabel = FLEET[division].name;
  n.officer = {
    division,
    home: home?.id,
    emerging: home && !home.patrol?.block ? 0.45 : 0,
    grabbing: false,
    aim: 0,
    cooldown: 0.85,
    flash: 0,
    stun: 0,
    shot: position(p),
    running: true,
    side: number % 2 ? -1 : 1,
    turn: 0,
  };
  n.hp = n.maxHp =
    division === 'guard' ? 155 : division === 'tactical' ? 135 : division === 'interceptor' ? 120 : 100;
  sim.npcs.push(n);
  if (home?.patrol) {
    home.patrol.passenger = n.id;
    home.patrol.parked = true;
  }
}
// An arriving unit can dismount only on a clear side of the stopped car.
function dismount(sim: WorldSimState, v: VehicleState, number: number) {
  const panel = offset(v, v.yaw, 0.46);
  for (const side of [1, -1]) {
    const at = offset(panel, v.yaw + (side * Math.PI) / 2, vehicleSpec(v).width * 0.5 + 0.76);
    if (
      !accessible(at) ||
      !clearReach(sim, panel, at, 0.36, v.id) ||
      sim.npcs.some((n) => dist(n, at) < 1.15) ||
      dist(at, sim.player) < 1.35
    )
      continue;
    deploy(sim, at, number, v);
    return true;
  }
  return false;
}
function dispatchOfficer(sim: WorldSimState, number: number) {
  const s = sim.pursuit,
    p = sim.player;
  // Search the visible street first, then closer spots in a confined square.
  // Once shots are fired nobody walks up from around the corner: they arrive at gunfight range.
  const far = armed(sim.street.arms) ? [38 + number * 3, 30, 24] : [];
  for (const r of [...far, 18 + number * 2, 13, 9, 6]) {
    for (let k = 0; k < 24; k++) {
      const a = p.yaw + 0.145 + number * 2.4 + (Math.ceil(k / 2) * (k % 2 ? 1 : -1) * Math.PI) / 12;
      const at = offset(s.last, a, r);
      if (!accessible(at) || !clearReach(sim, p, at, 0.38, p.inVehicleId)) continue;
      if (sim.npcs.some((n) => dist(n, at) < 1.3) || sim.vehicles.some((v) => dist(v, at) < 3)) continue;
      deploy(sim, at, number);
      return;
    }
  }
}
function sendCar(
  sim: WorldSimState,
  make: typeof createVehicle,
  at: Point,
  yaw: number,
  division: Division,
  intercept: boolean,
  block = false
) {
  const spec = FLEET[division];
  const v = make('police_' + sim.pursuit.serial++, spec.id, at.x, at.z, yaw, 'police');
  v.division = division;
  v.hp = v.maxHp = spec.maxHp;
  v.patrol = { path: [], refresh: 0, intercept, block, parked: block, age: 0 };
  sim.vehicles.push(v);
  return v;
}
// Choose a wide, aligned road beyond the stopping distance. One crosswise
// cruiser occupies part of the road. The remaining lane is always traversable.
function checkpoint(sim: WorldSimState, make: typeof createVehicle) {
  const s = sim.pursuit,
    p = sim.player;
  const ahead = s.lastYaw,
    division = divisionFor(sim.wantedLevel, 0);
  const speed = Math.hypot(p.vx, p.vz);
  if (speed < 8 || dist(streetAccess(p).point, p) > 12) return;
  const start = Math.min(128, 68 + speed * 1.6);
  for (const advance of [start, start + 15, start - 16, start + 30]) {
    const desired = offset(s.last, ahead, advance);
    const { point, road } = streetAccess(desired);
    if (road.width < 10 || dist(desired, point) > 10 || dist(p, point) < 57) continue;
    let along = Math.atan2(road.x2 - road.x1, road.z2 - road.z1);
    if (Math.cos(along - ahead) < 0) along += Math.PI;
    if (Math.cos(along - ahead) < 0.94) continue;
    const cross = along + Math.PI / 2;
    const at = offset(point, cross, (s.serial % 2 ? 1 : -1) * Math.min(1.75, road.width / 2 - 3));
    const tip = FLEET[division].length / 2;
    if (
      !accessible(at) ||
      !clearReach(sim, offset(at, cross, -tip), offset(at, cross, tip), 1.55) ||
      sim.vehicles.some((v) => dist(v, at) < 10) ||
      sim.npcs.some((n) => dist(n, at) < 5)
    )
      continue;
    return sendCar(sim, make, at, cross, division, false, true);
  }
}
function dispatchCar(sim: WorldSimState, count: number, make: typeof createVehicle) {
  const s = sim.pursuit,
    p = sim.player;
  const intercept = sim.wantedLevel >= 4 && count > 0;
  const priority = divisionFor(sim.wantedLevel, 0);
  const regular = sim.vehicles.filter((v) => v.aiRole === 'police' && !v.patrol?.block);
  const needsLead = sim.wantedLevel >= 4 && !regular.some((v) => v.division === priority);
  // After an escalation, a distant unit can hand off to the new division.
  // Never remove a nearby car or strand an officer to make room.
  const full = count >= RESPONSE[sim.wantedLevel].cars;
  const relieved = full && needsLead ? regular.find((v) => !v.patrol?.parked && dist(p, v) > 82) : undefined;
  if (full && !relieved) return;
  const beat =
    sim.wantedLevel <= 3 &&
    sim.vehicles.find(
      (v) => v.aiRole === 'traffic' && v.specId === 'patrol_cruiser' && v.hp > 0 && !v.damage?.dead && dist(p, v) < 90
    );
  if (beat) {
    beat.aiRole = 'police';
    beat.division = 'patrol';
    beat.patrol = { path: [], refresh: 0, intercept: false };
    return;
  }
  const travel = Math.hypot(p.vx, p.vz) > 3 ? Math.atan2(p.vx, p.vz) : p.yaw;
  const spots: Point[] = [];
  for (let i = 0; i < 12; i++) {
    const point = streetAccess(
      offset(s.last, travel + (intercept ? 0 : Math.PI) + (i * Math.PI) / 6, 65 + count * 9)
    ).point;
    if (
      dist(point, p) < 42 ||
      dist(point, p) > 125 ||
      sim.vehicles.some((v) => dist(v, point) < 8) ||
      sim.npcs.some((n) => dist(n, point) < 3)
    )
      continue;
    if (!inCity(point) || !clearReach(sim, point, point, 1.7)) continue;
    spots.push(point);
  }
  if (!spots.length) return;
  const ideal = offset(s.last, travel + (intercept ? 0 : Math.PI), 65 + count * 9);
  spots.sort((a, b) => dist(a, ideal) - dist(b, ideal));
  const at = spots[0],
    next = driveRoute(at, s.last).find((q) => dist(q, at) > 2) ?? s.last;
  if (relieved) sim.vehicles = sim.vehicles.filter((v) => v !== relieved);
  sendCar(
    sim,
    make,
    at,
    facing(at, next),
    needsLead ? priority : divisionFor(sim.wantedLevel, count),
    intercept
  );
}
// Refresh routes at junctions on a short timer instead of searching every physics frame.
export function patrolInput(v: VehicleState, sim: WorldSimState, dt: number) {
  const s = sim.pursuit,
    p = sim.player;
  const patrol = (v.patrol ??= { path: [], refresh: 0, intercept: false });
  if (patrol.parked) return { throttle: 0, steer: 0, handbrake: true };
  const stars = sim.wantedLevel;
  const searching = s.hidden > 1.1;
  // Once visual contact breaks, only the last report drives the search.
  const goal = searching
    ? streetAccess(offset(s.last, s.lastYaw + (patrol.intercept ? 1 : -1) * 1.25, Math.min(28, 3 * s.hidden)))
        .point
    : s.last;
  const d = dist(v, goal);
  const lead = patrol.intercept && s.seen && d > 17 ? Math.min(1.4, d / 55) : 0;
  const dest = { x: goal.x + p.vx * lead, z: goal.z + p.vz * lead };
  const direct = d < 32 && clearReach(sim, v, goal, 1.1, v.id, p.inVehicleId);
  patrol.refresh -= dt;
  if (!direct && patrol.refresh <= 0) {
    patrol.path = driveRoute(v, dest).slice(1);
    patrol.refresh = 0.65;
  }
  while (patrol.path.length && dist(v, patrol.path[0]) < 3.6) patrol.path.shift();
  const waypoint = direct ? dest : (patrol.path[0] ?? streetAccess(goal).point);
  const error = facing(v, waypoint) - v.yaw;
  const turn = Math.atan2(Math.sin(error), Math.cos(error));
  const moving = s.seen && s.trackingVehicle && Math.hypot(p.vx, p.vz) > 4;
  // Low heat follows from a distance. Pursuing units can close the gap
  // against moving vehicles but brake for a stationary driver.
  const stop = searching ? 1.4 : !s.trackingVehicle ? 8 : !moving ? 6.8 : stars === 1 ? 6 : 1.6;
  const speed = Math.hypot(v.vx, v.vz);
  const approaching = dist(v, waypoint);
  const cap = searching ? 11 : RESPONSE[stars].speed;
  const closing = moving ? Math.max(0, Math.min(cap, p.vx * Math.sin(v.yaw) + p.vz * Math.cos(v.yaw))) : 0;
  const desired = Math.min(
    cap,
    Math.max(0, (d - stop) * 2.4 + closing),
    Math.abs(turn) > 0.65 ? 6 : Math.sqrt(35 * approaching + 40 + closing * closing)
  );
  const hold = d <= stop + 0.4 || (!direct && !patrol.path.length && approaching < 3);
  patrol.stalled = !hold && speed < 0.85 && d > 11 ? (patrol.stalled ?? 0) + dt : 0;
  if (patrol.stalled > 1.1) {
    patrol.reverseFor = 0.82;
    patrol.stalled = 0;
    patrol.refresh = 0;
  }
  patrol.reverseFor = Math.max(0, (patrol.reverseFor ?? 0) - dt);
  const reverse = !hold && (patrol.reverseFor > 0 || (Math.abs(turn) > 2.25 && speed < 6));
  return {
    throttle: hold ? 0 : reverse ? -0.48 : speed < desired ? 0.93 : -0.38,
    steer: Math.max(-1, Math.min(1, turn * (reverse ? 2 : -2))),
    handbrake: hold,
  };
}
function pursue(sim: WorldSimState, n: NpcState, dt: number, stop: number, goal: Point = sim.pursuit.last) {
  const o = n.officer!;
  const run = Math.min(dist(n, goal) - stop, (7.35 + 0.39 * sim.wantedLevel) * dt);
  o.running = false;
  n.yaw = facing(n, goal);
  if (run <= 0) return;
  // Keep the same detour side while passing a corner to avoid oscillation.
  o.turn = Math.max(0, o.turn - dt);
  for (const angle of [0, 0.48, -0.48, 0.96, -0.96, 1.47, -1.47, 1.95, -1.95]) {
    const yaw = n.yaw + angle * o.side;
    const next = offset(n, yaw, run);
    const ahead = offset(n, yaw, Math.max(0.56, run));
    if (!accessible(next) || !clearReach(sim, n, ahead, 0.32)) continue;
    if (
      sim.npcs.some(
        (b) => b !== n && b.officer && !b.isDead && dist(b, next) < 0.87 && dist(b, next) < dist(b, n)
      )
    )
      continue;
    if (angle < 0 && !o.turn) {
      o.side *= -1;
      o.turn = 0.6;
    }
    n.x = next.x;
    n.z = next.z;
    n.yaw = yaw;
    n.walkCycle += run * 2.1;
    o.running = true;
    return;
  }
}
// The officer approaches a real door rather than arresting through the
// bumper. Keep the selected side stable when the car rotates.
function door(v: VehicleState, from: Point) {
  const spec = vehicleSpec(v);
  const side = (from.x - v.x) * Math.cos(v.yaw) - (from.z - v.z) * Math.sin(v.yaw) >= 0 ? 1 : -1;
  const seat = offset(v, v.yaw, v.specId === 'city_bus' ? 3.98 : 0.48);
  return offset(seat, v.yaw + (side * Math.PI) / 2, spec.width * 0.5 + 0.62);
}
function searchGoal(sim: WorldSimState, n: Unit) {
  const s = sim.pursuit;
  if (s.hidden <= 1.1 || dist(n, s.last) > 10) return s.last;
  const a = s.lastYaw + n.officer.side * (0.8 + Math.floor(s.hidden / 3) * 1.35);
  const point = offset(s.last, a, 7);
  return accessible(point) && clearReach(sim, s.last, point, 0.35) ? point : s.last;
}
type Unit = NpcState & { officer: Officer };
const isUnit = (n: NpcState): n is Unit => !!n.officer;
function stepOfficer(
  sim: WorldSimState,
  n: Unit,
  dt: number,
  car: VehicleState | null,
  damage: (amount: number) => void
) {
  const s = sim.pursuit,
    p = sim.player,
    o = n.officer,
    stars = sim.wantedLevel;
  o.grabbing = false;
  o.emerging = Math.max(0, o.emerging - dt);
  o.flash = Math.max(0, o.flash - dt);
  o.stun = Math.max(0, o.stun - dt);
  o.cooldown = Math.max(0, o.cooldown - dt);
  if (n.isDead || n.knockdownTimer > 0 || n.y > 0.05 || o.stun > 0 || o.emerging > 0) {
    o.aim = 0;
    o.flash = 0;
    o.running = false;
    return false;
  }
  const d = dist(n, p);
  const visible = d < 46 && clearReach(sim, n, p, 0, p.inVehicleId);
  if (visible) reportPosition(sim);
  const slow = Math.hypot(p.vx, p.vz) < (car ? 2.6 : 5.4);
  const approach = car && visible ? door(car, n) : s.last;
  const canGrab =
    visible &&
    slow &&
    p.y < 1 &&
    dist(n, approach) < (car ? 1.05 : 1.68) &&
    (!car || clearReach(sim, n, approach, 0.18, car.id));
  o.grabbing = canGrab;
  const closeIn = slow && dist(n, approach) < (car ? 5.8 : 4);
  const fire = stars >= 2 && visible && d < 22 + stars * 1.8 && !canGrab && !closeIn;
  if (!fire) o.aim = 0;
  if (fire && o.cooldown <= 0 && !o.flash) {
    if (!o.aim) {
      o.aim = 1;
      o.shot = position(p);
    }
    o.aim = Math.max(0, o.aim - dt / (stars >= 5 ? 0.52 : 0.78));
    if (!o.aim) {
      // The telegraphed point stays fixed. Moving or getting behind cover can prevent a hit.
      o.cooldown = stars >= 5 ? 0.92 : stars >= 3 ? 1.4 : 1.75;
      if (s.lockout <= 0 && clearReach(sim, n, o.shot, 0, p.inVehicleId)) {
        o.flash = 0.14;
        s.lockout = 0.29;
        const hit = dist(o.shot, p) < (car ? 1.95 : 1.02) && p.y < 1.05;
        sim.events.push({ type: 'patrol_shot', x: n.x, z: n.z, intensity: hit ? 1 : 0 });
        if (hit) {
          if (car) {
            car.hp = Math.max(0, car.hp - 10);
            car.flashTimer = 0.13;
          } else damage(stars >= 5 ? 13 : 10);
          sim.combat.hurt = 0.34;
          sim.cameraTrauma = 0.18;
        }
      }
    }
  }
  if (o.aim || o.flash) {
    n.yaw = facing(n, o.shot);
    o.running = false;
  } else if (canGrab) {
    n.yaw = facing(n, p);
    o.running = false;
  } else {
    const block = o.home && sim.vehicles.find((v) => v.id === o.home && v.patrol?.block);
    if (block && d > 27) {
      o.running = false;
      n.yaw = facing(n, s.last);
    } else {
      const stop = visible ? (fire ? 9 : car ? 0.32 : 1.24) : 0.45;
      pursue(sim, n, dt, stop, visible ? approach : searchGoal(sim, n));
    }
  }
  return canGrab;
}
export function stepPursuit(
  sim: WorldSimState,
  dt: number,
  car: VehicleState | null,
  make: typeof createVehicle,
  damage: (amount: number) => void
) {
  const s = sim.pursuit,
    p = sim.player,
    stars = sim.wantedLevel;
  if (!stars) return false;
  s.lockout = Math.max(0, s.lockout - dt);
  s.footDelay -= dt;
  s.vehicleDelay -= dt;
  s.seen = false;
  const limits = RESPONSE[stars];
  const speed = Math.hypot(p.vx, p.vz);
  const reported = s.reported;
  s.reported = false;
  s.blockDelay = Math.max(0, s.blockDelay - dt);
  let deployed = 0,
    units = 0,
    hasBlock = false;
  sim.vehicles = sim.vehicles.filter((v) => {
    if (v.aiRole !== 'police') return true;
    const patrol = v.patrol;
    const d = dist(v, p);
    if (v.hp <= 0 || d > 218) return false;
    if (patrol?.block) {
      if (stars < 3 || hasBlock) return false;
      hasBlock = true;
    } else {
      // Parked units still count against the dispatch budget. A defeated or
      // stranded crew is relieved when the player has moved beyond the scene.
      if (patrol?.parked && d > 84) return false;
      if (deployed >= limits.cars) return false;
      deployed++;
    }
    if (patrol) patrol.age = (patrol.age ?? 0) + dt;
    // Empty vehicles have no eyes. A person posted at a checkpoint can
    // still spot the player independently and radio in a new position.
    if (!patrol?.parked && d < (car ? 74 : 40) && clearReach(sim, v, p, 0, v.id, p.inVehicleId))
      reportPosition(sim);
    return true;
  });
  sim.npcs = sim.npcs.filter((n) => {
    if (!n.officer) return true;
    if (n.isDead) return n.deathTimer > 20;
    if (dist(n, p) > 110 || units >= limits.officers) return false;
    units++;
    return true;
  });
  let grabbing = false;
  const riding = new Set<string>();
  for (const n of sim.npcs) {
    if (!isUnit(n) || n.isDead) continue;
    const home = n.officer.home
      ? sim.vehicles.find((v) => v.id === n.officer.home && v.patrol?.passenger === n.id)
      : undefined;
    const rejoin =
      home?.patrol &&
      !home.patrol.block &&
      car &&
      speed > 7 &&
      dist(p, n) > 14 &&
      n.knockdownTimer <= 0 &&
      n.officer.stun <= 0 &&
      n.officer.emerging <= 0 &&
      n.y < 0.05;
    if (rejoin && !s.seen && dist(n, p) < 46 && clearReach(sim, n, p, 0, p.inVehicleId)) reportPosition(sim);
    if (rejoin && s.seen && home?.patrol) {
      n.officer.aim = n.officer.flash = 0;
      n.officer.grabbing = false;
      const entry = door(home, n);
      pursue(sim, n, dt, 0.14, entry);
      if (dist(entry, n) < 0.9 && clearReach(sim, n, entry, 0.22, home.id)) {
        home.patrol.parked = false;
        home.patrol.passenger = undefined;
        home.patrol.refresh = 0;
        home.patrol.path = [];
        riding.add(n.id);
        units--;
      }
    } else if (stepOfficer(sim, n, dt, car, damage)) grabbing = true;
  }
  if (riding.size) sim.npcs = sim.npcs.filter((n) => !riding.has(n.id));
  if (!s.seen && !reported) s.hidden += dt;
  // Officers leave their car only when it is stopped, with a free side.
  // If everyone is behind cover, dispatch has no fresh coordinates.
  if (s.seen || reported) {
    if (s.vehicleDelay <= 0 && (deployed < limits.cars || stars >= 4)) {
      dispatchCar(sim, deployed, make);
      s.vehicleDelay = stars >= 4 ? 1.45 : 2.25;
    }
    if (car && stars >= 3 && !hasBlock && s.blockDelay <= 0) {
      const block = checkpoint(sim, make);
      s.blockDelay = block ? (stars >= 5 ? 6 : 10) : 0.65;
      if (block && units < limits.officers && dismount(sim, block, units)) units++;
    }
    if (units < limits.officers && s.footDelay <= 0 && (!car || speed < 5)) {
      const arrived = sim.vehicles
        .filter(
          (v) =>
            v.aiRole === 'police' &&
            v.patrol &&
            !v.patrol.parked &&
            Math.hypot(v.vx, v.vz) < 2.3 &&
            dist(v, p) < 19
        )
        .sort((a, b) => dist(a, p) - dist(b, p));
      const steppedOut = arrived.some((v) => dismount(sim, v, units));
      // A local beat officer may respond at the incident. After a high-speed
      // chase, let the cruisers arrive instead of creating an instant arrest.
      if (!steppedOut && (!car || reported || !deployed)) dispatchOfficer(sim, units);
      s.footDelay = steppedOut || !car || reported ? (stars >= 4 ? 1.35 : 2.1) : 0.25;
    }
  }
  if (s.hidden > 4.5) {
    sim.wantedHeat = Math.max(0, sim.wantedHeat - dt * 5);
    sim.wantedLevel = wantedStars(sim.wantedHeat);
    if (!sim.wantedLevel) {
      standDown(sim);
      sim.toastText = 'Pursuit ended';
      sim.toastTimer = 2.2;
      return false;
    }
  }
  s.arrest = grabbing ? Math.min(1, s.arrest + dt / 2.35) : Math.max(0, s.arrest - dt * 1.8);
  return s.arrest >= 1;
}
export function policeHud(sim: WorldSimState) {
  const s = sim.pursuit;
  let aim = 0;
  for (const n of sim.npcs) {
    const countdown = n.officer?.aim;
    if (countdown && !n.isDead && (!aim || countdown < aim)) aim = countdown;
  }
  const block = sim.vehicles.find((v) => v.patrol?.block);
  const p = sim.player;
  const ahead = block && (block.x - p.x) * Math.sin(p.yaw) + (block.z - p.z) * Math.cos(p.yaw) > 0;
  const searching = s.hidden > 1.1;
  return {
    arrest: s.arrest,
    searching,
    aim,
    checkpoint: ahead && block && p.inVehicleId ? Math.round(dist(p, block)) : 0,
    last: searching ? position(s.last) : null,
    suspended: wantedStars(s.suspendedHeat),
    probation: s.probation,
    escape: Math.min(1, s.hidden / (4.5 + Math.max(0, s.lostHeat - 15) / 5)),
    status: responseNames[sim.wantedLevel],
  };
}
