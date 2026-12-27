import test from 'node:test';
import assert from 'node:assert/strict';
import { DataUtils, Vector3 } from 'three';
import { createInitialSimState } from '../vehiclePhysics';
import { Actor, BLENDS } from './actor';
import { AIM, BENCH, TREAD } from './acts';
import { sample } from './clip';
import { Fall } from './fall';
import { BLOWS, COVER, FIGHT, HURT } from './fight';
import { Idle } from './idle';
import { Machine, type Action } from './machine';
import { FRIGHT, GAITS_OF_TARAZ, habitOf, walkOf } from './manners';
import { NpcMotion } from './npc';
import { PlayerMotion } from './player';
import { FLAIL, HANG, LAND_HARD, NEUTRAL, WAITS } from './poses';
import { rowAt, shootReels } from './reels';
import { row } from './sheet';
import { ANKLE, at, BALL, BONE_COUNT, BONES, FOOT, HEEL, PARENT, REST, SIDES } from './skeleton';
import { pushOut, type Solid } from './solids';
import { CHEER, COWER, DUCK } from './social';
import { resident } from '../combat';
import { surfaceAt } from '../terrain';

const DEG = 180 / Math.PI;
interface Step {
  vx?: number;
  vz?: number;
  yaw?: number;
}
/** Walk an actor along a plan and measure what its feet and joints do. */
function drive(plan: (t: number) => Step, seconds: number, fps = 60, ground: (x: number, z: number) => number = () => 0, setup?: (a: Actor) => void) {
  const a = new Actor(),
    idle = new Idle(3),
    base = row(),
    dt = 1 / fps,
    found = { worst: 0, slide: 0, under: 0, float: 0, spin: 0, way: 0, a };
  a.ground = ground;
  setup?.(a);
  const at_ = { x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 0, grounded: true };
  const last: ({ heel: boolean; p: Vector3 } | null)[] = [null, null];
  let old = a.pose.q.map((q) => q.clone());
  for (let i = 0; i * dt <= seconds; i++) {
    const s = plan(i * dt);
    Object.assign(at_, { vx: s.vx ?? 0, vz: s.vz ?? 0, yaw: s.yaw ?? at_.yaw });
    at_.x += at_.vx * dt;
    at_.z += at_.vz * dt;
    found.way += Math.hypot(at_.vx, at_.vz) * dt;
    a.follow(at_, dt);
    idle.draw(base, dt, 1, true);
    a.locomotion(base, dt);
    a.finish(dt);
    a.y = a.stride.level;
    let lowest = Infinity;
    for (const side of SIDES) {
      const f = a.stride.feet[side],
        q = a.frame.rot[FOOT[side]],
        c = Math.cos(at_.yaw),
        sn = Math.sin(at_.yaw);
      const spot = (z: number) => {
        const p = new Vector3(0, -ANKLE, z).applyQuaternion(q).add(a.frame.pos[FOOT[side]]);
        return new Vector3(at_.x + p.x * c + p.z * sn, a.y + p.y, at_.z - p.x * sn + p.z * c);
      };
      const heel = spot(HEEL),
        ball = spot(BALL),
        low = Math.min(heel.y - ground(heel.x, heel.z), ball.y - ground(ball.x, ball.z));
      lowest = Math.min(lowest, low);
      if (!f.down) {
        last[side] = null;
        continue;
      }
      if (i * dt > 0.05) found.under = Math.min(found.under, low);
      // A planted foot turns over its heel or its ball. That point must stay where it is.
      const onHeel = f.out.pitch <= 0,
        p = onHeel ? heel : ball,
        before = last[side];
      if (before && before.heel === onHeel) {
        const d = Math.hypot(p.x - before.p.x, p.z - before.p.z);
        found.slide += d;
        found.worst = Math.max(found.worst, d);
      }
      last[side] = { heel: onHeel, p };
    }
    if (i * dt > 0.4) found.float = Math.max(found.float, lowest);
    if (i > 3)
      for (let j = 0; j < BONE_COUNT; j++) found.spin = Math.max(found.spin, (old[j].angleTo(a.pose.q[j]) / dt) * DEG);
    old = a.pose.q.map((q) => q.clone());
  }
  return found;
}

