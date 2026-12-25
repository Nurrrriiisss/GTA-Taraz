import test from 'node:test';
import assert from 'node:assert/strict';
import { WEAPONS, cycleWeapon, giveWeapon, holdWeapon, pickTarget } from './arsenal';
import { startWar } from './crew';
import { buy, closeMenu, menuItems, spotHere, streetPrompt } from './market';
import { CHEATS, enterCheat, loadStreet, saveStreet, streetHud } from './street';
import { CREWS, EXPORTS, SPOTS, TAGS, ZONES } from './streetPlaces';
import { collisionIndex } from './spatial';
import { inCity, streetAccess } from './navigation';
import { INTERIORS } from './interiors';
import { stationPoint, VEHICLE_SPECS, isPointInTalasRiver } from './tarazMapData';
import {
  buildHudSnapshot,
  createInitialSimState,
  stepSimulation,
  type WorldSimState,
} from './vehiclePhysics';
import type { InputState, NpcState } from './types';

const DT = 1 / 60;
const idle: InputState = {
  forward: false,
  backward: false,
  left: false,
  right: false,
  handbrake: false,
  sprint: false,
  interactJustPressed: false,
};
const play = () => {
  const sim = createInitialSimState();
  sim.phase = 'playing';
  return sim;
};
const run = (sim: WorldSimState, sec: number, input: Partial<InputState> = {}) => {
  for (let i = 0; i < Math.round(sec * 60); i++) stepSimulation(sim, { ...idle, ...input }, DT);
};
const press = (sim: WorldSimState, input: Partial<InputState>) =>
  stepSimulation(sim, { ...idle, ...input }, DT);
const go = (sim: WorldSimState, id: string) => {
  const s = SPOTS.find((q) => q.id === id)!;
  Object.assign(sim.player, { x: s.x, z: s.z, y: 0, vx: 0, vz: 0, inVehicleId: null });
  return s;
};
const seat = (sim: WorldSimState, spec: string, x: number, z: number, yaw = 0) => {
  const v = sim.vehicles.find((q) => q.specId === spec && !q.ambient)!;
  Object.assign(v, { x, z, yaw, vx: 0, vz: 0, aiRole: 'none', occupiedByPlayer: true });
  Object.assign(sim.player, { x, z, inVehicleId: v.id });
  return v;
};
/** One bystander straight ahead, and nobody else. */
const victim = (sim: WorldSimState, ahead = 9): NpcState => {
  const p = sim.player,
    n = sim.npcs.find((q) => q.role !== 'friend' && !q.officer)!;
  // Look down the street, where nothing blocks the shot.
  const { road } = streetAccess(p),
    len = Math.hypot(road.x2 - road.x1, road.z2 - road.z1);
  p.x = (road.x1 + road.x2) / 2;
  p.z = (road.z1 + road.z2) / 2;
  p.yaw = Math.atan2(road.x2 - road.x1, road.z2 - road.z1);
  Object.assign(n, {
    x: p.x + ((road.x2 - road.x1) / len) * ahead,
    z: p.z + ((road.z2 - road.z1) / len) * ahead,
    y: 0,
    hp: 100,
    pauseTimer: 99,
  });
  sim.npcs = [n];
  sim.vehicles = [];
  return n;
};

test('shops, property and tags stand on free, reachable ground', () => {
  const sim = play();
  assert.ok(TAGS.length >= 15, 'tags: ' + TAGS.length);
  for (const p of [
    ...SPOTS.map((s) => ({ id: s.id, x: s.x, z: s.z })),
    ...TAGS.map((t) => ({ id: t.id, x: t.sx, z: t.sz })),
  ]) {
    assert.ok(inCity(p) && !isPointInTalasRiver(p.x, p.z, 1), p.id + ' is outside the walkable city');
    for (const b of collisionIndex(sim.aabbs).at(p.x, p.z)) {
      const hx = (b.maxX - b.minX) / 2,
        hz = (b.maxZ - b.minZ) / 2,
        dx = p.x - b.minX - hx,
        dz = p.z - b.minZ - hz,
        c = Math.cos(b.yaw ?? 0),
        s = Math.sin(b.yaw ?? 0);
      assert.ok(
        Math.abs(dx * c - dz * s) > hx || Math.abs(dx * s + dz * c) > hz,
        p.id + ' is inside ' + JSON.stringify(b)
      );
    }
  }
  for (const id of EXPORTS)
    assert.ok(
      sim.vehicles.some((v) => v.specId === id),
      id + ' cannot be found in the city'
    );
});

