import assert from 'node:assert/strict';
import test from 'node:test';
import {
  abandonMission,
  buildHudSnapshot,
  createInitialSimState,
  createVehicle,
  hasSavedProgress,
  loadSafehouseProgress,
  resolveCircleAABBCollision,
  saveSafehouseProgress,
  startMission,
  stepSimulation,
  toggleSideJob,
  type WorldSimState,
} from './vehiclePhysics';
import { TARAZ_MISSIONS, TARAZ_STREET_RACE_CHECKPOINTS, TARAZ_STREET_RACE_START } from './tarazMapData';
import { recycleTraffic } from './traffic';
import { streetAccess } from './navigation';
import type { InputState } from './types';

const keys = (o: Partial<InputState> = {}): InputState => ({
  forward: false,
  backward: false,
  left: false,
  right: false,
  handbrake: false,
  sprint: false,
  interactJustPressed: false,
  ...o,
});
const run = (sim: WorldSimState, seconds: number, input: Partial<InputState> = {}, each?: () => void) => {
  for (let i = 0; i < seconds * 60; i++) {
    stepSimulation(sim, keys(input), 1 / 60);
    each?.();
  }
};
function onFoot() {
  const sim = createInitialSimState('playing');
  sim.vehicles[0].occupiedByPlayer = false;
  sim.player.inVehicleId = null;
  return sim;
}

test('A cancelled contract does not restart until the player leaves its beacon', () => {
  const sim = onFoot(),
    m = TARAZ_MISSIONS[0];
  sim.vehicles = [];
  Object.assign(sim.player, { x: m.startX, z: m.startZ });
  run(sim, 0.1);
  assert.equal(sim.activeMission?.missionId, m.id);
  abandonMission(sim);
  run(sim, 1);
  const running = () => sim.activeMission?.missionId;
  assert.equal(running(), undefined);
  sim.player.x += 12;
  run(sim, 0.1);
  Object.assign(sim.player, { x: m.startX, z: m.startZ });
  run(sim, 0.1);
  assert.equal(running(), m.id);
});

test('Parked cars are solid on foot and a moving car hurts', () => {
  const sim = onFoot(),
    car = sim.vehicles[0],
    p = sim.player;
  sim.vehicles = [car];
  p.x = car.x - 5 * Math.cos(car.yaw);
  p.z = car.z + 5 * Math.sin(car.yaw);
  p.yaw = car.yaw + Math.PI / 2;
  let nearest = 99;
  run(sim, 1.5, { forward: true }, () => {
    nearest = Math.min(nearest, Math.hypot(car.x - p.x, car.z - p.z));
  });
  assert.ok(nearest > 1.2, 'stops at the door, got ' + nearest);
  Object.assign(car, { x: -1700, z: 400, vx: Math.sin(car.yaw) * 22, vz: Math.cos(car.yaw) * 22 });
  p.x = car.x + Math.sin(car.yaw) * 9;
  p.z = car.z + Math.cos(car.yaw) * 9;
  const health = p.hp + p.armor;
  let hits = 0;
  run(sim, 1, {}, () => {
    hits += sim.events.filter((e) => e.type === 'player_hit').length;
  });
  assert.equal(hits, 1);
  assert.ok(p.hp + p.armor < health);
});

test('The bumper, not the middle of the car, stops at a wall', () => {
  const sim = createInitialSimState('playing'),
    car = sim.vehicles[0];
  sim.vehicles = [car];
  const wall = sim.aabbs.find((b) => b.height > 5 && b.maxX - b.minX > 16 && b.maxZ - b.minZ > 9)!;
  const yaw = wall.yaw ?? 0,
    half = (wall.maxZ - wall.minZ) / 2;
  const cx = (wall.minX + wall.maxX) / 2,
    cz = (wall.minZ + wall.maxZ) / 2;
  Object.assign(car, {
    x: cx + Math.sin(yaw) * (half + 8),
    z: cz + Math.cos(yaw) * (half + 8),
    yaw: yaw + Math.PI,
    hp: 1e6,
  });
  run(sim, 1.5, { forward: true });
  // The crash has made it shorter by as much as the bodywork is dented.
  const long = 2.2 - car.damage!.outline.front;
  assert.ok(long < 2.15);
  const nose = { x: car.x + Math.sin(car.yaw) * long, z: car.z + Math.cos(car.yaw) * long };
  const pushed = resolveCircleAABBCollision(nose.x, nose.z, 0, 0, 0.01, wall);
  assert.ok(Math.hypot(pushed.x - nose.x, pushed.z - nose.z) < 0.12);
});

