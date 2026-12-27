import { MathUtils } from 'three';
import { GAITS, plain, type Style } from './gaits';
import { LIMBS, M, type Row } from './sheet';
import { BALL, HEEL, OUT, SIDES, type Side } from './skeleton';

// Footwork. Every foot is either planted on a spot in the world or in flight to the next one, so
// feet never slide, at any speed, in any direction and on any ground. While moving, the gait sets
// the beat. While standing, a foot only steps when the body has turned or shifted too far from it.

export type Ground = (x: number, z: number) => number;
export interface Body {
  x: number;
  z: number;
  /** Direction the body faces, and how fast that turns, radians. */
  yaw: number;
  spin: number;
  vx: number;
  vz: number;
  /** Change of the velocity, metres per second squared. */
  ax: number;
  az: number;
}
/** Where the feet belong while standing: out, forward, toes turned out in degrees. Right foot first. */
export type Stance = readonly [readonly [number, number, number], readonly [number, number, number]];
export const EASY: Stance = [
  [0.105, -0.02, 9],
  [0.115, 0.035, 14],
];
interface Foot {
  down: boolean;
  /** Print on the ground, or the start of a corrective step: place, height, direction. */
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** Beat of the cycle at which the foot left the ground. */
  lift: number;
  beat: number;
  /** Start of the flight, seen from the body: left, forward, direction, heel up, height. */
  from: { x: number; z: number; yaw: number; pitch: number; up: number };
  /** A corrective step: seconds since and until. */
  step: number;
  time: number;
  /** Result: seen from the body, height above the level of the body. */
  out: { x: number; z: number; yaw: number; pitch: number; up: number };
  /** Rise of the ground below the sole along x and z of the world, metres per metre. */
  slope: Slope;
  slopeFrom: Slope;
  slopeTo: Slope;
  /** The place where it will land has been looked at. */
  aimed: boolean;
  sure: boolean;
  /** Progress of the flight, 0 to 1. The body gets ready for the landing. */
  flight: number;
  /** 1 on the way over a hillside, 0 over level ground and steps. */
  hill: number;
}
interface Slope {
  x: number;
  z: number;
}
/** Slope of the ground at a place. The edge of a step below the sole is no slope. */
function slopeAt(ground: Ground, x: number, z: number, out: Slope) {
  const r = 0.09,
    h = ground(x, z),
    e = ground(x + r, z),
    w = ground(x - r, z),
    n = ground(x, z + r),
    s = ground(x, z - r);
  out.x = Math.abs(e + w - 2 * h) < 0.006 ? (e - w) / (2 * r) : 0;
  out.z = Math.abs(n + s - 2 * h) < 0.006 ? (n - s) / (2 * r) : 0;
  if (Math.hypot(out.x, out.z) > 0.7) out.x = out.z = 0;
}
/** Height of a print. On stairs the sole lies on the upper step and hangs over the edge behind it. */
function tread(ground: Ground, x: number, z: number, yaw: number, slope: Slope, scale: number, near?: number) {
  let h = ground(x, z);
  if (!slope.x && !slope.z) {
    const s = Math.sin(yaw) * scale,
      c = Math.cos(yaw) * scale;
    h = Math.max(h, ground(x + s * BALL, z + c * BALL), ground(x + s * HEEL, z + c * HEEL));
  }
  // Both feet of somebody who has just arrived belong to the same floor.
  return near !== undefined && Math.abs(h - near) > 0.42 ? near : h;
}
/** Turn the sole towards the ground it will meet, in the second half of the flight. */
function levelSole(f: Foot, t: number, ground: Ground, x: number, z: number) {
  if (!f.aimed) {
    // The first look, at take-off, tells whether the way leads over a hillside.
    f.aimed = true;
    f.sure = false;
    Object.assign(f.slopeFrom, f.slope);
    slopeAt(ground, x, z, f.slopeTo);
    f.hill = f.slope.x || f.slope.z || f.slopeTo.x || f.slopeTo.z ? 1 : 0;
  }
  if (t < 0.4) return;
  if (!f.sure) {
    // The second one is closer to where it really comes down.
    f.sure = true;
    slopeAt(ground, x, z, f.slopeTo);
  }
  const k = smooth(t, 0.4, 1);
  f.slope.x = f.slopeFrom.x + (f.slopeTo.x - f.slopeFrom.x) * k;
  f.slope.z = f.slopeFrom.z + (f.slopeTo.z - f.slopeFrom.z) * k;
}
const TAU = Math.PI * 2,
  smooth = MathUtils.smoothstep,
  wrap = (a: number) => a - TAU * Math.round(a / TAU),
  RAD = MathUtils.DEG2RAD;
