import { MathUtils, Vector3 } from 'three';
import { armed, type WeaponId } from '../arsenal';
import { DODGE, KICKING as KICKS, MELEE } from '../combat';
import { footingOf, LANDING } from '../footing';
import { currentRoom } from '../interiors';
import { inWater } from '../talas';
import { surfaceAt } from '../terrain';
import type { WorldSimState } from '../vehiclePhysics';
import { VEHICLE_SPECS } from '../tarazMapData';
import type { VehicleState } from '../types';
import { cabOf, onCar } from '../bodywork';
import { Actor } from './actor';
import {
  AIM,
  BENCH,
  BENCH_BENT,
  CANOPY,
  CARRY,
  CRAWL,
  CUFFED,
  FLOOR,
  HANDS_UP,
  HOVER,
  JET,
  PORT,
  RELOAD,
  SPRAY,
  TRAIL,
  TREAD,
  WAVE,
} from './acts';
import { sample } from './clip';
import { opening } from '../boarding';
import { boardingPose, doorAt, driveRow, holdDoor, holdWheel, rideRow, type Driving } from './driving';
import { Fall, RISE as RISING } from './fall';
import { BLOWS, COVER, DODGE as SLIPS, FIGHT, HURT, type Blow } from './fight';
import { plain, type Style } from './gaits';
import { Idle } from './idle';
import { Machine, type Action } from './machine';
import { CROUCH, DROP, FLAIL, HANG, LAND, LAND_HARD, LEAP, LEAP_LEFT, RISE } from './poses';
import { Recoil } from './recoil';
import { Bounce, Spring, Turning } from './settle';
import { blend, C, LIMBS, M, row, TORSO } from './sheet';
import { OUT, SIDES, UPPER } from './skeleton';
import { clearAhead, solidsNear } from './solids';
import { EASY, type Stance } from './stride';
import { lean, LONG, raise, sling } from './weapons';

const smooth = MathUtils.smoothstep,
  clamp = MathUtils.clamp;
/** Nurislam walks with a little swagger. */
const NURISLAM: Style = { ...plain, arms: 1.1, shoulders: 1.2, hips: 1.1, bounce: 1.05, width: 0.006, toes: 2, slouch: -1, flare: 2 };
const GUARD_FEET: Stance = [
  [0.15, -0.17, 40],
  [0.1, 0.19, 4],
];
const AIM_FEET: Stance = [
  [0.15, -0.14, 34],
  [0.12, 0.16, 6],
];

/** Everything the actions of the player look at. */
interface Scene {
  sim: WorldSimState;
  me: PlayerMotion;
}
const feet = (i: Scene) => footingOf(i.sim.player),
  twoWheels = (v: VehicleState) => !!VEHICLE_SPECS[v.specId].twoWheels;

