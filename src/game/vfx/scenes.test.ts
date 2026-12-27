import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera } from 'three';
import { onCar, pipesOf, profiles } from '../bodywork';
import type { Level } from '../render/quality';
import type { Surface } from '../surfaces';
import { TARAZ_ROADS, VEHICLE_SPECS } from '../tarazMapData';
import type { VehicleArchetypeId } from '../types';
import { createInitialSimState, createVehicle } from '../vehiclePhysics';
import { Budget } from './budget';
import { explode } from './explosions';
import { floorAt } from './ground';
import { Guns } from './guns';
import * as looks from './looks';
import type { VfxManager } from './manager';
import { Marks } from './marks';
import { Eye } from './pool';
import { VFX } from './presets';
import { Scrap } from './scrap';
import { Skids } from './skids';
import { Traffic } from './traffic';

// The recipes are played to a manager that only writes down what it is asked for.
const nameOf = new Map<unknown, string>(Object.entries(looks).map(([k, v]) => [v, k]));
interface Note {
  look: string;
  at: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  after: number;
  scale: number;
}
/** A place in the middle of a street, away from everything. */
const spot = (() => {
  for (const r of TARAZ_ROADS) {
    const x = (r.x1 + r.x2) / 2,
      z = (r.z1 + r.z2) / 2;
    if (Math.hypot(r.x2 - r.x1, r.z2 - r.z1) > 60 && floorAt(x, z).kind === 'asphalt') return { x, z };
  }
  throw new Error('no street');
})();

function stand(level: Level = 'high') {
  const notes: Note[] = [],
    lamps: { reach: number; life: number }[] = [],
    said: string[] = [],
    burns: string[] = [],
    camera = new PerspectiveCamera(60, 16 / 9),
    eye = new Eye(),
    sim = createInitialSimState('playing');
  camera.position.set(spot.x, 3, spot.z - 12);
  camera.lookAt(spot.x, 1, spot.z);
  camera.updateMatrixWorld();
  eye.look(camera);
  sim.vehicles = [];
  sim.npcs = [];
  Object.assign(sim.player, { inVehicleId: null, x: spot.x, y: 0, z: spot.z, yaw: 0, vx: 0, vz: 0 });
  const count = { shakes: 0, kicks: 0, waves: 0, crumbs: 0, fires: 0, shimmer: 0 };
  const write = (look: unknown, x: number, y: number, z: number, vx: number, vy: number, vz: number, scale: number, after: number) =>
    void notes.push({ look: nameOf.get(look) ?? 'other', at: v.now, x, y, z, vx, vy, vz, scale, after });
  const marks = new Marks(64, {}),
    lay = marks.add.bind(marks);
  marks.add = (...a: Parameters<Marks['add']>) => {
    burns.push(a[1]);
    return lay(...a);
  };
  const v = {
    now: 0,
    preset: VFX[level],
    eye,
    budget: new Budget(),
    snow: 0,
    wet: 0,
    sim,
    marks,
    skids: new Skids(256, {}),
    scrap: new Scrap(64, 32, floorAt),
    lamps: {
      flash: (_n: number, _x: number, _y: number, _z: number, reach: number, _r: number, _g: number, _b: number, life: number) => void lamps.push({ reach, life }),
      burn: () => {},
    },
    shake: { blast: () => void count.shakes++, kick: () => void count.kicks++ },
    haze: { wave: () => void count.waves++, shimmer: () => void count.shimmer++ },
    fires: { kindle: () => void count.fires++ },
    links: {
      muzzle: () => ({ x: spot.x, y: 1.5, z: spot.z + 0.7, dx: 0, dy: 0, dz: 1 }),
      muzzleOf: () => null,
      surface: () => null,
    },
    puff: (l: unknown, x: number, y: number, z: number, vx: number, vy: number, vz: number, scale = 1, _a = 1, _f = 0, after = 0) => write(l, x, y, z, vx, vy, vz, scale, after),
    jet: (l: unknown, x: number, y: number, z: number, _w: unknown, vx: number, vy: number, vz: number, scale = 1) => write(l, x, y, z, vx, vy, vz, scale, 0),
    spark: (l: unknown, x: number, y: number, z: number, vx: number, vy: number, vz: number, _f = 0, scale = 1, after = 0) => write(l, x, y, z, vx, vy, vz, scale, after),
    crumbs: () => void count.crumbs++,
    share: () => 1,
    near: () => 1,
    sound: (n: string) => void said.push(n),
    wallNear: () => null,
  };
  const of = (name: string) => notes.filter((n) => n.look === name);
  return { v: v as unknown as VfxManager & { now: number }, sim, notes, lamps, said, burns, count, of };
}