const foot = (): Foot => ({
  down: true,
  x: 0,
  y: 0,
  z: 0,
  yaw: 0,
  lift: 0,
  beat: 0,
  from: { x: 0, z: 0, yaw: 0, pitch: 0, up: 0 },
  step: 0,
  time: 0,
  out: { x: 0, z: 0, yaw: 0, pitch: 0, up: 0 },
  slope: { x: 0, z: 0 },
  slopeFrom: { x: 0, z: 0 },
  slopeTo: { x: 0, z: 0 },
  aimed: false,
  sure: false,
  flight: 0,
  hill: 0,
});

export class Stride {
  /** Grows by one with every right footprint. */
  phase = 0;
  moving = false;
  /** Height of the ground under the body, eased over kerbs and stairs. */
  level = 0;
  /** 1 while the feet are on a slope. */
  private hill = 0;
  /** Turn of the hips towards the direction of travel, radians. */
  lead = 0;
  /** -1 while walking backwards. */
  sense: 1 | -1 = 1;
  /** Size of the steps against the ones the gaits were drawn for. */
  size = 1;
  readonly mix = [1, 0, 0];
  readonly feet: [Foot, Foot] = [foot(), foot()];
  /** A little ahead of the others when they start together, 0 to 0.2 of a cycle. */
  haste = 0;
  /** Counts footprints, for sounds and the camera. */
  prints = 0;
  private lastFoot: Side = 0;
  private scale = 1;

  /** Put both feet down at once, for example after a jump cut. */
  reset(b: Body, stance: Stance, ground: Ground) {
    this.moving = false;
    this.lead = 0;
    this.sense = 1;
    const c = Math.cos(b.yaw),
      s = Math.sin(b.yaw);
    for (const side of SIDES) {
      const f = this.feet[side],
        [out, fwd, toes] = stance[side],
        x = OUT[side] * out;
      f.down = true;
      f.step = f.time = 0;
      f.x = b.x + x * c + fwd * s;
      f.z = b.z - x * s + fwd * c;
      f.yaw = b.yaw + OUT[side] * toes * RAD;
      f.out.pitch = f.out.up = 0;
      slopeAt(ground, f.x, f.z, f.slope);
      f.y = tread(ground, f.x, f.z, f.yaw, f.slope, this.scale, ground(b.x, b.z));
    }
    this.level = (this.feet[0].y + this.feet[1].y) / 2;
    this.look(b);
  }
  /**
   * Back on the ground after a jump, a swim or a fall. The feet come down where the last pose had
   * them (seen from the body: left, forward). At a run only the front one does, the other swings on.
   */
  regain(b: Body, spots: { x: number; z: number; yaw: number; up: number; pitch: number }[], ground: Ground) {
    const speed = Math.hypot(b.vx, b.vz),
      c = Math.cos(b.yaw),
      s = Math.sin(b.yaw),
      first: Side = spots[0].z >= spots[1].z ? 0 : 1;
    this.moving = speed > 1.6;
    this.sense = 1;
    this.lead = 0;
    if (this.moving) this.phase = Math.ceil(this.phase) + first * 0.5 + 0.02;
    for (const side of SIDES) {
      const f = this.feet[side],
        q = spots[side];
      f.x = b.x + q.x * c + q.z * s;
      f.z = b.z - q.x * s + q.z * c;
      f.yaw = b.yaw + q.yaw;
      slopeAt(ground, f.x, f.z, f.slope);
      f.y = tread(ground, f.x, f.z, f.yaw, f.slope, this.scale, ground(b.x, b.z));
      f.step = f.time = 0;
      Object.assign(f.out, q);
      f.beat = Math.floor(this.phase - side * 0.5);
      f.down = !this.moving || side === first;
      if (f.down) {
        f.out.pitch = f.out.up = 0;
        f.lift = 0;
      } else {
        f.lift = Math.min(0.6, this.phase - side * 0.5 - f.beat);
        this.takeOff(f);
      }
    }
    this.level = ground(b.x, b.z);
    this.prints++;
  }

