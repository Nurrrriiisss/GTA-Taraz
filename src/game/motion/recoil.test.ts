import test from 'node:test';
import assert from 'node:assert/strict';
import { WEAPONS, type WeaponId } from '../arsenal';
import { PUSH, Recoil } from './recoil';

/** Fire `n` shots `gap` seconds apart and watch for `after` seconds. */
function burst(id: WeaponId, n: number, gap: number, after: number, hz = 60) {
  const r = new Recoil(),
    track: { rise: number; back: number; body: number; turn: number }[] = [];
  let level = 0,
    next = 0,
    left = n;
  for (let t = 0; t < (n - 1) * gap + after; t += 1 / hz) {
    level = Math.max(0, level - 9 / hz);
    if (left && t >= next - 1e-9) {
      level = 1;
      next += gap;
      left--;
    }
    r.update(id, level, 1 / hz);
    track.push({ rise: r.rise, back: r.back, body: r.body, turn: r.turn });
  }
  return track;
}
test('every firearm kicks, the heavy ones harder', () => {
  const guns = WEAPONS.filter((w) => w.id !== 'fists' && w.id !== 'spray');
  assert.ok(guns.length >= 5);
  for (const { id } of guns) assert.ok(PUSH[id], id);
  const top = (id: WeaponId) => Math.max(...burst(id, 1, 0, 1).map((f) => f.body));
  assert.ok(top('shotgun') > top('rifle') && top('rifle') > top('pistol'));
});
test('one shot throws the gun back and up, and the hands bring it to rest', () => {
  for (const id of ['pistol', 'smg', 'shotgun', 'rifle', 'rocket'] as WeaponId[]) {
    const t = burst(id, 1, 0, 1.6),
      p = PUSH[id]!,
      rise = Math.max(...t.map((f) => f.rise)),
      back = Math.max(...t.map((f) => f.back));
    assert.ok(rise > p.rise * 0.6 && rise < (p.rise + p.climb) * 1.25, `${id} rises ${rise}`);
    assert.ok(back > p.back * 0.6 && back < p.back * 1.25, `${id} back ${back}`);
    const end = t[t.length - 1];
    assert.ok(Math.abs(end.rise) < 0.004 && Math.abs(end.back) < 0.002 && Math.abs(end.body) < 0.15, `${id} ${JSON.stringify(end)}`);
    // It moves at once, not frames later.
    assert.ok(t.findIndex((f) => f.rise > rise * 0.9) <= 7, id);
  }
});
test('a burst climbs, but only so far, and sinks again', () => {
  const t = burst('rifle', 30, 0.1, 1.5),
    most = Math.max(...t.map((f) => f.rise));
  assert.ok(most > Math.max(...burst('rifle', 1, 0, 1).map((f) => f.rise)) * 1.6);
  assert.ok(most < 0.26, String(most));
  assert.ok(Math.abs(t[t.length - 1].rise) < 0.004);
});
test('the kick is the same at thirty and at a hundred and twenty frames', () => {
  for (const id of ['pistol', 'shotgun'] as WeaponId[]) {
    const top = (hz: number) => Math.max(...burst(id, 1, 0, 1, hz).map((f) => f.rise));
    assert.ok(Math.abs(top(30) - top(120)) < top(120) * 0.12, `${top(30)} ${top(120)}`);
  }
});
