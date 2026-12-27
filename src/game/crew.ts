// Crews on the corners, gunfights and territory wars.
import { clearReach, moveNpc, resident } from './combat';
import { damageCar, wound } from './arsenal';
import { inCity, streetAccess } from './navigation';
import { isPointInTalasRiver } from './tarazMapData';
import { inWater } from './talas';
import { CREWS, ZONES, zoneAt, type CrewId, type Zone } from './streetPlaces';
import type { WorldSimState } from './vehiclePhysics';
import type { NpcState } from './types';

type Point = { x: number; z: number };
export interface Member {
  crew: CrewId;
  hostile: boolean;
  /** Fighting for a territory. */
  war: boolean;
  aim: number;
  cooldown: number;
  flash: number;
  shot: { x: number; y: number; z: number };
  side: number;
  running: boolean;
  turn: number;
}
export interface War {
  zone: string;
  wave: number;
  waves: number[];
  /** Pause before the next wave. */
  rest: number;
  away: number;
  defend: boolean;
}
export function crewState() {
  return {
    turf: Object.fromEntries(ZONES.map((z) => [z.id, z.owner])) as Record<string, CrewId>,
    war: null as War | null,
    /** Rival members put down recently in one zone. Three start a war. */
    heat: { zone: '', count: 0, left: 0 },
    raid: null as { zone: string; left: number } | null,
    raidIn: 420,
    spawnIn: 1.5,
    serial: 0,
    payIn: 60,
  };
}
export type CrewWorld = ReturnType<typeof crewState>;
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
const isMember = (n: NpcState): n is NpcState & { gang: Member } => !!n.gang;
const names: Record<CrewId, string[]> = {
  talas: ['Ерлан', 'Санжар', 'Тимур', 'Азамат'],
  cobra: ['Cobra', 'Мамба', 'Шип', 'Гюрза'],
  wolf: ['Wolf', 'Бөрі', 'Клык', 'Серый'],
};

function recruit(sim: WorldSimState, crew: CrewId, at: Point, war: boolean) {
  const c = sim.street.crew,
    i = c.serial++;
  const n = resident(0, at, Math.atan2(sim.player.x - at.x, sim.player.z - at.z), [at]);
  delete n.routeId;
  n.id = 'crew_' + i;
  n.name = names[crew][i % 4];
  n.roleLabel = CREWS[crew].name;
  n.appearance = crew === 'talas' ? 'crew_talas' : crew === 'cobra' ? 'crew_cobra' : 'crew_wolf';
  n.hp = n.maxHp = war ? 90 : 100;
  n.gang = {
    crew,
    hostile: war && crew !== 'talas',
    war,
    aim: 0,
    cooldown: 0.8 + (i % 5) * 0.3,
    flash: 0,
    shot: { x: 0, y: 0, z: 0 },
    side: i % 2 ? 1 : -1,
    running: false,
    turn: 0,
  };
  sim.npcs.push(n);
  return n;
}
/** A free place on foot, out of arm's reach but close enough to matter. */
function place(sim: WorldSimState, near: Point, from: number, to: number, seed: number): Point | null {
  for (let i = 0; i < 40; i++) {
    const a = seed * 2.4 + i * 1.7,
      r = from + ((i * 7) % 10) * 0.1 * (to - from);
    const raw = { x: near.x + Math.sin(a) * r, z: near.z + Math.cos(a) * r };
    const { point, road } = streetAccess(raw);
    // Stand on the pavement when the street is close by.
    const len = Math.hypot(road.x2 - road.x1, road.z2 - road.z1) || 1,
      side = (i % 2 ? 1 : -1) * (road.width / 2 + 2.4);
    const at =
      i < 24
        ? { x: point.x + ((road.z2 - road.z1) / len) * side, z: point.z - ((road.x2 - road.x1) / len) * side }
        : raw;
    const d = dist(at, near);
    if (d < from * 0.75 || d > to * 1.35 || !inCity(at) || isPointInTalasRiver(at.x, at.z, 1)) continue;
    if (!clearReach(sim, at, { x: at.x + 0.01, z: at.z }, 0.7)) continue;
    if (sim.npcs.some((n) => dist(n, at) < 1.5)) continue;
    return at;
  }
  return null;
}
const say = (sim: WorldSimState, text: string, time = 4) => {
  sim.toastText = text;
  sim.toastTimer = time;
};
const members = (sim: WorldSimState, war: boolean) =>
  sim.npcs.filter((n) => isMember(n) && n.gang.crew !== 'talas' && n.gang.war === war && !n.isDead);

