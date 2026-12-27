// Every noise of guns, fire, metal, stone and glass, made of numbers. A shot is a hard click, a burst
// of noise that loses its treble within a few hundredths of a second, a thump and a tail. Metal rings
// in partials that do not fit together, glass is a heap of tiny bells. Nothing is a recording.

export const RATE = 44100;
type Wave = Float32Array;

/** Random numbers that are the same every time, so a sound can be tested. */
function dice(seed: number) {
  let s = (seed * 2654435761 + 1013904223) >>> 0;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}
const make = (seconds: number) => new Float32Array(Math.floor(seconds * RATE));
/**
 * Noise through a low-pass whose edge slides from `from` to `to` hertz, and a high-pass at `floor`.
 * `level` is the loudness at a time in seconds.
 */
function hiss(out: Wave, r: () => number, at: number, length: number, from: number, to: number, floor: number, level: (t: number) => number) {
  const start = Math.floor(at * RATE),
    n = Math.min(out.length - start, Math.floor(length * RATE));
  let a = 0,
    b = 0,
    low = 0;
  const slide = Math.log(to / from) / Math.max(1, n),
    drop = 1 - Math.exp((-2 * Math.PI * floor) / RATE);
  for (let i = 0; i < n; i++) {
    const k = 1 - Math.exp((-2 * Math.PI * from * Math.exp(slide * i)) / RATE);
    a += k * (r() * 2 - 1 - a);
    b += k * (a - b);
    low += drop * (b - low);
    // Filtering takes away loudness. Give most of it back.
    out[start + i] += ((b - low) * level(i / RATE)) / Math.sqrt(k * 0.55 + 0.02);
  }
}
/** A tone that slides and dies away. */
function tone(out: Wave, at: number, from: number, to: number, slide: number, decay: number, level: number, attack = 0.0006) {
  const start = Math.floor(at * RATE),
    n = Math.min(out.length - start, Math.floor(decay * 7 * RATE));
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / RATE;
    phase += (to + (from - to) * Math.exp(-t / slide)) / RATE;
    out[start + i] += Math.sin(phase * 6.283185) * level * Math.exp(-t / decay) * Math.min(1, t / attack);
  }
}
/** A struck body: partials with their own decay. */
function ring(out: Wave, r: () => number, at: number, partials: readonly number[], decay: number, level: number, detune = 0.03) {
  partials.forEach((f, i) => {
    const hz = f * (1 + (r() - 0.5) * 2 * detune);
    tone(out, at, hz, hz, 1, decay / (1 + i * 0.35), (level / (1 + i * 0.45)) * (0.6 + 0.8 * r()));
  });
}
/** Push it against the ceiling until it growls, then bring it to full level and fade the end. */
function finish(out: Wave, drive: number, peak = 0.95) {
  let top = 0,
    mean = 0;
  for (let i = 0; i < out.length; i++) mean += out[i];
  mean /= out.length;
  for (let i = 0; i < out.length; i++) {
    out[i] = drive ? Math.tanh((out[i] - mean) * drive) : out[i] - mean;
    top = Math.max(top, Math.abs(out[i]));
  }
  const fade = Math.min(out.length, Math.floor(0.03 * RATE)),
    k = peak / Math.max(1e-6, top);
  for (let i = 0; i < out.length; i++) out[i] *= k * Math.min(1, (out.length - 1 - i) / fade);
  return out;
}

