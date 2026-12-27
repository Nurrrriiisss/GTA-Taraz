import type { Weather } from '../weather';

// The wind that carries smoke, dust and embers. It has a direction that wanders slowly and gusts
// that come and go. Particles take the wind of the moment they are born in.
const WIND: Record<Weather['kind'], [x: number, z: number, gust: number]> = {
  clear: [1.1, 0.7, 0.5],
  rain: [2.6, 1.3, 0.45],
  snow: [1.4, 0.7, 0.5],
  fog: [0.25, 0.15, 0.3],
  dust: [8.5, 3.6, 0.35],
};
export class Wind {
  x = 1;
  z = 0.6;
  /** 0 calm, 1 a gust. */
  gust = 0;
  update(now: number, w: Weather) {
    const [cx, cz] = WIND.clear,
      [wx, wz, rough] = WIND[w.kind],
      k = w.kind === 'clear' ? 0 : w.amount,
      turn = Math.sin(now * 0.037) * 0.7 + Math.sin(now * 0.0113 + 2) * 0.6,
      swell = Math.sin(now * 0.41) * 0.5 + Math.sin(now * 0.93 + 1.3) * 0.3 + Math.sin(now * 0.17 + 4) * 0.2;
    this.gust = Math.max(0, swell);
    const c = Math.cos(turn),
      s = Math.sin(turn),
      x = cx + (wx - cx) * k,
      z = cz + (wz - cz) * k,
      blow = 1 + swell * rough;
    this.x = (x * c - z * s) * blow;
    this.z = (x * s + z * c) * blow;
  }
}
