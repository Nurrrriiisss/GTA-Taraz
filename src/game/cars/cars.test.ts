import assert from 'node:assert/strict';
import test from 'node:test';
import { anatomyOf } from '../damage/anatomy';
import { strike } from '../damage/crash';
import { FLEET } from '../response';
import { VEHICLE_SPECS } from '../tarazMapData';
import { createInitialSimState, createVehicle } from '../vehiclePhysics';
import { Bodywork } from './bend';
import { makeDense, shrink, SPAN, type Dense } from './dense';
import { ROOM } from './fleetView';
import { fullHeap, kitOf, KIND, plainHeap, type Corners } from './kit';

const specs = [...Object.values(VEHICLE_SPECS), FLEET.tactical, FLEET.interceptor, FLEET.guard];
const finish = (id: Parameters<typeof makeDense>[0], heap: Corners, coarse?: number): Dense => {
  const run = makeDense(id, heap, coarse);
  for (;;) {
    const r = run.next();
    if (r.done) return r.value;
  }
};
const sedan = finish('silk_sedan', fullHeap(VEHICLE_SPECS.silk_sedan));

test('Every vehicle becomes simpler with the distance and fits into its place', () => {
  for (const spec of specs) {
    const { levels } = kitOf(spec),
      [full, middle, far] = levels.map((l) => l.index.length / 3);
    assert.ok(middle < full * 0.72 && far < middle * 0.95, `${spec.name} ${full} ${middle} ${far}`);
    if (!spec.twoWheels) assert.ok(far < 1050, `${spec.name} ${far}`);
    const top = Math.max(...levels[0].position.map(Math.abs));
    assert.ok(top < SPAN, `${spec.name} is larger than the numbers reach: ${top}`);
    // Seen from afar it is as long and as high as from close by.
    const size = (p: Float32Array, axis: number) => Math.max(...p.filter((_, i) => i % 3 === axis)) - Math.min(...p.filter((_, i) => i % 3 === axis));
    for (const axis of [1, 2]) assert.ok(Math.abs(size(levels[0].position, axis) - size(levels[2].position, axis)) < 0.36, `${spec.name} ${axis}`);
  }
  for (const spec of [VEHICLE_SPECS.city_bus, FLEET.interceptor]) {
    const fine = finish(spec.id, fullHeap(spec)),
      plain = finish(spec.id, plainHeap(spec), 2.4);
    assert.ok(fine.count <= ROOM.fine[0] && fine.index.length <= ROOM.fine[1], `${spec.name} ${fine.count} ${fine.index.length}`);
    assert.ok(plain.count <= ROOM.plain[0] && plain.index.length <= ROOM.plain[1], `${spec.name} ${plain.count} ${plain.index.length}`);
  }
});

test('Doors, lids, lamps and panes of the model carry the numbers of the simulation', () => {
  for (const spec of specs) {
    if (spec.twoWheels) continue;
    const { kit, count } = kitOf(spec).levels[0],
      parts = new Set<number>(),
      panes = new Set<number>();
    for (let i = 0; i < count; i++) {
      parts.add(kit[i * 4 + 1]);
      if (kit[i * 4] === KIND.glass) panes.add(kit[i * 4 + 2]);
    }
    const b = anatomyOf(spec.id);
    for (const p of b.parts) assert.ok(parts.has(p.id), `${spec.name} has no ${p.name}`);
    for (const g of b.panes) assert.ok(panes.has(g.id), `${spec.name} has no pane ${g.id}`);
  }
});

/** A blow against a sedan and the shape it leaves. `angle` 0 comes from ahead, 90 from the left. */
function dented(angle: number, x: number, z: number, speed: number, wide = 4) {
  const sim = createInitialSimState('playing'),
    car = createVehicle('c', 'silk_sedan', 0, 0, 0, 'none'),
    a = (angle * Math.PI) / 180,
    nx = Math.sin(a),
    nz = Math.cos(a);
  strike(sim, car, { nx: -nx, nz: -nz, x, y: 0.6, z, speed, outline: [[-wide, 0], [wide, 0], [0, 1]].map(([u, q]) => ({ x: x + nz * u + nx * q, z: z - nx * u + nz * q })), lo: 0, hi: 3 });
  const work = new Bodywork(sedan);
  assert.equal(work.follow(car.damage!, true), true);
  return { car, work };
}
const moved = (w: Bodywork, i: number) => Math.hypot(...[0, 1, 2].map((k) => w.goal[i * 3 + k] - sedan.rest[i * 3 + k]));

