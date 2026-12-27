import { MathUtils, Vector3 } from 'three';
import { counterTime, type Impact } from '../combat';
import type { CharacterVisualRig } from '../people';
import { speaks } from '../gatherings';
import { surfaceAt } from '../terrain';
import type { NpcState, VehicleState } from '../types';
import type { WorldSimState } from '../vehiclePhysics';
import { AIM, CARRY } from './acts';
import { Actor } from './actor';
import { sample, type Clip } from './clip';
import { Fall, RISE } from './fall';
import { BLOWS, FIGHT, HURT } from './fight';
import type { Style } from './gaits';
import { COP, FRIGHT, GAITS_OF_TARAZ, habitOf, runsCovered, THUG, walkOf, type Habit } from './manners';
import { dice, Idle } from './idle';
import { Machine, type Action } from './machine';
import { ARMS_CROSSED as CROSSED, CROUCH, NEUTRAL, PHONE, WAITS } from './poses';
import { Spring, Turning } from './settle';
import { ARMS_ONLY, blend, C, flip, LIMBS, row, TORSO, type Row } from './sheet';
import { UPPER } from './skeleton';
import { solidsNear } from './solids';
import { CHEER, COWER, DUCK, GRAB, LISTEN, PHRASES, POCKETS, POST, PROTECT, RADIO, STRAP } from './social';
import { EASY, type Stance } from './stride';
import { raise } from './weapons';

const smooth = MathUtils.smoothstep,
  clamp = MathUtils.clamp,
  _place = new Vector3();

interface Scene {
  n: NpcState;
  sim: WorldSimState;
  me: NpcMotion;
}
const calm = (n: NpcState) => !n.reaction && !n.impact && !n.officer && !n.gang;
const gone = (n: NpcState) =>
  n.isDead || n.y > 0.05 || n.knockdownTimer > RISE || (!!n.impact?.down && n.knockdownTimer > RISE);

const ACTIONS: Action<Scene>[] = [
  {
    // No control at all: physics.
    name: 'fall',
    rank: 100,
    free: true,
    wants: ({ n }) => gone(n),
    blend: 0.06,
    enter: ({ n, me }, a) => me.letGo(n, a),
    draw: ({ n, sim, me }, a, t, dt) => {
      const flying = n.y > 0.05,
        loose = flying || Math.hypot(n.vx, n.vz) > 0.5 || (!!n.impact && t < 0.5);
      me.fall.update(a, n.x, n.z, flying, loose, dt, me.fall.doll.asleep ? [] : solidsNear(sim, a.body.x, a.body.z));
    },
  },
  {
    name: 'rise',
    rank: 90,
    free: true,
    wants: ({ n }) => n.knockdownTimer > 0,
    keeps: ({ n }, t) => !n.isDead && t < RISE,
    blend: 0.32,
    enter: ({ me }, a) => me.fall.findFeet(a),
    draw: ({ me }, a, t) => me.fall.rise(a, t),
  },
  {
    name: 'ride',
    rank: 80,
    free: true,
    wants: ({ me }) => !!me.riding,
    blend: 0.3,
    draw: ({ me }, a, _, dt) => {
      const { v, row: seat } = me.riding!;
      a.row.set(seat);
      const ahead = v.vx * Math.sin(v.yaw) + v.vz * Math.cos(v.yaw),
        roll = me.sway.to(clamp(-v.angularVel * ahead * 0.55, -9, 9), dt);
      a.row[C.hipsLean] += roll * 0.35;
      a.row[C.chestLean] += roll * 0.7;
      a.row[C.neckLean] -= roll * 0.6;
      a.row[C.headLean] -= roll * 0.5;
      me.idle.breathe(a.row, dt, 0);
    },
  },
  {
    name: 'cower',
    rank: 50,
    wants: ({ n }) => !!n.reaction?.cower,
    blend: 0.24,
    draw: ({ me }, a, t, dt) => {
      me.stand(dt);
      blend(a.row, COWER, 1, HIPS_AND_TORSO);
      // Shaking.
      const shake = Math.sin(t * 34) * 0.7 + Math.sin(t * 21) * 0.5;
      a.row[C.chestLean] += shake;
      a.row[C.headYaw] += shake * 1.4 + 16 * smooth(Math.sin(t * 1.3), 0.7, 0.95);
      a.row[C.headPitch] -= 12 * smooth(Math.sin(t * 1.3), 0.7, 0.95);
    },
  },
  {
    name: 'cheer',
    rank: 30,
    wants: ({ n }) => n.role === 'friend' && n.greetPauseTimer > 1.35 && !n.recruited,
    blend: { any: 0.22 },
    draw: ({ me }, a, t, dt) => {
      me.stand(dt);
      blend(a.row, sample(CHEER, t, me.spare), 1, HIPS_AND_TORSO);
    },
  },
  {
    name: 'move',
    rank: 0,
    wants: () => true,
    blend: { any: 0.2, rise: 0.24, cower: 0.3 },
    draw: ({ me }, _, __, dt) => me.stand(dt),
  },
];
const HIPS_AND_TORSO = new Uint8Array(TORSO);
for (let i = 0; i < C.spinePitch; i++) HIPS_AND_TORSO[i] = 1;
const HIPS_UP = UPPER.map((u, i) => u || i === 0);

