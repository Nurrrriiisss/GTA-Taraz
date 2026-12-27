import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { TALAS_RIVER_BRIDGES, TALAS_RIVER_HALF_WIDTH, TALAS_RIVER_POINTS } from '../tarazMapData';

export const WATER_LEVEL = -0.14;
const EDGE = TALAS_RIVER_HALF_WIDTH + 1.6;
/** Rows of the map that a street or the railway crosses. The stone banks stop there. */
const gaps: [number, number][] = [
  ...TALAS_RIVER_BRIDGES.map((br): [number, number] => {
    const mid = (br.z1 + br.z2) / 2,
      pad = br.width * 0.68 + Math.abs(br.z2 - br.z1) / 2 + 3;
    return [mid - pad, mid + pad];
  }),
  // The TurkSib railway bridge.
  [-405, -375],
];

/** Bends of the river that are drawn together: few for the water, because its mirror costs a lot when it is in sight. */
const REACH = 3,
  PIECE = 12;
/** Water that knows which way it flows, and the stone banks beside it, a few hundred metres apiece. */
export function buildRiver(water: T.Material, bank: T.Material) {
  const points = TALAS_RIVER_POINTS,
    columns = [-1, -0.55, 0, 0.55, 1];
  const along = points.map((_, i) => {
    const a = points[Math.max(0, i - 1)],
      b = points[Math.min(points.length - 1, i + 1)],
      len = Math.hypot(b.x - a.x, b.z - a.z);
    return [(b.x - a.x) / len, (b.z - a.z) / len];
  });
  const travelled = [0];
  for (let i = 1; i < points.length; i++)
    travelled.push(travelled[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z));
  const pieces: T.Mesh[] = [],
    walls: T.Mesh[] = [];
  for (let from = 0; from < points.length - 1; from += REACH) {
    const to = Math.min(points.length - 1, from + REACH),
      pos: number[] = [],
      flow: number[] = [],
      dir: number[] = [],
      index: number[] = [];
    for (let i = from; i <= to; i++)
      for (const k of columns) {
        pos.push(points[i].x + k * EDGE, WATER_LEVEL, points[i].z);
        flow.push((k * EDGE) / TALAS_RIVER_HALF_WIDTH, travelled[i]);
        dir.push(...along[i]);
      }
    for (let row = 0; row < to - from; row++)
      for (let c = 0; c < columns.length - 1; c++) {
        const a = row * columns.length + c,
          b = a + columns.length;
        index.push(a, b, a + 1, a + 1, b, b + 1);
      }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(Array(pos.length / 3).fill([0, 1, 0]).flat(), 3));
    g.setAttribute('flow', new T.Float32BufferAttribute(flow, 2));
    g.setAttribute('along', new T.Float32BufferAttribute(dir, 2));
    g.setIndex(index);
    g.computeBoundingSphere();
    const mesh = new T.Mesh(g, water);
    mesh.name = 'River';
    // After everything that may hide it, see glimpse.ts.
    mesh.renderOrder = 70;
    mesh.receiveShadow = true;
    pieces.push(mesh);
  }
  const boxes: T.BufferGeometry[][] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i],
      b = points[i + 1],
      dx = b.x - a.x,
      dz = b.z - a.z,
      len = Math.hypot(dx, dz);
    let open: [number, number][] = [[0, 1]];
    for (const [z0, z1] of gaps) {
      const clamp = (z: number) => Math.max(0, Math.min(1, (z - a.z) / Math.max(0.001, dz)));
      const t0 = clamp(z0),
        t1 = clamp(z1);
      open = open.flatMap(([s, e]): [number, number][] =>
        t1 <= s || t0 >= e ? [[s, e]] : [...(t0 > s ? [[s, t0]] : []), ...(t1 < e ? [[t1, e]] : [])] as [number, number][]
      );
    }
    for (const [t0, t1] of open) {
      if (len * (t1 - t0) < 2) continue;
      const mid = (t0 + t1) / 2;
      for (const side of [-1, 1])
        (boxes[Math.floor(i / PIECE)] ??= []).push(
          new T.BoxGeometry(2.4, 0.95, len * (t1 - t0) + 1.5)
            .rotateY(Math.atan2(dx, dz))
            .translate(a.x + dx * mid + side * (TALAS_RIVER_HALF_WIDTH + 1), -0.16, a.z + dz * mid)
        );
    }
  }
  for (const list of boxes) {
    if (!list) continue;
    const mesh = new T.Mesh(mergeGeometries(list)!, bank);
    list.forEach((g) => g.dispose());
    mesh.geometry.computeBoundingSphere();
    mesh.name = 'Bank';
    mesh.castShadow = mesh.receiveShadow = true;
    walls.push(mesh);
  }
  return { water: pieces, banks: walls };
}
