import { vehicleSpec } from './response';
import { inWater } from './talas';
import { collisionIndex } from './spatial';
import { isPointInTalasRiver, VEHICLE_SPECS, WORLD_PLAY_BOUNDS } from './tarazMapData';
import type { WorldSimState } from './vehiclePhysics';
import type { InputState, NpcState } from './types';

type Point = { x: number; z: number };
// Attack tuning. Times are seconds, reach and knockback are metres.
// Contact is measured from the press, duration includes recovery (excludes local hit-stop).
// The animation and simulation both use this table. Keep 0 < contact < duration.
export const MELEE = {
  jab: { damage: 15, contact: 0.085, duration: 0.275, reach: 1.95, push: 0.12, stop: 0.03, down: false },
  cross: { damage: 19, contact: 0.12, duration: 0.32, reach: 2.06, push: 0.16, stop: 0.036, down: false },
  hook: { damage: 28, contact: 0.185, duration: 0.49, reach: 2.22, push: 0.78, stop: 0.055, down: true },
  kick: { damage: 34, contact: 0.245, duration: 0.62, reach: 2.32, push: 1.05, stop: 0.055, down: true },
  lead: { damage: 12, contact: 0.067, duration: 0.219, reach: 1.79, push: 0.07, stop: 0.022, down: false },
  body: { damage: 17, contact: 0.093, duration: 0.25, reach: 1.84, push: 0.1, stop: 0.029, down: false },
  overhand: { damage: 30, contact: 0.17, duration: 0.46, reach: 2.01, push: 0.64, stop: 0.046, down: true },
  palm: { damage: 15, contact: 0.11, duration: 0.28, reach: 1.87, push: 0.1, stop: 0.025, down: false },
  low: { damage: 20, contact: 0.155, duration: 0.36, reach: 2.12, push: 0.15, stop: 0.037, down: false },
  round: { damage: 32, contact: 0.228, duration: 0.55, reach: 2.28, push: 0.89, stop: 0.052, down: true },
  knee: { damage: 37, contact: 0.21, duration: 0.56, reach: 1.83, push: 0.93, stop: 0.062, down: true },
  shove: { damage: 24, contact: 0.12, duration: 0.44, reach: 2.04, push: 0.66, stop: 0.045, down: false },
};
// Each style shares the same free-roam controls. A slower third strike ends the chain.
export const STYLES = [
  { name: 'Street', chain: ['jab', 'cross', 'hook'], heavy: 'kick', label: 'Kick' },
  { name: 'Boxing', chain: ['lead', 'body', 'overhand'], heavy: 'overhand', label: 'Overhand' },
  { name: 'Kung fu', chain: ['palm', 'low', 'round'], heavy: 'round', label: 'Roundhouse' },
  { name: 'Kickboxing', chain: ['cross', 'low', 'knee'], heavy: 'knee', label: 'Knee' },
] as const;
export function cycleStyle(sim: WorldSimState) {
  const c = sim.combat;
  if (c.swing || sim.player.inVehicleId || sim.player.isSitting || inWater(sim.player)) return;
  c.combo = c.window = c.queued = 0;
  c.style = (c.style + 1) % STYLES.length;
  sim.toastText = 'Fighting style · ' + STYLES[c.style].name;
  sim.toastTimer = 1.3;
}
/** Blows that stand on one leg. */
export const KICKING: ReadonlySet<string> = new Set(['kick', 'low', 'round', 'knee']);
// Input buffer and chain reset are seconds. Muscle adds damage per stat point.
// The sprint burst adds metres per second only before contact.
const CHAIN_WINDOW = 0.82,
  BUFFER = 0.17,
  MUSCLE_BONUS = 0.12,
  LUNGE_SPEED = 3.6;
// Focus distance in metres. DOWN_TIME includes the final GET_UP seconds.
const FOCUS_RANGE = 4,
  DOWN_TIME = 1.95,
  GET_UP = 0.48,
  FLINCH = 0.3;
