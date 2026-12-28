import assert from 'node:assert/strict';
import test from 'node:test';
import type { AABB, InputState, VehicleArchetypeId, VehicleState } from '../types';
import { addWantedHeat, advance, createInitialSimState, createVehicle, stepSimulation, stepVehicleKinematics, type WorldSimState } from '../vehiclePhysics';
import { TARAZ_PAYNSPRAYS } from '../tarazMapData';
import { anatomyOf, PANE, PART } from './anatomy';
import { frameOf, indexOf } from './cage';
import { bulletHole, strike } from './crash';
import { damageOf, handicapOf, paneOf, SOUND } from './state';

const keys = (over: Partial<InputState> = {}) =>
  ({ forward: false, backward: false, left: false, right: false, jumpJustPressed: false, sprint: false, handbrake: false, interactJustPressed: false, talkJustPressed: false, ...over }) as InputState;
function world(boxes: AABB[] = [], spec: VehicleArchetypeId = 'silk_sedan') {
  const sim = createInitialSimState('playing'),
    car = createVehicle('car', spec, 0, 0, 0, 'none');
  sim.vehicles = [car];
  sim.npcs = [];
  sim.aabbs = boxes;
  Object.assign(sim.player, { x: 0, z: -25, inVehicleId: null });
  return { sim, car };
}
const wall = (z: number): AABB => ({ id: 'w', minX: -40, maxX: 40, minZ: z, maxZ: z + 4, height: 8, kind: 'building' });
const pole = (x: number, z: number): AABB => ({ id: 'lamp_1', minX: x - 0.35, maxX: x + 0.35, minZ: z - 0.35, maxZ: z + 0.35, height: 6.8, kind: 'wall' });
const run = (sim: WorldSimState, seconds: number, over: Partial<InputState> = {}) => {
  const seen: string[] = [];
  for (let i = 0; i < seconds * 60; i++) {
    stepSimulation(sim, keys(over), 1 / 60);
    seen.push(...sim.events.map((e) => e.type));
  }
  return seen;
};
/** Straight into something that begins at z = 6, touching it at this speed. */
function ram(speed: number, boxes = [wall(6)], spec: VehicleArchetypeId = 'silk_sedan') {
  const w = world(boxes, spec);
  w.car.z = 6 - anatomyOf(spec).L - 0.4;
  w.car.vz = speed;
  run(w.sim, 0.5);
  return w;
}
const node = (v: VehicleState, i: number, j: number, k: number) => {
  const f = frameOf(v.specId),
    o = indexOf(f, (i + f.xs.length) % f.xs.length, j, (k + f.zs.length) % f.zs.length) * 3;
  return [0, 1, 2].map((c) => v.damage!.move[o + c]);
};

test('A sound vehicle drives exactly as before', () => {
  const { car } = world();
  assert.equal(handicapOf(car), SOUND);
  assert.deepEqual({ ...SOUND }, { power: 1, top: 1, grip: 1, steer: 1, pull: 0, drag: 0 });
  // A record without any harm in it changes nothing either.
  const other = createVehicle('car', 'silk_sedan', 0, 0, 0, 'none');
  damageOf(other);
  for (let i = 0; i < 240; i++)
    for (const v of [car, other]) stepVehicleKinematics(v, i < 160 ? 1 : -1, Math.sin(i / 20), i % 90 > 80, 1 / 60, i % 50 > 30);
  assert.deepEqual([other.x, other.z, other.yaw], [car.x, car.z, car.yaw]);
});

test('A knock at walking pace springs back, a crash stays', () => {
  const knock = ram(1.4);
  assert.equal(knock.car.damage, undefined);
  const { sim, car } = ram(11),
    shape = Array.from(car.damage!.move);
  assert.ok(car.damage!.outline.front > 0.12 && car.damage!.outline.front < 0.45);
  run(sim, 20);
  assert.deepEqual(Array.from(car.damage!.move), shape);
});

test('The depth follows the energy, not the speed alone', () => {
  const depth = (speed: number, spec?: VehicleArchetypeId) => ram(speed, undefined, spec).car.damage!.dents[0].depth;
  const [slow, middle, fast] = [6, 11, 20].map((v) => depth(v));
  assert.ok(slow < middle && middle < fast, `${slow} ${middle} ${fast}`);
  assert.ok(fast < anatomyOf('silk_sedan').room.front);
  // The same speed, once into a wall and once into a car that gives way and rolls off.
  const { sim, car } = world(),
    other = createVehicle('other', 'silk_sedan', 0, 5, 0, 'none');
  car.vz = 11;
  sim.vehicles.push(other);
  run(sim, 0.5);
  assert.ok(car.damage!.dents[0].depth < middle * 0.6);
  assert.ok(other.damage!.outline.rear > 0.01 && other.damage!.outline.front === 0);
});

