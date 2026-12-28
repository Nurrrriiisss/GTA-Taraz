import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as T from 'three';
import { buildExpress } from './express';
import { Forge } from './forge';
import { fuse } from './render/fuse';

// Signs are painted on a canvas. A pen that writes nothing is enough here.
const pen = new Proxy({}, { get: () => () => {}, set: () => true });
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

test('forged blocks, bars and drums face outwards and carry their finish', () => {
  const makes: ((f: Forge) => void)[] = [
    (f) => f.slab(0, 0, 0, 1, 1, 1, 0.1),
    (f) => f.box(0, 0, 0, 1, 2, 3, 0.4, 0.2),
    (f) => f.rod([-1, -1, 0], [1, 1, 0], 0.2),
    (f) => f.drum(0, 0, 0, 1, 0.4, 'x'),
    (f) => f.drum(0, 0, 0, 1, 0.4, 'z'),
  ];
  for (const make of makes) {
    const f = new Forge().ink(0x336699, 0.4, 0.2, 1);
    make(f);
    const g = f.geometry();
    assert.equal(outward(g), 1);
    assert.equal(g.attributes.finish.count, g.attributes.position.count);
    assert.ok(Math.abs(g.attributes.finish.getX(0) - 0.4) < 1e-6);
  }
});
test('the express has five vehicles within the loading gauge and a cheap picture', () => {
  const train = buildExpress(true);
  assert.equal(train.children.length, 5);
  assert.ok(train.children[2].getObjectByName('platform-door'));
  let meshes = 0,
    triangles = 0;
  for (const coach of train.children) {
    const at = coach.position.x;
    coach.position.x = 0;
    const box = new T.Box3().setFromObject(coach, true);
    coach.position.x = at;
    // Wheels touch the rail, and nothing sticks out far enough to hit the platform.
    assert.ok(box.min.y > 0 && box.min.y < 0.12, `wheels at ${box.min.y}`);
    assert.ok(box.max.y < 4.8 && Math.max(-box.min.z, box.max.z) < 2.25);
    assert.ok(box.max.x < 9.98 && box.min.x > -10.5);
    coach.traverse((o) => {
      if (!(o instanceof T.Mesh)) return;
      const g = o.geometry as T.BufferGeometry;
      meshes++;
      triangles += (g.index?.count ?? g.attributes.position.count) / 3;
      assert.ok(g.attributes.position.array.every(Number.isFinite), o.name);
    });
  }
  assert.ok(meshes <= 26, `${meshes} draw calls`);
  assert.ok(triangles < 60_000, `${triangles} triangles`);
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
