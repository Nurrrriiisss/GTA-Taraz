import { onCar } from '../bodywork';
import { vehicleSpec } from '../response';
import { collisionIndex } from '../spatial';
import { groundAt } from '../terrain';
import type { VehicleArchetypeId, VehicleState } from '../types';
import type { WorldSimState } from '../vehiclePhysics';
import { anatomyOf, WHEELS, type PartSpec } from './anatomy';
import { frameOf, shiftAt } from './cage';
import type { Damage, Swing } from './state';

// Parts that have come off: bumpers, doors, lids, mirrors, wheels. Each is a body of its own that
// keeps the speed it had, falls, tumbles, slides and rolls, bounces off walls and is pushed around by
// cars. When it lies still it falls asleep and costs nothing until something touches it.

export interface Loose {
  id: number;
  car: string;
  spec: VehicleArchetypeId;
  division?: VehicleState['division'];
  part: number;
  paint: number | null;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** Turn as a quaternion, and speed of turning around the axes of the world, radians per second. */
  q: [number, number, number, number];
  wx: number;
  wy: number;
  wz: number;
  /** Half its size, and its middle on the vehicle it came from. */
  half: [number, number, number];
  middle: [number, number, number];
  mass: number;
  wheel: boolean;
  age: number;
  still: number;
  asleep: boolean;
  /** Loudest touch of the ground since the last step, metres per second. For sparks and sound. */
  knock: number;
}
const MOST = 30,
  GRAVITY = 9.81;
let serial = 1;
const _shift = new Float32Array(3);

/** A part leaves its vehicle with the speed it had there, and a push away from the middle. */
export function letGo(sim: WorldSimState, v: VehicleState, d: Damage, p: PartSpec, force: number, swing: Swing | null) {
  const f = frameOf(v.specId),
    s = Math.sin(v.yaw),
    c = Math.cos(v.yaw);
  shiftAt(f, d.move, p.x, Math.min(p.y, f.body.H), p.z, _shift);
  const x = p.x + _shift[0],
    z = p.z + _shift[2],
    y = Math.max(0.1, p.y + _shift[1]),
    at = onCar(v, x, z),
    long = Math.hypot(x, z) || 1,
    wheel = p.id >= WHEELS[0],
    push = Math.min(5, 0.8 + force * 0.35),
    ox = (x / long) * push,
    oz = (z / long) * push,
    luck = Math.sin(serial * 12.9898) * 0.5,
    flat = v.vx * s + v.vz * c;
  const o: Loose = {
    id: serial++,
    car: v.id,
    spec: v.specId,
    division: v.division,
    part: p.id,
    paint: v.customColor,
    x: at.x,
    y: v.y + y,
    z: at.z,
    // The body turns, so its ends move faster than its middle.
    vx: v.vx + v.angularVel * (at.z - v.z) + ox * c + oz * s,
    vy: v.vy + 0.7 + push * 0.32 + (swing ? Math.min(3, Math.abs(swing.speed) * p.d) : 0),
    vz: v.vz - v.angularVel * (at.x - v.x) - ox * s + oz * c,
    q: [0, Math.sin(v.yaw / 2), 0, Math.cos(v.yaw / 2)],
    wx: wheel ? (flat / p.h) * c : (luck + 0.4) * push * 1.6,
    wy: luck * push,
    wz: wheel ? -(flat / p.h) * s : (0.3 - luck) * push * 1.3,
    half: [p.w, p.h, p.d],
    middle: [p.x, p.y, p.z],
    mass: p.mass,
    wheel,
    age: 0,
    still: 0,
    asleep: false,
    knock: 0,
  };
  sim.loose.push(o);
  if (sim.loose.length > MOST) {
    // The one that matters least makes room: asleep, old and far away.
    const pl = sim.player;
    let worst = 0,
      most = -Infinity;
    sim.loose.forEach((q, i) => {
      if (q === o) return;
      const k = Math.hypot(q.x - pl.x, q.z - pl.z) + q.age * 0.5 + (q.asleep ? 40 : 0);
      if (k > most) {
        most = k;
        worst = i;
      }
    });
    sim.loose.splice(worst, 1);
  }
  return o;
}

const _r = [0, 0, 0],
  _p: number[][] = Array.from({ length: 8 }, () => [0, 0, 0]);
