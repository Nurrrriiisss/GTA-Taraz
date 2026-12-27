import test from 'node:test';
import assert from 'node:assert/strict';
import { pipesOf } from './bodywork';
import { burnout, engine, gearAt, IDLE, slideOf, stepEngine } from './drivetrain';
import { carStruck, groundStruck, openingAt, wallStruck } from './surfaces';
import { VEHICLE_SPECS } from './tarazMapData';
import type { AABB, VehicleArchetypeId, VehicleState } from './types';
import { createVehicle } from './vehiclePhysics';

const FAST = Object.keys(VEHICLE_SPECS) as VehicleArchetypeId[];
const car = (id: VehicleArchetypeId = 'silk_sedan', kmh = 0): VehicleState => {
  const v = createVehicle('t', id, 0, 0, 0, 'none');
  v.vz = kmh / 3.6;
  return v;
};
const slide = () => ({ along: 0, across: 0, total: 0, spins: false });

test('gears go up with speed and do not hunt', () => {
  assert.deepEqual([0, 20, 40, 70, 100, 130, 200].map(gearAt), [1, 1, 2, 3, 4, 5, 5]);
  const v = car(),
    e = engine(),
    spec = VEHICLE_SPECS[v.specId];
  let changes = 0;
  for (let i = 0; i < 600; i++) {
    v.vz = (62 + 2 * Math.sin(i * 0.2)) / 3.6;
    v.throttle = 0.6;
    const n = stepEngine(e, v, spec, true, 1 / 60);
    if (n.up || n.down) changes++;
  }
  assert.ok(changes <= 2, `${changes} changes`);
});
test('revs climb through a gear, drop with the next one and stay between idle and the red line', () => {
  for (const id of FAST) {
    if (id === 'city_bmx') continue;
    const v = car(id),
      e = engine(),
      spec = VEHICLE_SPECS[id];
    let before = 0,
      dropped = 0;
    v.throttle = 1;
    for (let i = 0; i < 900; i++) {
      v.vz = Math.min(spec.maxSpeed, (i / 60) * 4);
      stepEngine(e, v, spec, true, 1 / 60);
      assert.ok(e.rpm >= 0 && e.rpm <= 1 && e.load >= 0 && e.load <= 1, id);
      if (e.rpm < before - 0.005) dropped++;
      before = e.rpm;
    }
    assert.ok(dropped > 5, id);
    v.throttle = v.vz = 0;
    for (let i = 0; i < 120; i++) stepEngine(e, v, spec, true, 1 / 60);
    assert.ok(Math.abs(e.rpm - IDLE) < 0.01, `${id} idles at ${e.rpm}`);
    for (let i = 0; i < 120; i++) stepEngine(e, v, spec, false, 1 / 60);
    assert.equal(e.rpm, 0);
  }
});
test('the engine tells of gear changes and of a lifted foot, once each', () => {
  const v = car('silk_racer'),
    e = engine(),
    spec = VEHICLE_SPECS.silk_racer,
    seen = { started: 0, up: 0, lifted: 0 };
  v.throttle = 1;
  for (let i = 0; i < 300; i++) {
    v.vz = (i / 300) * 30;
    if (i === 290) v.throttle = 0;
    const n = stepEngine(e, v, spec, true, 1 / 60);
    if (n.started) seen.started++;
    if (n.up) seen.up++;
    if (n.lifted) seen.lifted++;
  }
  assert.deepEqual(seen, { started: 1, up: 3, lifted: 1 });
});
test('tyres are quiet in normal driving and slide when they are treated badly', () => {
  const s = slide(),
    spec = VEHICLE_SPECS.silk_sedan;
  const v = car('silk_sedan', 60);
  v.throttle = 0.7;
  assert.ok(slideOf(v, spec, -1, s).total < 1.5);
  assert.ok(slideOf(v, spec, 1, s).total < 1.5);
  // Sideways.
  v.vx = 8;
  assert.ok(slideOf(v, spec, -1, s).total > 7);
  // Hard on the brake: both axles.
  Object.assign(v, { vx: 0, throttle: -1, braking: true });
  assert.ok(slideOf(v, spec, 1, s).total > 3);
  assert.ok(slideOf(v, spec, -1, s).total > 3);
  // The handbrake locks only the rear.
  Object.assign(v, { throttle: 0.5, braking: true });
  assert.equal(slideOf(v, spec, 1, s).along, 0);
  assert.ok(slideOf(v, spec, -1, s).along > 12);
});
test('full power against the brake is a burnout, on the rear wheels', () => {
  const v = car();
  Object.assign(v, { throttle: 1, braking: true });
  assert.ok(burnout(v));
  const s = slide();
  slideOf(v, VEHICLE_SPECS.silk_sedan, -1, s);
  assert.ok(s.spins && s.total > 10);
  slideOf(v, VEHICLE_SPECS.silk_sedan, 1, s);
  assert.ok(!s.spins && s.total < 0.1);
  v.vz = 12;
  assert.ok(!burnout(v));
});
test('exhaust pipes sit at the back of the car and above the road, one or two', () => {
  for (const id of FAST) {
    const pipes = pipesOf(id),
      spec = VEHICLE_SPECS[id];
    assert.equal(pipes.length === 0, id === 'city_bmx', id);
    assert.ok(pipes.length <= 2);
    for (const p of pipes) {
      assert.ok(p.z < -spec.length * 0.33 && p.z > -spec.length / 2 - 0.15, id);
      assert.ok(Math.abs(p.x) < spec.width / 2 && p.y > 0.1 && p.y < 0.75, id);
    }
  }
  assert.equal(pipesOf('silk_racer').length, 2);
  assert.equal(pipesOf('silk_sedan').length, 1);
});
test('a shot at a car strikes tyres, doors, windows and the hood', () => {
  const v = car(),
    spec = VEHICLE_SPECS.silk_sedan,
    side = { dx: -1, dz: 0, slope: 0 };
  const at = (y: number, z: number) => carStruck(v, { x: spec.width / 2, y, z }, side);
  assert.equal(at(0.7, 0).surface, 'metal');
  assert.equal(at(0.3, -spec.length * 0.31).surface, 'rubber');
  let glass = 0;
  for (let z = -0.8; z < 0.6; z += 0.05) if (at(1.15, z).surface === 'glass') glass++;
  assert.ok(glass > 18, String(glass));
  const hit = at(0.7, 0.2);
  assert.deepEqual([hit.nx, hit.nz], [1, 0]);
  // A car that is turned round shows its other side.
  v.yaw = Math.PI;
  const back = carStruck(v, { x: spec.width / 2, y: 0.7, z: 0 }, side);
  assert.ok(Math.abs(back.nx - 1) < 1e-9);
});
test('houses are made of stone with windows and doors, trees of wood', () => {
  const box = (id: string): AABB => ({ id, minX: 0, maxX: 32, minZ: 0, maxZ: 12, height: 15, kind: 'building' }) as AABB;
  const seen: Record<string, number> = {};
  for (let x = 0.1; x < 32; x += 0.1)
    for (let y = 0.1; y < 15; y += 0.1) {
      const s = wallStruck(box('osm_1'), { x, y, z: 12 });
      assert.deepEqual([Math.round(s.nx), Math.round(s.nz)], [0, 1]);
      seen[s.surface] = (seen[s.surface] ?? 0) + 1;
    }
  assert.ok(seen.stone > seen.glass && seen.glass > seen.wood && seen.wood > 0, JSON.stringify(seen));
  assert.equal(openingAt(32, 15, 1.6, 0.2, true), null, 'nothing below the windows');
  const tree = { ...box('tree_5'), maxX: 1.2, maxZ: 1.2 } as AABB,
    s = wallStruck(tree, { x: 1.2, y: 1.4, z: 0.6 });
  assert.equal(s.surface, 'wood');
  assert.ok(Math.hypot(s.x - 0.6, s.z - 0.6) < 0.3, 'on the bark, not on the box around it');
});
test('a shot into the ground tells asphalt from grass and water', async () => {
  const { ABAI_ROUNDABOUT, getTalasRiverCenterX } = await import('./tarazMapData');
  assert.equal(groundStruck(getTalasRiverCenterX(300), 300).surface, 'water');
  assert.equal(groundStruck(ABAI_ROUNDABOUT.x + ABAI_ROUNDABOUT.innerRadius * 0.8, ABAI_ROUNDABOUT.z).surface, 'grass');
  const kinds = new Set<string>();
  for (let x = -900; x < 900; x += 13) for (let z = -300; z < 900; z += 13) kinds.add(groundStruck(x, z).surface);
  for (const k of ['asphalt', 'soil', 'stone']) assert.ok(kinds.has(k), [...kinds].join());
});
