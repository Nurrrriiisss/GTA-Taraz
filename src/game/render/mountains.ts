import * as T from 'three';

// The Kyrgyz Alatau as seen from the city. A small height field is walked once along every
// bearing, from the foothills to the main range, and stored as a panorama. The sky shader
// lights it with the real position of the sun, so it costs one texture read per frame.
export const PANORAMA = { columns: 2048, rows: 208, top: 0.22 };
function grid(cells: number, depth: number, seed: number) {
  const data = new Float32Array(cells * depth);
  for (let i = 0; i < data.length; i++) data[i] = (seed = (seed * 16807) % 2147483647) / 2147483647;
  return (x: number, y: number) => {
    const i = Math.floor(x),
      j = Math.floor(y),
      u = x - i,
      v = y - j;
    const s = u * u * (3 - 2 * u),
      t = v * v * (3 - 2 * v);
    const a = (i % cells) + (j % depth) * cells,
      b = ((i + 1) % cells) + (j % depth) * cells;
    const c = (i % cells) + ((j + 1) % depth) * cells,
      d = ((i + 1) % cells) + ((j + 1) % depth) * cells;
    const low = data[a] + (data[b] - data[a]) * s;
    return low + (data[c] + (data[d] - data[c]) * s - low) * t;
  };
}
/** Ground height in kilometres. `turn` runs once around the horizon from 0 to 1, 0.5 is south. */
export function heightField() {
  const layers = [22, 44, 88, 176, 352].map((n, i) => ({ n, at: grid(n, 64, 91 + i * 17) }));
  return (turn: number, km: number) => {
    const away = Math.min(Math.abs(turn - 0.5), 0.5) * 2;
    const south = 1 - T.MathUtils.smoothstep(away, 0.22, 0.86);
    const wall = T.MathUtils.smoothstep(km, 13, 27);
    let sum = 0,
      weight = 1,
      amp = 0.55;
    for (const { n, at } of layers) {
      // Ridged noise: sharp crests, wide valleys, and detail only where the ground is already high.
      const r = 1 - Math.abs(at(turn * n, (km * n) / 150) * 2 - 1);
      const v = r * r * weight;
      sum += v * amp;
      weight = Math.min(1, v * 1.9);
      amp *= 0.5;
    }
    return sum * (0.55 + wall * (0.7 + 4.2 * south)) * T.MathUtils.smoothstep(km, 7, 11);
  };
}
/**
 * `view`: R slope along the horizon, G slope towards the city, B snow, A distance.
 * `crest`: height of the skyline for each bearing, so its outline stays smooth at any size.
 */
export function paintRange() {
  const { columns, rows, top } = PANORAMA,
    data = new Uint8Array(columns * rows * 4),
    crest = new Uint16Array(columns),
    h = heightField();
  const byte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let x = 0; x < columns; x++) {
    const turn = (x + 0.5) / columns,
      step = 1.5 / columns;
    let seen = 0,
      skyline = 0;
    for (let km = 8; km < 36 && seen < rows; km *= 1.011) {
      const y = h(turn, km);
      skyline = Math.max(skyline, y / km);
      const row = Math.min(rows, Math.ceil((y / km / top) * rows));
      if (row <= seen) continue;
      const across = (h((turn + step) % 1, km) - h((turn - step + 1) % 1, km)) / (step * 2 * 6.283 * km),
        towards = (h(turn, km + 0.12) - h(turn, km - 0.12)) / 0.24;
      // Snow lies above the line, lower on gentle slopes and not at all on cliffs.
      const steep = Math.hypot(across, towards);
      const snow = T.MathUtils.smoothstep(y + (0.75 - steep) * 0.55, 1.75, 2.25);
      for (; seen < row; seen++) {
        const i = (seen * columns + x) * 4;
        data[i] = byte(0.5 + across * 0.25);
        data[i + 1] = byte(0.5 + towards * 0.25);
        data[i + 2] = byte(snow);
        data[i + 3] = byte(0.2 + (0.8 * (km - 8)) / 28);
      }
    }
    crest[x] = T.DataUtils.toHalfFloat(skyline);
    // Carry the crest into the sky above it, so filtering leaves no outline.
    for (; seen < rows; seen++) {
      const i = (seen * columns + x) * 4;
      for (let k = 0; k < 4; k++) data[i + k] = seen ? data[i - columns * 4 + k] : 128;
    }
  }
  const maps = {
    view: new T.DataTexture(data, columns, rows),
    crest: new T.DataTexture(crest, columns, 1, T.RedFormat, T.HalfFloatType),
  };
  for (const map of Object.values(maps)) {
    map.wrapS = T.RepeatWrapping;
    map.magFilter = map.minFilter = T.LinearFilter;
    map.needsUpdate = true;
  }
  return maps;
}
