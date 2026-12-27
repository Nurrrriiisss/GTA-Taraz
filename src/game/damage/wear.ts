import { onCar } from '../bodywork';
import type { VehicleState } from '../types';
import type { WorldSimState } from '../vehiclePhysics';
import { anatomyOf, PART, WHEELS } from './anatomy';
import { frameOf } from './cage';
import { lot, strike, tearOff, type Contact } from './crash';
import { damageOf, paneOf, type Damage } from './state';
import { scatter } from './loose';

// What happens to a damaged vehicle while time goes on: water runs out, the engine gets hot and dies,
// tyres lose their air, and doors and lids that are no longer locked swing with every movement.

/** Seconds from a torn radiator to an empty one, and speed at which a hot engine wears out. */
const EMPTY = 26,
  WEAR = 0.014;
interface Motion {
  vx: number;
  vz: number;
}
const before = new WeakMap<VehicleState, Motion>();

export function stepDamage(sim: WorldSimState, dt: number) {
  for (const v of sim.vehicles) {
    const d = v.damage;
    if (!d || v.wreck) continue;
    const running = !d.dead && v.hp > 0 && (v.occupiedByPlayer || v.aiRole !== 'none');
    // A small leak stops above the engine: it steams, but it holds. A torn radiator runs dry.
    const floor = Math.max(0, Math.min(1, (d.radiator - 0.12) / 0.55));
    if (d.coolant > floor) d.coolant = Math.max(floor, d.coolant - ((1 - d.radiator) * dt) / EMPTY);
    // Driven gently it stays below the red line. Full throttle without water does not.
    const thirst = Math.max(0, 0.6 - d.coolant) / 0.6,
      warm = running ? thirst * (0.62 + 0.66 * Math.abs(v.throttle)) : 0;
    d.heat += (warm - d.heat) * (1 - Math.exp(-dt / (warm > d.heat ? 17 : 26)));
    if (d.heat >= 1 && running) d.engine = Math.max(0, d.engine - dt * WEAR);
    if (d.engine < 0.12) d.dead = true;
    for (const c of d.corners)
      if (c.leak && c.air > 0) {
        c.air = Math.max(0, c.air - c.leak * dt);
        if (c.air === 0) d.version++;
      }
    if (Math.abs(v.x - sim.player.x) < 130 && Math.abs(v.z - sim.player.z) < 130) hinges(sim, v, d, dt);
    if (v.occupiedByPlayer) tell(sim, d);
  }
}
function say(sim: WorldSimState, d: Damage, key: string, text: string) {
  if (d.told.has(key)) return;
  d.told.add(key);
  sim.toastText = text;
  sim.toastTimer = 3;
}
function tell(sim: WorldSimState, d: Damage) {
  if (d.dead) say(sim, d, 'dead', 'The engine is dead · get out with [F]');
  else if (d.heat > 0.72) say(sim, d, 'hot', 'Engine overheating');
  else if (d.corners.some((c) => c.off)) say(sim, d, 'wheel', 'Lost a wheel');
  else if (d.radiator < 0.75) say(sim, d, 'water', 'Radiator is leaking');
  else if (d.corners.some((c) => c.air < 0.35 && !c.off)) say(sim, d, 'tyre', 'Flat tyre');
}