  update(dt: number, b: Body, stance: Stance, ground: Ground, style: Style = plain, scale = 1) {
    this.scale = scale;
    const speed = Math.hypot(b.vx, b.vz) / scale,
      c = Math.cos(b.yaw),
      s = Math.sin(b.yaw);
    // Velocity and acceleration seen from the body: to the left and forward.
    const left = (b.vx * c - b.vz * s) / scale,
      ahead = (b.vx * s + b.vz * c) / scale;
    if (this.moving ? speed < 0.22 : speed > 0.4) this.moving ? this.halt(b) : this.start(b, left, ahead);
    if (this.moving) this.walk(dt, b, speed, left, ahead, ground, style, scale);
    else this.stand(dt, b, stance, ground, scale);
    // The hips follow the lower foot, so the upper leg on a stair is the bent one. On a hillside
    // they keep their distance from the slope.
    const [r, l] = this.feet,
      low = Math.min(r.y, l.y),
      high = Math.max(r.y, l.y),
      steep = Math.hypot(r.slope.x + l.slope.x, r.slope.z + l.slope.z) / 2;
    this.hill += (Math.min(1, steep * 8) - this.hill) * (1 - Math.exp(-9 * dt));
    const stairs = low + (high - low) * 0.3,
      goal = this.hill < 0.01 ? stairs : stairs + (ground(b.x, b.z) - steep * 0.12 - stairs) * this.hill;
    this.level += (goal - this.level) * (1 - Math.exp(-(13 + 45 * this.hill) * dt));
    this.look(b);
  }

  private start(b: Body, left: number, ahead: number) {
    this.moving = true;
    // Step off with the foot that is further behind, so the first step follows at once.
    const [r, l] = this.feet.map((f) => (f.x - b.x) * b.vx + (f.z - b.z) * b.vz);
    const first: Side = Math.abs(r - l) < 0.02 * Math.hypot(b.vx, b.vz) ? ((1 - this.lastFoot) as Side) : r < l ? 0 : 1;
    this.sense = ahead < -0.35 * Math.hypot(left, ahead) ? -1 : 1;
    this.phase = first * 0.5 + 0.63 + this.haste;
    for (const side of SIDES) {
      const f = this.feet[side];
      f.beat = Math.floor(this.phase - side * 0.5);
      if (f.time > 0) {
        // It was in the middle of a small step. Carry on from there.
        f.time = 0;
        f.lift = Math.max(0, this.phase - side * 0.5 - f.beat - 0.02);
        this.takeOff(f);
      }
    }
  }
  private halt(b: Body) {
    this.moving = false;
    const [r, l] = this.feet,
      both = !r.down && !l.down;
    for (const side of SIDES) {
      const f = this.feet[side];
      if (f.down) continue;
      f.aimed = false;
      // Finish the flight as a short step to the place where the foot belongs.
      const c = Math.cos(b.yaw),
        s = Math.sin(b.yaw);
      f.x = b.x + f.out.x * c + f.out.z * s;
      f.z = b.z - f.out.x * s + f.out.z * c;
      f.from.pitch = f.out.pitch;
      f.from.up = f.out.up;
      f.from.yaw = b.yaw + f.out.yaw;
      f.step = 0;
      // Caught in mid-air: the lower foot comes down first and takes the weight.
      f.time = !both ? 0.19 : f.out.up <= this.feet[1 - side].out.up ? 0.1 : 0.24;
    }
  }
  /** Leave the ground from wherever the foot was seen last. */
  private takeOff(f: Foot) {
    f.down = f.aimed = false;
    f.from.x = f.out.x;
    f.from.z = f.out.z;
    f.from.yaw = f.out.yaw;
    f.from.pitch = f.out.pitch;
    f.from.up = f.y;
  }
  /** Place of a print seen from the body. */
  private see(f: Foot, b: Body) {
    const dx = f.x - b.x,
      dz = f.z - b.z,
      c = Math.cos(b.yaw),
      s = Math.sin(b.yaw);
    f.out.x = dx * c - dz * s;
    f.out.z = dx * s + dz * c;
    f.out.yaw = wrap(f.yaw - b.yaw);
  }

