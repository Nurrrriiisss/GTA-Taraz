import assert from 'node:assert/strict';
import { existsSync, statSync } from 'node:fs';
import test from 'node:test';
import { playlist, Radio } from './radio';

class TestAudio {
  paused = true;
  starts = 0;
  src = '';
  volume = 1;
  preload = '';
  fail = '';
  error: object | null = null;
  onended: null | (() => void) = null;
  async play() {
    this.starts++;
    if (this.fail) throw Object.assign(new Error('unavailable'), { name: this.fail });
    this.paused = false;
  }
  pause() {
    this.paused = true;
  }
  removeAttribute() {
    this.src = '';
  }
  load() {}
}
function install(t: { after: (fn: () => void) => void }) {
  const audio = new TestAudio();
  const browser = globalThis as unknown as { Audio?: new () => TestAudio };
  const original = browser.Audio;
  browser.Audio = class extends TestAudio {
    constructor() {
      super();
      return audio;
    }
  };
  t.after(() => {
    if (original) browser.Audio = original;
    else delete browser.Audio;
  });
  return audio;
}
const settle = () => new Promise((resolve) => setImmediate(resolve));

test('Every Taraz FM song ships inside the game', () => {
  assert.equal(playlist.length, 6);
  assert.equal(new Set(playlist.map((t) => t.id)).size, 6);
  for (const track of playlist) {
    const file = new URL('./music/' + track.id + '.mp3', import.meta.url);
    assert.ok(existsSync(file), track.title);
    assert.ok(statSync(file).size > 800_000, 'a full-length song');
  }
});

test('Music starts by itself, carries on between car and street, and stops for the menu', async (t) => {
  const audio = install(t);
  const player = new Radio(
    () => {},
    (id) => 'packed:' + id
  );
  assert.equal(audio.starts, 0, 'silent on the title screen');
  player.sync(true, false, false, true);
  await settle();
  assert.equal(player.state, 'playing');
  assert.equal(audio.src, 'packed:' + playlist[0].id);
  // Getting into and out of a car must not restart the song.
  player.sync(true, true, false, false);
  player.sync(true, false, false, true);
  for (let i = 0; i < 120; i++) player.sync(true, false, false, true);
  assert.equal(audio.starts, 1);
  // Without headphones the radio belongs to the car.
  player.setWalking(false);
  assert.ok(audio.paused);
  player.sync(true, true, false, false);
  assert.ok(!audio.paused);
  // Pause menu: silent, except while the radio page is open.
  player.sync(true, false, true, false);
  assert.ok(audio.paused);
  player.setPreview(true);
  assert.ok(!audio.paused);
  player.setPreview(false);
  assert.ok(audio.paused);
  player.dispose();
});

test('Placeholder songs join the station first and leave nothing behind when removed', () => {
  const browser = globalThis as unknown as { Audio?: new () => TestAudio };
  const original = browser.Audio;
  browser.Audio = TestAudio;
  const guest = { id: 'guest', title: 'Guest', artist: 'Someone', genre: 'Hip-hop' };
  const full = new Radio(
    () => {},
    (id) => id,
    [guest]
  );
  assert.equal(full.tracks.length, playlist.length + 1);
  assert.equal(full.track.id, 'guest');
  full.skip(-1);
  assert.equal(full.track.id, playlist.at(-1)!.id);
  const clean = new Radio(
    () => {},
    (id) => id
  );
  assert.deepEqual(clean.tracks, playlist);
  full.dispose();
  clean.dispose();
  browser.Audio = original;
});

test('Next, previous, volume, mute and off all behave', async (t) => {
  const audio = install(t);
  const player = new Radio(
    () => {},
    (id) => 'packed:' + id
  );
  player.sync(true, true, false);
  player.skip(-1);
  assert.equal(audio.src, 'packed:' + playlist.at(-1)!.id);
  audio.onended?.();
  assert.equal(player.current, 0);
  player.setVolume(0.4);
  player.mix(0.5);
  assert.ok(Math.abs(audio.volume - 0.2) < 1e-9);
  player.setVolume(0.8);
  assert.ok(Math.abs(audio.volume - 0.4) < 1e-9, 'moving the slider keeps the current ducking');
  player.sync(false, true, false);
  assert.ok(audio.paused);
  player.sync(true, true, false);
  assert.ok(!audio.paused);
  player.toggle();
  assert.ok(audio.paused);
  assert.equal(player.label, 'Radio off');
  player.dispose();
});

test('A blocked or broken song never spins, and one key press recovers', async (t) => {
  const audio = install(t);
  const player = new Radio(
    () => {},
    (id) => 'packed:' + id
  );
  audio.fail = 'NotAllowedError';
  player.sync(true, true, false);
  await settle();
  assert.equal(player.state, 'blocked');
  const before = audio.starts;
  for (let i = 0; i < 120; i++) player.sync(true, true, false);
  assert.equal(audio.starts, before);
  audio.fail = '';
  player.gesture();
  await settle();
  assert.equal(player.state, 'playing');
  audio.fail = 'NotSupportedError';
  player.skip(1);
  for (let i = 0; i < 30; i++) await settle();
  assert.equal(player.state, 'missing');
  assert.ok(audio.starts < 30, 'gives up after trying each song once');
  player.dispose();
});
