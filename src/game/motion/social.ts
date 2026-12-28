import { clip, type Clip } from './clip';
import { NEUTRAL, pose, REST_LEFT, REST_RIGHT } from './poses';
import type { Key } from './clip';
import type { LimbLook, Row } from './sheet';

// What people do with each other, and how they get back on their feet.

const both = (l: LimbLook) => ({ R: l, L: { ...l } });

// ---- Getting up. The spot where the feet will stand is the origin.
export const RISE_BACK: Clip = clip('up from the back', NEUTRAL, [
  { t: 0, hips: [0, -0.785, -0.4], tilt: [-88, 0, 0], spine: [2], chest: [2], neck: [2], head: [0], R: { arm: [8, 34, 0], elbow: 14, palm: 60, grip: 0.4, leg: [4, 7, 6], knee: 8, ankle: -24 }, L: { arm: [8, 36, 0], elbow: 14, palm: 60, grip: 0.4, leg: [6, 7, 6], knee: 12, ankle: -24 } },
  { t: 0.24, hips: [0, -0.78, -0.39], tilt: [-78, 0, 0], spine: [16], chest: [18], neck: [20], head: [14], R: { clavi: [4, -8], touch: [0.34, 0.08, -0.62], flare: 60, palm: 0, wrist: [-60, 0], grip: 0.1, leg: [46, 8, 6], knee: 78, ankle: -4 }, L: { arm: [34, 22, 0], elbow: 40, leg: [24, 8, 6], knee: 40, ankle: -10 } },
  { t: 0.48, hips: [0, -0.765, -0.36], tilt: [-34, 0, -4], spine: [20], chest: [16], neck: [8], head: [4], R: { clavi: [6, -10], touch: [0.33, 0.07, -0.56], flare: 60, wrist: [-66, 0], grip: 0.05, foot: [0.13, -0.02, 10], kneeOut: 14 }, L: { arm: [62, 16, 0], elbow: 30, grip: 0.4, foot: [0.13, 0.05, 10], kneeOut: 14 } },
  { t: 0.7, hips: [0, -0.56, -0.2], tilt: [30, 0, -3], spine: [18], chest: [12], neck: [-2], head: [-8], R: { touch: [0.3, 0.16, -0.38], flare: 50, wrist: [-50, 0], grip: 0.1, foot: [0.13, -0.02, 10], kneeOut: 14 }, L: { clavi: [4, 10], arm: [66, 14, 0], elbow: 24, foot: [0.13, 0.05, 10], kneeOut: 14 } },
  { t: 0.92, hips: [0, -0.27, -0.06], tilt: [32, 0, 0], spine: [14], chest: [10], neck: [-2], head: [-8], R: { arm: [20, 22, 0], elbow: 34, palm: 22, wrist: [6, 0], grip: 0.4, foot: [0.12, -0.02, 9], kneeOut: 8 }, L: { arm: [32, 18, 0], elbow: 40, foot: [0.12, 0.05, 12], kneeOut: 8 } },
  { t: 1.22, hips: [0, -0.02, 0], tilt: [3], spine: [1], chest: [3], neck: [3], head: [-3], R: { arm: [1, 9, 2], elbow: 17, foot: [0.105, -0.02, 9], kneeOut: 3 }, L: { arm: [1, 9, 2], elbow: 17, foot: [0.115, 0.035, 14], kneeOut: 3 } },
]);
export const RISE_FRONT: Clip = clip('up from the belly', NEUTRAL, [
  { t: 0, hips: [0, -0.785, -0.2], tilt: [88, 0, 0], spine: [-2], chest: [-2], neck: [-8], head: [-14], R: { clavi: [6, 0], arm: [128, 40, 0], elbow: 74, palm: 60, grip: 0.2, leg: [0, 7, 6], knee: 6, ankle: -50 }, L: { clavi: [6, 0], arm: [122, 44, 0], elbow: 70, palm: 60, grip: 0.2, leg: [2, 7, 6], knee: 10, ankle: -50 } },
  { t: 0.22, hips: [0, -0.775, -0.2], tilt: [84, 0, 0], spine: [-10], chest: [-10], neck: [-10], head: [-14], R: { clavi: [2, 4], touch: [0.26, 0.09, 0.24], flare: 62, palm: 70, wrist: [-72, 0], grip: 0.05 }, L: { clavi: [2, 4], touch: [0.26, 0.09, 0.24], flare: 62, palm: 70, wrist: [-72, 0], grip: 0.05 } },
  { t: 0.45, hips: [0, -0.62, -0.26], tilt: [60, 0, 0], spine: [-4], chest: [2], neck: [-10], head: [-10], R: { touch: [0.24, 0.09, 0.26], leg: [58, 10, 6], knee: 96, ankle: 10 }, L: { touch: [0.24, 0.09, 0.26], leg: [6, 8, 6], knee: 62, ankle: -40 } },
  { t: 0.68, hips: [0, -0.5, -0.2], tilt: [46, 0, 0], spine: [10], chest: [8], neck: [-8], head: [-8], R: { touch: [0.2, 0.12, 0.22], wrist: [-50, 0], foot: [0.12, 0.05, 8], kneeOut: 8 }, L: { touch: [0.24, 0.1, 0.24], foot: [0.12, -0.52, 4, 0, 58], kneeOut: 6 } },
  { t: 0.92, hips: [0, -0.26, -0.08], tilt: [34, 0, 0], spine: [14], chest: [10], neck: [-4], head: [-8], R: { touch: [0.13, 0.56, 0.2], flare: 30, wrist: [-20, 0], palm: 60, grip: 0.3, foot: [0.115, 0.03, 9], kneeOut: 6 }, L: { arm: [16, 24, 0], elbow: 40, palm: 24, wrist: [6, 0], grip: 0.4, foot: [0.115, -0.22, 8, 0.05, 30], kneeOut: 4 } },
  { t: 1.22, hips: [0, -0.02, 0], tilt: [3], spine: [1], chest: [3], neck: [3], head: [-3], R: { arm: [1, 9, 2], elbow: 17, palm: 22, wrist: [8, 0], grip: 0.36, foot: [0.105, -0.02, 9], kneeOut: 3 }, L: { arm: [1, 9, 2], elbow: 17, foot: [0.115, 0.035, 14], kneeOut: 3 } },
]);

