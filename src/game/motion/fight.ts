import { clip, type Clip, type Key } from './clip';
import { pose } from './poses';
import type { Look, Row } from './sheet';

// Fighting. A blow starts in the feet and the hips, the shoulder follows, the fist comes last.
// Keys count from 0 (start) over 1 (contact) to 2 (back on guard). combat.ts decides how many
// seconds that takes, so the picture and the hit always agree.

/** Left foot and left hand in front, chin down. */
const guard: Look = {
  hips: [0, -0.08, -0.01],
  tilt: [6, -32, 0],
  spine: [6, 6, 0],
  chest: [8, 8, 0],
  neck: [1, 9, 0],
  head: [2, 9, 0],
  R: { clavi: [5, 8], hand: [0.055, 0.2, 0.2], flare: 24, palm: 42, wrist: [6, 0], grip: 1, foot: [0.15, -0.17, 40], kneeOut: 12 },
  L: { clavi: [5, 12], hand: [0.05, 0.22, 0.36], flare: 20, palm: 38, wrist: [4, 0], grip: 1, foot: [0.1, 0.19, 4], kneeOut: 6 },
};
export const FIGHT: Row = pose(guard);
/** Forearms closed in front of the face. */
export const COVER: Row = pose(
  {
    hips: [0, -0.12, -0.02],
    tilt: [10, -20, 0],
    spine: [12, 4, 0],
    chest: [13, 5, 0],
    neck: [8, 5, 0],
    head: [6, 5, 0],
    R: { clavi: [9, 14], hand: [0.075, 0.3, 0.2], flare: 14, palm: 34 },
    L: { clavi: [9, 16], hand: [0.07, 0.3, 0.24], flare: 14, palm: 34 },
  },
  FIGHT
);
const blow = (name: string, keys: Key[]) => clip(name, FIGHT, [{ t: 0 }, ...keys, { t: 2, ...guard }]);