  private walk(dt: number, b: Body, speed: number, left: number, ahead: number, ground: Ground, style: Style, scale: number) {
    // Up to a right angle the hips turn towards the way, beyond that the feet walk backwards.
    const way = Math.atan2(left, ahead),
      back = Math.abs(way);
    if (this.sense > 0 ? back > 1.95 : back < 1.2) this.sense = this.sense > 0 ? -1 : 1;
    const axis = this.sense > 0 ? way : wrap(way + Math.PI);
    const turned = Math.max(-1.05, Math.min(1.05, axis));
    this.lead += (turned - this.lead) * (1 - Math.exp(-14 * dt));
    let step = 0,
      travel = 0,
      front = 0,
      width = 0,
      toes = 0,
      reference = 0;
    GAITS.forEach((g, i) => {
      const w = this.mix[i];
      if (!w) return;
      const len = g.step(speed) * style.stride;
      step += w * len;
      travel += w * (g.travel || 1.24 * len);
      front += w * g.ahead;
      width += w * g.width;
      toes += w * g.toes;
      reference += w * (g === GAITS[0] ? 0.66 : len);
    });
    // Sideways and backwards the steps are shorter.
    const cross = Math.abs(axis - this.lead),
      small = (this.sense < 0 ? 0.76 : 1) * (1 - 0.46 * Math.min(1, cross));
    step *= small * scale;
    travel *= Math.min(1, small * 1.05) * scale;
    width = (width + style.width + 0.05 * Math.min(1, cross)) * scale;
    this.size = Math.min(1.25, step / (reference * scale));
    const duty = Math.min(0.66, travel / (2 * step)),
      push = b.ax * Math.sin(b.yaw + axis) + b.az * Math.cos(b.yaw + axis),
      rate = Math.max((speed * scale) / (2 * step), push * this.sense > 2 ? 0.85 : 0.6);
    this.phase += rate * dt;
    const sin = Math.sin(axis),
      cos = Math.cos(axis),
      braking = Math.max(0, -push * this.sense),
      // Brake with the foot a little further in front, push off with the foot behind.
      reach = (this.sense > 0 ? front : 1 - front) * travel + Math.max(-0.1, Math.min(0.1, -push * this.sense * 0.005)) * scale;
    for (const side of SIDES) {
      const f = this.feet[side],
        beat = this.phase - side * 0.5,
        whole = Math.floor(beat),
        p = beat - whole;
      // A braking foot comes down no further ahead than the body still has to go.
      let land = reach;
      if (braking > 5) {
        // A foot that has come down since the last frame has no time left.
        const then = Math.max(0, speed * scale - (whole === f.beat ? (braking * (1 - p)) / rate : 0));
        land = Math.min(land, (then * then) / (2 * braking) + 0.07);
      }
      land *= this.sense;
      const spot = this.spot(land, OUT[side] * width, sin, cos);
      if (whole !== f.beat) {
        f.beat = whole;
        if (!f.down) {
          // It landed a moment ago, when the body was not quite here yet.
          const ago = p / rate;
          this.plant(f, b.x - b.vx * ago, b.z - b.vz * ago, b.yaw - b.spin * ago, spot, this.lead + OUT[side] * (toes + style.toes) * RAD, ground);
          this.lastFoot = side;
          this.prints++;
        }
        f.lift = 0;
      }
      if (f.down) {
        this.see(f, b);
        const along = f.out.x * sin + f.out.z * cos,
          aside = f.out.x * cos - f.out.z * sin,
          u = (this.sense * reach - along) / (this.sense * travel),
          passed = this.sense > 0 ? u : 1 - u;
        f.out.pitch = this.keyed((g) => g.roll(MathUtils.clamp(passed, 0, 1))) * (this.sense < 0 ? 0.55 : 1) * Math.min(1, this.size + 0.1);
        f.out.up = 0;
        // Time is up, or the body has run away from the foot.
        if (p >= duty || u > 1.25 || Math.abs(aside - OUT[side] * width) > 0.34 * scale) {
          // At high speed that moment lies between two frames. Go back to it.
          const late = Math.min(dt, Math.max(0, p - duty) / rate);
          f.lift = Math.min(0.9, p >= duty ? p - late * rate : p);
          f.out.x += left * scale * late;
          f.out.z += ahead * scale * late;
          this.takeOff(f);
        } else continue;
      }
      const t = (f.flight = MathUtils.clamp((p - f.lift) / (1 - f.lift), 0, 1)),
        k = this.sense > 0 ? t : 1 - t,
        w = t * t * (3 - 2 * t);
      // The keyed path, bent so that it starts and ends at the real footprints.
      const z = this.keyed((g) => g.fly.z(k)) * scale,
        z0 = this.keyed((g) => g.fly.z(this.sense > 0 ? 0 : 1)) * scale,
        z1 = this.keyed((g) => g.fly.z(this.sense > 0 ? 1 : 0)) * scale,
        fromAlong = f.from.x * sin + f.from.z * cos,
        fromAside = f.from.x * cos - f.from.z * sin,
        grow = Math.min(1, (0.25 + 0.75 * this.size) * (this.sense < 0 ? 0.6 : 1)),
        along = z * grow + (fromAlong - z0 * grow) * (1 - w) + (land - z1 * grow) * w,
        aside = fromAside + (OUT[side] * width - fromAside) * w;
      f.out.x = along * sin + aside * cos;
      f.out.z = along * cos - aside * sin;
      f.out.pitch = this.keyed((g) => g.fly.pitch(k)) * (this.sense < 0 ? 0.55 : 1) * Math.min(1, this.size + 0.1);
      const settle = Math.max(0, 1 - t * 6);
      f.out.pitch += (f.from.pitch - f.out.pitch) * settle;
      f.out.yaw = f.from.yaw + wrap(this.lead + OUT[side] * (toes + style.toes) * RAD - f.from.yaw) * smooth(t, 0, 0.7);
      // Where will it land? Rise early for a step up, sink late for a step down.
      const left_ = (1 - p) / rate,
        nx = b.x + b.vx * left_,
        nz = b.z + b.vz * left_,
        c = Math.cos(b.yaw + b.spin * left_),
        s = Math.sin(b.yaw + b.spin * left_),
        lx = nx + spot.x * c + spot.z * s,
        lz = nz - spot.x * s + spot.z * c;
      levelSole(f, t, ground, lx, lz);
      const to = f.slopeTo,
        next = tread(ground, lx, lz, b.yaw + b.spin * left_ + this.lead, to, scale),
        arc = this.keyed((g) => g.fly.up(k)) * grow * scale * (1 - 0.22 * f.hill);
      const slanted = f.slopeFrom.x || f.slopeFrom.z || to.x || to.z ? 1 : 0;
      f.hill += MathUtils.clamp(slanted - f.hill, -dt / 0.1, dt / 0.1);
      const steps = f.from.up + (next - f.from.up) * (next > f.from.up ? smooth(t, 0, 0.55) : smooth(t, 0.45, 1));
      f.y = steps;
      if (f.hill > 0) {
        // On a hillside the foot stays at the same distance from the slope below it.
        const cb = Math.cos(b.yaw),
          sb = Math.sin(b.yaw);
        f.y += (ground(b.x + f.out.x * cb + f.out.z * sb, b.z - f.out.x * sb + f.out.z * cb) - steps) * f.hill;
      }
      f.out.up = arc + (1 - f.hill) * Math.max(0, next - f.from.up) * 0.35 * Math.sin(Math.PI * t);
    }
  }
  /** Take the footprints along when the whole figure is moved. */
  shift(x: number, z: number) {
    for (const f of this.feet) {
      f.x += x;
      f.z += z;
    }
  }
  private _spot = { x: 0, z: 0 };
  private spot(along: number, aside: number, sin: number, cos: number) {
    this._spot.x = along * sin + aside * cos;
    this._spot.z = along * cos - aside * sin;
    return this._spot;
  }
  private plant(f: Foot, x: number, z: number, yaw: number, spot: { x: number; z: number }, toes: number, ground: Ground) {
    const c = Math.cos(yaw),
      s = Math.sin(yaw);
    f.down = true;
    f.x = x + spot.x * c + spot.z * s;
    f.z = z - spot.x * s + spot.z * c;
    f.yaw = yaw + toes;
    slopeAt(ground, f.x, f.z, f.slope);
    f.y = tread(ground, f.x, f.z, f.yaw, f.slope, this.scale);
  }
  private keyed(read: (g: (typeof GAITS)[number]) => number) {
    let sum = 0;
    for (let i = 0; i < 3; i++) if (this.mix[i]) sum += this.mix[i] * read(GAITS[i]);
    return sum;
  }

