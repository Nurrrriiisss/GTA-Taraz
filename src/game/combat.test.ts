import test from 'node:test';
import assert from 'node:assert/strict';
import { buildHudSnapshot, createInitialSimState, createVehicle, stepSimulation } from './vehiclePhysics';
import { panic } from './arsenal';
import { DODGE, MELEE, STYLES, cycleStyle, resident, updateRivals, type Reaction } from './combat';
import { standDown } from './police';
import { Crowd, crowdPaths, walkAt } from './crowd';
import type { InputState } from './types';

const punch = { hitJustPressed: true };
const kick = { heavyJustPressed: true };
const hostile = (): Reaction => ({
  anger: 10,
  wind: 0,
  swing: 0,
  rest: 1,
  side: 1,
  moving: false,
  pair: true,
  follow: false,
  fleeing: false,
});

function encounter(range = 1.42, hz = 60) {
  const sim = createInitialSimState('playing');
  sim.vehicles = [];
  Object.assign(sim.player, { inVehicleId: null, x: -20, z: 497, yaw: 0 });
  const home = { x: sim.player.x, z: sim.player.z + range };
  const rival = resident(0, home, Math.PI, [home, { ...home, z: home.z + 5 }]);
  rival.pauseTimer = 6;
  sim.npcs = [rival];
  function tick(input: Partial<InputState> = {}, frames = 1) {
    for (let i = 0; i < frames; i++)
      stepSimulation(
        sim,
        {
          forward: false,
          backward: false,
          left: false,
          right: false,
          sprint: false,
          interactJustPressed: false,
          handbrake: false,
          ...input,
        },
        1 / hz
      );
  }
  return { sim, tick, rival, p: sim.player, c: sim.combat };
}

test('A press winds up, resolves once, and holds only the two actors while a bystander keeps walking', () => {
  const { sim, tick, rival, c } = encounter();
  const a = { x: -24, z: 497 };
  const walker = resident(2, a, 0, [a, { ...a, z: 510 }]);
  sim.npcs.push(walker);
  tick({ interactJustPressed: true });
  assert.equal(c.swing?.kind, 'jab');
  assert.equal(rival.hp, 100);
  tick({}, 5);
  assert.equal(rival.hp, 100 - MELEE.jab.damage - Math.round((sim.stats.muscle - 1) * 0.12));
  const hp = rival.hp,
    z = walker.z;
  assert.equal(c.swing?.elapsed, MELEE.jab.contact);
  assert.equal(sim.hitstopTimer, 0);
  assert.ok(sim.cameraTrauma > 0);
  tick();
  assert.equal(c.swing?.elapsed, MELEE.jab.contact);
  assert.ok(walker.z > z);
  assert.ok(!('target' in buildHudSnapshot(sim).combat));
  tick({}, 17);
  assert.equal(rival.hp, hp);
  assert.ok(rival.z > 498.42 && rival.z < 498.61);
  assert.equal(c.swing, null);
});

test('Repeated taps land a jab, cross and hook at 20, 30, 60 and 120 Hz. The victim gets up and flees', () => {
  for (const hz of [20, 30, 60, 120]) {
    const { sim, tick, rival, c } = encounter(1.65, hz);
    for (const kind of ['jab', 'cross', 'hook']) {
      const hp = rival.hp;
      tick(punch);
      assert.equal(c.swing?.kind, kind);
      tick({}, Math.round(0.43 * hz) - 1);
      assert.ok(rival.hp < hp);
      assert.equal(rival.y, 0);
      assert.equal(rival.vy, 0);
      standDown(sim);
    }
    assert.ok(rival.hp > 0 && rival.knockdownTimer > 1);
    const hp = rival.hp;
    tick({}, Math.round(0.28 * hz));
    assert.ok(Math.abs(rival.rotX + Math.PI / 2) < 0.01);
    sim.player.z = rival.z - 1;
    tick(kick);
    tick({}, Math.round(0.4 * hz));
    assert.equal(rival.hp, hp);
    assert.equal(rival.y, 0);
    const start = rival.z;
    tick({}, 2 * hz);
    assert.equal(rival.rotX, 0);
    assert.equal(rival.knockdownTimer, 0);
    assert.ok(rival.reaction?.fleeing && rival.z > start);
  }
});

