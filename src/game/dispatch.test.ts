import { test } from 'node:test';
import assert from 'node:assert/strict';
import { streetAccess } from './navigation';
import { policeHud, reduceHeat, reportPosition, standDown, wantedStars } from './police';
import { MAX_HEAT, RESPONSE, vehicleSpec } from './response';
import { TARAZ_PAYNSPRAYS } from './tarazMapData';
import { addWantedHeat, createInitialSimState, stepSimulation, type WorldSimState } from './vehiclePhysics';

const idle = {
  forward: false,
  backward: false,
  left: false,
  right: false,
  sprint: false,
  handbrake: false,
  interactJustPressed: false,
};
function tick(sim: WorldSimState, frames = 1, brake = false) {
  for (let i = 0; i < frames; i++) stepSimulation(sim, { ...idle, handbrake: brake }, 0.05);
}
// The same straight station street and car used at the end of the intro.
function drive(heat: number, speed = 16) {
  const sim = createInitialSimState('playing');
  const v = sim.vehicles[0];
  sim.npcs = [];
  sim.vehicles = [v];
  Object.assign(v, { vx: Math.sin(v.yaw) * speed, vz: Math.cos(v.yaw) * speed });
  Object.assign(sim.player, { vx: v.vx, vz: v.vz });
  addWantedHeat(sim, heat);
  tick(sim);
  return sim;
}
test('Six distinct heat boundaries and exactly one star per bribe', () => {
  for (const [level, row] of RESPONSE.entries()) {
    assert.equal(wantedStars(row.heat), level);
    if (level) assert.equal(wantedStars(row.heat - 0.01), level - 1);
  }
  for (let heat = 0; heat <= MAX_HEAT; heat += 0.25) {
    assert.equal(wantedStars(reduceHeat(heat)), Math.max(0, wantedStars(heat) - 1));
  }
});
test('Checkpoint is ahead, perpendicular, staffed and leaves a lane. No checkpoint below three stars', () => {
  const divisions = ['patrol', 'patrol', 'patrol', 'tactical', 'interceptor', 'guard'];
  for (const [i, division] of divisions.entries()) {
    const sim = drive(RESPONSE[i + 1].heat);
    const chase = sim.vehicles.find((v) => v.patrol && !v.patrol.block);
    assert.equal(chase?.division, division);
    const block = sim.vehicles.find((v) => v.patrol?.block);
    if (i < 2) {
      assert.equal(block, undefined);
      assert.equal(policeHud(sim).checkpoint, 0);
      continue;
    }
    assert.ok(block?.patrol?.parked);
    assert.equal(block.division, division);
    assert.ok(sim.npcs.some((n) => n.id === block.patrol?.passenger && n.officer?.home === block.id));
    assert.ok(policeHud(sim).checkpoint > 55);
    const { point, road } = streetAccess(block);
    const direction = Math.atan2(road.x2 - road.x1, road.z2 - road.z1);
    assert.ok(Math.abs(Math.cos(block.yaw - direction)) < 0.01);
    const gap =
      road.width / 2 + Math.hypot(block.x - point.x, block.z - point.z) - vehicleSpec(block).length / 2;
    assert.ok(gap > vehicleSpec(sim.vehicles[0]).width);
    standDown(sim);
    assert.equal(sim.vehicles.length, 1);
    assert.equal(sim.npcs.length, 0);
    assert.equal(policeHud(sim).checkpoint, 0);
  }
  assert.ok(!drive(125, 3).vehicles.some((v) => v.patrol?.block));
});
test('A stopped driver can be arrested at the door. Dismounting never duplicates the cruiser', () => {
  const sim = drive(18);
  tick(sim, 10);
  let parked = false,
    grab = false;
  for (let i = 0; i < 190 && !sim.respawnBanner; i++) {
    tick(sim, 1, true);
    const cars = sim.vehicles.filter((v) => v.patrol);
    assert.ok(cars.length <= 1);
    const v = cars[0];
    if (v?.patrol?.parked) {
      parked = true;
      assert.equal(sim.npcs.find((n) => n.id === v.patrol?.passenger)?.officer?.home, v.id);
    }
    if (sim.pursuit.arrest > 0) {
      assert.ok(parked);
      assert.ok(sim.npcs.some((n) => n.officer?.grabbing));
      grab = true;
    }
    assert.ok(!sim.events.some((e) => e.type === 'patrol_shot'));
  }
  assert.ok(parked && grab);
  assert.equal(sim.respawnBanner?.kind, 'busted');
  assert.equal(sim.wantedLevel, 0);
});
test('A crew can return to its actual cruiser as the driver pulls away', () => {
  const sim = drive(18);
  const car = sim.vehicles[0],
    unit = sim.vehicles[1];
  tick(sim, 10);
  for (let i = 0; i < 140 && !unit.patrol?.parked; i++) tick(sim, 1, true);
  assert.ok(unit.patrol?.passenger);
  const id = unit.patrol.passenger;
  const a = car.yaw;
  car.x += Math.sin(a) * 20;
  car.z += Math.cos(a) * 20;
  car.vx = Math.sin(a) * 16;
  car.vz = Math.cos(a) * 16;
  for (let i = 0; i < 25 && unit.patrol.parked; i++) tick(sim);
  assert.ok(sim.vehicles.includes(unit));
  assert.equal(unit.patrol.parked, false);
  assert.equal(unit.patrol.passenger, undefined);
  assert.ok(!sim.npcs.some((n) => n.id === id));
});
test('Search stays at the last sighting. Empty vehicles cannot report a position, a returning officer can', () => {
  const sim = drive(18, 0);
  const officer = sim.npcs.find((n) => n.officer)!;
  const unit = sim.vehicles.find((v) => v.patrol)!;
  const p = sim.player;
  p.inVehicleId = null;
  Object.assign(p, { x: -20, z: 497, vx: 0, vz: 0 });
  Object.assign(officer, { x: -18, z: 503 });
  sim.vehicles = [unit];
  unit.patrol!.parked = true;
  Object.assign(unit, { x: -92, z: 497 });
  reportPosition(sim);
  const last = { ...sim.pursuit.last };
  p.x = -87;
  tick(sim, 28);
  assert.deepEqual(policeHud(sim).last, last);
  assert.ok(policeHud(sim).searching);
  Object.assign(p, { x: officer.x, z: officer.z - 4 });
  tick(sim);
  assert.ok(sim.pursuit.seen);
  assert.equal(policeHud(sim).searching, false);
  assert.equal(policeHud(sim).last, null);
});
test('At capacity an escalation hands off just the distant car to the new division', () => {
  const sim = drive(76, 0);
  tick(sim, 61);
  const fleet = sim.vehicles.filter((v) => v.patrol);
  assert.equal(fleet.length, 3);
  const distant = fleet[2];
  distant.x = sim.player.x - 100;
  sim.pursuit.vehicleDelay = 0;
  addWantedHeat(sim, 20);
  tick(sim);
  assert.equal(sim.wantedLevel, 5);
  assert.equal(sim.vehicles.filter((v) => v.patrol).length, 3);
  assert.ok(sim.vehicles.includes(fleet[0]) && sim.vehicles.includes(fleet[1]));
  assert.ok(!sim.vehicles.includes(distant));
  assert.ok(sim.vehicles.some((v) => v.division === 'interceptor'));
});
test('Respray suspends stars for six seconds. Reoffending restores heat. A clean interval clears it', () => {
  for (const repeat of [true, false]) {
    const sim = drive(76, 0);
    const car = sim.vehicles[0],
      shop = TARAZ_PAYNSPRAYS[0];
    Object.assign(car, { x: shop.x, z: shop.z, vx: 0, vz: 0 });
    tick(sim);
    assert.equal(sim.wantedLevel, 0);
    assert.equal(policeHud(sim).suspended, 4);
    assert.equal(sim.vehicles.length, 1);
    sim.phase = 'paused';
    tick(sim, 7);
    assert.equal(sim.pursuit.probation, 6);
    sim.phase = 'playing';
    tick(sim, repeat ? 60 : 121);
    addWantedHeat(sim, 18);
    assert.equal(sim.wantedLevel, repeat ? 5 : 1);
    assert.equal(policeHud(sim).suspended, 0);
  }
});