// ---- Explosions
test('an explosion plays in four stages', () => {
  const s = stand();
  explode(s.v, spot.x, 0.8, spot.z, { size: 1, paint: 0xb02a1e });
  // The flash: light, a shell of air, a jolt.
  assert.equal(s.of('FLASH').length, 1);
  assert.equal(s.of('SHELL').length, 1);
  assert.equal(s.count.waves, 1);
  assert.equal(s.count.shakes, 1);
  assert.ok(s.lamps[0].life <= 0.2 && s.lamps[1].life > 1, 'one lamp for the flash, one for the fire');
  // The fireball: many pieces, all of them there within a tenth of a second.
  const fire = s.of('FIREBALL');
  assert.ok(fire.length >= 10);
  assert.ok(fire.every((n) => n.after < 0.1));
  assert.ok(s.of('SPARK').length > 40);
  // Smoke, dust and embers come one after another.
  const soot = s.of('SOOT').map((n) => n.after);
  assert.ok(Math.min(...soot) >= 0.35 && Math.max(...soot) > 2.5 && Math.max(...soot) < 5);
  assert.ok(s.of('EMBER').length > 20);
  const dust = s.of('GROUNDDUST'),
    around = new Set(dust.map((n) => Math.floor(((Math.atan2(n.vx, n.vz) + Math.PI) / (Math.PI * 2)) * 6)));
  assert.ok(around.size >= 6, 'dust rolls out to all sides');
  assert.ok(dust.every((n) => Math.hypot(n.vx, n.vz) > 2 * n.vy), 'and stays low');
  assert.ok(Object.values((s.v.scrap as any).heaps).some((h: any) => h.n > 0), 'scrap flies');
  assert.deepEqual(s.burns, ['bigBurn']);
});
test('no two explosions look alike', () => {
  const [a, b] = [stand(), stand()];
  for (const s of [a, b]) explode(s.v, spot.x, 0.8, spot.z, { size: 1 });
  assert.notDeepEqual(
    a.of('FIREBALL').map((n) => n.vx),
    b.of('FIREBALL').map((n) => n.vx)
  );
});
test('a bus goes up bigger than a motorbike, and low settings use less than high ones', () => {
  const mean = (l: Note[]) => l.reduce((s, n) => s + n.scale, 0) / l.length;
  const run = (size: number, level: Level = 'high') => {
    const s = stand(level);
    explode(s.v, spot.x, 0.8, spot.z, { size, paint: 0 });
    return s;
  };
  assert.ok(mean(run(1.55).of('FIREBALL')) > mean(run(0.65).of('FIREBALL')) * 1.8);
  const [low, ultra] = [run(1, 'low').notes.length, run(1, 'ultra').notes.length];
  assert.ok(ultra > low * 2.5, `${low} ${ultra}`);
  assert.ok(run(1, 'low').of('FIREBALL').length >= 6, 'it is still an explosion');
});
test('an explosion high in the air leaves the ground clean, one in the river splashes', async () => {
  const s = stand();
  explode(s.v, spot.x, 14, spot.z, { size: 1 });
  assert.equal(s.burns.length, 0);
  assert.equal(s.of('GROUNDDUST').length, 0);
  const { getTalasRiverCenterX } = await import('../tarazMapData');
  const w = stand();
  explode(w.v, getTalasRiverCenterX(300), 0.3, 300, { size: 1 });
  assert.ok(w.burns.length === 3 && w.burns.every((b) => b === 'ring'));
  assert.ok(w.of('COLUMN').length > 5 && w.of('GROUNDDUST').length === 0);
});