const FIGHTING: Stance = [
    [0.15, -0.17, 40],
    [0.1, 0.19, 4],
  ],
  POSTED: Stance = [
    [0.17, 0, 14],
    [0.17, 0.02, 14],
  ];
/** Loud things that happened a moment ago. The engine files them here for everybody. */
export interface Noise {
  x: number;
  z: number;
  age: number;
  /** How far it is heard. */
  reach: number;
}

/** One person on the street: turns the state of the game into a body. */
export class NpcMotion {
  readonly actor = new Actor();
  readonly idle: Idle;
  readonly machine = new Machine(ACTIONS);
  readonly spare = row();
  private other = row();
  private standing = row();
  readonly fall = new Fall();
  /** In the car of Nurislam: which car, and the pose on that seat. */
  riding: { v: VehicleState; row: Row } | null = null;
  readonly sway = new Spring(0, 0.1);
  private scene!: Scene;
  private roll: () => number;
  private x = new Spring(0, 0.05);
  private z = new Spring(0, 0.05);
  private yaw = new Turning(0, 0.07);
  private known = false;
  /** While falling and getting up the body leaves the place where the game has it. */
  private adrift = false;
  private habit: Habit;
  private style: Style;
  private scared: Style;
  private hurt: { clip: Clip; mirrored: boolean; t: number } | null = null;
  private lastImpact: Impact | undefined;
  private blows = 0;
  private lastTime = 9;
  private carry = new Spring(0, 0.12);
  private fight = new Spring(0, 0.06);
  private gun = new Spring(0, 0.055);
  private seize = new Spring(0, 0.08);
  private fright = new Spring(0, 0.035);
  private protect = new Spring(0, 0.1);
  private glance = { yaw: 0, left: 1 };
  private gunPitch = 0;
  /** Kept back frames of far away people. */
  private saved = 0;

  constructor(n: NpcState, scale = 1) {
    let seed = 7;
    for (const c of n.id) seed = (seed * 31 + c.charCodeAt(0)) | 0;
    this.roll = dice(seed);
    this.idle = new Idle(seed + 5);
    this.actor.scale = scale;
    this.actor.stride.phase = this.roll();
    this.actor.stride.haste = this.roll() * 0.2;
    const own = n.officer ? COP : n.gang ? THUG : GAITS_OF_TARAZ[walkOf(n)];
    // Nobody is exactly like the next one.
    const vary = (v: number) => v * (0.92 + this.roll() * 0.16);
    this.style = {
      ...own,
      arms: vary(own.arms),
      stride: vary(own.stride),
      bounce: vary(own.bounce),
      slouch: own.slouch + this.roll() * 4 - 2,
    };
    // Fear makes the steps alike, but not that much.
    this.scared = { ...FRIGHT, stride: vary(1), arms: vary(FRIGHT.arms), bounce: vary(FRIGHT.bounce), slouch: FRIGHT.slouch + this.roll() * 6 - 3 };
    this.habit = habitOf(n);
    this.covers = runsCovered(n);
    this.lag = 0.4 + this.roll() * 1.2;
    this.count = Math.floor(this.roll() * 12);
    this.idle.use(WAITS, 3, 8);
    this.actor.ground = surfaceAt;
  }

