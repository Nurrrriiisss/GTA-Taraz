import test from 'node:test';
import assert from 'node:assert/strict';
import { INTERIORS, doorPoint, localPoint, roomPoint, currentRoom, activityPoint } from './interiors';
import { driveRoute, walkingLeg } from './navigation';
import {
  ARRIVAL_POS,
  CITY_GUIDE,
  doAABBsOverlap,
  isPointInTalasRiver,
  TARAZ_ROADS,
  TARAZ_VENUES,
  TARAZ_COLLECTIBLES,
  TARAZ_PICKUPS,
  SIDEJOB_DESTINATIONS,
} from './tarazMapData';
import { collisionIndex } from './spatial';
import { createInitialSimState, buildHudSnapshot, stepSimulation, createVehicle } from './vehiclePhysics';
import { clearReach } from './combat';
import { crowdPaths } from './crowd';

const idle = {
  forward: false,
  backward: false,
  left: false,
  right: false,
  handbrake: false,
  sprint: false,
  interactJustPressed: false,
};
test('Every road segment belongs to one connected street graph', () => {
  const nodes = new Map<string, Set<string>>();
  for (const r of TARAZ_ROADS) {
    const a = r.x1 + ',' + r.z1,
      b = r.x2 + ',' + r.z2;
    for (const [p, q] of [
      [a, b],
      [b, a],
    ]) {
      const list = nodes.get(p) ?? new Set<string>();
      list.add(q);
      nodes.set(p, list);
    }
  }
  const reachable = new Set([nodes.keys().next().value!]);
  for (const p of reachable) for (const q of nodes.get(p)!) reachable.add(q);
  assert.equal(reachable.size, nodes.size);
});
test('Every city guide route has a clear final walk and all pickup, venue and spawn points are clear', () => {
  const sim = createInitialSimState('playing');
  const grid = collisionIndex(sim.aabbs);
  function clear({ x, z }: { x: number; z: number }, label: string) {
    assert.ok(!isPointInTalasRiver(x, z, 0.55), label);
    for (const box of grid.at(x, z)) {
      const spot = { ...box, minX: x, maxX: x, minZ: z, maxZ: z };
      assert.ok(!doAABBsOverlap(spot, box, 0.55), label + ' obstructed by ' + box.id);
    }
  }
  for (const item of [
    ...TARAZ_VENUES,
    ...TARAZ_COLLECTIBLES,
    ...TARAZ_PICKUPS,
    ...SIDEJOB_DESTINATIONS,
    ...sim.vehicles,
    ...sim.npcs,
  ])
    clear(item, JSON.stringify([item.x, item.z]));
  for (const item of CITY_GUIDE) {
    const road = driveRoute(ARRIVAL_POS, item),
      walk = walkingLeg(item);
    assert.ok(road.length >= 2 && walk.length >= 2, item.name);
    assert.deepEqual(road.at(-1), walk[0]);
    assert.deepEqual(walk.at(-1), { x: item.x, z: item.z });
    for (let i = 1; i < walk.length; i++) {
      const a = walk[i - 1],
        b = walk[i];
      const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) * 5));
      for (let j = 0; j <= n; j++) {
        const x = a.x + ((b.x - a.x) * j) / n,
          z = a.z + ((b.z - a.z) * j) / n;
        clear({ x, z }, item.name);
        if (item.kazakhName === 'Interiors')
          for (const v of sim.vehicles)
            assert.ok(Math.hypot(v.x - x, v.z - z) > 2.9, item.name + ' blocked by ' + v.id);
      }
    }
  }
});
test('All four halls have unobstructed visitor routes', () => {
  const paths = crowdPaths(createInitialSimState('playing').aabbs);
  for (const room of INTERIORS)
    assert.ok(
      paths.some((a) => currentRoom(a) === room),
      room.name
    );
});
for (const room of INTERIORS)
  test(room.name + ' · walk in, use E at the exhibit, walk out, check walls and vehicle access', () => {
    const sim = createInitialSimState('playing');
    sim.vehicles = [];
    sim.npcs = [];
    const p = sim.player;
    Object.assign(p, doorPoint(room), { inVehicleId: null, yaw: room.yaw + Math.PI });
    const pos = () => localPoint(room, p);
    const tick = (input: Partial<typeof idle & { talkJustPressed: boolean }>) =>
      stepSimulation(sim, { ...idle, ...input }, 1 / 30);
    for (let i = 0; i < 240 && pos().z > 4 - room.d / 2; i++) tick({ forward: true });
    const activity = activityPoint(room);
    assert.ok(Math.hypot(p.x - activity.x, p.z - activity.z) < 0.25, room.name);
    const hud = buildHudSnapshot(sim);
    assert.equal(hud.streetName, room.name);
    assert.ok(hud.nearbyInteractPrompt?.startsWith('[E]'));
    tick({ talkJustPressed: true });
    assert.equal(sim.toastText, room.visit);
    p.yaw = room.yaw;
    for (let i = 0; i < 240 && pos().z < room.d / 2 + 2; i++) tick({ forward: true });
    assert.ok(pos().z >= room.d / 2 + 2);
    assert.equal(currentRoom(p), undefined);
    const z = room.d / 2;
    Object.assign(p, roomPoint(room, 6, z - 1.25));
    const car = roomPoint(room, 6, z + 2.5);
    assert.equal(clearReach(sim, p, car), false);
    sim.vehicles.push(
      createVehicle('outside', 'silk_sedan', car.x, car.z, room.yaw + Math.PI / 2, 'none', false)
    );
    assert.equal(buildHudSnapshot(sim).nearbyVehiclePrompt, null);
    tick({ interactJustPressed: true });
    assert.equal(p.inVehicleId, null);
    assert.equal(sim.combat.swing?.kind, 'jab');
    for (let i = 0; i < 15; i++) tick({ forward: true });
    assert.ok(pos().z < z - 0.8);
    assert.equal(sim.vehicles[0].hp, sim.vehicles[0].maxHp);
  });

test('Parking alongside a thin façade uses the clear door when exiting', () => {
  const sim = createInitialSimState('playing');
  const room = INTERIORS.find((r) => r.id === 'it_lyceum')!;
  const car = sim.vehicles[0];
  // Facing local -X puts the driver side against the wall.
  Object.assign(car, roomPoint(room, 7, room.d / 2 + 1.8), { yaw: room.yaw - Math.PI / 2 });
  sim.vehicles = [car];
  stepSimulation(sim, { ...idle, interactJustPressed: true }, 1 / 60);
  assert.equal(sim.player.inVehicleId, null);
  assert.ok(localPoint(room, sim.player).z > room.d / 2 + 3);
});
