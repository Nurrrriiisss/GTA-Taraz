import type { Look } from './billows';
import type { Streak } from './streaks';

// Every kind of particle in the game, in one place. Sizes are radii in metres, colours are linear.
export type Tone = readonly [number, number, number];

// ---- Blasts
/** A billow of the fireball. The film cools it from yellow to dark red and leaves black smoke. */
export const FIREBALL: Look = {
  film: 'blast',
  from: 0.02,
  to: 0.97,
  pace: 1.5,
  tint: [0.034, 0.031, 0.03],
  opacity: 0.97,
  heat: 1.02,
  cool: 0.3,
  life: [1.45, 2.4],
  size: [0.5, 2.35],
  grow: 3.4,
  drag: 3.5,
  lift: 1.9,
  swirl: 0.3,
  spin: 0.3,
  rise: 0.012,
  fall: 0.6,
  fray: 0.55,
  shades: true,
};
/** The heart of it: too hot to be seen as anything but light. */
export const FIRECORE: Look = {
  ...FIREBALL,
  to: 0.6,
  heat: 1.38,
  cool: 0.6,
  add: 0.55,
  life: [0.4, 0.75],
  size: [0.7, 1.9],
  fall: 0.4,
  shades: false,
};
export const FLASH: Look = {
  film: 'glow',
  tint: [46, 32, 13],
  opacity: 1,
  add: 1,
  life: [0.1, 0.12],
  size: [3.1, 5.2],
  drag: 0.1,
  lift: 0,
  rise: 0.001,
  fall: 0.02,
  soft: 0.35,
};
export const AFTERGLOW: Look = { ...FLASH, tint: [2.9, 1.05, 0.26], life: [0.55, 0.7], size: [4.6, 6.6], fall: 0.05 };
export const SHELL: Look = {
  film: 'shell',
  tint: [0.8, 0.85, 0.9],
  opacity: 1,
  add: 1,
  life: [0.26, 0.28],
  size: [1, 11],
  grow: 1.5,
  drag: 0.1,
  lift: 0,
  rise: 0.02,
  fall: 0.1,
  soft: 0.25,
};
/** Thick black smoke of burning fuel and rubber. */
export const SOOT: Look = {
  film: 'smoke',
  from: 0.02,
  to: 0.86,
  pace: 1.15,
  tint: [0.026, 0.024, 0.023],
  opacity: 0.95,
  life: [3.4, 5.6],
  size: [0.95, 4.3],
  grow: 1.8,
  drag: 0.95,
  lift: 3.3,
  wind: 0.95,
  swirl: 0.7,
  spin: 0.16,
  rise: 0.07,
  fall: 0.42,
  fray: 0.6,
  shades: true,
};
/** The same, still glowing from inside at birth. */
export const EMBERSMOKE: Look = { ...SOOT, film: 'blast', from: 0.4, to: 1, pace: 1.3, heat: 0.92, cool: 1.6, size: [0.9, 3.6], life: [2.6, 4.2] };
/** Dust that a blast drives over the ground. */
export const GROUNDDUST: Look = {
  film: 'smoke',
  from: 0.08,
  to: 1,
  pace: 1,
  tint: [0.4, 0.34, 0.26],
  opacity: 0.5,
  life: [1.7, 3.4],
  size: [0.5, 2.7],
  grow: 2.4,
  drag: 2.6,
  lift: 0.22,
  wind: 0.8,
  swirl: 0.25,
  spin: 0.3,
  rise: 0.06,
  fall: 0.3,
  fray: 0.4,
};
export const SPARK: Streak = {
  heat: 1.2,
  power: 1.5,
  life: [0.45, 1.7],
  width: 0.02,
  tail: 0.034,
  drag: 0.8,
  gravity: 9.8,
  bounce: 0.45,
};
/** Glowing flakes that hang in the air and go out one by one. */
export const EMBER: Streak = {
  heat: 0.86,
  power: 1.6,
  life: [1.8, 5],
  width: 0.018,
  tail: 0.03,
  drag: 1.3,
  gravity: -1.5,
  wind: 1,
  swirl: 0.9,
};

// ---- Fire that stays
export const FLAME: Look = {
  film: 'flame',
  way: 'stand',
  tint: [0.05, 0.045, 0.04],
  opacity: 0.9,
  heat: 0.98,
  cool: 0.35,
  add: 0.72,
  life: [0.5, 0.95],
  size: [0.55, 0.9],
  grow: 1.2,
  drag: 1.5,
  lift: 0.55,
  wind: 0.5,
  rise: 0.2,
  fall: 0.5,
  fray: 0.25,
  soft: 0.3,
};
/** Flames on a hood in the wind of the road: they hold on to it, lie down and are torn off quickly. */
export const RUSHFLAME: Look = { ...FLAME, life: [0.22, 0.42], size: [0.5, 0.8], drag: 0.3, wind: 0.15, rise: 0.12, fall: 0.35, fray: 0.4 };
/** Short burning puffs behind something that flies. */
export const TRAILFIRE: Look = {
  ...FIREBALL,
  from: 0.12,
  to: 0.62,
  life: [0.3, 0.55],
  size: [0.12, 0.42],
  heat: 1,
  cool: 0.5,
  drag: 2.5,
  lift: 0.7,
  shades: false,
};
export const TRAILSMOKE: Look = { ...SOOT, opacity: 0.72, life: [1.1, 2], size: [0.14, 0.75], lift: 0.5, shades: false };