// NPC timings in seconds. A frontal guard takes guardScale of normal damage.
const COUNTER = {
  damage: 15,
  guardScale: 0.2,
  wind: 0.43,
  followWind: 0.26,
  recover: 0.24,
  range: 1.88,
  fleeAt: 0.32,
};
type Attack = keyof typeof MELEE;
export type Swing = { focused?: boolean; kind: Attack; elapsed: number; contacted: boolean; hold: number };
export type Impact = {
  age: number;
  hold: number;
  down: boolean;
  push: number;
  /** What it was, for the picture: a blow or a bullet, and the direction it came from. */
  kind?: Attack | 'shot';
  from?: number;
};
export type Reaction = {
  anger: number;
  wind: number;
  rest: number;
  swing: number;
  side: number;
  moving: boolean;
  fleeing: boolean;
  /** Running from gunfire rather than from a fist fight. */
  panic?: boolean;
  /** Too frightened to run: down on the ground with the hands over the head. */
  cower?: boolean;
  follow: boolean;
  pair: boolean;
};

/** A quick step out of the way: to the left (1) or right (-1) of the fighter, or back (0). */
export type Dodge = { side: -1 | 0 | 1; t: number };
export const DODGE = { duration: 0.46, back: 1.25, side: 1.1, rest: 0.12, safeFrom: 0.02, safeTo: 0.36 };
/** Is a punch thrown now going to hit thin air? */
export const evading = ({ dodge: d }: Combat) => !!d && d.t >= DODGE.safeFrom && d.t <= DODGE.safeTo;

/** A bystander who has seen enough: runs, or ducks for `cower` seconds first. */
export function fright(n: NpcState, seconds: number, cower = 0): Reaction {
  return {
    anger: seconds + cower,
    cower: cower > 0,
    rest: cower,
    wind: 0,
    swing: 0,
    moving: true,
    follow: false,
    side: n.id.length % 2 ? 1 : -1,
    pair: false,
    fleeing: true,
    panic: true,
  };
}

export function combatState() {
  return {
    style: 0,
    dodge: null as Dodge | null,
    /** Seconds before the feet are ready for the next one. */
    dodgeRest: 0,
    swing: null as Swing | null,
    combo: 0,
    window: 0,
    queued: 0,
    queuedHeavy: false,
    guard: false,
    assistYaw: 0,
    assisted: false,
    recoil: 0,
    hurt: 0,
    kills: 0,
  };
}
export type Combat = ReturnType<typeof combatState>;

// Jump, water, seats and vehicles discard pending contacts without resetting world stats.
export function cancelMelee(c: Combat) {
  c.swing = c.dodge = null;
  c.combo = c.window = c.queued = c.assistYaw = c.recoil = 0;
  c.guard = c.assisted = c.queuedHeavy = false;
}

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
// Keep each walker's outfit the same across simulation and rendering distances.
export const residentOutfits = [
  'citizen_amber',
  'citizen_teal',
  'citizen_burgundy',
  'citizen_slate',
  'citizen_sand',
  'citizen_navy',
] as const;
export function residentOutfit(id: number) {
  return residentOutfits[id % residentOutfits.length];
}
export function resident(id: number, p: Point, yaw: number, endpoints: Point[]): NpcState {
  return {
    id: 'walker_' + id,
    routeId: id,
    name: 'Pedestrian',
    role: 'citizen',
    roleLabel: 'Taraz resident',
    appearance: residentOutfit(id),
    x: p.x,
    y: 0,
    z: p.z,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw,
    rotX: 0,
    rotZ: 0,
    walkCycle: 0,
    speed: 1.3,
    waypoints: endpoints,
    waypointIdx: 1,
    pauseTimer: 0,
    greetPauseTimer: 0,
    knockdownTimer: 0,
    hp: 100,
    maxHp: 100,
    isDead: false,
    deathTimer: 0,
    recruited: false,
    inPlayerVehicle: false,
    speakCooldown: 0,
    lineIndex: 0,
    lines: [],
  };
}
// Clip the line between two actors against the rotated footprint in its local frame.
function crosses(a: Point, b: Point, x: number, z: number, w: number, d: number, yaw: number) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  let near = 0,
    far = 1;
  for (const [u, v, r] of [
    [c, -s, w],
    [s, c, d],
  ]) {
    const start = (a.x - x) * u + (a.z - z) * v,
      dir = (b.x - a.x) * u + (b.z - a.z) * v;
    if (Math.abs(dir) < 1e-6) {
      if (Math.abs(start) > r) return false;
      continue;
    }
    const t0 = (-r - start) / dir,
      t1 = (r - start) / dir;
    near = Math.max(near, Math.min(t0, t1));
    far = Math.min(far, Math.max(t0, t1));
    if (near > far) return false;
  }
  return far > 0.001 && near < 0.999;
}
export function clearReach(
  sim: WorldSimState,
  a: Point,
  b: Point,
  margin = 0,
  ignore?: string | null,
  ignore2?: string | null
) {
  for (const box of collisionIndex(sim.aabbs).range(a.x, a.z, distance(a, b) + margin)) {
    if (box.height < 0.68 || box.id === ignore) continue;
    if (
      crosses(
        a,
        b,
        (box.minX + box.maxX) / 2,
        (box.minZ + box.maxZ) / 2,
        (box.maxX - box.minX) / 2 + margin,
        (box.maxZ - box.minZ) / 2 + margin,
        box.yaw ?? 0
      )
    )
      return false;
  }
  for (const v of sim.vehicles) {
    if (v.id === ignore || v.id === ignore2 || distance(v, a) > distance(a, b) + 7) continue;
    const spec = VEHICLE_SPECS[v.specId];
    if (crosses(a, b, v.x, v.z, spec.width * 0.46 + margin, spec.length * 0.46 + margin, v.yaw)) return false;
  }
  return true;
}

