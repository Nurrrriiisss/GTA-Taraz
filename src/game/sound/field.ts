import { echo, LOOPS, RATE, VOICES } from './voices';

// Sounds with a place. Each one comes from its direction, gets quieter and duller on the way, arrives
// later when it is far away, and is answered by the houses, the open steppe or the walls of a hall.
// Only a limited number sounds at once: the quietest gives way to a louder one.

interface Kind {
  /** Loudness, and the distance in metres at which it is still full. */
  gain: number;
  near: number;
  /** Nothing is heard beyond this. */
  far: number;
  /** Share that is sent to the echo. */
  echo: number;
  /** How much the pitch differs from one time to the next. */
  loose: number;
  variants: number;
  /** Which voice to use, if it is not its own. */
  voice?: string;
}
const gun = (gain: number, echo: number): Kind => ({ gain, near: 9, far: 260, echo, loose: 0.035, variants: 3 }),
  small = (gain: number, far = 24): Kind => ({ gain, near: 1.6, far, echo: 0.06, loose: 0.09, variants: 3 }),
  hit = (gain: number, far = 70): Kind => ({ gain, near: 3, far, echo: 0.16, loose: 0.1, variants: 3 }),
  hand = (gain: number): Kind => ({ gain, near: 3, far: 20, echo: 0.05, loose: 0.03, variants: 1 });
export const KINDS: Record<string, Kind> = {
  pistol: gun(0.95, 0.5),
  smg: gun(0.72, 0.4),
  shotgun: gun(1.35, 0.6),
  rifle: gun(1.1, 0.55),
  patrol: gun(0.9, 0.5),
  launch: gun(1.2, 0.5),
  blast: { gain: 2.3, near: 16, far: 900, echo: 0.55, loose: 0.08, variants: 2 },
  pop: { gain: 0.75, near: 6, far: 110, echo: 0.4, loose: 0.1, variants: 3 },
  fizz: small(0.4),
  casing: small(0.3, 16),
  shell: small(0.3, 16),
  grass: small(0.16, 10),
  shard: small(0.28, 18),
  crumb: small(0.24, 18),
  clank: hit(0.8, 90),
  thud: hit(0.75, 60),
  stone: hit(0.5),
  metal: hit(0.6),
  glass: hit(0.65),
  wood: hit(0.5),
  soil: hit(0.45, 45),
  cloth: hit(0.45, 40),
  plop: hit(0.5, 50),
  whine: hit(0.4, 80),
  bump: hit(0.8, 80),
  crunch: { gain: 1.25, near: 5, far: 170, echo: 0.35, loose: 0.09, variants: 3 },
  smash: { gain: 1.6, near: 7, far: 260, echo: 0.45, loose: 0.08, variants: 2 },
  shatter: hit(0.85, 90),
  crack: hit(0.6, 45),
  creak: hit(0.6, 50),
  slam: hit(0.65, 55),
  snap: hit(0.55, 50),
  burst: { gain: 1.1, near: 5, far: 150, echo: 0.4, loose: 0.06, variants: 2 },
  leak: hit(0.4, 40),
  can: { gain: 0.3, near: 2, far: 18, echo: 0.04, loose: 0.02, variants: 2 },
  click: hand(0.5),
  magout: hand(0.55),
  magin: hand(0.65),
  slide: hand(0.65),
  bolt: hand(0.7),
  insert: hand(0.55),
  pump: hand(0.85),
};
const SPEED = 343;

/** Loudness of a kind at a distance, 0 to 1 times its gain. */
export function loudness(k: Pick<Kind, 'near' | 'far'>, distance: number) {
  if (distance >= k.far) return 0;
  const fall = k.near / Math.max(k.near, distance),
    edge = 1 - Math.max(0, distance - k.far * 0.6) / (k.far * 0.4);
  return fall ** 0.92 * edge;
}
/** Hertz above which the air has swallowed everything. */
export const dullness = (distance: number, behind: boolean) =>
  Math.max(220, 19000 * Math.exp(-distance / 85)) * (behind ? 0.16 : 1);

interface Voice {
  source: AudioBufferSourceNode;
  gain: GainNode;
  loud: number;
  until: number;
}
type Place = 'street' | 'field' | 'room';