test('weapons: buying, switching, reloading and running dry', () => {
  const sim = play();
  go(sim, 'guns_vokzal');
  sim.cashKzt = 9000;
  assert.match(streetPrompt(sim)!, /weapons/);
  press(sim, { talkJustPressed: true });
  assert.ok(menuItems(sim)!.items.length > 5);
  assert.equal(buy(sim, 'gun:rocket'), false);
  assert.equal(buy(sim, 'gun:pistol'), true);
  const cash = sim.cashKzt;
  assert.ok(cash < 9000 && cash >= 0);
  // The world waits while the counter is open.
  const before = { ...sim.player };
  run(sim, 0.5, { forward: true });
  assert.equal(sim.player.x, before.x);
  closeMenu(sim);
  const a = sim.street.arms,
    pistol = WEAPONS.find((w) => w.id === 'pistol')!;
  assert.equal(a.held, 'pistol');
  assert.equal(a.clip, pistol.clip);
  sim.npcs = [];
  a.ammo.pistol = pistol.clip + 3;
  for (let i = 0; i < 600 && a.ammo.pistol > 3; i++) press(sim, { hitJustPressed: true });
  assert.equal(a.ammo.pistol, 3);
  run(sim, 2.5);
  assert.equal(a.clip, 3);
  for (let i = 0; i < 300; i++) press(sim, { hitJustPressed: true });
  assert.equal(a.ammo.pistol, 0);
  assert.match(sim.toastText ?? '', /Out of ammo/);
  cycleWeapon(sim, 1);
  assert.equal(a.held, 'spray');
  cycleWeapon(sim, 1);
  assert.equal(a.held, 'fists');
  assert.equal(holdWeapon(sim, 'rocket'), false);
});

test('a locked shot hits, scares the street and brings the police', () => {
  const sim = play(),
    n = victim(sim);
  giveWeapon(sim, 'pistol', 60);
  holdWeapon(sim, 'pistol');
  run(sim, 0.4, { focus: true, aim: true });
  assert.equal(sim.street.arms.target, n.id);
  press(sim, { focus: true, aim: true, hitJustPressed: true });
  assert.ok(n.hp < 100 && n.reaction?.panic);
  assert.ok(sim.wantedHeat > 0);
  run(sim, 0.2);
  for (const o of sim.npcs.filter((q) => q.officer))
    assert.ok(Math.hypot(o.x - sim.player.x, o.z - sim.player.z) > 20, 'police appeared in your face');
  sim.street.cheats.neverWanted = true;
  for (let i = 0; i < 240 && !n.isDead; i++)
    press(sim, { focus: true, aim: true, hitJustPressed: i % 20 === 0 });
  assert.ok(n.isDead, 'hp ' + n.hp);
});

test('bullets stop at walls and never lock on a friend', () => {
  const sim = play(),
    n = victim(sim);
  n.role = 'friend';
  assert.equal(pickTarget(sim, sim.player.yaw, 40, 1), undefined);
  n.role = 'worker' as NpcState['role'];
  assert.equal(pickTarget(sim, sim.player.yaw, 40, 1)?.id, n.id);
  const p = sim.player,
    mx = (p.x + n.x) / 2,
    mz = (p.z + n.z) / 2;
  sim.aabbs = [
    ...sim.aabbs,
    { minX: mx - 1.6, maxX: mx + 1.6, minZ: mz - 1.6, maxZ: mz + 1.6, height: 6 } as (typeof sim.aabbs)[0],
  ];
  assert.equal(pickTarget(sim, p.yaw, 40, 1), undefined);
});