function eligible(n: NpcState) {
  return (
    n.role !== 'friend' &&
    n.gang?.crew !== 'talas' &&
    !n.recruited &&
    !n.isDead &&
    !n.inPlayerVehicle &&
    n.hp > 0 &&
    !n.knockdownTimer &&
    n.y <= 0.01 &&
    !n.impact?.down
  );
}

// A fresh query for each contact. No stored victim, camera tracking or guaranteed hit.
function nearest(sim: WorldSimState, yaw: number, reach: number, hostileOnly = false, minDot = 0.62) {
  const p = sim.player,
    fx = Math.sin(yaw),
    fz = Math.cos(yaw);
  let best: NpcState | undefined,
    score = Infinity;
  for (const n of sim.npcs) {
    if (!eligible(n)) continue;
    if (
      hostileOnly &&
      !(n.officer && sim.wantedLevel) &&
      !n.gang?.hostile &&
      (!n.reaction || n.reaction.fleeing)
    )
      continue;
    const dx = n.x - p.x,
      dz = n.z - p.z,
      d = Math.hypot(dx, dz);
    if (d > reach || d < 0.001 || dx * fx + dz * fz < d * minDot) continue;
    // For free aim, prefer the target under the fist over a closer bystander to one side.
    // Explicit focus still picks the nearest visible hostile.
    const rank = d + (hostileOnly ? 0 : 2.4 * (1 - (dx * fx + dz * fz) / d));
    if (rank >= score || !clearReach(sim, p, n, 0.045)) continue;
    best = n;
    score = rank;
  }
  return best;
}