const ACTIONS: Action<Scene>[] = [
  {
    // Knocked over, or out of a moving car: physics until it is time to get up.
    name: 'fall',
    rank: 95,
    free: true,
    wants: ({ sim }) => !!sim.player.tumble && sim.player.tumble.left > RISING,
    blend: 0.11,
    enter: ({ sim, me }, a) => {
      const p = sim.player,
        vx = p.shoveX ?? 0,
        vz = p.shoveZ ?? 0,
        out = me.lastSeat;
      me.fall.start(a, { vx, vy: p.vy, vz, thrown: p.vy > 1, dx: 0, dz: 0, low: 0, spin: out ? 2.4 : 1.2 });
      // Out through the door, not through the roof.
      if (out) me.fall.carry(p.x - a.body.x - me.seatX.x, p.z - a.body.z - me.seatX.z, 0.16);
    },
    draw: ({ sim, me }, a, _, dt) => {
      const p = sim.player;
      me.fall.update(a, p.x, p.z, !p.isGrounded, true, dt, solidsNear(sim, a.body.x, a.body.z));
    },
  },
  {
    name: 'rise',
    rank: 90,
    free: true,
    wants: ({ sim }) => !!sim.player.tumble,
    blend: 0.32,
    enter: ({ sim, me }, a) => {
      me.fall.findFeet(a);
      me.pushed.set(sim.player.x, 0, sim.player.z);
    },
    draw: ({ sim, me }, a, t) => {
      // A car may shove him while he gets up.
      const { x, z } = sim.player,
        dx = x - me.pushed.x,
        dz = z - me.pushed.z,
        b = a.body;
      if (dx || dz) a.place(b.x + dx, a.stride.level, b.z + dz, b.yaw);
      me.pushed.set(x, 0, z);
      me.fall.rise(a, t);
    },
  },
  {
    // At the door of a vehicle, in its own space.
    name: 'board',
    rank: 85,
    free: true,
    wants: ({ sim }) => ['open', 'in', 'out'].includes(sim.player.boarding?.stage ?? ''),
    blend: { any: 0.2, drive: 0.12, ride: 0.12 },
    key: ({ sim }) => sim.player.boarding!.act,
    draw: ({ sim, me }, a) => {
      boardingPose(me.vehicle!, sim.player.boarding!, a.row);
    },
  },
  {
    name: 'drive',
    rank: 80,
    free: true,
    wants: ({ sim, me }) => !!sim.player.inVehicleId && !!me.vehicle && !twoWheels(me.vehicle),
    blend: { any: 0.35, board: 0.22 },
    draw: ({ me }, a, _, dt) => {
      driveRow(me.vehicle!, me.feelCar(dt), a.row);
      me.idle.breathe(a.row, dt, 0);
    },
  },
  {
    name: 'ride',
    rank: 80,
    free: true,
    wants: ({ sim, me }) => !!sim.player.inVehicleId && !!me.vehicle,
    blend: { any: 0.35, board: 0.2 },
    draw: ({ me }, a, _, dt) => {
      const v = me.vehicle!,
        still = me.effort.to(Math.hypot(v.vx, v.vz) < 0.7 ? 1 : 0, dt, 0.07);
      rideRow(v, me.feelCar(dt), still, a.row);
    },
  },
  {
    name: 'swim',
    rank: 60,
    free: true,
    wants: ({ sim }) => inWater(sim.player),
    blend: 0.35,
    draw: ({ sim, me }, a, _, dt) => {
      const speed = Math.hypot(sim.player.vx, sim.player.vz),
        k = me.effort.to(smooth(speed, 0.5, 2), dt, 0.16);
      me.beat += dt * (0.55 + 0.17 * speed);
      sample(TREAD, me.beat, a.row);
      blend(a.row, sample(CRAWL, me.beat, me.spare), k);
      a.row[C.y] += 0.03 * Math.sin(me.beat * Math.PI * 4);
    },
  },
  {
    name: 'glide',
    rank: 55,
    free: true,
    wants: ({ sim }) => sim.street.flight.canopy,
    blend: 0.4,
    draw: ({ sim, me }, a, t, dt) => {
      sample(CANOPY, t, a.row);
      const turn = me.wheel.to(footingOf(sim.player).turn, dt, 0.15);
      a.row[C.hipsLean] += turn * 5;
      // Pull the toggle on the side of the turn.
      for (const s of SIDES) a.row[LIMBS[s] + M.elbow] += clamp(turn * OUT[s], 0, 4) * 14;
    },
  },
  {
    name: 'hover',
    rank: 54,
    free: true,
    wants: ({ sim }) => sim.street.flight.jetpack && !sim.player.isGrounded,
    blend: 0.3,
    draw: ({ sim, me }, a, t, dt) => {
      const p = sim.player,
        s = Math.sin(p.yaw),
        c = Math.cos(p.yaw),
        ahead = p.vx * s + p.vz * c,
        k = me.effort.to(clamp(ahead / 18, -0.5, 1), dt, 0.18);
      sample(HOVER, t, a.row);
      if (k > 0) blend(blend(a.row, JET, k, TORSO_AND_HIPS), TRAIL, k);
      else a.row[C.hipsPitch] += k * 24;
      a.row[C.hipsLean] += me.wheel.to(footingOf(p).turn, dt, 0.12) * 5;
      a.row[C.hipsPitch] += clamp(p.vy, -6, 6) * -0.8;
    },
  },
  {
    name: 'air',
    rank: 50,
    free: true,
    wants: ({ sim }) => !sim.player.isGrounded,
    blend: { any: 0.12, windup: 0.09 },
    enter: ({ sim, me }, a) => {
      const p = sim.player;
      me.running = Math.hypot(p.vx, p.vz) > 3.2;
      // Swing the leg through that was behind.
      me.rightLeads = a.stride.feet[0].out.z < a.stride.feet[1].out.z;
      me.wasUp = p.y;
    },
    draw: ({ sim, me }, a, t, dt) => {
      const p = sim.player;
      me.wasUp = Math.max(me.wasUp, p.y);
      const up = p.vy,
        stretch = me.running ? (me.rightLeads ? LEAP : LEAP_LEFT) : RISE;
      a.row.set(HANG);
      blend(a.row, stretch, smooth(up, me.running ? -5 : 1.5, me.running ? 3 : 7));
      blend(a.row, DROP, smooth(-up, 2, 7.5));
      // Out of control after a storey or two.
      const lost = smooth(t, 0.85, 1.25) * smooth(-up, 10, 14);
      if (lost > 0) blend(a.row, sample(FLAIL, t, me.spare), lost);
      a.row[C.hipsLean] += a.lean.to(clamp(footingOf(p).turn * 3, -8, 8), dt);
    },
  },
  {
    name: 'windup',
    rank: 45,
    wants: (i) => feet(i).windup > 0,
    blend: 0.09,
    draw: ({ sim, me }, a, t, dt) => {
      me.stand(sim, dt);
      const running = a.speed > 3;
      blend(a.row, CROUCH, smooth(t, -0.03, 0.09) * (running ? 0.45 : 0.9), HIPS_AND_TORSO);
    },
  },
  {
    name: 'sit',
    rank: 40,
    free: true,
    wants: ({ sim }) => sim.player.isSitting,
    blend: 0.55,
    draw: ({ sim }, a, t) => {
      const bench = !!sim.player.sitBenchLabel?.includes('Bench');
      const bent = bench && Math.sin(t * 0.21 + 2) > 0.25;
      a.row.set(bent ? BENCH_BENT : bench ? BENCH : FLOOR);
      a.layer('seat', bent ? 'bent' : 'up', 0.7, HIPS_UP);
      a.row[C.headYaw] += 14 * Math.sin(t * 0.37) + 8 * Math.sin(t * 0.83);
      a.row[C.neckYaw] += 7 * Math.sin(t * 0.37);
    },
  },
  {
    // A drop that takes the breath away. Smaller ones are only a dip in the run.
    name: 'land',
    rank: 35,
    wants: (i) => {
      const f = feet(i),
        still = Math.hypot(i.sim.player.vx, i.sim.player.vz) < 1.4;
      if (f.impact > LANDING.hard) return f.landed < (still ? 1.02 : 0.74);
      return f.impact > 5 && still && f.landed < 0.46;
    },
    blend: 0.1,
    draw: (i, a, _, dt) => {
      const f = feet(i),
        hard = f.impact > LANDING.hard;
      i.me.stand(i.sim, dt);
      sample(hard ? LAND_HARD : LAND, f.landed, i.me.spare);
      if (!hard) {
        const k = clamp(f.impact / 9, 0.5, 1.2);
        for (const c of [C.y, C.hipsPitch, C.spinePitch, C.chestPitch]) i.me.spare[c] *= k;
      }
      blend(a.row, i.me.spare, 1, HIPS_AND_TORSO);
    },
  },
  {
    name: 'move',
    rank: 0,
    wants: () => true,
    blend: { any: 0.2, air: 0.15, land: 0.2, sit: 0.45, swim: 0.35 },
    draw: ({ sim, me }, _, __, dt) => me.stand(sim, dt),
  },
];
/** Hips, trunk and arms, but not the feet. */
const HIPS_AND_TORSO = new Uint8Array(TORSO);
for (let i = 0; i < C.spinePitch; i++) HIPS_AND_TORSO[i] = 1;
const TORSO_AND_HIPS = HIPS_AND_TORSO;