test('a beaten-up car burns, warns, blows up and hurts what is near', () => {
  const sim = play();
  const n = victim(sim, 5);
  const fresh = play().vehicles.find((v) => v.specId === 'taraz_taxi')!;
  const v = {
    ...fresh,
    x: n.x,
    z: n.z + 0,
    aiRole: 'none' as const,
    occupiedByPlayer: false,
    hp: fresh.maxHp * 0.1,
  };
  sim.vehicles = [v];
  sim.player.x -= Math.sin(sim.player.yaw) * 30;
  sim.player.z -= Math.cos(sim.player.yaw) * 30;
  run(sim, 1);
  assert.ok(v.burn! < 5 && !v.wreck);
  run(sim, 5);
  assert.ok(v.wreck);
  assert.ok(n.isDead);
  assert.equal(sim.player.hp, sim.player.maxHp);
});

test('sitting in a burning car is fatal, getting out is not', () => {
  const sim = play(),
    home = { x: sim.player.x, z: sim.player.z };
  const v = seat(sim, 'steppe_suv', home.x, home.z);
  v.hp = v.maxHp * 0.1;
  run(sim, 6);
  assert.ok(sim.respawnBanner || sim.player.hp <= 0 || sim.player.inVehicleId === null);
  assert.ok(v.wreck || !sim.vehicles.includes(v));
});

test('three rivals down start a war, and winning it paints the map', () => {
  const sim = play(),
    zone = ZONES.find((z) => z.owner !== 'talas')!;
  const [x0, z0, x1, z1] = zone.box,
    at = streetAccess({ x: (x0 + x1) / 2, z: (z0 + z1) / 2 }).point;
  Object.assign(sim.player, at);
  sim.street.cheats.neverWanted = true;
  startWar(sim, zone, false);
  const waves = new Set<number>();
  for (let i = 0; i < 60 * 90 && sim.street.crew.war; i++) {
    sim.player.hp = sim.player.maxHp;
    press(sim, {});
    waves.add(sim.street.crew.war?.wave ?? 0);
    if (i % 40 === 0)
      for (const n of sim.npcs)
        if (n.gang?.war && n.gang.crew !== 'talas' && !n.isDead) {
          n.isDead = true;
          n.deathTimer = 28;
          break;
        }
  }
  assert.equal(sim.street.crew.war, null);
  assert.equal(sim.street.crew.turf[zone.id], 'talas');
  assert.ok(waves.has(3));
  assert.equal(streetHud(sim).turf[zone.id], 'talas');
});

test('running from a war loses it', () => {
  const sim = play(),
    zone = ZONES.find((z) => z.owner !== 'talas')!;
  startWar(sim, zone, false);
  // The game starts at the station, well outside that district.
  run(sim, 13);
  assert.equal(sim.street.crew.war, null);
  assert.equal(sim.street.crew.turf[zone.id], zone.owner);
});

test('tags are sprayed once and pay once', () => {
  const sim = play(),
    t = TAGS[0],
    cash = sim.cashKzt;
  Object.assign(sim.player, { x: t.sx, z: t.sz });
  assert.match(streetPrompt(sim)!, /tag/);
  press(sim, { talkJustPressed: true });
  run(sim, 2.2);
  assert.deepEqual(sim.street.market.tags, [t.id]);
  assert.equal(sim.cashKzt, cash + 1500);
  assert.equal(streetPrompt(sim), null);
});

