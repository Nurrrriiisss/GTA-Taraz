import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { cabOf, fromCar } from '../bodywork';
import { TIMES, timesOf } from '../boarding';
import { VEHICLE_SPECS } from '../tarazMapData';
import { getIn, getOut } from '../testkit';
import type { InputState, VehicleArchetypeId } from '../types';
import { createInitialSimState, createVehicle, stepSimulation, type WorldSimState } from '../vehiclePhysics';
import { boardingPose, doorAt, drivingSet } from './driving';
import { PlayerMotion } from './player';
import { draw, row } from './sheet';
import { at, FOOT, Frame, HAND, Pose, SIDES } from './skeleton';

const idle: InputState = { forward: false, backward: false, left: false, right: false, handbrake: false, sprint: false, interactJustPressed: false };
const CARS = Object.keys(VEHICLE_SPECS) as VehicleArchetypeId[];
/** An empty field with one car, and Nurislam beside it. */
function field(id: VehicleArchetypeId, aside = 1, ahead = 0) {
  const sim = createInitialSimState('playing');
  sim.npcs = [];
  sim.aabbs = [];
  const car = createVehicle('test', id, 0, 700, 0.6, 'none', false);
  sim.vehicles = [car];
  const p = sim.player,
    { width } = VEHICLE_SPECS[id],
    x = aside * (width / 2 + 1.1);
  Object.assign(p, {
    inVehicleId: null,
    x: car.x + x * Math.cos(0.6) + ahead * Math.sin(0.6),
    z: car.z - x * Math.sin(0.6) + ahead * Math.cos(0.6),
    yaw: 2,
    y: 0,
    vx: 0,
    vz: 0,
    isGrounded: true,
  });
  return { sim, car, p };
}
const step = (sim: WorldSimState, input: Partial<InputState> = {}) => stepSimulation(sim, { ...idle, ...input }, 1 / 60);

