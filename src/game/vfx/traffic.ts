import { onCar, pipesOf, profiles, type Pipe } from '../bodywork';
import { alongOf, burnout, engine, IDLE, slideOf, stepEngine, type Engine, type Slide } from '../drivetrain';
import { vehicleSpec } from '../response';
import type { VehicleArchetypeId, VehicleState } from '../types';
import type { WorldSimState } from '../vehiclePhysics';
import { roll } from './budget';
import { hoodOf } from './fires';
import { dustOf, floorAt } from './ground';
import {
  BACKFIRE,
  BACKSTAR,
  DIESEL,
  DROP,
  EXHAUST,
  FLASH,
  HOODSMOKE,
  HOTSPARK,
  JETSTREAM,
  NITRO,
  NITROSTAR,
  OILSMOKE,
  OILTRAIL,
  POWDER,
  ROADDUST,
  SPRAY,
  STEAM,
  TYRESMOKE,
} from './looks';
import type { VfxManager } from './manager';

// What vehicles leave behind: exhaust, flames when the gears change, smoke from a damaged engine,
// smoke, dust and spray from the tyres, and rubber on the road. All of it follows the numbers of
// drivetrain.ts. Nothing here changes how a car drives.

/** Cars that spit fire when they are driven hard. */
const SPORTY: ReadonlySet<VehicleArchetypeId> = new Set(['tolebi_gt', 'silk_racer', 'hatch_sport', 'steppe_bike']);
const HEAVY: ReadonlySet<VehicleArchetypeId> = new Set(['city_bus', 'bazaar_delivery', 'marshrutka_van', 'steppe_pickup', 'taraz_ambulance']);

/** Big engines turn slowly, a motorbike screams. */
const pitchOf = (id: VehicleArchetypeId) => (id === 'city_bus' ? 0.56 : HEAVY.has(id) ? 0.78 : id === 'steppe_bike' ? 1.4 : SPORTY.has(id) ? 1.12 : 1);

interface Rig {
  engine: Engine;
  /** Fractions of particles that are still due. */
  exhaust: number;
  hood: number;
  wheel: [number, number, number, number];
  spark: number;
  /** Backfires to come, seconds from now, and how strong. */
  pops: { at: number; k: number }[];
  /** Extra turn of the driven wheels in a burnout, radians. */
  spin: number;
  /** Puffs of denser smoke after a change of gear or a kick on the pedal. */
  puff: number;
  pedal: number;
  seed: number;
  seen: number;
}
const slide: Slide = { along: 0, across: 0, total: 0, spins: false };
const clamp = (v: number) => Math.max(0, Math.min(1, v));

export class Traffic {
  private rigs = new Map<string, Rig>();
  /** Nurislam's own car, for the sound of engine and tyres. */
  readonly mine = { rpm: 0, load: 0, gear: 1, shift: 0, slip: 0, soft: false, on: false, pitch: 1 };
  constructor(private v: VfxManager) {}

  /** Extra turn of the rear wheels, and how much the body trembles with the engine, metres. */
  spinOf(id: string) {
    return this.rigs.get(id)?.spin ?? 0;
  }
  tremor(id: string) {
    const r = this.rigs.get(id);
    if (!r?.engine.on) return 0;
    const e = r.engine,
      t = this.v.now * (46 + e.rpm * 120) + r.seed * 9;
    return Math.sin(t) * (0.0011 + 0.0016 * e.load + 0.0012 * Math.max(0, 0.3 - e.rpm)) * (Math.sin(t * 0.13) * 0.4 + 0.8);
  }