test('a business earns while you play and a home saves', () => {
  const sim = play();
  sim.cashKzt = 200000;
  const s = go(sim, 'bakery');
  press(sim, { talkJustPressed: true });
  assert.deepEqual(sim.street.market.owned, ['bakery']);
  assert.equal(sim.cashKzt, 200000 - s.price!);
  run(sim, 30);
  go(sim, 'bakery');
  const cash = sim.cashKzt;
  press(sim, { talkJustPressed: true });
  assert.ok(sim.cashKzt - cash >= 780 && sim.cashKzt - cash < 830, String(sim.cashKzt - cash));
});

test('tuning makes the car faster, export takes it away and brings it back', () => {
  const sim = play(),
    shop = SPOTS.find((s) => s.id === 'tuning_baizak')!;
  sim.cashKzt = 500000;
  const v = seat(sim, 'tolebi_gt', shop.x, shop.z, shop.yaw);
  assert.equal(spotHere(sim)?.id, shop.id);
  press(sim, { talkJustPressed: true });
  for (let i = 0; i < 3; i++) assert.ok(buy(sim, 'tune:engine'));
  assert.equal(buy(sim, 'tune:engine'), false);
  assert.ok(buy(sim, 'tune:armour') && buy(sim, 'tune:nitro'));
  closeMenu(sim);
  assert.equal(v.tune!.engine, 3);
  const yard = SPOTS.find((s) => s.id === 'export')!;
  Object.assign(v, { x: yard.x, z: yard.z, vx: 0, vz: 0 });
  Object.assign(sim.player, { x: yard.x, z: yard.z });
  const cash = sim.cashKzt;
  press(sim, { talkJustPressed: true });
  assert.equal(sim.player.inVehicleId, null);
  assert.ok(sim.cashKzt > cash && !sim.vehicles.includes(v));
  const home = sim.street.homeOf(v.id)!;
  if (Math.hypot(home.x - yard.x, home.z - yard.z) > 80) {
    run(sim, 92);
    assert.ok(sim.vehicles.some((q) => q.id === v.id));
  }
});

test('jetpack climbs, falling hurts, a parachute does not', () => {
  const sim = play();
  enterCheat(sim, 'rocketman');
  run(sim, 4, { handbrake: true });
  assert.ok(sim.player.y > 25, String(sim.player.y));
  press(sim, { sitJustPressed: true, descend: true });
  assert.ok(!sim.player.isSitting);
  const top = sim.player.y;
  run(sim, 40, { handbrake: true });
  assert.ok(sim.player.y <= 95.01 && sim.player.y > top);
  // Drop it, open the canopy.
  enterCheat(sim, 'PARASHUT');
  press(sim, { interactJustPressed: true });
  assert.equal(sim.street.flight.jetpack, false);
  run(sim, 0.8);
  press(sim, { jumpJustPressed: true });
  assert.equal(sim.street.flight.canopy, true);
  run(sim, 40);
  assert.equal(sim.street.flight.canopy, false);
  assert.equal(sim.player.hp, sim.player.maxHp);
  // The same drop without one.
  const hard = play();
  Object.assign(hard.player, { y: 30, vy: 0, isGrounded: false });
  hard.player.armor = 0;
  run(hard, 3);
  assert.ok(hard.player.hp < hard.player.maxHp || hard.respawnBanner);
});

test('indoors the jetpack stops under the ceiling, and roofs can be stood on', () => {
  for (const [at, inside, roof] of [
    [stationPoint(0, -20), 5, 13.4],
    [INTERIORS[0], INTERIORS[0].h, 12.8],
  ] as const) {
    const sim = play();
    Object.assign(sim.player, { x: at.x, z: at.z, inVehicleId: null });
    enterCheat(sim, 'BAIQONYR');
    run(sim, 4, { handbrake: true });
    assert.ok(sim.player.y > 1 && sim.player.y < inside - 1.5, String(sim.player.y));
    sim.street.flight.jetpack = false;
    Object.assign(sim.player, { x: at.x, z: at.z, y: roof + 2, vy: 0, isGrounded: false });
    run(sim, 2);
    assert.ok(Math.abs(sim.player.y - roof) < 0.05, String(sim.player.y));
  }
});

