import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  separateExpress,
  trainDistance,
  stationMetres,
  railPoint,
  routeLength,
  railDistance,
} from './transit';
import { buildHudSnapshot, createInitialSimState, stepSimulation } from './vehiclePhysics';
import { TARAZ_TREES, TARAZ_STREETLIGHTS, TALAS_RIVER_BRIDGES, getTalasRiverCenterX } from './tarazMapData';
import { inWater } from './talas';
import type { InputState } from './types';

const idle: InputState = {
  forward: false,
  backward: false,
  left: false,
  right: false,
  sprint: false,
  handbrake: false,
  interactJustPressed: false,
};

function walk() {
  const s = createInitialSimState('playing');
  s.vehicles[0].occupiedByPlayer = false;
  Object.assign(s.player, { inVehicleId: null });
  return s;
}

test('Each carriage follows the mapped line and the service stops and returns', () => {
  assert.deepEqual({ ...railPoint(stationMetres), yaw: 0 }, { x: -4, z: 549, yaw: 0 });
  let passed = 0,
    paused = 0;
  for (let i = 0; i < 6200; i++) {
    const d = trainDistance(i * 0.1),
      next = trainDistance(i * 0.1 + 0.1);
    if (next > d + 0.001) {
      assert.ok(d < -1240 && next > routeLength + 1240);
      passed++;
    } else assert.ok(d - next < 2.401);
    if (Math.abs(d - stationMetres) < 0.001) paused++;
    if (d > 50 && d < routeLength - 50) {
      const a = railPoint(d),
        b = railPoint(d + 19.6);
      assert.ok(railDistance(a.x, a.z) < 1e-6);
      assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 18.4);
    }
  }
  assert.ok(paused >= 100 && passed >= 2);
  for (const [x, z] of [...TARAZ_TREES, ...TARAZ_STREETLIGHTS]) assert.ok(railDistance(x, z) > 2.2);
});
test('Swim across Talas, return to foot controls and keep all road bridge decks dry', () => {
  const s = walk(),
    cx = getTalasRiverCenterX(-498);
  Object.assign(s.player, { x: cx - 12, z: -498, yaw: Math.PI / 2 });
  for (let i = 0; i < 23; i++) stepSimulation(s, { ...idle, forward: true }, 0.05);
  assert.ok(inWater(s.player));
  assert.ok(buildHudSnapshot(s).swimming);
  stepSimulation(s, { ...idle, sitJustPressed: true, jumpJustPressed: true, hitJustPressed: true }, 0.05);
  assert.equal(s.combat.swing, null);
  assert.equal(s.player.isSitting, false);
  assert.equal(s.player.isGrounded, true);
  for (let i = 0; i < 100; i++) stepSimulation(s, { ...idle, forward: true, sprint: true }, 0.05);
  assert.ok(s.player.x > cx + 10);
  assert.equal(inWater(s.player), false);
  for (const b of TALAS_RIVER_BRIDGES) {
    Object.assign(s.player, { x: (b.x1 + b.x2) / 2, z: (b.z1 + b.z2) / 2 });
    assert.equal(inWater(s.player), false);
  }
});
test('Passing coaches keep a walker and a sedan out of the running line', () => {
  for (const r of [0.54, 1.38]) {
    const body = { ...railPoint(stationMetres + 2.1), vx: 0, vz: -1, y: 0 };
    separateExpress(body, r, stationMetres);
    assert.ok(railDistance(body.x, body.z) > 1.78 + r);
    const before = { ...body };
    separateExpress(body, r, stationMetres + 320);
    assert.deepEqual(body, before);
  }
});
