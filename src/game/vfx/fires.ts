import type { VehicleState } from '../types';
import { cabOf, onCar, profiles } from '../bodywork';
import { vehicleSpec } from '../response';
import { EMBER, FLAME, OILSMOKE, OILTRAIL, RUSHFLAME, SOOT } from './looks';
import type { VfxManager } from './manager';

// Things that keep burning: wrecks, engines on fire, and what is left of a rocket. A fire that nobody
// looks at costs nothing. When it comes back into the picture, the smoke it would have made in the
// meantime is made up for: particles are born in the past.

interface Spot {
  x: number;
  y: number;
  z: number;
  size: number;
  until: number;
  life: number;
  seed: number;
  flame: number;
  smoke: number;
}
/** How strongly a wreck burns after so many seconds: flames for 5 to 20 s, smoke for longer. */
export function burning(age: number) {
  const fall = (from: number, to: number) => Math.max(0, Math.min(1, (to - age) / (to - from)));
  return { flame: Math.min(1, age * 1.2 + 0.3) * fall(7, 21), smoke: fall(12, 34), glow: fall(4, 21) };
}

interface Fire {
  flame: number;
  smoke: number;
  /** Moment of the last picture in which it could be seen. */
  seen: number;
  seed: number;
}

export class Fires {
  private spots: Spot[] = [];
  private cars = new Map<string, Fire>();
  /** The fire that is heard best, and how strongly it burns. */
  readonly nearest = { x: 0, y: 0, z: 0, level: 0, d: 0 };
  constructor(private v: VfxManager) {}
  private crackle(x: number, y: number, z: number, level: number) {
    const n = this.nearest,
      d = this.v.eye.distance(x, y, z) / Math.max(0.1, level);
    if (level > 0.03 && (n.level === 0 || d < n.d)) Object.assign(n, { x, y, z, level, d });
  }

  /** A small fire on the ground. */
  kindle(x: number, y: number, z: number, size: number, life: number) {
    this.spots.push({ x, y, z, size, life, until: this.v.now + life, seed: Math.random(), flame: 0, smoke: 0 });
    if (this.spots.length > 14) this.spots.shift();
  }

  update(vehicles: readonly VehicleState[], dt: number) {
    const { v } = this;
    this.nearest.level = 0;
    this.spots = this.spots.filter((s) => v.now < s.until);
    for (const s of this.spots) {
      const left = (s.until - v.now) / s.life,
        k = Math.min(1, left * 2.2) * s.size;
      this.blaze(s, s.x, s.y, s.z, 0, 0, k, 0.4 * k, dt, 0.35 * s.size, s.y, s.seed);
    }
    for (const car of vehicles) {
      const alight = car.burn !== undefined || !!car.wreck;
      if (!alight) {
        if (this.cars.size) this.cars.delete(car.id);
        continue;
      }
      let f = this.cars.get(car.id);
      if (!f) this.cars.set(car.id, (f = { flame: 0, smoke: 0, seen: v.now, seed: Math.random() }));
      if (car.wreck) this.wreck(car, f, dt);
      else this.engine(car, f, dt);
    }
    if (this.cars.size > vehicles.length)
      for (const id of this.cars.keys()) if (!vehicles.some((c) => c.id === id)) this.cars.delete(id);
  }

  /** A hood on fire. The closer to the end, the higher the flames. */
  private engine(car: VehicleState, f: Fire, dt: number) {
    const near = 1 - (car.burn ?? 0) / 5,
      at = hoodOf(car),
      k = 0.6 + 0.55 * near;
    this.blaze(f, at.x, at.y, at.z, car.vx, car.vz, k * at.size, k * at.size, dt, 0.42 * at.size, -1e3, f.seed);
  }

