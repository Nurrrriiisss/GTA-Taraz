import { DataTexture, DataUtils, HalfFloatType, LinearFilter, Matrix4, Quaternion, RGBAFormat, Vector3 } from 'three';
import { Actor } from './actor';
import { sample, type Clip } from './clip';
import { Fall, RISE } from './fall';
import { FIGHT } from './fight';
import type { Style } from './gaits';
import { Idle } from './idle';
import { ARMS_CROSSED, PHONE, WAITS } from './poses';
import { ARMS_ONLY, blend, C, LIMBS, row, TORSO, type Row } from './sheet';
import { BONE_COUNT, REST } from './skeleton';
import { COWER, LISTEN, PHRASES, POCKETS, PROTECT } from './social';

// Motion for people who are too far away for a full figure. The same poses are filmed once and
// kept in a texture: one row per picture, three texels per bone. The graphics card reads two
// pictures and mixes them, so a hundred people cost no more than their position in the street.

/** A strip of pictures. Loops have one more row at the end, which is the first picture again. */
export interface Reel {
  row: number;
  frames: number;
  loop: boolean;
  /** Seconds, or metres of way for walking and running. */
  length: number;
}
export type Stance = 'stand' | 'talk' | 'listen' | 'phone' | 'crossed' | 'pockets';
export interface Reels {
  texture: DataTexture;
  /** One for every way of walking. */
  walk: Reel[];
  /** For one's life: with swinging arms, and with the hands over the head. */
  run: Reel[];
  /** Half a turn on the spot. */
  turn: Reel;
  still: Record<Stance, Reel>;
  cower: Reel;
  fight: Reel;
  /** Hit from the front, and getting up again. The last picture of `fall` is a body on the ground. */
  fall: Reel;
  rise: Reel;
}
/** Seconds of half a turn. The route of a passer-by leaves this much time at each end. */
export const TURN_TIME = 0.92;

const PICTURES = 24,
  WIDTH = BONE_COUNT * 3;
const _m = new Matrix4(),
  _p = new Vector3(),
  _q = new Quaternion(),
  _turn = new Quaternion(),
  _one = new Vector3(1, 1, 1),
  UP = new Vector3(0, 1, 0);

class Camera {
  readonly rows: Float32Array[] = [];
  /** Keep the joints of an actor as they are now, seen from a fixed spot in the world. */
  picture(a: Actor, x = a.body.x, z = a.body.z, yaw = a.body.yaw) {
    const out = new Float32Array(WIDTH * 4),
      s = Math.sin(yaw),
      c = Math.cos(yaw),
      dx = a.body.x - x,
      dz = a.body.z - z;
    _turn.setFromAxisAngle(UP, a.body.yaw - yaw);
    for (let b = 0; b < BONE_COUNT; b++) {
      _p.copy(a.frame.pos[b]).applyQuaternion(_turn);
      _p.x += dx * c - dz * s;
      _p.z += dx * s + dz * c;
      _p.y += a.y;
      _q.multiplyQuaternions(_turn, a.frame.rot[b]);
      _m.compose(_p, _q, _one);
      const e = _m.elements,
        r = REST[b];
      for (let k = 0; k < 3; k++) {
        const o = (b * 3 + k) * 4;
        out[o] = e[k];
        out[o + 1] = e[4 + k];
        out[o + 2] = e[8 + k];
        // Points are given in the rest pose, so the joint has to go back to the origin first.
        out[o + 3] = e[12 + k] - (e[k] * r.x + e[4 + k] * r.y + e[8 + k] * r.z);
      }
    }
    this.rows.push(out);
  }
  reel(length: number, loop: boolean, shoot: () => void): Reel {
    const first = this.rows.length;
    shoot();
    const frames = this.rows.length - first;
    if (loop) this.rows.push(this.rows[first]);
    return { row: first, frames, loop, length };
  }
  develop() {
    const data = new Uint16Array(this.rows.length * WIDTH * 4);
    this.rows.forEach((r, y) => r.forEach((v, i) => (data[y * WIDTH * 4 + i] = DataUtils.toHalfFloat(v))));
    const t = new DataTexture(data, WIDTH, this.rows.length, RGBAFormat, HalfFloatType);
    // Between two rows the card mixes two pictures by itself.
    t.magFilter = t.minFilter = LinearFilter;
    t.needsUpdate = true;
    return t;
  }
}

/** One full cycle of a gait at a steady speed, beginning at phase 0. */
function gait(cam: Camera, style: Style, speed: number, dress?: (r: Row) => void): Reel {
  const a = new Actor(),
    idle = new Idle(3),
    base = row(),
    m = { x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: speed, grounded: true };
  a.style = style;
  const step = (dt: number) => {
    m.z += speed * dt;
    a.follow(m, dt);
    idle.draw(base, dt, 0);
    a.locomotion(base, dt);
    dress?.(a.row);
    a.finish(dt);
    a.y = a.stride.level;
  };
  for (let i = 0; i < 70; i++) step(1 / 50);
  const before = a.stride.phase;
  step(1 / 100);
  const beat = ((a.stride.phase - before + 1) % 1) * 100,
    left = (1 - (a.stride.phase % 1)) / beat;
  for (let i = 0; i < 4; i++) step(left / 4);
  return cam.reel(speed / beat, true, () => {
    for (let i = 0; i < PICTURES; i++) {
      cam.picture(a);
      for (let k = 0; k < 2; k++) step(1 / beat / PICTURES / 2);
    }
  });
}