// ---- Talk. Short phrases for hands and head; people string them together at random.
const say = (name: string, keys: Key[]) => clip(name, REST_LEFT, [{ t: 0 }, ...keys]);
const low: Partial<Key> = {
  chest: [3, 2, 2.5],
  neck: [3, 0, -1],
  head: [-3, -1, -1.5],
  R: { clavi: [1], arm: [5, 8, 3], elbow: 20, palm: 16, wrist: [8, 0], grip: 0.36 },
  L: { clavi: [-1.5], arm: [-3, 10, -4], elbow: 14, palm: 26, wrist: [8, 0], grip: 0.36 },
};
export const PHRASES: Clip[] = [
  say('explain', [
    { t: 0.28, R: { hand: [0.18, -0.12, 0.27], flare: 18, palm: -46, wrist: [4, 0], grip: 0.15 }, L: { hand: [0.18, -0.13, 0.26], flare: 18, palm: -46, wrist: [4, 0], grip: 0.15 }, chest: [5, 0, 0], head: [2, -4, 2] },
    { t: 0.5, R: { hand: [0.2, -0.07, 0.32] }, L: { hand: [0.2, -0.08, 0.31] }, head: [-5, -2, 0] },
    { t: 0.74, R: { hand: [0.19, -0.13, 0.29] }, L: { hand: [0.19, -0.14, 0.28] }, head: [3, 3, -2] },
    { t: 1.0, R: { hand: [0.23, -0.06, 0.31] }, L: { hand: [0.22, -0.08, 0.3] }, head: [-4, 5, 0] },
    { t: 1.5, ...low },
  ]),
  say('point', [
    { t: 0.3, R: { clavi: [6, 10], aim: [0.46, 1.36, 0.36], flare: 56, palm: 40, wrist: [0, 0], grip: 0.75 }, chest: [2, -12, 0], neck: [2, -14, 0], head: [-3, -22, 0] },
    { t: 0.62, R: { aim: [0.5, 1.4, 0.38] }, head: [-4, -26, 0] },
    { t: 0.95, R: { aim: [0.45, 1.33, 0.36] }, neck: [2, 0, 0], head: [-2, 4, 0] },
    { t: 1.45, ...low },
  ]),
  say('shrug', [
    { t: 0.26, R: { clavi: [18, 4], hand: [0.24, -0.1, 0.2], flare: 30, palm: -70, wrist: [-14, 0], grip: 0.05 }, L: { clavi: [18, 4], hand: [0.24, -0.1, 0.2], flare: 30, palm: -70, wrist: [-14, 0], grip: 0.05 }, head: [0, 0, 11], neck: [2, 0, 4], chest: [0, 0, 0] },
    { t: 0.72, R: { clavi: [16, 4], hand: [0.25, -0.09, 0.2] }, L: { clavi: [16, 4], hand: [0.25, -0.09, 0.2] }, head: [2, 4, 9] },
    { t: 1.2, ...low },
  ]),
  say('insist', [
    { t: 0.24, R: { hand: [0.1, 0.05, 0.27], flare: 22, palm: 0, wrist: [0, 0], grip: 0.2 }, chest: [4, 4, 0], head: [-4, 2, 0] },
    { t: 0.38, R: { hand: [0.08, -0.08, 0.34] }, chest: [8, 6, 0], head: [6, 2, 0] },
    { t: 0.6, R: { hand: [0.12, 0.05, 0.28] }, chest: [4, 4, 0], head: [-4, -2, 0] },
    { t: 0.74, R: { hand: [0.1, -0.08, 0.35] }, chest: [8, 6, 0], head: [7, -2, 0] },
    { t: 0.98, R: { hand: [0.16, 0.0, 0.28], palm: -40 }, head: [-3, 0, 0] },
    { t: 1.45, ...low },
  ]),
  say('laugh', [
    { t: 0.22, spine: [-4, 1, 4], chest: [-6, 2, 2], neck: [-6], head: [-16, 0, 4], R: { clavi: [8], arm: [14, 12, 0], elbow: 40 }, L: { clavi: [8], hand: [0.02, -0.12, 0.17], flare: 40, palm: 20, grip: 0.2 } },
    { t: 0.36, chest: [0, 2, 2], head: [-10, 2, 4], R: { clavi: [3] }, L: { clavi: [3] } },
    { t: 0.5, chest: [-6, 2, 2], head: [-16, 2, 4], R: { clavi: [8] }, L: { clavi: [8] } },
    { t: 0.64, chest: [2, 2, 2], head: [-6, 0, 2], R: { clavi: [3] }, L: { clavi: [3] } },
    { t: 0.8, chest: [8, 2, 2], neck: [6], head: [10, 0, 0], R: { clavi: [7] }, L: { clavi: [7] } },
    { t: 1.4, ...low },
  ]),
  say('heart', [
    { t: 0.3, R: { hand: [0.0, 0.04, 0.17], flare: 40, palm: 40, wrist: [14, 0], grip: 0.1 }, head: [4, 2, 4], chest: [2, 4, 0] },
    { t: 0.55, R: { hand: [0.02, 0.02, 0.19] }, head: [8, 0, 3] },
    { t: 0.8, R: { hand: [0.0, 0.04, 0.17] }, head: [0, 0, 2] },
    { t: 1.35, ...low },
  ]),
];
/** What the other one does meanwhile. */
export const LISTEN: Clip[] = [
  clip('nod', REST_RIGHT, [{ t: 0 }, { t: 0.16, head: [8, 2, 1.5], neck: [6, 1, 1] }, { t: 0.32, head: [-4, 2, 1.5] }, { t: 0.48, head: [7, 2, 1.5], neck: [5, 1, 1] }, { t: 0.8, head: [-3, 2, 1.5], neck: [3, 1, 1] }]),
  clip('think', REST_RIGHT, [
    { t: 0 },
    { t: 0.4, R: { clavi: [4, 10], face: [0.03, -0.17, 0.13], flare: 26, palm: 20, wrist: [10, 0], grip: 0.6 }, L: { clavi: [2, 12], hand: [-0.06, -0.09, 0.2], flare: 40, palm: 60, grip: 0.4 }, head: [2, 4, 6], neck: [5, 2, 2] },
    { t: 1.5, head: [6, 2, 5] },
    { t: 1.8, head: [0, 4, 6] },
    { t: 2.5, head: [-3, 2, 1.5], neck: [3, 1, 1], R: { clavi: [-1.5], arm: [-3, 10, -4], elbow: 15, palm: 26, wrist: [8, 0], grip: 0.36 }, L: { clavi: [1], arm: [6, 8, 4], elbow: 21, palm: 14 } },
  ]),
  clip('tilt', REST_RIGHT, [{ t: 0 }, { t: 0.3, head: [-2, 6, 9], neck: [3, 3, 4] }, { t: 1.4, head: [0, 6, 8], neck: [3, 3, 4] }, { t: 1.8, head: [-3, 2, 1.5], neck: [3, 1, 1] }]),
];
/** A friend sees you after a long time. */
export const CHEER: Clip = clip(
  'cheer',
  NEUTRAL,
  [
    { t: 0, hips: [0, -0.07, -0.01], tilt: [8, 0, 0], spine: [2], chest: [-2], neck: [0], head: [-4], R: { clavi: [12, 4], arm: [120, 44, 0], elbow: 70, grip: 0.5 }, L: { clavi: [12, 4], arm: [116, 44, 0], elbow: 74, grip: 0.5 } },
    { t: 0.2, hips: [0, 0.0, 0.01], tilt: [0, 4, 0], spine: [-4], chest: [-8], head: [-8, 0, 3], R: { clavi: [18, 0], arm: [156, 34, 0], elbow: 34, grip: 0.9 }, L: { clavi: [18, 0], arm: [152, 34, 0], elbow: 38, grip: 0.9 } },
    { t: 0.42, hips: [0, -0.065, -0.01], tilt: [8, 0, 0], spine: [2], chest: [-2], head: [-3, 0, -2], R: { clavi: [12, 4], arm: [118, 50, 0], elbow: 74, grip: 0.6 }, L: { clavi: [12, 4], arm: [122, 40, 0], elbow: 68, grip: 0.6 } },
    { t: 0.62, hips: [0, 0.0, 0.01], tilt: [0, -4, 0], spine: [-4], chest: [-8], head: [-8, 0, -3], R: { clavi: [18, 0], arm: [150, 36, 0], elbow: 40, grip: 0.9 }, L: { clavi: [18, 0], arm: [158, 34, 0], elbow: 32, grip: 0.9 } },
  ],
  { loop: 0.84 }
);