test('Only the metal around the blow moves, and nothing ends up behind the wall', () => {
  const { L, W } = anatomyOf('silk_sedan'),
    { car, work } = dented(0, 0, L, 13),
    dent = car.damage!.dents[0];
  let deepest = 0;
  for (let i = 0; i < sedan.count; i++) {
    const z = sedan.rest[i * 3 + 2],
      part = sedan.kit[i * 4 + 1];
    if (z < 0) assert.ok(moved(work, i) < 0.02, `a vertex at ${z} moved by ${moved(work, i)}`);
    deepest = Math.max(deepest, moved(work, i));
    // Lamps and the bumper lie outside the box of the body, so they may stand out a little.
    if (part === 0 && sedan.soft[i] === 1) assert.ok(work.goal[i * 3 + 2] < L - dent.depth + 0.1, `${work.goal[i * 3 + 2]}`);
    assert.ok(Math.abs(work.goal[i * 3]) < W + 0.4 && work.goal[i * 3 + 1] > -0.01, `${[...work.goal.slice(i * 3, i * 3 + 3)]}`);
  }
  assert.ok(deepest > dent.depth * 0.8 && deepest < dent.depth * 1.9, `${deepest} ${dent.depth}`);
});

test('Two blows give two dents, and each is its own', () => {
  const { L, W } = anatomyOf('silk_sedan'),
    a = dented(0, 0.6, L, 12, 0.1).work,
    b = dented(0, -0.6, L, 12, 0.1).work,
    c = dented(90, W, 0, 9, 0.9).work,
    mean = (w: Bodywork, pick: (x: number, z: number) => boolean) => {
      let sum = 0,
        n = 0;
      for (let i = 0; i < sedan.count; i++)
        if (sedan.soft[i] === 1 && pick(sedan.rest[i * 3], sedan.rest[i * 3 + 2])) {
          sum += moved(w, i);
          n++;
        }
      return sum / n;
    };
  const left = (x: number, z: number) => x > 0.35 && z > L - 0.4,
    right = (x: number, z: number) => x < -0.35 && z > L - 0.4,
    door = (x: number, z: number) => x > W - 0.1 && Math.abs(z) < 0.6;
  assert.ok(mean(a, left) > mean(a, right) * 2);
  assert.ok(mean(b, right) > mean(b, left) * 2);
  assert.ok(mean(c, door) > 0.04 && mean(a, door) < 0.01);
});

test('The surface stays closed: places that belong together move together', () => {
  const { L } = anatomyOf('silk_sedan'),
    { work } = dented(12, 0.2, L, 14),
    at = new Map<string, number>();
  let gaps = 0,
    pairs = 0;
  for (let i = 0; i < sedan.count; i++) {
    if (sedan.soft[i] !== 1) continue;
    const key = [0, 1, 2].map((k) => sedan.rest[i * 3 + k].toFixed(3)).join() + sedan.kit[i * 4 + 1],
      j = at.get(key);
    if (j === undefined) {
      at.set(key, i);
      continue;
    }
    pairs++;
    if (Math.hypot(...[0, 1, 2].map((k) => work.goal[i * 3 + k] - work.goal[j * 3 + k])) > 0.012) gaps++;
  }
  assert.ok(pairs > 500);
  assert.ok(gaps / pairs < 0.04, `${gaps} of ${pairs}`);
});

test('Metal gives way within a tenth of a second and springs back a little', () => {
  const { L } = anatomyOf('silk_sedan'),
    sim = createInitialSimState('playing'),
    car = createVehicle('c', 'silk_sedan', 0, 0, 0, 'none');
  strike(sim, car, { nx: 0, nz: -1, x: 0, y: 0.6, z: L, speed: 9, outline: [{ x: -4, z: L }, { x: 4, z: L }, { x: 0, z: L + 1 }], lo: 0, hi: 3 });
  const work = new Bodywork(sedan);
  work.follow(car.damage!);
  let nose = 0;
  for (let i = 0; i < sedan.count; i++) if (sedan.soft[i] === 1 && moved(work, i) > moved(work, nose)) nose = i;
  const to = new Int16Array(sedan.count * 4),
    way = () => {
      shrink(sedan.rest, to);
      work.show(to, 0);
      return Math.hypot(...[0, 1, 2].map((k) => (to[nose * 4 + k] / 32767) * SPAN - sedan.rest[nose * 3 + k]));
    },
    seen: number[] = [];
  for (let t = 0; t < 0.4; t += 1 / 60) {
    seen.push(way());
    work.step(1 / 60);
  }
  const end = moved(work, nose);
  assert.ok(seen[0] > end * 0.3 && seen[0] < end * 0.8);
  assert.ok(seen[5] > end * 0.95, `${seen}`);
  assert.ok(Math.max(...seen) > end * 1.02, 'it goes a little too far first');
  assert.ok(Math.abs(seen.at(-1)! - end) < 0.002);
  assert.equal(work.moving, false);
});
