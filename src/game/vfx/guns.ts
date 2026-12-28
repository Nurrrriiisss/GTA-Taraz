import { armed, markOf, trace, weaponSpec, type Tracer, type WeaponId } from '../arsenal';
import type { SimEvent } from '../types';
import type { Surface } from '../surfaces';
import type { WorldSimState } from '../vehiclePhysics';
import { Spring } from '../motion/settle';
import { roll } from './budget';
import { splash } from './explosions';
import { floorAt } from './ground';
import {
  CHIPDUST,
  EARTH,
  GUNSMOKE,
  HOTSPARK,
  IMPACTFLASH,
  MUZZLE,
  MUZZLEGLOW,
  MUZZLESTAR,
  STONE,
  TIMBER,
  TRACER,
  TRAILFIRE,
  TRAILSMOKE,
  TURF,
} from './looks';
import type { VfxManager } from './manager';

// Everything around a shot: flash, smoke, light, casing, tracer, what the bullet does to a surface,
// and the push it gives the camera. The shot itself is worked out in arsenal.ts and not touched here.

/** End of a barrel in the world, and the direction it points. */
export interface Muzzle {
  x: number;
  y: number;
  z: number;
  dx: number;
  dy: number;
  dz: number;
}
export interface GunLinks {
  /** The gun in Nurislam's hand, as it is drawn. */
  muzzle: () => Muzzle | null;
  /** The gun of an officer or of somebody from a crew. */
  muzzleOf: (id: string) => Muzzle | null;
  /** The visible surface that a bullet meets, close to where the simulation says. */
  surface: (from: { x: number; y: number; z: number }, to: { x: number; y: number; z: number }) => { x: number; y: number; z: number; nx: number; ny: number; nz: number } | null;
}
interface Feel {
  /** Size of the flash, power of its light. */
  flash: number;
  light: number;
  /** Smoke of one shot, and how much warmer it makes the barrel. */
  smoke: number;
  warm: number;
  /** One round in so many leaves a visible streak. */
  tracer: number;
  casing: 'casing' | 'shell' | null;
  /** Seconds from the shot to the casing: a shotgun is pumped first. */
  after: number;
  /** Radians up and sideways, metres back. */
  kick: [number, number, number];
  /** How far one shot opens the crosshair, in pixels. */
  open: number;
}
export const FEEL: Partial<Record<WeaponId, Feel>> = {
  pistol: { flash: 0.85, light: 0.9, smoke: 1, warm: 0.11, tracer: 5, casing: 'casing', after: 0, kick: [0.0075, 0.0022, 0.012], open: 8 },
  smg: { flash: 0.72, light: 0.75, smoke: 0.7, warm: 0.055, tracer: 4, casing: 'casing', after: 0, kick: [0.0034, 0.0022, 0.007], open: 3.6 },
  shotgun: { flash: 1.45, light: 1.6, smoke: 2.6, warm: 0.3, tracer: 6, casing: 'shell', after: 0.34, kick: [0.021, 0.004, 0.034], open: 20 },
  rifle: { flash: 1.15, light: 1.2, smoke: 0.9, warm: 0.075, tracer: 3, casing: 'casing', after: 0, kick: [0.0056, 0.003, 0.011], open: 5 },
  rocket: { flash: 1.7, light: 2.2, smoke: 5, warm: 0.6, tracer: 0, casing: null, after: 0, kick: [0.024, 0.006, 0.04], open: 24 },
};
/** How strongly the simulation's sounds for each weapon are named. See sound/voices.ts. */
const VOICE: Partial<Record<WeaponId, string>> = { pistol: 'pistol', smg: 'smg', shotgun: 'shotgun', rifle: 'rifle', rocket: 'launch' };
/** Dust, and how many crumbs and sparks, for every surface. */
const BREAKS: Record<Surface, { tint: readonly [number, number, number]; dust: number; crumbs: number; size: number }> = {
  stone: { tint: STONE, dust: 3, crumbs: 7, size: 1 },
  asphalt: { tint: [0.24, 0.23, 0.22], dust: 2.4, crumbs: 6, size: 0.85 },
  metal: { tint: [0.35, 0.35, 0.36], dust: 0.7, crumbs: 0, size: 0.5 },
  glass: { tint: [0.8, 0.88, 0.9], dust: 0.8, crumbs: 5, size: 0.45 },
  rubber: { tint: [0.06, 0.06, 0.065], dust: 1.6, crumbs: 3, size: 0.6 },
  wood: { tint: TIMBER, dust: 2, crumbs: 7, size: 0.7 },
  soil: { tint: EARTH, dust: 4, crumbs: 12, size: 1.35 },
  grass: { tint: TURF, dust: 3, crumbs: 12, size: 1.1 },
  water: { tint: STONE, dust: 0, crumbs: 0, size: 0 },
  cloth: { tint: [0.42, 0.38, 0.35], dust: 2.4, crumbs: 0, size: 0.8 },
};