export type Blow = 'jab' | 'cross' | 'hook' | 'kick' | 'lead' | 'body' | 'overhand' | 'palm' | 'low' | 'round' | 'knee' | 'shove';
export const BLOWS: Record<Blow, Clip> = {
  jab: blow('jab', [
    { t: 0.38, hips: [0, -0.085, -0.02], tilt: [6, -26, 0], chest: [8, 10, 0], L: { clavi: [4, 6], hand: [0.075, 0.18, 0.28], flare: 30 } },
    { t: 1, hips: [0.01, -0.095, 0.075], tilt: [9, -40, 0], spine: [6, -4, 0], chest: [6, -9, 2], neck: [2, 26, 0], head: [3, 26, 0], L: { clavi: [9, 24], aim: [0.02, 1.44, 0.84], flare: 58, palm: 96, wrist: [0, 0] }, R: { hand: [0.03, 0.21, 0.17], flare: 20 } },
    { t: 1.18, hips: [0.01, -0.092, 0.07], tilt: [9, -39, 0], L: { clavi: [9, 22], aim: [0.02, 1.44, 0.8], flare: 56, palm: 92 } },
  ]),
  cross: blow('cross', [
    { t: 0.36, hips: [-0.02, -0.095, -0.03], tilt: [6, -42, 0], chest: [8, 2, 0], neck: [2, 16, 0], head: [2, 16, 0], R: { clavi: [4, -4], hand: [0.085, 0.16, 0.14], flare: 34 } },
    { t: 1, hips: [0.03, -0.11, 0.1], tilt: [12, 20, 0], spine: [8, 10, 0], chest: [6, 16, -2], neck: [2, -22, 0], head: [2, -22, 0], R: { clavi: [10, 26], aim: [0.0, 1.43, 0.9], flare: 60, palm: 100, wrist: [0, 0], foot: [0.14, -0.15, 2, 0, 40] }, L: { clavi: [5, 0], hand: [0.05, 0.2, 0.17], flare: 26 } },
    { t: 1.2, hips: [0.03, -0.108, 0.095], tilt: [12, 19, 0], R: { aim: [0.0, 1.43, 0.87], palm: 96, foot: [0.14, -0.15, 4, 0, 36] } },
  ]),
  hook: blow('hook', [
    { t: 0.42, hips: [0.03, -0.12, -0.02], tilt: [8, 4, 3], spine: [8, 8, 0], chest: [8, 14, 3], neck: [2, -12, 0], head: [2, -12, 0], L: { clavi: [4, -8], aim: [0.42, 1.34, 0.22], flare: 66, palm: 30 }, R: { hand: [0.04, 0.21, 0.18] } },
    { t: 1, hips: [-0.02, -0.1, 0.05], tilt: [8, -56, -2], spine: [6, -10, 0], chest: [4, -14, -3], neck: [2, 36, 0], head: [2, 38, 0], L: { clavi: [12, 20], aim: [0.06, 1.46, 0.6], flare: 100, palm: 62, wrist: [0, 0], foot: [0.1, 0.17, -28, 0, 26] }, R: { hand: [0.03, 0.22, 0.17] } },
    { t: 1.3, hips: [-0.03, -0.095, 0.05], tilt: [8, -68, -3], chest: [4, -20, -3], neck: [2, 40, 0], head: [2, 42, 0], L: { clavi: [10, 18], aim: [-0.2, 1.43, 0.46], flare: 94 } },
  ]),
  lead: blow('lead', [
    { t: 1, hips: [0.01, -0.09, 0.055], tilt: [8, -40, 0], spine: [6, -4, 0], chest: [6, -10, 1], neck: [2, 27, 0], head: [3, 26, 0], L: { clavi: [8, 22], aim: [0.03, 1.45, 0.8], flare: 50, palm: 90, wrist: [0, 0] }, R: { hand: [0.025, 0.23, 0.16], flare: 16 } },
  ]),
  body: blow('body', [
    { t: 0.36, hips: [-0.03, -0.17, -0.02], tilt: [14, -44, 0], chest: [10, 0, 0], neck: [0, 18, 0], head: [0, 18, 0], R: { clavi: [0, -6], hand: [0.1, 0.05, 0.12], flare: 28 } },
    { t: 1, hips: [0.04, -0.2, 0.1], tilt: [22, 18, 3], spine: [12, 10, 3], chest: [8, 14, 0], neck: [-6, -20, 0], head: [-10, -20, 0], R: { clavi: [2, 24], aim: [0.02, 1.06, 0.88], flare: 40, palm: 88, wrist: [0, 0], foot: [0.14, -0.16, 0, 0, 38] }, L: { hand: [0.05, 0.24, 0.18], flare: 22 } },
    { t: 1.2, hips: [0.04, -0.195, 0.09], R: { aim: [0.02, 1.07, 0.84] } },
  ]),
  overhand: blow('overhand', [
    { t: 0.45, hips: [-0.03, -0.1, -0.05], tilt: [3, -50, -3], spine: [2, -6, -2], chest: [-2, -8, -4], neck: [4, 28, 0], head: [6, 28, 0], R: { clavi: [12, -10], aim: [0.3, 1.5, -0.1], flare: 88, palm: 30 }, L: { hand: [0.03, 0.2, 0.34] } },
    { t: 0.76, tilt: [8, -8, 0], chest: [4, 8, 0], R: { clavi: [18, 12], aim: [0.2, 1.7, 0.34], flare: 96, palm: 70 } },
    { t: 1, hips: [0.05, -0.15, 0.11], tilt: [20, 26, 6], spine: [12, 12, 4], chest: [10, 18, 4], neck: [-6, -26, 0], head: [-6, -26, 0], R: { clavi: [12, 28], aim: [0.0, 1.4, 0.82], flare: 86, palm: 110, wrist: [0, 0], foot: [0.14, -0.14, -4, 0, 46] }, L: { hand: [0.05, 0.19, 0.16] } },
    { t: 1.28, hips: [0.06, -0.19, 0.11], tilt: [26, 34, 7], chest: [12, 24, 4], R: { aim: [-0.2, 1.12, 0.66], flare: 70 } },
  ]),
  palm: blow('palm', [
    { t: 0.42, hips: [0, -0.12, -0.04], tilt: [5, -20, 0], chest: [6, 12, 0], L: { clavi: [2, -4], hand: [0.09, 0.09, 0.16], flare: 26, palm: 10, wrist: [-34, 0], grip: 0.12 }, R: { hand: [0.06, 0.06, 0.24], grip: 0.15, wrist: [-20, 0] } },
    { t: 1, hips: [0.01, -0.13, 0.08], tilt: [9, -42, 0], spine: [6, -5, 0], chest: [4, -10, 0], neck: [2, 27, 0], head: [2, 27, 0], L: { clavi: [8, 24], aim: [0.0, 1.32, 0.8], flare: 34, palm: 26, wrist: [-72, 0], grip: 0.05 }, R: { hand: [0.05, 0.06, 0.2], grip: 0.15, wrist: [-24, 0] } },
    { t: 1.25, L: { aim: [0.0, 1.32, 0.78], wrist: [-70, 0] } },
  ]),
  shove: blow('shove', [
    { t: 0.4, hips: [0, -0.1, -0.02], tilt: [14, -8, 0], spine: [8, 2, 0], chest: [6, 2, 0], neck: [0, 2, 0], head: [-4, 2, 0], R: { clavi: [4, -4], hand: [0.12, 0.09, 0.2], flare: 40, palm: 30, wrist: [-50, 0], grip: 0.1 }, L: { clavi: [4, -4], hand: [0.12, 0.09, 0.2], flare: 40, palm: 30, wrist: [-50, 0], grip: 0.1 } },
    { t: 1, hips: [0, -0.12, 0.08], tilt: [24, 0, 0], spine: [10, 0, 0], chest: [6, 0, 0], neck: [-6, 0, 0], head: [-14, 0, 0], R: { clavi: [6, 26], aim: [0.12, 1.28, 0.84], flare: 48, palm: 44, wrist: [-76, 0], grip: 0.05 }, L: { clavi: [6, 26], aim: [0.12, 1.28, 0.84], flare: 48, palm: 44, wrist: [-76, 0], grip: 0.05 } },
    { t: 1.35, hips: [0, -0.11, 0.07], tilt: [22, 0, 0], R: { aim: [0.13, 1.28, 0.8] }, L: { aim: [0.13, 1.28, 0.8] } },
  ]),
  kick: blow('kick', [
    { t: 0.5, hips: [0.07, -0.05, -0.02], tilt: [2, -4, 5], spine: [12, 0, -3], chest: [10, 0, 0], neck: [-2, 2, 0], head: [-2, 2, 0], R: { leg: [104, 6, 4], knee: 122, ankle: 12, clavi: [3, -4], arm: [-14, 26, 0], elbow: 70 }, L: { hand: [0.07, 0.19, 0.3], foot: [0.07, 0.05, 26] } },
    { t: 1, hips: [0.06, -0.02, 0.07], tilt: [-16, 14, 5], spine: [2, -4, -3], chest: [4, -8, 0], neck: [10, -2, 0], head: [8, -2, 0], R: { leg: [84, 4, 2], knee: 7, ankle: 18, arm: [-38, 28, 0], elbow: 44 }, L: { hand: [0.1, 0.17, 0.26], foot: [0.07, 0.05, 34, 0, 10] } },
    { t: 1.16, hips: [0.06, -0.02, 0.065], tilt: [-15, 13, 5], R: { leg: [83, 4, 2], knee: 10, arm: [-36, 28, 0] } },
    { t: 1.52, hips: [0.05, -0.05, 0.02], tilt: [2, -6, 3], spine: [8, 2, -2], chest: [8, 0, 0], neck: [2, 4, 0], head: [2, 4, 0], R: { leg: [74, 6, 6], knee: 96, ankle: 0, arm: [0, 24, 0], elbow: 80 } },
  ]),
  low: blow('low', [
    { t: 0.45, hips: [0.06, -0.08, -0.01], tilt: [6, -14, 2], spine: [6, 6, -2], chest: [6, 10, -2], R: { leg: [6, 24, 10], knee: 74, ankle: -20, arm: [10, 34, 0], elbow: 70 }, L: { foot: [0.07, 0.08, 40] } },
    { t: 1, hips: [0.07, -0.07, 0.05], tilt: [-4, 46, 12], spine: [4, -14, -4], chest: [4, -22, -2], neck: [4, -4, -2], head: [4, -4, -3], R: { leg: [46, 30, -22], knee: 14, ankle: -30, clavi: [2, -8], arm: [-46, 30, 0], elbow: 34 }, L: { hand: [0.05, 0.22, 0.26], foot: [0.07, 0.08, 62, 0, 14] } },
    { t: 1.3, hips: [0.06, -0.075, 0.05], tilt: [0, 58, 9], R: { leg: [40, 18, -20], knee: 34, arm: [-36, 30, 0] } },
    { t: 1.62, hips: [0.03, -0.08, 0], tilt: [5, -10, 2], spine: [6, 4, 0], chest: [8, 4, 0], neck: [1, 4, 0], head: [2, 4, 0], R: { leg: [10, 10, 14], knee: 50, ankle: 0, arm: [8, 26, 0], elbow: 80 } },
  ]),
  round: blow('round', [
    { t: 0.45, hips: [0.08, -0.06, -0.01], tilt: [4, 2, 10], spine: [6, 2, -4], chest: [6, 2, -4], neck: [2, -2, 0], head: [2, -2, 0], R: { leg: [58, 46, -8], knee: 112, ankle: -26, arm: [10, 40, 0], elbow: 70 }, L: { foot: [0.06, 0.06, 50, 0, 16] } },
    { t: 1, hips: [0.11, -0.01, 0.05], tilt: [-14, 62, 30], spine: [0, -18, -2], chest: [0, -26, -6], neck: [6, -8, -14], head: [6, -8, -14], R: { leg: [64, 52, -38], knee: 9, ankle: -34, clavi: [0, -10], arm: [-52, 42, 0], elbow: 26 }, L: { hand: [0.06, 0.2, 0.26], foot: [0.06, 0.06, 96, 0, 18] } },
    { t: 1.2, hips: [0.11, -0.01, 0.05], tilt: [-12, 74, 28], R: { leg: [60, 46, -38], knee: 16, arm: [-48, 40, 0] } },
    { t: 1.56, hips: [0.06, -0.06, 0.01], tilt: [3, 10, 10], spine: [6, -2, -3], chest: [6, -4, -3], neck: [2, -2, -2], head: [2, -2, -2], R: { leg: [48, 30, 0], knee: 92, ankle: -10, arm: [0, 32, 0], elbow: 70 } },
  ]),
  knee: blow('knee', [
    { t: 0.45, hips: [0.02, -0.1, 0.03], tilt: [12, -16, 0], spine: [8, 6, 0], chest: [6, 6, 0], R: { clavi: [8, 22], aim: [0.1, 1.44, 0.62], flare: 34, palm: 30, grip: 0.5, leg: [-10, 5, 8], knee: 40 }, L: { clavi: [8, 22], aim: [0.1, 1.44, 0.62], flare: 34, palm: 30, grip: 0.5 } },
    { t: 1, hips: [0.05, 0, 0.12], tilt: [-12, 14, 4], spine: [10, -4, -2], chest: [12, -6, 0], neck: [6, -2, 0], head: [6, -2, 0], R: { leg: [112, 0, 0], knee: 124, ankle: -24, clavi: [0, 0], hand: [0.13, -0.08, 0.25], flare: 40, grip: 0.9 }, L: { clavi: [0, 0], hand: [0.13, -0.08, 0.27], flare: 40, grip: 0.9, foot: [0.07, 0.1, 24, 0, 22] } },
    { t: 1.2, hips: [0.05, -0.01, 0.11], tilt: [-10, 13, 4], R: { leg: [106, 0, 0], knee: 122 } },
    { t: 1.6, hips: [0.03, -0.07, 0.03], tilt: [4, -18, 1], spine: [6, 4, 0], chest: [8, 6, 0], neck: [1, 4, 0], head: [2, 4, 0], R: { leg: [40, 6, 10], knee: 78, ankle: 0, hand: [0.07, 0.14, 0.2], flare: 28, grip: 1 }, L: { hand: [0.07, 0.16, 0.32], flare: 24, grip: 1 } },
  ]),
};