function strike(sim: WorldSimState, n: NpcState, kind: Attack) {
  const p = sim.player,
    a = MELEE[kind];
  n.hp = Math.max(0, n.hp - a.damage - Math.round(sim.stats.muscle * MUSCLE_BONUS));
  const killed = n.hp === 0,
    down = killed || a.down;
  n.yaw = Math.atan2(p.x - n.x, p.z - n.z);
  n.greetPauseTimer = n.pauseTimer = 0;
  n.y = n.vy = n.vx = n.vz = n.rotX = n.rotZ = 0;
  n.impact = { age: 0, hold: a.stop, down, push: a.push, kind, from: n.yaw };
  n.knockdownTimer = down && !killed ? DOWN_TIME : 0;
  if (n.officer) {
    n.officer.stun = 0.45;
    n.officer.aim = n.officer.flash = 0;
    n.officer.cooldown = 0.85;
  } else if (n.gang) {
    n.gang.hostile = n.gang.crew !== 'talas';
    n.gang.aim = 0;
    n.gang.cooldown = Math.max(n.gang.cooldown, 0.7);
  } else if (!killed) {
    n.reaction = {
      anger: 10,
      rest: 0.18,
      wind: 0,
      swing: 0,
      moving: false,
      follow: false,
      side: n.id.length % 2 ? 1 : -1,
      pair: (n.routeId ?? n.id.length) % 2 === 0,
      fleeing: n.hp <= n.maxHp * COUNTER.fleeAt,
    };
  }
  if (sim.activeDialogue?.npcId === n.id) sim.activeDialogue = null;
  sim.stats.muscle = Math.min(100, sim.stats.muscle + (killed ? 2 : 1));
  sim.cameraTrauma = Math.min(1, sim.cameraTrauma + (down ? 0.24 : 0.16));
  sim.events.push({ type: 'pedestrian_hit', melee: true, x: n.x, z: n.z, intensity: down ? 12 : 7 });
  if (killed) {
    n.isDead = true;
    n.deathTimer = 28;
    n.reaction = undefined;
    sim.cashKzt += 500;
    sim.score += 150;
    sim.combat.kills++;
    sim.events.push({ type: 'pedestrian_dead', melee: true, x: n.x, z: n.z, intensity: 12 });
  }
  return n.gang ? 3 : n.officer ? 36 : killed ? 24 : 18;
}

// Preserve damage to vehicles. Test the actual panel in front, including rotated cars.
function strikeCar(sim: WorldSimState, yaw: number) {
  const p = sim.player;
  let best,
    reach = 1.45;
  for (const v of sim.vehicles) {
    if (v.hp <= 0 || distance(p, v) > 8) continue;
    const spec = VEHICLE_SPECS[v.specId],
      c = Math.cos(v.yaw),
      s = Math.sin(v.yaw);
    const dx = v.x - p.x,
      dz = v.z - p.z;
    const u = Math.max(-spec.width / 2, Math.min(spec.width / 2, dx * c - dz * s));
    const w = Math.max(-spec.length / 2, Math.min(spec.length / 2, dx * s + dz * c));
    const panel = { x: v.x - u * c - w * s, z: v.z + u * s - w * c };
    const d = distance(p, panel);
    if (d > reach || (panel.x - p.x) * Math.sin(yaw) + (panel.z - p.z) * Math.cos(yaw) < d * 0.45) continue;
    if (!clearReach(sim, p, panel, 0, v.id)) continue;
    best = v;
    reach = d;
  }
  if (!best) return 0;
  const damage = 6 + Math.round(sim.stats.muscle * 0.1);
  best.hp = Math.max(0, best.hp - damage);
  best.flashTimer = 0.14;
  sim.cameraTrauma = Math.min(1, sim.cameraTrauma + 0.1);
  sim.events.push({ type: 'collision_light', melee: true, x: best.x, z: best.z, intensity: 6 });
  sim.toastText = `Struck ${vehicleSpec(best).name}! (-${damage} HP)`;
  sim.toastTimer = 2;
  return vehicleSpec(best).isPolice ? 36 : 8;
}

function startStrike(sim: WorldSimState, shove: boolean) {
  const { combat: c, player: p } = sim;
  const style = STYLES[c.style];
  const kind = shove ? 'shove' : c.queuedHeavy ? style.heavy : style.chain[c.combo];
  c.combo = kind === 'shove' || c.queuedHeavy ? 0 : (c.combo + 1) % style.chain.length;
  c.window = c.combo ? CHAIN_WINDOW : 0;
  c.queued = p.greetTimer = 0;
  c.swing = { kind, focused: c.assisted, elapsed: 0, contacted: false, hold: 0 };
  sim.events.push({ type: 'melee_swing', x: p.x, z: p.z, intensity: 1 });
}

