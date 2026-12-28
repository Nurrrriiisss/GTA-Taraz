import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';
import { Solids } from './solids';

/** The same numbers in every run. */
const dice = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};
function town() {
  const r = dice(7),
    root = new T.Group(),
    put = (m: T.Mesh) => {
      m.position.set((r() - 0.5) * 120, r() * 3, (r() - 0.5) * 120);
      m.rotation.y = r() * 7;
      root.add(m);
      return m;
    };
  const wall = new T.MeshBasicMaterial(),
    fence = new T.MeshBasicMaterial({ side: T.DoubleSide });
  for (let i = 0; i < 14; i++) put(new T.Mesh(new T.BoxGeometry(8 + r() * 30, 4 + r() * 20, 8 + r() * 12, 6, 5, 4), i % 3 ? wall : fence));
  // Without an index, like the walls that are merged from many parts.
  for (let i = 0; i < 6; i++) put(new T.Mesh(new T.SphereGeometry(3 + r() * 5, 18, 12).toNonIndexed(), i % 2 ? wall : fence));
  // One of them leans and has another size in each direction.
  const odd = put(new T.Mesh(new T.CylinderGeometry(2, 3, 9, 9, 3), wall));
  odd.rotation.set(0.4, 1, 0.3);
  odd.scale.set(2, 1, 0.6);
  const homes = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1), wall, 400),
    at = new T.Object3D();
  for (let i = 0; i < 400; i++) {
    at.position.set((r() - 0.5) * 500, 2, (r() - 0.5) * 500);
    at.rotation.y = r() * 7;
    at.scale.set(6 + r() * 14, 3 + r() * 8, 6 + r() * 9);
    at.updateMatrix();
    homes.setMatrixAt(i, at.matrix);
  }
  root.add(homes);
  root.updateMatrixWorld(true);
  return root;
}

test('a ray meets the same wall as with the ray caster of three.js', () => {
  const root = town(),
    solids = new Solids(),
    slow = new T.Raycaster(),
    r = dice(3);
  for (const m of root.children) solids.add(m as T.Mesh);
  for (const _ of solids.prepare());
  const rays = Array.from({ length: 4000 }, (_, i) => {
    const way = new T.Vector3(r() - 0.5, (r() - 0.5) * 0.7, r() - 0.5);
    // Straight along the axes, too: that is where a column could be left out.
    if (i % 7 === 0) way.x = 0;
    if (i % 11 === 0) way.z = 0;
    if (i % 97 === 0) way.set(0, -1, 0);
    return { from: new T.Vector3((r() - 0.5) * 200, r() * 14, (r() - 0.5) * 200), way: way.normalize(), far: 2 + r() * 60 };
  });
  let hits = 0;
  for (const { from, way, far } of rays) {
    const own = solids.cast(from, way, far);
    slow.set(from, way);
    slow.far = far;
    const hit = slow.intersectObjects(root.children, false)[0];
    assert.equal(own < Infinity, !!hit, `${from.toArray()} ${way.toArray()} ${far}: ${own} and ${hit?.distance}`);
    if (!hit) continue;
    hits++;
    assert.ok(Math.abs(own - hit.distance) < 1e-4, `${own} and ${hit.distance}`);
    const n = hit.face!.normal.clone();
    if (hit.instanceId !== undefined) {
      const m = new T.Matrix4();
      (hit.object as T.InstancedMesh).getMatrixAt(hit.instanceId, m);
      n.transformDirection(m);
    }
    assert.ok(n.transformDirection(hit.object.matrixWorld).dot(solids.normal) > 0.999 || own < 1e-6);
  }
  assert.ok(hits > 900, `${hits}`);
});
test('beside a house with fifteen thousand triangles a ray only looks at those next to it', () => {
  const solids = new Solids(),
    house = new T.Mesh(new T.BoxGeometry(60, 17, 20, 60, 34, 20).translate(0, 8.5, 0).toNonIndexed(), new T.MeshBasicMaterial()),
    all = house.geometry.attributes.position.count / 3,
    r = dice(5),
    n = 500;
  assert.ok(all > 15000);
  solids.add(house);
  let hits = 0;
  for (let i = 0; i < n; i++) {
    // Along the pavement, like the camera behind a driver.
    const from = new T.Vector3((r() - 0.5) * 80, 1.5 + r() * 2, 10.3 + r() * 8),
      way = new T.Vector3(r() - 0.5, r() * 0.4, r() - 0.6).normalize();
    if (solids.cast(from, way, 10) < Infinity) hits++;
  }
  assert.ok(hits > n * 0.2, `${hits}`);
  assert.ok(solids.tested / n < all * 0.03, `${(solids.tested / n).toFixed(0)} of ${all}`);
});
test('no walls, no hits', () => {
  const solids = new Solids();
  assert.equal(solids.cast(new T.Vector3(), new T.Vector3(1, 0, 0), 100), Infinity);
  solids.add(new T.Mesh(new T.BufferGeometry().setAttribute('position', new T.BufferAttribute(new Float32Array(0), 3)), new T.MeshBasicMaterial()));
  assert.equal(solids.cast(new T.Vector3(), new T.Vector3(1, 0, 0), 100), Infinity);
});