test('Traffic fills any district, keeps to the road, and brakes for Nurislam', () => {
  let seed = 11;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const sim = onFoot();
  let samples = 0,
    off = 0,
    hits = 0;
  Object.assign(sim.player, { x: -900, z: -900, hp: 1e6, maxHp: 1e6 });
  for (let i = 0; i < 60 * 60; i++) {
    recycleTraffic(sim, createVehicle, 14, random);
    stepSimulation(sim, keys(), 1 / 60);
    hits += sim.events.filter((e) => e.type === 'player_hit').length;
    if (i % 30 || i < 600) continue;
    for (const v of sim.vehicles) {
      if (!v.ambient) continue;
      const { point, road } = streetAccess(v);
      samples++;
      if (Math.hypot(point.x - v.x, point.z - v.z) > road.width / 2 + 1.5) off++;
    }
  }
  assert.ok(sim.vehicles.filter((v) => v.ambient).length >= 12);
  assert.ok(off / samples < 0.05, 'off the road ' + off / samples);
  assert.equal(hits, 0);
  // Stand in front of a driver who does not turn off before he arrives.
  const v = sim.vehicles.find((c) => c.ambient && Math.hypot(c.vx, c.vz) > 8 && Math.hypot(c.ambient.to.x - c.x, c.ambient.to.z - c.z) > 35)!;
  sim.vehicles = [v];
  sim.npcs = [];
  sim.player.x = v.x + Math.sin(v.yaw) * 22;
  sim.player.z = v.z + Math.cos(v.yaw) * 22;
  let fastest = 0;
  run(sim, 3, {}, () => {
    if (Math.hypot(v.x - sim.player.x, v.z - sim.player.z) < 4) fastest = Math.max(fastest, Math.hypot(v.vx, v.vz));
  });
  assert.ok(fastest < 3.4, 'nearly stopped, got ' + fastest);
});

test('Street race pays by finishing place and rivals can really win', () => {
  for (const [ahead, prize] of [
    [0, 25000],
    [1, 10000],
    [2, 4000],
  ]) {
    const sim = createInitialSimState('playing'),
      car = sim.vehicles[0];
    Object.assign(car, { x: TARAZ_STREET_RACE_START.x, z: TARAZ_STREET_RACE_START.z, vx: 0, vz: 0 });
    toggleSideJob(sim);
    const rivals = sim.vehicles.filter((v) => v.aiRole === 'racer');
    // The slow ones are still far behind the first gate.
    rivals.forEach((v, i) =>
      Object.assign(v, {
        raceDone: i < ahead,
        x: v.x - Math.sin(v.yaw) * 200,
        z: v.z - Math.cos(v.yaw) * 200,
      })
    );
    const cash = sim.cashKzt;
    for (const cp of TARAZ_STREET_RACE_CHECKPOINTS) {
      Object.assign(car, { x: cp.x, z: cp.z, vx: 0, vz: 0 });
      sim.wantedHeat = sim.wantedLevel = 0;
      const before = sim.cashKzt;
      stepSimulation(sim, keys(), 1 / 60);
      if (sim.sideJob) assert.equal(sim.sideJob.place, ahead + 1);
      else assert.ok(sim.cashKzt - before >= prize);
    }
    assert.equal(sim.sideJob, null);
    assert.ok(sim.cashKzt - cash >= prize && sim.cashKzt - cash < prize + 11000);
  }
});

