import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BUDGET, lowerLevel, readChoice, resolveLevel, TIERS } from './quality';
import { blankLook, HOURS, lookAt } from './palette';
import { heightField, PANORAMA, paintRange } from './mountains';
import { glows } from './effects';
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
  assert.equal(lowerLevel('high'), 'medium');
  assert.equal(lowerLevel('low'), null);
});
test('every tier costs no more than the one above it', () => {
  const cost = (t: (typeof TIERS)['low']) => [t.samples, t.shadow, t.ao, t.grass, t.range, t.detail, t.leaves, t.pixelRatio];
  cost(TIERS.low).forEach((v, i) => assert.ok(v <= cost(TIERS.medium)[i]));
  cost(TIERS.medium).forEach((v, i) => assert.ok(v <= cost(TIERS.high)[i]));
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
test('fire glows and dust does not', () => {
  for (const c of [0xff9a2e, 0xffd34d, 0x22d3ee, 0x34d399, 0xfacc15]) assert.ok(glows(c), c.toString(16));
  for (const c of [0x38383a, 0xd8d4cc, 0xcfc8bc, 0xe8d9b8]) assert.ok(!glows(c), c.toString(16));
});
test('building details stay in small batches that can be culled', () => {
  const lots = TARAZ_BUILDINGS.filter((b) => b.id.startsWith('osm_'));
  const { blocks, details } = residentialBlocks(lots);
  const count = (list: typeof blocks) => list.reduce((n, m) => n + m.count, 0);
  assert.equal(count(blocks), lots.length * 2);
  assert.ok(count(details) > 5000);
  for (const m of [...blocks, ...details]) assert.ok(m.boundingSphere!.radius < 260);
  assert.ok(Math.max(...details.map((m) => m.count)) < 1500);
});