  /** Start over at a new place, for example when the model is reused for somebody else. */
  reset() {
    this.known = false;
    this.adrift = false;
    this.hurt = null;
    this.lastImpact = undefined;
    this.actor.cut();
  }

  /**
   * Carry on in the middle of a walk that the crowd has shown until now. `beat` is its phase. The
   * last second is walked again unseen, so both feet are where they should be.
   */
  join(n: NpcState, beat: number) {
    const a = this.actor,
      v = n.speed,
      s = Math.sin(n.yaw),
      c = Math.cos(n.yaw);
    let way = 0;
    a.style = this.style;
    a.cut();
    this.standing.set(NEUTRAL);
    const step = (dt: number) => {
      way += v * dt;
      a.follow({ x: s * way, y: 0, z: c * way, yaw: n.yaw, vx: s * v, vz: c * v, grounded: true }, dt);
      a.locomotion(this.standing, dt);
      a.finish(dt);
    };
    for (let i = 0; i < 9; i++) step(0.1);
    const before = a.stride.phase;
    step(0.02);
    const rate = (a.stride.phase - before) / 0.02,
      left = ((((beat - a.stride.phase) % 1) + 1) % 1) / Math.max(0.3, rate);
    for (let t = left; t > 0; t -= 0.1) step(Math.min(0.1, t));
    const b = a.body;
    a.stride.shift(n.x - b.x, n.z - b.z);
    b.x = n.x;
    b.z = n.z;
    this.x.set(n.x);
    this.z.set(n.z);
    this.x.v = s * v;
    this.z.v = c * v;
    this.yaw.set(n.yaw);
    this.known = true;
  }