// Guard and Jump together: a step to the side that is pressed, or back.
export function startDodge(sim: WorldSimState, input: InputState) {
  const { combat: c, player: p } = sim;
  if (c.dodge || c.dodgeRest > 0) return;
  cancelMelee(c);
  c.guard = true;
  c.dodge = { side: input.left === input.right ? 0 : input.left ? 1 : -1, t: 0 };
  sim.events.push({ type: 'melee_swing', x: p.x, z: p.z, intensity: 0.6 });
}
/** Speed of a dodge in the world. Quick off the mark, then the feet catch up. */
export function dodgeSpeed(sim: WorldSimState) {
  const { combat: c, player: p } = sim,
    d = c.dodge;
  if (!d) return null;
  const u = d.t / DODGE.duration,
    // The area below this curve is 0.5.
    shape = u < 0.2 ? u / 0.2 : Math.max(0, 1 - (u - 0.2) / 0.8),
    speed = ((d.side ? DODGE.side : DODGE.back) / DODGE.duration) * 2 * shape,
    yaw = p.yaw + c.assistYaw + (d.side ? (d.side * Math.PI) / 2 : Math.PI);
  return { vx: Math.sin(yaw) * speed, vz: Math.cos(yaw) * speed };
}

// One press buffers at most one follow-up. Movement and world time never wait for a swing.
export function stepMelee(
  sim: WorldSimState,
  input: InputState,
  dt: number,
  punchWithF: boolean,
  report: (heat: number) => void
) {
  const c = sim.combat,
    p = sim.player;
  if (!p.isGrounded || p.isSitting || inWater(p)) return cancelMelee(c);
  c.recoil = Math.max(0, c.recoil - dt * 4.8);
  c.dodgeRest = Math.max(0, c.dodgeRest - dt);
  if (c.dodge && (c.dodge.t += dt) >= DODGE.duration) {
    c.dodge = null;
    c.dodgeRest = DODGE.rest;
  }
  const running = !!p.isSprinting && !c.dodge;
  if (running && (c.swing?.kind !== 'shove' || !input.forward)) cancelMelee(c);
  c.guard = !!input.guard && !running;
  if (c.guard && !c.dodge) {
    c.swing = null;
    c.combo = c.queued = c.window = 0;
  }
  // Rotate the character only. Movement and the orbit camera keep their normal yaw.
  const focus =
    input.focus && !running && !input.left && !input.right
      ? nearest(sim, p.yaw, FOCUS_RANGE, true, 0.34)
      : undefined;
  c.assisted = !!focus;
  if (focus) {
    const delta = Math.atan2(focus.x - p.x, focus.z - p.z) - p.yaw;
    c.assistYaw += (Math.atan2(Math.sin(delta), Math.cos(delta)) - c.assistYaw) * (1 - Math.exp(-13 * dt));
  } else c.assistYaw = 0;
  c.window = Math.max(0, c.window - dt);
  if (!c.window) c.combo = 0;
  c.queued = Math.max(0, c.queued - dt);
  if (
    (!c.guard || c.dodge) &&
    (!running || input.forward) &&
    (punchWithF || input.hitJustPressed || input.heavyJustPressed)
  ) {
    // Once a light attack makes contact, accept the next tap through hit-stop
    // and recovery. Cap the queue at one even when the button is mashed.
    // A press during a dodge is the counter that follows it.
    const prev = c.swing;
    c.queued = c.dodge
      ? DODGE.duration - c.dodge.t + BUFFER
      : prev?.contacted && c.combo
        ? Math.max(BUFFER, MELEE[prev.kind].duration - prev.elapsed + prev.hold + 0.12)
        : BUFFER;
    c.queuedHeavy = !!input.heavyJustPressed;
  }
  if (c.dodge) return;
  if (!c.swing && !c.guard && c.queued > 0) startStrike(sim, running && input.forward);
  const s = c.swing;
  if (!s) return;
  const a = MELEE[s.kind];
  // Local hit-stop holds the pose at full extension, never the engine clock.
  s.elapsed += Math.max(0, dt - s.hold);
  s.hold = Math.max(0, s.hold - dt);
  if (!s.contacted && s.elapsed >= a.contact) {
    s.contacted = true;
    const yaw = p.yaw + c.assistYaw;
    // With a hostile in focus, do not redirect the attack to a nearer bystander.
    // Straights and knees have a narrower contact arc than sweeping attacks.
    // Recheck visibility at contact. A lost focus must not transfer to a passerby.
    const sweep = s.kind === 'hook' || s.kind === 'round' || s.kind === 'low';
    const n = nearest(sim, yaw, a.reach, s.focused || c.assisted, sweep ? 0.66 : 0.82);
    const heat = n ? strike(sim, n, s.kind) : strikeCar(sim, yaw);
    if (heat) {
      s.elapsed = a.contact;
      s.hold = a.stop;
      report(heat);
    }
  }
  if (s.elapsed >= a.duration) {
    c.swing = null;
    // Start a queued follow-up on this frame, avoiding a one-frame drop to idle.
    if (c.queued > 0) startStrike(sim, running && input.forward);
  }
}