// ---- Engines and tyres
export const EXHAUST: Look = {
  film: 'smoke',
  from: 0.1,
  to: 1,
  pace: 1.1,
  tint: [0.66, 0.67, 0.71],
  opacity: 0.3,
  life: [0.9, 1.8],
  size: [0.05, 0.46],
  grow: 1.5,
  drag: 2.2,
  lift: 0.42,
  wind: 0.9,
  swirl: 0.12,
  spin: 0.9,
  rise: 0.08,
  fall: 0.15,
  fray: 0.35,
  soft: 0.7,
};
/** At speed the smoke is torn into threads. */
export const JETSTREAM: Look = { ...EXHAUST, opacity: 0.12, life: [0.35, 0.7], size: [0.05, 0.28], way: 'along', stretch: 0.3, spin: 0 };
/** Diesel under load. */
export const DIESEL: Look = { ...EXHAUST, tint: [0.075, 0.07, 0.066], opacity: 0.42, life: [1, 1.9], size: [0.06, 0.62], lift: 0.7 };
export const STEAM: Look = {
  ...EXHAUST,
  tint: [0.78, 0.79, 0.82],
  opacity: 0.24,
  life: [0.9, 1.7],
  size: [0.12, 0.75],
  lift: 1.5,
  swirl: 0.2,
};
export const HOODSMOKE: Look = { ...STEAM, tint: [0.3, 0.3, 0.31], opacity: 0.5, life: [1.3, 2.5], size: [0.16, 1.15], lift: 1.9 };
export const OILSMOKE: Look = { ...HOODSMOKE, tint: [0.055, 0.052, 0.05], opacity: 0.74, life: [1.6, 3], size: [0.2, 1.5], lift: 2.3, shades: true };
/** The same torn to shreds behind a fast car. */
export const OILTRAIL: Look = { ...OILSMOKE, opacity: 0.5, life: [1, 2.4], size: [0.2, 2.1], grow: 1.3, lift: 2.7, swirl: 0.55, fray: 0.65, fall: 0.12 };
export const TYRESMOKE: Look = {
  film: 'smoke',
  from: 0.06,
  to: 1,
  pace: 1.2,
  tint: [0.76, 0.79, 0.87],
  opacity: 0.4,
  life: [1.1, 2.3],
  size: [0.16, 1.3],
  grow: 1.7,
  drag: 1.9,
  lift: 0.62,
  wind: 0.9,
  swirl: 0.28,
  spin: 0.7,
  rise: 0.07,
  fall: 0.2,
  fray: 0.4,
  soft: 0.6,
  shades: true,
};
export const ROADDUST: Look = {
  ...TYRESMOKE,
  tint: [0.42, 0.34, 0.24],
  opacity: 0.36,
  life: [1, 2.1],
  size: [0.2, 1.35],
  lift: 0.35,
};
/** Fine drops that a tyre throws up from a wet road. */
export const SPRAY: Look = {
  ...TYRESMOKE,
  from: 0.25,
  tint: [0.84, 0.88, 0.94],
  opacity: 0.17,
  life: [0.4, 0.9],
  size: [0.13, 0.78],
  drag: 1.7,
  lift: -0.6,
  way: 'along',
  stretch: 0.055,
  spin: 0,
  fray: 0.6,
  shades: false,
};
/** Water that a blast lifts out of the river. */
export const COLUMN: Look = { ...SPRAY, way: 'spin', spin: 0.7, tint: [0.78, 0.98, 1.12], opacity: 0.42, life: [1.1, 2.1], size: [0.4, 1.9], drag: 1.1, lift: -5, grow: 1.4, fall: 0.35 };
export const POWDER: Look = { ...ROADDUST, tint: [0.86, 0.89, 0.95], opacity: 0.4, lift: -0.15 };
export const NITRO: Look = {
  film: 'jetSide',
  way: 'jet',
  tint: [0.1, 0.42, 2.6],
  opacity: 1,
  heat: 0.9,
  add: 1,
  life: [0.05, 0.08],
  size: [0.42, 0.55],
  drag: 0.1,
  lift: 0,
  rise: 0.01,
  fall: 0.4,
  soft: 0.3,
};