test('Blend times are the ones that were asked for, and changes really take that long', () => {
  assert.deepEqual(
    [BLENDS['idle>walk'], BLENDS['walk>run'], BLENDS['run>sprint'], BLENDS['sprint>stop'], BLENDS['air>land'], BLENDS['land>move']],
    [0.2, 0.15, 0.12, 0.3, 0.15, 0.2]
  );
  const a = new Actor(),
    base = row().map((_, i) => NEUTRAL[i]);
  const at_ = { x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 0, grounded: true };
  const go = (v: number, until: () => boolean) => {
    let t = 0;
    do {
      at_.vz = v;
      at_.z += v / 240;
      a.follow(at_, 1 / 240);
      a.locomotion(base, 1 / 240);
      a.finish(1 / 240);
      t += 1 / 240;
    } while (!until() && t < 2);
    return t;
  };
  go(0, () => true);
  const near = (t: number, want: number) => assert.ok(Math.abs(t - want) < 0.012, `${t} instead of ${want}`);
  near(go(1.4, () => a.go >= 1), 0.2);
  near(go(5.5, () => a.stride.mix[1] > 0.999), 0.15);
  near(go(11, () => a.stride.mix[2] > 0.999), 0.12);
  near(go(0, () => a.go <= 0), 0.3);
});

test('Planted feet do not slide, sink or float: any gait, direction and turn', () => {
  const runs: [string, (t: number) => Step, number][] = [
    ['stroll', () => ({ vz: 1.2 }), 1.5],
    ['walk', () => ({ vz: 1.75 }), 1.5],
    ['jog', () => ({ vz: 6.2 }), 2.5],
    ['sprint', () => ({ vz: 10.8 }), 3],
    ['backwards', () => ({ vz: -3 }), 3],
    ['sideways', () => ({ vx: 2.4 }), 2],
    ['diagonal', () => ({ vx: 2, vz: 2 }), 2],
    ['turn on the spot', (t) => ({ yaw: Math.min(Math.PI, t * 3.2) }), 1.5],
    ['bend', (t) => ({ yaw: t * 1.6, vx: Math.sin(t * 1.6) * 5.5, vz: Math.cos(t * 1.6) * 5.5 }), 3],
  ];
  for (const [name, plan] of runs)
    for (const fps of [30, 60, 144]) {
      const r = drive(plan, 3, fps),
        speed = r.way / 3;
      // Per frame, against the way of the body in the same frame.
      assert.ok(r.worst < 0.004 + (speed / fps) * 0.1, `${name} at ${fps}: ${(r.worst * 1000).toFixed(1)} mm`);
      assert.ok(r.slide < 0.02 + r.way * 0.02, `${name} at ${fps}: ${r.slide.toFixed(3)} m of ${r.way.toFixed(1)}`);
      assert.ok(r.under > -0.012, `${name} at ${fps}: ${(r.under * 1000).toFixed(0)} mm under ground`);
      // Running has a moment in the air, walking and standing have none.
      if (speed < 3) assert.ok(r.float < 0.03, `${name} at ${fps} floats ${(r.float * 1000).toFixed(0)} mm`);
    }
});
test('Speeding up and stopping keep the feet on the ground and the joints calm', () => {
  const r = drive((t) => ({ vz: t < 0.5 ? 0 : t < 1.4 ? (t - 0.5) * 12 : t < 2 ? 10.8 : Math.max(0, 10.8 - (t - 2) * 21) }), 3.4);
  assert.ok(r.worst < 0.02, (r.worst * 1000).toFixed(1));
  assert.ok(r.under > -0.015);
  // Shins of a sprinter are fast. Anything beyond that is a jump cut.
  assert.ok(r.spin < 2100, r.spin.toFixed(0));
  assert.equal(r.a.stride.moving, false);
  assert.ok(r.a.stride.feet.every((f) => f.down));
});
test('Feet find steps and slopes', () => {
  const stairs = (_: number, z: number) => Math.max(0, Math.min(6, Math.floor((z - 1) / 0.42))) * 0.15,
    ramp = (_: number, z: number) => Math.max(0, z - 1) * 0.24;
  const up = drive(() => ({ vz: 1.4 }), 3.4, 60, stairs);
  assert.ok(up.under > -0.05, `${(up.under * 1000).toFixed(0)} mm in the steps`);
  assert.ok(up.a.y > 0.8);
  const hill = drive(() => ({ vz: 1.6 }), 3, 60, ramp);
  assert.ok(hill.under > -0.02, `${(hill.under * 1000).toFixed(0)} mm in the ramp`);
  assert.ok(hill.worst < 0.01);
  // Beside a high edge the feet stay below.
  const ledge = drive(() => ({ vz: 5 }), 2, 60, (x) => (x > 0.12 ? 1.4 : 0));
  assert.ok(ledge.a.y < 0.05 && ledge.worst < 0.01, 'climbs the wall beside him');
  // The sole lies on the slope.
  const flat = hill.a.stride.feet.find((f) => f.down)!;
  assert.ok(Math.abs(flat.slope.z - 0.24) < 0.01);
});
test('The same second looks the same at 30, 60 and 144 frames', () => {
  const plan = (t: number) => ({ vz: Math.min(6, t * 8), yaw: 0 });
  const [a, b, c] = [30, 60, 144].map((fps) => drive(plan, 2, fps));
  for (const other of [a, c]) {
    assert.ok(Math.abs(other.a.stride.phase - b.a.stride.phase) < 0.12, 'beat');
    assert.ok(Math.abs(other.a.go - b.a.go) < 0.01);
  }
});