// Add a short forward burst before contact, resolved by the ordinary player collision pass.
export function lungeSpeed(sim: WorldSimState, speed: number, dt: number) {
  const s = sim.combat.swing,
    p = sim.player;
  if (!s || dt <= 0) return speed;
  // Check spacing during impact, including the recovery of a sprint shove.
  // Turning around or backing away is never restricted.
  if (s.contacted || s.kind !== 'shove') {
    const front = nearest(sim, p.yaw, 1.65, false, 0.78);
    return front ? Math.min(speed, Math.max(0, distance(front, p) - 0.96) / dt) : speed;
  }
  const target = nearest(sim, p.yaw, 3);
  return Math.min(speed + LUNGE_SPEED, target ? Math.max(0, distance(target, p) - 1) / dt : Infinity);
}

export function moveNpc(sim: WorldSimState, n: NpcState, forward: number, side: number) {
  const fx = Math.sin(n.yaw),
    fz = Math.cos(n.yaw);
  const to = { x: n.x + fx * forward + fz * side, z: n.z + fz * forward - fx * side };
  const b = WORLD_PLAY_BOUNDS;
  if (
    to.x < b.minX ||
    to.x > b.maxX ||
    to.z < b.minZ ||
    to.z > b.maxZ ||
    isPointInTalasRiver(to.x, to.z, 0.6) ||
    !clearReach(sim, n, to, 0.28)
  )
    return false;
  n.x = to.x;
  n.z = to.z;
  return true;
}

function ease(t: number) {
  t = Math.min(1, Math.max(0, t));
  return t * t * (3 - 2 * t);
}

// Integrate a finite slide, with no upward impulse. Recovery runs even after disengagement.
function stepImpact(sim: WorldSimState, n: NpcState, hit: Impact, dt: number) {
  if (n.isDead && hit.age >= 0.38) return;
  const before = hit.age;
  hit.age += Math.max(0, dt - hit.hold);
  hit.hold = Math.max(0, hit.hold - dt);
  const slide = hit.down ? 0.38 : 0.21;
  if (before < slide) {
    const step = hit.push * (ease(hit.age / slide) - ease(before / slide));
    if (step > 0 && !moveNpc(sim, n, -step, 0)) hit.push = 0;
  }
  if (!hit.down) {
    if (hit.age >= FLINCH) n.impact = undefined;
    return;
  }
  n.knockdownTimer = n.isDead ? 0 : Math.max(0, DOWN_TIME - hit.age);
  const fall = ease(hit.age / 0.34) * (n.isDead ? 1 : ease(n.knockdownTimer / GET_UP));
  n.rotX = -Math.PI * 0.5 * fall;
  if (!n.isDead && !n.knockdownTimer) {
    n.rotX = 0;
    n.impact = undefined;
  }
}

