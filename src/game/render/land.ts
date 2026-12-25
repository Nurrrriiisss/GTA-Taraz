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

// One map of the whole city, painted once at start from the street data.
// R paved, G greenery, B light of the street lamps, A free ground (0 under buildings).
export const LAND = { x: -2100, z: -2740, w: 5520, d: 3780 };
const W = 2048,
  H = Math.round((W * LAND.d) / LAND.w),
  K = W / LAND.w;

export const landTexture = new T.DataTexture(new Uint8Array([255, 0, 0, 255]), 1, 1);
landTexture.magFilter = T.LinearFilter;
landTexture.minFilter = T.LinearFilter;
// Lit materials share this one texture instead of cloning it. See atmosphere.ts.
landTexture.clone = () => landTexture as never;

function layer(paint: (c: CanvasRenderingContext2D) => void) {
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const c = cv.getContext('2d', { willReadFrequently: true })!;
  c.fillStyle = '#000';
  c.fillRect(0, 0, W, H);
  c.setTransform(K, 0, 0, K, -LAND.x * K, -LAND.z * K);
  paint(c);
  return c.getImageData(0, 0, W, H).data;
}
/** A soft round stamp, `level` at the centre. */
function stamp(level: number) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 32;
  const c = cv.getContext('2d')!,
    g = c.createRadialGradient(16, 16, 0, 16, 16, 16);
  for (let i = 0; i <= 8; i++) g.addColorStop(i / 8, `rgba(255,255,255,${level * (1 - i / 8) ** 1.7})`);
  c.fillStyle = g;
  c.fillRect(0, 0, 32, 32);
  return cv;
}
const grey = (v: number) => `rgb(${v},${v},${v})`;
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
function streets(c: CanvasRenderingContext2D, margin: number, shade: string) {
  c.strokeStyle = shade;
  c.lineCap = 'round';
  for (const r of TARAZ_ROADS) {
    c.lineWidth = r.width + margin * 2;
    c.beginPath();
    c.moveTo(r.x1, r.z1);
    c.lineTo(r.x2, r.z2);
    c.stroke();
  }
}

export function bakeLand() {
  const tall = TARAZ_BUILDINGS.filter((b) => b.h >= 9);
  const paved = layer((c) => {
    streets(c, 6.5, grey(110));
    streets(c, 3.6, grey(255));
    c.fillStyle = grey(120);
    for (const b of tall) box(c, b.x, b.z, b.w + 13, b.d + 13, b.yaw);
    c.fillStyle = grey(255);
    for (const b of tall) box(c, b.x, b.z, b.w + 5, b.d + 5, b.yaw);
    for (const s of LANDMARKS) {
      const k = Math.cos(s.yaw),
        n = Math.sin(s.yaw);
      for (const [u, v, w, d] of s.open) box(c, s.x + u * k + v * n, s.z - u * n + v * k, w + 10, d + 10, s.yaw);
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
      c.fillStyle = g.kind === 'park' ? grey(0) : grey(255);
      outline(c, g.edge);
    }
  });
  const green = layer((c) => {
    c.fillStyle = grey(96);
    c.fillRect(LAND.x, LAND.z, LAND.w, LAND.d);
    c.globalCompositeOperation = 'lighter';
    const yard = stamp(0.34),
      shade = stamp(0.5);
    for (const b of TARAZ_BUILDINGS) {
      const r = Math.max(b.w, b.d) * 0.5 + (b.h < 9 ? 11 : 17);
      c.drawImage(yard, b.x - r, b.z - r, r * 2, r * 2);
    }
    for (const [x, z] of TARAZ_TREES) c.drawImage(shade, x - 10, z - 10, 20, 20);
    c.globalCompositeOperation = 'source-over';
    c.fillStyle = grey(255);
    for (const g of GROUNDS) if (g.kind === 'park') outline(c, g.edge);
    for (const [x, z, w, d] of TARAZ_COURTYARDS) box(c, x, z, w, d);
  });
  const lamps = layer((c) => {
    c.globalCompositeOperation = 'lighter';
    const pool = stamp(0.95);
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
  const free = layer((c) => {
    c.fillStyle = grey(255);
    c.fillRect(LAND.x, LAND.z, LAND.w, LAND.d);
    for (const [grow, v] of [
      [4.5, 205],
      [2.5, 130],
      [0.4, 0],
    ]) {
      c.fillStyle = grey(v);
      for (const b of TARAZ_BUILDINGS) box(c, b.x, b.z, b.w + grow, b.d + grow, b.yaw);
    }
  });
  const data = new Uint8Array(W * H * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = paved[i];
    data[i + 1] = green[i];
    data[i + 2] = lamps[i];
    data[i + 3] = free[i];
  }
  landTexture.dispose();
  landTexture.image = { data, width: W, height: H };
  landTexture.needsUpdate = true;
}