interface Shot {
  long: number;
  /** Treble of the crack, hertz, and how fast it is lost, seconds. */
  bright: number;
  crack: number;
  body: number;
  /** Pitch and weight of the thump. */
  low: number;
  thump: number;
  tail: number;
  drive: number;
}
function shot(s: Shot, seed: number) {
  const out = make(s.long),
    r = dice(seed);
  // The working of the gun, a moment before the powder.
  hiss(out, r, 0, 0.004, 9000, 5000, 2500, (t) => 0.8 * Math.exp(-t / 0.0012));
  hiss(out, r, 0.0015, s.long * 0.5, s.bright, 700, 90, (t) => 1.5 * Math.exp(-t / s.crack) + s.body * Math.exp(-t / (s.crack * 4.5)));
  hiss(out, r, 0.004, s.long, 1900, 260, 60, (t) => s.tail * Math.exp(-t / (s.long * 0.24)) * (0.8 + 0.2 * Math.sin(t * 70 + seed)));
  tone(out, 0.001, s.low * 2.6, s.low, 0.02, 0.05 + 0.05 * s.thump, s.thump);
  return finish(out, s.drive);
}
const SHOTS: Record<string, Shot> = {
  pistol: { long: 0.55, bright: 8200, crack: 0.011, body: 0.32, low: 96, thump: 0.75, tail: 0.13, drive: 1.9 },
  smg: { long: 0.4, bright: 9200, crack: 0.008, body: 0.26, low: 118, thump: 0.5, tail: 0.09, drive: 1.8 },
  shotgun: { long: 0.95, bright: 5200, crack: 0.021, body: 0.62, low: 62, thump: 1.35, tail: 0.27, drive: 2.5 },
  rifle: { long: 0.75, bright: 9800, crack: 0.013, body: 0.42, low: 80, thump: 0.9, tail: 0.2, drive: 2.3 },
  patrol: { long: 0.5, bright: 7400, crack: 0.012, body: 0.3, low: 104, thump: 0.65, tail: 0.13, drive: 1.9 },
};
function blast(seed: number) {
  const out = make(3.4),
    r = dice(seed);
  hiss(out, r, 0, 0.09, 9000, 900, 60, (t) => 1.6 * Math.exp(-t / 0.018));
  // The boom, and the air that rushes back.
  hiss(out, r, 0.004, 2.2, 1500, 70, 18, (t) => 1.9 * Math.min(1, t / 0.006) * (Math.exp(-t / 0.2) + 0.42 * Math.exp(-t / 0.62)));
  tone(out, 0.002, 118, 31, 0.09, 0.42, 1.7);
  tone(out, 0.03, 52, 27, 0.2, 0.6, 0.9);
  // Rolling fire: rumble that swells and breaks.
  let swell = 1;
  hiss(out, r, 0.12, 3.2, 420, 90, 24, (t) => {
    if (r() < 0.0009) swell = 0.35 + r();
    return 0.62 * swell * Math.exp(-t / 0.95);
  });
  // Scrap that rains down.
  for (let i = 0; i < 26; i++) {
    const at = 0.35 + r() * 2.4;
    if (r() < 0.45) ring(out, r, at, [700 + r() * 900, 1900 + r() * 1200, 3300 + r() * 1500], 0.03 + r() * 0.05, 0.035 * (3 - at));
    else hiss(out, r, at, 0.05, 2600, 500, 200, (t) => 0.1 * (3 - at) * Math.exp(-t / 0.012));
  }
  return finish(out, 1.7);
}
const bells = (r: () => number, n: number, from: number, to: number) => Array.from({ length: n }, () => from * (to / from) ** r()).sort((a, b) => a - b);

/** Metal that folds up: buckles that come thick and fast, then fewer and fewer. */
function crumple(seed: number, long: number, buckles: number, spread: number, weight: number) {
  const out = make(long),
    r = dice(seed);
  tone(out, 0, 135, 41, 0.03, 0.09 * weight, 1.5);
  hiss(out, r, 0, 0.2, 5200, 420, 50, (t) => 1.4 * Math.exp(-t / (0.022 * weight)));
  for (let i = 0; i < buckles; i++) {
    const at = Math.min(long - 0.08, -Math.log(1 - r() * 0.985) * spread * 0.42),
      loud = (0.25 + 0.9 * r() ** 2) * Math.exp(-at / (spread * 1.6)),
      hz = 190 * (1 + r() * 5.5);
    ring(out, r, at, [hz, hz * (1.5 + r()), hz * (2.6 + r() * 1.6), hz * (4.4 + r() * 2)], 0.012 + r() * 0.045, 0.5 * loud, 0.05);
    hiss(out, r, at, 0.02, 6800, 1500, 300, (t) => 0.85 * loud * Math.exp(-t / (0.002 + r() * 0.004)));
  }
  // Tortured metal sings on for a moment.
  let phase = 0;
  const from = 520 + r() * 260;
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE,
      f = from * (1 + 0.24 * Math.sin(t * 21 + seed) + 0.1 * Math.sin(t * 67));
    phase += f / RATE;
    out[i] += 0.16 * weight * Math.sin(phase * 6.283 + 1.8 * Math.sin(phase * 6.283 * 1.51)) * Math.min(1, t / 0.03) * Math.exp(-t / (spread * 0.75));
  }
  return finish(out, 1.9);
}