const legal = (a: Actor, what: string) => {
  for (const [i, q] of a.pose.q.entries()) {
    assert.ok([q.x, q.y, q.z, q.w].every(Number.isFinite), what + ' ' + BONES[i]);
    assert.ok(Math.abs(q.length() - 1) < 1e-3, what + ' ' + BONES[i]);
  }
  // Knees and elbows are hinges: they only bend one way.
  for (const [bone, sign] of [
    ['shinR', 1],
    ['shinL', 1],
    ['foreR', -1],
    ['foreL', -1],
  ] as const)
    assert.ok(a.pose.q[at[bone]].x * a.pose.q[at[bone]].w * sign > -0.09, `${what}: ${bone} bends the wrong way`);
  // Nobody stands like a scarecrow, with straight arms stretched out to both sides.
  const level = (b: number) => Math.abs(a.frame.pos[at[b ? 'handL' : 'handR']].y - a.frame.pos[at[b ? 'armL' : 'armR']].y) < 0.1,
    wide = (b: number) => Math.abs(a.frame.pos[at[b ? 'handL' : 'handR']].x - a.frame.pos[at[b ? 'armL' : 'armR']].x) > 0.46;
  assert.ok(!([0, 1].every(level) && [0, 1].every(wide)), what + ': T-pose');
};
test('Every pose is one a body can take, and any of them can interrupt any other', () => {
  const spare = row();
  const poses: [string, (t: number) => ArrayLike<number>, boolean][] = [
    ['stand', () => NEUTRAL, false],
    ['fight', () => FIGHT, false],
    ['cover', () => COVER, false],
    ['aim', () => AIM, false],
    ['cower', () => COWER, false],
    ['duck', () => DUCK, false],
    ['sit', () => BENCH, true],
    ['hang', () => HANG, true],
    ['flail', (t) => sample(FLAIL, t, spare), true],
    ['swim', (t) => sample(TREAD, t, spare), true],
    ['cheer', (t) => sample(CHEER, t, spare), false],
    ['hard landing', (t) => sample(LAND_HARD, t, spare), false],
    ...Object.entries(BLOWS).map(([k, c]) => [k, (t: number) => sample(c, t * 6, spare), false] as [string, (t: number) => ArrayLike<number>, boolean]),
    ...Object.entries(HURT).map(([k, c]) => ['hit ' + k, (t: number) => sample(c, t * 2, spare), false] as [string, (t: number) => ArrayLike<number>, boolean]),
    ...WAITS.map((c) => [c.name, (t: number) => sample(c, t, spare), false] as [string, (t: number) => ArrayLike<number>, boolean]),
  ];
  const dt = 1 / 60;
  poses.forEach(([name, pose], i) => {
    const [other, next] = poses[(i * 7 + 5) % poses.length],
      a = new Actor(),
      still = { x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 0, grounded: true };
    const show = (key: string, p: typeof pose, t: number) => {
      a.follow(still, dt);
      a.row.set(p(t));
      a.layer('body', key, 0.2);
      a.finish(dt);
      legal(a, `${key} after ${key === name ? 'nothing' : name}`);
    };
    for (let f = 0; f < 14; f++) show(name, pose, f * dt);
    const before = a.pose.q.map((q) => q.clone()),
      hips = a.pose.hips.clone();
    show(other + '!', next, 0);
    // In the first frame of a change hardly anything has moved.
    const jump = Math.max(...before.map((q, b) => q.angleTo(a.pose.q[b]) * DEG));
    assert.ok(jump < 30, `${name} to ${other}: ${jump.toFixed(0)}° in one frame`);
    // Water has another level than land. The game moves the figure for that.
    if (name !== 'swim' && other !== 'swim') assert.ok(hips.distanceTo(a.pose.hips) < 0.08, `${name} to ${other}: hips jump`);
    for (let f = 1; f < 12; f++) show(other + '!', next, f * dt);
  });
});
test('The more important action wins, at once and from anywhere', () => {
  const want = new Set<string>(['move']),
    names = ['move', 'sit', 'fall'],
    log: string[] = [];
  const actions: Action<null>[] = names.map((name, i) => ({
    name,
    rank: i * 10,
    wants: () => want.has(name),
    blend: 0.1,
    enter: () => log.push(name),
    draw: (_, a) => a.row.set(NEUTRAL),
  }));
  const m = new Machine(actions),
    a = new Actor();
  const now = () => (m.run(null, a, 1 / 60), m.now.name);
  assert.equal(now(), 'move');
  want.add('fall');
  assert.equal(now(), 'fall');
  want.add('sit');
  assert.equal(now(), 'fall');
  want.delete('fall');
  assert.equal(now(), 'sit');
  want.clear();
  assert.equal(now(), 'move');
  assert.deepEqual(log, ['move', 'fall', 'sit', 'move']);
});