/** Sounds are worked out ahead of time, while the title and the intro are on. No click is needed. */
const store = new Map<string, AudioBuffer[]>();
const buffer = (waves: Float32Array[]) => {
  const b = new AudioBuffer({ length: waves[0].length, numberOfChannels: waves.length, sampleRate: RATE });
  waves.forEach((w, i) => b.copyToChannel(w as Float32Array<ArrayBuffer>, i));
  return b;
};
const variants = (name: string) => KINDS[name]?.variants ?? 1;
/** Work out the next variation that is still missing. Returns false when all are there. */
function add(name: string) {
  let list = store.get(name);
  if (!list) store.set(name, (list = []));
  if (list.length >= variants(name)) return false;
  list.push(buffer([(VOICES[name] ?? LOOPS[name])(list.length + 1)]));
  return true;
}
export function voiceOf(name: string) {
  while (add(name));
  return store.get(name)!;
}
let busy = false;
export function rehearse() {
  if (busy || typeof AudioBuffer === 'undefined') return;
  busy = true;
  const todo = [...Object.keys(VOICES), ...Object.keys(LOOPS)],
    idle = window.requestIdleCallback ?? ((f: () => void) => window.setTimeout(f, 60));
  // One at a time, between two frames.
  const next = () => {
    while (todo.length && !add(todo[0])) todo.shift();
    if (todo.length) idle(next);
    else busy = false;
  };
  idle(next);
}

export class SoundField {
  private voices: Voice[] = [];
  private input: GainNode;
  private rooms = {} as Record<Place, GainNode>;
  private at = { x: 0, y: 0, z: 0 };
  private loops = new Map<string, { source: AudioBufferSourceNode; gain: GainNode; pan: PannerNode; quiet: number }>();
  private last = new Map<string, { t: number; n: number }>();
  /** Most sounds at once. */
  limit = 24;
  /** Whether a house stands between two places. */
  hidden: (x: number, z: number, tx: number, tz: number) => boolean = () => false;