// ---- Fear
/** Down on the haunches with the arms over the head. */
export const COWER: Row = pose({
  hips: [0, -0.46, -0.08],
  tilt: [38, 0, 0],
  spine: [26],
  chest: [18],
  neck: [14],
  head: [16],
  R: { clavi: [12, 14], face: [0.1, 0.05, -0.05], flare: 40, palm: 30, wrist: [30, 0], grip: 0.3, foot: [0.13, -0.08, 10], kneeOut: 12 },
  L: { clavi: [12, 14], face: [0.1, 0.07, -0.02], flare: 40, palm: 30, wrist: [30, 0], grip: 0.3, foot: [0.14, 0.12, 12], kneeOut: 12 },
});
/** The first fright: shoulders up, knees soft, hands before the face. */
export const DUCK: Row = pose({
  hips: [0, -0.17, -0.04],
  tilt: [16, 0, 0],
  spine: [14],
  chest: [10],
  neck: [10],
  head: [10],
  R: { clavi: [16, 10], hand: [0.12, 0.26, 0.2], flare: 50, palm: 60, wrist: [-24, 0], grip: 0.15 },
  L: { clavi: [16, 10], hand: [0.12, 0.28, 0.16], flare: 50, palm: 60, wrist: [-24, 0], grip: 0.15 },
});
/** Running for one's life with the hands over the head. */
export const PROTECT: Row = pose({
  chest: [10],
  neck: [10],
  head: [8],
  ...both({ clavi: [14, 8], face: [0.12, 0.1, -0.02], flare: 62, palm: 30, wrist: [26, 0], grip: 0.3 }),
});