  update(sim: WorldSimState, dt: number) {
    const { v } = this,
      reach = v.preset.reach * 1.15,
      own = sim.player.inVehicleId;
    this.mine.on = false;
    this.mine.slip = 0;
    for (const car of sim.vehicles) {
      const far = v.eye.distance(car.x, car.y + 0.6, car.z),
        mine = car.id === own;
      if (!mine && far > reach) {
        this.forget(car.id);
        continue;
      }
      let r = this.rigs.get(car.id);
      if (!r)
        this.rigs.set(
          car.id,
          (r = { engine: engine(), exhaust: Math.random(), hood: 0, wheel: [0, 0, 0, 0], spark: 1, pops: [], spin: 0, puff: 0, pedal: 0, seed: Math.random(), seen: 0 })
        );
      r.seen = v.now;
      const spec = vehicleSpec(car),
        running = car.specId !== 'city_bmx' && !car.wreck && car.hp > 0 && (car.occupiedByPlayer || car.aiRole !== 'none'),
        fresh = r.engine.rpm === 0 && !car.occupiedByPlayer,
        news = stepEngine(r.engine, car, spec, running, dt);
      if (fresh && running) r.engine.rpm = IDLE;
      const visible = mine || v.eye.sees(car.x, car.y + 0.8, car.z, spec.length + 3);
      if (visible && running) {
        if (news.started && car.occupiedByPlayer) r.puff = 0.9;
        this.gears(car, r, news.up, news.lifted, far);
        this.exhaust(car, r, far, dt);
      }
      if (visible) this.damage(car, r, far, dt);
      this.tyres(car, r, far, mine, dt);
      if (mine) Object.assign(this.mine, { rpm: r.engine.rpm, load: r.engine.load, gear: r.engine.gear, shift: r.engine.shift, on: running, pitch: pitchOf(car.specId) });
    }
    if (this.rigs.size > sim.vehicles.length + 4)
      for (const [id, r] of this.rigs) if (v.now - r.seen > 2) this.forget(id);
  }
  private forget(id: string) {
    if (!this.rigs.delete(id)) return;
    for (let i = 0; i < 4; i++) this.v.skids.roll(this.v.now, id + i, 0, 0, 0, 0, 0.1, false, 1);
  }