  constructor(
    private ctx: AudioContext,
    out: AudioNode
  ) {
    // Many bangs together must not crack.
    const press = ctx.createDynamicsCompressor();
    press.threshold.value = -15;
    press.ratio.value = 5;
    press.attack.value = 0.002;
    press.release.value = 0.16;
    press.connect(out);
    this.input = ctx.createGain();
    this.input.connect(press);
    for (const place of ['street', 'field', 'room'] as const) {
      const wet = (this.rooms[place] = ctx.createGain()),
        answer = ctx.createConvolver(),
        level = ctx.createGain();
      wet.gain.value = place === 'street' ? 1 : 0;
      answer.normalize = false;
      answer.buffer = buffer([echo(place, 0), echo(place, 1)]);
      level.gain.value = place === 'room' ? 0.9 : 0.75;
      wet.connect(answer).connect(level).connect(press);
    }
  }
  /** Ears at the camera, and what stands around them: 0 open country, 1 a street between houses. */
  listen(x: number, y: number, z: number, fx: number, fy: number, fz: number, street: number, inside: boolean) {
    const l = this.ctx.listener,
      t = this.ctx.currentTime;
    this.at.x = x;
    this.at.y = y;
    this.at.z = z;
    if (l.positionX) {
      const set = (p: AudioParam, v: number) => p.setTargetAtTime(v, t, 0.015);
      set(l.positionX, x);
      set(l.positionY, y);
      set(l.positionZ, z);
      set(l.forwardX, fx);
      set(l.forwardY, fy);
      set(l.forwardZ, fz);
    } else {
      // Older Safari.
      l.setPosition(x, y, z);
      l.setOrientation(fx, fy, fz, 0, 1, 0);
    }
    const mix = { room: inside ? 1 : 0, street: inside ? 0 : street, field: inside ? 0 : 1 - street };
    for (const place of ['street', 'field', 'room'] as const) this.rooms[place].gain.setTargetAtTime(mix[place], t, 0.25);
  }
  play(name: string, x: number, y: number, z: number, gain = 1, pitch = 1) {
    const k = KINDS[name],
      { ctx } = this;
    if (!k || ctx.state !== 'running') return;
    const d = Math.hypot(x - this.at.x, y - this.at.y, z - this.at.z),
      behind = d > 6 && this.hidden(this.at.x, this.at.z, x, z),
      loud = k.gain * gain * loudness(k, d) * (behind ? 0.55 : 1);
    if (loud < 0.004) return;
    // Eight pellets are one hit to the ear, not eight.
    const now = ctx.currentTime,
      l = this.last.get(name);
    if (l && now - l.t < 0.035) {
      if (++l.n > 2) return;
    } else this.last.set(name, { t: now, n: 1 });
    this.voices = this.voices.filter((v) => v.until > now);
    if (this.voices.length >= this.limit) {
      const least = this.voices.reduce((a, b) => (b.loud < a.loud ? b : a));
      if (least.loud > loud) return;
      this.stop(least);
    }
    const list = voiceOf(name),
      source = ctx.createBufferSource(),
      dull = ctx.createBiquadFilter(),
      level = ctx.createGain(),
      pan = ctx.createPanner(),
      wait = d > 14 ? Math.min(2.6, d / SPEED) : 0;
    source.buffer = list[Math.floor(Math.random() * list.length)];
    source.playbackRate.value = pitch * (1 + (Math.random() - 0.5) * 2 * k.loose);
    dull.type = 'lowpass';
    dull.frequency.value = dullness(d, behind);
    level.gain.value = loud;
    pan.panningModel = 'equalpower';
    pan.distanceModel = 'linear';
    pan.rolloffFactor = 0;
    this.place(pan, x, y, z);
    source.connect(dull).connect(level).connect(pan).connect(this.input);
    if (k.echo > 0) {
      const send = ctx.createGain();
      // The further away, the more of what arrives has bounced off something.
      send.gain.value = k.echo * (0.75 + Math.min(0.6, d / 160));
      level.connect(send);
      for (const r of Object.values(this.rooms)) send.connect(r);
    }
    source.start(now + wait);
    const v: Voice = { source, gain: level, loud, until: now + wait + source.buffer.duration / source.playbackRate.value };
    this.voices.push(v);
    source.onended = () => {
      level.disconnect();
      pan.disconnect();
    };
  }
  private place(p: PannerNode, x: number, y: number, z: number) {
    if (p.positionX) {
      p.positionX.value = x;
      p.positionY.value = y;
      p.positionZ.value = z;
    } else p.setPosition(x, y, z);
  }
  /** The nearest fire. Level 0 lets it go out. */
  fire(x: number, y: number, z: number, level: number) {
    this.hold('crackle', x, y, z, level * 0.8, 1, { near: 3.5, far: 55 });
  }
  /** A sound that lasts, at one place: metal on stone, steam, fire. Level 0 lets it fade away. */
  hold(name: string, x: number, y: number, z: number, level: number, pitch: number, k: { near: number; far: number }) {
    const { ctx } = this,
      loud = level ? level * loudness(k, Math.hypot(x - this.at.x, y - this.at.y, z - this.at.z)) : 0;
    let l = this.loops.get(name);
    if (!l) {
      if (loud < 0.01 || ctx.state !== 'running') return;
      const source = ctx.createBufferSource(),
        gain = ctx.createGain(),
        pan = ctx.createPanner();
      source.buffer = voiceOf(name)[0];
      source.loop = true;
      gain.gain.value = 0;
      pan.panningModel = 'equalpower';
      pan.rolloffFactor = 0;
      source.connect(gain).connect(pan).connect(this.input);
      source.start();
      this.loops.set(name, (l = { source, gain, pan, quiet: 0 }));
    }
    if (loud > 0) {
      this.place(l.pan, x, y, z);
      l.source.playbackRate.setTargetAtTime(pitch, ctx.currentTime, 0.05);
    }
    l.gain.gain.setTargetAtTime(loud, ctx.currentTime, name === 'grind' ? 0.035 : 0.12);
    if (loud > 0) l.quiet = 0;
    else if (++l.quiet > 240) {
      l.source.stop();
      l.pan.disconnect();
      this.loops.delete(name);
    }
  }
  private stop(v: Voice) {
    v.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.008);
    v.source.stop(this.ctx.currentTime + 0.05);
    this.voices.splice(this.voices.indexOf(v), 1);
  }
  /** A pause or another place: let everything fade away. */
  hush() {
    for (const v of [...this.voices]) this.stop(v);
    for (const l of this.loops.values()) l.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
  }
  get count() {
    return this.voices.length;
  }
}