test('A falling body keeps its bones, stays above ground, avoids cars and comes to rest', () => {
  const still = { x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 0, grounded: true };
  for (const [name, push] of [
    ['punch', { vx: 0, vy: 0, vz: 0, thrown: false, dx: 0, dz: -1, hard: 2.4 }],
    ['car', { vx: 9, vy: 4, vz: 2, thrown: true, spin: 2 }],
    ['bail', { vx: 3, vy: 0, vz: 14, thrown: false, spin: 2.4 }],
  ] as const) {
    const a = new Actor(),
      fall = new Fall(),
      wall: Solid = { x: 3.2, z: 0, cos: 1, sin: 0, w: 1, d: 9, top: 0.9, vx: 0, vz: 0 };
    a.follow(still, 1 / 60);
    a.row.set(NEUTRAL);
    a.finish(1 / 60);
    fall.start(a, push);
    let t = 0;
    for (; t < 4 && !fall.doll.asleep; t += 1 / 60) {
      a.floppy = true;
      fall.update(a, 0, 0, false, false, 1 / 60, [wall]);
      a.finish(1 / 60);
      legal(a, name);
      for (const p of fall.doll.p) {
        assert.ok(p.y > surfaceAt(p.x, p.z) + 0.03, `${name}: ${p.y.toFixed(3)} m`);
        // Not inside the car next to him.
        assert.ok(!(p.x > 2.24 && p.x < 4.16 && Math.abs(p.z) < 8.9 && p.y < 0.86), name + ' ends up in the car');
      }
      const { p } = fall.doll,
        thigh = p[0].distanceTo(p[4]);
      assert.ok(Math.abs(thigh - 0.39) < 0.05, `${name}: thigh of ${thigh.toFixed(2)} m`);
    }
    assert.ok(t < 3.9, name + ' never lies still');
    // On the way up the body starts where it lies.
    const hips = a.frame.pos[0].clone().applyAxisAngle(new Vector3(0, 1, 0), a.body.yaw).add(new Vector3(a.body.x, a.y, a.body.z));
    a.floppy = false;
    fall.findFeet(a);
    a.layer('body', 'rise', 0.3);
    fall.rise(a, 0);
    a.finish(1 / 60);
    const after = a.frame.pos[0].clone().applyAxisAngle(new Vector3(0, 1, 0), a.body.yaw).add(new Vector3(a.body.x, a.y, a.body.z));
    assert.ok(hips.distanceTo(after) < 0.12, `${name}: jumps ${hips.distanceTo(after).toFixed(2)} m to get up`);
    for (let i = 1; i <= 80; i++) {
      fall.rise(a, i / 60);
      a.finish(1 / 60);
      legal(a, name + ' rising');
    }
    assert.ok(a.frame.pos[at.head].y > 1.4, 'stands again');
  }
});
test('A moving car takes a body along instead of driving through it', () => {
  const car: Solid = { x: 0, z: 0, cos: 1, sin: 0, w: 0.9, d: 2, top: 0.9, vx: 0, vz: 10 },
    p = new Vector3(0, 0.3, 1.95),
    old = p.clone();
  pushOut(p, old, 0.1, [car], 1 / 120);
  assert.ok(p.z >= 2.09);
  assert.ok((p.z - old.z) * 120 > 9.9);
});

