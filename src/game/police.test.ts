import { standDown } from './police';
import { resident } from './combat';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createInitialSimState,
  createVehicle,
  addWantedHeat,
  stepSimulation,
  buildHudSnapshot,
} from './vehiclePhysics';

import type { InputState } from './types';

function scene(stars: number, drive = false) {
  const sim = createInitialSimState('playing');
  const p = sim.player;
  if (!drive) {
    Object.assign(p, { x: -20, z: 497, yaw: 0, inVehicleId: null });
    sim.vehicles = [];
  } else sim.vehicles = sim.vehicles.slice(0, 1);
  sim.npcs = [];
  const initial = p.hp;
  const cops = () => sim.npcs.filter((n) => n.officer);
  const cars = () => sim.vehicles.filter((v) => v.aiRole === 'police');
  addWantedHeat(sim, [0, 16, 36, 56, 76, 96][stars]);
  let shots = 0;
  function tick(frames = 1, extra: Partial<InputState> = {}) {
    for (let i = 0; i < frames; i++) {
      stepSimulation(
        sim,
        {
          forward: false,
          backward: false,
          left: false,
          right: false,
          sprint: false,
          handbrake: false,
          interactJustPressed: false,
          ...extra,
        },
        0.05
      );
      shots += sim.events.filter((e) => e.type === 'patrol_shot').length;
      if (sim.respawnBanner) break;
    }
  }
  tick();
  return { sim, p, cops, cars, shots: () => shots, tick, initial };
}
test('One star dispatches a pursuit, no gunfire or proximity damage. Remaining in reach triggers arrest', () => {
  const { sim, p, cops, cars, shots, tick, initial } = scene(1);
  const n = cops()[0];
  assert.ok(n && cars().length === 1);
  const range = () => Math.hypot(n.x - p.x, n.z - p.z);
  const before = range();
  tick(23);
  assert.ok(range() < before - 4);
  tick(40);
  assert.ok(sim.pursuit.arrest > 0 && sim.pursuit.arrest < 1);
  assert.equal(p.armor, 50);
  tick(60);
  assert.equal(shots(), 0);
  assert.equal(sim.respawnBanner?.kind, 'busted');
  assert.equal(p.hp, initial);
  assert.equal(sim.wantedLevel, 0);
  assert.equal(cops().length + cars().length, 0);
});
test('Breaking contact cancels arrest and loss of visual contact allows escape', () => {
  const { sim, p, tick, shots, cops, cars } = scene(1);
  tick(56);
  assert.ok(sim.pursuit.arrest > 0);
  p.z -= 180;
  tick(30);
  assert.equal(sim.pursuit.arrest, 0);
  assert.ok(buildHudSnapshot(sim).police.searching);
  tick(100);
  assert.equal(sim.wantedLevel, 0);
  assert.equal(shots() + cops().length + cars().length, 0);
});
test('Two stars warn before firing, apply armor before health, and send a defeated player to the clinic', () => {
  const { sim, p, tick, shots, initial } = scene(2);
  tick(21);
  assert.ok(buildHudSnapshot(sim).police.aim > 0);
  assert.equal(shots(), 0);
  tick(14);
  assert.equal(shots(), 1);
  assert.equal(p.hp, initial);
  assert.equal(p.armor, 40);
  p.armor = 0;
  p.hp = 4;
  tick(60);
  assert.equal(sim.respawnBanner?.kind, 'wasted');
  assert.equal(sim.wantedLevel, 0);
});
test('A wall or a parked vehicle interrupts an aimed shot', () => {
  for (const wall of [true, false]) {
    const { sim, p, tick, shots, cops } = scene(2);
    tick(21);
    assert.ok(cops()[0].officer!.aim > 0);
    if (wall)
      sim.aabbs = [
        ...sim.aabbs,
        {
          id: 'cover',
          minX: p.x - 20,
          maxX: p.x + 20,
          minZ: p.z + 3,
          maxZ: p.z + 4,
          kind: 'wall',
          height: 3,
        },
      ];
    else sim.vehicles.push(createVehicle('cover', 'silk_sedan', p.x + 0.5, p.z + 4, Math.PI / 2));
    tick(17);
    assert.equal(shots(), 0);
    assert.equal(p.armor, 50);
  }
});
test('The player can dodge a telegraphed shot, and pausing freezes its countdown', () => {
  const { sim, p, tick, shots, cops } = scene(2);
  tick(21);
  const aim = cops()[0].officer!.aim;
  sim.phase = 'paused';
  tick(15);
  assert.equal(cops()[0].officer!.aim, aim);
  sim.phase = 'playing';
  p.x -= 2;
  tick(14);
  assert.equal(shots(), 1);
  assert.equal(p.armor, 50);
});
test('Officer response escalates to four officers and three cars, while a clear removes all pursuit state', () => {
  for (const [level, officers, patrols] of [
    [3, 2, 2],
    [4, 3, 3],
    [5, 4, 3],
  ]) {
    const { sim, tick, cops, cars } = scene(level);
    tick(95);
    assert.equal(cops().length, officers);
    assert.equal(cars().length, patrols);
    assert.equal(
      cars().some((v) => v.patrol?.intercept),
      level >= 4
    );
    standDown(sim);
    assert.equal(sim.wantedLevel, 0);
    assert.equal(cars().length + cops().length, 0);
    assert.equal(buildHudSnapshot(sim).police.aim, 0);
  }
});
test('Shots hit an occupied car before the driver', () => {
  const { sim, p, tick, shots } = scene(2, true);
  const car = sim.vehicles[0];
  tick(37);
  assert.ok(shots() > 0);
  assert.ok(car.hp < car.maxHp);
  assert.equal(p.armor, 50);
});
test('A dispatched cruiser closes the gap to a vehicle on the station street', () => {
  const { p, tick, cars } = scene(1, true);
  const car = cars()[0];
  const distance = () => Math.hypot(car.x - p.x, car.z - p.z);
  const start = distance();
  tick(55);
  assert.ok(distance() < start - 5, start + ' -> ' + distance());
});
test('Street dispatch escalates after the second hit', () => {
  const { sim, tick, cops, shots } = scene(0);
  const home = { x: sim.player.x, z: sim.player.z + 1.85 };
  const npc = resident(0, home, Math.PI, [home, { ...home, z: home.z + 5 }]);
  delete npc.routeId;
  npc.pauseTimer = 2;
  sim.npcs.push(npc);
  tick(1, { hitJustPressed: true });
  tick(4);
  assert.equal(sim.wantedLevel, 1);
  assert.equal(cops().length, 1);
  tick(10);
  assert.equal(shots(), 0);
  tick(1, { hitJustPressed: true });
  tick(4);
  assert.equal(sim.wantedLevel, 2);
  tick(51);
  assert.ok(shots() > 0);
});
test('Reducing the wanted level to one cancels gunfire even mid-aim', () => {
  const { sim, tick, shots, cops } = scene(2);
  tick(22);
  assert.ok(cops()[0].officer!.aim > 0);
  sim.wantedLevel = 1;
  sim.wantedHeat = 17;
  tick(26);
  assert.equal(cops()[0].officer!.aim, 0);
  assert.equal(shots(), 0);
});
