import type { PerspectiveCamera } from 'three';
import { Spring } from '../motion/settle';

// What a blast and a shot do to the camera. A blast is felt by distance: right beside it the picture
// jumps, at sixty metres it only trembles. The movement is a function of the time since the blast, so
// it is the same at any frame rate, and all of it together never exceeds a fixed angle.

interface Shock {
  born: number;
  power: number;
  life: number;
  /** Direction of the push, away from the blast. */
  dx: number;
  dz: number;
  seed: number;
}
/** Radians and metres that are never exceeded. */
const MOST = 0.036,
  MOST_SHIFT = 0.22;

/** How strongly a blast of a size (1 is a car) is felt at a distance in metres, 0 to 1. */
export function felt(size: number, distance: number) {
  const near = distance / (9 + 5 * size);
  return Math.min(1, (0.95 * size ** 0.6) / (1 + near * near * 1.3)) * Math.max(0, 1 - distance / (130 * size ** 0.5));
}

export class Shake {
  private shocks: Shock[] = [];
  private pitch = new Spring(0, 0.055);
  private yaw = new Spring(0, 0.06);
  private back = new Spring(0, 0.05);
  /** A blast at (x, z) of a size, seen from (px, pz). */
  blast(now: number, size: number, x: number, z: number, px: number, pz: number) {
    const dx = px - x,
      dz = pz - z,
      d = Math.hypot(dx, dz),
      power = felt(size, d);
    if (power < 0.02) return;
    this.shocks.push({ born: now, power, life: 0.45 + 0.5 * power, dx: dx / (d || 1), dz: dz / (d || 1), seed: Math.random() * 100 });
    if (this.shocks.length > 6) this.shocks.shift();
  }
  /** One shot: up and a little aside, in radians, and back by some millimetres. */
  kick(up: number, side: number, back: number) {
    // A spring that rests is pushed and comes back on its own.
    this.pitch.v += up * 26;
    this.yaw.v += side * 26;
    this.back.v += back * 30;
  }
  get quiet() {
    return !this.shocks.length && Math.abs(this.pitch.x) + Math.abs(this.yaw.x) + Math.abs(this.back.x) < 1e-5;
  }
  /** Lay it over a camera that has been placed already. `ease` below 1 calms it, for sights. */
  apply(camera: PerspectiveCamera, now: number, dt: number, ease = 1) {
    const up = Math.min(MOST, this.pitch.to(0, dt)),
      side = this.yaw.to(0, dt),
      back = this.back.to(0, dt);
    let x = up,
      y = side,
      z = side * 0.5,
      shift = 0,
      sx = 0,
      sz = 0;
    this.shocks = this.shocks.filter((s) => now - s.born < s.life);
    for (const s of this.shocks) {
      const t = now - s.born,
        k = s.power ** 1.4 * (1 - t / s.life) ** 2 * 0.034 * ease,
        w = (a: number, b: number) => 0.62 * Math.sin(t * a + s.seed) + 0.38 * Math.sin(t * b + s.seed * 1.7);
      x += k * w(61, 97);
      y += k * 0.8 * w(53, 89);
      z += k * 0.9 * w(47, 79);
      // The pressure wave pushes once and lets go.
      const push = s.power * Math.exp(-t * 9) * Math.sin(Math.min(1, t * 22) * 1.571) * 0.2 * ease;
      sx += s.dx * push;
      sz += s.dz * push;
      shift += push * 0.25;
    }
    const cap = (v: number, m: number) => Math.max(-m, Math.min(m, v));
    // Around the axes of the camera itself, whichever way it looks.
    camera.rotateX(cap(x, MOST));
    camera.rotateY(cap(y, MOST));
    camera.rotateZ(cap(z, MOST));
    camera.position.x += cap(sx, MOST_SHIFT);
    camera.position.z += cap(sz, MOST_SHIFT);
    camera.position.y += cap(shift, MOST_SHIFT);
    if (back) camera.translateZ(cap(back, 0.06));
  }
  clear() {
    this.shocks.length = 0;
    this.pitch.set(0);
    this.yaw.set(0);
    this.back.set(0);
  }
}