export class Guns {
  /** Shots of this step, waiting until the arms are posed. */
  private shots = 0;
  private round = 0;
  /** Heat of the barrel: it smokes on after a long burst. */
  private heat = 0;
  private wisp = 0;
  private pumps: { at: number; kind: 'casing' | 'shell' }[] = [];
  private opening = new Spring(0, 0.07);
  /** Guns of others that have been seen to flash. */
  private alight = new Map<string, number>();
  private reloading = 0;
  private whole = 1;
  private smokeTrail = new WeakMap<object, { x: number; y: number; z: number }>();
  constructor(private v: VfxManager) {}

  /** Pixels by which the last shots have opened the crosshair. */
  get bloom() {
    return this.opening.x;
  }
  fired(_e: SimEvent) {
    this.shots++;
  }

  update(sim: WorldSimState, dt: number) {
    const a = sim.street.arms,
      { v } = this;
    this.opening.to(0, dt);
    if (this.shots) {
      this.shots = 0;
      this.shoot(sim, a.held);
    }
    this.heat = Math.max(0, this.heat - dt * (this.heat > 0.5 ? 0.32 : 0.2));
    this.smoulder(sim, dt);
    this.pumps = this.pumps.filter((p) => {
      if (v.now < p.at) return true;
      this.eject(sim, p.kind);
      return false;
    });
    this.reload(sim);
    this.others(sim);
    this.rockets(sim);
    // Shots of crews are traced by the simulation as well.
    for (const t of a.tracers) if (t.age === 0 && t.by) this.streak(t, 1.15);
  }

