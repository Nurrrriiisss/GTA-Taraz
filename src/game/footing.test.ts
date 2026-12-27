import test from 'node:test';
import assert from 'node:assert/strict';
import { accelerate, footing, LANDING, PACE, recovery, steer } from './footing';

/** Seconds and metres to get from one speed to another. */
function change(from: number, to: number, fps = 60) {
  const p = { vx: 0, vz: from };
  let t = 0,
    way = 0;
  while (Math.abs(p.vz - to) > 0.05 && t < 5) {
    accelerate(p, 0, to, 'ground', 1 / fps);
    way += p.vz / fps;
    t += 1 / fps;
  }
  return { t, way };
}
test('A body needs a moment to get going and room to stop', () => {
  const jog = change(0, PACE.jog),
    sprint = change(PACE.jog, 10.8),
    stopWalk = change(PACE.walk, 0),
    stopJog = change(PACE.jog, 0),
    stopSprint = change(10.8, 0);
  // Quick enough to feel direct, slow enough to have weight.
  assert.ok(jog.t > 0.15 && jog.t < 0.32, 'to a jog ' + jog.t.toFixed(2));
  assert.ok(sprint.t > 0.25 && sprint.t < 0.7, 'to a sprint ' + sprint.t.toFixed(2));
  assert.ok(stopWalk.way < 0.25, stopWalk.way.toFixed(2));
  assert.ok(stopJog.way > 0.6 && stopJog.way < 1.6, stopJog.way.toFixed(2));
  assert.ok(stopSprint.way > stopJog.way * 2 && stopSprint.way < 4, stopSprint.way.toFixed(2));
  for (const fps of [30, 144]) {
    assert.ok(Math.abs(change(0, PACE.jog, fps).t - jog.t) < 0.05);
    assert.ok(Math.abs(change(10.8, 0, fps).way - stopSprint.way) < 0.3);
  }
});
test('In the air there is little to push against', () => {
  const p = { vx: 0, vz: 6 };
  for (let i = 0; i < 30; i++) accelerate(p, 0, 0, 'air', 1 / 60);
  assert.ok(p.vz > 5, 'keeps the momentum of the run: ' + p.vz.toFixed(1));
});
test('Turning starts and ends softly but answers at once', () => {
  const f = footing();
  let yaw = 0;
  for (let i = 0; i < 6; i++) yaw += steer(f, 1, 1 / 60);
  assert.ok(yaw > 0.1, 'a tenth of a second is seen: ' + yaw.toFixed(2));
  let after = 0;
  for (let i = 0; i < 12; i++) after += steer(f, 0, 1 / 60);
  assert.ok(after < 0.16 && f.turn === 0, after.toFixed(2));
});
test('The higher the fall, the longer the way back to full speed', () => {
  const time = (impact: number) => {
    const f = { ...footing(), impact, landed: 0 };
    while (recovery(f) < 1 && f.landed < 3) f.landed += 1 / 60;
    return f.landed;
  };
  assert.equal(time(LANDING.soft - 1), 0);
  const [stumble, heavy, crash] = [LANDING.soft + 1, LANDING.hard + 1, LANDING.hurt + 1].map(time);
  assert.ok(stumble > 0.2 && heavy > stumble && crash > heavy && crash < 1.3, [stumble, heavy, crash].join(' '));
});
