import type { Color, Vector4 } from 'three';
import type { Eye } from './pool';

// Light of blasts, shots, backfires and burning cars. The city has thousands of surfaces, so only a
// few lamps can shine at once. Every frame the ones that matter most to the picture are chosen.

interface Lamp {
  x: number;
  y: number;
  z: number;
  /** Metres until its light has faded to nothing. */
  reach: number;
  r: number;
  g: number;
  b: number;
  born: number;
  /** Seconds, or 0 for a lamp that is lit anew every frame. */
  life: number;
  weight: number;
}
const LIMIT = 48;
export class Lamps {
  private all: Lamp[] = Array.from({ length: LIMIT }, () => ({ x: 0, y: 0, z: 0, reach: 0, r: 0, g: 0, b: 0, born: 0, life: 0, weight: 0 }));
  private n = 0;
  private chosen: Lamp[] = [];

  /** A flash that dies away within `life` seconds. Colours are colour times power. */
  flash(now: number, x: number, y: number, z: number, reach: number, r: number, g: number, b: number, life: number) {
    this.put(x, y, z, reach, r, g, b, now, life);
  }
  /** A flame. Call it again every frame, it flickers on its own. */
  burn(now: number, x: number, y: number, z: number, reach: number, r: number, g: number, b: number, seed: number) {
    const t = now * 9 + seed * 40,
      f = 0.82 + 0.13 * Math.sin(t) + 0.09 * Math.sin(t * 2.37 + 1) + 0.07 * Math.sin(t * 5.1 + 2);
    this.put(x, y + 0.15 * Math.sin(t * 0.7), z, reach, r * f, g * f * (0.94 + 0.06 * f), b * f, now, 0);
  }
  private put(x: number, y: number, z: number, reach: number, r: number, g: number, b: number, born: number, life: number) {
    if (this.n === LIMIT) return;
    Object.assign(this.all[this.n++], { x, y, z, reach, r, g, b, born, life });
  }
  /**
   * Write the brightest ones into the uniforms, starting at `from`. Returns how many are lit then.
   * Lamps that are over, and flames that are not renewed, are forgotten.
   */
  shine(now: number, eye: Eye, limit: number, at: Vector4[], color: Color[], from: number) {
    this.chosen.length = 0;
    let kept = 0;
    for (let i = 0; i < this.n; i++) {
      const l = this.all[i],
        age = now - l.born,
        left = l.life ? 1 - age / l.life : 1;
      if (left > 0 && age >= 0) {
        const fade = l.life ? left * left : 1,
          far = eye.distance(l.x, l.y, l.z);
        l.weight = eye.sees(l.x, l.y, l.z, l.reach) ? ((l.r + l.g + l.b) * fade * Math.min(1, l.reach / 12)) / (4 + far * far * 0.12) : 0;
        if (l.weight > 0) this.chosen.push(l);
      }
      if (l.life && left > 0) {
        // Keep it: swap the places, so the objects are used again.
        this.all[i] = this.all[kept];
        this.all[kept++] = l;
      }
    }
    this.chosen.sort((a, b) => b.weight - a.weight);
    const count = Math.min(limit, this.chosen.length, at.length - from);
    for (let i = 0; i < count; i++) {
      const l = this.chosen[i],
        left = l.life ? 1 - (now - l.born) / l.life : 1,
        fade = l.life ? left * left : 1;
      at[from + i].set(l.x, l.y, l.z, l.reach);
      color[from + i].setRGB(l.r * fade, l.g * fade, l.b * fade);
    }
    this.n = kept;
    return from + count;
  }
  clear() {
    this.n = 0;
  }
}