// ---- Work
/** An officer takes hold of somebody. */
export const GRAB: Row = pose({
  hips: [0, -0.07, 0.04],
  tilt: [12, -8, 0],
  spine: [8, 2, 0],
  chest: [6, 4, 0],
  neck: [-2, 1, 0],
  head: [-2, 1, 0],
  R: { clavi: [4, 16], hand: [0.09, -0.06, 0.4], flare: 38, palm: 40, wrist: [10, 0], grip: 0.75, foot: [0.13, -0.16, 24], kneeOut: 6 },
  L: { clavi: [4, 18], hand: [0.12, 0.04, 0.41], flare: 38, palm: 50, wrist: [10, 0], grip: 0.75, foot: [0.12, 0.18, 6], kneeOut: 6 },
});
/** Speaking into the radio on the shoulder. */
export const RADIO: Row = pose(
  { neck: [6, 8, -4], head: [6, 14, -8], L: { clavi: [4, 6], hand: [0.07, 0.17, 0.15], flare: 36, palm: 30, wrist: [20, 0], grip: 0.6 } },
  REST_RIGHT
);
/** Hands on the belt, legs apart. */
export const POST: Row = pose({
  hips: [0, -0.03, 0],
  chest: [0],
  R: { clavi: [0, -2], hand: [0.17, -0.23, 0.12], flare: 74, palm: 10, wrist: [24, 0], grip: 0.6, foot: [0.17, 0, 14] },
  L: { clavi: [0, -2], hand: [0.17, -0.23, 0.12], flare: 74, palm: 10, wrist: [24, 0], grip: 0.6, foot: [0.17, 0.02, 14] },
});

// ---- Ways to carry the arms while walking. Arms only.
export const POCKETS: Row = pose({
  ...both({ clavi: [3, 4], hand: [0.205, -0.3, 0.07], flare: 66, palm: 6, wrist: [8, 0], grip: 0.5 }),
});
export const STRAP: Row = pose({ R: { clavi: [2, 6], hand: [0.135, 0.06, 0.155], flare: 12, palm: 30, wrist: [12, 0], grip: 0.9 } });