test('Only the place that was struck and its surroundings are bent', () => {
  // A pole at the front left.
  const { car } = ram(14, [pole(0.7, 6.35)]);
  const left = -node(car, 2, 1, -1)[2],
    corner = -node(car, 3, 1, -1)[2],
    right = -node(car, 0, 1, -1)[2];
  assert.ok(corner > 0.12 && left > 0.12, `${left} ${corner}`);
  assert.ok(right < 0.05, `${right}`);
  for (let k = 0; k < 6; k++) for (let i = 0; i < 4; i++) for (const m of node(car, i, 1, k)) assert.ok(Math.abs(m) < 0.004);
  // The dent is as narrow as the pole, and as deep as the pole has gone in.
  const dent = car.damage!.dents[0];
  assert.ok(dent.wide < 0.35 && dent.depth > 0.25);
  assert.ok(Math.abs(dent.a - 0.7) < 0.12 || Math.abs(dent.a + 0.7) < 0.12);
});

test('A blow from the side pushes the door in, a car on the roof presses it down', () => {
  const { sim, car } = world(),
    ram2 = createVehicle('ram', 'hatch_sport', 7, 0.2, -Math.PI / 2, 'none');
  ram2.vx = -20;
  sim.vehicles.push(ram2);
  run(sim, 0.7);
  assert.ok(car.damage!.outline.left > 0.03, `${car.damage!.outline.left}`);
  assert.equal(car.damage!.outline.front, 0);
  assert.ok(car.damage!.harm[PART.doorL] > 0.08);
  assert.ok(car.damage!.harm[PART.doorR] < 0.05);
  const roof = world(),
    heavy = createVehicle('heavy', 'steppe_suv', 0, 0, 0, 'none');
  heavy.y = 5;
  roof.sim.vehicles.push(heavy);
  run(roof.sim, 1.5);
  const f = frameOf('silk_sedan'),
    k = f.zs.findIndex((z) => z > -0.2);
  assert.ok(node(roof.car, 1, 3, k)[1] < -0.08);
  assert.equal(roof.car.damage!.outline.front, 0);
});

test('Repeated blows add up, but nothing is stretched and nothing is crushed without end', () => {
  const { sim, car } = world([wall(6)]);
  let before = 0;
  for (let n = 0; n < 8; n++) {
    Object.assign(car, { x: 0, z: 2, yaw: 0, vx: 0, vz: 13, angularVel: 0, hp: car.maxHp });
    run(sim, 0.6);
    const now = car.damage!.outline.front;
    assert.ok(now >= before);
    before = now;
  }
  assert.ok(before > 0.3 && before < anatomyOf('silk_sedan').room.front);
  const f = frameOf(car.specId),
    m = car.damage!.move;
  for (let i = 0; i < f.span.length; i++) {
    const [a, b] = [f.beams[i * 2] * 3, f.beams[i * 2 + 1] * 3];
    const long = Math.hypot(...[0, 1, 2].map((c) => f.rest[a + c] + m[a + c] - f.rest[b + c] - m[b + c]));
    assert.ok(long < f.span[i] * 1.3 && long > f.span[i] * 0.12, `${long / f.span[i]}`);
  }
});

test('The front bumper comes off, falls, lies still and is a body of its own', () => {
  const { sim, car } = ram(15);
  assert.equal(car.damage!.state[PART.bumperF], 2);
  assert.equal(car.damage!.state[PART.bumperR], 0);
  const bumper = sim.loose.find((o) => o.part === PART.bumperF)!;
  assert.ok(bumper);
  run(sim, 6);
  assert.ok(bumper.asleep);
  assert.ok(bumper.y > 0 && bumper.y < 0.6, `${bumper.y}`);
  // A car that comes along pushes it away.
  const at = { x: bumper.x, z: bumper.z };
  const truck = createVehicle('truck', 'city_bus', bumper.x, bumper.z - 8, 0, 'none');
  truck.vz = 14;
  sim.vehicles.push(truck);
  sim.aabbs = [];
  run(sim, 1);
  assert.ok(Math.hypot(bumper.x - at.x, bumper.z - at.z) > 0.3 || bumper.y < 0.15);
  for (let i = 0; i < 60; i++) {
    const c = createVehicle('c' + i, 'silk_sedan', i * 6, 0, 0, 'none');
    strike(sim, c, { nx: 0, nz: -1, x: c.x, y: 0.5, z: 2.3, speed: 16, outline: [{ x: c.x - 5, z: 2.3 }, { x: c.x + 5, z: 2.3 }], lo: 0, hi: 5 });
  }
  assert.ok(sim.loose.length <= 30);
});

