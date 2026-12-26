import test from 'node:test';
import assert from 'node:assert/strict';
import { Group } from 'three';
import {
  BEAT,
  CAMPUS,
  PLATFORM,
  TRAIN_REVEAL,
  TABLE,
  NIGHT,
  TUNNEL,
  SUNRISE,
  STEPPE,
  SNAPSHOT,
  AERIAL,
  OUTSKIRTS,
  SIGHTS,
  ARRIVAL_START,
  TRAIN_STOP,
  STEP_OUT,
  FOLLOW_SHOT,
  INTRO_LENGTH,
} from './introTiming';
import { railDistance, stationMetres, trainDistance } from './transit';
import { approachDistance, animateExpress } from './train';
import { ARRIVAL_POS, CITY_GUIDE, stationPoint } from './tarazMapData';
import { createInitialSimState, stepSimulation, finishIntro, stepIntroCutscene } from './vehiclePhysics';
import { driveRoute } from './navigation';

const scenes = [
  0,
  CAMPUS,
  PLATFORM,
  TRAIN_REVEAL,
  TABLE,
  NIGHT,
  TUNNEL,
  SUNRISE,
  STEPPE,
  SNAPSHOT,
  AERIAL,
  OUTSKIRTS,
  SIGHTS,
  ARRIVAL_START,
  TRAIN_STOP,
  STEP_OUT,
  FOLLOW_SHOT,
  INTRO_LENGTH,
];

test('The new sequence reaches the main theme and the platform in a single playthrough', () => {
  const sim = createInitialSimState('intro');
  assert.equal(SUNRISE, 29.5);
  assert.equal(INTRO_LENGTH, 64);
  for (let i = 1; i < scenes.length; i++) {
    const delta = scenes[i] - scenes[i - 1];
    assert.ok(delta > 0);
    const last = i === scenes.length - 1;
    assert.equal(stepIntroCutscene(sim, delta), last);
    assert.equal(sim.phase, last ? 'playing' : 'intro');
    assert.equal(sim.introElapsed, scenes[i]);
  }
  assert.equal(stepIntroCutscene(sim, 0.02), false);
  assert.equal(sim.introElapsed, INTRO_LENGTH);
});

test('Every cut of the film falls on a beat of the song', () => {
  for (const at of [CAMPUS, PLATFORM, ...scenes.slice(3, 15)]) {
    if (at === STEP_OUT) continue;
    const beats = (at - TRAIN_REVEAL) / BEAT;
    assert.ok(Math.abs(beats - Math.round(beats)) < 0.09, `${at} s is off the beat`);
  }
});

test('The same coach brakes at platform 1, opens, closes, then leaves without jumping', () => {
  const sim = createInitialSimState('intro');
  const consist = new Group();
  for (let i = 0; i < 5; i++) consist.add(new Group());
  const door = new Group();
  door.name = 'platform-door';
  consist.children[2].add(door);
  let d = approachDistance(ARRIVAL_START);
  for (let t = ARRIVAL_START; t < TRAIN_STOP; t += 0.01) {
    const next = approachDistance(t);
    assert.ok(next >= stationMetres && next <= d);
    d = next;
  }
  stepIntroCutscene(sim, STEP_OUT + 0.3);
  animateExpress(consist, sim);
  const coach = consist.children[2];
  const stop = stationPoint(0, 0);
  assert.ok(Math.hypot(coach.position.x - stop.x, coach.position.z - stop.z) < 0.01);
  assert.ok(door.position.x < -1.5);
  const pose = coach.position.clone();
  stepIntroCutscene(sim, FOLLOW_SHOT - sim.introElapsed);
  animateExpress(consist, sim);
  assert.equal(sim.phase, 'intro');
  assert.equal(Math.abs(door.position.x), 0);
  stepIntroCutscene(sim, INTRO_LENGTH - sim.introElapsed + 0.01);
  animateExpress(consist, sim);
  assert.equal(sim.phase, 'playing');
  assert.equal(Math.abs(door.position.x), 0);
  assert.ok(pose.distanceTo(coach.position) < 0.01);
  assert.ok(trainDistance(2) < stationMetres);
});

test('Skip leaves the students on foot with an unobstructed walk from the train to the square', () => {
  for (const t of [...scenes.slice(0, -1), INTRO_LENGTH - 0.02]) {
    const sim = createInitialSimState('intro');
    stepIntroCutscene(sim, t);
    finishIntro(sim);
    const p = sim.player,
      d = sim.npcs.find((n) => n.id === 'npc_dimash')!;
    assert.equal(p.inVehicleId, null);
    assert.ok(Math.hypot(p.x - ARRIVAL_POS.x, p.z - ARRIVAL_POS.z) < 0.001);
    assert.ok(railDistance(p.x, p.z) > 7 && railDistance(d.x, d.z) > 7);
    for (let i = 0; i < 120; i++)
      stepSimulation(
        sim,
        {
          forward: true,
          backward: false,
          left: false,
          right: false,
          handbrake: false,
          sprint: false,
          interactJustPressed: false,
        },
        1 / 30
      );
    assert.ok(railDistance(p.x, p.z) > 30);
  }
  const station = CITY_GUIDE.find((place) => place.id === 'taraz_rail')!;
  assert.ok(driveRoute({ x: 180, z: -800 }, station).length >= 2);
});
