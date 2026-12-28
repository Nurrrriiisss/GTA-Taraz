import * as T from 'three';
import { airUniforms } from '../render/atmosphere';
import type { Level } from '../render/quality';
import type { Stage } from '../render/stage';
import { isTall, profiles } from '../bodywork';
import { vehicleSpec } from '../response';
import { collisionIndex } from '../spatial';
import type { SimEvent, VehicleState } from '../types';
import type { WorldSimState } from '../vehiclePhysics';
import { Billows, type Look } from './billows';
import { Budget, roll } from './budget';
import { explode, trail } from './explosions';
import { Fires } from './fires';
import { floorAt } from './ground';
import { Guns, type GunLinks } from './guns';
import { Haze } from './haze';
import { Lamps } from './lamps';
import { CHIPDUST, CRUMB, GLITTER, HOTSPARK, IMPACTFLASH } from './looks';
import { Marks } from './marks';
import { Eye } from './pool';
import { VFX, type VfxPreset } from './presets';
import { Scrap, type Piece } from './scrap';
import { Shake } from './shake';
import { Sheets } from './sheets';
import { Skids } from './skids';
import { Streaks, type Streak } from './streaks';
import { Surroundings } from './surroundings';
import { Crashes } from './crashes';
import { Traffic } from './traffic';
import { Wind } from './wind';

// The one place that runs all visual effects. The game calls three things a frame: step() once
// everybody has moved, `shake` while the camera is set up, and show() when it is in place. What the
// effects look like is written elsewhere: explosions.ts, fires.ts, traffic.ts, guns.ts,
// surroundings.ts and looks.ts. This file gives them particles, lamps, marks, scrap and sound, and
// keeps all of it inside the budget of the graphics level.

/** Sounds with a place in the world. See sound/field.ts. */
export interface Ear {
  play(name: string, x: number, y: number, z: number, gain?: number, pitch?: number): void;
}
export interface Links extends GunLinks {
  ear: Ear;
}
type Tone = readonly [number, number, number];

export class VfxManager {
  /** Seconds of play. It stands still in a pause. */
  now = 0;
  preset: VfxPreset;
  readonly eye = new Eye();
  readonly wind = new Wind();
  readonly budget = new Budget();
  readonly lamps = new Lamps();
  readonly shake = new Shake();
  readonly fires = new Fires(this);
  readonly traffic = new Traffic(this);
  readonly crashes = new Crashes(this);
  readonly guns: Guns;
  readonly surroundings = new Surroundings(this);
  readonly sheets: Sheets;
  billows!: Billows;
  sparks!: Streaks;
  haze!: Haze;
  marks!: Marks;
  skids!: Skids;
  scrap!: Scrap;
  /** How much snow or water lies on the ground. */
  snow = 0;
  wet = 0;
  sim!: WorldSimState;

  /** What stands in the city itself: marks, skids and scrap. */
  private world = new T.Group();
  /** What is drawn over it: fire, smoke, sparks. */
  private air = new T.Scene();
  private bend = new T.Scene();
  private uniforms: Record<string, T.IUniform>;

  constructor(
    private stage: Stage,
    renderer: T.WebGLRenderer,
    scene: T.Scene,
    level: Level,
    readonly links: Links
  ) {
    this.preset = VFX[level];
    this.sheets = new Sheets(renderer);
    this.guns = new Guns(this);
    this.world.name = 'Effects';
    scene.add(this.world);
    this.uniforms = {
      ...airUniforms,
      ...stage.post.eyes,
      ...stage.between,
      uSheet: this.sheets.films,
      uMarks: this.sheets.marks,
      uTime: { value: 0 },
      uNow: { value: 0 },
      uPixel: { value: new T.Vector2() },
      uFar: { value: 60 },
      uGlint: { value: new T.Color() },
      uCar: { value: Array.from({ length: 8 }, () => new T.Vector4()) },
    };
    this.build();
    stage.overlay = {
      scene: this.air,
      bend: this.bend,
      scale: this.preset.layer,
      shown: false,
      bends: false,
      mirrored: this.preset.mirrored,
      seenInMirror: (on) => {
        // The depth of the ordinary picture means nothing there. The mirror has one of its own.
        stage.post.eyes.uSoft.value = on ? 0 : 1;
        for (const m of [this.billows.mesh, this.billows.shade, this.sparks.mesh]) m.material.depthTest = on;
        this.billows.shade.visible = !on && this.preset.shade && this.billows.drawn > 0;
      },
    };
  }
  /** Size of the sheets with smoke and fire, relative to the files. */
  private sheet: 0.5 | 1 = 1;
  /** Everything of the effects that takes room on the graphics card. */
  get roots() {
    return [this.air, this.world];
  }
  /** Resolves when the films are unpacked. */
  load() {
    return this.sheets.load(this.sheet);
  }