/** Where a rival's punch is: 0 start, 1 contact, 2 back on guard. Undefined between punches. */
export function counterTime(r: Reaction) {
  if (r.wind > 0) return 1 - r.wind / (r.follow ? COUNTER.followWind : COUNTER.wind);
  if (r.swing > 0) return Math.max(1, 2 - r.swing / COUNTER.recover);
}
export function updateRivals(sim: WorldSimState, dt: number, damage: (amount: number) => void) {
  const p = sim.player,
    c = sim.combat;
  for (const n of sim.npcs) {
    if (n.impact) stepImpact(sim, n, n.impact, dt);
    const r = n.reaction;
    if (!r) continue;
    r.moving = false;
    r.anger -= dt;
    const d = distance(n, p);
    if (
      n.isDead ||
      r.anger <= 0 ||
      d > (r.panic ? 70 : 11) ||
      (!r.panic && (p.inVehicleId || inWater(p))) ||
      sim.respawnBanner
    ) {
      n.reaction = undefined;
      continue;
    }
    if (n.impact || n.knockdownTimer || n.y > 0.01 || n.emerging) continue;
    // Frozen with fear for a few seconds, then up and away.
    if (r.cower) {
      if ((r.rest -= dt) > 0) continue;
      r.cower = false;
      r.rest = 0;
    }
    const bearing = Math.atan2(p.x - n.x, p.z - n.z);
    r.rest = Math.max(0, r.rest - dt);
    r.swing = Math.max(0, r.swing - dt);
    if (r.swing > 0) continue;
    // Commit the heading on windup. Sidestepping, backing off and taking cover can all evade it.
    if (r.wind > 0) {
      r.wind = Math.max(0, r.wind - dt);
      if (r.wind > 0) continue;
      r.swing = COUNTER.recover;
      sim.events.push({ type: 'melee_swing', x: n.x, z: n.z, intensity: 1 });
      const aimed =
          d <= COUNTER.range && p.y < 0.9 && Math.cos(bearing - n.yaw) > 0.54 && clearReach(sim, n, p),
        landed = aimed && !evading(c);
      const guarded = landed && c.guard && Math.cos(p.yaw + c.assistYaw - bearing) < -0.22;
      if (landed) {
        // Let the attacker linger at extension while the player recoils, with live movement.
        r.swing += 0.03;
        c.recoil = guarded ? 0.38 : 1;
        damage(Math.round(COUNTER.damage * (guarded ? COUNTER.guardScale : 1)));
        sim.cameraTrauma = Math.min(1, sim.cameraTrauma + (guarded ? 0.075 : 0.19));
        sim.events.push({ type: 'collision_light', melee: true, x: p.x, z: p.z, intensity: guarded ? 3 : 8 });
      }
      r.follow = landed && !guarded && r.pair && !r.follow;
      // Whoever swings at the air is open for a moment.
      r.rest = r.follow ? COUNTER.recover : aimed && !landed ? 1.4 : 1.05;
      if (!r.follow) r.pair = !r.pair;
      continue;
    }
    n.yaw = bearing;
    let forward = 0,
      side = 0;
    if (r.fleeing) {
      n.yaw += Math.PI;
      forward = 4.8 * dt;
    } else if (!clearReach(sim, n, p)) {
      r.follow = false;
      continue;
    } else if (d > 1.54) {
      forward = Math.min(d - 1.48, dt * 3.15);
      if (d > COUNTER.range) r.follow = false;
    } else if (r.rest <= 0) {
      r.side *= -1;
      r.wind = r.follow ? COUNTER.followWind : COUNTER.wind;
      continue;
    } else {
      // A short retreat and lateral step between exchanges.
      forward = d < 1.15 || r.rest > 0.64 ? -1.3 * dt : 0;
      side = r.side * 0.96 * dt;
    }
    if (!moveNpc(sim, n, forward, side)) {
      // Route around a blocked retreat instead of running into the wall.
      if (!r.fleeing || !moveNpc(sim, n, 0, r.side * forward)) {
        r.side *= -1;
        continue;
      }
      n.yaw += (r.side * Math.PI) / 2;
    }
    r.moving = true;
    n.walkCycle += Math.hypot(forward, side) * 2.4;
  }
}

export function combatHud(sim: WorldSimState) {
  const { guard, assisted, hurt, kills } = sim.combat;
  const style = STYLES[sim.combat.style];
  return { guard, assisted, hurt, kills, style: style.name, heavy: style.label };
}
