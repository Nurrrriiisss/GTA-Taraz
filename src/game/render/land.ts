import * as T from 'three';
import { GROUNDS, LANDMARKS } from '../landmarks';
import {
  TARAZ_BUILDINGS,
  TARAZ_COURTYARDS,
  TARAZ_ROADS,
  TARAZ_STREETLIGHTS,
  TARAZ_TREES,
  TARAZ_URBAN_PROPS,
  stationPoint,
} from '../tarazMapData';

// Two maps of the whole city, painted once at start from the street data.
// Land:  R paved, G greenery, B light of the street lamps.
// Plan:  R height of the roofs (255 is 40 m), G asphalt, B houses and the narrow strip around them.
export const LAND = { x: -2100, z: -2740, w: 5520, d: 3780 };
const W = 2048,
  H = Math.round((W * LAND.d) / LAND.w),
  K = W / LAND.w;

const chart = () => {
  const map = new T.Texture();
  map.flipY = false;
  map.magFilter = T.LinearFilter;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 4;
  return map;
};
export const landTexture = chart();
export const planTexture = chart();

function sheet(paint: (c: CanvasRenderingContext2D) => void) {
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const c = cv.getContext('2d', { alpha: false })!;
  c.fillStyle = '#000';
  c.fillRect(0, 0, W, H);
  c.setTransform(K, 0, 0, K, -LAND.x * K, -LAND.z * K);
  paint(c);
  return cv;
}
type Channel = 0 | 1 | 2;
const ink = (channel: Channel, v: number) =>
  `rgb(${[0, 1, 2].map((i) => (i === channel ? Math.round(v) : 0)).join()})`;
/** A soft round stamp in one channel, `level` at the centre. */
function stamp(channel: Channel, level: number) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 32;
  const c = cv.getContext('2d')!,
    g = c.createRadialGradient(16, 16, 0, 16, 16, 16);
  for (let i = 0; i <= 8; i++) g.addColorStop(i / 8, ink(channel, 255 * level * (1 - i / 8) ** 1.7));
  c.fillStyle = g;
  c.beginPath();
  c.arc(16, 16, 16, 0, Math.PI * 2);
  c.fill();
  return cv;
}
function box(c: CanvasRenderingContext2D, x: number, z: number, w: number, d: number, yaw = 0) {
  const s = Math.sin(yaw),
    k = Math.cos(yaw);
  c.beginPath();
  for (const [u, v] of [
    [-w / 2, -d / 2],
    [w / 2, -d / 2],
    [w / 2, d / 2],
    [-w / 2, d / 2],
  ])
    c.lineTo(x + u * k + v * s, z - u * s + v * k);
  c.fill();
}
function outline(c: CanvasRenderingContext2D, edge: readonly (readonly number[])[]) {
  c.beginPath();
  for (const [x, z] of edge) c.lineTo(x, z);
  c.fill();
}
/** Streets of one width share a path, which draws several times faster than line by line. */
function streets(c: CanvasRenderingContext2D, margin: number, shade: string) {
  const widths = new Map<number, Path2D>();
  for (const r of TARAZ_ROADS) {
    let path = widths.get(r.width);
    if (!path) widths.set(r.width, (path = new Path2D()));
    path.moveTo(r.x1, r.z1);
    path.lineTo(r.x2, r.z2);
  }
  c.strokeStyle = shade;
  c.lineCap = 'round';
  for (const [width, path] of widths) {
    c.lineWidth = width + margin * 2;
    c.stroke(path);
  }
}

export function bakeLand() {
  const tall = TARAZ_BUILDINGS.filter((b) => b.h >= 9);
  landTexture.image = sheet((c) => {
    // Paving first, painted over itself. The other channels are then added on top.
    streets(c, 6.5, ink(0, 110));
    streets(c, 3.6, ink(0, 255));
    c.fillStyle = ink(0, 120);
    for (const b of tall) box(c, b.x, b.z, b.w + 13, b.d + 13, b.yaw);
    c.fillStyle = ink(0, 255);
    for (const b of tall) box(c, b.x, b.z, b.w + 5, b.d + 5, b.yaw);
    for (const s of LANDMARKS) {
      const k = Math.cos(s.yaw),
        n = Math.sin(s.yaw);
      for (const [u, v, w, d] of s.open)
        box(c, s.x + u * k + v * n, s.z - u * n + v * k, w + 10, d + 10, s.yaw);
    }
    // The station square and its platforms are stone from the street to the rails.
    const from = stationPoint(0, -30);
    c.beginPath();
    c.arc(from.x, from.z, 58, 0, Math.PI * 2);
    c.fill();
    for (const p of TARAZ_URBAN_PROPS) {
      c.beginPath();
      c.arc(p.x, p.z, 7, 0, Math.PI * 2);
      c.fill();
    }
    for (const g of GROUNDS) {
      c.fillStyle = ink(0, g.kind === 'park' ? 0 : 255);
      outline(c, g.edge);
    }
    c.globalCompositeOperation = 'lighter';
    c.fillStyle = ink(1, 96);
    c.fillRect(LAND.x, LAND.z, LAND.w, LAND.d);
    const yard = stamp(1, 0.34),
      shade = stamp(1, 0.5),
      pool = stamp(2, 0.95);
    for (const b of TARAZ_BUILDINGS) {
      const r = Math.max(b.w, b.d) * 0.5 + (b.h < 9 ? 11 : 17);
      c.drawImage(yard, b.x - r, b.z - r, r * 2, r * 2);
    }
    for (const [x, z] of TARAZ_TREES) c.drawImage(shade, x - 10, z - 10, 20, 20);
    c.fillStyle = ink(1, 255);
    for (const g of GROUNDS) if (g.kind === 'park') outline(c, g.edge);
    for (const [x, z, w, d] of TARAZ_COURTYARDS) box(c, x, z, w, d);
    for (const [x, z, a] of TARAZ_STREETLIGHTS) {
      const px = x + Math.sin(a) * 1.95,
        pz = z + Math.cos(a) * 1.95;
      c.drawImage(pool, px - 19, pz - 19, 38, 38);
    }
    // The globe lamps of station.ts.
    for (const u of [-30, -15, 15, 30]) {
      const p = stationPoint(u, -30.6);
      c.drawImage(pool, p.x - 17, p.z - 17, 34, 34);
    }
  });
  planTexture.image = sheet((c) => {
    for (const b of TARAZ_BUILDINGS) {
      c.fillStyle = ink(0, Math.min(255, (b.h / 40) * 255));
      box(c, b.x, b.z, b.w, b.d, b.yaw);
    }
    for (const s of LANDMARKS) {
      const k = Math.cos(s.yaw),
        n = Math.sin(s.yaw);
      for (const [u, v, w, d, h, turn] of s.solids) {
        c.fillStyle = ink(0, Math.min(255, (h / 40) * 255));
        box(c, s.x + u * k + v * n, s.z - u * n + v * k, w, d, s.yaw + (turn ?? 0));
      }
    }
    c.globalCompositeOperation = 'lighter';
    streets(c, 0, ink(1, 255));
    for (const [grow, v] of [
      [4.5, 50],
      [2.5, 75],
      [0.4, 255],
    ]) {
      c.fillStyle = ink(2, v);
      for (const b of TARAZ_BUILDINGS) box(c, b.x, b.z, b.w + grow, b.d + grow, b.yaw);
    }
  });
  landTexture.needsUpdate = planTexture.needsUpdate = true;
}