  private build() {
    const p = this.preset,
      u = this.uniforms;
    this.billows = new Billows(p.puffs, u);
    this.sparks = new Streaks(p.sparks, u);
    this.haze = new Haze(u);
    this.marks = new Marks(p.marks, u);
    this.skids = new Skids(p.skids, u);
    this.scrap = new Scrap(p.scrap, p.casings, floorAt, {
      hit: (kind, b, speed, hard) => this.landed(kind, b, speed, hard),
      burn: (b) => trail(this, b),
    });
    this.billows.shade.renderOrder = 0;
    this.billows.mesh.renderOrder = 1;
    this.sparks.mesh.renderOrder = 2;
    this.air.add(this.billows.shade, this.billows.mesh, this.sparks.mesh);
    this.bend.add(this.haze.mesh);
    this.world.add(this.marks.mesh, this.skids.mesh, this.scrap.root);
    this.uniforms.uFar.value = p.reach * 0.8;
  }
  /** Takes everything out of the world and returns what is left to do. */
  private demolish() {
    const old = [this.billows, this.sparks, this.haze, this.marks, this.skids, this.scrap];
    for (const place of [this.air, this.bend, this.world]) place.clear();
    return () => old.forEach((part) => part.dispose());
  }
  /** Another graphics level: every pool gets a new size, and the old ones are freed. */
  setLevel(level: Level, sheet: 0.5 | 1) {
    const next = VFX[level];
    this.sheet = sheet;
    this.sheets.setScale(sheet);
    if (next === this.preset) return;
    this.preset = next;
    const clear = this.demolish();
    this.build();
    this.stage.adopt(this.world);
    clear();
    const o = this.stage.overlay!;
    o.scale = next.layer;
    o.mirrored = next.mirrored;
    this.budget.load = 1;
  }

  // ---- What the recipes are written with
  puff(
    look: Look,
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    scale = 1,
    alpha = 1,
    floor = -1e3,
    after = 0,
    version = -1,
    tint: Tone = look.tint
  ) {
    this.billows.emit(this.now, look, x, y, z, vx, vy, vz, this.wind, scale, alpha, floor, after, version, tint);
  }
  /** A tongue of fire out of a pipe or a barrel: where it starts, where it points, how that moves. */
  jet(look: Look, x: number, y: number, z: number, way: { dx: number; dy: number; dz: number }, vx: number, vy: number, vz: number, scale = 1, alpha = 1) {
    this.billows.emit(this.now, look, x, y, z, vx, vy, vz, this.wind, scale, alpha, -1e3, 0, -1, look.tint, way);
  }
  spark(look: Streak, x: number, y: number, z: number, vx: number, vy: number, vz: number, floor = -1e3, scale = 1, after = 0, life?: number, tint?: Tone) {
    this.sparks.emit(this.now, look, x, y, z, vx, vy, vz, this.wind, floor, scale, after, life, tint ?? look.tint);
  }
  /** How much of an effect is left at a distance: all of it nearby, a fifth at `reach`, then nothing. */
  share(far: number, reach = this.preset.reach * 1.6) {
    const k = far / reach;
    return (k < 0.25 ? 1 : k < 1 ? 1 - ((k - 0.25) / 0.75) * 0.8 : Math.max(0, 0.2 - (k - 1) * 0.6)) * this.budget.load;
  }
  /** 1 close by, 0 where small things can no longer be made out. */
  near(far: number, k = 1) {
    const most = this.preset.reach * k;
    return Math.max(0, Math.min(1, ((most - far) / most) * 2.2));
  }
  /** Nothing is heard while this is set. */
  deaf = false;
  sound(name: string, x: number, y: number, z: number, gain = 1, pitch = 1) {
    if (!this.deaf) this.links.ear.play(name, x, y, z, gain, pitch);
  }
  /** The closest face of a house to a place, no further than `reach`. */
  wallNear(x: number, y: number, z: number, reach: number) {
    let best: { x: number; z: number; nx: number; nz: number; d: number } | null = null;
    for (const b of collisionIndex(this.sim.aabbs).range(x, z, reach)) {
      if (b.kind === 'water' || b.height < y + 0.5) continue;
      const w = (b.maxX - b.minX) / 2,
        d = (b.maxZ - b.minZ) / 2;
      // Trunks and poles have no room for a mark.
      if (w < 1 && d < 1) continue;
      const c = Math.cos(b.yaw ?? 0),
        s = Math.sin(b.yaw ?? 0),
        dx = x - b.minX - w,
        dz = z - b.minZ - d,
        u = dx * c - dz * s,
        q = dx * s + dz * c,
        ou = Math.abs(u) - w,
        oq = Math.abs(q) - d;
      if (ou < 0 && oq < 0) continue;
      // Only straight in front of a face, not around its corner.
      if (ou > 0 && oq > 0) continue;
      const side = ou > oq,
        far = side ? ou : oq;
      if (far > reach || (best && far > best.d)) continue;
      const nu = side ? Math.sign(u) : 0,
        nq = side ? 0 : Math.sign(q),
        pu = side ? w * nu : u,
        pq = side ? q : d * nq;
      best = {
        x: b.minX + w + pu * c + pq * s,
        z: b.minZ + d - pu * s + pq * c,
        nx: nu * c + nq * s,
        nz: -nu * s + nq * c,
        d: far,
      };
    }
    return best;
  }

