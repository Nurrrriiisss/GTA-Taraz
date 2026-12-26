import * as T from 'three';
import { layTrack } from '../cityScene';
import { buildExpress } from '../express';
import { enamel, Forge } from '../forge';
import type { Stage } from '../render/stage';

// The film lot: a straight piece of railway on the open steppe, north of the city and beyond
// its horizon. The line runs along x and the train drives towards -x, as in Taraz.
export const LOT = { x: 0, z: -9000 } as const;
/** Height of the rails above the ground. */
export const RAIL = 0.21;

/** Stable variations, so scrubbing through the film never changes a set. */
export const rand = (i: number) => {
  const s = Math.sin(173.4 * i + 19.18) * 92837.639;
  return s - Math.floor(s);
};
export const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
/** 0 to 1 between two moments, with a soft start and end. */
export const ease = (v: number, a = 0, b = 1) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const item = new T.Object3D();
/** Many copies of one shape. `spots` are x, y, z, turn and scale. */
export function copies(
  geometry: T.BufferGeometry,
  material: T.Material,
  spots: (readonly [x: number, y: number, z: number, yaw?: number, scale?: number])[],
  shadow = true
) {
  const m = new T.InstancedMesh(geometry, material, spots.length);
  spots.forEach(([x, y, z, yaw = 0, scale = 1], i) => {
    item.position.set(x, y, z);
    item.rotation.set(0, yaw, 0);
    item.scale.setScalar(scale);
    item.updateMatrix();
    m.setMatrixAt(i, item.matrix);
  });
  m.castShadow = m.receiveShadow = shadow;
  m.computeBoundingSphere();
  return m;
}

/** The set everything on the steppe is built from. */
export function steppe(stage: Stage) {
  const root = new T.Group();
  const ground = new T.Mesh(new T.PlaneGeometry(7600, 7600).rotateX(-Math.PI / 2), stage.surfaces.ground);
  ground.position.y = -0.06;
  ground.receiveShadow = true;
  ground.renderOrder = 60;
  const { line, ties } = layTrack(
    // In pieces: a rail of two kilometres would be too long for exact depth. The spare track
    // of layTrack() lies on the left of its direction.
    Array.from({ length: 21 }, (_, i) => ({ x: 900 - i * 90, z: 0 })),
    stage.surfaces
  );
  root.add(ground, ...line, ties);
  return root;
}

/** Wooden telegraph poles with their wires, `gap` metres apart. */
export function telegraph(from: number, to: number, z: number, gap = 46) {
  const root = new T.Group(),
    f = new Forge(),
    spots: [number, number, number][] = [];
  f.ink(0x4d3a2a, 0.9).rod([0, 0, 0], [0, 7.4, 0], 0.15, 0.1, 8);
  f.rod([0, 0, 0.9], [0, 2.6, 0.1], 0.1, 0.08, 6);
  for (const y of [6.5, 7]) {
    f.ink(0x4d3a2a, 0.9).box(0, y, 0, 0.1, 0.12, 1.9);
    for (const s of [-0.8, -0.4, 0.4, 0.8]) f.ink(0xd8e2dc, 0.2).drum(0, y + 0.13, s, 0.05, 0.13, 'y', 8, 0.035);
  }
  for (let x = from; x <= to; x += gap) spots.push([x, 0, z]);
  const poles = copies(f.geometry(), enamel(), spots);
  const wire: number[] = [],
    steps = 8;
  for (let i = 0; i < spots.length - 1; i++)
    for (const y of [6.7, 7.2])
      for (const s of [-0.8, -0.4, 0.4, 0.8])
        for (let k = 0; k < steps; k++)
          for (const u of [k / steps, (k + 1) / steps])
            wire.push(spots[i][0] + gap * u, y - 3.2 * u * (1 - u), z + s);
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(wire, 3));
  root.add(poles, new T.LineSegments(g, new T.LineBasicMaterial({ color: 0x15171c })));
  return root;
}

/** Felt yurts with a woven band, a red door and an open crown. */
export function yurts(spots: [x: number, z: number, yaw: number, scale: number][]) {
  const f = new Forge(),
    felt = 0xe8dfcc,
    red = 0x9c2f22;
  f.ink(felt, 0.95).lathe(0, 0, 0, [
    [3.02, 0],
    [3.1, 0.9],
    [3.02, 1.75],
    [2.86, 1.9],
    [2.2, 2.62],
    [1.35, 3.2],
    [0.72, 3.46],
  ], 28);
  f.ink(red, 0.9).lathe(0, 0, 0, [
    [3.13, 1.42],
    [3.13, 1.7],
  ], 28);
  f.ink(0xc89a3f, 0.9).lathe(0, 0, 0, [
    [3.15, 1.52],
    [3.15, 1.6],
  ], 28);
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    f.ink(red, 0.9).limb(
      [
        [Math.cos(a) * 2.93, 1.88, Math.sin(a) * 2.93, 0.05, 0.03],
        [Math.cos(a) * 2.24, 2.65, Math.sin(a) * 2.24, 0.05, 0.03],
        [Math.cos(a) * 0.76, 3.49, Math.sin(a) * 0.76, 0.05, 0.03],
      ],
      4
    );
  }
  f.ink(0x6b3f22, 0.8).drum(0, 3.52, 0, 0.74, 0.12, 'y', 20);
  f.ink(0x251a12, 0.9).drum(0, 3.59, 0, 0.62, 0.02, 'y', 20);
  f.ink(0x7a2a1c, 0.7).box(0, 0.86, 3.06, 1.04, 1.72, 0.16);
  f.ink(0xc89a3f, 0.7).box(0, 0.86, 3.15, 0.74, 1.4, 0.03);
  f.ink(0x7a2a1c, 0.7).box(0, 0.86, 3.17, 0.05, 1.42, 0.03);
  return copies(
    f.geometry(),
    enamel(),
    spots.map(([x, z, yaw, scale]) => [x, -0.05, z, yaw, scale] as const)
  );
}

/** Rolling hills from a height function, in the colours of the steppe. */
export function hills(
  stage: Stage,
  height: (x: number, z: number) => number,
  [x0, x1, z0, z1]: [number, number, number, number],
  columns: number,
  rows: number
) {
  const g = new T.PlaneGeometry(x1 - x0, z1 - z0, columns, rows)
    .rotateX(-Math.PI / 2)
    .translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, height(p.getX(i), p.getZ(i)));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  const m = new T.Mesh(g, stage.surfaces.ground);
  m.castShadow = m.receiveShadow = true;
  return m;
}

/** The express on the lot. `head` is the x of the middle of coach 02. */
export class FilmTrain {
  readonly root = buildExpress(true);
  private door = this.root.getObjectByName('platform-door')!;
  place(head: number, y = RAIL, z = 0) {
    this.root.position.set(head - 2.1, y, z);
  }
  /** 0 shut, 1 open. */
  open(k: number) {
    this.door.position.x = -1.52 * k;
  }
}
