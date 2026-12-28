import { clip, type Clip } from './clip';
import { NEUTRAL, pose, REST_RIGHT } from './poses';
import type { LimbLook, Row } from './sheet';

// Poses for everything that is not walking, jumping or fighting.

const both = (l: LimbLook) => ({ R: l, L: { ...l } });

// ---- Sitting
export const BENCH: Row = pose({
  hips: [0, -0.285, -0.05],
  tilt: [-10, 0, 0],
  spine: [6],
  chest: [7],
  neck: [3],
  head: [-4],
  R: { touch: [0.14, 0.675, 0.24], flare: 26, palm: 78, wrist: [6, 0], grip: 0.25, foot: [0.13, 0.42, 10], kneeOut: 8 },
  L: { touch: [0.15, 0.672, 0.21], flare: 26, palm: 78, wrist: [6, 0], grip: 0.25, foot: [0.14, 0.36, 14], kneeOut: 10 },
});
/** Elbows on the knees. */
export const BENCH_BENT: Row = pose(
  {
    hips: [0, -0.285, -0.03],
    tilt: [16, 0, 0],
    spine: [18],
    chest: [14],
    neck: [-8],
    head: [-14],
    R: { hand: [0.0, -0.05, 0.4], flare: 30, palm: 20, grip: 0.7 },
    L: { hand: [0.01, -0.03, 0.385], flare: 30, palm: 20, grip: 0.5 },
  },
  BENCH
);
/** On the ground, leaning back on the hands. */
export const FLOOR: Row = pose({
  hips: [0, -0.765, -0.12],
  tilt: [-26, 0, 0],
  spine: [8],
  chest: [6],
  neck: [6],
  head: [6],
  R: { touch: [0.27, 0.07, -0.42], flare: 30, palm: 0, wrist: [-62, 0], grip: 0.05, foot: [0.15, 0.4, 8], kneeOut: 6 },
  L: { touch: [0.27, 0.07, -0.42], flare: 30, palm: 0, wrist: [-62, 0], grip: 0.05, foot: [0.14, 0.52, 8], kneeOut: 6 },
});

// ---- Water. The surface lies at height 0 of the figure.
export const TREAD: Clip = clip(
  'tread water',
  NEUTRAL,
  [
    { t: 0, hips: [0, -1.38, 0], tilt: [12, 0, 0], spine: [4], chest: [2], neck: [-2], head: [-8], R: { clavi: [4], arm: [38, 62, 0], elbow: 40, palm: 70, grip: 0.1, leg: [38, 10, 6], knee: 62, ankle: -20 }, L: { clavi: [4], arm: [62, 34, 0], elbow: 50, palm: 70, grip: 0.1, leg: [6, 10, 6], knee: 30, ankle: -30 } },
    { t: 0.5, hips: [0.01, -1.35, 0], tilt: [12, 4, 0], R: { arm: [62, 34, 0], elbow: 50, leg: [6, 10, 6], knee: 30, ankle: -30 }, L: { arm: [38, 62, 0], elbow: 40, leg: [38, 10, 6], knee: 62, ankle: -20 } },
  ],
  { loop: 1 }
);
/** Front crawl. One cycle is a stroke with each arm. */
export const CRAWL: Clip = clip(
  'crawl',
  NEUTRAL,
  [
    { t: 0, hips: [0, -1.06, -0.05], tilt: [76, 0, -14], spine: [4, 0, 0], chest: [-4, 0, 0], neck: [-18], head: [-26, 10, 0], R: { clavi: [16, 10], arm: [172, 6, 0], elbow: 8, palm: 60, grip: 0.05, leg: [12, 3, 0], knee: 8, ankle: -44 }, L: { clavi: [2, 0], arm: [20, 12, 0], elbow: 30, palm: 40, grip: 0.05, leg: [-10, 3, 0], knee: 14, ankle: -40 } },
    { t: 0.125, R: { leg: [-8, 3, 0], knee: 18 }, L: { leg: [14, 3, 0], knee: 6 } },
    { t: 0.25, tilt: [76, 0, 2], head: [-22, 0, 0], R: { clavi: [8, 6], arm: [96, 16, 0], elbow: 62, leg: [14, 3, 0], knee: 6 }, L: { clavi: [12, -10], arm: [-46, 58, 0], elbow: 88, leg: [-10, 3, 0], knee: 16 } },
    { t: 0.375, R: { leg: [-8, 3, 0], knee: 18 }, L: { leg: [14, 3, 0], knee: 6 } },
    { t: 0.5, tilt: [76, 0, 14], head: [-26, -10, 0], R: { clavi: [2, 0], arm: [20, 12, 0], elbow: 30, leg: [12, 3, 0], knee: 8 }, L: { clavi: [16, 10], arm: [172, 6, 0], elbow: 8, leg: [-10, 3, 0], knee: 14 } },
    { t: 0.625, R: { leg: [-10, 3, 0], knee: 16 }, L: { leg: [14, 3, 0], knee: 6 } },
    { t: 0.75, tilt: [76, 0, -2], head: [-22, 0, 0], R: { clavi: [12, -10], arm: [-46, 58, 0], elbow: 88, leg: [14, 3, 0], knee: 6 }, L: { clavi: [8, 6], arm: [96, 16, 0], elbow: 62, leg: [-8, 3, 0], knee: 18 } },
    { t: 0.875, R: { leg: [-8, 3, 0], knee: 16 }, L: { leg: [12, 3, 0], knee: 8 } },
  ],
  { loop: 1 }
);

