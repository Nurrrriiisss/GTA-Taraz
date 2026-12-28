import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Governor } from './governor';
import { FrameLog } from './overlay';
import { BUDGET, lowerLevel, ORDER, readChoice, resolveLevel, safeLevel, TIERS, type Level, type Tier } from './quality';
import { cardName, isBuiltIn, isDirect3D, isSoftware } from './card';
import { depthRead, platform } from './atmosphere';
import { compose, crowdsOf, ITEMS, Limiter, parse, readSettings, show, writeSettings, type Settings } from './settings';
import { blankLook, HOURS, lookAt } from './palette';
import { heightField, PANORAMA, paintRange } from './mountains';
import { residentialBlocks } from './facades';
import { TARAZ_BUILDINGS } from '../tarazMapData';

test('the look of the day has no jumps, also across midnight', () => {
  const a = blankLook(),
    b = blankLook();
  for (let h = 0; h < 24; h += 0.01) {
    lookAt(h, a);
    lookAt(h + 0.01, b);
    assert.ok(Math.abs(a.power - b.power) < 0.12, `key light jumps at ${h.toFixed(2)}`);
    assert.ok(Math.abs(a.exposure - b.exposure) < 0.02, `exposure jumps at ${h.toFixed(2)}`);
    for (let c = 0; c < 3; c++) assert.ok(Math.abs(a.horizon[c] - b.horizon[c]) < 0.03);
  }
  assert.deepEqual(lookAt(24, a), lookAt(0, b));
  assert.ok(HOURS.every(([h], i) => !i || h > HOURS[i - 1][0]));
});
test('sun and moon change over only while the key light is dark', () => {
  const sunUp = (h: number) => {
    const l = lookAt(h, blankLook());
    return l.sun > -4.01 && l.night < 0.805;
  };
  let swaps = 0;
  for (let h = 0; h < 24; h += 0.005)
    if (sunUp(h) !== sunUp(h + 0.005)) {
      swaps++;
      assert.ok(lookAt(h, blankLook()).power < 0.05, `light swings round at ${h.toFixed(2)}`);
    }
  assert.equal(swaps, 2);
});
test('the city is never lit by nothing', () => {
  for (let h = 0; h < 24; h += 0.1) {
    const l = lookAt(h, blankLook());
    assert.ok((l.fill + l.env + l.power) * l.exposure > 1, `too dark at ${h.toFixed(1)}`);
  }
});
test('graphics tier follows the choice, then the GPU', () => {
  assert.equal(readChoice('?gfx=high', 'low'), 'high');
  assert.equal(readChoice('?gfx=nonsense', 'low'), 'low');
  assert.equal(readChoice('', 'broken'), 'auto');
  assert.equal(readChoice('', null), 'auto');
  assert.equal(resolveLevel('high', 'SwiftShader', true, true), 'high');
  assert.equal(resolveLevel('auto', 'SwiftShader', true, false), 'low');
  assert.equal(resolveLevel('auto', 'ANGLE (Intel, Intel(R) UHD Graphics 630)', false, false), 'medium');
  assert.equal(resolveLevel('auto', 'ANGLE (Intel, Intel(R) Arc(TM) A770)', false, false), 'high');
  assert.equal(resolveLevel('auto', 'Adreno (TM) 740', false, true), 'medium');
  assert.equal(resolveLevel('auto', 'ANGLE (NVIDIA GeForce RTX 3060)', false, false), 'high');
  assert.equal(readChoice('?gfx=ultra', null), 'ultra');
  assert.equal(lowerLevel('ultra'), 'high');
  assert.equal(lowerLevel('high'), 'medium');
  assert.equal(lowerLevel('low'), null);
});
test('every tier costs no more than the one above it', () => {
  const cost = (t: (typeof TIERS)['low']) => [t.samples, t.shadow, t.ao, t.grass, t.range, t.detail, t.leaves, t.pixelRatio];
  for (let k = 1; k < ORDER.length; k++) cost(TIERS[ORDER[k - 1]]).forEach((v, i) => assert.ok(v <= cost(TIERS[ORDER[k]])[i], ORDER[k]));
  assert.ok(BUDGET.frameMs < 1000 / 59);
});
test('the snowy range stands in the south and closes on itself', () => {
  const h = heightField();
  const highest = (from: number, to: number) => {
    let top = 0;
    for (let t = from; t < to; t += 0.002) for (let km = 12; km < 36; km += 0.5) top = Math.max(top, h(t, km) / km);
    return top;
  };
  assert.ok(highest(0.4, 0.6) > 2 * highest(0, 0.08));
  assert.ok(highest(0.3, 0.7) < PANORAMA.top);
  for (const km of [14, 22, 30]) assert.ok(Math.abs(h(0.99999, km) - h(0, km)) < 0.02);
  const { crest } = paintRange();
  assert.equal(crest.image.width, PANORAMA.columns);
});
test('every house has a body, a roof and its details', () => {
  const lots = TARAZ_BUILDINGS.filter((b) => b.id.startsWith('osm_'));
  const { blocks, details } = residentialBlocks(lots);
  const count = (list: typeof blocks) => list.reduce((n, m) => n + m.count, 0);
  assert.equal(count(blocks), lots.length * 2);
  assert.ok(count(details) > 5000);
  for (const m of [...blocks, ...details]) assert.ok(m.castShadow && m.receiveShadow);
});