  /**
   * One frame. `skip` leaves out frames of people far away: 1 every frame, 2 every other one.
   * Returns false when nothing has changed.
   */
  update(n: NpcState, sim: WorldSimState, dt: number, noises: readonly Noise[] = [], skip = 1): boolean {
    this.saved += dt;
    if (skip > 1 && ++this.count % skip) return false;
    dt = Math.min(0.1, this.saved);
    this.saved = 0;
    if (dt <= 0) return false;
    const a = this.actor;
    // The dead lie still. There is nothing left to work out.
    if (n.isDead && this.fall.doll.asleep && this.machine.now.name === 'fall') return false;
    this.scene = { n, sim, me: this };
    if (this.riding) {
      const { v } = this.riding,
        b = a.body;
      if (!this.aboard) a.cut();
      this.aboard = true;
      if (Math.hypot(b.x - v.x, b.z - v.z) > 1e-6) a.follow({ x: v.x, y: v.y, z: v.z, yaw: v.yaw, vx: 0, vz: 0, grounded: false }, dt);
      Object.assign(b, { x: v.x, z: v.z, yaw: v.yaw, vx: 0, vz: 0, ax: 0, az: 0, spin: 0 });
      a.y = v.y;
      a.tilt.x = v.pitchAngle;
      a.tilt.z = v.rollAngle;
      this.machine.run(this.scene, a, dt);
      a.floppy = false;
      this.lookAround(dt);
      a.finish(dt);
      return true;
    }
    if (this.aboard) {
      this.aboard = false;
      a.tilt.x = a.tilt.z = 0;
      this.reset();
    }
    if (this.known && Math.hypot(n.x - this.x.x, n.z - this.z.x) > 3.5 && !this.adrift) this.reset();
    if (!this.known) {
      this.x.set(n.x);
      this.z.set(n.z);
      this.yaw.set(n.yaw);
      this.known = true;
    }
    if (!this.adrift) {
      // The game moves people in straight lines at full speed. Bodies need a moment.
      let { x, z } = n;
      const p = sim.player;
      this.close = !!n.officer?.grabbing && !p.inVehicleId;
      if (this.close) {
        // An arrest takes a step closer than the game needs.
        const d = Math.hypot(p.x - x, p.z - z) || 1,
          k = Math.max(0, d - 0.9) / d;
        x += (p.x - x) * k;
        z += (p.z - z) * k;
      }
      this.x.to(x, dt, this.close ? 0.11 : 0.05);
      this.z.to(z, dt, this.close ? 0.11 : 0.05);
      this.yaw.to(n.yaw, dt, n.reaction?.fleeing || n.officer ? 0.05 : 0.085);
      a.follow({ x: this.x.x, y: 0, z: this.z.x, yaw: this.yaw.x, vx: this.x.v, vz: this.z.v, grounded: true }, dt);
      a.y = a.stride.level;
    }
    this.machine.run(this.scene, a, dt);
    a.floppy = this.machine.now.name === 'fall';
    if (!a.floppy) this.gaze(n, sim, dt, noises);
    if (!this.adrift) a.y = a.stride.level;
    a.finish(dt, () => this.weapon());
    return true;
  }
  private aboard = false;
  /** Out of the window, at the road, at the driver. */
  private lookAround(dt: number) {
    this.glance.left -= dt;
    if (this.glance.left <= 0) {
      this.glance.yaw = this.roll() < 0.4 ? 0 : (this.roll() - 0.5) * 2;
      this.glance.left = 1 + this.roll() * 4;
    }
    this.actor.gaze(this.glance.yaw, 0, dt);
  }
  private count = 0;
  /** Within reach of Nurislam, to arrest him. */
  private close = false;

  apply(rig: CharacterVisualRig) {
    this.actor.apply(rig);
  }

  // ---- Falling
  letGo(n: NpcState, a: Actor) {
    this.adrift = true;
    const hit = n.impact,
      kind = hit?.kind,
      // Away from the blow. `from` is where the attacker stands.
      from = hit?.from ?? n.yaw;
    this.fall.start(a, {
      vx: n.vx,
      vy: n.vy,
      vz: n.vz,
      thrown: n.y > 0.05 || Math.hypot(n.vx, n.vz) > 3,
      dx: -Math.sin(from),
      dz: -Math.cos(from),
      hard: kind === 'shot' ? 1.3 : kind === 'kick' || kind === 'shove' ? 2.9 : kind ? 2.3 : 0.7,
      low: kind === 'kick' || kind === 'shove' ? 1.6 : 0.35,
      twist: kind === 'hook' ? 1 : kind === 'round' ? 1.3 : kind === 'overhand' ? -0.6 : this.roll() * 0.8 - 0.4,
      spin: this.roll() * 3 - 1.5,
      dead: n.isDead,
    });
  }
  /** Back in the hands of the game: walk to where it has the person now. */
  private rejoin() {
    const b = this.actor.body;
    this.adrift = false;
    this.x.set(b.x);
    this.z.set(b.z);
    this.yaw.set(b.yaw);
    Object.assign(b, { vx: 0, vz: 0, ax: 0, az: 0, spin: 0 });
  }