// ---- Air
export const HOVER: Clip = clip(
  'jetpack',
  NEUTRAL,
  [
    { t: 0, hips: [0, 0, 0], tilt: [4, 0, 0], spine: [2], chest: [0], neck: [0], head: [0], ...both({ clavi: [2, 0], hand: [0.27, -0.13, 0.2], flare: 40, palm: 60, wrist: [0, 0], grip: 0.9 }) },
    { t: 0.01, R: { leg: [16, 6, 4], knee: 36, ankle: -26 }, L: { leg: [4, 6, 6], knee: 24, ankle: -30 } },
    { t: 0.9, hips: [0, 0.015, 0], R: { leg: [10, 6, 4], knee: 28, ankle: -30 }, L: { leg: [12, 6, 6], knee: 34, ankle: -26 } },
  ],
  { loop: 1.8 }
);
/** Leaning into the flight. */
export const JET: Row = pose({
  tilt: [38, 0, 0],
  spine: [6],
  chest: [-4],
  neck: [-16],
  head: [-22],
  ...both({ clavi: [2, 0], hand: [0.25, -0.18, 0.16], flare: 40, palm: 60, grip: 0.9 }),
});
export const TRAIL: Row = pose(
  { R: { leg: [-14, 5, 4], knee: 30, ankle: -40 }, L: { leg: [-4, 5, 6], knee: 18, ankle: -42 } },
  JET
);
export const CANOPY: Clip = clip(
  'parachute',
  NEUTRAL,
  [
    { t: 0, tilt: [-6, 0, 0], spine: [4], chest: [2], neck: [6], head: [10], R: { clavi: [18, 0], arm: [158, 18, 0], elbow: 38, palm: 20, grip: 1, leg: [22, 5, 4], knee: 26, ankle: -18 }, L: { clavi: [18, 0], arm: [156, 18, 0], elbow: 40, palm: 20, grip: 1, leg: [12, 5, 5], knee: 18, ankle: -20 } },
    { t: 1.1, tilt: [-10, 0, 0], R: { leg: [30, 5, 4], knee: 34 }, L: { leg: [20, 5, 5], knee: 26 } },
  ],
  { loop: 2.2 }
);