const turn = (q: Loose['q'], x: number, y: number, z: number, out: number[]) => {
  const a = q[0],
    b = q[1],
    c = q[2],
    w = q[3],
    tx = 2 * (b * z - c * y),
    ty = 2 * (c * x - a * z),
    tz = 2 * (a * y - b * x);
  out[0] = x + w * tx + b * tz - c * ty;
  out[1] = y + w * ty + c * tx - a * tz;
  out[2] = z + w * tz + a * ty - b * tx;
  return out;
};
const _other: Loose['q'] = [0, 0, 0, 1];
/** 1 / inertia times a vector, in the world. */
function ease(o: Loose, x: number, y: number, z: number, out: number[]) {
  const k = 3 / o.mass,
    q = o.q;
  // Into the axes of the part, divide, and back.
  _other[0] = -q[0];
  _other[1] = -q[1];
  _other[2] = -q[2];
  _other[3] = q[3];
  turn(_other, x, y, z, out);
  // Thin sheets would spin up without end, so nothing counts as thinner than this.
  const a = Math.max(o.half[0], 0.12) ** 2,
    b = Math.max(o.half[1], 0.12) ** 2,
    c = Math.max(o.half[2], 0.12) ** 2;
  return turn(q, (out[0] * k) / (b + c), (out[1] * k) / (a + c), (out[2] * k) / (a + b), out);
}
const _i = [0, 0, 0];
/** Push at a point r away from the middle. */
function shove(o: Loose, rx: number, ry: number, rz: number, jx: number, jy: number, jz: number) {
  o.vx += jx / o.mass;
  o.vy += jy / o.mass;
  o.vz += jz / o.mass;
  ease(o, ry * jz - rz * jy, rz * jx - rx * jz, rx * jy - ry * jx, _i);
  o.wx += _i[0];
  o.wy += _i[1];
  o.wz += _i[2];
}
/** Points that can touch the ground: the corners of a box, or the two lowest points of a wheel. */
function feet(o: Loose) {
  const w = o.half[0],
    h = o.half[1],
    d = o.half[2];
  if (o.wheel) {
    turn(o.q, 1, 0, 0, _r);
    const ax = _r[0],
      ay = _r[1],
      az = _r[2];
    let x = ay * ax,
      y = ay * ay - 1,
      z = ay * az;
    const l = Math.hypot(x, y, z);
    if (l < 0.05) {
      // It lies flat: three points of the rim.
      for (let i = 0; i < 3; i++) turn(o.q, -Math.sign(ay) * w, Math.cos(i * 2.094) * h, Math.sin(i * 2.094) * h, _p[i]);
      return 3;
    }
    x *= h / l;
    y *= h / l;
    z *= h / l;
    for (let i = 0; i < 2; i++) {
      const s = i ? w : -w;
      _p[i][0] = x + ax * s;
      _p[i][1] = y + ay * s;
      _p[i][2] = z + az * s;
    }
    return 2;
  }
  for (let i = 0; i < 8; i++) turn(o.q, i & 1 ? w : -w, i & 2 ? h : -h, i & 4 ? d : -d, _p[i]);
  return 8;
}
const _f = [0, 0, 0],
  /** Height of the ground under every foot. It is looked up once in a frame. */
  _floor = new Float32Array(8);