  private shoot(sim: WorldSimState, held: WeaponId) {
    const feel = FEEL[held],
      m = this.v.links.muzzle();
    if (!feel) return;
    const { v } = this,
      p = sim.player,
      from = m ?? { x: p.x + Math.sin(p.yaw) * 0.7, y: p.y + 1.4, z: p.z + Math.cos(p.yaw) * 0.7, dx: Math.sin(p.yaw), dy: 0, dz: Math.cos(p.yaw) };
    this.flash(from, feel.flash, feel.light, p.inVehicleId ? sim.vehicles.find((c) => c.id === p.inVehicleId) : p);
    this.breathe(from, feel.smoke);
    this.heat = Math.min(1.6, this.heat + feel.warm);
    v.shake.kick(feel.kick[0] * (0.85 + Math.random() * 0.3), feel.kick[1] * (Math.random() - 0.5) * 2, feel.kick[2]);
    this.opening.x = Math.min(46, this.opening.x + feel.open);
    v.sound(VOICE[held]!, from.x, from.y, from.z);
    if (feel.casing) {
      if (feel.after) this.pumps.push({ at: v.now + feel.after, kind: feel.casing });
      else this.eject(sim, feel.casing);
    }
    // Not every round can be seen, and from close by hardly any.
    this.round++;
    if (feel.tracer && this.round % feel.tracer === 0) {
      const t = sim.street.arms.tracers.filter((q) => q.age === 0 && !q.by)[0];
      if (t) this.streak({ ...t, x: from.x, y: from.y, z: from.z }, 1);
    }
    if (held === 'rocket') {
      // The blast goes out at the back.
      for (let i = roll(9 * v.preset.density); i > 0; i--)
        v.puff(TRAILSMOKE, from.x - from.dx * 1.7, from.y - from.dy * 1.7, from.z - from.dz * 1.7, -from.dx * (4 + Math.random() * 9), Math.random() * 1.2, -from.dz * (4 + Math.random() * 9), 1.3 + Math.random(), 0.5, 0, 0, -1, [0.5, 0.49, 0.47]);
      this.flash({ ...from, x: from.x - from.dx * 1.6, y: from.y - from.dy * 1.6, z: from.z - from.dz * 1.6, dx: -from.dx, dy: -from.dy, dz: -from.dz }, 1.5, 0.8);
    }
  }
  /** Burning powder, never twice the same: another film, size and turn for every shot. */
  private flash(m: Muzzle, size: number, light: number, carrier?: { vx: number; vz: number }) {
    const { v } = this,
      far = v.eye.distance(m.x, m.y, m.z);
    if (far > 180) return;
    const k = size * (0.78 + Math.random() * 0.5),
      vx = carrier?.vx ?? 0,
      vz = carrier?.vz ?? 0;
    // The film lifts off as it burns out. Started a little inside the barrel, it stays on the muzzle.
    const root = 0.055 * k;
    if (far < 90) v.jet(MUZZLE, m.x - m.dx * root, m.y - m.dy * root, m.z - m.dz * root, m, vx, 0, vz, k);
    v.puff(MUZZLESTAR, m.x + m.dx * root, m.y + m.dy * root, m.z + m.dz * root, vx, 0, vz, k * 0.62);
    v.puff(MUZZLEGLOW, m.x + m.dx * root, m.y + m.dy * root, m.z + m.dz * root, vx, 0, vz, k, 1);
    // Ahead of the muzzle, or it would bleach the hands and hardly reach the street.
    v.lamps.flash(v.now, m.x + m.dx * 0.6, m.y + 0.15, m.z + m.dz * 0.6, 9 + 4 * light, 30 * light, 17 * light, 6.5 * light, 0.05 + 0.03 * Math.random());
    if (size > 1 || Math.random() < 0.3)
      for (let i = roll(3 * size * v.preset.density * v.near(far, 0.4)); i > 0; i--) {
        const f = 6 + Math.random() * 9;
        v.spark(HOTSPARK, m.x, m.y, m.z, m.dx * f + (Math.random() - 0.5) * 3, m.dy * f + (Math.random() - 0.3) * 3, m.dz * f + (Math.random() - 0.5) * 3, -1e3, 0.6, 0, 0.06 + Math.random() * 0.1);
      }
  }
  /** Powder smoke pushed out of the barrel. */
  private breathe(m: Muzzle, amount: number) {
    const { v } = this,
      far = v.eye.distance(m.x, m.y, m.z);
    for (let i = roll(2.2 * amount * v.share(far) * Math.max(0.6, v.preset.density)); i > 0; i--) {
      const f = 1.6 + Math.random() * 4.2;
      v.puff(GUNSMOKE, m.x + m.dx * 0.12, m.y + m.dy * 0.12, m.z + m.dz * 0.12, m.dx * f + (Math.random() - 0.5) * 0.8, m.dy * f + 0.1, m.dz * f + (Math.random() - 0.5) * 0.8, 0.7 + Math.random() * 0.5 * Math.min(2, amount), 0.8 + 0.5 * this.heat);
    }
  }
  /** A hot barrel goes on smoking. */
  private smoulder(sim: WorldSimState, dt: number) {
    if (this.heat < 0.22 || !armed(sim.street.arms)) return;
    this.wisp += dt * 11 * this.heat * this.v.budget.load;
    if (this.wisp < 1) return;
    this.wisp = 0;
    const m = this.v.links.muzzle();
    if (m) this.v.puff(GUNSMOKE, m.x, m.y + 0.01, m.z, m.dx * 0.12, 0.35, m.dz * 0.12, 0.5, 0.35 + 0.5 * this.heat);
  }
  /** Brass out of the right side of the gun. */
  private eject(sim: WorldSimState, kind: 'casing' | 'shell') {
    const { v } = this,
      m = v.links.muzzle();
    if (!m || v.eye.distance(m.x, m.y, m.z) > 30) return;
    const p = sim.player,
      long = kind === 'shell' || sim.street.arms.held === 'rifle' ? 0.55 : 0.24,
      // To the right of the barrel, seen from above.
      rx = -m.dz,
      rz = m.dx,
      out = 1.5 + Math.random() * 1.1;
    v.scrap.toss(
      kind,
      m.x - m.dx * long + rx * 0.03,
      m.y - m.dy * long + 0.03,
      m.z - m.dz * long + rz * 0.03,
      rx * out + m.dx * (Math.random() - 0.7) * 0.8 + (p.vx ?? 0),
      0.9 + Math.random() * 0.8,
      rz * out + m.dz * (Math.random() - 0.7) * 0.8 + (p.vz ?? 0),
      9 + Math.random() * 5,
      1,
      0xffffff,
      5 + Math.random() * 6
    );
  }

