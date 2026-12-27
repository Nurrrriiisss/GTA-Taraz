import test from 'node:test';
import assert from 'node:assert/strict';
import { crowdPaths, walkAt } from './crowd';
import { speaks } from './gatherings';
import { BUSINESSES } from './places';
import {
  LOCAL_PLACES,
  buildCollisionAABBs,
  TARAZ_BUILDINGS,
  doAABBsOverlap,
  isPointInTalasRiver,
  roadsByCell,
} from './tarazMapData';
import { collisionIndex } from './spatial';
import { getNearbyInteractPrompt, interactWithNearestNpcOrVenue } from './tarazNpcs';
import { createInitialSimState } from './vehiclePhysics';
import { driveRoute } from './navigation';
test('Each store has a backing building, a route and an interactive doorstep', () => {
  const sim = createInitialSimState('playing');
  const lots = new Set(TARAZ_BUILDINGS.map((b) => b.id));
  assert.equal(LOCAL_PLACES.length, 45);
  for (const b of BUSINESSES) {
    assert.ok(lots.has(b.lot), b.name);
    const target = LOCAL_PLACES.find((v) => v.id === 'local_' + b.osm)!;
    assert.ok(driveRoute(sim.player, target).length >= 2);
    sim.player.x = target.x;
    sim.player.z = target.z;
    sim.player.inVehicleId = null;
    assert.ok(getNearbyInteractPrompt(target.x, target.z, sim.npcs)?.includes(b.name), b.name);
    const result = interactWithNearestNpcOrVenue(sim.player, sim.npcs, 3000);
    assert.ok(result.interacted && result.toastText?.includes(b.name) && result.cashDelta < 0, b.name);
    assert.equal(interactWithNearestNpcOrVenue(sim.player, sim.npcs, 0).cashDelta, 0);
  }
});
test('All generated pedestrian paths stay on land and off the carriageway', () => {
  const boxes = buildCollisionAABBs(),
    grid = collisionIndex(boxes),
    paths = crowdPaths(boxes);
  assert.ok(paths.length > 10000);
  for (const route of paths) {
    for (let i = 0; i <= Math.ceil(route.len); i++) {
      const d = Math.min(i, route.len),
        x = route.x + route.dx * d,
        z = route.z + route.dz * d;
      assert.ok(!isPointInTalasRiver(x, z, 0.2));
      const pt = { minX: x, maxX: x, minZ: z, maxZ: z, id: 'pedestrian', height: 1.9, kind: 'wall' as const };
      for (const b of grid.at(x, z)) assert.ok(!doAABBsOverlap(pt, b, 0.19), b.id);
      for (const r of roadsByCell.at(x, z)) {
        const dx = r.x2 - r.x1,
          dz = r.z2 - r.z1,
          t = Math.min(1, Math.max(0, ((x - r.x1) * dx + (z - r.z1) * dz) / (dx * dx + dz * dz)));
        assert.ok(Math.hypot(x - r.x1 - t * dx, z - r.z1 - t * dz) >= r.width / 2, r.id);
      }
    }
    for (const t of [0, 7, 251]) {
      const a = walkAt(route, t),
        b = walkAt(route, t + 0.05);
      assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 0.105);
    }
  }
});
test('Named residents answer independently from storefront prompts', () => {
  const sim = createInitialSimState('playing');
  const resident = sim.npcs.find((n) => n.id === 'npc_gym_trainer')!;
  sim.player.x = resident.x;
  sim.player.z = resident.z;
  sim.player.inVehicleId = null;
  assert.ok(getNearbyInteractPrompt(resident.x, resident.z, sim.npcs)?.includes(resident.name));
  assert.equal(interactWithNearestNpcOrVenue(sim.player, sim.npcs, 2000).dialogue?.npcId, resident.id);
});

test('People meet beside the pavements: they face each other and take turns to speak', () => {
  const paths = crowdPaths(buildCollisionAABBs()),
    stays = paths.filter((r) => r.stay),
    groups = new Map<number, typeof stays>();
  for (const r of stays) if (r.stay!.chat) groups.set(r.stay!.chat.group, [...(groups.get(r.stay!.chat.group) ?? []), r]);
  assert.ok(groups.size > 200, 'groups: ' + groups.size);
  assert.ok(stays.length < paths.length * 0.4);
  let near = 0;
  for (const [, seats] of groups) {
    const c = seats[0].stay!.chat!;
    assert.equal(seats.length, c.size);
    if (Math.hypot(c.x + 20, c.z - 495) < 60) near++;
    for (const r of seats) {
      const to = Math.atan2(c.x - r.x, c.z - r.z) - r.stay!.yaw;
      assert.ok(Math.cos(to) > 0.95);
      assert.ok(Math.hypot(c.x - r.x, c.z - r.z) < 0.7);
    }
    for (let t = 0; t < 30; t += 0.7) assert.equal(seats.filter((r) => speaks(r.stay!.chat!, t)).length, 1);
  }
  assert.ok(near >= 4, 'on the station square: ' + near);
  // Over a minute everybody has said something, and groups do not change speaker together.
  const [a, b] = [...groups.values()].filter((g) => g.length === 3);
  assert.equal(new Set(Array.from({ length: 120 }, (_, i) => a.findIndex((r) => speaks(r.stay!.chat!, i / 2)))).size, 3);
  const turns = (g: typeof a) => Array.from({ length: 200 }, (_, i) => g.findIndex((r) => speaks(r.stay!.chat!, i / 10))).join('');
  assert.notEqual(turns(a), turns(b));
});
test('Passers-by stop now and then on their way and never jump', () => {
  const paths = crowdPaths(buildCollisionAABBs()).filter((r) => !r.stay && r.len > 20);
  let stops = 0;
  for (const r of paths.slice(0, 60)) {
    let last = walkAt(r, 0),
      stopped = false;
    for (let t = 0.05; t < 60; t += 0.05) {
      const now = walkAt(r, t);
      assert.ok(Math.hypot(now.x - last.x, now.z - last.z) < 0.1);
      stopped ||= !!now.wait;
      last = now;
    }
    if (stopped) stops++;
  }
  assert.ok(stops > 10 && stops < 40, String(stops));
});