  // ---- Exhaust
  private outlet(car: VehicleState, p: Pipe) {
    const at = onCar(car, p.x, p.z);
    return { x: at.x, y: car.y + p.y, z: at.z };
  }
  private exhaust(car: VehicleState, r: Rig, far: number, dt: number) {
    const { v } = this,
      e = r.engine,
      close = v.near(far, 0.62);
    if (e.throttle > 0.6 && r.pedal < 0.3) r.puff = Math.max(r.puff, 0.55);
    r.pedal += (e.throttle - r.pedal) * (1 - Math.exp(-dt * 6));
    r.puff = Math.max(0, r.puff - dt * 2.6);
    const pipes = pipesOf(car.specId);
    if (!pipes.length) return;
    const s = Math.sin(car.yaw),
      c = Math.cos(car.yaw),
      speed = Math.abs(alongOf(car)),
      fast = clamp((speed - 13) / 14),
      heavy = HEAVY.has(car.specId);
    if (v.preset.haze && far < 22 && car.y < 3)
      for (const p of pipes) {
        const at = this.outlet(car, p);
        v.haze.shimmer(v.eye, at.x - s * 0.18, at.y - 0.1, at.z - c * 0.18, 0.15 + 0.1 * e.rpm + 0.05 * fast, 0.0035 + 0.0085 * e.rpm * e.rpm + 0.004 * r.puff, r.seed);
      }
    if (car.boosting) this.nitro(car, r, pipes, far);
    if (close <= 0) return;
    // Breathing of the engine: never two puffs alike, and denser when it has to work.
    const beat = 0.6 + 0.4 * Math.sin(v.now * (8.3 + e.rpm * 22) + r.seed * 20) * Math.sin(v.now * 3.1 + r.seed * 50),
      work = e.load * (1 - 0.75 * fast),
      rate = (3.6 + 11 * work + 26 * r.puff + 5 * fast) * beat * (heavy ? 1.25 : 1);
    r.exhaust += dt * rate * close * v.budget.load * Math.min(1.15, 0.45 + 0.55 * v.preset.density);
    while (r.exhaust > 1) {
      r.exhaust--;
      const p = pipes[pipes.length > 1 && Math.random() < 0.5 ? 1 : 0],
        at = this.outlet(car, p),
        // The gas leaves backwards but still has the speed of the car.
        jet = 0.7 + 2.6 * e.rpm + 3.2 * work + 2 * r.puff + 3 * fast,
        sooty = heavy && (work > 0.42 || r.puff > 0.3),
        look = fast > 0.35 ? JETSTREAM : sooty ? DIESEL : EXHAUST,
        // Cold air makes it white and thick.
        alpha = (0.55 + 0.75 * work + 1.5 * r.puff) * (1 - 0.55 * fast) * (1 + v.snow * 0.9) * (0.6 + 0.4 * close),
        k = (p.r / 0.036) ** 0.5 * (0.8 + 0.4 * Math.random()) * (1 + 0.35 * work + 0.5 * r.puff);
      v.puff(
        look,
        at.x - s * 0.05,
        at.y,
        at.z - c * 0.05,
        car.vx * 0.9 - s * jet + (Math.random() - 0.5) * 0.4,
        0.05 + Math.random() * 0.22,
        car.vz * 0.9 - c * jet + (Math.random() - 0.5) * 0.4,
        k,
        Math.min(2.4, alpha),
        floorAt(at.x, at.z).y
      );
    }
  }
  /** Gear changes under power, and the foot off at high revs: unburnt fuel goes off in the pipe. */
  private gears(car: VehicleState, r: Rig, up: boolean, lifted: boolean, far: number) {
    const { v } = this,
      e = r.engine;
    if (up && e.throttle > 0.5) r.puff = Math.max(r.puff, 0.75);
    const wild = SPORTY.has(car.specId) || (car.tune?.engine ?? 0) >= 2;
    if (wild && car.occupiedByPlayer && ((up && e.throttle > 0.8 && Math.random() < 0.62) || (lifted && Math.random() < 0.55))) {
      let at = v.now + (up ? 0.05 : 0.1);
      for (let i = roll(1.7); i > 0; i--) {
        r.pops.push({ at, k: 0.65 + Math.random() * 0.6 });
        at += 0.06 + Math.random() * 0.13;
      }
    }
    if (!r.pops.length) return;
    r.pops = r.pops.filter((p) => {
      if (v.now < p.at) return true;
      this.backfire(car, p.k, far);
      return false;
    });
  }
  backfire(car: VehicleState, k: number, far: number) {
    const { v } = this,
      s = Math.sin(car.yaw),
      c = Math.cos(car.yaw);
    let first = true;
    for (const p of pipesOf(car.specId)) {
      const at = this.outlet(car, p);
      if (first) {
        v.sound('pop', at.x, at.y, at.z, 0.6 + 0.5 * k, 0.9 + Math.random() * 0.25);
        v.lamps.flash(v.now, at.x - s * 0.5, at.y + 0.1, at.z - c * 0.5, 6.5, 15 * k, 9 * k, 7 * k, 0.09);
      }
      first = false;
      if (far > 90) continue;
      const vx = car.vx * 0.97,
        vz = car.vz * 0.97;
      // Blue where it leaves the metal, orange where it meets the air.
      v.puff({ ...FLASH, tint: [0.7, 1.9, 7.5], life: [0.05, 0.08], size: [0.12, 0.17] }, at.x - s * 0.05, at.y, at.z - c * 0.05, vx, 0, vz, k);
      const size = k * (0.8 + Math.random() * 0.5);
      v.jet(BACKFIRE, at.x - s * 0.01, at.y, at.z - c * 0.01, { dx: -s, dy: 0.05, dz: -c }, vx, 0, vz, size);
      v.puff(BACKSTAR, at.x - s * 0.16, at.y + 0.02, at.z - c * 0.16, vx, 0, vz, size);
      for (let i = roll(4 * k * v.preset.density * v.near(far, 0.4)); i > 0; i--)
        v.spark(HOTSPARK, at.x, at.y, at.z, vx * 0.7 - s * (3 + Math.random() * 6) + (Math.random() - 0.5) * 2, 0.4 + Math.random() * 1.6, vz * 0.7 - c * (3 + Math.random() * 6) + (Math.random() - 0.5) * 2, floorAt(at.x, at.z).y, 0.9);
    }
  }
  private nitro(car: VehicleState, r: Rig, pipes: readonly Pipe[], far: number) {
    const { v } = this,
      s = Math.sin(car.yaw),
      c = Math.cos(car.yaw);
    if (far > 110) return;
    for (const p of pipes) {
      const at = this.outlet(car, p),
        k = 0.85 + Math.random() * 0.4;
      v.jet(NITRO, at.x - s * 0.02, at.y, at.z - c * 0.02, { dx: -s, dy: 0.03, dz: -c }, car.vx, 0, car.vz, k);
      v.puff(NITROSTAR, at.x - s * 0.1, at.y, at.z - c * 0.1, car.vx, 0, car.vz, k);
      if (Math.random() < 0.3) v.puff({ ...FLASH, tint: [0.5, 1.4, 5], life: [0.04, 0.06], size: [0.13, 0.18] }, at.x, at.y, at.z, car.vx, 0, car.vz, k);
    }
    const p = this.outlet(car, { x: 0, y: pipes[0].y + 0.1, z: pipes[0].z - 0.5, r: 0 });
    v.lamps.burn(v.now * 3, p.x, p.y, p.z, 7, 3.5, 8, 24, r.seed);
  }