test('every item of the fine print changes the preset where it should and nowhere else', () => {
  assert.deepEqual(compose('high', {}), TIERS.high);
  const changed = (level: Level, s: Settings) => {
    const t = compose(level, s);
    return Object.keys(t).filter((k) => JSON.stringify(t[k as keyof Tier]) !== JSON.stringify(TIERS[level][k as keyof Tier]));
  };
  assert.deepEqual(changed('high', { shadows: 'off' }).sort(), ['farReach', 'farShadow', 'shadow', 'shadowReach', 'soft']);
  assert.deepEqual(changed('high', { corners: 'off' }), ['ao']);
  assert.deepEqual(changed('high', { edges: 'two' }), ['samples', 'smooth']);
  assert.equal(compose('high', { edges: 'fast' }).samples, 0);
  assert.equal(compose('low', { edges: 'four' }).samples, 4);
  assert.deepEqual(changed('low', { view: 'ultra' }).sort(), ['cars', 'detail', 'horizon', 'range']);
  assert.equal(compose('low', { view: 'ultra' }).cars.fine, TIERS.low.cars.fine);
  assert.equal(compose('low', { damage: 'ultra' }).cars.fine, TIERS.ultra.cars.fine);
  assert.deepEqual(changed('ultra', { reflections: 'off' }).sort(), ['mirror', 'wetMirror']);
  assert.equal(crowdsOf('low', { traffic: 'ultra' }).cars, 24);
  assert.equal(crowdsOf('ultra', { people: 'low' }).people, 0.5);
  // Each value that the menu offers is understood, and is written back the same way.
  for (const { id, choices } of ITEMS)
    for (const [value] of choices) {
      const s = { [id]: parse(id, value) } as Settings;
      assert.equal(show(id, s), value, `${id} ${value}`);
      assert.deepEqual(readSettings(writeSettings(s)), s);
      for (const level of ORDER) assert.ok(compose(level, s).range > 0);
    }
  assert.deepEqual(readSettings('{"shadows":"enormous","fps":"60","junk":1}'), { fps: 60 });
  assert.deepEqual(readSettings('not json'), {});
});
test('a limit of frames keeps its pace on every screen', () => {
  const shown = (screen: number, fps: number) => {
    const l = new Limiter();
    let n = 0;
    for (let i = 0; i < screen * 4; i++) if (!l.skip(1000 + (i * 1000) / screen, fps)) n++;
    return n / 4;
  };
  assert.equal(shown(60, 0), 60);
  for (const [screen, fps, want] of [
    [60, 30, 30],
    [60, 60, 60],
    [144, 60, 60],
    [144, 30, 30],
    [120, 90, 90],
    [75, 144, 75],
  ])
    assert.ok(Math.abs(shown(screen, fps) - want) <= want * 0.04 + 0.5, `${screen} Hz, limit ${fps}: ${shown(screen, fps)}`);
});
test('the panel tells the truth about uneven frames', () => {
  const log = new FrameLog();
  assert.deepEqual(log.read(), { now: 0, average: 0, low: 0, ms: 0 });
  for (let i = 0; i < 1000; i++) log.add(i % 100 === 50 ? 50 : 10);
  const r = log.read();
  assert.ok(Math.abs(r.average - 1000 / 10.4) < 0.2);
  // The slowest hundredth are the frames of 50 ms.
  assert.ok(Math.abs(r.low - 20) < 0.5, `${r.low}`);
  log.add(5000);
  assert.equal(log.count, 1000);
  for (let i = 0; i < 4000; i++) log.add(16.667);
  assert.equal(log.count, 3600);
  assert.ok(Math.abs(log.read().low - 60) < 0.1);
  assert.deepEqual([...log.last(2)].map(Math.round), [17, 17]);
});