  // ---- Every frame
  /** After everybody has moved: turn what has happened into effects. */
  step(sim: WorldSimState, dt: number, frame = dt) {
    this.sim = sim;
    this.now += dt;
    const w = sim.street.weather;
    this.snow = w.kind === 'snow' ? w.amount : 0;
    this.wet = w.kind === 'rain' ? w.amount : 0;
    this.wind.update(this.now, w);
    this.crashes.fade(dt);
    for (const e of sim.events) this.happen(e);
    this.crashes.update(sim, dt);
    this.fires.update(sim.vehicles, dt);
    this.traffic.update(sim, dt);
    this.guns.update(sim, dt);
    this.surroundings.update(sim, dt);
    this.scrap.update(dt);
    this.marks.follow((id) => sim.vehicles.find((v) => v.id === id));
    this.budget.update(dt, this.billows.fill, this.preset.fill, this.billows.pool.count / this.billows.pool.capacity, frame);
    if (this.now > this.tidyAt) {
      this.tidyAt = this.now + 2;
      this.marks.tidy(this.now);
      this.skids.tidy(this.now);
    }
  }
  private tidyAt = 0;

  /** The camera is in place: choose what it sees, and light it. */
  show(camera: T.PerspectiveCamera) {
    const { eye, uniforms: u, now, stage } = this;
    camera.updateMatrixWorld();
    eye.look(camera);
    u.uTime.value = u.uNow.value = now;
    u.uPixel.value.set(0, (2 * eye.high) / Math.max(1, stage.post.resolution.height * this.preset.layer));
    (u.uGlint.value as T.Color).copy(airUniforms.uSkyColor.value).multiplyScalar(0.55);
    (u.uGlint.value as T.Color).add(_glint.copy(airUniforms.uSunColor.value).multiplyScalar(0.12));
    this.around();
    const o = stage.overlay!;
    if (this.sheets.ready) {
      this.billows.prepare(now, eye, this.preset.fill * 2);
      this.sparks.prepare(now, eye);
      o.shown = this.billows.drawn + this.sparks.drawn > 0;
      this.billows.shade.visible = this.preset.shade && this.billows.drawn > 0 && airUniforms.uAir.value.x < 0.6;
      o.bends = this.preset.haze && this.haze.prepare(now, eye);
    } else o.shown = o.bends = false;
    stage.shine((at, color, from) => this.lamps.shine(now, eye, this.preset.lamps, at, color, from));
  }
  /** The four cars closest to the camera part the smoke. */
  private around() {
    const list = this.uniforms.uCar.value as T.Vector4[],
      { eye, sim } = this;
    this.close.length = 0;
    if (sim)
      for (const v of sim.vehicles) {
        const d = (v.x - eye.at.x) ** 2 + (v.z - eye.at.z) ** 2;
        if (d < 45 ** 2) this.close.push({ v, d });
      }
    this.close.sort((a, b) => a.d - b.d);
    for (let i = 0; i < 4; i++) {
      const v = this.close[i]?.v;
      if (!v) {
        list[i * 2 + 1].set(0, 0, 0, 0);
        break;
      }
      const s = vehicleSpec(v);
      list[i * 2].set(v.x, v.z, v.yaw, v.y);
      list[i * 2 + 1].set(s.width * 0.46, s.length * 0.47, s.height * 0.92, isTall(v.specId) ? s.height * 0.92 : profiles[v.specId][4] || s.height * 0.6);
    }
  }
  private close: { v: VehicleState; d: number }[] = [];