  // ---- A damaged engine
  private damage(car: VehicleState, r: Rig, far: number, dt: number) {
    const { v } = this,
      d = car.damage,
      // A battered engine smokes like one that has been shot at.
      left = Math.min(car.hp / car.maxHp, d ? (d.dead ? 0.34 : 0.26 + 0.74 * d.engine) : 1);
    if (car.wreck || car.specId === 'city_bmx' || left > 0.72) return;
    const near = v.near(far, 1.1);
    if (near <= 0) return;
    const heavy = left <= 0.3,
      medium = !heavy && left <= 0.5,
      // Steam, then grey smoke, then oil on hot metal. Below 14 percent it burns, see fires.ts.
      speed = Math.hypot(car.vx, car.vz),
      look = heavy ? (speed > 9 ? OILTRAIL : OILSMOKE) : medium ? HOODSMOKE : STEAM,
      rate = heavy ? 15 : medium ? 12 : 8 * (0.45 + (0.72 - left) * 2.5),
      at = hoodOf(car),
      s = Math.sin(car.yaw),
      c = Math.cos(car.yaw);
    if (car.burn === undefined) {
      r.hood += dt * rate * near * v.budget.load * v.budget.engine() * Math.max(0.5, v.preset.density);
      while (r.hood > 1) {
        r.hood--;
        const side = (Math.random() - 0.5) * 0.9 * at.size,
          x = at.x + c * side,
          z = at.z - s * side;
        v.puff(look, x, at.y, z, car.vx * 0.72, 0.5 + Math.random() * (0.8 + speed * 0.06), car.vz * 0.72, at.size * (0.7 + 0.6 * Math.random()), (0.65 + 0.5 * Math.random()) * near);
      }
    }
    if (!heavy) return;
    r.spark -= dt;
    if (r.spark > 0) return;
    r.spark = 0.35 + Math.random() * 1.7;
    for (let i = roll(9 * v.preset.density * v.near(far, 0.7)); i > 0; i--)
      v.spark(HOTSPARK, at.x, at.y + 0.02, at.z, car.vx * 0.8 + (Math.random() - 0.5) * 3.4, 1.4 + Math.random() * 3, car.vz * 0.8 + (Math.random() - 0.5) * 3.4, car.y, 1);
    v.lamps.flash(v.now, at.x, at.y + 0.3, at.z, 4, 5, 3.4, 1.8, 0.07);
    v.sound('fizz', at.x, at.y, at.z, 0.5, 0.8 + Math.random() * 0.5);
  }

