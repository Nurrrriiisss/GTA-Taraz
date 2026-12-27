import { roll } from './budget';
import { dustOf, floorAt } from './ground';
import {
  AFTERGLOW,
  COLUMN,
  DROP,
  EMBER,
  EMBERSMOKE,
  FIREBALL,
  FIRECORE,
  FLASH,
  GROUNDDUST,
  SHELL,
  SOOT,
  SPARK,
  SPRAY,
  TRAILFIRE,
  TRAILSMOKE,
} from './looks';
import type { VfxManager } from './manager';

// A blast in four stages.
//   0 to 0.1 s    a white flash, a pressure wave, a jolt of the camera
//   0.1 to 0.8 s  the fireball tears itself apart in a few uneven lobes, sparks fly
//   0.5 to 5 s    black smoke climbs, scrap burns and falls, dust rolls over the ground, embers hang
//   5 s and more  what burns goes on burning (fires.ts), the ground stays black
// Particles may be born in the future, so a blast is written down in one go and plays by itself.

export interface Blast {
  /** 1 is a car. A motorbike is 0.65, a bus 1.55. */
  size: number;
  /** Paint of the car that blew up. Without one it was a rocket. */
  paint?: number;
  /** Height above the ground at which it goes off is kept. */
  id?: string;
}
const TAU = Math.PI * 2;

