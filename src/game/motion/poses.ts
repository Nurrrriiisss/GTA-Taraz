import { clip, type Clip, type Key } from './clip';
import { flip, row, write, type Look, type Row } from './sheet';

// Everything here was posed by hand for this game. Angles in degrees, lengths in metres.

/** Finish a look into a full row, over another one. */
export const pose = (look: Look, over: Row = NEUTRAL): Row => write(row().map((_, i) => over[i]), look);
export const mirror = (r: Row) => flip(r);

/** Relaxed, weight on both feet. Every other pose starts from this one. */
export const NEUTRAL: Row = write(row(), {
  hips: [0, -0.02, 0],
  tilt: [3, 0, 0],
  spine: [0, 0, 0],
  chest: [3, 0, 0],
  neck: [3, 0, 0],
  head: [-3, 0, 0],
  R: { clavi: [0, 0], arm: [1, 9, 2], elbow: 17, palm: 22, wrist: [8, 0], grip: 0.36, foot: [0.105, -0.02, 9], flare: 25, kneeOut: 3 },
  L: { clavi: [0, 0], arm: [1, 9, 2], elbow: 17, palm: 22, wrist: [8, 0], grip: 0.36, foot: [0.115, 0.035, 14], flare: 25, kneeOut: 3 },
});

// ---- Standing. The weight rests on one leg, that hip pushes out and the shoulders answer.
export const REST_RIGHT = pose({
  hips: [-0.038, -0.022, 0.004],
  tilt: [2, 3, 4.5],
  spine: [1, -1, -4],
  chest: [3, -3, -2.5],
  neck: [3, 1, 1],
  head: [-3, 2, 1.5],
  R: { clavi: [-1.5], arm: [-3, 10, -4], elbow: 15, palm: 26 },
  L: { clavi: [1], arm: [6, 8, 4], elbow: 21, palm: 14 },
});
export const REST_LEFT = pose({
  hips: [0.036, -0.021, 0.004],
  tilt: [2, -2, -4.5],
  spine: [1, 1, 4],
  chest: [3, 2, 2.5],
  neck: [3, 0, -1],
  head: [-3, -1, -1.5],
  R: { clavi: [1], arm: [5, 8, 3], elbow: 20, palm: 16 },
  L: { clavi: [-1.5], arm: [-3, 10, -4], elbow: 14, palm: 26 },
});