// ---- Hands
export const WAVE: Clip = clip(
  'wave',
  REST_RIGHT,
  [
    { t: 0, chest: [0, -4, -2], neck: [2], head: [-6, 0, 3], L: { clavi: [12, 0], arm: [36, 118, 0], elbow: 66, palm: -20, wrist: [-10, 14], grip: 0.05 } },
    { t: 0.2, L: { arm: [36, 124, 0], elbow: 38, wrist: [-10, -16] } },
  ],
  { loop: 0.4 }
);
export const HANDS_UP: Row = pose({
  hips: [0, -0.03, 0],
  chest: [-2],
  neck: [4],
  head: [2],
  ...both({ clavi: [10, -4], arm: [30, 92, 6], elbow: 96, palm: -30, wrist: [-8, 0], grip: 0.05 }),
});
/** Hands behind the back, head down. */
export const CUFFED: Row = pose({
  hips: [0, -0.04, 0.01],
  tilt: [6],
  spine: [6],
  chest: [8],
  neck: [12],
  head: [14],
  R: { clavi: [0, -14], touch: [0.03, 0.9, -0.2], flare: 58, palm: -30, wrist: [20, 0], grip: 0.5 },
  L: { clavi: [0, -14], touch: [0.03, 0.92, -0.21], flare: 58, palm: -30, wrist: [20, 0], grip: 0.5 },
});

// ---- Weapons. The hands get their exact place from the weapon; this is the body behind it.
/** Sights up, left foot in front. */
export const AIM: Row = pose({
  hips: [0, -0.055, 0.01],
  tilt: [5, -18, 0],
  spine: [5, 6, 0],
  chest: [5, 8, 0],
  neck: [3, 2, 0],
  head: [2, 2, 0],
  R: { clavi: [4, 14], hand: [0.06, 0.2, 0.42], flare: 40, palm: 0, grip: 1, foot: [0.15, -0.14, 34], kneeOut: 8 },
  L: { clavi: [4, 18], hand: [-0.02, 0.17, 0.4], flare: 34, palm: 20, grip: 0.9, foot: [0.12, 0.16, 6], kneeOut: 6 },
});
/** A pistol at the side. */
export const CARRY: Row = pose({ R: { arm: [2, 12, 0], elbow: 26, palm: 6, wrist: [0, 0], grip: 1 } }, REST_RIGHT);
/** A long gun across the body. */
export const PORT: Row = pose(
  {
    chest: [4, 6, 0],
    neck: [2, -3, 0],
    head: [-2, -3, 0],
    R: { clavi: [2, 4], hand: [0.15, -0.09, 0.19], flare: 42, palm: 26, wrist: [0, 0], grip: 1 },
    L: { clavi: [2, 12], hand: [0.04, 0.02, 0.33], flare: 36, palm: 10, wrist: [0, 0], grip: 0.8 },
  },
  NEUTRAL
);
export const RELOAD: Clip = clip('reload', AIM, [
  { t: 0, head: [14, 0, 0], neck: [10, 0, 0], R: { hand: [0.06, 0.02, 0.3] }, L: { hand: [0.02, -0.04, 0.26] } },
  { t: 0.28, L: { hand: [0.12, -0.26, 0.1], flare: 30, grip: 0.4 } },
  { t: 0.55, L: { hand: [0.02, -0.08, 0.27], flare: 34, grip: 0.9 } },
  { t: 0.64, L: { hand: [0.02, -0.02, 0.28] }, R: { hand: [0.06, 0.04, 0.3] } },
  { t: 0.8, L: { hand: [-0.02, 0.09, 0.27], flare: 50 }, head: [8, 0, 0], neck: [6, 0, 0] },
  { t: 1, neck: [3, 2, 0], head: [2, 2, 0], R: { hand: [0.06, 0.2, 0.42] }, L: { hand: [-0.02, 0.17, 0.4], flare: 34 } },
]);
export const SPRAY: Clip = clip(
  'spray',
  NEUTRAL,
  [
    { t: 0, chest: [4, 8, 0], head: [-2, -4, 0], R: { clavi: [6, 18], aim: [0.3, 1.62, 0.52], flare: 50, palm: 10, grip: 0.8 }, L: { clavi: [0], arm: [8, 12, 0], elbow: 30 } },
    { t: 0.5, chest: [4, 14, 0], R: { aim: [-0.16, 1.5, 0.56] } },
    { t: 1, chest: [6, 10, 0], R: { aim: [-0.02, 1.28, 0.56] } },
    { t: 1.5, chest: [6, 4, 0], R: { aim: [0.32, 1.36, 0.5] } },
  ],
  { loop: 2 }
);