  // ---- On the feet
  stand(dt: number) {
    if (this.adrift) this.rejoin();
    const { n, sim } = this.scene,
      a = this.actor,
      o = n.officer,
      g = n.gang,
      r = n.reaction,
      idle = this.standing,
      fists = !!r && !r.fleeing && !r.cower;
    const chat = calm(n) ? n.stay?.chat : undefined,
      speaking = sim.activeDialogue?.npcId === n.id || (!!chat && speaks(chat, sim.elapsedTime)),
      listening = !!chat && !speaking;
    const calmly = calm(n);
    a.style = calmly || o || g ? this.style : this.scared;
    const fight = this.fight.to(fists ? 1 : 0, dt),
      aim = this.gun.to(this.pointing(n) ? 1 : 0, dt),
      seize = this.seize.to(o?.grabbing ? 1 : 0, dt);
    a.stance = fight > 0.5 ? FIGHTING : aim > 0.5 ? AIM_FEET : seize > 0.5 ? GRAB_FEET : o ? POSTED : EASY;
    this.idle.use(speaking ? PHRASES : listening ? LISTEN : WAITS, speaking ? 0.1 : listening ? 0.6 : 3, speaking ? 0.7 : listening ? 2.4 : 8);
    const still = 1 - a.go,
      busy = !calmly || seize > 0.1;
    this.idle.draw(idle, dt, still * (1 - Math.max(fight, aim)), busy);
    if (o) {
      blend(idle, POST, 1);
      const call = !!o && !o.running && sim.pursuit.hidden > 1.1;
      a.layer('radio', call ? 'on' : '', 0.3, UPPER);
      if (call) blend(idle, RADIO, 1, ARMS_ONLY);
    } else if (g && !g.hostile && !this.idle.doing) blend(idle, CROSSED, 1, ARMS_ONLY);
    if (listening && !this.idle.doing && this.habit === 'crossed') blend(idle, CROSSED, 1, ARMS_ONLY);
    if (fight > 0.001) blend(idle, FIGHT, fight);
    if (aim > 0.001) blend(idle, AIM, aim);
    if (seize > 0.001) blend(idle, GRAB, seize);
    a.locomotion(idle, dt);
    const row_ = a.row,
      moving = a.go;
    if (moving > 0) {
      if (fight > 0.001) {
        blend(row_, FIGHT, fight * moving, TORSO);
        row_[C.y] -= 0.03 * fight * moving;
      }
      if (aim > 0.001) blend(row_, AIM, aim * moving, TORSO);
    }
    // Hands in the pockets, a thumb behind the strap, a look at the phone.
    const habit = this.habit !== 'none' && calmly && a.speed < 2.4 && !speaking && !n.recruited ? this.habit : 'none',
      keeps = habit === 'phone' ? true : habit === 'pockets' || !this.idle.doing;
    a.layer('habit', habit, 0.35, UPPER);
    const carry = this.carry.to(habit !== 'none' && keeps ? 1 : 0, dt);
    if (carry > 0.001 && habit !== 'none') this.carrying(row_, habit, carry, dt);
    // A drawn pistol hangs in the right hand.
    const armedNow = this.drawn(n);
    if (armedNow && aim < 0.99) blend(row_, CARRY, (1 - aim) * (1 - 0.75 * moving), RIGHT_ARM);
    if (r?.fleeing && this.covers) {
      const k = this.protect.to(1, dt);
      blend(row_, PROTECT, k, TORSO);
    } else this.protect.to(0, dt);
    this.strike(n);
    this.flinch(n, dt);
    const out = o?.emerging || n.emerging?.left || 0;
    if (out > 0) {
      // Out of the car: from the seat to the feet.
      const k = smooth(out, 0, 0.42);
      blend(row_, CROUCH, k, HIPS_AND_TORSO);
      row_[C.hipsLean] -= 14 * Math.sin(Math.PI * Math.min(1, k * 1.1));
    }
    this.idle.breathe(row_, dt, a.speed > 4 ? 1 : 0);
  }
  /** Some cover their head when they run, some just run. Some react quicker than others. */
  private covers = false;
  private lag = 1;
  private phoneTime = 0;
  private carrying(r: Row, habit: Habit, k: number, dt: number) {
    if (habit === 'pockets') blend(r, POCKETS, k, ARMS_ONLY);
    else if (habit === 'strap') blend(r, STRAP, k, RIGHT_ARM);
    else if (habit === 'crossed') blend(r, CROSSED, k * (1 - this.actor.go), ARMS_ONLY);
    else if (habit === 'phone') {
      this.phoneTime += dt;
      sample(PHONE, this.phoneTime, this.other);
      blend(r, this.other, k, RIGHT_ARM);
      r[C.neckPitch] += 9 * k;
      r[C.headPitch] += 15 * k;
    }
  }
  private drawn(n: NpcState) {
    if (n.gang) return n.gang.hostile || n.gang.war;
    return !!n.officer && this.scene.sim.wantedLevel >= 2 && !n.officer.grabbing;
  }
  private pointing(n: NpcState) {
    const o = n.officer,
      g = n.gang;
    return (!!o && (o.aim > 0 || o.flash > 0)) || (!!g && (g.aim > 0 || g.flash > 0));
  }
  private weapon() {
    const held = this.seize.x;
    if (this.close && held > 0.02) {
      // One hand on the shoulder, one on the arm.
      const a = this.actor,
        p = this.scene.sim.player,
        b = a.body,
        c = Math.cos(b.yaw),
        s = Math.sin(b.yaw),
        dx = p.x - b.x,
        dz = p.z - b.z,
        x = (dx * c - dz * s) / a.scale,
        z = (dx * s + dz * c) / a.scale;
      if (z < 1.1) {
        a.hold(1, _place.set(x + 0.2, 1.39, z - 0.1), held, 40);
        a.hold(0, _place.set(x - 0.27, 1.16, z - 0.09), held, 30);
      }
    }
    const k = this.gun.x;
    if (k < 0.02 || this.machine.now.name === 'fall' || this.machine.now.name === 'rise') return;
    const { n } = this.scene,
      kick = Math.max(n.officer?.flash ?? 0, n.gang?.flash ?? 0) * 6,
      shot = n.gang?.shot;
    // Straight at the point that was announced.
    if (shot && n.gang!.aim > 0) this.gunPitch = Math.atan2(shot.y - 1.42, Math.max(1, Math.hypot(shot.x - n.x, shot.z - n.z)));
    else if (n.officer) this.gunPitch = -0.02;
    raise(this.actor, 'pistol', this.gunPitch + kick * 0.09, k, kick * 0.03);
  }