  private wreck(car: VehicleState, f: Fire, dt: number) {
    const { v } = this,
      { flame, smoke, glow } = burning(car.wreck!.age),
      spec = vehicleSpec(car),
      size = Math.max(0.45, Math.min(1.7, Math.cbrt(spec.mass / 1450))),
      cab = cabOf(car.specId),
      long = spec.length / 2,
      top = car.y + Math.min(spec.height * 0.7, 1.7);
    if (smoke <= 0) return;
    this.crackle(car.x, top, car.z, flame);
    const far = v.eye.distance(car.x, top, car.z);
    if (far > 330) return;
    const tall = 9 * size,
      visible = v.eye.sees(car.x, top + tall, car.z, tall + 4);
    if (!visible) return;
    // Make up for the time it was out of sight.
    const missed = Math.min(5, v.now - f.seen - dt);
    f.seen = v.now;
    const many = v.share(far, 300) * v.preset.density;
    if (missed > 0.3) {
      const n = Math.floor(missed * (3 + 2.6 * flame) * many);
      for (let i = 0; i < n; i++) this.plume(car, size, top, smoke, -(i / n) * missed);
    }
    f.smoke += dt * (3 + 2.6 * flame) * many;
    while (f.smoke > 1) {
      f.smoke--;
      this.plume(car, size, top, smoke, 0);
    }
    if (flame <= 0) return;
    // Flames out of the engine, the cabin and the boot, each with a life of its own.
    const places = [
      [0.55 * long, profiles[car.specId][4] * 0.96, 0.95],
      [cab.seat.z, spec.height * 0.62, 1.1],
      [-0.62 * long, profiles[car.specId][4] * 0.92, 0.75],
    ];
    f.flame += dt * 17 * flame * Math.max(0.45, many) * v.near(far, 1.6);
    while (f.flame > 1) {
      f.flame--;
      const [along, high, strength] = places[Math.floor(Math.random() * places.length)],
        beat = 0.72 + 0.4 * Math.sin(v.now * (1.1 + strength) + f.seed * 30 + along * 3),
        p = onCar(car, (Math.random() - 0.5) * spec.width * 0.62, along + (Math.random() - 0.5) * long * 0.4),
        k = size * strength * (0.85 + 0.72 * flame) * beat * (0.75 + Math.random() * 0.5);
      v.puff(FLAME, p.x, car.y + high - 0.12, p.z, 0, 0.4, 0, k, Math.min(1, 0.4 + flame));
    }
    if (Math.random() < dt * 9 * flame * v.near(far, 0.8)) {
      const p = onCar(car, (Math.random() - 0.5) * spec.width * 0.7, (Math.random() - 0.5) * long);
      v.spark(EMBER, p.x, top + 0.3, p.z, (Math.random() - 0.5) * 1.6, 1.6 + Math.random() * 2.4, (Math.random() - 0.5) * 1.6, -1e3, 0.8);
    }
    v.lamps.burn(v.now, car.x, top + 0.7, car.z, 17 * size, 62 * glow * size, 25 * glow * size, 6.5 * glow * size, f.seed);
    if (v.preset.haze && far < 40) v.haze.shimmer(v.eye, car.x, top + 0.9, car.z, 1.35 * size, 0.012 * flame, f.seed);
  }
  private plume(car: VehicleState, size: number, top: number, smoke: number, after: number) {
    const p = onCar(car, (Math.random() - 0.5) * 0.8, (Math.random() - 0.4) * 1.6);
    this.v.puff(SOOT, p.x, top + 0.25, p.z, (Math.random() - 0.5) * 0.9, 1.2 + Math.random(), (Math.random() - 0.5) * 0.9, size * (0.44 + 0.4 * smoke) * (0.8 + 0.4 * Math.random()), 0.36 + 0.6 * smoke, -1e3, after);
  }

  /** Flames, smoke and light at one place. */
  private blaze(f: { flame: number; smoke: number }, x: number, y: number, z: number, vx: number, vz: number, flame: number, smoke: number, dt: number, wide: number, floor: number, seed: number) {
    const { v } = this,
      far = v.eye.distance(x, y, z);
    this.crackle(x, y, z, Math.min(1, flame));
    if (far > 160 || !v.eye.sees(x, y + 2, z, 5)) return;
    const many = v.share(far, 160) * v.preset.density,
      speed = Math.hypot(vx, vz),
      fast = Math.min(1, speed / 9);
    f.flame += dt * (13 + 12 * fast) * Math.max(0.5, many) * Math.min(1.4, 0.4 + flame);
    while (f.flame > 1) {
      f.flame--;
      const k = flame * (0.6 + Math.random() * 0.5);
      // On a moving car they ride along and lean backwards.
      v.puff(fast > 0.25 ? RUSHFLAME : FLAME, x + (Math.random() - 0.5) * wide * 2, y - 0.08, z + (Math.random() - 0.5) * wide * 2, vx * (0.75 + 0.23 * fast), 0.4, vz * (0.75 + 0.23 * fast), k, 1, floor);
    }
    // At speed the same smoke is spread over a longer way, and torn.
    f.smoke += dt * (7 + Math.min(14, speed * 0.8)) * many * Math.min(1.3, 0.3 + smoke);
    while (f.smoke > 1) {
      f.smoke--;
      v.puff(fast > 0.9 ? OILTRAIL : OILSMOKE, x + (Math.random() - 0.5) * wide, y + 0.35 * flame, z + (Math.random() - 0.5) * wide, vx * (0.4 + 0.3 * Math.random()), 0.5 + Math.random() * (0.8 + 1.8 * fast), vz * (0.4 + 0.3 * Math.random()), (0.5 + 0.65 * smoke) * (0.75 + 0.6 * Math.random()), Math.min(1, 0.5 + smoke * 0.6), floor);
    }
    if (Math.random() < dt * 3.5 * flame) v.spark(EMBER, x, y + 0.3, z, vx * 0.5 + (Math.random() - 0.5), 1.4 + Math.random() * 2, vz * 0.5 + (Math.random() - 0.5), floor, 0.7);
    v.lamps.burn(v.now, x, y + 0.6, z, 11, 24 * flame, 9.8 * flame, 2.6 * flame, seed);
    if (v.preset.haze && far < 25) v.haze.shimmer(v.eye, x, y + 0.7, z, 0.75 * flame, 0.01, seed);
  }
  clear() {
    this.spots.length = 0;
    this.cars.clear();
  }
}

/** Where smoke comes out of an engine: the hood, or the back of the bus. */
export function hoodOf(car: VehicleState) {
  const spec = vehicleSpec(car),
    [, , , front, belt] = profiles[car.specId],
    long = spec.length / 2;
  if (spec.twoWheels) return { ...onCar(car, 0, 0.02), y: car.y + 0.62, size: car.specId === 'city_bmx' ? 0.35 : 0.6 };
  if (car.specId === 'city_bus') return { ...onCar(car, 0, -long + 0.25), y: car.y + 1.5, size: 1.15 };
  // Between the windscreen and the bumper.
  return { ...onCar(car, 0, long * (0.35 * front + 0.6)), y: car.y + belt + 0.02, size: 1 };
}