function touchGround(o: Loose, first: boolean, look: boolean) {
  const n = feet(o);
  if (look) for (let i = 0; i < n; i++) _floor[i] = groundAt(o.x + _p[i][0], o.z + _p[i][2]).y;
  let deep = 0;
  for (let i = 0; i < n; i++) {
    const p = _p[i],
      rx = p[0],
      ry = p[1],
      rz = p[2],
      low = _floor[i] - (o.y + ry);
    if (low < 0) continue;
    // From the side of a kerb it may only be lifted a little.
    deep = Math.max(deep, Math.min(low, 0.12));
    const cx = o.vx + o.wy * rz - o.wz * ry,
      cy = o.vy + o.wz * rx - o.wx * rz,
      cz = o.vz + o.wx * ry - o.wy * rx;
    if (cy >= 0) continue;
    if (first) o.knock = Math.max(o.knock, -cy);
    ease(o, -rz, 0, rx, _f);
    // (I⁻¹ (r × n)) × r along n
    const turnY = _f[2] * rx - _f[0] * rz,
      bounce = cy < -1 ? (o.wheel ? 0.42 : 0.22) : 0,
      j = (-(1 + bounce) * cy) / (1 / o.mass + Math.max(0, turnY));
    shove(o, rx, ry, rz, 0, j, 0);
    const sx = o.vx + o.wy * rz - o.wz * ry,
      sz = o.vz + o.wx * ry - o.wy * rx,
      slip = Math.hypot(sx, sz);
    if (slip < 1e-3) continue;
    ease(o, (ry * sz) / slip, (rz * sx - rx * sz) / slip, (-ry * sx) / slip, _f);
    const across = ((_f[1] * rz - _f[2] * ry) * sx + (_f[0] * ry - _f[1] * rx) * sz) / slip,
      grip = Math.min((o.wheel ? 0.8 : 0.5) * j, slip / (1 / o.mass + Math.max(0, across)));
    shove(o, rx, ry, rz, (-sx / slip) * grip, 0, (-sz / slip) * grip);
  }
  if (deep > 0) o.y += deep;
  return deep > 0;
}
function touchWalls(sim: WorldSimState, o: Loose) {
  const r = Math.max(0.12, Math.min(o.half[0], o.half[2], 0.35));
  for (const box of collisionIndex(sim.aabbs).at(o.x, o.z)) {
    if (o.y > box.height || box.kind === 'water') continue;
    const w = (box.maxX - box.minX) / 2 + r,
      l = (box.maxZ - box.minZ) / 2 + r,
      c = Math.cos(box.yaw ?? 0),
      s = Math.sin(box.yaw ?? 0),
      dx = o.x - (box.minX + box.maxX) / 2,
      dz = o.z - (box.minZ + box.maxZ) / 2,
      u = dx * c - dz * s,
      q = dx * s + dz * c;
    if (Math.abs(u) >= w || Math.abs(q) >= l) continue;
    const side = w - Math.abs(u) < l - Math.abs(q),
      nu = side ? Math.sign(u) || 1 : 0,
      nq = side ? 0 : Math.sign(q) || 1,
      out = side ? w - Math.abs(u) : l - Math.abs(q),
      nx = nu * c + nq * s,
      nz = -nu * s + nq * c;
    o.x += nx * out;
    o.z += nz * out;
    const vn = o.vx * nx + o.vz * nz;
    if (vn < 0) {
      o.vx -= nx * vn * 1.35;
      o.vz -= nz * vn * 1.35;
      o.wy += vn * 0.4 * (serial % 2 ? 1 : -1);
      o.knock = Math.max(o.knock, -vn);
    }
  }
}
function touchCars(sim: WorldSimState, o: Loose) {
  for (const v of sim.vehicles) {
    if (Math.abs(v.x - o.x) > 6.5 || Math.abs(v.z - o.z) > 6.5) continue;
    const b = anatomyOf(v.specId),
      s = Math.sin(v.yaw),
      c = Math.cos(v.yaw),
      dx = o.x - v.x,
      dz = o.z - v.z,
      x = dx * c - dz * s,
      z = dx * s + dz * c,
      w = b.W + 0.08,
      l = b.L + 0.08;
    // A flat piece passes under the car. What stands higher than the sill is pushed.
    if (Math.abs(x) > w || Math.abs(z) > l || o.y > v.y + b.H || o.y + o.half[1] < v.y + b.sill * 0.9) continue;
    if (o.car === v.id && o.age < 0.5) continue;
    const speed = Math.hypot(v.vx, v.vz);
    if (o.asleep && speed < 0.4) continue;
    const side = w - Math.abs(x) < l - Math.abs(z),
      nx = side ? Math.sign(x) * c : Math.sign(z) * s,
      nz = side ? -Math.sign(x) * s : Math.sign(z) * c,
      out = side ? w - Math.abs(x) : l - Math.abs(z);
    o.x += nx * out;
    o.z += nz * out;
    const into = (o.vx - v.vx) * nx + (o.vz - v.vz) * nz;
    if (into < 0) {
      o.vx -= nx * into * 1.25;
      o.vz -= nz * into * 1.25;
      o.vy = Math.max(o.vy, Math.min(3, -into * 0.12));
      o.wx += nz * into * 0.5;
      o.wz -= nx * into * 0.5;
      o.knock = Math.max(o.knock, -into);
    }
    wake(o);
  }
}
const wake = (o: Loose) => {
  o.asleep = false;
  o.still = 0;
};
/** A blast throws everything around it. */
export function scatter(sim: WorldSimState, x: number, z: number, radius: number, power: number) {
  for (const o of sim.loose) {
    const d = Math.hypot(o.x - x, o.z - z);
    if (d > radius) continue;
    const k = (1 - d / radius) * power;
    o.vx += ((o.x - x) / Math.max(0.5, d)) * k;
    o.vz += ((o.z - z) / Math.max(0.5, d)) * k;
    o.vy += k * 0.8;
    o.wx += k * 0.7;
    o.wz -= k * 0.5;
    wake(o);
  }
}