  /** A rival's punch, at the moment combat.ts has reached. */
  private strike(n: NpcState) {
    const r = n.reaction,
      t = r && !r.fleeing ? counterTime(r) : undefined,
      a = this.actor;
    if (t !== undefined && t < this.lastTime - 0.2) this.blows++;
    this.lastTime = t ?? 9;
    a.layer('blow', t === undefined ? '' : 'blow' + this.blows, t === undefined ? 0.18 : 0.07, HIPS_UP);
    if (t === undefined || !r) return;
    const kind = r.follow ? 'hook' : r.side > 0 ? 'cross' : 'jab';
    const blow = sample(BLOWS[kind], t, this.spare);
    blend(a.row, blow, 1, HIPS_AND_TORSO);
  }

  /** A hit bends the body away from where it came from, seen from how the person stood. */
  private flinch(n: NpcState, dt: number) {
    const hit = n.impact;
    if (hit && hit !== this.lastImpact && !hit.down) {
      const from = (hit.from ?? n.yaw) - this.actor.body.yaw,
        ahead = Math.cos(from),
        left = Math.sin(from) > 0;
      const { kind } = hit;
      let clip: Clip = HURT.head,
        mirrored = false;
      if (ahead < -0.35) clip = HURT.back;
      else if (Math.abs(ahead) < 0.5) {
        clip = HURT.side;
        // The clip throws the body to the left, as a blow from the right does.
        mirrored = left;
      } else if (kind === 'low') clip = HURT.leg;
      else if (kind === 'body' || kind === 'knee' || kind === 'kick') clip = HURT.belly;
      else if (kind === 'hook' || kind === 'overhand' || kind === 'round') {
        clip = HURT.side;
        mirrored = kind !== 'hook';
      } else if (kind === 'shot') {
        clip = this.roll() < 0.4 ? HURT.belly : HURT.side;
        mirrored = this.roll() < 0.5;
      }
      this.hurt = { clip, mirrored, t: 0 };
      this.actor.layer('hit', 'hit' + ++this.blows, 0.05, HIPS_UP);
    }
    this.lastImpact = hit;
    if (!this.hurt) return;
    this.hurt.t += dt / 0.56;
    const { clip, mirrored, t } = this.hurt;
    if (t >= 1) {
      this.hurt = null;
      this.actor.layer('hit', '', 0.15, HIPS_UP);
      return;
    }
    let r = sample(clip, t, this.spare);
    if (mirrored) r = flip(r, this.other);
    blend(this.actor.row, r, 1 - smooth(t, 0.55, 1), HIPS_AND_TORSO);
  }