  /** Sounds of a reload, in step with the hands. An empty magazine drops to the ground. */
  private reload(sim: WorldSimState) {
    const a = sim.street.arms,
      left = a.reload,
      was = this.reloading;
    this.reloading = left;
    if (left <= 0) {
      if (was > 0) this.whole = 1;
      return;
    }
    if (was <= 0) this.whole = left;
    const before = was <= 0 ? 0 : 1 - was / this.whole,
      now = 1 - left / this.whole,
      passes = (t: number) => before < t && now >= t,
      p = sim.player,
      say = (name: string, gain = 1) => this.v.sound(name, p.x, p.y + 1.2, p.z, gain);
    if (a.held === 'shotgun') {
      for (let i = 0; i < 5; i++) if (passes(0.14 + i * 0.14)) say('insert', 0.9);
      if (passes(0.88)) say('pump');
      return;
    }
    if (passes(0.1)) say('magout');
    if (passes(0.14) && a.held !== 'rocket') {
      const m = this.v.links.muzzle();
      if (m) this.v.scrap.toss('magazine', m.x - m.dx * 0.35, m.y - 0.1, m.z - m.dz * 0.35, p.vx * 0.8, -0.4, p.vz * 0.8, 12, a.held === 'pistol' ? 0.62 : 1, 0xffffff, 1);
    }
    if (passes(0.56)) say('magin');
    if (passes(0.84)) say(a.held === 'pistol' ? 'slide' : 'bolt');
  }

  /** A glowing round on its way. Short, thin and gone at once. */
  private streak(t: Tracer, size: number) {
    const { v } = this,
      dx = t.tx - t.x,
      dy = t.ty - t.y,
      dz = t.tz - t.z,
      d = Math.hypot(dx, dy, dz);
    if (d < 9) return;
    const speed = 310,
      // It leaves the barrel behind before it can be seen.
      lead = 2.5 / speed;
    v.spark(TRACER, t.x + (dx / d) * 2, t.y + (dy / d) * 2, t.z + (dz / d) * 2, (dx / d) * speed, (dy / d) * speed, (dz / d) * speed, -1e3, size, lead, Math.max(0.02, (d - 4) / speed));
  }

  /** Police and crews: the same flash and the same bullet marks for them. */
  private others(sim: WorldSimState) {
    const { v } = this;
    for (const n of sim.npcs) {
      const who = n.officer ?? n.gang;
      if (!who) continue;
      const was = this.alight.get(n.id) ?? 0;
      if (who.flash > was + 0.02) {
        const far = v.eye.distance(n.x, n.y + 1.3, n.z),
          m = v.links.muzzleOf(n.id) ?? { x: n.x + Math.sin(n.yaw) * 0.6, y: n.y + 1.35, z: n.z + Math.cos(n.yaw) * 0.6, dx: Math.sin(n.yaw), dy: 0, dz: Math.cos(n.yaw) };
        this.flash(m, 0.9, 0.8);
        this.breathe(m, 0.8);
        v.sound('patrol', m.x, m.y, m.z);
        if (far < 40)
          v.scrap.toss('casing', m.x - m.dx * 0.2, m.y, m.z - m.dz * 0.2, -m.dz * 1.8, 1.6, m.dx * 1.8, 7, 1, 0xffffff, 6);
        const shot = who.shot as { x: number; y?: number; z: number };
        this.answer(sim, m, n.id, { x: shot.x, y: shot.y ?? sim.player.y + 1.1, z: shot.z }, !!n.officer);
      }
      if (who.flash > 0) this.alight.set(n.id, who.flash);
      else if (was) this.alight.delete(n.id);
    }
  }
  /** Where the bullet of somebody else ends. Only for the eye: the simulation has decided already. */
  private answer(sim: WorldSimState, m: Muzzle, id: string, aim: { x: number; y: number; z: number }, police: boolean) {
    const yaw = Math.atan2(aim.x - m.x, aim.z - m.z) + (Math.random() - 0.5) * 0.02,
      flat = Math.hypot(aim.x - m.x, aim.z - m.z),
      pitch = Math.atan2(aim.y - m.y, Math.max(0.5, flat)) + (Math.random() - 0.5) * 0.02,
      hit = trace(sim, m, yaw, pitch, 60, null, id),
      mark = markOf(hit, yaw, pitch);
    if (police) this.streak({ x: m.x, y: m.y, z: m.z, tx: hit.x, ty: hit.y, tz: hit.z, age: 0 }, 1.15);
    if (mark && mark.surface !== 'cloth') this.strike(mark.surface, mark, m, hit.car?.id, 0.8);
  }