// ---- Vehicles
function drive(id: VehicleArchetypeId, seconds: number, set: (car: ReturnType<typeof createVehicle>, t: number) => void, driver = true, before?: (s: ReturnType<typeof stand>) => void) {
  const s = stand(),
    car = createVehicle('v', id, spot.x, spot.z, 0, 'none'),
    t = new Traffic(s.v);
  car.occupiedByPlayer = driver;
  s.sim.vehicles = [car];
  if (driver) s.sim.player.inVehicleId = 'v';
  before?.(s);
  for (let i = 0; i < seconds * 60; i++) {
    (s.v as { now: number }).now = i / 60;
    set(car, i / 60);
    t.update(s.sim, 1 / 60);
  }
  return { ...s, car, traffic: t };
}
const EXHAUSTS = ['EXHAUST', 'DIESEL', 'JETSTREAM'];
test('an engine that idles breathes softly out of its own pipes', () => {
  for (const id of Object.keys(VEHICLE_SPECS) as VehicleArchetypeId[]) {
    const s = drive(id, 4, () => {}),
      puffs = s.notes.filter((n) => EXHAUSTS.includes(n.look));
    if (id === 'city_bmx') {
      assert.equal(s.notes.length, 0, 'a bicycle does not smoke');
      continue;
    }
    assert.ok(puffs.length >= 4 && puffs.length < 40, `${id} ${puffs.length}`);
    const pipes = pipesOf(id).map((p) => onCar(s.car, p.x, p.z));
    for (const n of puffs) assert.ok(pipes.some((p) => Math.hypot(p.x - n.x, p.z - n.z) < 0.12), id);
    // Both of two pipes are used.
    assert.equal(new Set(puffs.map((n) => pipes.findIndex((p) => Math.hypot(p.x - n.x, p.z - n.z) < 0.12))).size, pipes.length, id);
    // Backwards, away from the car.
    assert.ok(puffs.every((n) => n.vz < 0), id);
  }
});
test('a parked car does nothing', () => {
  assert.equal(drive('silk_sedan', 2, () => {}, false).notes.length, 0);
});
test('ordinary driving leaves clean air behind, and no rubber', () => {
  const s = drive('silk_sedan', 4, (c) => Object.assign(c, { throttle: 0.4, vz: 50 / 3.6, z: spot.z }));
  assert.equal(s.of('TYRESMOKE').length, 0);
  assert.equal(s.v.skids.count, 0);
  assert.ok(s.notes.length < 60, String(s.notes.length));
});
test('pulling away makes denser smoke than idling, a bus makes soot', () => {
  const idle = drive('city_bus', 1.5, () => {}).notes.length,
    pull = drive('city_bus', 1.5, (c, t) => Object.assign(c, { throttle: 1, vz: t * 2.5 }));
  assert.ok(pull.notes.length > idle * 1.6);
  assert.ok(pull.of('DIESEL').length > 5);
});
test('smoke takes over the speed of the car', () => {
  const s = drive('silk_sedan', 2, (c) => Object.assign(c, { throttle: 0.8, vz: 30 })),
    fast = s.of('JETSTREAM');
  assert.ok(fast.length > 5);
  assert.ok(fast.every((n) => n.vz > 12 && n.vz < 30));
});
test('a burnout smokes at the rear wheels, where they touch the ground', () => {
  const s = drive('silk_racer', 1.5, (c) => Object.assign(c, { throttle: 1, braking: true })),
    smoke = s.of('TYRESMOKE'),
    axle = (VEHICLE_SPECS.silk_racer.length / 2) * profiles.silk_racer[5];
  assert.ok(smoke.length > 30, String(smoke.length));
  assert.ok(smoke.every((n) => Math.abs(n.z - (spot.z - axle)) < 0.2 && n.y < 0.12));
  assert.ok(smoke.some((n) => n.x > spot.x + 0.5) && smoke.some((n) => n.x < spot.x - 0.5));
  assert.ok(s.traffic.mine.slip > 0.8 && s.traffic.spinOf('v') > 10);
});
test('sliding sideways draws four strips on the road', () => {
  const s = drive('silk_sedan', 1, (c, t) => Object.assign(c, { vx: 9, vz: 3, x: spot.x - 3 + t * 6, throttle: 0.5 }));
  assert.ok(s.v.skids.count > 20);
  assert.ok(s.of('TYRESMOKE').length > 20);
});
test('dust on earth, spray in the rain, powder in the snow', async () => {
  let earth = { x: 0, z: 0 };
  for (let x = -900; x < 900 && !earth.x; x += 17) for (let z = -300; z < 900; z += 17) if (floorAt(x, z).kind === 'soil' && floorAt(x + 2, z + 2).kind === 'soil') earth = { x, z };
  const at = (p: { x: number; z: number }) => (c: any) => Object.assign(c, { x: p.x, z: p.z, vz: 18, throttle: 0.5 });
  const move = (s: ReturnType<typeof stand>) => {
    s.v.eye.at.set(earth.x, 3, earth.z - 9);
  };
  assert.ok(drive('steppe_pickup', 1, at(earth), true, move).of('ROADDUST').length > 5);
  assert.ok(drive('silk_sedan', 1, at(spot), true, (s) => void ((s.v as { wet: number }).wet = 1)).of('SPRAY').length > 10);
  assert.ok(drive('silk_sedan', 1, at(spot), true, (s) => void ((s.v as { snow: number }).snow = 1)).of('POWDER').length > 3);
});
test('a hurt engine steams, then smokes, then throws sparks', () => {
  const at = (share: number) => drive('silk_sedan', 3, (c) => void (c.hp = c.maxHp * share));
  assert.equal(at(0.9).of('STEAM').length, 0);
  assert.ok(at(0.62).of('STEAM').length > 5);
  assert.ok(at(0.4).of('HOODSMOKE').length > 10);
  const bad = at(0.2);
  assert.ok(bad.of('OILSMOKE').length > 15 && bad.of('HOTSPARK').length > 5);
  assert.ok(bad.said.includes('fizz'));
  assert.ok(bad.of('OILSMOKE').every((n) => n.z > spot.z + 0.7), 'from the hood');
});
test('a sports car spits fire when it changes gear, a van does not', () => {
  const race = (id: VehicleArchetypeId) => {
    let n = 0;
    for (let i = 0; i < 8; i++) n += drive(id, 3, (c, t) => Object.assign(c, { throttle: 1, vz: t * 12 })).said.filter((s) => s === 'pop').length;
    return n;
  };
  assert.ok(race('silk_racer') > 4);
  assert.equal(race('marshrutka_van'), 0);
});