export function startWar(sim: WorldSimState, zone: Zone, defend: boolean) {
  const c = sim.street.crew;
  c.war = { zone: zone.id, wave: 0, waves: defend ? [4, 5] : [4, 5, 6], rest: 2.5, away: 0, defend };
  c.heat = { zone: '', count: 0, left: 0 };
  if (defend) c.raid = null;
  for (const n of members(sim, false)) n.gang!.hostile = true;
  say(sim, defend ? 'Defend ' + zone.name + '!' : 'TERRITORY WAR · ' + zone.name, 4);
  sim.events.push({ type: 'war', x: sim.player.x, z: sim.player.z, intensity: 1 });
}
function endWar(sim: WorldSimState, won: boolean) {
  const c = sim.street.crew,
    war = c.war!;
  const zone = ZONES.find((z) => z.id === war.zone)!;
  c.war = null;
  if (won) {
    c.turf[zone.id] = 'talas';
    const prize = war.defend ? 8000 : 15000;
    sim.cashKzt += prize;
    sim.score += prize;
    sim.stats.respect = Math.min(100, sim.stats.respect + (war.defend ? 5 : 9));
    sim.stuntBanner = {
      title: war.defend ? zone.name + ' DEFENDED' : zone.name + ' IS YOURS',
      rewardKzt: prize,
      note: war.defend ? '+5 RESPECT' : '+9 RESPECT',
      remainingSec: 4,
    };
    sim.events.push({ type: 'turf_won', x: sim.player.x, z: sim.player.z, intensity: 1 });
    c.raidIn = Math.max(c.raidIn, 300);
  } else {
    if (war.defend) c.turf[zone.id] = zone.owner === 'talas' ? 'wolf' : zone.owner;
    say(sim, war.defend ? 'You lost ' + zone.name : 'You left the fight for ' + zone.name, 4);
  }
  sim.npcs = sim.npcs.filter((n) => !n.gang?.war || n.gang.crew === 'talas' || n.isDead);
}

/** A rival member was put down by the player. */
export function rivalDown(sim: WorldSimState, n: NpcState) {
  const g = n.gang;
  if (!g || g.crew === 'talas') return;
  sim.stats.respect = Math.min(100, sim.stats.respect + 0.6);
  const c = sim.street.crew;
  if (c.war) return;
  const zone = zoneAt(n.x, n.z);
  if (!zone || c.turf[zone.id] === 'talas') return;
  if (c.heat.zone !== zone.id) c.heat = { zone: zone.id, count: 0, left: 0 };
  c.heat.count++;
  c.heat.left = 45;
  if (c.heat.count >= 3) startWar(sim, zone, false);
  else say(sim, 'Rivals down in ' + zone.name + ' · ' + c.heat.count + ' of 3 for a territory war', 3);
}

export function stepCrew(sim: WorldSimState, dt: number, hurt: (amount: number) => void) {
  const c = sim.street.crew,
    p = sim.player,
    zone = zoneAt(p.x, p.z);
  // The dead are counted once.
  for (const n of sim.npcs)
    if (n.gang && n.isDead && !n.gang.turn) {
      n.gang.turn = 1;
      rivalDown(sim, n);
    }
  c.heat.left = Math.max(0, c.heat.left - dt);
  if (!c.heat.left) c.heat.count = 0;

  c.payIn -= dt;
  if (c.payIn <= 0) {
    c.payIn = 60;
    const held = ZONES.filter((z) => c.turf[z.id] === 'talas').length;
    sim.cashKzt += held * 150;
  }
  stepRaid(sim, zone, dt);
  if (c.war) stepWar(sim, dt);
  else populate(sim, zone, dt);

  sim.npcs = sim.npcs.filter((n) => {
    if (!n.gang) return true;
    if (n.isDead) return n.deathTimer > 14;
    return dist(n, p) < (n.gang.war ? 170 : 105);
  });
  for (const n of sim.npcs) if (isMember(n) && !n.isDead) act(sim, n, dt, hurt);
}

