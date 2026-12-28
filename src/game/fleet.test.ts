import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { buildVehicleMesh, wheelRadius } from './fleet';
import { resident } from './combat';
import { getIn } from './testkit';
import { Crowd } from './crowd';
import { VEHICLE_SPECS } from './tarazMapData';
import {
  createInitialSimState,
  finishIntro,
  buildHudSnapshot,
  stepSimulation,
  getPlayerVehicle,
} from './vehiclePhysics';
import type { InputState } from './types';

const idle: InputState = {
  forward: false,
  backward: false,
  left: false,
  right: false,
  handbrake: false,
  sprint: false,
  interactJustPressed: false,
};
const pressF = { ...idle, interactJustPressed: true };
function station() {
  const sim = createInitialSimState('intro');
  finishIntro(sim);
  const bus = sim.vehicles.find((v) => v.id === 'parked_vokzal_bus')!;
  const c = Math.cos(bus.yaw),
    s = Math.sin(bus.yaw);
  function local(u: number, v: number) {
    return { x: bus.x + c * u + s * v, z: bus.z - s * u + c * v };
  }
  return { sim, bus, local };
}
test('Front door prompt, boarding, exit and re-entry agree at the station', () => {
  const { sim, bus, local } = station();
  const start = { x: bus.x, z: bus.z };
  for (let i = 0; i < 60; i++) stepSimulation(sim, idle, 1 / 30);
  assert.deepEqual(start, { x: bus.x, z: bus.z });
  assert.equal(buildHudSnapshot(sim).radarVehicles.filter((v) => v.isBus).length, 2);
  Object.assign(sim.player, local(-3, 4));
  assert.match(buildHudSnapshot(sim).nearbyVehiclePrompt ?? '', /Bus 08/);
  getIn(sim);
  assert.equal(getPlayerVehicle(sim), bus);
  assert.equal(buildHudSnapshot(sim).radarVehicles.filter((v) => v.isBus).length, 1);
  stepSimulation(sim, pressF, 1 / 30);
  assert.equal(getPlayerVehicle(sim), null);
  const q = local(-VEHICLE_SPECS.city_bus.width * 0.95 - 0.6, 3.98);
  assert.ok(Math.hypot(q.x - sim.player.x, q.z - sim.player.z) < 0.01);
  getIn(sim);
  assert.equal(getPlayerVehicle(sim), bus);
  for (let i = 0; i < 45; i++) stepSimulation(sim, { ...idle, forward: true, right: i >= 36 }, 1 / 30);
  assert.ok(Math.hypot(bus.x - start.x, bus.z - start.z) > 4);
  assert.ok(bus.wheelSpin > 0 && bus.steerAngle !== 0 && bus.hp === bus.maxHp);
});
test('Front and rear overhangs deflect at a wall, even far from the bus centre', () => {
  for (const sign of [-1, 1]) {
    const { sim, bus } = station();
    bus.yaw = 0;
    const wallZ = bus.z + sign * 4.73;
    const z = bus.z;
    sim.aabbs = [
      {
        id: 'test-wall',
        kind: 'wall',
        minX: bus.x - 3,
        maxX: bus.x + 3,
        minZ: wallZ - 0.1,
        maxZ: wallZ + 0.1,
        height: 4,
      },
    ];
    stepSimulation(sim, idle, 1 / 30);
    assert.ok((z - bus.z) * sign > 0.24);
  }
});
test('A pedestrian cannot walk through the nose of the bus', () => {
  const { sim, bus, local } = station();
  Object.assign(sim.player, local(-2.3, 4), { yaw: bus.yaw + Math.PI / 2 });
  for (let i = 0; i < 35; i++) stepSimulation(sim, { ...idle, forward: true }, 1 / 30);
  const side = (sim.player.x - bus.x) * Math.cos(bus.yaw) - (sim.player.z - bus.z) * Math.sin(bus.yaw);
  assert.ok(side < -1.6 && side > -1.8);
});
test('Vehicle models have four correctly grounded wheels, two steering axes and working service lights', () => {
  const textures = new Proxy({}, { get: () => null }) as Parameters<typeof buildVehicleMesh>[1];
  for (const spec of Object.values(VEHICLE_SPECS).filter((s) => !s.twoWheels)) {
    const rig = buildVehicleMesh(spec, textures, false);
    assert.equal(rig.wheels.length, 4);
    rig.root.updateMatrixWorld(true);
    assert.equal(new Set(rig.wheels.map((w) => w.name)).size, 4);
    for (const wheel of rig.wheels) {
      const box = new T.Box3().setFromObject(wheel, true);
      assert.ok(Math.abs(box.min.y) < 0.004, spec.id);
      assert.ok(Math.abs(box.max.y - wheelRadius(spec.id) * 2) < 0.004);
    }
    assert.ok(rig.frontLeftPivot.position.x * rig.frontRightPivot.position.x < 0);
    assert.equal(Boolean(rig.sirenBar), spec.id === 'patrol_cruiser' || spec.id === 'taraz_ambulance');
    rig.root.traverse((o) => {
      if (o instanceof T.Mesh) assert.ok(o.geometry.attributes.position.array.every(Number.isFinite));
    });
  }
});
test('Six pedestrian outfits stay consistent and a close-up actor is drawn only once', () => {
  const p = { x: 6000, z: 6000 };
  const visitors = Array.from({ length: 6 }, (_, i) => resident(i, { ...p, x: p.x + i }, 0, [p]));
  assert.equal(new Set(visitors.map((n) => n.appearance)).size, 6);
  const crowd = new Crowd(station().sim.aabbs);
  const layers = crowd.children as T.InstancedMesh[];
  crowd.update(p, 0, p, [], visitors, new Set([1, 3]));
  assert.equal(layers[0].count, 4);
  crowd.update(p, 0, p, [], visitors);
  assert.equal(layers[0].count, 6);
  for (const mesh of layers) assert.ok(mesh.count <= mesh.instanceMatrix.count);
});
