// Weapons, hitscan, rockets, burning cars and explosions.
import { clearReach, fright, moveNpc } from './combat';
import { bulletHole } from './damage/crash';
import { buffet, burst } from './damage/wear';
import { vehicleSpec } from './response';
import { collisionIndex } from './spatial';
import { carStruck, groundStruck, wallStruck, type Struck } from './surfaces';
import { inWater } from './talas';
import type { WorldSimState } from './vehiclePhysics';
import type { AABB, InputState, NpcState, VehicleState } from './types';

export type WeaponId = 'fists' | 'pistol' | 'smg' | 'shotgun' | 'rifle' | 'rocket' | 'spray';
export interface WeaponSpec {
  id: WeaponId;
  name: string;
  damage: number;
  /** Seconds between shots. */
  every: number;
  clip: number;
  reload: number;
  range: number;
  spread: number;
  pellets?: number;
  auto?: boolean;
  /** May be fired from a car window. */
  driveBy?: boolean;
  price: number;
  /** Rounds in one box from the shop. */
  box: number;
}
export const WEAPONS: WeaponSpec[] = [
  {
    id: 'fists',
    name: 'Fists',
    damage: 0,
    every: 0,
    clip: 0,
    reload: 0,
    range: 0,
    spread: 0,
    price: 0,
    box: 0,
  },
  {
    id: 'pistol',
    name: 'Pistol',
    damage: 27,
    every: 0.26,
    clip: 12,
    reload: 1,
    range: 58,
    spread: 0.012,
    driveBy: true,
    price: 6000,
    box: 60,
  },
  {
    id: 'smg',
    name: 'SMG',
    damage: 15,
    every: 0.085,
    clip: 32,
    reload: 1.25,
    range: 46,
    spread: 0.034,
    auto: true,
    driveBy: true,
    price: 14000,
    box: 160,
  },
  {
    id: 'shotgun',
    name: 'Shotgun',
    damage: 15,
    every: 0.82,
    clip: 6,
    reload: 1.7,
    range: 26,
    spread: 0.085,
    pellets: 8,
    price: 18000,
    box: 30,
  },
  {
    id: 'rifle',
    name: 'AK rifle',
    damage: 31,
    every: 0.115,
    clip: 30,
    reload: 1.5,
    range: 95,
    spread: 0.02,
    auto: true,
    price: 32000,
    box: 120,
  },
  {
    id: 'rocket',
    name: 'Rocket launcher',
    damage: 150,
    every: 1.5,
    clip: 1,
    reload: 1.6,
    range: 120,
    spread: 0,
    price: 75000,
    box: 6,
  },
  {
    id: 'spray',
    name: 'Spray can',
    damage: 0,
    every: 0,
    clip: 0,
    reload: 0,
    range: 4,
    spread: 0,
    price: 0,
    box: 0,
  },
];
export const weaponSpec = (id: WeaponId) => WEAPONS.find((w) => w.id === id)!;

export interface Tracer {
  x: number;
  y: number;
  z: number;
  tx: number;
  ty: number;
  tz: number;
  age: number;
  /** Set when somebody else has fired. */
  by?: string;
}
export interface Rocket {
  x: number;
  y: number;
  z: number;
  dx: number;
  dy: number;
  dz: number;
  left: number;
}
export function arsenalState() {
  return {
    held: 'fists' as WeaponId,
    owned: ['fists', 'spray'] as WeaponId[],
    /** Rounds carried in total, the loaded clip included. */
    ammo: { pistol: 0, smg: 0, shotgun: 0, rifle: 0, rocket: 0 } as Record<string, number>,
    clip: 0,
    reload: 0,
    cooldown: 0,
    flash: 0,
    recoil: 0,
    aiming: false,
    /** Mouse aiming, over the shoulder. */
    precise: false,
    pitch: 0,
    /** Hands stay up for a moment after a shot. */
    ready: 0,
    skill: 0,
    endless: false,
    /** Whoever the sights are locked on. */
    target: null as string | null,
    tracers: [] as Tracer[],
    rockets: [] as Rocket[],
  };
}
export type Arsenal = ReturnType<typeof arsenalState>;
export const armed = (a: Arsenal) => a.held !== 'fists' && a.held !== 'spray';