/** Small things people do while they wait. Played over the standing pose, arms and trunk only. */
const wait = (name: string, keys: Key[]) => clip(name, REST_RIGHT, [{ t: 0 }, ...keys]);
const loose: Look = {
  spine: [1, -1, -4],
  chest: [3, -3, -2.5],
  neck: [3, 1, 1],
  head: [-3, 2, 1.5],
  R: { clavi: [-1.5], arm: [-3, 10, -4], elbow: 15, palm: 26, wrist: [8, 0], grip: 0.36 },
  L: { clavi: [1], arm: [6, 8, 4], elbow: 21, palm: 14, wrist: [8, 0], grip: 0.36 },
};
export const WAITS: Clip[] = [
  wait('look around', [
    { t: 0.55, head: [-4, 34, 3], neck: [2, 18, 1], chest: [3, 6, -2] },
    { t: 1.5, head: [-6, 38, 4], neck: [2, 20, 1], chest: [3, 8, -2] },
    { t: 2.3, head: [0, -26, 1], neck: [3, -16, 1], chest: [3, -8, -2] },
    { t: 3.3, head: [-7, -36, -2], neck: [2, -20, 0], chest: [3, -11, -2] },
    { t: 4.1, ...loose },
  ]),
  wait('watch', [
    { t: 0.4, L: { clavi: [4, 6], hand: [-0.02, 0.0, 0.27], flare: 42, palm: 60, wrist: [0, 0], grip: 0.4 }, head: [10, 6, 0], neck: [8, 4, 0] },
    { t: 0.62, L: { clavi: [4, 8], hand: [-0.03, 0.03, 0.28], flare: 48, palm: 72 }, head: [17, 8, 2], neck: [12, 5, 0], chest: [6, -2, -2] },
    { t: 1.7, L: { clavi: [4, 8], hand: [-0.03, 0.035, 0.27], flare: 50, palm: 74 }, head: [18, 7, 3], neck: [12, 5, 0], chest: [6, -2, -2] },
    { t: 2.35, ...loose },
  ]),
  wait('scratch head', [
    { t: 0.45, R: { clavi: [10, 4], face: [0.12, -0.02, 0.1], flare: 62, palm: 10, wrist: [18, 0], grip: 0.5 }, head: [3, -6, -4] },
    { t: 0.75, R: { face: [0.13, 0.05, -0.06], flare: 78, wrist: [30, 0], grip: 0.55 }, head: [8, -8, -7], neck: [6, -2, -2] },
    { t: 0.9, R: { face: [0.13, 0.075, -0.045], wrist: [20, 0], grip: 0.7 } },
    { t: 1.05, R: { face: [0.13, 0.045, -0.07], wrist: [34, 0], grip: 0.5 } },
    { t: 1.2, R: { face: [0.13, 0.075, -0.045], wrist: [20, 0], grip: 0.7 } },
    { t: 1.35, R: { face: [0.13, 0.045, -0.065], wrist: [34, 0], grip: 0.5 }, head: [6, -8, -6] },
    { t: 2.0, ...loose },
  ]),
  wait('roll shoulders', [
    { t: 0.35, R: { clavi: [15, 8], arm: [6, 14, -8], elbow: 24 }, L: { clavi: [15, 8], arm: [9, 13, -6], elbow: 26 }, neck: [6], head: [2, 0, 5] },
    { t: 0.75, R: { clavi: [13, -12], arm: [-6, 16, 12], elbow: 24 }, L: { clavi: [13, -12], arm: [-4, 15, 14], elbow: 26 }, chest: [-4, 0, 0], neck: [0], head: [-4, 0, 8] },
    { t: 1.1, R: { clavi: [-3, -10] }, L: { clavi: [-3, -10] }, head: [2, 0, 14], chest: [-1, 0, 0] },
    { t: 1.75, R: { clavi: [0, 0], arm: [0, 9, 0], elbow: 18 }, L: { clavi: [0, 0], arm: [2, 9, 0], elbow: 18 }, head: [4, 0, -14], neck: [5, 0, -4] },
    { t: 2.5, ...loose },
  ]),
  wait('hands on hips', [
    { t: 0.5, R: { clavi: [2, -4], hand: [0.2, -0.29, 0.03], flare: 92, palm: -10, wrist: [30, 0], grip: 0.3 }, L: { clavi: [2, -4], hand: [0.2, -0.29, 0.03], flare: 92, palm: -10, wrist: [30, 0], grip: 0.3 }, chest: [0, 0, 0], head: [-3, 0, 0] },
    { t: 1.4, head: [-2, 22, 2], neck: [2, 10, 0], chest: [0, 4, 0] },
    { t: 2.6, head: [-2, -24, -2], neck: [2, -12, 0], chest: [0, -5, 0] },
    { t: 3.4, head: [0, -4, 0], neck: [3, -2, 0], chest: [1, 0, 0] },
    { t: 4.1, ...loose },
  ]),
  wait('stretch', [
    { t: 0.6, R: { clavi: [16, -4], touch: [0.12, 1.78, 0.05], flare: 70, palm: 0, grip: 0.8 }, L: { clavi: [16, -4], touch: [0.1, 1.8, 0.05], flare: 70, palm: 0, grip: 0.8 }, spine: [-6, 0, 0], chest: [-8, 0, 0], neck: [-3], head: [-8, 0, 0] },
    { t: 1.25, R: { clavi: [22, -6], touch: [0.07, 1.86, 0.0], flare: 80 }, L: { clavi: [22, -6], touch: [0.05, 1.87, 0.0], flare: 80 }, spine: [-9, 0, 5], chest: [-10, 0, 5], head: [-14, 0, 4] },
    { t: 1.7, spine: [-8, 0, -5], chest: [-9, 0, -5], head: [-12, 0, -4] },
    { t: 2.6, ...loose },
  ]),
  wait('kick the dust', [
    { t: 0.5, head: [22, -8, 0], neck: [14, -4, 0], chest: [8, -3, -2], R: { clavi: [0, 6], arm: [6, 12, 0], elbow: 30 }, L: { clavi: [0, 6], arm: [8, 12, 0], elbow: 34 } },
    { t: 1.6, head: [24, 6, 2], neck: [14, 3, 0], chest: [8, 0, -2] },
    { t: 2.4, ...loose },
  ]),
];
/** A phone in the right hand. */
export const PHONE = clip(
  'phone',
  REST_RIGHT,
  [
    { t: 0, R: { clavi: [2, 8], hand: [0.0, -0.045, 0.27], flare: 22, palm: -52, wrist: [6, 8], grip: 0.5 }, L: { arm: [2, 9, 0], elbow: 20 }, chest: [9, -3, -2], neck: [15, 1, 0], head: [17, 2, 1] },
    { t: 1.3, R: { hand: [0.002, -0.05, 0.27], grip: 0.62 }, head: [18, 1, 2] },
    { t: 1.6, R: { hand: [0.0, -0.045, 0.272], grip: 0.48 } },
    { t: 2.9, head: [16, 4, 0] },
    { t: 3.3, R: { hand: [0.004, -0.052, 0.268], grip: 0.64 } },
  ],
  { loop: 4.6 }
);
export const ARMS_CROSSED = pose(
  {
    chest: [2, 0, 0],
    R: { clavi: [2, 12], hand: [-0.1, 0.0, 0.2], flare: 52, palm: 62, wrist: [18, 0], grip: 0.5 },
    L: { clavi: [2, 12], hand: [-0.09, -0.055, 0.215], flare: 48, palm: 70, wrist: [10, 0], grip: 0.4 },
  },
  REST_LEFT
);