test('Everybody walks differently and nobody in step', () => {
  const sim = createInitialSimState('playing'),
    people = Array.from({ length: 60 }, (_, i) => resident(i * 13 + 5, { x: i * 3, z: 0 }, 0, [{ x: 0, z: 900 }]));
  const styles = new Set(people.map(walkOf)),
    habits = new Set(people.map(habitOf));
  assert.ok(styles.size >= 6, 'ways of walking: ' + styles.size);
  assert.ok(habits.size >= 4, 'habits: ' + habits.size);
  sim.player.x = sim.player.z = 500;
  const bodies = people.slice(0, 24).map((n) => new NpcMotion(n));
  for (let f = 0; f < 300; f++)
    bodies.forEach((b, i) => {
      people[i].z += people[i].speed / 60;
      b.update(people[i], sim, 1 / 60);
    });
  const beats = bodies.map((b) => b.actor.stride.phase % 1).sort((a, b) => a - b);
  // Spread over the whole cycle: no gap larger than a quarter, no crowd on one beat.
  let gap = 1 - beats[beats.length - 1] + beats[0];
  for (let i = 1; i < beats.length; i++) gap = Math.max(gap, beats[i] - beats[i - 1]);
  assert.ok(gap < 0.3, 'gap ' + gap.toFixed(2));
  // Standing around they do not do the same thing at the same time either.
  const doing = bodies.map((b, i) => {
    people[i].waypoints = [];
    for (let f = 0; f < 400; f++) b.update(people[i], sim, 1 / 60);
    return b.idle.doing;
  });
  assert.ok(new Set(doing).size >= 3, doing.join(', '));
});

test('The distant crowd walks on real steps and hands over to full figures without a hitch', () => {
  const reels = shootReels(GAITS_OF_TARAZ, FRIGHT),
    { data, width } = reels.texture.image as unknown as { data: Uint16Array; width: number };
  const joint = (r: number, b: number, y = 0, z = 0) => {
    // Where a point next to a joint of the rest pose ends up, read like the shader does: mixed between two rows.
    const lo = Math.floor(r),
      out = new Vector3();
    for (const [rw, k] of [
      [lo, 1 - (r - lo)],
      [lo + 1, r - lo],
    ])
      for (let c = 0; c < 3; c++) {
        const o = (rw * width + b * 3 + c) * 4,
          v = (i: number) => DataUtils.fromHalfFloat(data[o + i]);
        out.setComponent(c, out.getComponent(c) + k * (v(0) * REST[b].x + v(1) * (REST[b].y + y) + v(2) * (REST[b].z + z) + v(3)));
      }
    return out;
  };
  reels.walk.forEach((w, i) => {
    assert.ok(w.length > 0.9 && w.length < 1.6, 'length of a double step');
    // Heel or ball stay on their print while the body passes by.
    let worst = 0;
    for (const z of [HEEL, BALL])
      for (let d = 0; d < w.length; d += 0.02) {
        const a = joint(rowAt(w, d), at.footR, -ANKLE, z),
          b = joint(rowAt(w, d + 0.02), at.footR, -ANKLE, z);
        if (a.y < 0.004 && b.y < 0.004) worst = Math.max(worst, Math.abs(b.z - a.z + 0.02));
      }
    assert.ok(worst < 0.012, `style ${i}: ${(worst * 1000).toFixed(0)} mm`);
  });
  // The last picture of a fall lies on the ground, the last one of getting up stands.
  assert.ok(joint(reels.fall.row + reels.fall.frames - 1, at.head).y < 0.5);
  assert.ok(joint(reels.rise.row + reels.rise.frames - 1, at.head).y > 1.4);
  // Somebody comes closer in the middle of a step.
  const sim = createInitialSimState('playing');
  for (const id of [3, 8, 21, 34]) {
    const n = resident(id, { x: 40, z: 60 }, 1.1, [{ x: 0, z: 900 }]),
      m = new NpcMotion(n),
      reel = reels.walk[walkOf(n)];
    n.speed = 1.35;
    m.join(n, 0.37);
    assert.ok(Math.abs(((m.actor.stride.phase - 0.37 + 1.5) % 1) - 0.5) < 0.03, 'phase');
    const seen = rowAt(reel, 0.37 * reel.length);
    m.update(n, sim, 1 / 600);
    for (const b of [at.footR, at.footL, at.shinR, at.shinL, at.hips]) {
      const off = joint(seen, b).distanceTo(m.actor.frame.pos[b]);
      assert.ok(off < 0.09, `${n.id} ${BONES[b]}: ${off.toFixed(3)} m`);
    }
  }
});