// ---- Guns
function shoot(held: 'pistol' | 'smg' | 'shotgun' | 'rifle' | 'rocket', seconds = 1) {
  const s = stand(),
    g = new Guns(s.v),
    bloom: number[] = [];
  s.sim.street.arms.held = held;
  g.fired({ type: 'gunshot' } as never);
  for (let i = 0; i < seconds * 60; i++) {
    (s.v as { now: number }).now = i / 60;
    g.update(s.sim, 1 / 60);
    bloom.push(g.bloom);
  }
  return { ...s, guns: g, bloom };
}
test('a shot flashes at the muzzle, lights the street, smokes and throws out brass', () => {
  for (const held of ['pistol', 'smg', 'rifle'] as const) {
    const s = shoot(held);
    assert.equal(s.of('MUZZLE').length, 1, held);
    assert.ok(Math.hypot(s.of('MUZZLE')[0].x - spot.x, s.of('MUZZLE')[0].y - 1.5, s.of('MUZZLE')[0].z - spot.z - 0.7) < 1e-9);
    assert.ok(s.lamps[0].life >= 0.05 && s.lamps[0].life <= 0.08);
    assert.equal(s.count.kicks, 1);
    assert.equal(s.said[0], held);
    assert.equal((s.v.scrap as any).heaps.casing.n, 1);
    assert.ok(s.bloom[0] > 2 && s.bloom[59] < 0.05, 'the crosshair opens and closes');
  }
});
test('every flash has another size', () => {
  assert.ok(new Set(Array.from({ length: 12 }, () => shoot('pistol', 0.05).of('MUZZLE')[0].scale.toFixed(3))).size > 8);
});
test('the shell of a shotgun leaves with the pump, a rocket leaves none', () => {
  const heap = (t: number) => (shoot('shotgun', t).v.scrap as any).heaps.shell.n;
  assert.equal(heap(0.25), 0);
  assert.equal(heap(0.6), 1);
  const s = shoot('rocket');
  assert.ok(Object.values((s.v.scrap as any).heaps).every((h: any) => h.n === 0));
  assert.ok(s.of('TRAILSMOKE').length > 4);
});
test('every surface answers a bullet in its own way', () => {
  const strike = (surface: Surface) => {
    const s = stand(),
      g = new Guns(s.v);
    for (let i = 0; i < 6; i++) g.strike(surface, { x: spot.x, y: 1, z: spot.z + 5, nx: 0, ny: 0, nz: -1 }, { x: spot.x, y: 1.5, z: spot.z });
    return s;
  };
  const metal = strike('metal');
  assert.ok(metal.of('HOTSPARK').length > 40 && metal.of('IMPACTFLASH').length === 6 && metal.said.includes('metal'));
  assert.ok(metal.of('HOTSPARK').filter((n) => n.vz < 0).length > 30, 'sparks fly back off the plate');
  const stone = strike('stone');
  assert.ok(stone.of('CHIPDUST').length > 8 && stone.count.crumbs === 6 && stone.burns.length === 6);
  assert.ok(stone.of('CHIPDUST').every((n) => n.vz < 0.6));
  const glass = strike('glass');
  assert.ok((glass.v.scrap as any).heaps.glass.n > 6 && glass.burns.every((b) => b === 'glass'));
  const wood = strike('wood');
  assert.ok(wood.count.crumbs === 6 && wood.said.includes('wood') && wood.of('HOTSPARK').length === 0);
  assert.ok(strike('soil').said.includes('soil'));
  const water = strike('water');
  assert.ok(water.said.every((n) => n === 'plop') && water.burns.every((b) => b === 'ring'));
  assert.equal(strike('cloth').burns.length, 0, 'no holes in people');
});