export function explode(v: VfxManager, x: number, y: number, z: number, { size, paint }: Blast) {
  const { now, preset } = v,
    ground = floorAt(x, z),
    floor = ground.y,
    kind = ground.kind,
    water = kind === 'water',
    low = y - floor < 3.2 * size,
    far = v.eye.distance(x, y, z),
    seen = v.eye.sees(x, y + 4 * size, z, 13 * size),
    // A blast is worth more than anything else, so distance thins it out slowly.
    many = v.share(far, 260) * preset.density,
    s = size,
    speed = Math.sqrt(size),
    r = Math.random,
    away = () => (r() - 0.5) * 2;

  // ---- Stage 1
  v.puff(FLASH, x, y + 0.3 * s, z, 0, 0, 0, s);
  v.puff(AFTERGLOW, x, y + 0.8 * s, z, 0, 0.6, 0, s);
  v.lamps.flash(now, x, y + 1.1 * s, z, 46 * speed, 1700 * s, 1250 * s, 760 * s, 0.17);
  v.lamps.flash(now, x, y + 2 * s, z, 40 * speed, 560 * s, 235 * s, 66 * s, 1.35);
  v.shake.blast(now, size, x, z, v.eye.at.x, v.eye.at.z);
  if (preset.haze) v.haze.wave(now, x, y + 0.4, z, 12.5 * s, 0.36, 0.045);
  v.puff(SHELL, x, y + 0.4, z, 0, 0, 0, s, preset.haze ? 0.2 : 0.6);

  // ---- Stage 2. The lobes: petrol never spreads evenly.
  const lobes = Array.from({ length: 5 }, (_, i) => {
    const turn = ((i + r() * 0.8) / 5) * TAU,
      up = 0.25 + r() * 1.05;
    return { x: Math.cos(turn) * Math.cos(up), y: Math.sin(up), z: Math.sin(turn) * Math.cos(up), force: 0.55 + r() * 0.75 };
  });
  for (let i = roll(4 * Math.max(0.6, many)); i > 0; i--)
    v.puff(FIRECORE, x + away() * 0.5 * s, y + r() * 0.8 * s, z + away() * 0.5 * s, away() * 5 * speed, 2 + r() * 6 * speed, away() * 5 * speed, s, 1, floor);
  for (let i = roll(14 * Math.max(0.5, many)); i > 0; i--) {
    const l = lobes[i % lobes.length],
      force = (4 + r() * 11) * l.force * speed,
      spread = 0.42;
    v.puff(
      FIREBALL,
      x + away() * 0.45 * s,
      y + (r() * 0.7 - 0.1) * s,
      z + away() * 0.45 * s,
      (l.x + away() * spread) * force,
      (l.y + away() * spread) * force + 1.5,
      (l.z + away() * spread) * force,
      s * (0.72 + r() * 0.5),
      1,
      floor,
      r() * 0.05
    );
  }
  for (let i = roll(78 * many * v.near(far, 1.2)); i > 0; i--) {
    const turn = r() * TAU,
      up = Math.asin(r() ** 0.7),
      force = (7 + 25 * r() ** 1.6) * speed;
    v.spark(SPARK, x, y + 0.4 * s, z, Math.cos(turn) * Math.cos(up) * force, Math.sin(up) * force + 2, Math.sin(turn) * Math.cos(up) * force, floor, 0.8 + r() * 0.9, r() * 0.06);
  }

  // ---- Stage 3
  // The cloud: first billows that still glow inside, then plain soot on top of the fire.
  const glowing = roll(5 * Math.max(0.5, many));
  for (let i = 0; i < glowing; i++)
    v.puff(EMBERSMOKE, x + away() * 1.2 * s, y + (0.8 + r() * 1.6) * s, z + away() * 1.2 * s, away() * 2.2, 2.5 + r() * 3, away() * 2.2, s * (0.8 + r() * 0.4), 0.95, floor, 0.16 + (i / glowing) * 0.6);
  const soot = roll(16 * Math.max(0.45, many));
  for (let i = 0; i < soot; i++) {
    const k = i / soot;
    v.puff(SOOT, x + away() * 1.1 * s, y + (0.6 + r() * 1.2) * s, z + away() * 1.1 * s, away() * 1.5, 1.6 + r() * 2.6, away() * 1.5, s * (0.85 + r() * 0.55), 1 - k * 0.25, floor, 0.4 + k * 2.9);
  }
  if (water) splash(v, x, z, 1.7 * s, 2.7);
  else if (low) {
    const tint = dustOf(kind, v.snow),
      n = roll(12 * many);
    for (let i = 0; i < n; i++) {
      const turn = ((i + r()) / n) * TAU,
        force = (8 + r() * 11) * speed;
      v.puff(GROUNDDUST, x + Math.cos(turn) * 0.8 * s, floor + 0.35, z + Math.sin(turn) * 0.8 * s, Math.cos(turn) * force, 0.6 + r() * 1.6, Math.sin(turn) * force, s * (0.7 + r() * 0.6), kind === 'floor' ? 0.6 : 1, floor, 0.04 + r() * 0.12, -1, tint);
    }
    v.marks.add(now, 'bigBurn', x, floor, z, 0, 1, 0, (3.1 + r() * 0.5) * s, 110, 1, 0.9);
    // A wall close by is blackened as well.
    const wall = v.wallNear(x, y, z, 3.4 * s);
    if (wall) v.marks.add(now, 'burn', wall.x, Math.max(1.2, y), wall.z, wall.nx, 0, wall.nz, (2.5 - wall.d * 0.4) * s, 110, 0.85 * (1 - wall.d / (4.2 * s)));
  }
  for (let i = roll(42 * many * v.near(far, 0.8)); i > 0; i--)
    v.spark(EMBER, x + away() * 2 * s, y + r() * 2.2 * s, z + away() * 2 * s, away() * 6, 2 + r() * 7, away() * 6, floor, 0.7 + r() * 0.8, 0.12 + r() * 1.3);

  // Scrap. Some of it burns and draws arcs of fire through the air.
  const close = v.near(far, 1.4);
  if (close > 0.05) {
    const fling = (kindOf: 'chip' | 'panel' | 'wheel' | 'glass', n: number, force: number, scale: number, color: number, life: number, fire = 0) => {
      for (let i = roll(n * Math.min(1, many) * close); i > 0; i--) {
        const turn = r() * TAU,
          up = 0.5 + r() * 0.85,
          f = force * (0.55 + r() * 0.75) * speed;
        v.scrap.toss(kindOf, x + away() * 0.6 * s, y + 0.3, z + away() * 0.6 * s, Math.cos(turn) * Math.cos(up) * f, Math.sin(up) * f, Math.sin(turn) * Math.cos(up) * f, life * (0.7 + r() * 0.6), scale * (0.6 + r() * 0.9), color, 1.2 + r() * 2.5, fire && r() < 0.75 ? fire * (0.6 + r() * 0.8) : 0);
      }
    };
    fling('chip', 9, 15, 1.5, 0x2a2624, 7, 1.7);
    if (paint !== undefined) {
      fling('panel', 3 * s, 10, 1, paint, 14, 2.6);
      fling('panel', 3 * s, 12, 0.6, 0x1d1c1e, 12, 1.2);
      fling('wheel', 1.6, 9, 1, 0x8d8d90, 16, 3.5);
      fling('glass', 16, 11, 1.1, 0xb9d4dd, 6);
    }
  }
  if (!seen && far > 90) return;
  // A rocket leaves a few flames where it struck. A car burns by itself.
  if (paint === undefined && low && !water)
    for (let i = roll(2.6); i > 0; i--) v.fires.kindle(x + away() * 1.6 * s, floor, z + away() * 1.6 * s, 0.35 + r() * 0.35, 3 + r() * 4);
}