const _edge = new Vector3();
/** Turns of the steering wheel for one of the front wheels. */
export const WHEEL_TURNS = 2.8;

/** Turns the state of the game into the body of Nurislam. */
export class PlayerMotion {
  readonly actor = new Actor();
  readonly idle = new Idle(20);
  readonly machine = new Machine(ACTIONS);
  readonly spare = row();
  /** Shared by the actions: beat of a cycle, how hard it is, and the turn of the body. */
  beat = 0;
  readonly effort = new Spring(0, 0.15);
  readonly wheel = new Spring(0, 0.12);
  running = false;
  rightLeads = true;
  wasUp = 0;
  /** Half a turn while he sprints towards the camera. */
  private about = new Turning(0, 0.075);
  private fight = new Spring(0, 0.05);
  private cover = new Spring(0, 0.03);
  private sights = new Spring(0, 0.045);
  private long = new Spring(0, 0.07);
  /** How far the weapon is pulled back from a wall, metres. */
  private wall = new Spring(0, 0.05);
  private hail = new Spring(0, 0.06);
  private caught = new Spring(0, 0.12);
  private dip = new Bounce();
  /** How far the knees give way after a jump, metres. The camera feels it too. */
  sag = 0;
  private idleRow = row();
  private blows = 0;
  private lastBlow: object | null = null;
  private hits = 0;
  private lastHurt = 0;
  private hitClip: keyof typeof HURT = 'head';
  private landedAt = 99;

  constructor() {
    this.actor.style = NURISLAM;
  }