  /** Everything that is loud or bright, as the simulation reports it. */
  private happen(e: SimEvent) {
    const y = e.y ?? 0.9;
    if (this.crashes.happen(e, this.sim)) return;
    switch (e.type) {
      case 'explosion':
        explode(this, e.x, e.y ?? 0.8, e.z, { size: e.size ?? 1, paint: e.paint });
        this.sound('blast', e.x, y, e.z, e.size ?? 1);
        break;
      case 'gunshot':
        this.guns.fired(e);
        break;
      case 'ricochet':
        this.guns.struck(e);
        break;
      case 'collision_heavy':
      case 'collision_light':
      case 'target_hit':
        // The blow itself is reported apart, with the place where it landed.
        if (!e.melee && !this.sim.events.some((q) => q.type === 'crash')) this.crash(e.x, y, e.z, e.intensity, e.type !== 'collision_light');
        break;
      case 'pedestrian_hit':
        this.dust(e.x, 0.5, e.z, 4, 1.1);
        break;
      case 'respray':
        // A cloud of fresh paint.
        this.mist(e.x, 1, e.z, this.paintOf(e.x, e.z));
        this.glitter(e.x, 1.3, e.z, 10, 0x2dd4bf);
        break;
      case 'checkpoint':
        this.glitter(e.x, 1.2, e.z, 16, 0x22d3ee);
        break;
      case 'mission_complete':
        this.glitter(e.x, 1.6, e.z, 34, 0xfbbf24, 1.5);
        break;
      case 'stunt_bonus':
        this.glitter(e.x, 1.4, e.z, 22, 0x22d3ee);
        break;
      case 'sidejob_complete':
        this.glitter(e.x, 1.4, e.z, 22, 0x34d399);
        break;
      case 'collectible':
        this.glitter(e.x, 1.3, e.z, 18, 0xfbbf24);
        break;
      case 'pickup':
        this.glitter(e.x, 1.3, e.z, 16, 0x38bdf8);
        break;
    }
  }
  private paintOf(x: number, z: number) {
    const v = this.sim.vehicles.find((c) => Math.hypot(c.x - x, c.z - z) < 6);
    return v ? (v.customColor ?? vehicleSpec(v).primaryColor) : 0x2dd4bf;
  }
  /** Coloured sparks that say: well done. */
  glitter(x: number, y: number, z: number, n: number, hex: number, force = 1) {
    const c = _tone.setHex(hex),
      tint: Tone = [c.r, c.g, c.b];
    for (let i = roll(n * Math.max(0.5, this.preset.density)); i > 0; i--) {
      const a = Math.random() * 6.283,
        f = (1.5 + Math.random() * 4.5) * force;
      this.spark(GLITTER, x, y, z, Math.cos(a) * f, (3 + Math.random() * 6) * force, Math.sin(a) * f, 0, 0.6 + Math.random() * 0.8, 0, undefined, tint);
    }
  }
  mist(x: number, y: number, z: number, hex: number) {
    const c = _tone.setHex(hex);
    for (let i = roll(14 * this.preset.density); i > 0; i--) {
      const a = Math.random() * 6.283;
      this.puff(CHIPDUST, x + Math.cos(a) * 2, y + Math.random(), z + Math.sin(a) * 2, -Math.cos(a) * 2, 0.6, -Math.sin(a) * 2, 2.4, 0.6, 0, Math.random() * 0.5, -1, [c.r, c.g, c.b]);
    }
  }
  /** A handful of dust. */
  dust(x: number, y: number, z: number, n: number, size: number, tint?: Tone) {
    for (let i = roll(n * this.share(this.eye.distance(x, y, z)) * this.preset.density); i > 0; i--)
      this.puff(CHIPDUST, x, y, z, (Math.random() - 0.5) * 2.4, Math.random() * 1.4, (Math.random() - 0.5) * 2.4, size * (0.6 + Math.random() * 0.8), 0.8, 0, 0, -1, tint);
  }
  /** Metal on metal, or on a wall. */
  private crash(x: number, y: number, z: number, speed: number, heavy: boolean) {
    const far = this.eye.distance(x, y, z),
      many = this.share(far) * this.preset.density,
      k = Math.min(1.6, speed / 12),
      floor = floorAt(x, z).y,
      r = Math.random;
    for (let i = roll((heavy ? 34 : 13) * k * many); i > 0; i--) {
      const a = r() * 6.283,
        f = 3 + r() * 9 * k;
      this.spark(HOTSPARK, x, y * (0.4 + r() * 0.6), z, Math.cos(a) * f, 1 + r() * 5, Math.sin(a) * f, floor, 1.3 + r());
    }
    if (heavy) this.puff(IMPACTFLASH, x, y, z, 0, 0, 0, 3 * k);
    this.lamps.flash(this.now, x, y, z, 7, 14 * k, 8 * k, 3 * k, 0.12);
    this.dust(x, y * 0.6, z, heavy ? 6 : 2, heavy ? 2.4 : 1.5);
    if (!heavy || this.near(far) <= 0) return;
    for (let i = roll(12 * k * many); i > 0; i--)
      this.scrap.toss('glass', x, y + 0.2, z, (r() - 0.5) * 7, 1 + r() * 4, (r() - 0.5) * 7, 5 + r() * 4, 0.7 + r() * 0.8, 0xb9d4dd, 5);
    for (let i = roll(3 * k * many); i > 0; i--)
      this.scrap.toss('chip', x, y, z, (r() - 0.5) * 8, 1.5 + r() * 4, (r() - 0.5) * 8, 7 + r() * 5, 0.8 + r() * 0.8, 0x24262b, 5);
  }
  /** A piece of scrap or a casing has touched the ground. */
  private landed(kind: Piece, b: { x: number; y: number; z: number; hits: number; size: number }, speed: number, hard: boolean) {
    const far = this.eye.distance(b.x, b.y, b.z),
      small = kind === 'casing' || kind === 'shell' || kind === 'glass';
    if (b.hits < 3 && far < (small ? 14 : 60)) {
      const gain = Math.min(1, speed / 5) * (hard ? 1 : 0.25) * (b.hits ? 0.5 : 1);
      if (kind === 'casing') this.sound(hard ? 'casing' : 'grass', b.x, b.y, b.z, gain);
      else if (kind === 'shell') this.sound('shell', b.x, b.y, b.z, gain);
      else if (kind === 'glass') Math.random() < 0.3 && this.sound('shard', b.x, b.y, b.z, gain * 0.6);
      else if (kind === 'chip') Math.random() < 0.5 && this.sound('crumb', b.x, b.y, b.z, gain * 0.6);
      else this.sound(kind === 'wheel' ? 'thud' : 'clank', b.x, b.y, b.z, gain, 1.15 - 0.3 * b.size);
    }
    if (small || kind === 'chip' || speed < 2 || this.near(far) <= 0) return;
    this.dust(b.x, b.y, b.z, 2, 1.6 * b.size);
    if (hard && kind === 'panel')
      for (let i = roll(5 * this.preset.density); i > 0; i--)
        this.spark(HOTSPARK, b.x, b.y, b.z, (Math.random() - 0.5) * 6, 1 + Math.random() * 3, (Math.random() - 0.5) * 6, b.y - 0.05, 1.2);
  }
  /** A few crumbs of whatever is broken. */
  crumbs(x: number, y: number, z: number, nx: number, ny: number, nz: number, n: number, tint: Tone, force = 1, floor = -1e3) {
    const r = Math.random;
    for (let i = roll(n); i > 0; i--) {
      const f = (1.2 + r() * 3.4) * force;
      this.spark(CRUMB, x, y, z, nx * f + (r() - 0.5) * 2.6 * force, ny * f + r() * 1.8 * force, nz * f + (r() - 0.5) * 2.6 * force, floor, 0.6 + r() * 1.1, 0, undefined, tint);
    }
  }

  /** Numbers for the frame meter and for tests. */
  get stats() {
    return {
      puffs: this.billows.pool.count,
      sparks: this.sparks.pool.count,
      drawn: this.billows.drawn + this.sparks.drawn,
      scrap: this.scrap.count,
      marks: this.marks.count,
      skids: this.skids.count,
      fill: this.billows.fill,
      covered: this.billows.covered,
      load: this.budget.load,
    };
  }
  /** Another place or another game: nothing of the old one is left. */
  clear() {
    this.billows.pool.clear();
    this.sparks.pool.clear();
    this.haze.clear();
    this.marks.clear();
    this.skids.clear();
    this.scrap.clear();
    this.crashes.clear();
    this.lamps.clear();
    this.shake.clear();
    this.fires.clear();
    this.traffic.clear();
    this.guns.clear();
    this.surroundings.clear();
    const o = this.stage.overlay!;
    o.shown = o.bends = false;
    this.billows.mesh.visible = this.billows.shade.visible = this.sparks.mesh.visible = false;
  }
  dispose() {
    this.demolish()();
    this.sheets.dispose();
    this.world.removeFromParent();
    this.stage.overlay = null;
  }
}
const _tone = new T.Color(),
  _glint = new T.Color();