test('Only one follow-up is buffered during recovery and late inputs return to jab', () => {
  const { tick, c } = encounter(6);
  tick(punch);
  tick({}, 11);
  tick(punch);
  tick({}, 9);
  assert.equal(c.swing?.kind, 'cross');
  tick({}, 55);
  tick(punch);
  assert.equal(c.swing?.kind, 'jab');
});
test('A kick has a longer windup, interrupts a counter and pushes horizontally before recovery', () => {
  const { tick, rival, sim } = encounter();
  rival.reaction = { ...hostile(), wind: 0.39 };
  const z = rival.z;
  tick(kick);
  tick({}, 11);
  assert.equal(rival.hp, 100);
  tick({}, 5);
  standDown(sim);
  assert.equal(rival.reaction.wind, 0);
  for (let i = 0; i < 100; i++) {
    assert.equal(rival.y, 0);
    assert.equal(rival.vy, 0);
    tick();
  }
  assert.ok(Math.abs(rival.z - z - MELEE.kick.push) < 0.001);
  tick({}, 32);
  assert.equal(rival.knockdownTimer, 0);
  assert.ok(!rival.isDead && !rival.impact);
});

test('Manual strikes miss protected, hidden, airborne or out-of-cone targets. Turning during windup changes contact', () => {
  for (const which of ['friend', 'behind', 'far', 'wall', 'car', 'air', 'moved', 'turn']) {
    const { sim, p, rival, tick } = encounter();
    if (which === 'friend') rival.role = 'friend';
    if (which === 'behind') rival.z = p.z - 1;
    if (which === 'far') rival.z = p.z + 3;
    if (which === 'air') {
      rival.y = 0.65;
      rival.vy = 1;
    }
    if (which === 'wall')
      sim.aabbs = [
        {
          id: 'barrier',
          kind: 'wall',
          height: 2,
          minX: p.x - 1,
          maxX: p.x + 1,
          minZ: p.z + 0.68,
          maxZ: p.z + 0.81,
          yaw: 0.21,
        },
      ];
    if (which === 'car')
      sim.vehicles.push(createVehicle('car', 'silk_sedan', p.x, p.z + 1.3, Math.PI / 2, 'none', false));
    tick(punch);
    if (which === 'moved') rival.z += 2;
    if (which === 'turn') p.yaw = Math.PI;
    tick({}, 9);
    assert.equal(rival.hp, 100, which);
    assert.equal(sim.combat.kills, 0);
  }
});
test('Hold focus selects the closest visible hostile, preserves movement yaw and drops on release or steering', () => {
  const { sim, tick, rival, c, p } = encounter(1.2);
  rival.x += 1.35;
  tick({ focus: true });
  assert.equal(c.assisted, false);
  const other = resident(2, { x: p.x - 1.9, z: p.z + 1.5 }, 0, []);
  other.reaction = hostile();
  rival.reaction = hostile();
  sim.npcs.push(other);
  tick({ focus: true }, 5);
  assert.ok(c.assisted && c.assistYaw > 0.1 && c.assistYaw < 1);
  assert.equal(p.yaw, 0);
  tick();
  assert.equal(c.assistYaw, 0);
  tick({ focus: true, right: true });
  assert.ok(!c.assisted && p.yaw < 0);
  tick({ focus: true, forward: true, sprint: true });
  assert.ok(!c.assisted && p.isSprinting);
});
test('Focus steers a punch toward the hostile without hitting a closer neutral pedestrian', () => {
  const { tick, sim, p, rival } = encounter(1.1);
  rival.x += 1.18;
  rival.reaction = hostile();
  const neutral = resident(12, { x: p.x + 0.41, z: p.z + 0.65 }, Math.PI, []);
  neutral.pauseTimer = 10;
  sim.npcs.push(neutral);
  tick({ focus: true }, 5);
  tick({ ...punch, focus: true });
  tick({ focus: true }, 7);
  assert.ok(rival.hp < 100);
  assert.equal(neutral.hp, 100);
  assert.equal(p.yaw, 0);
});
test('A telegraphed counter misses when the player steps away', () => {
  const { tick, p, rival } = encounter();
  const hp = p.hp,
    armor = p.armor;
  rival.reaction = { ...hostile(), wind: 0.24 };
  tick({ backward: true }, 17);
  assert.ok(rival.reaction.swing > 0);
  assert.equal(p.hp, hp);
  assert.equal(p.armor, armor);
});
test('The sprint punch uses a short burst. Backward sprint, jump and vehicle entry break away immediately', () => {
  const { tick, sim, p, c, rival } = encounter(2.8);
  // Already at a full run when the punch is thrown.
  p.vz = 10.5;
  tick({ ...punch, sprint: true, forward: true });
  assert.equal(c.swing?.kind, 'shove');
  tick({ forward: true, sprint: true });
  assert.ok(p.vz > 12);
  tick({ forward: true, sprint: true }, 7);
  assert.ok(rival.hp < 100 && !rival.knockdownTimer);
  tick({ backward: true, sprint: true, guard: true });
  assert.ok(!c.guard);
  tick({ backward: true, sprint: true, guard: true }, 60);
  assert.ok(p.vz < -10);
  tick(kick);
  assert.ok(c.swing);
  tick({ jumpJustPressed: true, forward: true });
  assert.ok(!c.swing);
  tick({ forward: true }, 6);
  assert.ok(!p.isGrounded && p.y > 0);
  tick({}, 65);
  assert.ok(p.isGrounded);
  const car = createVehicle('escape', 'silk_sedan', p.x + 3, p.z, 0, 'none', false);
  sim.vehicles.push(car);
  tick(kick);
  assert.ok(c.swing);
  tick({ interactJustPressed: true });
  assert.ok(!c.swing && p.boarding?.car === car.id);
  for (let i = 0; i < 400 && !p.inVehicleId; i++) tick();
  assert.equal(p.inVehicleId, car.id);
  tick();
  assert.ok(!c.swing && !rival.reaction);
  tick({ interactJustPressed: true });
  assert.ok(!p.inVehicleId && !c.swing);
});
test('A moving frontal guard reduces damage. Rear attacks bypass it and armor protects health before respawn', () => {
  const { p, tick, sim, rival } = encounter();
  p.hp = 9;
  p.armor = 11;
  rival.reaction = { ...hostile(), wind: 0.01 };
  tick({ guard: true, backward: true });
  assert.ok(p.vz < 0);
  assert.equal(p.armor, 8);
  p.yaw = Math.PI;
  Object.assign(rival.reaction, { wind: 0.01, swing: 0 });
  tick({ guard: true });
  assert.equal(p.armor, 0);
  assert.equal(p.hp, 2);
  Object.assign(rival.reaction, { wind: 0.01, swing: 0 });
  tick();
  assert.equal(sim.respawnBanner?.kind, 'wasted');
  assert.equal(p.hp, p.maxHp);
  assert.ok(!rival.reaction && !sim.combat.guard);
});
test('Rivals circle, alternate a pair of punches and a retreat, then abandon a distant player', () => {
  const { tick, p, rival } = encounter();
  p.armor = 0;
  rival.reaction = { ...hostile(), rest: 0.25 };
  const x = rival.x,
    hp = p.hp;
  tick({}, 10);
  assert.ok(Math.abs(rival.x - x) > 0.04);
  tick({}, 68);
  assert.equal(p.hp, hp - 30);
  const z = rival.z;
  tick({}, 18);
  assert.ok(rival.z > z);
  tick({ backward: true, sprint: true }, 100);
  assert.equal(rival.reaction, undefined);
});
test('Grounded collapse rewards only once and persists until distant repopulation', () => {
  const { sim, tick, rival, p } = encounter();
  const cash = sim.cashKzt,
    score = sim.score;
  rival.hp = 1;
  tick(punch);
  tick({}, 30);
  standDown(sim);
  assert.ok(rival.isDead && rival.deathTimer > 27 && rival.y === 0);
  assert.equal(rival.rotX, -Math.PI / 2);
  rival.deathTimer = 0.05;
  tick(punch);
  tick({}, 20);
  assert.equal(sim.cashKzt, cash + 500);
  assert.equal(sim.score, score + 150);
  assert.equal(sim.combat.kills, 1);
  assert.ok(rival.isDead);
  p.z -= 40;
  tick();
  assert.ok(!rival.isDead && !rival.impact && rival.hp === rival.maxHp);
});
test('An ambient pedestrian can be hit and retains the same state after crowd refresh', () => {
  const { sim, tick } = encounter();
  sim.npcs = [];
  const crowd = new Crowd(sim.aabbs);
  const walk = crowdPaths(sim.aabbs)[0];
  const spot = walkAt(walk, sim.elapsedTime);
  Object.assign(sim.player, { x: spot.x, z: spot.z });
  crowd.activate(sim);
  const n = sim.npcs.find((n) => n.routeId !== undefined);
  assert.ok(n);
  sim.npcs = [n];
  Object.assign(sim.player, { x: n.x, z: n.z - 1, yaw: 0 });
  tick({ hitJustPressed: true });
  tick({}, 6);
  assert.ok(n.hp < 100);
  crowd.activate(sim);
  assert.deepEqual(
    sim.npcs.filter((person) => person.routeId === n.routeId),
    [n]
  );
});