  /** The vehicle he sits in or climbs into. While this is set, the origin of the body is the vehicle. */
  vehicle: VehicleState | null = null;
  /** True for the frame in which he falls out of a seat, and where the seat was from the origin. */
  lastSeat = false;
  readonly seatX = new Vector3();
  readonly fall = new Fall();
  /** Where the game had him one frame ago while he gets up. */
  readonly pushed = new Vector3();
  /** Way from where the last action left the body to where the game has it. */
  private driftX = new Spring(0, 0.11);
  private driftZ = new Spring(0, 0.11);
  private driftYaw = new Turning(0, 0.1);
  readonly driving: Driving = { wheel: 0, back: 0, aside: 0, push: 0, aim: 0, aimYaw: 0 };
  private look = 0;
  private wheelTurn = new Spring(0, 0.05);
  private lookBack = new Spring(0, 0.13);
  private aside = new Spring(0, 0.09);
  private push = new Spring(0, 0.09);
  private speed = 0;
  /** What the driver feels and does. */
  feelCar(dt: number): Driving {
    const v = this.vehicle!,
      d = this.driving,
      s = Math.sin(v.yaw),
      c = Math.cos(v.yaw),
      ahead = v.vx * s + v.vz * c,
      reverse = v.throttle < -0.05 && ahead < 0.6 && !twoWheels(v);
    d.wheel = this.wheelTurn.to(v.steerAngle * WHEEL_TURNS, dt);
    d.back = this.lookBack.to(reverse || ahead < -1.2 ? 1 : 0, dt);
    // The body is pushed out of the bend and into the seat.
    d.aside = this.aside.to(MathUtils.clamp(-v.angularVel * ahead, -16, 16), dt);
    d.push = this.push.to(MathUtils.clamp((ahead - this.speed) / Math.max(dt, 1e-3), -16, 16), dt);
    this.speed = ahead;
    d.aim = this.shooting.x;
    d.aimYaw = this.look;
    return d;
  }

  /** Take the origin of the vehicle, or give it back. Nothing visible moves. */
  private changeSpace(sim: WorldSimState, dt: number, yaw: number) {
    const p = sim.player,
      a = this.actor,
      b = p.boarding,
      id = p.inVehicleId ?? (b && b.stage !== 'go' && b.stage !== 'shut' ? b.car : null),
      v = id ? (sim.vehicles.find((c) => c.id === id) ?? null) : null,
      was = this.vehicle;
    if (v) {
      if (was !== v) {
        // Loaded or carried into the seat from somewhere else: no way to show.
        if (!was && Math.hypot(a.body.x - v.x, a.body.z - v.z) > 8) a.cut();
        a.place(v.x, v.y, v.z, v.yaw);
      }
      Object.assign(a.body, { x: v.x, z: v.z, yaw: v.yaw, vx: 0, vz: 0, ax: 0, az: 0, spin: 0 });
      a.y = v.y;
      a.tilt.x = v.pitchAngle;
      a.tilt.z = v.rollAngle;
      this.vehicle = v;
      return true;
    }
    this.lastSeat = false;
    if (was) {
      a.tilt.x = a.tilt.z = 0;
      this.vehicle = null;
      const h = a.frame.pos[0],
        s = Math.sin(a.body.yaw),
        c = Math.cos(a.body.yaw),
        x = h.x * c + h.z * s,
        z = h.z * c - h.x * s;
      this.lastSeat = !!p.tumble;
      this.seatX.set(x, 0, z);
      if (!p.tumble) this.comeBack(a.body.x + x, a.body.z + z, p, yaw);
    }
    if (p.tumble) {
      this.away = true;
      return true;
    }
    if (this.away) {
      // Back on his feet.
      this.away = false;
      this.comeBack(a.body.x, a.body.z, p, yaw);
    }
    if (p.isSitting !== this.seated) {
      // Down onto the seat or up from it: the game moves him there at once, the body takes its time.
      this.seated = p.isSitting;
      this.comeBack(a.body.x, a.body.z, p, a.body.yaw);
    }
    this.driftX.to(0, dt, p.isSitting ? 0.13 : 0.11);
    this.driftZ.to(0, dt, p.isSitting ? 0.13 : 0.11);
    return false;
  }
  private seated = false;
  private away = false;
  private comeBack(x: number, z: number, p: { x: number; z: number }, yaw: number) {
    const a = this.actor;
    this.driftX.set(x - p.x);
    this.driftZ.set(z - p.z);
    this.driftYaw.set(Math.atan2(Math.sin(a.body.yaw - yaw), Math.cos(a.body.yaw - yaw)));
    // Too far to walk: he was put somewhere else.
    if (Math.hypot(this.driftX.x, this.driftZ.x) > 3) {
      for (const d of [this.driftX, this.driftZ, this.driftYaw]) d.set(0);
      a.cut();
    } else a.place(x, a.stride.level, z, a.body.yaw);
  }