export function holdWeapon(sim: WorldSimState, id: WeaponId) {
  const a = sim.street.arms;
  if (!a.owned.includes(id) || a.held === id) return false;
  a.held = id;
  a.reload = a.flash = a.recoil = 0;
  a.cooldown = 0.18;
  a.clip = Math.min(weaponSpec(id).clip, a.ammo[id] ?? 0);
  sim.combat.swing = null;
  return true;
}
export function cycleWeapon(sim: WorldSimState, step: number) {
  const a = sim.street.arms;
  const list = WEAPONS.map((w) => w.id).filter((id) => a.owned.includes(id));
  const at = list.indexOf(a.held);
  holdWeapon(sim, list[(at + step + list.length) % list.length]);
}
export function giveWeapon(sim: WorldSimState, id: WeaponId, rounds: number) {
  const a = sim.street.arms;
  if (!a.owned.includes(id)) a.owned.push(id);
  if (id in a.ammo) a.ammo[id] = Math.min(9999, a.ammo[id] + rounds);
  if (a.held === id && !a.clip) a.clip = Math.min(weaponSpec(id).clip, a.ammo[id]);
}

// ---- Ballistics. A flat ray with a height profile is enough for a city of boxes.
export interface Hit {
  kind: 'npc' | 'car' | 'wall' | 'none';
  npc?: NpcState;
  car?: VehicleState;
  /** The wall that was hit. Without one a 'wall' is the ground. */
  box?: AABB;
  x: number;
  y: number;
  z: number;
  d: number;
}
/** Distance along the ray at which it enters a rotated box, or Infinity. */
function enter(
  ox: number,
  oz: number,
  dx: number,
  dz: number,
  x: number,
  z: number,
  hw: number,
  hd: number,
  yaw: number
) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  let near = 0,
    far = Infinity;
  for (const [u, v, r] of [
    [c, -s, hw],
    [s, c, hd],
  ]) {
    const start = (ox - x) * u + (oz - z) * v,
      dir = dx * u + dz * v;
    if (Math.abs(dir) < 1e-7) {
      if (Math.abs(start) > r) return Infinity;
      continue;
    }
    const t0 = (-r - start) / dir,
      t1 = (r - start) / dir;
    near = Math.max(near, Math.min(t0, t1));
    far = Math.min(far, Math.max(t0, t1));
    if (near > far) return Infinity;
  }
  return near;
}
export function trace(
  sim: WorldSimState,
  from: { x: number; y: number; z: number },
  yaw: number,
  pitch: number,
  range: number,
  skipCar?: string | null,
  skipNpc?: string
): Hit {
  const dx = Math.sin(yaw),
    dz = Math.cos(yaw),
    slope = Math.tan(pitch);
  let d = range,
    kind: Hit['kind'] = 'none',
    npc: NpcState | undefined,
    car: VehicleState | undefined,
    box: AABB | undefined;
  if (slope < 0 && -from.y / slope < d) {
    d = -from.y / slope;
    kind = 'wall';
  }
  for (const b of collisionIndex(sim.aabbs).range(
    from.x + (dx * range) / 2,
    from.z + (dz * range) / 2,
    range / 2 + 1
  )) {
    const at = enter(
      from.x,
      from.z,
      dx,
      dz,
      (b.minX + b.maxX) / 2,
      (b.minZ + b.maxZ) / 2,
      (b.maxX - b.minX) / 2,
      (b.maxZ - b.minZ) / 2,
      b.yaw ?? 0
    );
    if (at < d && from.y + slope * at < b.height) {
      d = at;
      kind = 'wall';
      box = b;
    }
  }
  for (const v of sim.vehicles) {
    if (v.id === skipCar) continue;
    const spec = vehicleSpec(v);
    const at = enter(from.x, from.z, dx, dz, v.x, v.z, spec.width / 2, spec.length / 2, v.yaw);
    const h = from.y + slope * at;
    if (at < d && h > v.y && h < v.y + spec.height) {
      d = at;
      kind = 'car';
      car = v;
    }
  }
  for (const n of sim.npcs) {
    if (n.isDead || n.inPlayerVehicle || n.id === skipNpc) continue;
    const rx = n.x - from.x,
      rz = n.z - from.z,
      at = rx * dx + rz * dz;
    if (at <= 0 || at - 0.3 > d) continue;
    if (Math.abs(rx * dz - rz * dx) > 0.46) continue;
    const h = from.y + slope * at,
      tall = n.knockdownTimer > 0 || n.impact?.down ? 0.7 : 1.95;
    if (h < n.y || h > n.y + tall) continue;
    d = Math.max(0, at - 0.3);
    kind = 'npc';
    npc = n;
  }
  return {
    kind,
    npc: kind === 'npc' ? npc : undefined,
    car: kind === 'car' ? car : undefined,
    box: kind === 'wall' ? box : undefined,
    d,
    x: from.x + dx * d,
    y: from.y + slope * d,
    z: from.z + dz * d,
  };
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** Anyone it is fair to lock on to: threats first, then whoever is closest to the sights. */
export function pickTarget(sim: WorldSimState, yaw: number, range: number, cone: number) {
  const p = sim.player;
  let best: NpcState | undefined,
    score = Infinity;
  for (const n of sim.npcs) {
    if (n.isDead || n.inPlayerVehicle || n.role === 'friend' || n.recruited || n.gang?.crew === 'talas')
      continue;
    const dx = n.x - p.x,
      dz = n.z - p.z,
      d = Math.hypot(dx, dz);
    if (d > range || d < 0.4) continue;
    const off = Math.abs(wrap(Math.atan2(dx, dz) - yaw));
    if (off > cone) continue;
    const threat =
      (n.officer && sim.wantedLevel > 0) || n.gang?.hostile || (n.reaction && !n.reaction.fleeing);
    const rank = d * 0.4 + off * 26 - (threat ? 40 : 0);
    if (rank >= score || !clearReach(sim, p, n, 0, p.inVehicleId)) continue;
    best = n;
    score = rank;
  }
  return best;
}

// ---- Damage
/** Crowds scatter from gunfire. */
export function panic(sim: WorldSimState, x: number, z: number, radius: number) {
  for (const n of sim.npcs) {
    if (n.officer || n.gang || n.role === 'friend' || n.isDead || n.knockdownTimer > 0 || n.impact?.down)
      continue;
    if (Math.hypot(n.x - x, n.z - z) > radius) continue;
    if (n.reaction?.panic) {
      n.reaction.anger = 7;
      // The next bang keeps those down who are down already.
      if (n.reaction.cower) n.reaction.rest = Math.max(n.reaction.rest, 1.4);
      continue;
    }
    // Most people run. Every fifth ducks where they stand and holds their head first.
    let h = 11;
    for (const ch of n.id) h = (h * 33 + ch.charCodeAt(0)) % 9973;
    const cower = h % 5 === 0 && Math.hypot(n.x - x, n.z - z) > 3;
    n.reaction = fright(n, 6 + (n.id.length % 3), cower ? 2.2 + (h % 7) * 0.3 : 0);
  }
}
/** Bullet or blast damage to a person. Returns the wanted heat it is worth. */
export function wound(
  sim: WorldSimState,
  n: NpcState,
  damage: number,
  from: { x: number; z: number },
  byPlayer: boolean,
  knock = false
) {
  if (n.isDead || n.role === 'friend') return 0;
  n.hp = Math.max(0, n.hp - damage);
  const killed = n.hp <= 0,
    down = killed || knock;
  n.yaw = Math.atan2(from.x - n.x, from.z - n.z);
  n.greetPauseTimer = n.pauseTimer = 0;
  if (n.y <= 0.05) {
    n.y = n.vy = n.vx = n.vz = n.rotX = n.rotZ = 0;
    n.impact = { age: 0, hold: 0, down, push: down ? 0.7 : 0.08, kind: 'shot', from: n.yaw };
    n.knockdownTimer = down && !killed ? 1.95 : 0;
  }
  if (n.officer) {
    n.officer.stun = Math.max(n.officer.stun, 0.22);
    n.officer.aim = n.officer.flash = 0;
  }
  if (n.gang && byPlayer && n.gang.crew !== 'talas') n.gang.hostile = true;
  if (killed) {
    n.isDead = true;
    n.deathTimer = 28;
    n.reaction = undefined;
    n.recruited = false;
    sim.events.push({ type: 'pedestrian_dead', melee: true, x: n.x, z: n.z, intensity: 10 });
    if (byPlayer) {
      sim.cashKzt += 300;
      sim.score += 150;
      sim.combat.kills++;
    }
  }
  if (sim.activeDialogue?.npcId === n.id) sim.activeDialogue = null;
  return n.gang ? (killed ? 7 : 3) : n.officer ? (killed ? 34 : 22) : killed ? 26 : 16;
}
export function damageCar(sim: WorldSimState, v: VehicleState, amount: number) {
  if (v.wreck || amount <= 0) return;
  v.hp = Math.max(0, v.hp - amount * (v.tune?.armour ? 0.6 : 1));
  v.flashTimer = Math.max(v.flashTimer, 0.06);
  if (v.hp <= 0 && !v.occupiedByPlayer) explodeCar(sim, v);
}
function explodeCar(sim: WorldSimState, v: VehicleState) {
  if (v.wreck) return;
  v.wreck = { age: 0, role: v.aiRole === 'traffic' && !v.ambient ? 'traffic' : 'none' };
  v.hp = 0;
  v.burn = undefined;
  v.vx = v.vz = v.throttle = 0;
  v.vy = 4.6;
  v.y = Math.max(v.y, 0.1);
  if (v.aiRole !== 'target') v.aiRole = v.aiRole === 'police' ? 'police' : 'none';
  v.driver = undefined;
  burst(sim, v);
  const spec = vehicleSpec(v);
  blast(sim, v.x, v.y + 0.8, v.z, 7.5, 150, true, v.id, {
    // What burns is petrol, and a bus carries more of it than a motorbike.
    size: v.specId === 'city_bmx' ? 0.4 : Math.max(0.62, Math.min(1.6, (spec.mass / 1450) ** 0.27)),
    paint: v.customColor ?? spec.primaryColor,
  });
}
export function blast(
  sim: WorldSimState,
  x: number,
  y: number,
  z: number,
  radius: number,
  power: number,
  byPlayer: boolean,
  skip?: string,
  look: { size: number; paint?: number } = { size: 0.85 }
) {
  const p = sim.player,
    away = Math.hypot(p.x - x, p.z - z);
  sim.events.push({ type: 'explosion', x, y, z, intensity: radius, ...look });
  for (const n of [...sim.npcs]) {
    const d = Math.hypot(n.x - x, n.z - z);
    if (d > radius || n.isDead || n.role === 'friend' || n.inPlayerVehicle) continue;
    const k = 1 - (d / radius) * 0.75;
    wound(sim, n, power * k, { x, z }, byPlayer, true);
    n.impact = undefined;
    n.reaction = undefined;
    const inv = 1 / Math.max(0.6, d);
    n.vx = (n.x - x) * inv * 9 * k;
    n.vz = (n.z - z) * inv * 9 * k;
    n.vy = 7 * k;
    n.y = 0.2;
    if (!n.isDead) n.knockdownTimer = 3;
  }
  // Collect first: one car can set off the next.
  const caught = sim.vehicles.filter(
    (v) => v.id !== skip && !v.wreck && Math.hypot(v.x - x, v.z - z) < radius
  );
  for (const v of caught) {
    const d = Math.hypot(v.x - x, v.z - z),
      k = 1 - d / (radius * 1.15),
      heavy = Math.min(1, 1500 / vehicleSpec(v).mass);
    v.vx += ((v.x - x) / Math.max(1, d)) * 11 * k * heavy;
    v.vz += ((v.z - z) / Math.max(1, d)) * 11 * k * heavy;
    buffet(sim, v, x, z, k);
    damageCar(sim, v, power * 0.62 * k);
  }
  if (!p.inVehicleId && away < radius && Math.abs(p.y - y) < radius) {
    const k = 1 - away / radius;
    sim.street.hurt(sim, 105 * k);
    p.shoveX = ((p.x - x) / Math.max(0.6, away)) * 13 * k;
    p.shoveZ = ((p.z - z) / Math.max(0.6, away)) * 13 * k;
    p.vy = 5 * k;
    p.isGrounded = false;
  }
  panic(sim, x, z, 45);
}

/** What a shot in this direction has struck, for sparks, splinters and sounds. */
export function markOf(hit: Hit, yaw: number, pitch: number): Struck | null {
  const way = { dx: Math.sin(yaw), dz: Math.cos(yaw), slope: Math.tan(pitch) };
  if (hit.kind === 'none') return null;
  if (hit.npc) return { surface: 'cloth', x: hit.x, y: hit.y, z: hit.z, nx: -way.dx, ny: 0, nz: -way.dz };
  if (hit.car) return carStruck(hit.car, hit, way);
  return hit.box ? wallStruck(hit.box, hit) : groundStruck(hit.x, hit.z);
}

/** One trigger pull from the player. */
function shoot(sim: WorldSimState, yaw: number, pitch: number, height: number) {
  const a = sim.street.arms,
    p = sim.player,
    w = weaponSpec(a.held);
  const car = p.inVehicleId;
  const side = car ? 0 : 0.2;
  const from = {
    x: p.x + Math.sin(yaw) * (car ? 0 : 0.35) - Math.cos(yaw) * side,
    y: p.y + height,
    z: p.z + Math.cos(yaw) * (car ? 0 : 0.35) + Math.sin(yaw) * side,
  };
  // From a car the bullet is seen leaving by the window the hand is in.
  const vehicle = car ? sim.vehicles.find((v) => v.id === car) : undefined,
    aim = vehicle ? wrap(yaw - vehicle.yaw) : 0,
    muzzle = vehicle && aim > -0.7 && !vehicleSpec(vehicle).twoWheels ? vehicleSpec(vehicle).width / 2 + 0.2 : 0,
    seen = {
      x: from.x + (vehicle ? Math.cos(vehicle.yaw) * muzzle + Math.sin(yaw) * 0.5 : 0),
      z: from.z + (vehicle ? -Math.sin(vehicle.yaw) * muzzle + Math.cos(yaw) * 0.5 : 0),
    };
  a.cooldown = w.every;
  a.flash = 0.055;
  a.recoil = 1;
  a.ready = 1.6;
  if (!a.endless) a.ammo[a.held]--;
  a.clip--;
  sim.events.push({ type: 'gunshot', x: p.x, z: p.z, intensity: WEAPONS.indexOf(w) });
  let heat = 0;
  if (a.held === 'rocket') {
    const c = Math.cos(pitch);
    a.rockets.push({
      ...from,
      dx: Math.sin(yaw) * c,
      dy: Math.sin(pitch),
      dz: Math.cos(yaw) * c,
      left: w.range,
    });
    heat = 12;
  } else {
    // Practice tightens the pattern, as does taking time to aim.
    const spread = w.spread * (a.aiming ? 0.55 : 1) * (1 - a.skill * 0.004);
    let touched = false;
    for (let i = 0; i < (w.pellets ?? 1); i++) {
      const sy = yaw + (sim.street.random() - 0.5) * 2 * spread,
        sp = pitch + (sim.street.random() - 0.5) * 2 * spread * 0.7;
      const hit = trace(sim, from, sy, sp, w.range, car);
      if (i < 5) a.tracers.push({ ...seen, y: from.y, tx: hit.x, ty: hit.y, tz: hit.z, age: 0 });
      const fade = 1 - 0.45 * (hit.d / w.range);
      if (hit.npc) {
        heat = Math.max(
          heat,
          wound(sim, hit.npc, Math.round(w.damage * fade), p, true, !!w.pellets && i > 3)
        );
        touched = true;
      } else if (hit.car) {
        damageCar(sim, hit.car, w.damage * 0.42 * fade);
        const spec = vehicleSpec(hit.car);
        heat = Math.max(heat, spec.isPolice ? 26 : hit.car.aiRole === 'none' ? 0 : 10);
        if (hit.car.aiRole === 'traffic') hit.car.aiSpeedTarget = 24;
      }
      const mark = markOf(hit, sy, sp);
      if (mark && hit.car && !hit.car.wreck) bulletHole(sim, hit.car, mark.surface, mark);
      if (mark) sim.events.push({ type: 'ricochet', ...mark, car: hit.car?.id, intensity: hit.npc ? 1 : 0 });
    }
    if (touched) a.skill = Math.min(100, a.skill + 0.35);
  }
  panic(sim, p.x, p.z, 30);
  // Firing in public is reported only when someone is there to hear it.
  const heard = sim.npcs.some(
    (n) => !n.isDead && !n.gang && n.role !== 'friend' && Math.hypot(n.x - p.x, n.z - p.z) < 26
  );
  return heat || (heard && !sim.wantedLevel ? 2.5 : 0);
}

export function stepArsenal(
  sim: WorldSimState,
  input: InputState,
  dt: number,
  report: (heat: number) => void
) {
  const a = sim.street.arms,
    p = sim.player,
    w = weaponSpec(a.held);
  a.flash = Math.max(0, a.flash - dt);
  a.recoil = Math.max(0, a.recoil - dt * 7);
  a.cooldown = Math.max(0, a.cooldown - dt);
  a.ready = Math.max(0, a.ready - dt);
  if (a.tracers.length) a.tracers = a.tracers.filter((t) => (t.age += dt) < 0.07);
  stepRockets(sim, dt, report);
  if (input.weaponSlot !== undefined) {
    const id = WEAPONS[input.weaponSlot]?.id;
    if (id) holdWeapon(sim, id);
  } else if (input.weaponStep) cycleWeapon(sim, input.weaponStep);

  const car = !!p.inVehicleId;
  a.target = null;
  a.aiming = armed(a) && !!input.aim && !p.isSitting && !inWater(p) && (!car || !!w.driveBy);
  a.precise = a.aiming && !!input.precise;
  if (!armed(a)) return;
  if (a.reload > 0) {
    a.reload = Math.max(0, a.reload - dt);
    if (!a.reload) a.clip = Math.min(w.clip, a.ammo[a.held]);
    return;
  }
  if (a.clip <= 0) {
    if (a.ammo[a.held] > 0 || a.endless) {
      if (a.endless) a.ammo[a.held] = Math.max(a.ammo[a.held], w.clip);
      a.reload = w.reload * (1 - a.skill * 0.003);
    } else if (input.fire || input.hitJustPressed) {
      sim.toastText = 'Out of ammo · visit the Arsenal shop';
      sim.toastTimer = 1.6;
      if (input.hitJustPressed) sim.events.push({ type: 'dry_fire', x: p.x, z: p.z, intensity: 1 });
    }
    return;
  }
  // Keyboard and touch lock on. The body turns to the target, the camera follows.
  const view = input.viewYaw ?? p.yaw;
  let yaw = car ? view : p.yaw,
    pitch = 0,
    height = car ? 1.05 : 1.42;
  const lock = input.focus && !input.precise;
  const wants = input.hitJustPressed || (!!input.fire && (w.auto || !a.cooldown));
  if (input.precise && input.aimYaw !== undefined) {
    yaw = input.aimYaw;
    pitch = input.aimPitch ?? 0;
  }
  if (lock || (wants && !input.precise)) {
    const n = pickTarget(sim, yaw, w.range * 0.8, lock ? 1.1 : car ? 0.42 : 0.5);
    if (n) {
      a.target = n.id;
      const flat = Math.hypot(n.x - p.x, n.z - p.z);
      yaw = Math.atan2(n.x - p.x, n.z - p.z);
      pitch = Math.atan2(n.y + (n.knockdownTimer > 0 ? 0.3 : 1.15) - p.y - height, flat);
      if (!car) p.yaw += wrap(yaw - p.yaw) * (1 - Math.exp(-(wants ? 40 : 12) * dt));
    }
  } else if (input.precise && !car) {
    // Small magnetism so a moving target is catchable with a mouse.
    const n = pickTarget(sim, yaw, w.range, 0.045);
    if (n && Math.abs(pitch) < 0.2) {
      const flat = Math.hypot(n.x - p.x, n.z - p.z),
        to = Math.atan2(n.x - p.x, n.z - p.z);
      yaw += wrap(to - yaw) * 0.6;
      const up = Math.atan2(n.y + 1.1 - p.y - height, flat);
      if (Math.abs(up - pitch) < 0.05) pitch += (up - pitch) * 0.6;
    }
  }
  a.pitch = pitch;
  if (!wants || a.cooldown > 0 || p.isSitting || inWater(p)) return;
  if (car && !w.driveBy) {
    sim.toastText = 'Use the pistol or SMG from a car';
    sim.toastTimer = 1.4;
    a.cooldown = 0.6;
    return;
  }
  report(shoot(sim, yaw, pitch, height));
}

function stepRockets(sim: WorldSimState, dt: number, report: (heat: number) => void) {
  const a = sim.street.arms;
  if (!a.rockets.length) return;
  a.rockets = a.rockets.filter((r) => {
    const step = 46 * dt;
    const hit = trace(
      sim,
      r,
      Math.atan2(r.dx, r.dz),
      Math.asin(Math.max(-0.99, Math.min(0.99, r.dy))),
      step + 0.4,
      sim.player.inVehicleId
    );
    r.left -= step;
    if (hit.kind !== 'none' || r.left <= 0) {
      blast(sim, hit.x, Math.max(0.6, hit.y), hit.z, 8.5, 190, true);
      report(24);
      return false;
    }
    r.x += r.dx * step;
    r.y += r.dy * step;
    r.z += r.dz * step;
    return true;
  });
}

/** Badly damaged cars catch fire, then blow up. Wrecks clear once nobody is looking. */
export function stepWrecks(sim: WorldSimState, dt: number) {
  const p = sim.player;
  for (const v of sim.vehicles) {
    if (v.wreck) {
      v.wreck.age += dt;
      continue;
    }
    if (v.hp > v.maxHp * 0.14) {
      v.burn = undefined;
      continue;
    }
    if (v.hp <= 0) {
      if (!v.occupiedByPlayer) explodeCar(sim, v);
      continue;
    }
    if (v.burn === undefined) {
      v.burn = 5;
      if (v.occupiedByPlayer) {
        sim.toastText = 'ENGINE FIRE · get out with [F]!';
        sim.toastTimer = 3;
      }
    }
    v.burn -= dt;
    if (v.burn <= 0) {
      const inside = v.occupiedByPlayer;
      explodeCar(sim, v);
      if (inside) sim.player.hp = 0;
    }
  }
  sim.vehicles = sim.vehicles.filter((v) => {
    if (!v.wreck || v.wreck.age < 18) return true;
    if (Math.hypot(v.x - p.x, v.z - p.z) < 60) return v.wreck.age < 60 || !v.ambient;
    if (v.ambient || v.aiRole === 'police' || v.aiRole === 'target' || v.id.startsWith('ambient'))
      return false;
    // Cars that belong to the city are back at the curb when you return.
    Object.assign(v, {
      aiRole: v.wreck.role,
      wreck: undefined,
      burn: undefined,
      damage: undefined,
      hp: v.maxHp,
      y: 0,
      vy: 0,
      customColor: null,
      pitchAngle: 0,
      rollAngle: 0,
    });
    return true;
  });
}
export { moveNpc };
