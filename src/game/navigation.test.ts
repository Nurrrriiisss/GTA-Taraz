import test from 'node:test';
import assert from 'node:assert/strict';
import { driveRoute, streetAccess, inCity } from './navigation';
import { createInitialSimState, stepSimulation } from './vehiclePhysics';
import { collisionIndex } from './spatial';
import {
  TARAZ_ROADS,
  LOCAL_PLACES,
  TARAZ_MISSIONS,
  ARRIVAL_POS,
  TARAZ_STREET_RACE_CHECKPOINTS,
  SIDEJOB_DESTINATIONS,
  TARAZ_VENUES,
  buildCollisionAABBs,
  doAABBsOverlap,
  isPointInTalasRiver,
  TRAFFIC_LOOP_WAYPOINTS,
} from './tarazMapData';

test('All road centerlines have 1.8 units of clearance including river approaches', () => {
  const grid = collisionIndex(buildCollisionAABBs());
  for (const road of TARAZ_ROADS) {
    const dx = road.x2 - road.x1,
      dz = road.z2 - road.z1;
    const count = Math.ceil(Math.hypot(dx, dz));
    assert.ok(count > 0);
    for (let step = 0; step <= count; step++) {
      const x = road.x1 + dx * (step / count),
        z = road.z1 + dz * (step / count);
      assert.ok(!isPointInTalasRiver(x, z, 1.8), road.id);
      const center = { minX: x, maxX: x, minZ: z, maxZ: z, height: 0, kind: 'wall' as const, id: 'center' };
      for (const b of grid.at(x, z)) {
        if (doAABBsOverlap(b, center, 1.8)) assert.fail(road.id + ' blocked by ' + b.id);
      }
    }
  }
});

test('The arrival point connects to every shop, venues, jobs and checkpoints via actual streets', () => {
  const stops = [
    ...LOCAL_PLACES,
    ...TARAZ_VENUES,
    ...SIDEJOB_DESTINATIONS,
    ...TARAZ_STREET_RACE_CHECKPOINTS,
    ...TARAZ_MISSIONS.flatMap((m) => [{ x: m.startX, z: m.startZ }, ...m.checkpoints]),
  ];
  for (const target of stops) {
    const route = driveRoute(ARRIVAL_POS, target);
    assert.ok(inCity(target));
    assert.ok(route.length >= 2);
    assert.deepEqual(route.at(-1), streetAccess(target).point);
    for (let i = 1; i < route.length; i++) {
      const a = route[i - 1],
        b = route[i];
      const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
      const p = streetAccess(mid).point;
      assert.ok(Math.hypot(p.x - mid.x, p.z - mid.z) < 0.001);
    }
  }
  assert.equal(inCity({ x: Infinity, z: 0 }), false);
  assert.equal(inCity({ x: 0, z: NaN }), false);
});

test('Traffic makes progress for two minutes without cutting through city blocks', () => {
  const sim = createInitialSimState('playing');
  const traffic = sim.vehicles.filter((v) => v.aiRole === 'traffic');
  assert.equal(traffic.length, 9);
  assert.equal(
    new Set(TRAFFIC_LOOP_WAYPOINTS.map((p) => [p.x, p.z].join())).size,
    TRAFFIC_LOOP_WAYPOINTS.length
  );
  const before = traffic.map((v) => ({ x: v.x, z: v.z }));
  const input = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    handbrake: false,
    sprint: false,
    interactJustPressed: false,
  };
  for (let tick = 1; tick <= 3600; tick++) {
    stepSimulation(sim, input, 1 / 30);
    if (tick % 30 === 0)
      for (const v of traffic) {
        const { point, road } = streetAccess(v);
        assert.ok(
          Math.hypot(v.x - point.x, v.z - point.z) < road.width / 2 + 1,
          v.id + ' drifted at ' + tick
        );
      }
    if (tick % 900 === 0)
      traffic.forEach((v, i) => {
        assert.ok(Math.hypot(v.x - before[i].x, v.z - before[i].z) > 80, v.id + ' stalled at ' + tick);
        before[i] = { x: v.x, z: v.z };
      });
  }
});

test('Entering the station sedan leaves GPS and free exploration available', () => {
  const sim = createInitialSimState('playing');
  const idle = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    handbrake: false,
    sprint: false,
    interactJustPressed: false,
  };
  stepSimulation(sim, idle, 1 / 30);
  assert.equal(sim.activeMission, null);
  for (const m of TARAZ_MISSIONS) {
    assert.ok(inCity({ x: m.startX, z: m.startZ }));
    const { point } = streetAccess({ x: m.startX, z: m.startZ });
    assert.ok(Math.hypot(point.x - m.startX, point.z - m.startZ) < 4, m.title);
  }
  for (const car of sim.vehicles.filter((v) => v.id.startsWith('parked_'))) {
    const { point, road } = streetAccess(car);
    assert.ok(Math.hypot(point.x - car.x, point.z - car.z) > road.width / 2 + 1, car.id);
  }
});