  /**
   * One frame. `look` is where the camera looks, seen from the heading of the player, radians.
   */
  update(sim: WorldSimState, dt: number, look = 0) {
    const p = sim.player,
      a = this.actor,
      f = footingOf(p);
    this.shock.update(sim.street.arms.held, sim.street.arms.recoil, dt);
    const back = !!p.isSprinting && p.vx * Math.sin(p.yaw) + p.vz * Math.cos(p.yaw) < -1.5;
    // Sprinting backwards is running the other way: he turns round and comes towards the camera.
    const away = !!p.isSprinting && this.pressedBack(sim, back);
    const about = this.about.to(away ? Math.PI : 0, dt);
    const floor = p.y;
    a.ground = (x, z) => {
      const h = surfaceAt(x, z);
      return floor > 0.35 && h < floor - 0.3 ? floor : h;
    };
    const yaw = p.yaw + sim.combat.assistYaw + about;
    this.absorb(p, dt);
    if (!this.changeSpace(sim, dt, yaw)) {
      const onFoot = p.isGrounded && !p.isSitting && !inWater(p);
      a.follow(
        {
          x: p.x + this.driftX.x,
          y: p.y,
          z: p.z + this.driftZ.x,
          yaw: yaw + this.driftYaw.to(0, dt),
          vx: p.vx + (p.shoveX ?? 0) + this.driftX.v,
          vz: p.vz + (p.shoveZ ?? 0) + this.driftZ.v,
          grounded: onFoot,
        },
        dt
      );
    }
    if (f.landed < this.landedAt && f.impact > 1) this.dip.v = -Math.min(3.4, f.impact * 0.3);
    this.landedAt = f.landed;
    this.look = look;
    this.machine.run({ sim, me: this }, a, dt);
    const doing = this.machine.now.name;
    a.floppy = doing === 'fall';
    if (['fall', 'rise', 'board', 'drive', 'ride'].includes(doing)) {
      a.finish(dt, () => this.handsOnVehicle(sim, look, dt));
      return;
    }
    const r = a.row,
      sag = (this.sag = this.dip.to(0, dt, 330, 24));
    r[C.y] += sag;
    r[C.hipsPitch] -= sag * 70;
    r[C.chestPitch] -= sag * 60;
    this.idle.breathe(r, dt, p.isSprinting ? 1 : 0);
    this.gaze(sim, look, dt);
    a.y = this.height(sim, dt);
    a.finish(dt, () => {
      this.weapon(sim, dt);
      this.shutDoor(sim);
    });
  }

  /**
   * Walls and cars push the player aside at once. The body follows within a moment. Longer ways are
   * a new place, and nothing is eased.
   */
  private absorb(p: WorldSimState['player'], dt: number) {
    const [x, z] = this.place,
      dx = p.x - x - (p.vx + (p.shoveX ?? 0)) * dt,
      dz = p.z - z - (p.vz + (p.shoveZ ?? 0)) * dt,
      d = Math.hypot(dx, dz);
    this.place[0] = p.x;
    this.place[1] = p.z;
    if (d < 0.14 || d > 1.5 || this.vehicle || p.tumble || p.isSitting !== this.seated || p.inVehicleId) return;
    this.driftX.x -= dx;
    this.driftZ.x -= dz;
  }
  private place: [number, number] = [0, 0];

