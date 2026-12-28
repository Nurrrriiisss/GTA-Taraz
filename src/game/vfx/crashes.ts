import { onCar } from '../bodywork';
import { anatomyOf, PANE, PANE_BACK, PART, WHEELS } from '../damage/anatomy';
import type { Damage } from '../damage/state';
import { vehicleSpec } from '../response';
import type { SimEvent, VehicleState } from '../types';
import type { WorldSimState } from '../vehiclePhysics';
import { roll } from './budget';
import { hoodOf } from './fires';
import { floorAt } from './ground';
import { CHIPDUST, CRUMB, DROP, HOTSPARK, IMPACTFLASH, STEAM, type Tone } from './looks';
import type { VfxManager } from './manager';

// What a crash looks and sounds like beyond the bent metal: sparks that fly the way the car slides,
// paint and plastic, crumbs of glass, steam from a torn radiator, and loose parts that clatter down
// the street. Everything follows the numbers of the simulation: the depth of the dent, the speed
// along the wall, the water that is left.

const MASONRY: Tone = [0.56, 0.52, 0.46],
  BARK: Tone = [0.2, 0.14, 0.09],
  PLASTIC: Tone = [0.03, 0.032, 0.036],
  rnd = (k = 1) => (Math.random() - 0.5) * 2 * k,
  tones = new Map<number, Tone>();
/** Colour of a chip of paint. */
function toneOf(hex: number): Tone {
  let t = tones.get(hex);
  if (!t) {
    const lin = (c: number) => (c / 255) ** 2.2;
    tones.set(hex, (t = [lin(hex >> 16), lin((hex >> 8) & 255), lin(hex & 255)]));
  }
  return t;
}

export class Crashes {
  /** How loudly something scrapes this moment, and where. The engine passes it on to the ears. */
  readonly grind = { x: 0, y: 0, z: 0, level: 0, pitch: 1 };
  /** The same for the hiss of steam. */
  readonly hiss = { x: 0, y: 0, z: 0, level: 0, pitch: 1 };
  private drip = new Map<string, number>();
  /** When a car was last heard knocking against something. */
  private knocked = new Map<string, number>();
  constructor(private v: VfxManager) {}