/** One function per sound. The number picks a variation. */
export const VOICES: Record<string, (seed: number) => Wave> = {
  ...Object.fromEntries(Object.entries(SHOTS).map(([k, s]) => [k, (seed: number) => shot(s, seed + k.length * 17)])),
  /** The rocket leaves its tube: a cough and a roar. */
  launch(seed) {
    const out = make(1.1),
      r = dice(seed + 5);
    hiss(out, r, 0, 0.1, 4200, 500, 60, (t) => 1.5 * Math.exp(-t / 0.03));
    tone(out, 0, 130, 48, 0.04, 0.12, 1);
    hiss(out, r, 0.02, 1.05, 3600, 900, 120, (t) => 0.75 * Math.min(1, t / 0.05) * Math.exp(-t / 0.34));
    return finish(out, 1.8);
  },
  blast,
  /** Unburnt fuel in the exhaust. */
  pop(seed) {
    const out = make(0.28),
      r = dice(seed + 9);
    hiss(out, r, 0, 0.16, 3600, 500, 90, (t) => 1.4 * Math.exp(-t / 0.012) + 0.4 * Math.exp(-t / 0.05));
    tone(out, 0, 240, 92, 0.012, 0.04, 1);
    return finish(out, 2);
  },
  fizz(seed) {
    const out = make(0.22),
      r = dice(seed + 77);
    for (let i = 0; i < 9; i++) hiss(out, r, r() * 0.17, 0.02, 9000, 5000, 3000, (t) => (0.4 + r() * 0.1) * Math.exp(-t / 0.004));
    return finish(out, 0, 0.6);
  },
  // ---- Things that fall
  casing(seed) {
    const out = make(0.42),
      r = dice(seed + 3),
      hz = bells(r, 6, 3000, 11500);
    // It never falls just once.
    let at = 0,
      gap = 0.085 + r() * 0.05;
    for (let i = 0; i < 4 && at < 0.36; i++) {
      ring(out, r, at, hz, 0.034 - i * 0.004, 0.5 * 0.55 ** i, 0.004);
      hiss(out, r, at, 0.004, 11000, 8000, 4000, (t) => 0.35 * 0.5 ** i * Math.exp(-t / 0.001));
      at += gap;
      gap *= 0.62;
    }
    return finish(out, 0, 0.8);
  },
  shell(seed) {
    const out = make(0.3),
      r = dice(seed + 13);
    let at = 0;
    for (let i = 0; i < 3; i++) {
      hiss(out, r, at, 0.03, 2600, 900, 300, (t) => 0.8 * 0.5 ** i * Math.exp(-t / 0.006));
      ring(out, r, at, [820, 1730, 4100], 0.014, 0.4 * 0.5 ** i);
      at += 0.09 * 0.7 ** i;
    }
    return finish(out, 0, 0.75);
  },
  grass(seed) {
    const out = make(0.09),
      r = dice(seed + 21);
    hiss(out, r, 0, 0.08, 3200, 900, 300, (t) => Math.exp(-t / 0.014));
    return finish(out, 0, 0.35);
  },
  shard(seed) {
    const out = make(0.35),
      r = dice(seed + 31);
    for (let i = 0; i < 4; i++) ring(out, r, r() * 0.14, bells(r, 4, 3600, 10500), 0.03, 0.3);
    return finish(out, 0, 0.6);
  },
  crumb(seed) {
    const out = make(0.16),
      r = dice(seed + 41);
    for (let i = 0; i < 4; i++) hiss(out, r, r() * 0.1, 0.02, 3800, 1500, 500, (t) => (0.4 + 0.5 / (i + 1)) * Math.exp(-t / 0.004));
    return finish(out, 0, 0.5);
  },
  clank(seed) {
    const out = make(0.95),
      r = dice(seed + 51),
      hz = bells(r, 7, 260, 3400);
    ring(out, r, 0, hz, 0.17, 0.7, 0.01);
    hiss(out, r, 0, 0.05, 5200, 1400, 200, (t) => 0.9 * Math.exp(-t / 0.009));
    ring(out, r, 0.13 + r() * 0.08, hz, 0.1, 0.28, 0.02);
    return finish(out, 1.2, 0.9);
  },
  thud(seed) {
    const out = make(0.4),
      r = dice(seed + 61);
    tone(out, 0, 150, 66, 0.03, 0.07, 1);
    hiss(out, r, 0, 0.12, 900, 200, 40, (t) => 0.8 * Math.exp(-t / 0.03));
    return finish(out, 1.4, 0.9);
  },
  // ---- What bullets strike
  stone(seed) {
    const out = make(0.42),
      r = dice(seed + 71);
    hiss(out, r, 0, 0.09, 6500, 900, 160, (t) => 1.5 * Math.exp(-t / 0.007) + 0.35 * Math.exp(-t / 0.03));
    tone(out, 0, 420, 170, 0.008, 0.018, 0.6);
    for (let i = 0; i < 9; i++) {
      const at = 0.03 + r() * 0.32;
      hiss(out, r, at, 0.014, 5200, 2200, 900, (t) => 0.32 * (0.45 - at) * 2.2 * Math.exp(-t / 0.003));
    }
    return finish(out, 1.3, 0.9);
  },
  metal(seed) {
    const out = make(0.7),
      r = dice(seed + 81),
      hz = bells(r, 7, 620, 6400);
    ring(out, r, 0, hz, 0.11, 0.75, 0.01);
    hiss(out, r, 0, 0.03, 10500, 3500, 700, (t) => 1.3 * Math.exp(-t / 0.004));
    return finish(out, 1.4, 0.9);
  },
  glass(seed) {
    const out = make(0.8),
      r = dice(seed + 91);
    hiss(out, r, 0, 0.05, 11000, 5000, 1800, (t) => 1.1 * Math.exp(-t / 0.008));
    for (let i = 0; i < 16; i++) {
      const at = 0.45 * r() ** 1.8;
      ring(out, r, at, bells(r, 3, 2600, 9800), 0.02 + r() * 0.05, 0.36 * (1 - at));
    }
    return finish(out, 1.1, 0.9);
  },
  wood(seed) {
    const out = make(0.3),
      r = dice(seed + 101);
    ring(out, r, 0, [210, 390, 640, 1050], 0.03, 1, 0.08);
    hiss(out, r, 0, 0.06, 4200, 900, 250, (t) => 0.9 * Math.exp(-t / 0.007));
    for (let i = 0; i < 4; i++) hiss(out, r, 0.02 + r() * 0.12, 0.01, 5200, 2500, 900, (t) => 0.3 * Math.exp(-t / 0.002));
    return finish(out, 1.3, 0.85);
  },
  soil(seed) {
    const out = make(0.3),
      r = dice(seed + 111);
    hiss(out, r, 0, 0.12, 1500, 260, 50, (t) => 1.3 * Math.exp(-t / 0.022));
    tone(out, 0, 170, 74, 0.014, 0.03, 0.8);
    hiss(out, r, 0.05, 0.2, 3400, 1400, 700, (t) => 0.09 * Math.exp(-t / 0.06));
    return finish(out, 1.2, 0.8);
  },
  cloth(seed) {
    const out = make(0.16),
      r = dice(seed + 121);
    hiss(out, r, 0, 0.1, 1900, 300, 70, (t) => 1.2 * Math.exp(-t / 0.015));
    tone(out, 0, 210, 105, 0.01, 0.02, 0.6);
    return finish(out, 1.2, 0.75);
  },
  plop(seed) {
    const out = make(0.45),
      r = dice(seed + 131);
    hiss(out, r, 0, 0.3, 5200, 1500, 500, (t) => 0.55 * Math.exp(-t / 0.05));
    for (let i = 0; i < 5; i++) {
      const at = r() * 0.17,
        f = 320 + r() * 460;
      tone(out, at, f, f * 2.1, 0.05, 0.022, 0.6 / (1 + i * 0.4), 0.003);
    }
    return finish(out, 0, 0.75);
  },
  /** A bullet that flies on, tumbling. */
  whine(seed) {
    const out = make(0.62),
      r = dice(seed + 141),
      top = 2300 + r() * 1700;
    let phase = 0;
    for (let i = 0; i < out.length; i++) {
      const t = i / RATE,
        f = top * (0.36 + 0.64 * Math.exp(-t * 3.1)) * (1 + 0.02 * Math.sin(t * 190));
      phase += f / RATE;
      out[i] = (Math.sin(phase * 6.283) + 0.35 * Math.sin(phase * 12.566 + 1)) * Math.min(1, t / 0.012) * Math.exp(-t / 0.17) * (0.8 + 0.2 * Math.sin(t * 95));
    }
    hiss(out, r, 0, 0.5, 6000, 2600, 1500, (t) => 0.16 * Math.exp(-t / 0.13));
    return finish(out, 0, 0.7);
  },
  /** Paint out of a can. One after another they make a steady hiss. */
  can(seed) {
    const out = make(0.4),
      r = dice(seed + 145);
    hiss(out, r, 0, 0.4, 13000, 11000, 3800, (t) => Math.min(1, t / 0.05) * Math.min(1, (0.4 - t) / 0.1) * (0.9 + 0.1 * Math.sin(t * 300)));
    return finish(out, 0, 0.5);
  },
  // ---- Cars that crash
  /** A knock: the panel gives and drums. */
  bump(seed) {
    const out = make(0.4),
      r = dice(seed + 201);
    tone(out, 0, 150 + r() * 40, 66, 0.02, 0.05, 1.2);
    ring(out, r, 0.002, [178, 291, 466, 742, 1180], 0.045, 0.5, 0.08);
    hiss(out, r, 0, 0.12, 3800, 700, 120, (t) => 0.9 * Math.exp(-t / 0.014));
    return finish(out, 1.6, 0.85);
  },
  /** Sheet metal folds up: many small buckles, each with a ring of its own. */
  crunch(seed) {
    return crumple(seed + 211, 0.75, 34, 0.17, 1);
  },
  smash(seed) {
    return crumple(seed + 221, 1.5, 74, 0.34, 1.7);
  },
  /** A whole pane bursts and rains down. */
  shatter(seed) {
    const out = make(1.5),
      r = dice(seed + 231);
    hiss(out, r, 0, 0.12, 13000, 6000, 1500, (t) => 1.6 * Math.exp(-t / 0.016));
    tone(out, 0, 900, 420, 0.01, 0.02, 0.6);
    for (let i = 0; i < 120; i++) {
      const at = 0.02 + 1.15 * r() ** 1.9;
      ring(out, r, at, [3100 + r() * 5200, 5200 + r() * 6000], 0.008 + r() * 0.03, 0.26 * (1.25 - at) * (0.3 + r()));
    }
    return finish(out, 1.2, 0.9);
  },
  /** Laminated glass: a sharp tick that runs on. */
  crack(seed) {
    const out = make(0.4),
      r = dice(seed + 241);
    for (let i = 0; i < 9; i++) {
      const at = i ? 0.24 * r() ** 1.6 : 0;
      hiss(out, r, at, 0.012, 12500, 5000, 2200, (t) => (i ? 0.6 * r() : 1.4) * Math.exp(-t / 0.0016));
      ring(out, r, at, [2400 + r() * 2600, 6100 + r() * 2000], 0.007, i ? 0.25 : 0.5);
    }
    return finish(out, 1.3, 0.8);
  },
  /** Something no longer sits as it should. */
  creak(seed) {
    const out = make(0.55),
      r = dice(seed + 251);
    let at = 0;
    for (let i = 0; i < 16; i++) {
      at += 0.012 + r() * 0.026 * (1 + i * 0.07);
      ring(out, r, at, [310 + i * 14, 830 + r() * 300, 1710 + r() * 700], 0.012 + r() * 0.02, 0.32 * (0.4 + r()));
      hiss(out, r, at, 0.008, 5200, 2200, 600, (t) => 0.3 * Math.exp(-t / 0.002));
    }
    return finish(out, 1.4, 0.75);
  },
  /** A lid or a door falls shut. */
  slam(seed) {
    const out = make(0.42),
      r = dice(seed + 261);
    tone(out, 0, 190, 82, 0.016, 0.05, 1.1);
    ring(out, r, 0.001, [226, 388, 611, 1240], 0.05, 0.55, 0.05);
    hiss(out, r, 0, 0.07, 5200, 1100, 180, (t) => 0.9 * Math.exp(-t / 0.008));
    ring(out, r, 0.045, [540, 1420], 0.03, 0.22);
    return finish(out, 1.5, 0.85);
  },
  /** A small part breaks off. */
  snap(seed) {
    const out = make(0.3),
      r = dice(seed + 271);
    hiss(out, r, 0, 0.03, 9500, 2600, 700, (t) => 1.3 * Math.exp(-t / 0.0035));
    ring(out, r, 0.001, [980, 2140, 3900], 0.014, 0.5, 0.08);
    for (let i = 0; i < 5; i++) hiss(out, r, 0.03 + r() * 0.18, 0.01, 7000, 3000, 1200, (t) => 0.3 * Math.exp(-t / 0.002));
    return finish(out, 1.3, 0.8);
  },
  /** A tyre gives up all its air at once. */
  burst(seed) {
    const out = make(0.8),
      r = dice(seed + 281);
    hiss(out, r, 0, 0.1, 7600, 600, 60, (t) => 1.7 * Math.exp(-t / 0.013));
    tone(out, 0, 170, 52, 0.018, 0.06, 1.3);
    hiss(out, r, 0.01, 0.7, 5200, 1800, 700, (t) => 0.3 * Math.exp(-t / 0.16));
    return finish(out, 2, 0.95);
  },
  leak(seed) {
    const out = make(1.1),
      r = dice(seed + 291);
    hiss(out, r, 0, 1.1, 9500, 6500, 2600, (t) => Math.min(1, t / 0.02) * Math.exp(-t / 0.42) * (0.85 + 0.15 * Math.sin(t * 160)));
    return finish(out, 0, 0.6);
  },
  // ---- Hands on a gun
  click(seed) {
    return ticks(seed, 0.08, [[0, 1]]);
  },
  magout(seed) {
    return ticks(seed + 1, 0.26, [
      [0, 0.8],
      [0.035, 0.35],
      [0.12, 0.55],
    ], 0.12);
  },
  magin(seed) {
    return ticks(seed + 2, 0.24, [
      [0, 0.45],
      [0.075, 1],
    ], 0.07, 190);
  },
  slide(seed) {
    return ticks(seed + 3, 0.3, [
      [0, 0.6],
      [0.115, 1],
    ], 0.11);
  },
  bolt(seed) {
    return ticks(seed + 4, 0.36, [
      [0, 0.7],
      [0.05, 0.4],
      [0.16, 1],
    ], 0.15, 150);
  },
  insert(seed) {
    return ticks(seed + 5, 0.16, [
      [0, 0.5],
      [0.05, 0.9],
    ], 0.05, 260);
  },
  pump(seed) {
    return ticks(seed + 6, 0.42, [
      [0, 0.85],
      [0.055, 0.5],
      [0.19, 1],
      [0.23, 0.45],
    ], 0.24, 130);
  },
};