  /** Door handles, the steering wheel, or a pistol out of the window. */
  private doorHold = new Spring(0, 0.04);
  private shooting = new Spring(0, 0.05);
  private handsOnVehicle(sim: WorldSimState, look: number, dt: number) {
    const a = this.actor,
      v = this.vehicle,
      b = sim.player.boarding,
      doing = this.machine.now.name;
    if (!v || doing === 'fall' || doing === 'rise') return;
    if (doing === 'board' && b) {
      if (twoWheels(v) || v.specId === 'city_bus') return;
      const open = doorAt(v, b),
        t = b.act === 'enter' && b.stage === 'open' ? opening(b) : b.t;
      if (b.act === 'enter' && b.stage === 'open')
        holdDoor(a, cabOf(v.specId), b.side, open, 'handle', smooth(t, 0.04, 0.13) * (1 - smooth(t, 0.3, 0.4)));
      else if (b.act === 'enter') holdDoor(a, cabOf(v.specId), b.side, open, 'inside', smooth(t, 0.4, 0.58));
      else holdDoor(a, cabOf(v.specId), b.side, open, 'inside', smooth(t, 0.02, 0.12) * (1 - smooth(t, 0.36, 0.5)));
      this.doorHold.set(b.act === 'enter' && b.side > 0 && b.stage === 'in' ? 1 : 0);
      return;
    }
    const arms = sim.street.arms,
      aim = this.shooting.to(armed(arms) && (arms.ready > 0 || arms.aiming) ? 1 : 0, dt);
    if (doing === 'drive') {
      // The left hand pulls the door shut before it takes the wheel.
      const pull = this.doorHold.to(this.doorOpen > 0.22 ? 1 : 0, dt);
      holdWheel(a, v, this.driving);
      if (pull > 0.02 && v.specId !== 'city_bus') holdDoor(a, cabOf(v.specId), 1, this.doorOpen, 'inside', pull);
    }
    if (aim > 0.02) lean(a, arms.held, doing === 'drive' ? cabOf(v.specId) : null, look, this.shock.rise * 9, aim);
  }
  /** Where the last shots have pushed the gun and the body. */
  readonly shock = new Recoil();
  /** Openness of the driver's door as the engine shows it, 0 to 1. */
  doorOpen = 0;
  /** After getting out: a push with the left hand, following the edge of the door. */
  private shutDoor(sim: WorldSimState) {
    const b = sim.player.boarding,
      a = this.actor;
    if (b?.stage !== 'shut' || b.act !== 'leave') return;
    const v = sim.vehicles.find((c) => c.id === b.car);
    if (!v || twoWheels(v) || v.specId === 'city_bus') return;
    const open = doorAt(v, b),
      { door: d } = cabOf(v.specId),
      length = d.hinge - d.back - 0.02,
      s = Math.sin(open * 1.12),
      c = Math.cos(open * 1.12),
      edge = onCar(v, b.side * (d.x + s * length), d.hinge - c * length),
      dx = edge.x - a.body.x,
      dz = edge.z - a.body.z,
      cy = Math.cos(a.body.yaw),
      sy = Math.sin(a.body.yaw);
    _edge.set(dx * cy - dz * sy, d.belt - 0.02 - a.y, dx * sy + dz * cy);
    a.hold(b.side > 0 ? 1 : 0, _edge, smooth(b.t, 0, 0.06) * smooth(open, 0.08, 0.3), 34);
  }
  private wantsBack = false;
  private pressedBack(sim: WorldSimState, moving: boolean) {
    // Turn as soon as the run changes direction, turn back once it has stopped.
    const p = sim.player,
      ahead = p.vx * Math.sin(p.yaw) + p.vz * Math.cos(p.yaw);
    if (moving) this.wantsBack = true;
    else if (ahead > 0.6) this.wantsBack = false;
    return this.wantsBack;
  }

  /**
   * Height of the figure: on the drawn ground, in the air, in the water or on a seat. The game and
   * the drawn ground differ by a few centimetres, so a change between them is eased.
   */
  private lift = new Spring(0, 0.045);
  private surface = '';
  private height(sim: WorldSimState, dt: number) {
    const p = sim.player,
      a = this.actor;
    const now = inWater(p) ? 'water' : !p.isGrounded ? 'air' : p.isSitting ? 'seat' : 'ground';
    const level =
      now === 'water'
        ? -0.071
        : now === 'air'
          ? Math.max(p.y, a.ground(p.x, p.z))
          : now === 'seat'
            ? currentRoom(p)
              ? 0.08
              : a.ground(p.x, p.z)
            : a.stride.level;
    if (now !== this.surface) {
      const gap = a.y - level;
      this.lift.set(this.surface && Math.abs(gap) < 0.45 ? gap : 0);
      this.surface = now;
    }
    return level + this.lift.to(0, dt, now === 'water' ? 0.09 : 0.045);
  }