  /** Returns true when the event was one of its own. */
  happen(e: SimEvent, sim: WorldSimState): boolean {
    switch (e.type) {
      case 'crash':
        this.crash(e, sim);
        return true;
      case 'scrape':
        this.scrape(e, sim);
        return true;
      case 'part_loose':
        this.v.sound(e.intensity >= 1 ? 'creak' : 'slam', e.x, e.y ?? 0.7, e.z, e.intensity >= 1 ? 0.8 : e.intensity * 1.3);
        return true;
      case 'part_off': {
        const y = e.y ?? 0.6,
          small = e.part === PART.mirrorL || e.part === PART.mirrorR || (e.part ?? 0) >= PART.lampFR;
        this.v.sound(small ? 'snap' : 'clank', e.x, y, e.z, small ? 0.6 : 1);
        this.bits(e.x, y, e.z, car(sim, e.car), small ? 4 : 9, PLASTIC);
        return true;
      }
      case 'glass':
        this.glass(e, sim);
        return true;
      case 'tyre':
        this.v.sound(e.intensity > 0.28 ? 'burst' : 'leak', e.x, 0.3, e.z);
        if (e.intensity > 0.28) this.v.dust(e.x, 0.15, e.z, 4, 1.2);
        return true;
    }
    return false;
  }
  private crash(e: SimEvent, sim: WorldSimState) {
    const { v } = this,
      { x, z } = e,
      y = e.y ?? 0.6,
      depth = e.depth ?? 0.05,
      grade = e.grade ?? 1,
      far = v.eye.distance(x, y, z),
      many = v.share(far) * v.preset.density,
      k = Math.min(1.7, 0.25 + depth * 3.4),
      nx = e.nx ?? 0,
      ny = e.ny ?? 0,
      nz = e.nz ?? 0,
      floor = floorAt(x, z).y,
      own = car(sim, e.car),
      vx = own?.vx ?? 0,
      vz = own?.vz ?? 0,
      paint = toneOf(own ? (own.customColor ?? vehicleSpec(own).primaryColor) : 0x888888),
      r = Math.random;
    if (grade === 1 && own) {
      // Bouncing along a wall is one long noise, not twenty knocks.
      if (v.now - (this.knocked.get(own.id) ?? -9) < 0.35) return;
      this.knocked.set(own.id, v.now);
    }
    v.sound(grade === 1 ? 'bump' : grade === 4 ? 'smash' : 'crunch', x, y, z, [0, 0.55, 0.75, 1, 1.15][grade], 1.25 - Math.min(0.45, depth));
    if (e.surface === 'stone') v.sound('stone', x, y, z, 0.6 + 0.4 * k);
    else if (e.surface === 'wood') v.sound('wood', x, y, z, 0.8 + 0.5 * k, 0.6);
    v.shake.blast(v.now, 0.05 + 0.17 * grade * k, x, z, sim.player.x, sim.player.z);
    if (many <= 0) return;
    // Metal on stone and metal on metal, in the plane of the blow and with the movement that is left.
    const sparks = e.surface === 'wood' ? 4 : 26;
    for (let i = roll(sparks * k * many * (grade > 1 ? 1 : 0.35)); i > 0; i--) {
      const a = r() * 6.283,
        f = (2 + r() * 9) * Math.min(1.3, 0.5 + k * 0.5),
        // Two directions across the blow: level and up.
        side = Math.cos(a) * f,
        up = Math.sin(a) * f;
      v.spark(HOTSPARK, x + rnd(0.3), y * (0.5 + r() * 0.7), z + rnd(0.3), nz * side + nx * r() * 3 + vx * 0.35, Math.abs(up) * 0.7 + ny * 2, -nx * side + nz * r() * 3 + vz * 0.35, floor, 1.1 + r());
    }
    if (grade > 2) {
      v.puff(IMPACTFLASH, x, y, z, 0, 0, 0, 2.2 * k);
      v.lamps.flash(v.now, x, y, z, 7, 11 * k, 6.5 * k, 2.6 * k, 0.1);
    }
    // Dust off the road and out of the seams, and off the wall in its own colour.
    if (grade > 1) v.dust(x, y * 0.5, z, 1 + grade, 0.8 + grade * 0.45);
    if (e.surface === 'stone' && grade > 1) {
      for (let i = roll(5 * k * many); i > 0; i--) v.puff(CHIPDUST, x + rnd(0.7) * nz, y + rnd(0.5), z + rnd(0.7) * nx, nx * (1 + r() * 3), 0.5 + r() * 1.4, nz * (1 + r() * 3), 1.6 + r() * 1.6, 0.8, floor, 0, -1, MASONRY);
      v.crumbs(x, y, z, nx, 0.4, nz, 10 * k * many, MASONRY, 1.1, floor);
    } else if (e.surface === 'wood') v.crumbs(x, y, z, nx, 0.4, nz, 14 * k * many, BARK, 1.1, floor);
    v.crumbs(x, y, z, nx, 0.5, nz, (4 + 12 * k) * many, paint, 1 + k * 0.4, floor);
    if (grade > 1 && v.near(far) > 0) this.bits(x, y, z, own, (1.5 + 5 * k) * many, PLASTIC);
  }
  /** Broken plastic and trim. */
  private bits(x: number, y: number, z: number, own: VehicleState | undefined, n: number, tint: Tone) {
    const { v } = this,
      far = v.eye.distance(x, y, z);
    if (v.near(far) <= 0) return;
    const vx = own ? own.vx * 0.55 : 0,
      vz = own ? own.vz * 0.55 : 0,
      r = Math.random;
    for (let i = roll(n * v.share(far) * v.preset.density); i > 0; i--)
      v.scrap.toss('chip', x + rnd(0.3), y + rnd(0.15), z + rnd(0.3), vx + rnd(3.4), 1 + r() * 3.4, vz + rnd(3.4), 7 + r() * 6, 0.35 + r() * 0.75, 0x202227, 6);
    v.crumbs(x, y, z, 0, 0.8, 0, n * v.share(far), tint, 0.9, floorAt(x, z).y);
  }
  /** A pane bursts into crumbs that keep the speed of the car, or cracks with a sharp tick. */
  private glass(e: SimEvent, sim: WorldSimState) {
    const { v } = this,
      y = e.y ?? 1.1,
      own = car(sim, e.car),
      far = v.eye.distance(e.x, y, e.z);
    if (e.intensity < 0) {
      v.sound('crack', e.x, y, e.z, 0.8);
      return;
    }
    v.sound('shatter', e.x, y, e.z);
    if (!own || v.near(far, 1.2) <= 0) return;
    const spec = anatomyOf(own.specId).panes.find((p) => p.id === e.part);
    if (!spec) return;
    const many = v.share(far) * v.preset.density,
      wide = spec.id === PANE || spec.id === PANE_BACK,
      out = wide ? 0 : Math.sign(spec.x),
      c = Math.cos(own.yaw),
      s = Math.sin(own.yaw),
      r = Math.random,
      floor = floorAt(e.x, e.z).y;
    for (let i = roll(26 * many); i > 0; i--) {
      const u = rnd(spec.long),
        at = onCar(own, wide ? u : spec.x, wide ? spec.z : spec.z + u),
        f = 0.6 + r() * 2.4,
        along = wide ? Math.sign(spec.z) * f : rnd(1);
      v.scrap.toss('glass', at.x, y + rnd(spec.high), at.z, own.vx * 0.8 + out * f * c + along * s, 0.4 + r() * 2, own.vz * 0.8 - out * f * s + along * c, 5 + r() * 5, 0.4 + r() * 0.8, 0xb9d4dd, 5);
    }
    // The finest of it is only a glitter in the air.
    for (let i = roll(46 * many); i > 0; i--) {
      const u = rnd(spec.long),
        at = onCar(own, wide ? u : spec.x, wide ? spec.z : spec.z + u);
      v.spark(CRUMB, at.x, y + rnd(spec.high), at.z, own.vx * 0.85 + rnd(1.6) + out * c, r() * 1.8, own.vz * 0.85 + rnd(1.6) - out * s, floor, 0.4 + r() * 0.5, 0, undefined, [0.72, 0.84, 0.88]);
    }
  }
  private scrape(e: SimEvent, sim: WorldSimState) {
    const { v } = this,
      y = e.y ?? 0.5,
      far = v.eye.distance(e.x, y, e.z),
      speed = e.intensity,
      own = car(sim, e.car);
    this.hear(this.grind, e.x, y, e.z, Math.min(1, speed / 16), 0.75 + Math.min(0.7, speed / 40), far);
    const many = v.share(far, v.preset.reach) * v.preset.density;
    if (many <= 0 || !own) return;
    const floor = floorAt(e.x, e.z).y,
      nx = e.nx ?? 0,
      nz = e.nz ?? 0,
      r = Math.random;
    for (let i = roll(Math.min(9, speed * 0.42) * many); i > 0; i--) {
      // They fly on in the direction of travel, fan out from the wall and fall behind.
      const f = 0.35 + r() * 0.55;
      v.spark(HOTSPARK, e.x + rnd(0.12), y + rnd(0.12), e.z + rnd(0.12), own.vx * f + nx * (0.5 + r() * 2.2) + rnd(0.8), 0.3 + r() * 2.6, own.vz * f + nz * (0.5 + r() * 2.2) + rnd(0.8), floor, 1 + r() * 0.7);
    }
    if (r() < 0.25 * many) v.crumbs(e.x, y, e.z, nx, 0.4, nz, 2, toneOf(own.customColor ?? vehicleSpec(own).primaryColor), 0.8, floor);
    if (r() < 0.12) v.lamps.flash(v.now, e.x + nx * 0.2, y, e.z + nz * 0.2, 3.4, 3, 1.7, 0.6, 0.06);
  }
  private hear(to: { x: number; y: number; z: number; level: number; pitch: number }, x: number, y: number, z: number, level: number, pitch: number, far: number) {
    const loud = level / (1 + far / 9);
    if (loud <= to.level) return;
    Object.assign(to, { x, y, z, pitch, level: loud });
  }