// ---- Being hit. Keys count from 0 (contact) to 1 (recovered). They bend the body away from the blow.
const hurt = (name: string, keys: Key[]) => clip(name, FIGHT, keys);
const arms: Look = {
  R: { clavi: [6, 4], arm: [34, 30, -10], elbow: 74, palm: 40, grip: 0.6 },
  L: { clavi: [6, 4], arm: [40, 30, -10], elbow: 70, palm: 40, grip: 0.6 },
};
export const HURT = {
  /** Straight to the face. */
  head: hurt('hit head', [
    { t: 0, ...arms, hips: [0, -0.05, -0.02], tilt: [-4, 0, 0], spine: [-8], chest: [-12], neck: [-16, 0, 0], head: [-26, 0, 0] },
    { t: 0.16, ...arms, hips: [0, -0.08, -0.07], tilt: [-8, 0, 0], spine: [-10], chest: [-14], neck: [-14, 4, 0], head: [-22, 6, 3] },
    { t: 0.5, hips: [0, -0.09, -0.05], tilt: [4, -6, 0], spine: [6], chest: [8], neck: [4, 2, 0], head: [6, 2, 0], R: { arm: [30, 26, -10], elbow: 92 }, L: { arm: [36, 26, -10], elbow: 88 } },
    { t: 1, hips: [0, -0.05, 0], tilt: [4, 0, 0], spine: [3], chest: [5], neck: [2], head: [0], R: { arm: [12, 16, 0], elbow: 50 }, L: { arm: [14, 16, 0], elbow: 50 } },
  ]),
  /** Hook or round kick from the figure's right: head and trunk spin to the left. Mirrored for the other side. */
  side: hurt('hit side', [
    { t: 0, ...arms, hips: [0.03, -0.05, 0], tilt: [0, 14, 5], spine: [0, 14, 5], chest: [2, 18, 6], neck: [4, 20, 12], head: [6, 26, 16] },
    { t: 0.18, ...arms, hips: [0.07, -0.09, -0.02], tilt: [4, 20, 8], spine: [6, 16, 6], chest: [8, 20, 6], neck: [8, 14, 10], head: [12, 18, 12], L: { arm: [20, 56, 0], elbow: 50 } },
    { t: 0.55, hips: [0.04, -0.09, -0.01], tilt: [8, 6, 2], spine: [8, 4, 1], chest: [8, 6, 1], neck: [4, 2, 2], head: [6, 2, 2], R: { arm: [26, 24, -10], elbow: 86 }, L: { arm: [20, 34, 0], elbow: 60 } },
    { t: 1, hips: [0, -0.05, 0], tilt: [4, 0, 0], spine: [3], chest: [5], neck: [2], head: [0], R: { arm: [12, 16, 0], elbow: 50 }, L: { arm: [14, 16, 0], elbow: 50 } },
  ]),
  /** To the stomach: the body folds. */
  belly: hurt('hit belly', [
    { t: 0, hips: [0, -0.08, -0.09], tilt: [22, 0, 0], spine: [20], chest: [14], neck: [-4], head: [-12], R: { clavi: [4, 14], hand: [0.03, -0.14, 0.2], flare: 40, palm: 10, grip: 0.4 }, L: { clavi: [4, 14], hand: [0.0, -0.1, 0.22], flare: 40, palm: 10, grip: 0.4 } },
    { t: 0.22, hips: [0, -0.15, -0.12], tilt: [32, 0, 0], spine: [28], chest: [18], neck: [4], head: [8] },
    { t: 0.62, hips: [0, -0.1, -0.06], tilt: [18, 0, 0], spine: [16], chest: [12], neck: [4], head: [0], R: { hand: [0.03, -0.12, 0.21] }, L: { hand: [0.03, -0.08, 0.24] } },
    { t: 1, hips: [0, -0.05, 0], tilt: [5, 0, 0], spine: [4], chest: [5], neck: [2], head: [0], R: { arm: [12, 16, 0], elbow: 50 }, L: { arm: [14, 16, 0], elbow: 50 } },
  ]),
  /** Low kick: the leg gives way. */
  leg: hurt('hit leg', [
    { t: 0, hips: [0.05, -0.12, 0], tilt: [12, -8, -8], spine: [8, 4, 6], chest: [4, 4, 6], neck: [2], head: [8], ...arms },
    { t: 0.25, hips: [0.07, -0.17, -0.02], tilt: [20, -10, -12], spine: [12, 4, 8], chest: [6, 4, 8], neck: [4], head: [10], R: { arm: [20, 24, 0], elbow: 34, grip: 0.4 }, L: { arm: [30, 52, 0], elbow: 50, grip: 0.4 } },
    { t: 0.65, hips: [0.03, -0.09, 0], tilt: [10, -4, -4], spine: [7, 2, 3], chest: [5, 2, 3], head: [4], R: { arm: [18, 20, 0], elbow: 50 }, L: { arm: [22, 30, 0], elbow: 56 } },
    { t: 1, hips: [0, -0.05, 0], tilt: [4, 0, 0], spine: [3], chest: [5], neck: [2], head: [0], R: { arm: [12, 16, 0], elbow: 50 }, L: { arm: [14, 16, 0], elbow: 50 } },
  ]),
  /** A bullet or a blow from behind: the back arches. */
  back: hurt('hit back', [
    { t: 0, hips: [0, -0.04, 0.06], tilt: [2, 0, 0], spine: [-14], chest: [-18], neck: [-12], head: [-20], R: { clavi: [4, -14], arm: [-30, 48, 10], elbow: 50, grip: 0.2 }, L: { clavi: [4, -14], arm: [-26, 50, 10], elbow: 54, grip: 0.2 } },
    { t: 0.24, hips: [0, -0.1, 0.09], tilt: [14, 0, 0], spine: [-6], chest: [-8], neck: [2], head: [0], R: { clavi: [2, 0], arm: [20, 40, 0], elbow: 50 }, L: { clavi: [2, 0], arm: [24, 42, 0], elbow: 50 } },
    { t: 1, hips: [0, -0.05, 0], tilt: [4, 0, 0], spine: [3], chest: [5], neck: [2], head: [0], R: { arm: [12, 16, 0], elbow: 50 }, L: { arm: [14, 16, 0], elbow: 50 } },
  ]),
  /** The blow lands on the forearms. */
  block: clip('blocked', COVER, [
    { t: 0, hips: [0, -0.15, -0.06], tilt: [6, -18, 0], spine: [16, 4, 0], chest: [16, 5, 0], head: [12, 5, 0], R: { hand: [0.07, 0.28, 0.13] }, L: { hand: [0.065, 0.28, 0.16] } },
    { t: 0.4, hips: [0, -0.14, -0.04], tilt: [9, -20, 0], spine: [13, 4, 0], chest: [14, 5, 0], R: { hand: [0.075, 0.3, 0.19] }, L: { hand: [0.07, 0.3, 0.23] } },
    { t: 1, hips: [0, -0.12, -0.02], tilt: [10, -20, 0], spine: [12, 4, 0], chest: [13, 5, 0], head: [6, 5, 0], R: { hand: [0.075, 0.3, 0.2] }, L: { hand: [0.07, 0.3, 0.24] } },
  ]),
} satisfies Record<string, Clip>;