  private stand(dt: number, b: Body, stance: Stance, ground: Ground, scale: number) {
    this.lead *= Math.exp(-9 * dt);
    this.size += (1 - this.size) * (1 - Math.exp(-6 * dt));
    const home = SIDES.map((side) => {
      const f = this.feet[side],
        [out, fwd, toes] = stance[side],
        // Lead a turning body a little, so the feet do not lag behind it.
        yaw = b.yaw + b.spin * Math.max(0, f.time ? f.time - f.step : 0.2) * 0.8,
        c = Math.cos(yaw),
        s = Math.sin(yaw),
        x = OUT[side] * out * scale,
        z = fwd * scale;
      return { x: b.x + x * c + z * s, z: b.z - x * s + z * c, yaw: yaw + OUT[side] * toes * RAD };
    });
    const away = SIDES.map((side) => {
      const f = this.feet[side];
      return Math.hypot(f.x - home[side].x, f.z - home[side].z) + Math.abs(wrap(f.yaw - home[side].yaw)) * 0.19;
    });
    const worse: Side = away[0] > away[1] ? 0 : 1,
      f = this.feet[worse];
    // One foot at a time carries the weight.
    if (this.feet[0].time === 0 && this.feet[1].time === 0 && away[worse] > 0.1 * scale) {
      f.down = f.aimed = false;
      f.step = 0;
      f.time = MathUtils.clamp(0.17 + away[worse] * 0.3, 0.2, 0.36) / (1 + Math.min(0.5, Math.abs(b.spin) * 0.12));
      f.from.pitch = f.out.pitch;
      f.from.up = 0;
      f.from.yaw = f.yaw;
    }
    for (const side of SIDES) {
      const g = this.feet[side],
        to = home[side];
      if (g.time > 0) {
        g.step += dt;
        const t = (g.flight = Math.min(1, g.step / g.time)),
          w = t * t * (3 - 2 * t),
          far = Math.hypot(to.x - g.x, to.z - g.z);
        const x = g.x + (to.x - g.x) * w,
          z = g.z + (to.z - g.z) * w,
          next = tread(ground, to.x, to.z, to.yaw, g.aimed ? g.slopeTo : g.slope, scale),
          y = g.y + (next - g.y) * w;
        const c = Math.cos(b.yaw),
          s = Math.sin(b.yaw),
          dx = x - b.x,
          dz = z - b.z;
        g.out.x = dx * c - dz * s;
        g.out.z = dx * s + dz * c;
        g.out.yaw = wrap(g.from.yaw + wrap(to.yaw - g.from.yaw) * w - b.yaw);
        g.out.up = (0.03 + 0.12 * Math.min(0.5, far)) * Math.sin(Math.PI * t) + g.from.up * (1 - w) + (y - g.y);
        levelSole(g, t, ground, to.x, to.z);
        g.out.pitch = g.from.pitch * (1 - smooth(t, 0, 0.5)) + 20 * Math.sin(Math.PI * Math.min(1, t * 1.7)) - 7 * smooth(t, 0.5, 0.8) * (1 - smooth(t, 0.86, 1));
        if (t < 1) continue;
        g.down = true;
        g.x = to.x;
        g.z = to.z;
        g.y = next;
        g.yaw = to.yaw;
        g.time = g.step = 0;
        g.from.up = 0;
        this.lastFoot = side;
        this.prints++;
      }
      this.see(g, b);
      g.out.up = 0;
      g.out.pitch *= Math.exp(-16 * dt);
    }
  }

  /** Heights above the level of the body. */
  private look(b: Body) {
    for (const f of this.feet) if (f.down) this.see(f, b);
  }
  /** Write both feet into a row, in the units of the model. */
  write(r: Row) {
    const k = 1 / this.scale;
    for (const side of SIDES) {
      const f = this.feet[side],
        o = LIMBS[side];
      r[o + M.plant] = 1;
      r[o + M.footOut] = OUT[side] * f.out.x * k;
      r[o + M.footFwd] = f.out.z * k;
      r[o + M.footUp] = (f.y - this.level + f.out.up) * k;
      r[o + M.footTurn] = (OUT[side] * f.out.yaw) / RAD;
      r[o + M.footPitch] = f.out.pitch;
      r[o + M.footRoll] = 0;
    }
  }
}