test('He walks to the driver’s door of every vehicle, also around it, and gets out on that side', () => {
  for (const id of CARS)
    for (const aside of [1, -1]) {
      const { sim, car, p } = field(id, aside);
      const seconds = getIn(sim);
      assert.equal(p.inVehicleId, car.id, `${id} from ${aside}`);
      const own = timesOf(car);
      assert.ok(seconds >= own.open + own.in - 0.05 && seconds < 5.2, `${id}: ${seconds.toFixed(2)} s`);
      getOut(sim);
      assert.equal(p.inVehicleId, null);
      const side = fromCar(car, p).x;
      assert.ok(id === 'city_bus' ? side < 0 : side > 0, `${id}: leaves on the wrong side`);
    }
});
test('Any key stops him on the way, a moving car throws him to the ground', () => {
  const { sim, p, car } = field('silk_sedan', -1);
  step(sim, { interactJustPressed: true });
  for (let i = 0; i < 10; i++) step(sim);
  assert.equal(p.boarding?.stage, 'go');
  step(sim, { backward: true });
  assert.equal(p.boarding, undefined);
  getIn(sim);
  car.vx = Math.sin(car.yaw) * 16;
  car.vz = Math.cos(car.yaw) * 16;
  step(sim, { interactJustPressed: true });
  assert.ok(p.tumble && p.tumble.car === car.id && !p.boarding);
  const speed = Math.hypot(p.shoveX!, p.shoveZ!);
  assert.ok(speed > 10, 'keeps the speed of the car: ' + speed.toFixed(1));
  const { x, z } = p;
  for (let i = 0; i < 200 && p.tumble; i++) step(sim, { forward: true });
  assert.ok(Math.hypot(p.x - x, p.z - z) > 4, 'slides on');
  assert.equal(p.tumble, undefined);
  // From a slow car he steps out normally.
  const slow = field('silk_sedan');
  getIn(slow.sim);
  slow.car.vz = 2;
  step(slow.sim, { interactJustPressed: true });
  assert.equal(slow.p.boarding?.stage, 'out');
});
test('Doors open before he sits down and close behind him', () => {
  const v = createVehicle('v', 'silk_sedan', 0, 0, 0, 'none', false),
    b = { car: 'v', side: 1 as const, spent: 0, held: '' };
  const enter = (stage: 'go' | 'open' | 'in', t: number) => doorAt(v, { ...b, act: 'enter', stage, t });
  assert.equal(enter('go', 0.4), 0);
  assert.ok(enter('open', 0.05) < 0.05);
  assert.ok(enter('open', TIMES.car.open) > 0.95);
  assert.equal(enter('in', 0.3), 1);
  const leave = (stage: 'out' | 'shut', t: number) => doorAt(v, { ...b, act: 'leave', stage, t });
  assert.ok(leave('out', 0) < 0.01 && leave('out', 0.4) > 0.95);
  assert.ok(leave('shut', TIMES.car.shut) < 0.01);
});
test('Getting in and out is one continuous movement that ends in the seat', () => {
  const pose = new Pose(),
    frame = new Frame(),
    spare = row();
  for (const id of CARS) {
    const v = createVehicle('v', id, 0, 0, 0, 'none', false),
      time = timesOf(v),
      { seat } = cabOf(id);
    for (const act of ['enter', 'leave'] as const) {
      const length = act === 'enter' ? time.open + time.in : time.out;
      let old: Vector3 | null = null;
      for (let t = 0; t <= length; t += 1 / 60) {
        const stage = act === 'leave' ? 'out' : t < time.open ? 'open' : 'in';
        draw(boardingPose(v, { car: 'v', act, side: id === 'city_bus' ? -1 : 1, stage, t: stage === 'in' ? t - time.open : t, spent: 0, held: '' }, spare), pose, frame);
        frame.solve(pose);
        const hips = frame.pos[0].clone();
        assert.ok(hips.toArray().every(Number.isFinite), id);
        if (old) assert.ok(hips.distanceTo(old) < 0.09, `${id} ${act}: hips jump ${hips.distanceTo(old).toFixed(2)} m at ${t.toFixed(2)}`);
        assert.ok(hips.y > 0.4, id);
        old = hips;
      }
      if (act === 'enter') assert.ok(Math.hypot(old!.x - seat.x, old!.z - seat.z) < 0.16, `${id}: ends beside the seat`);
    }
    assert.ok(drivingSet(v).seat.every(Number.isFinite));
  }
});
test('Behind the wheel: hips in the seat, hands on the rim, eyes back when reversing', () => {
  for (const id of CARS) {
    const { sim, car } = field(id),
      m = new PlayerMotion(),
      { seat } = cabOf(id),
      { wheel } = seat;
    getIn(sim);
    const run = (n: number, change?: () => void) => {
      change?.();
      for (let i = 0; i < n; i++) m.update(sim, 1 / 60);
    };
    run(90, () => (car.steerAngle = 0));
    const { pos } = m.actor.frame,
      off = (i: number, x: number, y: number, z: number) => pos[i].distanceTo(new Vector3(x, y, z));
    assert.equal(m.machine.now.name, VEHICLE_SPECS[id].twoWheels ? 'ride' : 'drive');
    assert.ok(Math.hypot(pos[0].x - seat.x, pos[0].z - seat.z) < 0.2, id + ': seat');
    for (const s of SIDES) {
      const d = off(HAND[s], wheel.x, wheel.y, wheel.z);
      assert.ok(Math.abs(d - wheel.r) < 0.16, `${id}: hand ${d.toFixed(2)} m from the middle of a wheel of ${wheel.r}`);
      if (!VEHICLE_SPECS[id].twoWheels) assert.ok(pos[FOOT[s]].y > seat.floor - 0.1, id + ': feet inside');
    }
    if (VEHICLE_SPECS[id].twoWheels) {
      // One foot on the ground while it stands, both up when it rolls.
      assert.ok(pos[FOOT[1]].y < 0.13 && pos[FOOT[0]].y > 0.2, `${id}: ${pos[FOOT[1]].y.toFixed(2)}`);
      run(60, () => (car.vz = 6));
      assert.ok(m.actor.frame.pos[FOOT[1]].y > 0.2, id + ': foot up');
      continue;
    }
    const left = pos[HAND[1]].clone();
    run(60, () => (car.steerAngle = 0.4));
    assert.ok(pos[HAND[1]].distanceTo(left) > 0.05, id + ': hands turn with the wheel');
    const nose = () => new Vector3(0, 0, 1).applyQuaternion(m.actor.frame.rot[at.head]);
    run(60, () => (car.steerAngle = 0));
    assert.ok(nose().z > 0.8, id + ': looks ahead');
    run(90, () => {
      car.throttle = -0.8;
      car.vx = -Math.sin(car.yaw) * 4;
      car.vz = -Math.cos(car.yaw) * 4;
    });
    assert.ok(nose().z < 0 && nose().x < 0, `${id}: looks over the right shoulder, ${nose().z.toFixed(2)}`);
  }
});
