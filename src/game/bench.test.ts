import assert from 'node:assert/strict';
import test from 'node:test';
import { asText, Benchmark, SCENES, type Stagehand } from './bench';
import type { GpuClock } from './render/overlay';
import type { InputState } from './types';
import { createInitialSimState, stepSimulation } from './vehiclePhysics';

const STEP = 1 / 20;
const idle: InputState = { forward: false, backward: false, left: false, right: false, handbrake: false, sprint: false, interactJustPressed: false };
function drive() {
  const sim = createInitialSimState('playing'),
    seen = { cuts: 0, keys: new Set<string>(), police: 0, wrecks: 0, dents: 0, flow: 0, turned: 0, high: 0 },
    hand: Stagehand = {
      sim,
      keys: (...codes) => codes.forEach((c) => seen.keys.add(c)),
      aim: () => {},
      look: (turn) => (seen.turned = Math.max(seen.turned, Math.abs(turn))),
      cut: () => seen.cuts++,
    };
  let over = 0;
  const b = new Benchmark(hand, { restart() {}, mean: 4 } as unknown as GpuClock, () => over++);
  for (let i = 0; i < 4000 && !over; i++) {
    b.step(STEP);
    stepSimulation(sim, idle, STEP);
    b.note(STEP * 1000, 3, 100, 1000);
    seen.police = Math.max(seen.police, sim.vehicles.filter((v) => v.aiRole === 'police').length);
    seen.wrecks = Math.max(seen.wrecks, sim.vehicles.filter((v) => v.wreck).length);
    seen.dents = Math.max(seen.dents, sim.vehicles.filter((v) => v.id.startsWith('bench_crash') && v.damage).length);
    seen.flow = Math.max(seen.flow, sim.vehicles.filter((v) => v.id.startsWith('bench_flow')).length);
    seen.high = Math.max(seen.high, sim.player.y);
  }
  return { b, seen, over, sim };
}

test('the measuring drive plays all of its scenes, and each shows what its name says', () => {
  const dice = Math.random,
    { b, seen, over, sim } = drive();
  assert.equal(over, 1);
  assert.equal(b.over, true);
  assert.deepEqual(
    b.rows.map((r) => r.name),
    SCENES.map((s) => s.name)
  );
  assert.equal(seen.cuts, SCENES.length);
  assert.ok(seen.keys.has('KeyW'));
  assert.ok(seen.flow >= 30, `${seen.flow} cars in the flow`);
  assert.ok(seen.police >= 2, `${seen.police} police cars`);
  assert.ok(seen.dents >= 10, `${seen.dents} cars crashed`);
  assert.ok(seen.wrecks >= 8, `${seen.wrecks} wrecks`);
  assert.ok(seen.turned > 3 && seen.high > 80);
  for (const r of b.rows) {
    assert.ok(Math.abs(r.fps - 20) < 0.01 && Math.abs(r.low - 20) < 0.01, r.name);
    assert.deepEqual([r.cpu, r.gpu, r.calls, r.triangles], [3, 4, 100, 1000]);
  }
  // Everything is as it was: real dice, no wings.
  assert.equal(Math.random, dice);
  assert.equal(sim.street.flight.jetpack, false);
  assert.equal(asText(b.rows, 'card').split('\n').length, SCENES.length + 2);
});
test('called off halfway it gives the dice back too', () => {
  const dice = Math.random,
    sim = createInitialSimState('playing'),
    none = () => {},
    b = new Benchmark({ sim, keys: none, aim: none, look: none, cut: none }, { restart() {}, mean: null } as unknown as GpuClock, () => assert.fail('it was not finished'));
  assert.notEqual(Math.random, dice);
  assert.match(b.title, /^Замер 1 из 9/);
  b.step(STEP);
  b.stop();
  b.note(16, 1, 1, 1);
  assert.equal(Math.random, dice);
  assert.equal(b.rows.length, 0);
});
