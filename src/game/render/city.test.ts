import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as T from 'three';
import { TARAZ_BUILDINGS, TARAZ_TREES } from '../tarazMapData';
import { Districts } from './districts';
import { buildFarCity } from './farcity';
import { Governor } from './governor';
import { TIERS } from './quality';

/** Feed whole seconds of frames until something has to change. */
const play = (g: Governor, fps: number, seconds = 60) => {
  for (let i = 0; i < seconds * fps; i++) {
    const order = g.frame(1 / fps);
    if (order) return order;
  }
  return null;
};
test('a fast game is left alone', () => {
  const g = new Governor(() => true);
  assert.equal(play(g, 60), null);
  assert.equal(play(g, 144), null);
  assert.equal(g.scale, 1);
});
test('a slow game first draws fewer pixels, and keeps doing so while it helps', () => {
  const g = new Governor(() => true);
  let fps = 38;
  const orders: string[] = [];
  for (let i = 0; i < 4; i++) {
    const order = play(g, fps);
    if (!order) break;
    orders.push(order);
    fps *= 1.16;
  }
  assert.ok(orders.length >= 2 && orders.every((o) => o === 'scale'));
  assert.ok(g.scale < 0.8 && g.scale >= 0.6);
});
test('steps that do not help are undone', () => {
  // A screen that is locked to 30 frames a second, whatever the game does.
  const g = new Governor(() => true),
    orders = Array.from({ length: 4 }, () => play(g, 30));
  assert.deepEqual(orders, ['scale', 'scale', 'lower', 'raise']);
  assert.equal(g.scale, 1);
  assert.equal(play(g, 30), null);
});
test('the resolution comes back when there is room again', () => {
  const g = new Governor(() => false);
  assert.equal(play(g, 40), 'scale');
  assert.ok(g.scale < 1);
  assert.equal(play(g, 60), 'scale');
  assert.equal(g.scale, 1);
});
test('hidden tabs and hitches do not count as slow', () => {
  const g = new Governor(() => true);
  for (let i = 0; i < 100; i++) assert.equal(g.frame(3), null);
  assert.equal(g.scale, 1);
});
test('the distant city holds every house and tree once and files them under the right district', () => {
  const lots = TARAZ_BUILDINGS.filter((b) => b.id.startsWith('osm_')),
    districts = new Districts(),
    { meshes } = buildFarCity(lots, TARAZ_TREES, (x, z) => districts.indexAt(x, z), districts.flags);
  const instanced = meshes as T.InstancedMesh[],
    count = (name: string) => instanced.filter((m) => (m.material as T.Material).name === name).reduce((n, m) => n + m.count, 0);
  assert.equal(count('far houses'), lots.length * 2);
  assert.equal(count('far trees'), TARAZ_TREES.length);
  const at = new T.Matrix4();
  for (const m of instanced) {
    const far = m.geometry.attributes.far;
    assert.equal(far.count, m.count);
    for (let i = 0; i < m.count; i += 7) {
      m.getMatrixAt(i, at);
      assert.equal(far.getX(i), districts.indexAt(at.elements[12], at.elements[14]));
    }
  }
  assert.ok(districts.list.length <= 1024);
});
test('only districts within reach are drawn in full, and the far city knows which', () => {
  const districts = new Districts(),
    house = (x: number) => {
      const m = new T.Mesh(new T.BoxGeometry(10, 10, 10).translate(x, 5, 20));
      m.userData.district = `${Math.floor(x / 256)},0`;
      return m;
    };
  districts.add('solid', [house(20), house(1500)]);
  const all = new T.Frustum(...Array.from({ length: 6 }, () => new T.Plane(new T.Vector3(0, 1, 0), 1e6)));
  districts.update(new T.Vector3(0, 2, 0), all, TIERS.high, false);
  assert.deepEqual(districts.list.map((d) => d.group.visible), [true, false]);
  assert.deepEqual([...(districts.flags.image.data as Uint8Array).slice(0, 2)], [255, 0]);
  const undo = districts.show(new T.Vector3(1500, 0, 0), 100);
  assert.deepEqual(districts.list.map((d) => d.group.visible), [false, true]);
  undo();
  assert.deepEqual(districts.list.map((d) => d.group.visible), [true, false]);
});
