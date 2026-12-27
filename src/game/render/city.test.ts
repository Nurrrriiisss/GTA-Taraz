import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as T from 'three';
import { TARAZ_BUILDINGS, TARAZ_TREES } from '../tarazMapData';
import { Districts, Scenery } from './districts';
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
const everywhere = () => new T.Frustum(...Array.from({ length: 6 }, () => new T.Plane(new T.Vector3(0, 1, 0), 1e6)));
/** Boxes of ten metres at these places along x. */
const boxes = (places: number[], z = 20) => {
  const m = new T.InstancedMesh(new T.BoxGeometry(10, 10, 10), new T.MeshBasicMaterial(), places.length);
  places.forEach((x, i) => {
    m.setMatrixAt(i, new T.Matrix4().setPosition(x, 5, z));
    m.setColorAt(i, new T.Color(i / 10, 0, 0));
  });
  m.castShadow = true;
  return m;
};
const placesOf = (m: T.InstancedMesh) =>
  Array.from({ length: m.count }, (_, i) => Math.round(m.instanceMatrix.array[i * 16 + 12])).sort((a, b) => a - b);
test('only districts within reach are drawn in full, and the far city knows which', () => {
  const districts = new Districts(),
    street = new T.Mesh(new T.PlaneGeometry(20, 4).translate(1500, 0, 0));
  street.userData.district = `${Math.floor(1500 / 256)},0`;
  districts.add('solid', [boxes([1500, 20, 40]), street]);
  districts.freeze();
  const { seen, cast } = districts.stocks[0].stock;
  districts.update(new T.Vector3(0, 2, 0), everywhere(), TIERS.high, false);
  assert.deepEqual(placesOf(seen.mesh), [20, 40]);
  // The colours come along with the right house.
  assert.deepEqual(Array.from(seen.mesh.instanceColor!.array.slice(0, 6), (v) => Math.round(v * 10)), [1, 0, 0, 2, 0, 0]);
  const flag = (x: number) => (districts.flags.image.data as Uint8Array)[districts.indexAt(x, 0)];
  assert.deepEqual([flag(20), flag(1500)], [255, 0]);
  // The wide shadow map sees another part of the city than the camera.
  const undo = districts.show(new T.Vector3(1500, 0, 0), 100);
  assert.deepEqual(placesOf(cast!.mesh), [1500]);
  undo();
  districts.casters(new T.Vector3(0, 0, 0), new T.Vector3(0.4, 0.8, 0.2).normalize(), 48);
  assert.deepEqual(placesOf(cast!.mesh), [20, 40]);
  districts.update(new T.Vector3(1480, 2, 0), everywhere(), TIERS.high, false);
  assert.deepEqual(placesOf(seen.mesh), [1500]);
  assert.deepEqual([flag(20), flag(1500)], [0, 255]);
});
test('the picture lists hold what is in front of the camera, and grow when they have to', () => {
  const districts = new Districts(),
    row = Array.from({ length: 200 }, (_, i) => -200 + i * 2);
  districts.add('solid', [boxes(row, 60), boxes(row, -60)]);
  districts.freeze();
  assert.equal(districts.stocks.length, 2);
  const camera = new T.PerspectiveCamera(50, 1.6, 0.2, 3000),
    view = new T.Frustum();
  camera.position.set(0, 3, 0);
  camera.lookAt(0, 3, 60);
  camera.updateMatrixWorld();
  view.setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  districts.update(camera.position, view, TIERS.high, false);
  const [ahead, behind] = districts.stocks.map(({ stock }) => stock.seen.mesh);
  assert.ok(ahead.count > 40 && ahead.count < 120, `${ahead.count}`);
  assert.equal(behind.count, 0);
  assert.equal(behind.visible, false);
  assert.ok(placesOf(ahead).includes(0));
});
test('every tree wears one dress at a time, and does not change back and forth at the border', () => {
  const districts = new Districts();
  for (const part of ['leafy', 'plain'] as const) districts.add(part, [boxes([0])]);
  districts.freeze();
  const worn = (x: number) => {
    districts.update(new T.Vector3(x, 2, 20), everywhere(), TIERS.high, false);
    const list = districts.stocks.filter((q) => q.stock.seen.count);
    assert.equal(list.length, 1);
    return list[0].part;
  };
  const { leaves } = TIERS.high;
  assert.equal(worn(20), 'leafy');
  assert.equal(worn(leaves * 1.03), 'leafy');
  assert.equal(worn(leaves * 1.08), 'plain');
  assert.equal(worn(leaves * 0.98), 'plain');
  assert.equal(worn(leaves * 0.9), 'leafy');
});
test('buildings come to the graphics card before they are needed, and the oldest leave it', () => {
  const root = new T.Group(),
    sent: T.Texture[] = [],
    scenery = new Scenery(root, (t) => sent.push(t), 3.2e6),
    gone: number[] = [],
    shared = new T.MeshBasicMaterial();
  const shops = Array.from({ length: 12 }, (_, i) => {
    const map = new T.DataTexture(new Uint8Array(512 * 512 * 4), 512, 512),
      shop = new T.Mesh(new T.BoxGeometry(12, 8, 12).translate(i * 300, 4, 0), new T.MeshBasicMaterial({ map })),
      step = new T.Mesh(new T.BoxGeometry(1, 1, 1).translate(i * 300, 0, 8), shared);
    map.addEventListener('dispose', () => gone.push(i));
    const g = new T.Group();
    g.add(shop, step);
    scenery.add(g);
    return { map, g };
  });
  shared.addEventListener('dispose', () => assert.fail('a material of all shops was thrown away'));
  scenery.freeze();
  const eye = new T.Vector3(-600, 2, 30);
  let early = 0;
  for (let t = 0; t < 130; t += 0.1) {
    eye.x += 3;
    const before = sent.length;
    scenery.update(eye, everywhere(), TIERS.high, 0.1);
    if (sent.length === before) continue;
    // A picture is sent while its shop is still too far away to be drawn.
    const i = shops.findIndex((s) => s.map === sent.at(-1));
    if (!shops[i].g.visible) early++;
    assert.equal(sent.length, before + 1);
  }
  assert.ok(early >= 8, `${early} of ${sent.length} came early`);
  assert.ok(gone.length >= 5 && gone[0] === 0, `${gone}`);
  assert.ok(scenery.bytes < 5e6, `${scenery.bytes}`);
  // Back at the beginning the first shop is there again.
  scenery.update(new T.Vector3(0, 2, 30), everywhere(), TIERS.high, 0.1);
  assert.ok(shops[0].g.visible);
});
