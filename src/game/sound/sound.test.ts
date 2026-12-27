import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dullness, KINDS, loudness } from './field';
import { echo, IDLING, LOOPS, RATE, REVVING, VOICES } from './voices';

test('every sound is whole, loud enough and ends in silence', () => {
  for (const [name, make] of Object.entries(VOICES)) {
    const w = make(1);
    assert.ok(w.length > 0.05 * RATE && w.length < 4 * RATE, name);
    let top = 0;
    for (const v of w) {
      assert.ok(Number.isFinite(v), name);
      top = Math.max(top, Math.abs(v));
    }
    assert.ok(top > 0.3 && top <= 1, `${name} ${top}`);
    for (let i = w.length - 20; i < w.length; i++) assert.ok(Math.abs(w[i]) < 0.03, `${name} is cut off`);
  }
});
test('sounds that repeat have no seam', () => {
  for (const [name, make] of Object.entries(LOOPS)) {
    const w = make(1),
      steps = Array.from({ length: w.length - 1 }, (_, i) => Math.abs(w[i + 1] - w[i])).sort((a, b) => a - b);
    for (const v of w) assert.ok(Number.isFinite(v) && Math.abs(v) <= 0.81, name);
    // From the end to the beginning is no greater a step than elsewhere.
    assert.ok(Math.abs(w[0] - w[w.length - 1]) <= steps[Math.floor(steps.length * 0.999)], name);
  }
});
test('an engine fires as often as it says', () => {
  for (const [name, rate] of [
    ['idle', IDLING],
    ['revs', REVVING],
  ] as const) {
    const w = LOOPS[name](1);
    // The sound is most like itself one firing later.
    const like = (lag: number) => {
      let s = 0;
      for (let i = 0; i + lag < w.length; i += 3) s += w[i] * w[i + lag];
      return s;
    };
    let best = 0,
      most = -Infinity;
    for (let lag = Math.floor((RATE / rate) * 0.6); lag < (RATE / rate) * 1.5; lag++) {
      const s = like(lag);
      if (s > most) {
        most = s;
        best = lag;
      }
    }
    assert.ok(Math.abs(best - RATE / rate) < (RATE / rate) * 0.09, `${name}: ${RATE / best} instead of ${rate}`);
  }
});
test('no two shots are the same, and the same number always gives the same one', () => {
  const [a, b, c] = [VOICES.pistol(1), VOICES.pistol(2), VOICES.pistol(1)];
  assert.deepEqual(a, c);
  let differs = 0;
  for (let i = 0; i < a.length; i++) differs += Math.abs(a[i] - b[i]) > 0.01 ? 1 : 0;
  assert.ok(differs > a.length * 0.1);
});
test('a shotgun is lower and longer than a submachine gun', () => {
  const tone = (w: Float32Array) => {
    let n = 0;
    for (let i = 1; i < w.length; i++) if (w[i] > 0 !== w[i - 1] > 0) n++;
    return n / (w.length / RATE);
  };
  const [big, small] = [VOICES.shotgun(1), VOICES.smg(1)];
  assert.ok(big.length > small.length * 1.8);
  assert.ok(tone(big) < tone(small));
});
test('everything the game wants to play has a voice', () => {
  const names = new Set<string>(),
    root = new URL('..', import.meta.url);
  for (const dir of ['', 'vfx/'])
    for (const f of readdirSync(new URL(dir, root)))
      if (f.endsWith('.ts') && !f.endsWith('.test.ts')) {
        const text = readFileSync(new URL(dir + f, root), 'utf8');
        for (const m of text.matchAll(/(?:\.sound|audio\.play|\bsay)\(([^,)\n]*)/g)) for (const n of m[1].matchAll(/(?:^|[?:] ?)'([a-z]+)'/g)) names.add(n[1]);
      }
  for (const n of ['pistol', 'smg', 'shotgun', 'rifle', 'launch', 'metal', 'glass', 'wood', 'stone', 'soil', 'cloth', 'magin', 'magout', 'slide', 'bolt', 'pump', 'insert']) names.add(n);
  assert.ok(names.size > 22, [...names].join());
  for (const n of names) {
    assert.ok(KINDS[n], `no kind for ${n}`);
    assert.ok(VOICES[n], `no voice for ${n}`);
  }
  for (const n of Object.keys(KINDS)) assert.ok(VOICES[n], n);
});
test('sounds get quieter and duller on the way', () => {
  for (const [name, k] of Object.entries(KINDS)) {
    let before = Infinity;
    for (let d = 0; d <= k.far + 5; d += k.far / 40) {
      const l = loudness(k, d);
      assert.ok(l <= before && l >= 0, `${name} at ${d}`);
      before = l;
    }
    assert.equal(loudness(k, k.far), 0, name);
    assert.equal(loudness(k, 0), 1, name);
  }
  assert.ok(dullness(100, false) < dullness(10, false) * 0.5);
  assert.ok(dullness(30, true) < dullness(30, false));
  // A shot carries across the quarter, a falling casing is for the one who fired.
  assert.ok(KINDS.rifle.gain * loudness(KINDS.rifle, 100) > 0.05);
  assert.equal(loudness(KINDS.casing, 30), 0);
  assert.ok(KINDS.blast.gain * loudness(KINDS.blast, 300) > KINDS.rifle.gain * loudness(KINDS.rifle, 200));
});
test('every place answers in its own way, and never louder than another', () => {
  const energy = (w: Float32Array) => w.reduce((s, v) => s + v * v, 0);
  for (const place of ['street', 'field', 'room'] as const) {
    const [l, r] = [echo(place, 0), echo(place, 1)];
    assert.ok(Math.abs(energy(l) - 1) < 1e-3 && Math.abs(energy(r) - 1) < 1e-3);
    assert.notDeepEqual(l, r);
  }
  // The first answer of the open steppe takes longest.
  const first = (w: Float32Array) => w.findIndex((v) => Math.abs(v) > 0.001) / RATE;
  assert.ok(first(echo('room', 0)) < first(echo('street', 0)) && first(echo('street', 0)) < first(echo('field', 0)));
});