// ---- Jump, flight, landing.
export const CROUCH = pose({
  hips: [0, -0.16, -0.04],
  tilt: [20, 0, 0],
  spine: [8, 0, 0],
  chest: [6, 0, 0],
  neck: [-6],
  head: [-14],
  R: { clavi: [0, -4], arm: [-48, 14, 0], elbow: 32, grip: 0.7, foot: [0.115, 0, 8] },
  L: { clavi: [0, -4], arm: [-46, 14, 0], elbow: 34, grip: 0.7, foot: [0.12, 0.03, 10] },
});
/** Standing jump: both arms throw the body up. */
export const RISE = pose({
  hips: [0, 0.02, 0],
  tilt: [5, 0, 0],
  spine: [-4],
  chest: [-6],
  neck: [-2],
  head: [-8],
  R: { clavi: [12, 4], arm: [118, 22, -10], elbow: 38, grip: 0.5, leg: [8, 5, 5], knee: 14, ankle: -34, toe: 10 },
  L: { clavi: [12, 4], arm: [112, 22, -10], elbow: 42, grip: 0.5, leg: [-4, 5, 6], knee: 10, ankle: -36, toe: 10 },
});
export const HANG = pose({
  hips: [0, 0.03, 0],
  tilt: [9, 0, 0],
  spine: [6],
  chest: [5],
  neck: [-2],
  head: [-6],
  R: { clavi: [6, 0], arm: [48, 48, -6], elbow: 44, grip: 0.45, leg: [46, 7, 5], knee: 72, ankle: -14 },
  L: { clavi: [6, 0], arm: [42, 50, -6], elbow: 46, grip: 0.45, leg: [30, 7, 6], knee: 62, ankle: -18 },
});
/** Legs reach for the ground, arms are out for balance. */
export const DROP = pose({
  hips: [0, 0.02, 0],
  tilt: [7, 0, 0],
  spine: [4],
  chest: [2],
  neck: [6],
  head: [8],
  R: { clavi: [9, 0], arm: [22, 62, 0], elbow: 34, grip: 0.3, leg: [22, 8, 6], knee: 30, ankle: 2 },
  L: { clavi: [9, 0], arm: [28, 60, 0], elbow: 32, grip: 0.3, leg: [14, 8, 7], knee: 26, ankle: 0 },
});
/** Running jump: one long stride through the air. */
export const LEAP = pose({
  hips: [0, 0.03, 0],
  tilt: [10, 6, 0],
  spine: [2, -8, 0],
  chest: [0, -8, 0],
  neck: [-2, 4],
  head: [-6, 4],
  R: { clavi: [4, -6], arm: [-34, 32, 0], elbow: 58, grip: 0.7, leg: [66, 6, 4], knee: 78, ankle: 6 },
  L: { clavi: [8, 10], arm: [64, 24, -14], elbow: 66, grip: 0.7, leg: [-26, 5, 6], knee: 46, ankle: -30 },
});
export const LEAP_LEFT = mirror(LEAP);
/** A long fall: arms and legs paddle. */
export const FLAIL = clip(
  'flail',
  DROP,
  [
    { t: 0, tilt: [16, 5, 4], spine: [4, 6, -4], chest: [-4, 6, 0], R: { arm: [120, 60, 0], elbow: 40, leg: [38, 12, 8], knee: 40 }, L: { arm: [-20, 72, 0], elbow: 26, leg: [-8, 12, 8], knee: 52 } },
    { t: 0.17, tilt: [18, 0, 0], R: { arm: [66, 96, 0], elbow: 22, leg: [16, 14, 8], knee: 58 }, L: { arm: [60, 96, 0], elbow: 30, leg: [20, 14, 8], knee: 24 } },
    { t: 0.34, tilt: [16, -5, -4], spine: [4, -6, 4], chest: [-4, -6, 0], R: { arm: [-20, 72, 0], elbow: 26, leg: [-8, 12, 8], knee: 52 }, L: { arm: [120, 60, 0], elbow: 40, leg: [38, 12, 8], knee: 40 } },
    { t: 0.51, tilt: [18, 0, 0], R: { arm: [60, 96, 0], elbow: 30, leg: [20, 14, 8], knee: 24 }, L: { arm: [66, 96, 0], elbow: 22, leg: [16, 14, 8], knee: 58 } },
  ],
  { loop: 0.68 }
);
/** After a drop from a few steps up. Times in seconds from the touch of the ground. */
export const LAND = clip('land', NEUTRAL, [
  { t: 0, hips: [0, -0.05, 0], tilt: [10], spine: [6], chest: [4], neck: [4], head: [4], R: { arm: [20, 46, 0], elbow: 34, foot: [0.13, -0.02, 10] }, L: { arm: [24, 44, 0], elbow: 32, foot: [0.13, 0.03, 12] } },
  { t: 0.09, hips: [0, -0.21, -0.05], tilt: [26], spine: [14], chest: [9], neck: [2], head: [-8], R: { arm: [-10, 30, 0], elbow: 40, grip: 0.4 }, L: { arm: [-6, 30, 0], elbow: 38, grip: 0.4 } },
  { t: 0.2, hips: [0, -0.17, -0.04], tilt: [21], spine: [11], chest: [8], head: [-10], R: { arm: [6, 20, 0], elbow: 30 }, L: { arm: [10, 20, 0], elbow: 32 } },
  { t: 0.46, hips: [0, -0.02, 0], tilt: [3], spine: [0], chest: [3], neck: [3], head: [-3], R: { arm: [1, 10, 2], elbow: 18 }, L: { arm: [1, 10, 2], elbow: 18 } },
]);
/** From a roof: deep into the knees, one hand on the ground, then back up. */
export const LAND_HARD = clip('hard landing', NEUTRAL, [
  { t: 0, hips: [0, -0.06, 0], tilt: [12], spine: [6], chest: [4], neck: [6], head: [6], R: { arm: [30, 60, 0], elbow: 30, foot: [0.15, -0.09, 14] }, L: { arm: [34, 60, 0], elbow: 30, foot: [0.16, 0.12, 14] } },
  { t: 0.07, hips: [0, -0.3, -0.07], tilt: [36], spine: [18], chest: [12], neck: [4], head: [0], R: { arm: [10, 44, 0], elbow: 30 }, L: { arm: [10, 60, 0], elbow: 40 } },
  { t: 0.15, hips: [-0.02, -0.47, -0.1], tilt: [46, -6, 0], spine: [26, -4], chest: [16, -6], neck: [6], head: [6, 0], R: { clavi: [-6, 14], touch: [0.19, 0.1, 0.36], flare: 40, palm: 20, wrist: [-40, 0], grip: 0.15 }, L: { arm: [-42, 44, 0], elbow: 30, grip: 0.4 } },
  { t: 0.42, hips: [-0.02, -0.45, -0.1], tilt: [43, -6, 0], spine: [24, -4], chest: [15, -6], neck: [-2], head: [-12, 0], R: { touch: [0.19, 0.1, 0.355] }, L: { arm: [-34, 38, 0], elbow: 34 } },
  { t: 0.68, hips: [0, -0.26, -0.05], tilt: [30, 0, 0], spine: [17], chest: [11], neck: [0], head: [-10], R: { arm: [34, 18, 0], elbow: 36, palm: 30, wrist: [4, 0], grip: 0.4 }, L: { arm: [20, 18, 0], elbow: 40, palm: 30 } },
  { t: 1.02, hips: [0, -0.03, 0], tilt: [5], spine: [2], chest: [4], neck: [3], head: [-2], R: { arm: [1, 10, 2], elbow: 18, foot: [0.105, -0.02, 9] }, L: { arm: [1, 10, 2], elbow: 18, foot: [0.115, 0.035, 14] } },
]);