/** Something strikes the river: a white column, drops and rings. `force` throws it up higher. */
export function splash(v: VfxManager, x: number, z: number, size: number, force = 1) {
  const { now } = v,
    { y } = floorAt(x, z),
    far = v.eye.distance(x, y, z),
    many = v.share(far, 120) * v.preset.density,
    r = Math.random,
    away = () => (r() - 0.5) * 2;
  for (let i = 0; i < 3; i++) v.marks.add(now + i * 0.22, 'ring', x, y + 0.02, z, 0, 1, 0, size * (1.3 - i * 0.25), 2.4 + size, 0.9 - i * 0.2);
  for (let i = roll(9 * Math.min(1.4, size) * force * many + 1); i > 0; i--)
    v.puff(force > 1 ? COLUMN : SPRAY, x + away() * 0.4 * size, y + 0.05, z + away() * 0.4 * size, away() * 1.3 * size, (1.5 + r() * 5) * Math.sqrt(size) * force, away() * 1.3 * size, size * (0.5 + r() * 0.6), 2.2, y);
  for (let i = roll(26 * Math.min(1.6, size) * force * many); i > 0; i--)
    v.spark(DROP, x + away() * 0.15 * size, y + 0.05, z + away() * 0.15 * size, away() * 2.4 * Math.sqrt(size * force), (1.5 + r() * 5.5) * Math.sqrt(size) * force, away() * 2.4 * Math.sqrt(size * force), y, 0.7 + size * 0.5 * r(), 0, 0.5 + force * 0.5 * r());
}

/** Fire and smoke behind a burning piece in flight. */
export function trail(v: VfxManager, b: { x: number; y: number; z: number; vx: number; vy: number; vz: number; fire: number; size: number; last: { x: number; y: number; z: number } }) {
  const step = Math.hypot(b.x - b.last.x, b.y - b.last.y, b.z - b.last.z),
    gap = 0.34 / Math.max(0.5, v.budget.load);
  if (step < gap && b.fire > 0.05) {
    // Lying still it burns down quietly.
    if (Math.hypot(b.vx, b.vz) > 0.3 || Math.random() > 0.09) return;
  }
  const n = Math.min(4, Math.max(1, Math.floor(step / gap))),
    k = Math.min(1, b.fire);
  for (let i = 1; i <= n; i++) {
    const t = i / n,
      x = b.last.x + (b.x - b.last.x) * t,
      y = b.last.y + (b.y - b.last.y) * t,
      z = b.last.z + (b.z - b.last.z) * t;
    v.puff(TRAILFIRE, x, y + 0.03, z, b.vx * 0.12, b.vy * 0.12 + 0.3, b.vz * 0.12, 0.6 + 0.5 * k * b.size, k);
    if (Math.random() < 0.75) v.puff(TRAILSMOKE, x, y + 0.08, z, b.vx * 0.08, b.vy * 0.08 + 0.4, b.vz * 0.08, 0.8 + 0.4 * b.size, 0.4 + 0.6 * k);
  }
  b.last.x = b.x;
  b.last.y = b.y;
  b.last.z = b.z;
}
