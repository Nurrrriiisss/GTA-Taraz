import test from 'node:test';
import assert from 'node:assert/strict';
import { GROUNDS, inGround, LANDMARKS, sitePoint } from './landmarks';
import { INTERIORS, currentRoom, doorPoint } from './interiors';
import { crowdPaths } from './crowd';
import { collisionIndex } from './spatial';
import {
  buildCollisionAABBs,
  CITY_GUIDE,
  doAABBsOverlap,
  latLngToWorld,
  TARAZ_ROADS,
  TARAZ_TREES,
} from './tarazMapData';
import {
  buildHudSnapshot,
  createInitialSimState,
  createVehicle,
  loadSafehouseProgress,
  saveSafehouseProgress,
  stepSimulation,
} from './vehiclePhysics';

const idle = {
  forward: false,
  backward: false,
  left: false,
  right: false,
  handbrake: false,
  sprint: false,
  interactJustPressed: false,
};
// Centres surveyed by OpenStreetMap contributors, except the last three, read from Yandex Maps.
const surveyed: Record<string, [number, number, number]> = {
  mart_center: [42.8999847, 71.38923, 8],
  dostyk_house: [42.8984131, 71.3921334, 3],
  karakhan: [42.8987383, 71.3850319, 2],
  dauitbek: [42.8990975, 71.3863266, 2],
  stadium: [42.9018439, 71.3823954, 4],
  aulie_ata_mosque: [42.898211, 71.3904348, 5],
  cathedral: [42.9001441, 71.3579916, 2],
  tekturmas: [42.8773161, 71.4181238, 2],
  abdykadyr: [42.9122709, 71.3985505, 4],
  hibatulla: [42.899941, 71.353353, 5],
};
test('Landmarks stand where the real city map puts them', () => {
  for (const [id, [lat, lon, tolerance]] of Object.entries(surveyed)) {
    const site = LANDMARKS.find((s) => s.id === id)!,
      real = latLngToWorld(lat, lon);
    const off = Math.hypot(site.x - real.x, site.z - real.z);
    assert.ok(off <= tolerance, id + ' is ' + (off * 2).toFixed(1) + ' m away');
  }
});
test('No landmark blocks a street, and every pin can be stood on', () => {
  const boxes = buildCollisionAABBs(),
    grid = collisionIndex(boxes);
  for (const box of boxes.filter((b) => b.id.startsWith('site_')))
    for (const r of TARAZ_ROADS) {
      const n = Math.max(1, Math.ceil(Math.hypot(r.x2 - r.x1, r.z2 - r.z1)));
      for (let i = 0; i <= n; i++) {
        const x = r.x1 + ((r.x2 - r.x1) * i) / n,
          z = r.z1 + ((r.z2 - r.z1) * i) / n;
        if (Math.abs(x - box.minX) > 90 || Math.abs(z - box.minZ) > 90) continue;
        const dot = { ...box, minX: x, maxX: x, minZ: z, maxZ: z };
        assert.ok(!doAABBsOverlap(dot, box, r.width / 2), box.id + ' on ' + r.name);
      }
    }
  for (const site of LANDMARKS) {
    const p = sitePoint(site, ...site.door);
    for (const b of grid.at(p.x, p.z))
      assert.ok(
        !doAABBsOverlap({ ...b, minX: p.x, maxX: p.x, minZ: p.z, maxZ: p.z }, b, 0.55),
        site.id + ' ' + b.id
      );
  }
  assert.equal(CITY_GUIDE.filter((p) => p.kazakhName === 'Landmarks').length, LANDMARKS.length - 2);
});
test('Nurislam can drive through the south gate onto the stadium pitch', () => {
  const sim = createInitialSimState('playing'),
    site = LANDMARKS.find((s) => s.id === 'stadium')!;
  const start = sitePoint(site, 0, 62);
  const car = createVehicle('test', 'silk_sedan', start.x, start.z, site.yaw + Math.PI, 'none', true);
  sim.vehicles = [car];
  sim.npcs = [];
  sim.player.inVehicleId = car.id;
  const away = () => Math.hypot(car.x - site.x, car.z - site.z);
  for (let i = 0; i < 300 && away() > 6; i++) stepSimulation(sim, { ...idle, forward: true }, 1 / 30);
  assert.ok(away() <= 6, 'reached the centre circle');
  assert.equal(buildHudSnapshot(sim).streetName, site.name);
  assert.equal(car.hp, car.maxHp);
});
test('Both landmark halls are entered through their real front', () => {
  for (const id of ['mart', 'dostyk']) {
    const room = INTERIORS.find((r) => r.id === id)!;
    const sim = createInitialSimState('playing');
    sim.vehicles = [];
    sim.npcs = [];
    const out = doorPoint(room);
    Object.assign(sim.player, {
      x: out.x + 9 * Math.sin(room.yaw),
      z: out.z + 9 * Math.cos(room.yaw),
      yaw: room.yaw + Math.PI,
      inVehicleId: null,
    });
    for (let i = 0; i < 150 && !currentRoom(sim.player); i++)
      stepSimulation(sim, { ...idle, forward: true }, 1 / 30);
    assert.equal(currentRoom(sim.player)?.id, id);
  }
});
test('Parks are planted, and pedestrians still have room to walk', () => {
  for (const g of GROUNDS)
    if (g.kind === 'park') assert.ok(TARAZ_TREES.filter(([x, z]) => inGround(g, x, z)).length > 8, g.name);
  assert.ok(crowdPaths(buildCollisionAABBs()).length > 10000);
});
test('A greeting closes when Nurislam leaves the speaker behind', () => {
  const sim = createInitialSimState('playing'),
    friend = sim.npcs[0];
  sim.vehicles = [];
  sim.activeDialogue = {
    npcId: friend.id,
    speakerName: friend.name,
    roleLabel: 'Friend',
    isFriend: true,
    text: 'Salem!',
    remainingSec: 30,
  };
  Object.assign(sim.player, { x: friend.x + 3, z: friend.z, inVehicleId: null });
  stepSimulation(sim, idle, 1 / 30);
  assert.ok(sim.activeDialogue);
  Object.assign(sim.player, { x: friend.x + 200, z: friend.z });
  stepSimulation(sim, idle, 1 / 30);
  assert.equal(sim.activeDialogue, null);
});
test('A save made where a building now stands resumes outside its walls', () => {
  const store: Record<string, string> = {};
  const page = globalThis as unknown as { localStorage?: unknown };
  const original = page.localStorage;
  page.localStorage = {
    getItem: (k: string) => store[k] ?? null,
    setItem: (k: string, v: string) => (store[k] = v),
  };
  for (const site of LANDMARKS)
    for (const [u, v, w, d] of site.solids)
      for (const f of [-0.35, 0, 0.35]) {
        const old = createInitialSimState('playing');
        Object.assign(old.player, sitePoint(site, u + f * w, v + f * d));
        saveSafehouseProgress(old);
        const sim = createInitialSimState('playing');
        loadSafehouseProgress(sim, true);
        const { x, z } = sim.player;
        for (const b of collisionIndex(sim.aabbs).at(x, z))
          assert.ok(!doAABBsOverlap({ ...b, yaw: 0, minX: x, maxX: x, minZ: z, maxZ: z }, b, 0.2), b.id);
      }
  page.localStorage = original;
});