  update(sim: WorldSimState, dt: number) {
    const { v } = this;
    this.hiss.level = 0;
    for (const c of sim.vehicles) {
      const d = c.damage;
      if (!d || c.wreck) continue;
      const far = v.eye.distance(c.x, c.y + 0.7, c.z);
      if (far > v.preset.reach * 1.4) continue;
      this.steam(c, d, far, dt);
      this.rims(c, d, far);
    }
    for (const o of sim.loose) {
      if (o.asleep || o.knock < 1.1) continue;
      const far = v.eye.distance(o.x, o.y, o.z);
      if (far > 70) continue;
      const heavy = o.mass > 10,
        gain = Math.min(1, o.knock / 6) * (heavy ? 1 : 0.7);
      v.sound(o.wheel ? 'thud' : heavy ? 'clank' : o.mass > 4 ? 'clank' : 'crumb', o.x, o.y, o.z, gain, heavy ? 0.85 : 1.25);
      const many = v.share(far, v.preset.reach) * v.preset.density;
      if (o.wheel || o.knock < 2 || many <= 0) continue;
      const floor = floorAt(o.x, o.z);
      if (!floor.hard || floor.kind === 'water') continue;
      for (let i = roll(o.knock * many); i > 0; i--) v.spark(HOTSPARK, o.x, floor.y + 0.03, o.z, o.vx * 0.5 + rnd(2), 0.8 + Math.random() * 2, o.vz * 0.5 + rnd(2), floor.y, 1);
    }
    if (this.drip.size > 40) this.drip.clear();
    if (this.knocked.size > 60) this.knocked.clear();
  }
  /** Water on a hot engine, as long as there is water. Then only the heat is left. */
  private steam(c: VehicleState, d: Damage, far: number, dt: number) {
    const { v } = this,
      leaks = d.radiator < 0.93 && d.coolant > Math.max(0.02, (d.radiator - 0.12) / 0.55) + 0.01,
      power = Math.min(1, (leaks ? (1 - d.radiator) * 1.1 : 0) + Math.max(0, d.heat - 0.6) * 1.6);
    if (power <= 0.02) return;
    const at = hoodOf(c),
      s = Math.sin(c.yaw),
      q = Math.cos(c.yaw),
      near = v.near(far, 1.1),
      speed = Math.hypot(c.vx, c.vz);
    this.hear(this.hiss, at.x, at.y, at.z, power * 0.8, 0.9 + 0.3 * power, far);
    if (near <= 0) return;
    let due = (this.drip.get(c.id) ?? 0) + dt * 20 * power * near * v.budget.load * v.budget.engine() * Math.max(0.5, v.preset.density);
    while (due > 1) {
      due--;
      const side = rnd(0.62) * at.size;
      v.puff(STEAM, at.x + q * side + s * 0.35, at.y - 0.05, at.z - s * side + q * 0.35, c.vx * 0.7 + rnd(0.5), 1.1 + Math.random() * 1.6 * (0.5 + power), c.vz * 0.7 + rnd(0.5), at.size * (0.8 + 0.7 * Math.random()), (0.7 + 0.9 * power) * near);
      if (leaks && Math.random() < 0.4 && speed < 25) {
        const nose = onCar(c, rnd(0.4), anatomyOf(c.specId).L - 0.35);
        v.spark(DROP, nose.x, c.y + 0.28, nose.z, c.vx * 0.9, -0.2, c.vz * 0.9, c.y, 0.7);
      }
    }
    this.drip.set(c.id, due);
  }
  /** A rim without a tyre, or the hub without a wheel, on the road. */
  private rims(c: VehicleState, d: Damage, far: number) {
    const speed = Math.hypot(c.vx, c.vz);
    if (speed < 4 || c.y > 0.1) return;
    const { v } = this;
    d.corners.forEach((k, i) => {
      if (!k.off && k.air > 0.03) return;
      const p = anatomyOf(c.specId).parts.find((q) => q.id === WHEELS[i]);
      if (!p) return;
      const at = onCar(c, p.x, p.z);
      this.hear(this.grind, at.x, 0.1, at.z, Math.min(1, speed / 24) * (k.off ? 0.9 : 0.35), 0.7, far);
      const many = v.share(far, v.preset.reach) * v.preset.density;
      if (many <= 0 || (!k.off && speed < 11)) return;
      for (let n = roll(Math.min(4, speed * 0.16) * (k.off ? 1 : 0.4) * many); n > 0; n--)
        v.spark(HOTSPARK, at.x, c.y + 0.04, at.z, c.vx * (0.3 + Math.random() * 0.4) + rnd(1.2), 0.5 + Math.random() * 2, c.vz * (0.3 + Math.random() * 0.4) + rnd(1.2), c.y, 1);
    });
  }
  /** At the end of a frame: what was heard fades unless it goes on. */
  fade(dt: number) {
    this.grind.level *= Math.exp(-dt * 11);
    if (this.grind.level < 0.004) this.grind.level = 0;
  }
  clear() {
    this.drip.clear();
    this.grind.level = this.hiss.level = 0;
  }
}
const car = (sim: WorldSimState, id?: string) => (id ? sim.vehicles.find((v) => v.id === id) : undefined);