  /** Standing, walking and running, with whatever the hands are doing. */
  stand(sim: WorldSimState, dt: number) {
    const a = this.actor,
      p = sim.player,
      c = sim.combat,
      arms = sim.street.arms,
      gun = armed(arms),
      idle = this.idleRow;
    // Hands stay up between blows and while somebody wants a fight.
    const fists = arms.held === 'fists';
    const angry =
      fists &&
      !p.isSprinting &&
      sim.npcs.some(
        (n) => n.reaction && !n.reaction.fleeing && !n.isDead && Math.hypot(n.x - p.x, n.z - p.z) < 4.6
      );
    const ready = c.swing || c.guard || c.dodge ? 1 : Math.max(smooth(c.window, 0, 0.28), angry ? 0.9 : 0);
    const fight = this.fight.to(ready, dt, ready > this.fight.x ? 0.035 : 0.09),
      cover = this.cover.to(c.guard && !c.dodge ? 1 : 0, dt),
      up = this.sights.to(gun && (arms.aiming || arms.ready > 0 || arms.target !== null) ? 1 : 0, dt),
      long = this.long.to(gun && LONG.has(arms.held) ? 1 : 0, dt),
      caught = this.caught.to(sim.pursuit.arrest > 0.04 && a.speed < 3 ? 1 : 0, dt);
    a.stance = caught > 0.5 ? EASY : fight > 0.5 ? GUARD_FEET : up > 0.5 ? AIM_FEET : EASY;
    const still = 1 - a.go;
    this.idle.draw(idle, dt, still * (1 - Math.max(fight, up, caught, this.hail.x)), !!sim.activeDialogue || gun);
    if (gun && !LONG.has(arms.held)) blend(idle, CARRY, 1 - long, RIGHT_ARM);
    if (fight > 0.001) {
      blend(idle, FIGHT, fight);
      this.beat += dt;
      idle[C.y] += 0.009 * Math.sin(this.beat * 11) * fight;
      idle[C.x] += 0.012 * Math.sin(this.beat * 5.5) * fight;
    }
    if (cover > 0.001) blend(idle, COVER, cover);
    if (up > 0.001) blend(idle, AIM, up);
    a.locomotion(idle, dt);
    const r = a.row,
      moving = a.go;
    // On the move the legs keep their gait and only the upper body fights, carries or aims.
    if (moving > 0) {
      if (fight > 0.001) {
        const hips = FIGHT[C.hipsYaw] * 0.45 * fight * moving;
        blend(r, cover > 0.5 ? COVER : FIGHT, fight * moving, TORSO);
        r[C.spineYaw] -= hips;
        r[C.y] -= 0.035 * fight * moving;
      }
      if (up > 0.001) blend(r, AIM, up * moving, TORSO);
    }
    if (long > 0.001 && up < 0.999) blend(r, PORT, long * (1 - up), ARMS);
    if (arms.reload > 0 && gun) {
      const all = this.reloadTime(arms.reload);
      blend(r, sample(RELOAD, 1 - arms.reload / all, this.spare), smooth(arms.reload, 0, 0.18) * smooth(all - arms.reload, 0, 0.18), ARMS);
    } else this.reloadAll = 0;
    a.layer('gun', gun ? arms.held + (arms.reload > 0 ? ' reload' : '') : '', 0.16, UPPER);
    if (arms.held === 'spray' && sim.street.market.spraying) {
      this.beat += dt * 2.4;
      blend(r, sample(SPRAY, this.beat, this.spare), 1, TORSO);
    }
    a.layer('spray', sim.street.market.spraying ? 'on' : '', 0.18, UPPER);
    if (Math.abs(this.shock.body) > 0.01) {
      // The shot goes through the shoulder into the trunk. The hands stay with the gun.
      const k = this.shock.body * up,
        right = LIMBS[0];
      r[C.chestPitch] -= k * 0.55;
      r[C.chestYaw] -= k * 0.8;
      r[C.spinePitch] -= k * 0.4;
      r[C.spineYaw] -= k * 0.35;
      r[C.neckPitch] += k * 0.55;
      r[C.headPitch] += k * 0.25;
      r[right + M.push] -= k * 1.5;
      r[right + M.lift] += k * 0.9;
    }
    this.strike(sim);
    this.slip(sim);
    this.recoil(sim);
    const hail = this.hail.to(p.greetTimer > 0 && !c.swing && !gun ? 1 : 0, dt);
    if (hail > 0.001) blend(r, sample(WAVE, this.beat + p.greetTimer, this.spare), hail, TORSO);
    if (caught > 0.001) {
      const cuffs = smooth(sim.pursuit.arrest, 0.5, 0.72);
      this.spare.set(HANDS_UP);
      blend(this.spare, CUFFED, cuffs);
      blend(r, this.spare, caught, HIPS_AND_TORSO);
    }
  }
  private reloadAll = 0;
  private reloadTime(left: number) {
    return (this.reloadAll = Math.max(this.reloadAll, left));
  }

  /** The blow in flight, drawn at the moment combat.ts has reached. */
  private strike(sim: WorldSimState) {
    const { swing } = sim.combat,
      a = this.actor;
    if (swing !== this.lastBlow) {
      this.lastBlow = swing;
      if (swing) this.blows++;
    }
    a.layer('blow', swing ? swing.kind + this.blows : '', swing ? 0.055 : 0.17, swing && !KICKS.has(swing.kind) ? HIPS_UP : undefined);
    if (!swing) return;
    const { contact, duration } = MELEE[swing.kind],
      t = swing.elapsed < contact ? swing.elapsed / contact : 1 + (swing.elapsed - contact) / (duration - contact),
      blow = sample(BLOWS[swing.kind as Blow], t, this.spare),
      r = a.row,
      walking = smooth(a.speed, 1.2, 3);
    blend(r, blow, 1, TORSO);
    // Hips and feet join in when he stands. On the run they are busy.
    const k = 1 - walking * 0.75;
    for (let i = 0; i < C.spinePitch; i++) r[i] += (blow[i] - r[i]) * k;
    if (KICKS.has(swing.kind)) {
      const o = LIMBS[0];
      for (let i = M.legFlex; i <= M.toe; i++) r[o + i] = blow[o + i];
      r[o + M.plant] = Math.min(r[o + M.plant], blow[o + M.plant]);
    }
    for (const s of SIDES) {
      const o = LIMBS[s];
      if (blow[o + M.plant] > 0.5 && blow[o + M.footPitch] > 1 && a.stride.feet[s].down)
        r[o + M.footPitch] = Math.max(r[o + M.footPitch], blow[o + M.footPitch] * k);
    }
  }