test('All four styles chain at 20–120 Hz when the next tap lands during hit-stop', () => {
  for (const hz of [20, 30, 60, 120])
    for (const [i, style] of STYLES.entries()) {
      const { sim, tick, c, rival } = encounter(1.38, hz);
      for (let j = 0; j < i; j++) cycleStyle(sim);
      assert.equal(buildHudSnapshot(sim).combat.style, style.name);
      tick(punch);
      for (const [index, kind] of style.chain.entries()) {
        const reason = style.name + ' ' + kind + ' ' + hz + 'Hz';
        assert.equal(c.swing?.kind, kind, reason);
        const hp = rival.hp;
        for (let j = 0; j < hz && !c.swing?.contacted; j++) tick();
        assert.ok(rival.hp < hp, reason);
        assert.equal(rival.y, 0);
        assert.equal(!!rival.knockdownTimer, index === 2);
        standDown(sim);
        if (index === 2) break;
        cycleStyle(sim);
        assert.equal(c.style, i, 'no animation cancelling by switching styles');
        tick(punch);
        for (let j = 0; j < hz && c.swing?.kind === kind; j++) tick();
      }
      tick({}, hz);
      tick(kick);
      assert.equal(c.swing?.kind, style.heavy);
    }
});
test('Free aiming favours the centre, losing a hostile during windup never transfers a blow to a bystander', () => {
  const { sim, rival, p, tick } = encounter(1.46);
  const other = resident(8, { x: p.x + 0.69, z: p.z + 1.1 }, Math.PI, []);
  other.pauseTimer = 6;
  sim.npcs.push(other);
  tick(punch);
  tick({}, 7);
  assert.ok(rival.hp < 100);
  assert.equal(other.hp, 100);
  tick({}, 15);
  rival.reaction = hostile();
  tick({ ...punch, focus: true });
  rival.z += 12;
  tick({ focus: true }, 10);
  assert.equal(other.hp, 100);
});
test('Holding sprint after a shove leaves room between the actors during recovery', () => {
  const { tick, p, rival } = encounter(2.8);
  const run = { forward: true, sprint: true };
  p.vz = 10.5;
  tick({ ...run, ...punch });
  tick(run, 18);
  assert.ok(rival.hp < 100);
  assert.ok(rival.z - p.z > 0.89);
  // He was running at the rival, so it takes a moment to turn the momentum around.
  tick({ sprint: true, backward: true }, 20);
  assert.ok(p.vz < 0);
});