  // ---- Tyres
  private tyres(car: VehicleState, r: Rig, far: number, mine: boolean, dt: number) {
    const { v } = this,
      spec = vehicleSpec(car),
      along = alongOf(car),
      speed = Math.hypot(car.vx, car.vz),
      near = v.near(far, 1.05),
      spinning = burnout(car, along);
    // Wheels that only the eye sees turning.
    if (spinning) r.spin += (dt * 24) / profiles[car.specId][6];
    if (car.wreck || (speed < 0.6 && !spinning)) {
      for (let i = 0; i < 4; i++) v.skids.roll(v.now, car.id + i, 0, 0, 0, 0, 0.1, false, 1);
      return;
    }
    const axle = profiles[car.specId][5],
      az = (spec.length / 2) * axle,
      bus = car.specId === 'city_bus',
      half = spec.twoWheels ? 0 : spec.width / 2 - (bus ? 0.13 : 0.105),
      tread = spec.twoWheels ? (car.specId === 'city_bmx' ? 0.025 : 0.06) : bus ? 0.14 : 0.105,
      s = Math.sin(car.yaw),
      c = Math.cos(car.yaw),
      weight = Math.min(1.35, (spec.mass / 1450) ** 0.3);
    for (const front of [true, false]) {
      slideOf(car, spec, front ? 1 : -1, slide);
      // Strangers brake and turn like sensible people. Their tyres stay quiet.
      const slip = mine || car.aiRole === 'police' || car.aiRole === 'racer' || car.aiRole === 'target' ? slide.total : Math.max(0, slide.total - 4),
        smoke = clamp((slip - 3.4) / 9),
        dark = clamp((slip - 2.6) / 7),
        spins = slide.spins;
      if (mine) this.mine.slip = Math.max(this.mine.slip, clamp((slip - 2.4) / 8));
      for (const side of spec.twoWheels ? [0] : [-1, 1]) {
        const i = (front ? 0 : 2) + (side > 0 ? 1 : 0),
          id = car.id + i,
          z = front ? az : -az,
          x = car.x + side * half * c + z * s,
          zz = car.z - side * half * s + z * c,
          g = floorAt(x, zz),
          kind = g.kind,
          y = g.y;
        // Off the ground there is nothing to rub against.
        if (kind === 'water' || car.y > y + 0.16 + (kind === 'metal' ? 0.5 : 0)) {
          v.skids.roll(v.now, id, x, y, zz, 0, tread, false, 1);
          continue;
        }
        if (mine) this.mine.soft = kind === 'soil' || kind === 'grass';
        const loose = (kind === 'soil' || kind === 'grass') && v.wet < 0.4,
          white = v.snow > 0.35 && kind !== 'floor',
          wet = v.wet > 0.15 && kind !== 'floor';
        if (far < 80)
          v.skids.roll(v.now, id, x, y + 0.012, zz, loose || white ? clamp(slip / 9) * 0.5 : dark * (wet ? 0.35 : 0.86) * (0.8 + 0.2 * weight), tread, loose, 55);
        if (near <= 0) continue;
        const heavy = weight * (front ? 0.55 : 1);
        let rate = 0,
          look = TYRESMOKE,
          alpha = 1,
          size = 1,
          tint = TYRESMOKE.tint;
        if (white) {
          rate = clamp((speed - 4) / 22) * 7 + smoke * 16;
          look = POWDER;
          alpha = 0.35 + 0.65 * clamp(slip / 8);
          tint = POWDER.tint;
        } else if (wet) {
          rate = clamp((speed - 6) / 20) * 24 * v.wet + smoke * 5;
          look = SPRAY;
          alpha = 0.65 + 0.75 * clamp((speed - 6) / 25);
          size = 0.75 + 0.6 * clamp(speed / 30);
          tint = SPRAY.tint;
        } else if (loose) {
          rate = clamp((speed - 2.5) / 16) * 7.5 + smoke * 14 + (spins ? 10 : 0);
          look = ROADDUST;
          alpha = 0.45 + 0.55 * clamp((speed + slip * 2) / 18);
          tint = dustOf(kind);
        } else {
          rate = smoke * 30;
          alpha = 0.3 + 0.95 * smoke;
          size = 0.75 + 0.5 * smoke;
        }
        // At speed the puffs would lie apart like pearls. More and thinner ones join into a plume.
        const dense = look === TYRESMOKE ? Math.min(44, speed / 0.55) : Math.min(20, speed / 1.1) * (front ? 0.3 : 1);
        if (rate > 0.6 && rate * heavy < dense) {
          alpha *= Math.sqrt((rate * heavy) / dense);
          rate = dense / heavy;
        }
        // Ultra adds sharpness, not fog.
        r.wheel[i] += dt * rate * heavy * near * v.budget.load * Math.max(0.5, Math.min(1, v.preset.density));
        // Rubber drags smoke along with the wheel. A spinning one throws it backwards.
        const back = spins ? -(2 + Math.random() * 3.2) * (along < -0.5 ? -1 : 1) : 0;
        let n = 0;
        while (r.wheel[i] > 1) {
          r.wheel[i]--;
          if (++n > 4) continue;
          v.puff(
            look,
            x + (Math.random() - 0.5) * 0.12,
            y + 0.05,
            zz + (Math.random() - 0.5) * 0.12,
            car.vx * (wet ? 0.5 : 0.28) + s * back + (Math.random() - 0.5) * 0.9,
            wet ? 0.8 + Math.random() * 1.2 : 0.25 + Math.random() * 0.6,
            car.vz * (wet ? 0.5 : 0.28) + c * back + (Math.random() - 0.5) * 0.9,
            size * weight * (0.75 + Math.random() * 0.5),
            alpha,
            y,
            0,
            -1,
            tint
          );
        }
        // Drops off a wet tyre, clods off a loose road.
        if (wet && speed > 7)
          for (let n = roll(dt * speed * 1.9 * near * v.preset.density); n > 0; n--)
            v.spark(DROP, x + (Math.random() - 0.5) * 0.16, y + 0.06, zz, car.vx * (0.35 + 0.4 * Math.random()) + (Math.random() - 0.5) * 2.4, 0.7 + Math.random() * 2.6, car.vz * (0.35 + 0.4 * Math.random()) + (Math.random() - 0.5) * 2.4, y, 0.8);
        else if (loose && (spins || slip > 3 || speed > 9) && Math.random() < dt * 14 * near * v.preset.density)
          v.crumbs(x, y + 0.05, zz, -s * 0.8, 0.8, -c * 0.8, 1, tint, 1.1, y);
      }
    }
  }
  clear() {
    this.rigs.clear();
  }
}