function populate(sim: WorldSimState, zone: Zone | undefined, dt: number) {
  const c = sim.street.crew,
    p = sim.player;
  c.spawnIn -= dt;
  if (c.spawnIn > 0) return;
  c.spawnIn = 2.4;
  if (!zone || sim.wantedLevel >= 4) return;
  const owner = c.turf[zone.id];
  const here = sim.npcs.filter((n) => n.gang?.crew === owner && !n.isDead).length;
  if (here >= (owner === 'talas' ? 2 : 3)) return;
  const at = place(sim, p, p.inVehicleId ? 46 : 32, p.inVehicleId ? 80 : 60, c.serial);
  if (at && zoneAt(at.x, at.z)?.id === zone.id) recruit(sim, owner, at, false);
}

function stepRaid(sim: WorldSimState, zone: Zone | undefined, dt: number) {
  const c = sim.street.crew;
  if (c.war || sim.activeMission || sim.sideJob) return;
  if (c.raid) {
    c.raid.left -= dt;
    if (zone?.id === c.raid.zone) return startWar(sim, zone, true);
    if (c.raid.left <= 0) {
      const lost = ZONES.find((z) => z.id === c.raid!.zone)!;
      c.turf[lost.id] = lost.owner === 'talas' ? 'wolf' : lost.owner;
      c.raid = null;
      say(sim, 'Rivals took ' + lost.name, 4);
    }
    return;
  }
  c.raidIn -= dt;
  if (c.raidIn > 0) return;
  c.raidIn = 420;
  // The home quarter around the station is never raided.
  const open = ZONES.filter((z) => z.id !== 'vokzal' && c.turf[z.id] === 'talas');
  if (!open.length) return;
  const target = open[c.serial % open.length];
  c.raid = { zone: target.id, left: 150 };
  say(sim, target.name + ' is under attack! Get there in time', 6);
  sim.events.push({ type: 'wanted_up', x: sim.player.x, z: sim.player.z, intensity: 1 });
}

function stepWar(sim: WorldSimState, dt: number) {
  const c = sim.street.crew,
    war = c.war!,
    p = sim.player;
  const zone = ZONES.find((z) => z.id === war.zone)!,
    [x0, z0, x1, z1] = zone.box;
  const out = Math.hypot(Math.max(x0 - p.x, 0, p.x - x1), Math.max(z0 - p.z, 0, p.z - z1));
  if (out > 55) {
    war.away += dt;
    if (war.away > 12) return endWar(sim, false);
    say(sim, 'Go back to ' + zone.name + ' · ' + Math.ceil(12 - war.away) + 's', 0.5);
    return;
  }
  war.away = 0;
  const left = members(sim, true).length;
  if (left > 0) return;
  if (war.wave >= war.waves.length) return endWar(sim, true);
  war.rest -= dt;
  if (war.rest > 0) return;
  const crew = war.defend ? (zone.owner === 'talas' ? 'wolf' : zone.owner) : c.turf[zone.id];
  let placed = 0;
  for (let i = 0; i < war.waves[war.wave]; i++) {
    const at = place(sim, p, 20, 34, c.serial + war.wave);
    if (!at) continue;
    recruit(sim, crew, at, true);
    placed++;
  }
  if (!placed) {
    war.rest = 1;
    return;
  }
  // A breather between waves, and two of your own turn up to help.
  if (war.wave > 0) p.armor = Math.min(p.maxArmor, p.armor + 25);
  const mates = sim.npcs.filter((n) => n.gang?.crew === 'talas' && !n.isDead).length;
  for (let i = mates; i < 2; i++) {
    const at = place(sim, p, 6, 12, c.serial + 5);
    if (at) recruit(sim, 'talas', at, true);
  }
  war.wave++;
  war.rest = 3.5;
  say(sim, 'Wave ' + war.wave + ' of ' + war.waves.length, 2.4);
}