/** Ducking away: 0 start, 1 end. Back, and under the punch to the figure's left and right. */
export const DODGE = {
  back: clip('lean back', FIGHT, [
    { t: 0 },
    { t: 0.25, hips: [0, -0.17, -0.1], tilt: [-10, -28, 0], spine: [-12, 6, 0], chest: [-12, 8, 0], neck: [10, 8, 0], head: [16, 8, 0], R: { hand: [0.06, 0.22, 0.19] }, L: { hand: [0.06, 0.24, 0.27] } },
    { t: 0.6, hips: [0, -0.14, -0.05], tilt: [2, -30, 0], spine: [2, 6, 0], chest: [4, 8, 0], neck: [3, 9, 0], head: [5, 9, 0] },
    { t: 1, ...guard },
  ]),
  left: clip('slip left', FIGHT, [
    { t: 0 },
    { t: 0.28, hips: [0.1, -0.24, 0.0], tilt: [18, -20, 14], spine: [14, 6, 10], chest: [10, 8, 8], neck: [-6, 6, -8], head: [-12, 6, -10], R: { hand: [0.05, 0.24, 0.19] }, L: { hand: [0.07, 0.24, 0.27] } },
    { t: 0.62, hips: [0.05, -0.16, 0], tilt: [10, -28, 6], spine: [8, 6, 4], chest: [8, 8, 3], neck: [0, 9, -3], head: [0, 9, -3] },
    { t: 1, ...guard },
  ]),
  right: clip('slip right', FIGHT, [
    { t: 0 },
    { t: 0.28, hips: [-0.1, -0.24, -0.01], tilt: [18, -40, -13], spine: [14, 4, -10], chest: [10, 6, -9], neck: [-6, 14, 8], head: [-12, 14, 10], R: { hand: [0.06, 0.24, 0.2] }, L: { hand: [0.05, 0.24, 0.29] } },
    { t: 0.62, hips: [-0.05, -0.16, 0], tilt: [10, -35, -6], spine: [8, 6, -4], chest: [8, 8, -3], neck: [0, 10, 3], head: [0, 10, 3] },
    { t: 1, ...guard },
  ]),
};