/** Somebody on the spot. `draw` writes the pose, the feet find their own place. */
function scene(cam: Camera, seconds: number, rate: number, draw: (out: Row, t: number, dt: number) => void): Reel {
  const a = new Actor(),
    base = row(),
    dt = 1 / rate,
    n = Math.round(seconds * rate),
    m = { x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 0, grounded: true };
  const step = (t: number) => {
    a.follow(m, dt);
    draw(base, t, dt);
    a.locomotion(base, dt);
    a.finish(dt);
    a.y = a.stride.level;
  };
  for (let i = rate; i > 0; i--) step(-i * dt);
  return cam.reel(seconds, true, () => {
    const first = cam.rows.length,
      seam = Math.min(rate, n >> 2);
    for (let i = 0; i < n + seam; i++) {
      step(i * dt);
      cam.picture(a);
    }
    // The end runs into the beginning.
    const spare = cam.rows.splice(first + n, seam);
    spare.forEach((r, i) => {
      const to = cam.rows[first + i],
        k = (i + 1) / (seam + 1);
      for (let c = 0; c < to.length; c++) to[c] = r[c] + (to[c] - r[c]) * k;
    });
  });
}
/** Standing around with something to do every few seconds. */
function waiting(cam: Camera, seed: number, seconds: number, acts: readonly Clip[], least: number, more: number, dress?: (r: Row, t: number) => void) {
  const idle = new Idle(seed);
  idle.use(acts, least, more);
  return scene(cam, seconds, 8, (out, t, dt) => {
    idle.draw(out, dt, 1, !!dress);
    dress?.(out, t);
    idle.breathe(out, dt, 0);
  });
}

function turning(cam: Camera): Reel {
  const a = new Actor(),
    idle = new Idle(9),
    base = row(),
    m = { x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 0, grounded: true },
    n = 18,
    dt = TURN_TIME / n;
  const step = () => {
    a.follow(m, dt);
    idle.draw(base, dt, 1, true);
    a.locomotion(base, dt);
    a.finish(dt);
    a.y = a.stride.level;
  };
  for (let i = 0; i < 8; i++) step();
  return cam.reel(TURN_TIME, false, () => {
    for (let i = 0; i <= n; i++) {
      m.yaw = (Math.PI * i) / n;
      step();
      cam.picture(a);
    }
  });
}

function falling(cam: Camera) {
  const a = new Actor(),
    base = row(),
    fall = new Fall(),
    m = { x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 0, grounded: true },
    dt = 1 / 60;
  const stand = () => {
    a.follow(m, dt);
    base.set(FIGHT);
    a.locomotion(base, dt);
    a.finish(dt);
    a.y = a.stride.level;
  };
  for (let i = 0; i < 10; i++) stand();
  fall.start(a, { vx: 0, vy: 0, vz: 0, thrown: false, dx: 0, dz: -1, hard: 2.4, low: 0.5, twist: 0.4, spin: 0.5 });
  const down = cam.reel(1.1, false, () => {
    for (let i = 0; i <= 66; i++) {
      a.floppy = true;
      fall.update(a, 0, 0, false, false, dt);
      a.finish(dt);
      if (i % 4 === 0) cam.picture(a, 0, 0, 0);
    }
  });
  a.floppy = false;
  fall.findFeet(a);
  a.layer('body', 'lying', 0);
  a.layer('body', 'rising', 0.3);
  const up = cam.reel(RISE, false, () => {
    for (let i = 0; i <= 20; i++) {
      fall.rise(a, (i / 20) * RISE);
      a.finish(RISE / 20);
      cam.picture(a, 0, 0, 0);
    }
  });
  return { down, up };
}

/** Film everything. Takes a few hundredths of a second, once at the start of the game. */
export function shootReels(walks: readonly Style[], fright: Style): Reels {
  const cam = new Camera(),
    spare = row();
  const walk = walks.map((s) => gait(cam, s, 1.35)),
    run = [gait(cam, fright, 4.8), gait(cam, fright, 4.8, (r) => blend(r, PROTECT, 1, TORSO))],
    turn = turning(cam);
  const arms = (pose: Row) => (r: Row) => void blend(r, pose, 1, ARMS_ONLY);
  const still: Record<Stance, Reel> = {
    stand: waiting(cam, 21, 26, WAITS, 1.5, 4),
    talk: waiting(cam, 5, 18, PHRASES, 0.1, 0.7),
    listen: waiting(cam, 8, 14, LISTEN, 0.6, 2.4),
    phone: waiting(cam, 12, 8, WAITS, 9, 9, (r, t) => {
      blend(r, sample(PHONE, t, spare), 1, RIGHT_ARM);
      r[C.neckPitch] += 9;
      r[C.headPitch] += 15;
    }),
    crossed: waiting(cam, 14, 10, WAITS, 9, 9, arms(ARMS_CROSSED)),
    pockets: waiting(cam, 17, 10, WAITS, 9, 9, arms(POCKETS)),
  };
  const cower = scene(cam, 2.4, 10, (out, t) => {
      out.set(COWER);
      out[C.chestLean] += 1.2 * Math.sin(t * 15);
      out[C.headYaw] += 12 * Math.max(0, Math.sin((t * Math.PI * 2) / 2.4));
    }),
    fight = scene(cam, 1.2, 10, (out, t) => {
      out.set(FIGHT);
      out[C.y] += 0.01 * Math.sin((t * Math.PI * 4) / 1.2);
    });
  const { down, up } = falling(cam);
  return { texture: cam.develop(), walk, run, turn, still, cower, fight, fall: down, rise: up };
}
const RIGHT_ARM = new Uint8Array(ARMS_ONLY);
for (let i = LIMBS[1]; i < RIGHT_ARM.length; i++) RIGHT_ARM[i] = 0;

/** Row of a reel at a time in its own unit. */
export function rowAt(r: Reel, t: number) {
  const u = t / r.length;
  return r.row + (r.loop ? (u - Math.floor(u)) * r.frames : Math.min(Math.max(u, 0), 1) * (r.frames - 1));
}