  /** Eyes and fright. */
  private gaze(n: NpcState, sim: WorldSimState, dt: number, noises: readonly Noise[]) {
    const a = this.actor,
      p = sim.player,
      b = a.body;
    let yaw = 0,
      pitch = 0,
      weight = 0;
    const turn = (x: number, z: number, w: number) => {
      const to = Math.atan2(x - b.x, z - b.z) - b.yaw,
        d = Math.atan2(Math.sin(to), Math.cos(to));
      // Nobody can look behind without turning round.
      if (Math.abs(d) > 2.1) return;
      yaw = clamp(d, -1.2, 1.2);
      weight = w;
    };
    // A quick look somewhere else, now and then.
    this.glance.left -= dt;
    if (this.glance.left <= 0) {
      this.glance.yaw = this.roll() < 0.45 ? 0 : (this.roll() - 0.5) * 1.5;
      this.glance.left = 0.8 + this.roll() * 3.4;
    }
    if (!n.officer && !n.gang) {
      yaw = this.glance.yaw;
      weight = 0.75;
    }
    const d = Math.hypot(p.x - b.x, p.z - b.z);
    let shock = 0;
    for (const q of noises) {
      const far = Math.hypot(q.x - b.x, q.z - b.z);
      if (far > q.reach || q.age > 2.4) continue;
      turn(q.x, q.z, 1);
      if (q.age > 0.12 * this.lag && q.age < 0.45 + this.lag * 0.25) shock = Math.max(shock, 1 - (far / q.reach) * 0.6);
    }
    if (n.officer || n.reaction || (n.gang && (n.gang.hostile || d < 7))) turn(p.x, p.z, n.reaction?.fleeing ? (Math.sin(this.phoneTime * 60 + d) > 0.8 ? 1 : 0) : 1);
    else if (n.stay?.chat) turn(n.stay.chat.x, n.stay.chat.z, 0.9);
    else if (sim.activeDialogue?.npcId === n.id || n.greetPauseTimer > 0) turn(p.x, p.z, 1);
    else if (d < 4.5 && !n.recruited) turn(p.x, p.z, 0.8);
    else if (d < 11 && (p.isSprinting || sim.street.arms.held !== 'fists')) turn(p.x, p.z, 0.8);
    const fright = this.fright.to(n.reaction || n.officer || n.gang || n.isDead ? 0 : shock, dt, shock > this.fright.x ? 0.035 : 0.16);
    if (fright > 0.01) blend(a.row, DUCK, fright * (1 - 0.5 * a.go), HIPS_AND_TORSO);
    a.gaze(yaw, pitch, dt, weight * (this.habit === 'phone' && weight < 0.8 ? 0.2 : 1));
  }
}
const AIM_FEET: Stance = [
    [0.15, -0.14, 34],
    [0.12, 0.16, 6],
  ],
  GRAB_FEET: Stance = [
    [0.13, -0.16, 24],
    [0.12, 0.18, 6],
  ];
const RIGHT_ARM = new Uint8Array(ARMS_ONLY);
for (let i = LIMBS[1]; i < RIGHT_ARM.length; i++) RIGHT_ARM[i] = 0;