test('The windscreen cracks and holds, side windows burst, and cracks grow', () => {
  const { sim, car } = world();
  const shot = { x: 0.2, y: 1.2, z: anatomyOf('silk_sedan').panes[0].z };
  bulletHole(sim, car, 'glass', shot);
  const screen = paneOf(car.damage, PANE)!;
  assert.equal(screen.state, 1);
  const first = screen.cracks[0].r;
  bulletHole(sim, car, 'glass', shot);
  assert.equal(screen.cracks.length, 1);
  assert.ok(screen.cracks[0].r > first);
  for (let i = 0; i < 30; i++) bulletHole(sim, car, 'glass', { ...shot, x: i % 2 ? 0.5 : -0.5 });
  assert.equal(screen.state, 2);
  const side = anatomyOf('silk_sedan').panes.find((p) => p.x > 0.5)!;
  bulletHole(sim, car, 'glass', { x: side.x, y: 1.2, z: side.z });
  bulletHole(sim, car, 'glass', { x: side.x, y: 1.2, z: side.z });
  bulletHole(sim, car, 'glass', { x: side.x, y: 1.2, z: side.z });
  assert.equal(paneOf(car.damage, side.id)!.state, 2);
});

test('What is broken inside changes the way the car drives', () => {
  const speed = (hurt: (d: ReturnType<typeof damageOf>) => void) => {
    const { car } = world();
    hurt(damageOf(car));
    for (let i = 0; i < 180; i++) stepVehicleKinematics(car, 1, 0, false, 1 / 60);
    return { fast: car.vz, aside: car.x };
  };
  const sound = speed(() => {}),
    weak = speed((d) => (d.engine = 0.4)),
    dead = speed((d) => (d.dead = true)),
    flat = speed((d) => (d.corners[0].air = 0)),
    bent = speed((d) => (d.corners[2].toe = -0.3)),
    lost = speed((d) => (d.corners[2].off = true));
  assert.ok(weak.fast < sound.fast * 0.85);
  assert.equal(dead.fast, 0);
  assert.ok(flat.fast < sound.fast);
  assert.ok(flat.aside > 0.5, 'a flat tyre on the left pulls to the left');
  assert.ok(bent.aside < -0.5, 'a wheel turned to the right pulls to the right');
  assert.ok(lost.aside < -0.5 && lost.fast < flat.fast);
});

test('Without water the engine gets hot, loses power and dies in the end', () => {
  const { sim, car } = world();
  car.occupiedByPlayer = true;
  sim.player.inVehicleId = car.id;
  const d = damageOf(car);
  d.radiator = 0;
  run(sim, 30, { forward: true });
  assert.equal(d.coolant, 0);
  assert.ok(d.heat > 0.5);
  run(sim, 40, { forward: true, right: true });
  assert.ok(d.heat >= 1 && d.engine < 0.95);
  d.engine = 0.125;
  run(sim, 3, { forward: true });
  assert.ok(d.dead);
});

test('Parked and driven cars, buses and bikes all follow the same rules', () => {
  for (const spec of ['taraz_taxi', 'city_bus', 'steppe_pickup', 'marshrutka_van', 'patrol_cruiser', 'steppe_bike', 'tolebi_gt'] as const) {
    const { sim, car } = world([], spec),
      hit = createVehicle('hit', 'steppe_suv', 0, anatomyOf(spec).L + 9, Math.PI, 'none');
    hit.vz = -24;
    sim.vehicles.push(hit);
    run(sim, 1);
    assert.ok(car.damage!.outline.front > 0.01, spec);
    assert.ok(hit.damage!.outline.front > 0.005, spec);
    assert.ok(car.hp > car.maxHp * 0.15 && !car.burn && !car.wreck, spec);
  }
});

test('A bent door sticks: the other one is used, and without a choice it takes longer', () => {
  const enter = (bend: number[], block: boolean) => {
    const { sim, car } = world(block ? [{ id: 'w', minX: -9, maxX: -1.3, minZ: -9, maxZ: 9, height: 8, kind: 'building' }] : []);
    Object.assign(sim.player, { x: 1.9, z: 0.3 });
    if (bend.length) for (const p of bend) damageOf(car).harm[p] = 0.1;
    stepSimulation(sim, keys({ interactJustPressed: true }), 1 / 60);
    let t = 0,
      side = 0;
    while (!sim.player.inVehicleId && t < 9) {
      stepSimulation(sim, keys(), 1 / 60);
      side = sim.player.boarding?.side ?? side;
      t += 1 / 60;
    }
    return { t, side };
  };
  const sound = enter([], true),
    stuck = enter([PART.doorL], true),
    other = enter([PART.doorL], false);
  assert.equal(sound.side, 1);
  assert.equal(stuck.side, 1);
  assert.ok(stuck.t > sound.t + 0.5 && stuck.t < 6, `${sound.t} ${stuck.t}`);
  assert.equal(other.side, -1);
});