  /** Exhaust of a rocket in flight. */
  private rockets(sim: WorldSimState) {
    const { v } = this;
    for (const r of sim.street.arms.rockets) {
      const tail = { x: r.x - r.dx * 0.35, y: r.y - r.dy * 0.35, z: r.z - r.dz * 0.35 },
        last = this.smokeTrail.get(r) ?? tail,
        d = Math.hypot(tail.x - last.x, tail.y - last.y, tail.z - last.z),
        n = Math.min(9, Math.floor(d / (0.34 / Math.max(0.5, v.preset.density * v.budget.load))));
      v.lamps.burn(v.now, tail.x, tail.y, tail.z, 13, 34, 17, 5.5, 0.3);
      v.jet(MUZZLE, tail.x, tail.y, tail.z, { dx: -r.dx, dy: -r.dy, dz: -r.dz }, r.dx * 46, r.dy * 46, r.dz * 46, 1.2 + Math.random() * 0.4);
      if (!n) {
        if (!this.smokeTrail.has(r)) this.smokeTrail.set(r, tail);
        continue;
      }
      for (let i = 1; i <= n; i++) {
        const k = i / n,
          x = last.x + (tail.x - last.x) * k,
          y = last.y + (tail.y - last.y) * k,
          z = last.z + (tail.z - last.z) * k;
        v.puff(TRAILFIRE, x, y, z, -r.dx * 5, 0, -r.dz * 5, 0.55, 0.9);
        v.puff(TRAILSMOKE, x, y, z, -r.dx * 2 + (Math.random() - 0.5), 0.2, -r.dz * 2 + (Math.random() - 0.5), 1.1, 0.55, -1e3, 0, -1, [0.55, 0.54, 0.52]);
      }
      this.smokeTrail.set(r, tail);
    }
  }