// ---- Scrap
test('casings fall, bounce, lie down on the ground and are cleared away', () => {
  let hits = 0;
  const scrap = new Scrap(16, 14, floorAt, { hit: () => void hits++ }),
    { y } = floorAt(spot.x, spot.z),
    b = scrap.toss('casing', spot.x, y + 1.4, spot.z, 1.2, 1, 0.3, 5);
  let low = 9;
  for (let i = 0; i < 180; i++) {
    scrap.update(1 / 60);
    low = Math.min(low, b.y);
  }
  assert.ok(hits >= 2, 'it rings more than once');
  assert.ok(low >= y - 1e-6 && b.y < y + 0.03 && b.lies);
  assert.ok(Math.hypot(b.x - spot.x, b.z - spot.z) < 3);
  for (let i = 0; i < 180; i++) scrap.update(1 / 60);
  assert.equal((scrap as any).heaps.casing.n, 0);
  for (let i = 0; i < 100; i++) scrap.toss('casing', spot.x, 1, spot.z, 0, 0, 0, 9);
  assert.ok((scrap as any).heaps.casing.n <= 14, 'the oldest ones make room');
});
test('scrap lands in the same place at any frame rate', (t) => {
  t.mock.method(Math, 'random', () => 0.5);
  const run = (hz: number) => {
    const scrap = new Scrap(16, 14, floorAt),
      b = scrap.toss('panel', spot.x, 1, spot.z, 2, 7, 1, 20);
    for (let i = 0; i < hz * 4; i++) scrap.update(1 / hz);
    return b;
  };
  const [a, b] = [run(30), run(120)];
  assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 0.25, `${a.x - b.x} ${a.z - b.z}`);
});