/** Bring a sound that repeats to full level, without touching its ends. */
function level(out: Wave, peak: number) {
  let top = 1e-6;
  for (const v of out) top = Math.max(top, Math.abs(v));
  for (let i = 0; i < out.length; i++) out[i] *= peak / top;
  return out;
}
/**
 * An engine turning at a steady speed: one push of exhaust gas after another, `rate` a second, from
 * four cylinders that are never quite alike. What runs over the end goes on at the beginning.
 */
function motor(seed: number, rate: number, firings: number, uneven: number) {
  const n = Math.round((firings * RATE) / rate),
    out = new Float32Array(n),
    r = dice(seed),
    strong = [1, 0.86, 0.95, 0.78],
    late = [0, 0.05, -0.03, 0.04];
  for (let f = 0; f < firings; f++) {
    const start = ((f + late[f % 4] * uneven + (r() - 0.5) * 0.06 * uneven) * RATE) / rate,
      k = strong[f % 4] * (1 + (r() - 0.5) * 0.25 * uneven);
    let gas = 0;
    for (let i = 0; i < 0.07 * RATE; i++) {
      const t = i / RATE;
      gas += 0.16 * (r() * 2 - 1 - gas);
      const at = (((Math.floor(start) + i) % n) + n) % n;
      // Pipe, silencer and body each answer in their own pitch.
      out[at] +=
        k *
        Math.min(1, t / 0.0008) *
        (Math.sin(t * 6.2832 * 92) * Math.exp(-t / 0.014) +
          0.6 * Math.sin(t * 6.2832 * 187 + 0.6) * Math.exp(-t / 0.009) +
          0.34 * Math.sin(t * 6.2832 * 436 + 1.1) * Math.exp(-t / 0.005) +
          gas * 0.9 * Math.exp(-t / 0.006));
    }
  }
  return level(out, 0.8);
}
/** Noise through resonances, wound round until its end fits its beginning. */
function sing(seed: number, seconds: number, tones: [hz: number, ring: number, level: number][], breath: number) {
  const n = Math.floor(seconds * RATE),
    r = dice(seed),
    noise = Float32Array.from({ length: n }, () => r() * 2 - 1),
    out = new Float32Array(n);
  for (const [hz, ring, loud] of tones) {
    const w = (6.2832 * hz) / RATE,
      q = Math.exp(-1 / (ring * RATE)),
      a = 2 * q * Math.cos(w),
      b = -q * q;
    let y1 = 0,
      y2 = 0;
    // The first round only fills the resonance.
    for (let i = 0; i < n * 2; i++) {
      const y = noise[i % n] + a * y1 + b * y2;
      y2 = y1;
      y1 = y;
      if (i >= n) out[i - n] += y * loud * Math.sqrt(1 - q);
    }
  }
  for (let i = 0; i < n; i++) out[i] += noise[i] * breath;
  return level(out, 0.8);
}
/** Sounds that go on for as long as something lasts. */
export const LOOPS: Record<string, (seed: number) => Wave> = {
  /** A fire close by. */
  crackle(seed) {
    const out = make(3),
      r = dice(seed + 151);
    hiss(out, r, 0, 3, 520, 520, 90, () => 0.2);
    hiss(out, r, 0, 3, 2400, 2400, 900, (t) => 0.035 * (1 + Math.sin(t * 4.19) * 0.4));
    for (let i = 0; i < 95; i++) {
      const at = r() * 2.95,
        loud = r() ** 3;
      hiss(out, r, at, 0.012, 8000, 3000, 900, (t) => (0.08 + 0.7 * loud) * Math.exp(-t / (0.0012 + 0.002 * r())));
    }
    // The end runs into the beginning.
    const n = Math.floor(0.2 * RATE);
    for (let i = 0; i < n; i++) {
      const k = i / n;
      out[i] = out[i] * k + out[out.length - n + i] * (1 - k);
    }
    const loop = out.subarray(0, out.length - n).slice();
    let top = 0;
    for (const v of loop) top = Math.max(top, Math.abs(v));
    for (let i = 0; i < loop.length; i++) loop[i] *= 0.8 / top;
    return loop;
  },
  /** An engine at idle and one at high revs. In between both are heard, faster or slower. */
  idle: (seed) => motor(seed + 171, IDLING, 32, 1),
  revs: (seed) => motor(seed + 181, REVVING, 96, 0.45),
  /** Rubber on asphalt. */
  squeal: (seed) =>
    sing(
      seed + 191,
      1.7,
      [
        [870, 0.02, 1],
        [1290, 0.016, 0.7],
        [1960, 0.012, 0.35],
        [2710, 0.008, 0.2],
      ],
      0.05
    ),
  /** Bodywork along a wall. */
  grind: (seed) =>
    sing(
      seed + 301,
      1.9,
      [
        [640, 0.012, 0.8],
        [1130, 0.02, 0.9],
        [1810, 0.011, 0.75],
        [2950, 0.007, 0.6],
        [4700, 0.004, 0.5],
      ],
      0.34
    ),
  /** Steam under pressure. */
  steam: (seed) => sing(seed + 311, 1.6, [[5200, 0.0009, 1], [7600, 0.0008, 0.8], [3100, 0.001, 0.35]], 0.12),
};
/** Firings a second at which the two engine sounds were made. */
export const IDLING = 30,
  REVVING = 120;