test('Nurislam blends between everything the game asks of him', () => {
  const sim = createInitialSimState('playing'),
    p = sim.player,
    m = new PlayerMotion();
  p.inVehicleId = null;
  Object.assign(p, { x: 0, z: 700, y: 0, vx: 0, vz: 0, yaw: 0, isGrounded: true, isSitting: false });
  sim.npcs = [];
  let old = m.actor.pose.q.map((q) => q.clone()),
    head = 0,
    lowest = 9;
  const seen: string[] = [];
  /** Bring the speed there as fast as the game does. */
  const speed = (goal: number) => () => (p.vz += Math.max(-21 / 60, Math.min(27 / 60, goal - p.vz)));
  const run = (seconds: number, change?: () => void, each?: () => void) => {
    change?.();
    lowest = 9;
    for (let i = 0; i < seconds * 60; i++) {
      each?.();
      p.x += p.vx / 60;
      p.z += p.vz / 60;
      m.update(sim, 1 / 60);
      const now = m.machine.now.name,
        turned = old.map((q, b) => q.angleTo(m.actor.pose.q[b]) * DEG),
        most = Math.max(...turned);
      // A body that is thrown about is quicker than one that moves by itself.
      if (seen.length) assert.ok(most < (now === 'fall' ? 62 : 45), `${now} (${seen.length}, ${i}): ${BONES[turned.indexOf(most)]} turns ${most.toFixed(0)}° in a frame`);
      old = m.actor.pose.q.map((q) => q.clone());
      head = m.actor.frame.pos[at.head].y;
      lowest = Math.min(lowest, head);
      legal(m.actor, now);
    }
    seen.push(m.machine.now.name);
  };
  run(0.6);
  run(0.6, undefined, speed(6.2));
  run(0.2, () => Object.assign(p, { isGrounded: false, y: 0.5 }));
  run(
    0.3,
    () => {
      Object.assign(p, { isGrounded: true, y: 0 });
      Object.assign((p.footing ??= { windup: 0, impact: 0, landed: 0, turn: 0 }), { impact: 14, landed: 0 });
    },
    speed(0)
  );
  assert.ok(lowest < 1.36, `the knees give way on a hard landing: ${lowest.toFixed(2)}`);
  run(1, () => (p.footing!.landed = 5), speed(0));
  run(0.5, () => {
    sim.combat.guard = true;
  });
  run(
    0.4,
    () => {
      sim.combat.guard = false;
      sim.combat.swing = { kind: 'kick', elapsed: 0, contacted: false, hold: 0 };
    },
    () => (sim.combat.swing!.elapsed += 1 / 60)
  );
  run(0.7, () => {
    sim.combat.swing = null;
    p.isSitting = true;
    p.sitBenchLabel = 'Park Bench';
  });
  run(0.8, () => (p.isSitting = false));
  run(1.4, () => (p.tumble = { age: 0, left: 2 }));
  run(1.1, () => (p.tumble!.left = 1));
  run(0.6, () => {
    p.tumble = undefined;
    // Facing the other way when he is up.
    p.yaw = 2.6;
  });
  run(0.8, undefined, speed(11));
  run(0.5, () => {
    p.boarding = undefined;
    p.isSprinting = false;
  }, speed(0));
  assert.deepEqual(seen, ['move', 'move', 'air', 'land', 'move', 'move', 'move', 'sit', 'move', 'fall', 'rise', 'move', 'move', 'move']);
  assert.ok(head > 1.3);
});
test('The skeleton is one tree with a parent before every child', () => {
  assert.equal(PARENT[0], -1);
  PARENT.slice(1).forEach((p, i) => assert.ok(p >= 0 && p <= i, BONES[i + 1]));
});