/** Everything that has lost its lock moves like a pendulum in the movement of the car and in the wind. */
function hinges(sim: WorldSimState, v: VehicleState, d: Damage, dt: number) {
  const s = Math.sin(v.yaw),
    c = Math.cos(v.yaw),
    m = before.get(v) ?? { vx: v.vx, vz: v.vz },
    k = 1 / Math.max(dt, 1 / 240),
    cap = (q: number) => Math.max(-45, Math.min(45, q)),
    // What a loose thing feels is the opposite of what the car does.
    ax = cap(-((v.vx - m.vx) * c - (v.vz - m.vz) * s) * k),
    az = cap(-((v.vx - m.vx) * s + (v.vz - m.vz) * c) * k),
    speed = v.vx * s + v.vz * c,
    wind = speed * Math.abs(speed);
  m.vx = v.vx;
  m.vz = v.vz;
  before.set(v, m);
  for (let part = 0; part < d.swing.length; part++) {
    const h = d.swing[part];
    if (!h) continue;
    const jolt = Math.abs(v.vy) > 2 ? 14 : 0;
    let pull = 0,
      most = 1.2,
      damp = 2.4;
    if (part === PART.hood) {
      // Hinged at the windscreen: the wind gets under it.
      pull = -11 * Math.cos(h.angle) + wind * 0.075 * (0.25 + Math.sin(h.angle)) + Math.max(0, az) * 0.25 + jolt + 6 * Math.max(0, 0.12 - h.angle) * 10;
      most = 1.18;
    } else if (part === PART.trunk) {
      pull = -(h.angle - 0.26) * 26 - wind * 0.012 * Math.sin(h.angle) + (Math.abs(ax) + Math.abs(az)) * 0.4 + jolt;
      most = 1.05;
      damp = 3.4;
    } else if (part === PART.doorL || part === PART.doorR) {
      const side = part === PART.doorL ? 1 : -1;
      pull = ax * side * 1.1 + az * 0.35 * Math.sin(h.angle) - Math.max(0, wind) * 0.02 * Math.sin(h.angle) - 1.2 * h.angle;
      most = 1.25;
      damp = 1.3;
    } else {
      // A bumper hangs down from the end that still holds, until it drags on the ground.
      const p = anatomyOf(v.specId).parts.find((q) => q.id === part)!;
      most = Math.max(0.12, Math.min(0.5, (p.y - 0.06) / (p.w * 1.8)));
      pull = 9 * Math.cos(h.angle) + ax * h.side * 0.4 + jolt;
      damp = 1.6;
    }
    h.speed += (pull - damp * h.speed) * dt;
    h.angle += h.speed * dt;
    const drag = part === PART.bumperF || part === PART.bumperR;
    if (h.angle < 0) {
      h.angle = 0;
      if (h.speed < -1.4) slam(sim, v, d, part, -h.speed);
      h.speed *= -0.3;
    } else if (h.angle > most) {
      h.angle = most;
      if (drag) {
        if (Math.abs(speed) > 5 && lot(v.id, Math.floor(sim.elapsedTime * 12)) < 0.5) dragged(sim, v, part, h.side, Math.abs(speed));
      } else if (h.speed > 2.5) slam(sim, v, d, part, h.speed);
      h.speed *= -0.25;
    }
    // A lid that stands in the wind does not stand there for long.
    const p = anatomyOf(v.specId).parts.find((q) => q.id === part)!;
    if (part === PART.hood && h.angle > 0.8 && speed > 17) d.harm[part] += dt * (speed - 14) * 0.02;
    else if (drag && Math.abs(speed) > 9) d.harm[part] += dt * Math.abs(speed) * 0.0024;
    else if (part === PART.doorL || part === PART.doorR) d.harm[part] += h.angle > 0.7 && speed > 15 ? dt * 0.05 : 0;
    if (d.harm[part] > p.off * (0.85 + 0.3 * lot(v.id, part))) tearOff(sim, v, d, part, 2 + Math.abs(speed) * 0.12);
  }
}
function slam(sim: WorldSimState, v: VehicleState, d: Damage, part: number, speed: number) {
  d.harm[part] += Math.min(0.02, speed * 0.002);
  const p = anatomyOf(v.specId).parts.find((q) => q.id === part)!,
    at = onCar(v, p.x, p.z);
  sim.events.push({ type: 'part_loose', x: at.x, y: v.y + p.y, z: at.z, intensity: Math.min(1, speed / 8) * 0.6, car: v.id, part });
}
function dragged(sim: WorldSimState, v: VehicleState, part: number, side: number, speed: number) {
  const b = anatomyOf(v.specId),
    at = onCar(v, -side * b.W * 0.8, part === PART.bumperF ? b.L : -b.L);
  sim.events.push({ type: 'scrape', x: at.x, y: v.y + 0.05, z: at.z, intensity: speed, nx: 0, nz: 0, car: v.id, part });
}

/** The petrol has gone up: glass, lids and doors fly, and the shell bulges outwards. */
export function burst(sim: WorldSimState, v: VehicleState) {
  const d = damageOf(v),
    f = frameOf(v.specId),
    b = f.body;
  for (const p of d.panes) p.state = 2;
  for (let n = 0; n < f.count; n++) {
    const o = n * 3,
      x = f.rest[o] / b.W,
      y = (f.rest[o + 1] - b.sill) / (b.H - b.sill),
      z = f.rest[o + 2] / b.L,
      r = (i: number) => (lot(v.id, n * 3 + i) - 0.5) * 0.09;
    d.move[o] += x * 0.09 * (0.4 + y) + r(0);
    d.move[o + 1] += Math.max(0, y) * 0.1 * (1 - Math.abs(z) * 0.6) + r(1) - 0.02;
    d.move[o + 2] += z * 0.04 + r(2);
  }
  for (const p of b.parts) {
    if (d.state[p.id] === 2) continue;
    const luck = lot(v.id, p.id + 7);
    if (p.id >= WHEELS[0]) {
      const c = d.corners[(WHEELS as readonly number[]).indexOf(p.id)];
      c.air = 0;
      c.sag = 0.05;
      c.camber += (luck - 0.5) * 0.3;
      if (luck > 0.82) {
        c.off = true;
        tearOff(sim, v, d, p.id, 9);
      }
    } else if (luck > (p.id === PART.hood || p.id === PART.trunk ? 0.1 : 0.42)) tearOff(sim, v, d, p.id, 8 + luck * 7);
  }
  d.engine = d.radiator = d.coolant = 0;
  d.dead = true;
  d.version++;
}
/** Another vehicle caught in the pressure of a blast. `k` is 1 right beside it. */
export function buffet(sim: WorldSimState, v: VehicleState, x: number, z: number, k: number) {
  const dx = v.x - x,
    dz = v.z - z,
    l = Math.hypot(dx, dz) || 1,
    b = anatomyOf(v.specId),
    r = 1.7,
    c: Contact = {
      nx: dx / l,
      nz: dz / l,
      x: v.x - (dx / l) * b.W,
      y: v.y + 0.7,
      z: v.z - (dz / l) * b.W,
      speed: 13 * k,
      // Hot gas pushes like a big soft ball.
      outline: Array.from({ length: 10 }, (_, i) => ({ x: x + Math.cos((i * Math.PI) / 5) * r, z: z + Math.sin((i * Math.PI) / 5) * r })),
      lo: 0,
      hi: v.y + b.H,
      share: 0.45,
    };
  strike(sim, v, c);
  if (k < 0.3) return;
  const d = damageOf(v);
  for (const p of b.panes) {
    const side = p.x * (dx * Math.cos(v.yaw) - dz * Math.sin(v.yaw)) + p.z * (dx * Math.sin(v.yaw) + dz * Math.cos(v.yaw));
    // The panes that face the blast go first.
    if (side < 0.2 || k > 0.7) paneOf(d, p.id)!.state = 2;
  }
  d.version++;
  scatter(sim, x, z, 8, 9 * k);
}