function act(sim: WorldSimState, n: NpcState & { gang: Member }, dt: number, hurt: (amount: number) => void) {
  const g = n.gang,
    p = sim.player;
  g.flash = Math.max(0, g.flash - dt);
  g.cooldown = Math.max(0, g.cooldown - dt);
  g.running = false;
  if (n.impact || n.knockdownTimer > 0 || n.y > 0.05) {
    g.aim = 0;
    return;
  }
  // A fist fight already started keeps its own rules.
  if (n.reaction) {
    if (g.crew !== 'talas') g.hostile = true;
    n.reaction = undefined;
  }
  const mine = g.crew === 'talas';
  let foe: (Point & { y: number }) | undefined,
    enemy: NpcState | undefined,
    range = Infinity;
  if (mine) {
    for (const o of sim.npcs) {
      if (!o.gang || o.gang.crew === 'talas' || !o.gang.hostile || o.isDead || o.knockdownTimer > 0) continue;
      const d = dist(o, n);
      if (d < 34 && d < range) {
        range = d;
        enemy = o;
      }
    }
    foe = enemy && { x: enemy.x, y: 1.1, z: enemy.z };
  } else {
    const d = dist(p, n);
    // Showing a gun up close on their corner is enough of an insult.
    const drawn = sim.street.arms.held !== 'fists' && sim.street.arms.held !== 'spray' && !p.inVehicleId;
    if (!g.hostile && drawn && d < 8 && clearReach(sim, n, p, 0, p.inVehicleId)) g.hostile = true;
    if (g.hostile && !g.war && d > 70) g.hostile = false;
    if (g.hostile && !sim.respawnBanner && !inWater(p)) {
      range = d;
      foe = { x: p.x, y: p.y + 1.1, z: p.z };
      for (const o of sim.npcs)
        if (o.gang?.crew === 'talas' && !o.isDead && dist(o, n) < range * 0.6) {
          range = dist(o, n);
          enemy = o;
          foe = { x: o.x, y: 1.1, z: o.z };
        }
    }
  }
  if (!foe) {
    g.aim = 0;
    // Your own people drift along with you during a fight or when you are close.
    if (mine && g.war && dist(p, n) > 7) walk(sim, n, p, 5.6, dt);
    return;
  }
  const see = range < 42 && clearReach(sim, n, foe, 0, p.inVehicleId);
  const bearing = Math.atan2(foe.x - n.x, foe.z - n.z);
  if (g.aim > 0) {
    // The aim point is fixed when the gun comes up. Keep moving and it misses.
    n.yaw = Math.atan2(g.shot.x - n.x, g.shot.z - n.z);
    g.aim = Math.max(0, g.aim - dt);
    if (g.aim > 0) return;
    g.flash = 0.1;
    g.cooldown = 1 + ((n.id.length + sim.street.crew.serial) % 4) * 0.22;
    sim.events.push({ type: 'patrol_shot', x: n.x, z: n.z, intensity: 0 });
    sim.street.arms.tracers.push({
      x: n.x,
      y: 1.4,
      z: n.z,
      tx: g.shot.x,
      ty: g.shot.y,
      tz: g.shot.z,
      age: 0,
      by: n.id,
    });
    if (!clearReach(sim, n, g.shot, 0, p.inVehicleId)) return;
    if (enemy) {
      if (dist(enemy, g.shot) < 1.4) {
        wound(sim, enemy, mine ? 24 : 16, n, false);
      }
    } else if (dist(p, g.shot) < (p.inVehicleId ? 2 : 0.95) && Math.abs(p.y + 1.1 - g.shot.y) < 1.4) {
      const car = sim.vehicles.find((v) => v.id === p.inVehicleId);
      if (car) damageCar(sim, car, 6);
      else hurt(7);
      sim.combat.hurt = 0.3;
      sim.events.push({ type: 'player_hit', x: p.x, z: p.z, intensity: 4 });
    }
    return;
  }
  if (see && range < 24 && g.cooldown <= 0) {
    n.yaw = bearing;
    g.aim = 0.78;
    g.shot = { ...foe };
    return;
  }
  if (!see || range > 15) walk(sim, n, foe, 5.2, dt);
  else {
    // Sidestep between shots instead of standing in the open.
    n.yaw = bearing;
    if (moveNpc(sim, n, 0, g.side * 1.5 * dt)) {
      g.running = true;
      n.walkCycle += 1.5 * dt * 2.4;
    } else g.side *= -1;
  }
}
function walk(sim: WorldSimState, n: NpcState & { gang: Member }, to: Point, speed: number, dt: number) {
  n.yaw = Math.atan2(to.x - n.x, to.z - n.z);
  const step = speed * dt;
  n.gang.running = true;
  n.walkCycle += step * 1.7;
  if (moveNpc(sim, n, step, 0)) return;
  for (const side of [n.gang.side, -n.gang.side])
    if (moveNpc(sim, n, step * 0.2, side * step)) {
      n.gang.side = side;
      return;
    }
}