  /** Under or away from a punch. */
  private slip(sim: WorldSimState) {
    const d = sim.combat.dodge,
      a = this.actor;
    a.layer('dodge', d ? 'dodge' + d.side : '', d ? 0.06 : 0.16, HIPS_UP);
    if (d) blend(a.row, sample(d.side ? (d.side > 0 ? SLIPS.left : SLIPS.right) : SLIPS.back, d.t / DODGE.duration, this.spare), 1, HIPS_AND_TORSO);
  }

  /** Being hit bends the body for a moment, whatever it is doing. */
  private recoil(sim: WorldSimState) {
    const c = sim.combat,
      a = this.actor;
    // combat.ts counts recoil down from 1, or from less when the guard was up.
    const now = Math.max(c.recoil, c.hurt * 1.6);
    if (now > this.lastHurt + 0.05) {
      this.hits++;
      this.hitClip = c.guard ? 'block' : c.recoil > 0.9 ? (['head', 'side', 'belly'] as const)[this.hits % 3] : 'back';
    }
    this.lastHurt = now;
    if (now <= 0) return;
    const w = Math.min(1, now * 1.5) * (c.recoil > 0 ? 1 : 0.55);
    blend(a.row, sample(HURT[this.hitClip], (1 - now) * 0.9, this.spare), w * (1 - 0.4 * a.go), HIPS_AND_TORSO);
  }

  /** Eyes: at whoever matters, otherwise where the camera looks or where the way turns. */
  private gaze(sim: WorldSimState, look: number, dt: number) {
    const p = sim.player,
      a = this.actor;
    let yaw = clamp(look * 0.7, -1.1, 1.1) * (1 - a.go * 0.7),
      pitch = 0;
    yaw -= footingOf(p).turn * 0.16;
    const talk = sim.activeDialogue && sim.npcs.find((n) => n.id === sim.activeDialogue!.npcId);
    const foe = sim.street.arms.target && sim.npcs.find((n) => n.id === sim.street.arms.target);
    const who = foe || talk;
    if (who && !p.isSprinting) {
      const d = Math.hypot(who.x - p.x, who.z - p.z);
      if (d < 14) {
        const to = Math.atan2(who.x - p.x, who.z - p.z) - a.body.yaw;
        yaw = Math.atan2(Math.sin(to), Math.cos(to));
        if (Math.abs(yaw) > 1.9) yaw = 0;
        pitch = d < 3 ? -0.02 : 0;
      }
    }
    if (this.sights.x > 0.5) pitch = -sim.street.arms.pitch * 0.8;
    a.gaze(yaw, pitch, dt, this.machine.now.name === 'air' ? 0.4 : 1);
  }

  /** Both hands on the weapon, the barrel exactly where the shot will go. */
  private weapon(sim: WorldSimState, dt: number) {
    const { arms } = sim.street,
      a = this.actor,
      out = armed(arms);
    if (out) this.inHand = arms.held;
    if (LONG.has(arms.held)) this.carried = arms.held;
    const free = out && arms.reload <= 0 && this.caught.x < 0.5 && ['move', 'air', 'windup', 'land'].includes(this.machine.now.name),
      grasp = this.grasp.to(free || (!out && this.long.x > 0.02) ? 1 : 0, dt),
      up = this.sights.x,
      long = this.long.x * (1 - up) * grasp;
    if (up * grasp > 0.02) {
      // Close to a wall the arms bend, so that hands and barrel stay on this side of it.
      const { x, z, yaw } = a.body,
        big = LONG.has(this.inHand) && this.inHand !== 'smg',
        room = clearAhead(sim, x, z, yaw, 1.3) - (big ? 1.2 : 0.8);
      const back = this.wall.to(clamp(-room, 0, big ? 0.24 : 0.3), dt);
      raise(a, this.inHand, arms.pitch + this.shock.rise + back * 1.1, up * grasp, this.shock.back + back, this.shock.turn);
    }
    if (long > 0.02) sling(a, this.carried, long);
  }
  /** What the hands held last, while they let go of it. */
  private inHand: WeaponId = 'pistol';
  private carried: WeaponId = 'rifle';
  private grasp = new Spring(1, 0.045);
}
const ARMS = new Uint8Array(TORSO);
for (let i = 0; i < LIMBS[0]; i++) ARMS[i] = 0;
const RIGHT_ARM = new Uint8Array(ARMS);
for (let i = LIMBS[1]; i < RIGHT_ARM.length; i++) RIGHT_ARM[i] = 0;
/** Bones a punch moves. A kick moves all of them. */
const HIPS_UP = UPPER.map((u, i) => u || i === 0);