/** Feeds a governor with the pace of an imagined machine for some seconds and lists its orders. */
function drive(g: Governor, seconds: number, pace: () => number) {
  const orders: string[] = [];
  for (let t = 0; t < seconds; ) {
    const dt = pace();
    t += dt;
    const o = g.frame(dt);
    if (o) orders.push(o === 'scale' ? `scale ${g.scale.toFixed(2)}` : o);
  }
  return orders;
}
test('a slow graphics card gets fewer pixels first, and a lower preset only after that', () => {
  let level = 3;
  const g: Governor = new Governor(() => level > 0),
    // A quarter of the time does not depend on the pixels.
    ms = () => (6 + 24 * g.scale * g.scale * (0.4 + level * 0.2)) / 1000,
    orders: string[] = [];
  for (let i = 0; i < 40; i++)
    for (const o of drive(g, 1, ms)) {
      orders.push(o);
      if (o === 'lower') level--;
      if (o === 'raise') level++;
    }
  assert.match(orders[0], /^scale 0\.85/);
  assert.ok(1 / ms() > 54, `${1 / ms()} after ${orders}`);
  // Once it is fast enough nothing changes any more, except for a careful try after a long time.
  assert.ok(drive(g, 9, ms).length <= 1);
});
test('a screen that is locked to 30 loses no quality for nothing', () => {
  const g = new Governor(() => true);
  drive(g, 30, () => 1 / 30);
  assert.equal(g.scale, 1);
  assert.deepEqual(drive(g, 60, () => 1 / 30), []);
});
test('single slow frames change nothing', () => {
  const g = new Governor(() => true);
  let n = 0;
  assert.deepEqual(drive(g, 60, () => (++n % 90 === 0 ? 0.05 : 1 / 60)), []);
  // Nor does a tab that was hidden for a while.
  assert.equal(g.frame(8), null);
});
test('the governor keeps to what the player has set', () => {
  // The resolution must not change, so only the preset is left.
  const fixed = new Governor(
    () => true,
    () => false
  );
  assert.equal(drive(fixed, 6, () => 1 / 35)[0], 'lower');
  assert.equal(fixed.scale, 1);
  // Neither may change.
  const none = new Governor(
    () => false,
    () => false
  );
  assert.deepEqual(drive(none, 30, () => 1 / 20), []);
  // Thirty frames were asked for, and thirty is what there is.
  const calm = new Governor(() => true);
  calm.goal = 30;
  assert.deepEqual(drive(calm, 30, () => 1 / 30), []);
  assert.match(drive(calm, 6, () => 1 / 20)[0], /^scale/);
});
test('the name of the graphics card is read out of what the browser tells', () => {
  const rtx = 'ANGLE (NVIDIA, NVIDIA GeForce RTX 4050 Laptop GPU (0x000028A1) Direct3D11 vs_5_0 ps_5_0, D3D11)',
    uhd = 'ANGLE (Intel, Intel(R) UHD Graphics (0x0000A7A8) Direct3D11 vs_5_0 ps_5_0, D3D11)',
    mac = 'ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)';
  assert.equal(cardName(rtx), 'NVIDIA GeForce RTX 4050 Laptop GPU');
  assert.equal(cardName(uhd), 'Intel(R) UHD Graphics');
  assert.equal(cardName(mac), 'Apple M2');
  assert.equal(cardName('ANGLE (NVIDIA GeForce RTX 3060)'), 'NVIDIA GeForce RTX 3060');
  assert.equal(cardName('Adreno (TM) 740'), 'Adreno (TM) 740');
  assert.deepEqual([rtx, uhd, mac].map(isBuiltIn), [false, true, false]);
  assert.deepEqual([rtx, uhd, mac].map(isDirect3D), [true, true, false]);
  assert.ok(isSoftware('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)') && !isSoftware(rtx));
  assert.equal(resolveLevel('auto', rtx, false, false), 'high');
  assert.equal(resolveLevel('auto', uhd, false, false), 'medium');
});
test('after the card was lost the game starts below the level that was too much', () => {
  assert.equal(safeLevel('high', null), 'high');
  assert.equal(safeLevel('high', 'high'), 'medium');
  assert.equal(safeLevel('ultra', 'high'), 'medium');
  assert.equal(safeLevel('low', 'high'), 'low');
  assert.equal(safeLevel('low', 'low'), 'low');
});
test('shadow maps are read in a way that Direct3D can compile and skip', () => {
  // textureLod() on a shadow map cannot be compiled for corners there. Windows then tries again with every draw.
  const files = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(dir + f.name + '/') : f.name.endsWith('.ts') && !f.name.endsWith('.test.ts') ? [dir + f.name] : []));
  const all = files(new URL('../', import.meta.url).pathname);
  assert.ok(all.length > 50);
  for (const f of all) assert.doesNotMatch(readFileSync(f, 'utf8'), /textureLod\(\s*(uNearShadow|uFarShadow|shadowMap)\b/, f);
  const before = platform.direct3d;
  platform.direct3d = true;
  assert.match(depthRead(), /^\n#define tzDepth\(map,c\) textureGrad\(.*\)\n$/);
  platform.direct3d = false;
  assert.match(depthRead(), /^\n#define tzDepth\(map,c\) textureLod\(.*\)\n$/);
  platform.direct3d = before;
});