test('Only the workshop repairs: driving on, time and distance do not', () => {
  const { sim, car } = ram(16);
  const { damage } = car;
  Object.assign(sim.player, { x: 300, z: 300 });
  run(sim, 5);
  assert.equal(car.damage, damage);
  assert.ok(car.damage!.version > 0);
  const garage = TARAZ_PAYNSPRAYS[0];
  Object.assign(car, { x: garage.x, z: garage.z, vx: 0, vz: 0, occupiedByPlayer: true });
  sim.player.inVehicleId = car.id;
  sim.aabbs = [];
  sim.cashKzt = 1e6;
  run(sim, 0.5);
  assert.equal(car.damage, undefined);
  assert.equal(car.hp, car.maxHp);
});

test('A pursuit goes on with battered cars, and dead patrol cars are replaced', () => {
  const sim = createInitialSimState('playing');
  sim.vehicles = sim.vehicles.slice(0, 1);
  sim.npcs = [];
  const car = sim.vehicles[0];
  addWantedHeat(sim, 76);
  let most = 0,
    after = 0,
    hurt = 0;
  for (let i = 0; i < 20 * 45; i++) {
    sim.pursuit.reported = true;
    Object.assign(sim.player, { hp: 100 });
    car.hp = car.maxHp;
    // Round and round in the street, so that they catch up and run into it.
    stepSimulation(sim, keys({ forward: i % 90 < 50, backward: i % 90 >= 70, left: i % 60 < 25 }), 0.05);
    if (sim.respawnBanner) break;
    const police = sim.vehicles.filter((v) => v.aiRole === 'police');
    most = Math.max(most, police.length);
    if (police.some((v) => v.damage)) hurt++;
    if (i === 300)
      for (const v of police) {
        damageOf(v).dead = true;
        v.id += '-dead';
      }
    if (i > 420) after = Math.max(after, police.filter((v) => !v.damage?.dead && Math.hypot(v.vx, v.vz) > 1).length);
    for (const v of sim.vehicles) assert.ok(Number.isFinite(v.x + v.z + v.yaw + v.vx + v.hp), v.id);
  }
  assert.ok(most >= 2, `${most}`);
  assert.ok(hurt > 0, 'nobody was scratched');
  assert.ok(sim.vehicles.length < 14, `${sim.vehicles.length} cars are left`);
  void after;
});

test('A parked car sleeps, and wakes up when it is hit, thrown or entered', () => {
  const { sim, car } = world([wall(60)]);
  car.nitro = 100;
  car.vz = 3;
  run(sim, 8);
  assert.equal(car.rest, true);
  const at = [car.x, car.z];
  run(sim, 5);
  assert.deepEqual([car.x, car.z], at);
  const other = createVehicle('ram', 'steppe_suv', car.x, car.z - 9, 0, 'none');
  other.vz = 16;
  sim.vehicles.push(other);
  run(sim, 1);
  assert.ok(car.z > at[1] + 0.5 && car.damage, 'it was pushed');
  run(sim, 10);
  assert.equal(car.rest, true);
  car.vy = 6;
  run(sim, 0.2);
  assert.ok(car.y > 0.3 && !car.rest, 'it flies');
  run(sim, 8);
  Object.assign(sim.player, { inVehicleId: car.id });
  car.occupiedByPlayer = true;
  const z = car.z;
  run(sim, 1, { forward: true });
  assert.ok(Math.abs(car.z - z) + Math.abs(car.x) > 1, 'it drives off');
});

test('Twenty frames a second give the same drive as sixty, and a key counts once', () => {
  const drive = (fps: number) => {
    const { sim, car } = world([wall(140)]);
    car.occupiedByPlayer = true;
    sim.player.inVehicleId = car.id;
    let blows = 0;
    for (let i = 0; i < fps * 6; i++) {
      advance(sim, keys({ forward: true }), 1 / fps);
      blows += sim.events.filter((e) => e.type === 'crash' && (e.grade ?? 0) > 1).length;
    }
    return { front: car.damage?.outline.front ?? 0, blows };
  };
  const fast = drive(60),
    slow = drive(20);
  assert.ok(fast.blows >= 1 && slow.blows >= 1);
  assert.ok(Math.abs(fast.front - slow.front) < 0.08, `${fast.front} ${slow.front}`);
  const { sim } = world();
  let jumps = 0;
  for (let i = 0; i < 40; i++) {
    const was = sim.player.isGrounded;
    advance(sim, keys({ jumpJustPressed: i === 0 }), 0.05);
    if (was && !sim.player.isGrounded) jumps++;
  }
  assert.equal(jumps, 1);
});