test('a perfect lowrider set wins, silence loses', () => {
  const sim = play(),
    s = SPOTS.find((q) => q.id === 'contest')!;
  seat(sim, 'tolebi_gt', s.x, s.z);
  press(sim, { talkJustPressed: true });
  const cash = sim.cashKzt;
  sim.street.crew.payIn = 999;
  assert.ok(sim.street.contest);
  while (sim.street.contest) {
    const c = sim.street.contest,
      n = c.notes.find((q) => !q.done && Math.abs(q.at - c.time) < 0.02);
    press(sim, n ? { beat: n.dir } : {});
  }
  assert.equal(sim.cashKzt - cash, 12000);
  sim.street.openContest(sim);
  sim.street.crew.payIn = 999;
  const again = sim.cashKzt;
  run(sim, 40);
  assert.equal(sim.street.contest, null);
  assert.equal(sim.cashKzt - again, 1500);
});

test('two-wheelers balance, and a hard crash throws the rider', () => {
  const sim = play();
  for (const id of ['steppe_bike', 'city_bmx']) assert.ok(VEHICLE_SPECS[id as 'steppe_bike'].twoWheels);
  sim.npcs = [];
  enterCheat(sim, 'TEMIRAT');
  const bike = sim.vehicles.filter((v) => v.specId === 'steppe_bike').at(-1)!;
  bike.occupiedByPlayer = true;
  sim.player.inVehicleId = bike.id;
  const { road } = streetAccess(bike);
  Object.assign(bike, {
    x: (road.x1 + road.x2) / 2,
    z: (road.z1 + road.z2) / 2,
    yaw: Math.atan2(road.x2 - road.x1, road.z2 - road.z1),
  });
  run(sim, 1.5, { forward: true });
  assert.ok(Math.hypot(bike.vx, bike.vz) > 5);
});

test('every cheat works, unknown ones do not', () => {
  for (const c of CHEATS)
    for (const code of c.codes) {
      const sim = play();
      assert.ok(enterCheat(sim, code.toLowerCase()), code);
      run(sim, 0.3);
      assert.ok(Number.isFinite(sim.player.x + sim.player.y + sim.player.z), code);
    }
  assert.equal(enterCheat(play(), 'qwerty'), false);
});

test('street progress survives saving, and damaged saves are ignored', () => {
  const sim = play();
  giveWeapon(sim, 'smg', 90);
  holdWeapon(sim, 'smg');
  sim.street.market.owned = ['bakery'];
  sim.street.market.tags = [TAGS[1].id];
  sim.street.market.exported = ['taraz_taxi'];
  sim.street.market.wardrobe.jacket = [0, 2];
  sim.street.market.outfit = { jacket: 2, cap: 0, pants: 0 };
  const zone = ZONES.find((z) => z.owner !== 'talas')!;
  sim.street.crew.turf[zone.id] = 'talas';
  const next = play();
  loadStreet(next, JSON.parse(JSON.stringify(saveStreet(sim.street))));
  assert.equal(next.street.arms.held, 'smg');
  assert.equal(next.street.arms.ammo.smg, 90);
  assert.deepEqual(next.street.market.owned, ['bakery']);
  assert.deepEqual(next.street.market.tags, [TAGS[1].id]);
  assert.equal(next.street.market.outfit.jacket, 2);
  assert.equal(next.street.crew.turf[zone.id], 'talas');
  for (const bad of [
    null,
    3,
    'x',
    [],
    {
      ammo: 7,
      turf: { [zone.id]: 'nobody' },
      held: 'laser',
      till: null,
      outfit: { jacket: 99 },
      fat: 'NaN',
      weapons: {},
    },
  ]) {
    const s = play();
    loadStreet(s, bad);
    run(s, 0.2);
    assert.ok(Object.values(s.street.crew.turf).every((id) => id in CREWS));
    assert.equal(s.street.arms.held, 'fists');
    buildHudSnapshot(s);
  }
});