// ---- Guns
export const MUZZLE: Look = {
  film: 'jetSide',
  way: 'jet',
  tint: [0, 0, 0],
  opacity: 1,
  heat: 1.16,
  cool: 0.35,
  add: 1,
  life: [0.045, 0.075],
  size: [0.29, 0.37],
  drag: 0.1,
  lift: 0,
  rise: 0.001,
  fall: 0.55,
  soft: 0.25,
};
export const MUZZLESTAR: Look = { ...MUZZLE, film: 'jetFront', way: 'spin' };
/** Unburnt fuel in an exhaust pipe: seen from the side, and from behind, where the camera usually is. */
export const BACKFIRE: Look = { ...MUZZLE, heat: 0.98, life: [0.06, 0.1], size: [0.3, 0.42] };
export const BACKSTAR: Look = { ...BACKFIRE, film: 'jetFront', way: 'spin', size: [0.17, 0.25] };
export const NITROSTAR: Look = { ...NITRO, film: 'jetFront', way: 'spin', size: [0.15, 0.2] };
export const MUZZLEGLOW: Look = { ...FLASH, tint: [1.9, 0.95, 0.28], life: [0.034, 0.05], size: [0.3, 0.42] };
export const GUNSMOKE: Look = {
  film: 'smoke',
  from: 0.12,
  to: 1,
  pace: 1.1,
  tint: [0.55, 0.55, 0.57],
  opacity: 0.17,
  life: [0.8, 1.7],
  size: [0.05, 0.42],
  grow: 1.7,
  drag: 3.6,
  lift: 0.36,
  wind: 0.8,
  swirl: 0.14,
  spin: 0.8,
  rise: 0.06,
  fall: 0.15,
  fray: 0.4,
  soft: 0.7,
};
/** Stone dust, wood dust, earth: the colour is given where it is thrown up. */
export const CHIPDUST: Look = {
  film: 'smoke',
  from: 0.1,
  to: 1,
  pace: 1.4,
  tint: [0.5, 0.47, 0.42],
  opacity: 0.55,
  life: [0.45, 1.1],
  size: [0.04, 0.42],
  grow: 2.6,
  drag: 5,
  lift: 0.12,
  wind: 0.6,
  swirl: 0.06,
  spin: 0.8,
  rise: 0.02,
  fall: 0.2,
  fray: 0.4,
  soft: 0.6,
};
export const IMPACTFLASH: Look = { ...FLASH, tint: [16, 10, 4.5], life: [0.04, 0.06], size: [0.1, 0.16] };
export const HOTSPARK: Streak = { ...SPARK, life: [0.12, 0.5], width: 0.0065, tail: 0.022, drag: 1.6, power: 2.2 };
/** Crumbs that fall. The tint is given where they come from. */
export const CRUMB: Streak = {
  tint: [0.4, 0.37, 0.32],
  life: [0.35, 0.9],
  width: 0.0055,
  tail: 0.007,
  drag: 0.6,
  gravity: 9.8,
  bounce: 0.3,
};
export const DROP: Streak = { tint: [0.75, 0.8, 0.85], life: [0.3, 0.8], width: 0.011, tail: 0.024, drag: 0.4, gravity: 9.8 };
export const TRACER: Streak = { tint: [1, 0.68, 0.3], power: 4.6, life: [0.05, 0.1], width: 0.009, tail: 0.0075, drag: 0.05, gravity: 0 };

// ---- The city
export const BREEZE: Look = {
  film: 'smoke',
  from: 0.3,
  to: 1,
  tint: [0.46, 0.38, 0.27],
  opacity: 0.085,
  life: [3.5, 6.5],
  size: [0.9, 3.2],
  grow: 1.2,
  drag: 0.6,
  lift: 0.06,
  wind: 1.25,
  swirl: 0.6,
  spin: 0.12,
  rise: 0.25,
  fall: 0.35,
  soft: 0.8,
};
/** Sand that a storm drives over the ground in long threads. */
export const STREAMER: Look = {
  ...BREEZE,
  way: 'along',
  stretch: 0.2,
  tint: [0.74, 0.58, 0.38],
  opacity: 0.3,
  life: [1.1, 2.3],
  size: [0.22, 0.85],
  drag: 1.2,
  lift: 0.03,
  wind: 1.35,
  swirl: 0.35,
  spin: 0,
  rise: 0.2,
  fall: 0.4,
  soft: 0.6,
};
/** Mist of paint out of a can. */
export const PAINT: Look = { film: 'smoke', from: 0.1, to: 0.7, tint: [0.05, 0.56, 0.12], opacity: 0.5, life: [0.3, 0.6], size: [0.02, 0.26], grow: 1.4, drag: 3, lift: -0.15, wind: 0.2, spin: 1, rise: 0.05, fall: 0.35, soft: 0.5 };
export const MOTE: Streak = { tint: [0.9, 0.8, 0.6], life: [3, 6], width: 0.006, tail: 0.004, drag: 0.8, gravity: 0.05, wind: 0.5, swirl: 0.5 };
/** Sparkle of a prize. The colour is given. */
export const GLITTER: Streak = { tint: [1, 0.8, 0.3], power: 5, life: [0.5, 1.1], width: 0.045, tail: 0.02, drag: 1.4, gravity: 6 };

export const STONE: Tone = [0.5, 0.47, 0.42],
  EARTH: Tone = [0.33, 0.25, 0.16],
  TURF: Tone = [0.2, 0.2, 0.1],
  TIMBER: Tone = [0.5, 0.33, 0.17],
  SNOW: Tone = [0.86, 0.89, 0.95];