test('Guard and Jump step out of the way of a punch, and the answer follows at once', () => {
  const fight = (dodge: boolean, side: Partial<InputState> = {}) => {
    const { sim, p, c, rival, tick } = encounter(1.4);
    rival.reaction = { ...hostile(), rest: 0, wind: 0.12, pair: false };
    rival.yaw = Math.atan2(p.x - rival.x, p.z - rival.z);
    p.armor = 0;
    const from = { x: p.x, z: p.z },
      hp = p.hp;
    if (dodge) tick({ guard: true, jumpJustPressed: true, ...side });
    for (let i = 0; i < 12; i++) tick(dodge ? { guard: true, ...side } : {});
    const away = Math.hypot(p.x - from.x, p.z - from.z);
    return { sim, p, c, tick, hurt: hp - p.hp, away, dx: p.x - from.x, dz: p.z - from.z };
  };
  assert.ok(fight(false).hurt > 0, 'the punch would have hit');
  const back = fight(true);
  assert.equal(back.hurt, 0);
  assert.ok(back.p.isGrounded, 'a dodge is no jump');
  assert.ok(back.away > 0.5 && back.away < DODGE.back + 0.05, back.away.toFixed(2));
  // Left and right of where he faces.
  const { yaw } = back.p,
    aside = (r: { dx: number; dz: number }) => r.dx * Math.cos(yaw) - r.dz * Math.sin(yaw);
  assert.ok(aside(fight(true, { left: true })) > 0.45);
  assert.ok(aside(fight(true, { right: true })) < -0.45);
  // A tap during the dodge starts the counter when it is over.
  back.tick({ guard: true, hitJustPressed: true });
  for (let i = 0; i < 40 && !back.c.swing; i++) back.tick();
  assert.ok(back.c.swing);
  assert.equal(back.c.dodge, null);
});
test('Some freeze when a shot is fired, all of them run in the end', () => {
  const sim = createInitialSimState('playing'),
    p = sim.player;
  p.inVehicleId = null;
  sim.npcs = Array.from({ length: 40 }, (_, i) => resident(i * 3 + 1, { x: p.x + 12 + (i % 8), z: p.z + Math.floor(i / 8) * 2 }, 0, [p]));
  panic(sim, p.x, p.z, 45);
  const down = sim.npcs.filter((n) => n.reaction?.cower);
  assert.ok(down.length > 2 && down.length < 20, String(down.length));
  const x = down[0].x;
  for (let i = 0; i < 60; i++) updateRivals(sim, 1 / 60, () => {});
  assert.equal(down[0].x, x);
  for (let i = 0; i < 240; i++) updateRivals(sim, 1 / 60, () => {});
  assert.ok(sim.npcs.every((n) => !n.reaction?.cower && n.reaction?.fleeing));
  assert.ok(Math.hypot(down[0].x - p.x, down[0].z - p.z) > 14);
});