  // ---- Impacts
  /** A bullet of the player has ended somewhere. */
  struck(e: SimEvent) {
    if (!e.surface) return;
    const p = this.v.sim.player,
      m = this.v.links.muzzle() ?? { x: p.x, y: p.y + 1.4, z: p.z },
      mark = { x: e.x, y: e.y ?? 1, z: e.z, nx: e.nx ?? 0, ny: e.ny ?? 1, nz: e.nz ?? 0 };
    this.strike(e.surface, mark, m, e.car);
  }
  strike(surface: Surface, at: { x: number; y: number; z: number; nx: number; ny: number; nz: number }, from: { x: number; y: number; z: number }, car?: string, size = 1) {
    const { v } = this;
    let { x, y, z, nx, ny, nz } = at;
    const far = v.eye.distance(x, y, z);
    if (surface !== 'cloth' && surface !== 'water' && !car && ny < 0.5 && far < 60) {
      // Houses are richer than the boxes the simulation shoots at.
      const seen = v.links.surface(from, at);
      if (seen) ({ x, y, z, nx, ny, nz } = seen);
    }
    const many = v.share(far) * v.preset.density * size,
      b = BREAKS[surface],
      r = Math.random,
      { now } = v;
    if (surface === 'water') {
      splash(v, x, z, 0.32 + r() * 0.14);
      v.sound('plop', x, y, z, 0.8);
      return;
    }
    // Direction in which the bullet would bounce off.
    const bx = x - from.x,
      by = y - from.y,
      bz = z - from.z,
      len = Math.hypot(bx, by, bz) || 1,
      into = (bx * nx + by * ny + bz * nz) / len,
      ox = bx / len - 2 * into * nx,
      oy = by / len - 2 * into * ny,
      oz = bz / len - 2 * into * nz,
      floor = floorAt(x, z).y;
    for (let i = roll(b.dust * many); i > 0; i--) {
      const f = 0.8 + r() * 3;
      v.puff(CHIPDUST, x + nx * 0.04, y + ny * 0.04, z + nz * 0.04, nx * f + (r() - 0.5) * 1.1, ny * f + r() * 0.7, nz * f + (r() - 0.5) * 1.1, b.size * (0.6 + r() * 0.7), 0.9, floor, 0, -1, v.snow > 0.4 && ny > 0.5 ? [0.86, 0.89, 0.95] : b.tint);
    }
    const close = v.near(far, 0.7);
    if (b.crumbs && close > 0) v.crumbs(x, y, z, nx, ny, nz, b.crumbs * many * close, surface === 'wood' ? [0.62, 0.42, 0.22] : b.tint, surface === 'soil' || surface === 'grass' ? 1.15 : 0.85, floor);
    if (surface === 'metal' || ((surface === 'stone' || surface === 'asphalt') && r() < 0.45)) {
      const hard = surface === 'metal' ? 1 : 0.35;
      for (let i = roll(13 * hard * many); i > 0; i--) {
        const f = (4 + r() * 12) * (0.6 + 0.4 * hard);
        v.spark(HOTSPARK, x, y, z, (ox + (r() - 0.5) * 0.85) * f, (oy + (r() - 0.35) * 0.85) * f, (oz + (r() - 0.5) * 0.85) * f, floor, 0.8 + r() * 0.6);
      }
      if (surface === 'metal') {
        v.puff(IMPACTFLASH, x + nx * 0.03, y + ny * 0.03, z + nz * 0.03, 0, 0, 0, 0.8 + r() * 0.6);
        if (far < 30) v.lamps.flash(now, x + nx * 0.2, y + 0.1, z + nz * 0.2, 4, 5, 3.4, 1.7, 0.06);
      }
    }
    if (surface === 'glass' && close > 0)
      for (let i = roll(7 * many * close); i > 0; i--)
        v.scrap.toss('glass', x + nx * 0.05, y, z + nz * 0.05, nx * (0.6 + r() * 2.2) + (r() - 0.5) * 1.6, 0.4 + r() * 1.8, nz * (0.6 + r() * 2.2) + (r() - 0.5) * 1.6, 4 + r() * 4, 0.5 + r() * 0.7, 0xc6dde4, 6);
    if (surface !== 'cloth' && far < v.preset.reach) {
      const kind = surface === 'asphalt' ? 'stone' : surface === 'grass' ? 'soil' : surface === 'rubber' ? 'metal' : surface,
        width = { stone: 0.115, metal: 0.062, wood: 0.1, glass: 0.27, soil: 0.14 }[kind] * (0.8 + r() * 0.45) * (surface === 'rubber' ? 0.6 : 1),
        slot = v.marks.add(now, kind, x, y, z, nx, ny, nz, width, car ? 90 : 40 + r() * 20, surface === 'soil' || surface === 'grass' ? 0.7 : 1);
      const ride = car && v.sim.vehicles.find((c) => c.id === car);
      if (ride) {
        const c = Math.cos(ride.yaw),
          s = Math.sin(ride.yaw),
          dx = x + nx * 0.006 - ride.x,
          dz = z + nz * 0.006 - ride.z;
        v.marks.ride(slot, ride.id, dx * c - dz * s, y - ride.y, dx * s + dz * c, nx * c - nz * s, ny, nx * s + nz * c);
      }
    }
    v.sound(surface === 'asphalt' ? 'stone' : surface === 'grass' ? 'soil' : surface === 'rubber' ? 'cloth' : surface, x, y, z, 0.7 + 0.3 * size, 0.9 + r() * 0.2);
    // Now and then one flies on with a whine.
    if ((surface === 'metal' || surface === 'stone' || surface === 'asphalt') && Math.abs(into) < 0.5 && r() < 0.35) v.sound('whine', x, y, z, 0.6, 0.85 + r() * 0.4);
  }

  /** Half the angle that the sights allow a shot to stray, plus what the last shots have added. */
  gap(sim: WorldSimState, pixelsPerRadian: number) {
    const a = sim.street.arms,
      w = weaponSpec(a.held);
    if (!armed(a)) return 0;
    return w.spread * (a.aiming ? 0.55 : 1) * (1 - a.skill * 0.004) * pixelsPerRadian + this.opening.x;
  }
  clear() {
    this.shots = this.heat = this.reloading = 0;
    this.pumps.length = 0;
    this.alight.clear();
    this.opening.set(0);
  }
}