export function stepLoose(sim: WorldSimState, dt: number) {
  if (!sim.loose.length) return;
  const p = sim.player,
    n = Math.max(1, Math.ceil(dt / 0.0125)),
    h = dt / n;
  for (const o of sim.loose) {
    o.age += dt;
    o.knock = 0;
    touchCars(sim, o);
    if (o.asleep) continue;
    const w = o.half[0],
      hh = o.half[1],
      d = o.half[2],
      // Sheets of metal sail a little.
      air = Math.exp(-h * (o.wheel ? 0.08 : 0.12 + (0.5 * Math.max(w * hh, hh * d, w * d) * 4) / o.mass));
    for (let i = 0; i < n; i++) {
      o.vy -= GRAVITY * h;
      o.vx *= air;
      o.vz *= air;
      o.x += o.vx * h;
      o.y += o.vy * h;
      o.z += o.vz * h;
      const spin = Math.hypot(o.wx, o.wy, o.wz),
        most = 42;
      if (spin > most) {
        o.wx *= most / spin;
        o.wy *= most / spin;
        o.wz *= most / spin;
      }
      const q = o.q,
        a = q[0],
        b = q[1],
        c = q[2],
        e = q[3],
        k = h / 2;
      q[0] = a + k * (o.wx * e + o.wy * c - o.wz * b);
      q[1] = b + k * (o.wy * e + o.wz * a - o.wx * c);
      q[2] = c + k * (o.wz * e + o.wx * b - o.wy * a);
      q[3] = e - k * (o.wx * a + o.wy * b + o.wz * c);
      const l = Math.sqrt(q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3]);
      for (let j = 0; j < 4; j++) q[j] /= l;
      let down = false;
      // High up in the air there is nothing to touch.
      if (o.y > 1.8 && o.vy > -20) continue;
      for (let pass = 0; pass < 3; pass++) down = touchGround(o, pass === 0, pass === 0 && (i === 0 || o.y > 1.4)) || down;
      if (down) {
        const rub = Math.exp(-h * (o.wheel ? 0.35 : 2.6));
        o.wx *= rub;
        o.wy *= Math.exp(-h * 2.6);
        o.wz *= rub;
        // The rubber of a wheel that rolls loses little. Anything else is held back.
        if (!o.wheel) {
          o.vx *= Math.exp(-h * 0.8);
          o.vz *= Math.exp(-h * 0.8);
        }
      }
    }
    if (Math.hypot(o.vx, o.vz) > 0.3) touchWalls(sim, o);
    const slow = Math.hypot(o.vx, o.vy, o.vz) < 0.24 && Math.hypot(o.wx, o.wy, o.wz) < 0.5;
    o.still = slow ? o.still + dt : 0;
    if (o.still > 0.6 || o.age > 30) {
      o.asleep = true;
      o.vx = o.vy = o.vz = o.wx = o.wy = o.wz = 0;
    }
  }
  // Swept away once nobody is there to see it.
  for (let i = sim.loose.length - 1; i >= 0; i--) {
    const o = sim.loose[i],
      far = Math.hypot(o.x - p.x, o.z - p.z);
    if (o.y > -3 && far < 190 && (o.age < 75 || far < 40) && o.age < 420) continue;
    sim.loose.splice(i, 1);
  }
}
/** Paint on a loose part, as on the vehicle it came from. */
export const paintOf = (o: Pick<Loose, 'paint' | 'spec' | 'division'>) => o.paint ?? vehicleSpec({ specId: o.spec, division: o.division }).primaryColor;