/** Small metal parts: a few clicks, and something that slides between them. */
function ticks(seed: number, long: number, list: [at: number, level: number][], scrape = 0, body = 0) {
  const out = make(long),
    r = dice(seed + 161);
  for (const [at, level] of list) {
    ring(out, r, at, [1650, 2900, 4300, 6900], 0.011, 0.55 * level, 0.06);
    hiss(out, r, at, 0.012, 9000, 4000, 1200, (t) => 0.9 * level * Math.exp(-t / 0.0022));
    if (body) tone(out, at, body * 1.6, body, 0.01, 0.018, 0.7 * level);
  }
  if (scrape) hiss(out, r, 0.01, scrape, 4600, 5600, 1700, (t) => 0.16 * Math.sin((Math.PI * t) / scrape));
  return finish(out, 1.1, 0.8);
}

/**
 * The answer of a place to a bang, left or right ear: a few separate echoes from house fronts, then
 * a blur that dies away.
 */
export function echo(kind: 'street' | 'field' | 'room', ear: 0 | 1) {
  const [long, decay, dull, walls] = { street: [1.7, 0.4, 2600, 9], field: [2.4, 0.62, 1300, 4], room: [0.6, 0.13, 4200, 12] }[kind] as [number, number, number, number],
    out = make(long),
    r = dice(ear * 7 + long * 100),
    first = kind === 'room' ? 0.006 : kind === 'street' ? 0.045 : 0.16;
  hiss(out, r, first, long, dull, dull * 0.35, 120, (t) => (kind === 'field' ? 0.12 : 0.3) * Math.min(1, t / 0.05) * Math.exp(-t / decay));
  for (let i = 0; i < walls; i++) {
    const at = first * (1 + r() * 0.3) + (r() * long * 0.36 * (i + 1)) / walls;
    hiss(out, r, at, 0.03, dull * 1.4, dull * 0.7, 150, (t) => 1.1 * (1 - at / long) ** 3 * Math.exp(-t / 0.006));
  }
  // The same energy for every place, so that changing it does not change the loudness.
  let sum = 0;
  for (const v of out) sum += v * v;
  const k = 1 / Math.sqrt(sum);
  for (let i = 0; i < out.length; i++) out[i] *= k;
  return out;
}
