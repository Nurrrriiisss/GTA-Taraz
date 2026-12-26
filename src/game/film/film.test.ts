import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as T from 'three';
import { buildExpress } from '../express';
import { Forge } from '../forge';
import { fuse } from '../render/fuse';
import { TARAZ_BUILDINGS, TARAZ_ROADS, doAABBsOverlap } from '../tarazMapData';
import { railDistance } from '../transit';
import { CHAT } from './cabin';
import { Horse } from './herd';
import { ENTRY, EXIT, LAMP_GAP, SIGN } from './places';
import { NIGHT, SUNRISE, TABLE, TUNNEL } from '../introTiming';

// Signs are painted on a canvas. A pen that writes nothing is enough here.
const pen = new Proxy({}, { get: (_, key) => (key === 'measureText' ? () => ({ width: 90 }) : () => {}), set: () => true });
globalThis.document ??= { createElement: () => ({ getContext: () => pen }) } as unknown as Document;

/** Share of the faces that look away from the middle. */
function outward(g: T.BufferGeometry) {
  const p = g.attributes.position,
    i = g.index!,
    [a, b, c] = [new T.Vector3(), new T.Vector3(), new T.Vector3()];
  let good = 0,
    all = 0;
  for (let k = 0; k < i.count; k += 3) {
    a.fromBufferAttribute(p, i.getX(k));
    b.fromBufferAttribute(p, i.getX(k + 1));
    c.fromBufferAttribute(p, i.getX(k + 2));
    const middle = a.clone().add(b).add(c),
      normal = b.sub(a).cross(c.sub(a));
    if (normal.lengthSq() < 1e-14) continue;
    all++;
    if (normal.dot(middle) > 0) good++;
  }
  return good / all;
}
const triangles = (root: T.Object3D) => {
  let n = 0,
    meshes = 0;
  root.traverse((o) => {
    if (!(o instanceof T.Mesh)) return;
    meshes++;
    const g = o.geometry as T.BufferGeometry;
    n += (g.index?.count ?? g.attributes.position.count) / 3;
    assert.ok(g.attributes.position.array.every(Number.isFinite), o.name);
  });
  return { n, meshes };
};

test('forged limbs, blocks and mirrored parts face outwards', () => {
  for (const d of [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0.2],
    [0.5, 0.5, 0.5],
  ]) {
    const f = new Forge();
    f.limb([-1, 0, 1].map((k) => [d[0] * k, d[1] * k, d[2] * k, 0.3, 0.2] as [number, number, number, number, number]));
    assert.equal(outward(f.geometry()), 1);
  }
  const f = new Forge();
  f.at(0, 0, 0, () => f.slab(0, 0, 0, 1, 1, 1, 0.1), 0, 0, 0, [-1, 1, 1]);
  const g = f.geometry();
  assert.equal(outward(g), 1);
  assert.equal(g.attributes.finish.count, g.attributes.position.count);
});
test('the express has five vehicles within the loading gauge and a cheap picture', () => {
  const train = buildExpress(true);
  assert.equal(train.children.length, 5);
  assert.ok(train.children[2].getObjectByName('platform-door'));
  for (const coach of train.children) {
    const at = coach.position.x;
    coach.position.x = 0;
    const box = new T.Box3().setFromObject(coach, true);
    coach.position.x = at;
    // Wheels touch the rail, and nothing sticks out far enough to hit the platform.
    assert.ok(box.min.y > 0 && box.min.y < 0.12, `wheels at ${box.min.y}`);
    assert.ok(box.max.y < 4.8 && Math.max(-box.min.z, box.max.z) < 2.25);
    assert.ok(box.max.x < 9.98 && box.min.x > -10.5);
  }
  const { n, meshes } = triangles(train);
  assert.ok(meshes <= 26, `${meshes} draw calls`);
  assert.ok(n < 60_000, `${n} triangles`);
});
test('a galloping horse is one mesh and its hooves reach the ground', () => {
  const horse = new Horse(1),
    { meshes } = triangles(horse.root);
  const skins: T.SkinnedMesh[] = [];
  horse.root.traverse((o) => {
    if (o instanceof T.SkinnedMesh) skins.push(o);
  });
  assert.equal(skins.length, 1);
  assert.ok(meshes > 10);
  let low = Infinity,
    high = -Infinity;
  const v = new T.Vector3();
  for (let k = 0; k < 24; k++) {
    horse.gallop(k / 24);
    horse.root.updateMatrixWorld(true);
    let least = Infinity;
    for (let i = 0; i < skins[0].geometry.attributes.position.count; i += 3)
      least = Math.min(least, skins[0].getVertexPosition(i, v).applyMatrix4(skins[0].matrixWorld).y);
    low = Math.min(low, least);
    high = Math.max(high, least);
  }
  assert.ok(low > -0.16 && low < 0.12, `lowest hoof at ${low.toFixed(2)}`);
  assert.ok(high < 0.5, `floats at ${high.toFixed(2)}`);
});
test('fused joints keep every vertex, colour and finish', () => {
  const root = new T.Group(),
    arm = new T.Group();
  arm.position.y = 1;
  const part = () => new Forge().ink(0x336699, 0.4, 0.2, 1).box(0, 0, 0, 1, 1, 1).mesh('Part');
  root.add(part(), arm);
  arm.add(part());
  const [mesh] = fuse(root);
  assert.equal(mesh.geometry.attributes.position.count, 48);
  assert.ok(Math.abs(mesh.geometry.attributes.finish.getX(47) - 0.4) < 1e-6);
  arm.rotation.z = Math.PI / 2;
  arm.position.x = 5;
  root.updateMatrixWorld(true);
  mesh.skeleton.update();
  const p = mesh.getVertexPosition(47, new T.Vector3());
  assert.ok(p.x > 4 && p.x < 6);
});
test('the tunnel fits its take and its lamps pass on the beat', () => {
  const speed = LAMP_GAP / 0.67416,
    length = SUNRISE - TUNNEL;
  // The camera starts in the open and is out again before the cut.
  assert.ok(ENTRY + speed * 1.655 > ENTRY + 40);
  assert.ok(ENTRY + speed * (1.655 - length) < EXIT);
  assert.ok(CHAT.every(([at], i) => (!i || at > CHAT[i - 1][0]) && at + 1 < NIGHT - TABLE));
});
test('the town sign stands clear of the line, the streets and the houses', () => {
  assert.ok(railDistance(SIGN.x, SIGN.z) > 6);
  const box = { id: 'sign', minX: SIGN.x - 5.6, maxX: SIGN.x + 5.6, minZ: SIGN.z - 0.9, maxZ: SIGN.z + 0.9, yaw: SIGN.yaw };
  for (const b of TARAZ_BUILDINGS)
    assert.ok(!doAABBsOverlap(box as never, { ...b, minX: b.x - b.w / 2, maxX: b.x + b.w / 2, minZ: b.z - b.d / 2, maxZ: b.z + b.d / 2 } as never), b.id);
  for (const r of TARAZ_ROADS) {
    const dx = r.x2 - r.x1,
      dz = r.z2 - r.z1,
      t = Math.max(0, Math.min(1, ((SIGN.x - r.x1) * dx + (SIGN.z - r.z1) * dz) / (dx * dx + dz * dz)));
    assert.ok(Math.hypot(SIGN.x - r.x1 - dx * t, SIGN.z - r.z1 - dz * t) > r.width / 2, r.id);
  }
});