test('A taxi has to stop for its passenger, and NOS lights only while it burns', () => {
  const sim = createInitialSimState('playing');
  const taxi = createVehicle('cab', 'taraz_taxi', 0, 480, 1.9, 'none', true);
  sim.vehicles = [taxi];
  sim.player.inVehicleId = 'cab';
  toggleSideJob(sim);
  Object.assign(taxi, { x: sim.sideJob!.targetX, z: sim.sideJob!.targetZ, vx: 20 });
  stepSimulation(sim, keys(), 1 / 60);
  assert.equal(sim.sideJob?.stage, 'pickup');
  taxi.vx = taxi.vz = 0;
  stepSimulation(sim, keys(), 1 / 60);
  assert.equal(sim.sideJob?.stage, 'dropoff');
  Object.assign(taxi, { x: -108, z: -1199, vx: 0, vz: 0, yaw: 1.6 });
  run(sim, 1, { forward: true, sprint: true });
  assert.ok(buildHudSnapshot(sim).isBoosting);
  run(sim, 0.5, { forward: true });
  assert.ok(taxi.nitro < 99);
  assert.ok(!buildHudSnapshot(sim).isBoosting);
});

test('Saves restore the street, reject damaged data and drop a running chase', (t) => {
  const box = new Map<string, string>();
  const world = globalThis as { localStorage?: unknown };
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(world, 'localStorage', {
    configurable: true,
    value: { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => box.set(k, v) },
  });
  t.after(() => {
    if (original) Object.defineProperty(world, 'localStorage', original);
    else delete world.localStorage;
  });
  assert.equal(hasSavedProgress(), false);
  const sim = onFoot();
  Object.assign(sim.player, { x: 660, z: -950, yaw: 1 });
  sim.cashKzt = 123456;
  sim.completedMissionIds = [TARAZ_MISSIONS[0].id];
  assert.ok(saveSafehouseProgress(sim));
  assert.ok(hasSavedProgress());
  const next = createInitialSimState('playing');
  startMission(next, TARAZ_MISSIONS[1].id);
  next.wantedHeat = 60;
  next.wantedLevel = 3;
  assert.ok(loadSafehouseProgress(next, true));
  assert.equal(next.cashKzt, 123456);
  assert.equal(next.activeMission, null);
  assert.equal(next.wantedLevel, 0);
  assert.ok(Math.hypot(next.player.x - 660, next.player.z + 950) < 6);
  assert.equal(next.player.inVehicleId, null);
  assert.ok(
    next.vehicles.some((v) => Math.hypot(v.x - next.player.x, v.z - next.player.z) < 60),
    'a car is waiting nearby'
  );
  const key = [...box.keys()][0];
  box.set(key, '{"cashKzt":null,"stats":{"respect":"x"},"timeOfDayHours":900,"x":1e99,"collectedIds":[4]}');
  const odd = createInitialSimState('playing');
  assert.ok(loadSafehouseProgress(odd, true));
  assert.equal(odd.cashKzt, 25000);
  assert.equal(odd.stats.respect, 15);
  assert.ok(odd.timeOfDayHours < 24);
  assert.ok(Number.isFinite(odd.player.x) && Math.abs(odd.player.x) < 4000);
  box.set(key, 'not json');
  assert.equal(hasSavedProgress(), false);
  assert.equal(loadSafehouseProgress(odd, true), false);
});

test('Finishing the last contract ends the story once and replays keep the city open', () => {
  const sim = createInitialSimState('playing');
  sim.completedMissionIds = TARAZ_MISSIONS.slice(0, 3).map((m) => m.id);
  const last = TARAZ_MISSIONS[3];
  const finish = () => {
    startMission(sim, last.id);
    for (const cp of last.checkpoints) {
      Object.assign(sim.vehicles[0], { x: cp.x, z: cp.z, vx: 0, vz: 0 });
      stepSimulation(sim, keys(), 1 / 60);
    }
  };
  finish();
  assert.equal(sim.phase, 'gameover');
  sim.phase = 'playing';
  finish();
  assert.equal(sim.phase, 'playing');
  assert.equal(sim.completedMissionIds.length, 4);
});
