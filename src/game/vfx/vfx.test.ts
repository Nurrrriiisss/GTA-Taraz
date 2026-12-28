import test from 'node:test';
import assert from 'node:assert/strict';
import { Color, PerspectiveCamera, Vector4 } from 'three';
import { ORDER } from '../render/quality';
import { FILMS, MARKS, SHEET, STRIPS } from './atlas';
import { Billows } from './billows';
import { Budget, roll } from './budget';
import { landing, speedAt, travel } from './drift';
import { burning } from './fires';
import { Lamps } from './lamps';
import * as looks from './looks';
import { Eye, Order, Pool } from './pool';
import { VFX } from './presets';
import { felt, Shake } from './shake';
import { Wind } from './wind';

test('a particle flies the same way as one that is moved in tiny steps', () => {
  const drag = 2.3,
    air = 1.7;
  let x = 4,
    v = 11;
  const h = 1e-4;
  for (let t = 0; t < 1.5; t += h) {
    v += -drag * (v - air) * h;
    x += v * h;
  }
  assert.ok(Math.abs(travel(4, 11, drag, air, 1.5) - x) < 2e-3);
  assert.ok(Math.abs(speedAt(11, drag, air, 1.5) - v) < 2e-3);
  // Without drag it is a straight line, and nothing is divided by zero.
  assert.equal(travel(1, 2, 0, 9, 3), 1 + 2 * 3);
});
test('sparks find the ground, smoke never comes down', () => {
  const t = landing(1, 4, 0.6, -9.8 / 0.6, 0);
  assert.ok(t > 0.6 && t < 1.6, String(t));
  assert.ok(Math.abs(travel(1, 4, 0.6, -9.8 / 0.6, t)) < 1e-3);
  assert.equal(landing(1, 2, 1, 0.8, 0), Infinity);
  assert.equal(landing(0, -1, 1, -3, 0), 0);
});
test('places for particles are used again and never run out', () => {
  const p = new Pool(100, 3);
  const size = p.data.length;
  for (let i = 0; i < 1000; i++) {
    const slot = p.take(i * 0.01, 0.5 + (i % 7) * 0.1);
    assert.ok(slot >= 0 && slot < 100);
    p.expire(i * 0.01);
    assert.ok(p.count <= 100);
    const live = [...p.live.subarray(0, p.count)];
    assert.equal(new Set(live).size, live.length);
  }
  assert.equal(p.data.length, size);
  p.expire(1e6);
  assert.equal(p.count, 0);
});
test('when it is full, the particle that is nearly over makes room', () => {
  const p = new Pool(4, 1);
  for (let i = 0; i < 4; i++) p.take(0, 10 + i * 10);
  // Lots are drawn, so not always the very oldest, but hardly ever the youngest.
  let youngest = 0;
  for (let i = 0; i < 200; i++) {
    const q = new Pool(4, 1);
    const slots = [10, 20, 30, 40].map((life) => q.take(0, life));
    if (q.take(0, 99) === slots[3]) youngest++;
  }
  assert.ok(youngest < 12, String(youngest));
});
test('particles are drawn from far to near', () => {
  const o = new Order(500),
    p = new Pool(500, 1),
    depth = Array.from({ length: 500 }, () => 0.3 + Math.random() * 150);
  o.begin();
  depth.forEach((d, i) => o.add(i, 0, d));
  assert.equal(o.write(p.pick), 500);
  const list = Array.from({ length: 500 }, (_, i) => depth[p.pick.getX(i)]);
  assert.equal(new Set(list).size, 500);
  for (let i = 1; i < 500; i++) assert.ok(list[i] < list[i - 1] * 1.04, `${list[i - 1]} before ${list[i]}`);
});
test('what is behind the camera or beside the picture is not drawn', () => {
  const camera = new PerspectiveCamera(60, 16 / 9),
    eye = new Eye();
  camera.position.set(10, 2, 10);
  camera.lookAt(10, 2, 30);
  camera.updateMatrixWorld();
  eye.look(camera);
  assert.ok(eye.sees(10, 2, 30, 0.5));
  assert.ok(!eye.sees(10, 2, 0, 1));
  assert.ok(!eye.sees(40, 2, 20, 1));
  assert.ok(eye.sees(40, 2, 20, 25), 'a big cloud reaches into the picture');
  assert.ok(!eye.sees(10, 40, 20, 2));
});
test('too many particles are thinned out at once and come back slowly', () => {
  const b = new Budget();
  for (let i = 0; i < 60; i++) b.update(1 / 60, 30, 10, 0.4, 1 / 60);
  assert.ok(b.load < 0.6, String(b.load));
  for (let i = 0; i < 600; i++) b.update(1 / 60, 90, 10, 1, 1 / 20);
  assert.ok(b.load >= 0.3, 'something is always left');
  for (let i = 0; i < 60; i++) b.update(1 / 60, 0, 10, 0, 1 / 60);
  assert.ok(b.load < 0.75);
  for (let i = 0; i < 600; i++) b.update(1 / 60, 0, 10, 0, 1 / 60);
  assert.equal(b.load, 1);
});
test('a slow picture thins effects out, but only while there are some', () => {
  const slow = (fill: number) => {
    const b = new Budget();
    for (let i = 0; i < 90; i++) b.update(1 / 30, fill, 10, 0.1, 1 / 30);
    return b.load;
  };
  assert.ok(slow(4) < 0.8);
  assert.equal(slow(0.2), 1);
});
test('inside thick smoke only so many layers are drawn', () => {
  const eye = new Eye(),
    camera = new PerspectiveCamera(60, 16 / 9),
    b = new Billows(900, {}),
    calm = { x: 0, z: 0 };
  camera.position.set(0, 1.6, 0);
  camera.lookAt(0, 1.6, 10);
  camera.updateMatrixWorld();
  eye.look(camera);
  const smoke = { ...looks.SOOT, life: [60, 60] as const, lift: 0, swirl: 0 };
  // A little smoke is left alone.
  for (let i = 0; i < 6; i++) b.emit(0, smoke, 0, 1.6, 2.5, 0, 0, 0, calm, 1.5, 1, -1e3, -20);
  for (let i = 0; i < 40; i++) b.prepare(0.1 + i / 60, eye, 12);
  assert.equal(b.drawn, 6);
  assert.equal(b.covered, b.fill);
  for (let i = 0; i < 500; i++) b.emit(0, smoke, (Math.random() - 0.5) * 6, 1.6, 2 + Math.random() * 6, 0, 0, 0, calm, 1.5, 1, -1e3, -20);
  let frames = 0;
  for (let i = 0; i < 60; i++) {
    b.prepare(1 + i / 60, eye, 12);
    if (b.covered > b.fill * 0.4) frames++;
  }
  assert.ok(b.fill > 60, String(b.fill));
  assert.ok(b.covered < b.fill * 0.4, `${b.covered} of ${b.fill}`);
  assert.ok(frames < 30, String(frames));
  // The same ones stay away from frame to frame.
  const list = () => [...(b.pool.pick.array as Float32Array).subarray(0, b.drawn * 2)].filter((_, i) => i % 2 === 0).sort((p, q) => p - q);
  const before = list();
  b.prepare(2.02, eye, 12);
  const after = new Set(list());
  assert.ok(before.filter((s) => !after.has(s)).length < 4);
});
test('rounding is right on average', () => {
  let sum = 0;
  for (let i = 0; i < 1000; i++) sum += roll(2.3, () => (i + 0.5) / 1000);
  assert.ok(Math.abs(sum / 1000 - 2.3) < 0.01);
});
test('only the lamps that matter are lit, and they go out by themselves', () => {
  const eye = new Eye(),
    camera = new PerspectiveCamera(60, 1);
  camera.lookAt(0, 0, 10);
  camera.updateMatrixWorld();
  eye.look(camera);
  const lamps = new Lamps(),
    at = Array.from({ length: 8 }, () => new Vector4()),
    color = Array.from({ length: 8 }, () => new Color());
  for (let i = 0; i < 12; i++) lamps.flash(0, 0, 0, 5 + i * 6, 20, 10, 8, 5, 0.2);
  assert.equal(lamps.shine(0.05, eye, 3, at, color, 0), 3);
  assert.deepEqual([at[0].z, at[1].z, at[2].z], [5, 11, 17]);
  assert.equal(lamps.shine(0.05, eye, 8, at, color, 6), 8, 'places of the street lamps are kept');
  assert.equal(lamps.shine(0.3, eye, 8, at, color, 0), 0);
  // A flame has to be renewed in every frame.
  lamps.burn(1, 0, 0, 6, 9, 3, 1, 0, 0.5);
  assert.equal(lamps.shine(1, eye, 8, at, color, 0), 1);
  assert.equal(lamps.shine(1, eye, 8, at, color, 0), 0);
  // Behind the camera and out of reach.
  lamps.flash(2, 0, 0, -60, 10, 9, 9, 9, 1);
  assert.equal(lamps.shine(2, eye, 8, at, color, 0), 0);
});
test('a blast is felt by distance and size', () => {
  let before = 2;
  for (const d of [0, 5, 10, 20, 40, 80, 120]) {
    const k = felt(1, d);
    assert.ok(k < before, String(d));
    before = k;
  }
  assert.ok(felt(1, 2) > 0.8);
  assert.ok(felt(1, 60) < 0.08);
  assert.equal(felt(1, 200), 0);
  assert.ok(felt(1.55, 25) > felt(0.65, 25));
});
test('the camera shakes the same way at any frame rate, within limits, and comes to rest', (t) => {
  t.mock.method(Math, 'random', () => 0.4);
  const at = (hz: number, seconds: number, power = 1) => {
    const s = new Shake(),
      c = new PerspectiveCamera();
    s.blast(0, power, 3, 0, 0, 0);
    s.kick(0.01, 0.003, 0.02);
    for (let i = 1; i <= Math.round(seconds * hz); i++) {
      c.position.set(0, 0, 0);
      c.quaternion.identity();
      s.apply(c, i / hz, 1 / hz);
    }
    return [c.quaternion.x, c.quaternion.y, c.quaternion.z, c.position.x, c.position.z];
  };
  for (const time of [0.1, 0.2, 0.5]) {
    const a = at(30, time);
    for (const hz of [60, 120, 240]) at(hz, time).forEach((v, i) => assert.ok(Math.abs(v - a[i]) < 1e-6, `${time} s at ${hz}: ${v} ${a[i]}`));
  }
  for (let f = 1; f < 60; f++) for (const v of at(60, f / 60, 50)) assert.ok(Math.abs(v) < 0.23);
  for (const v of at(60, 3)) assert.ok(Math.abs(v) < 1e-4);
});
test('every step up in graphics allows more of everything', () => {
  for (let i = 1; i < ORDER.length; i++) {
    const a = VFX[ORDER[i - 1]],
      b = VFX[ORDER[i]];
    for (const [k, v] of Object.entries(a)) assert.ok(Number(b[k as keyof typeof b]) >= Number(v), `${k} ${ORDER[i]}`);
    assert.ok(b.puffs > a.puffs && b.sparks > a.sparks && b.density > a.density && b.lamps > a.lamps);
  }
  assert.ok(VFX.low.puffs < 300 && VFX.low.lamps <= 2);
  assert.ok(VFX.ultra.lamps <= 8, 'the shaders have eight places');
});
test('films lie inside the sprite sheet and do not overlap', () => {
  const taken: [number, number, number, number][] = [];
  for (const f of FILMS)
    for (const s of STRIPS[f]) {
      const rows = Math.ceil((s.first + Math.max(s.frames, 1)) / s.columns);
      assert.ok(s.x + s.w * s.columns <= SHEET.width && s.y + s.h * rows <= SHEET.height, f);
      if (!taken.some((t) => t[0] === s.x && t[1] === s.y)) taken.push([s.x, s.y, s.x + s.w * s.columns, s.y + s.h * rows]);
    }
  for (const a of taken) for (const b of taken) if (a !== b) assert.ok(a[2] <= b[0] || b[2] <= a[0] || a[3] <= b[1] || b[3] <= a[1], `${a} ${b}`);
  for (const list of Object.values(MARKS)) for (const tile of list) assert.ok(tile >= 0 && tile < 16);
});
test('every kind of particle is complete and none is a giant', () => {
  let n = 0;
  for (const [name, l] of Object.entries(looks) as [string, any][]) {
    if (Array.isArray(l)) continue;
    n++;
    assert.ok(l.life[0] > 0 && l.life[1] >= l.life[0], name);
    // A thing either has a colour or glows by its heat.
    assert.ok(l.tint ? l.tint.length === 3 && l.tint.every((v: number) => v >= 0) : l.heat > 0, name);
    if ('film' in l) {
      assert.ok(['blast', 'smoke', 'flame', 'jetSide', 'jetFront', 'glow', 'shell'].includes(l.film), name);
      assert.ok(l.opacity > 0 && l.opacity <= 1, name);
      // Only the shock wave and the flash of a blast are larger than a car.
      if (!['SHELL', 'FLASH', 'AFTERGLOW'].includes(name)) assert.ok(l.size[1] <= 4.5, name);
    } else assert.ok(l.width < 0.06 && l.tail >= 0, name);
  }
  assert.ok(n > 30);
});
test('flashes are as short as they were ordered', () => {
  for (const l of [looks.MUZZLE, looks.MUZZLESTAR]) assert.ok(l.life[0] >= 0.03 && l.life[1] <= 0.08);
  assert.ok(looks.FLASH.life[1] <= 0.12);
  assert.ok(looks.TRACER.life[1] <= 0.1);
  assert.ok(looks.TRACER.width < 0.012, 'a tracer is no laser');
});
test('a wreck burns for five to twenty seconds and smokes longer', () => {
  assert.ok(burning(3).flame === 1);
  assert.ok(burning(12).flame > 0.4);
  assert.equal(burning(21).flame, 0);
  assert.ok(burning(21).smoke > 0.4);
  assert.equal(burning(34).smoke, 0);
  let before = 1;
  for (let t = 5; t < 40; t += 0.5) {
    const { glow } = burning(t);
    assert.ok(glow <= before);
    before = glow;
  }
});
test('the wind wanders and gusts, and blows hard in a dust storm', () => {
  const w = new Wind(),
    calm = { kind: 'clear', amount: 0, left: 1 } as Parameters<Wind['update']>[1];
  let most = 0,
    least = 9;
  for (let t = 0; t < 200; t += 0.5) {
    w.update(t, calm);
    const k = Math.hypot(w.x, w.z);
    most = Math.max(most, k);
    least = Math.min(least, k);
  }
  assert.ok(least > 0.2 && most < 2.6 && most > least * 1.6);
  w.update(10, { ...calm, kind: 'dust', amount: 1 });
  assert.ok(Math.hypot(w.x, w.z) > 5);
});
test('ten smoking engines share what five would make, and one alone gets all of it', () => {
  const b = new Budget(),
    frame = (n: number) => {
      let sum = 0;
      for (let i = 0; i < n; i++) sum += b.engine();
      b.update(1 / 60, 0, 10, 0, 1 / 60);
      return sum;
    };
  frame(1);
  assert.equal(frame(1), 1);
  frame(10);
  assert.ok(Math.abs(frame(10) - 5) < 1e-9);
  frame(3);
  assert.equal(frame(3), 3);
});
