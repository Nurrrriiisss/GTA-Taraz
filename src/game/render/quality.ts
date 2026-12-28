// Graphics tiers and the frame budget they have to fit in.
import type { CarQuality } from '../cars/fleetView';
import { isBuiltIn } from './card';
export type Level = 'low' | 'medium' | 'high' | 'ultra';
export type Choice = Level | 'auto';
export interface Tier {
  /** Multisampling of the scene buffer. Without it edges can be smoothed in the last pass. */
  samples: number;
  smooth: boolean;
  /** 64-bit colour. The others store light in 32 bits, which halves the memory traffic. */
  wide: boolean;
  /** Edge of the detail maps in texels, and size of the sheets with smoke and fire. */
  detailMap: number;
  sheet: 0.5 | 1;
  /** Shadow map around the player: edge in texels (0 is off) and half its side in metres. */
  shadow: number;
  shadowReach: number;
  /** Edges that widen with the distance to the caster. */
  soft: boolean;
  /** Shadows of houses and trees further out, redrawn only when something moved. */
  farShadow: number;
  farReach: number;
  /** Ambient occlusion taps per pixel, 0 turns it off. */
  ao: number;
  bloom: boolean;
  /** Steps through the volumetric fog, 0 turns it off. */
  fog: number;
  /** Size of the planar reflection relative to the picture, 0 turns it off. */
  mirror: number;
  /** Streets reflect the city in the rain, not only the river. */
  wetMirror: boolean;
  grass: number;
  /** Passers-by drawn as full figures, and how close they have to be in metres. */
  people: { most: number; reach: number };
  /** Up to where cars are drawn in full and in the middle model, where they end, and how many can be bent. */
  cars: CarQuality;
  /** Full detail, then the simplified city up to the haze, in metres. */
  range: number;
  horizon: number;
  /** How far balconies and chimneys, and trees made of leaves are drawn, each for itself, in metres. */
  detail: number;
  leaves: number;
  /** Limits of the picture: device pixels per CSS pixel and millions of pixels shaded. */
  pixelRatio: number;
  megapixels: number;
}
export const TIERS: Record<Level, Tier> = {
  low: {
    samples: 0,
    smooth: false,
    wide: false,
    detailMap: 256,
    sheet: 0.5,
    shadow: 0,
    shadowReach: 0,
    soft: false,
    farShadow: 0,
    farReach: 0,
    ao: 0,
    bloom: false,
    fog: 0,
    mirror: 0,
    wetMirror: false,
    grass: 0,
    people: { most: 6, reach: 11 },
    cars: { full: 24, middle: 75, end: 260, fine: 4, plain: 8 },
    range: 230,
    horizon: 1100,
    detail: 130,
    leaves: 90,
    pixelRatio: 1,
    megapixels: 1.25,
  },
  medium: {
    samples: 0,
    smooth: true,
    wide: false,
    detailMap: 512,
    sheet: 0.5,
    shadow: 1536,
    shadowReach: 40,
    soft: false,
    farShadow: 1024,
    farReach: 190,
    ao: 6,
    bloom: true,
    fog: 7,
    mirror: 0.34,
    wetMirror: false,
    grass: 5000,
    people: { most: 10, reach: 17 },
    cars: { full: 34, middle: 100, end: 310, fine: 6, plain: 14 },
    range: 300,
    horizon: 1600,
    detail: 220,
    leaves: 160,
    pixelRatio: 1.5,
    megapixels: 1.75,
  },
  high: {
    samples: 4,
    smooth: true,
    wide: true,
    detailMap: 1024,
    sheet: 1,
    shadow: 2048,
    shadowReach: 48,
    soft: true,
    farShadow: 2048,
    farReach: 240,
    ao: 11,
    bloom: true,
    fog: 14,
    mirror: 0.5,
    wetMirror: true,
    grass: 14000,
    people: { most: 14, reach: 24 },
    cars: { full: 48, middle: 140, end: 340, fine: 10, plain: 20 },
    range: 400,
    horizon: 2400,
    detail: 340,
    leaves: 260,
    pixelRatio: 2,
    megapixels: 3.7,
  },
  // For strong graphics cards. It is only ever chosen by hand.
  ultra: {
    samples: 4,
    smooth: true,
    wide: true,
    detailMap: 1024,
    sheet: 1,
    shadow: 3072,
    shadowReach: 56,
    soft: true,
    farShadow: 2048,
    farReach: 260,
    ao: 16,
    bloom: true,
    fog: 20,
    mirror: 0.66,
    wetMirror: true,
    grass: 20000,
    people: { most: 18, reach: 30 },
    cars: { full: 75, middle: 210, end: 420, fine: 12, plain: 24 },
    range: 480,
    horizon: 2800,
    detail: 480,
    leaves: 360,
    pixelRatio: 2,
    megapixels: 6.2,
  },
};
/** 60 frames a second leave 16.7 ms. The dev overlay turns red past these counts. */
export const BUDGET = { frameMs: 16.7, drawCalls: 700, triangles: 1_500_000 } as const;

const KEY = 'taraz-graphics';
export const ORDER: Level[] = ['low', 'medium', 'high', 'ultra'];
const isChoice = (v: unknown): v is Choice => v === 'auto' || ORDER.includes(v as Level);
/** `?gfx=high` wins over the saved choice, which is handy for tests and screenshots. */
export function readChoice(query: string, saved: string | null): Choice {
  const asked = new URLSearchParams(query).get('gfx');
  return isChoice(asked) ? asked : isChoice(saved) ? saved : 'auto';
}
export function resolveLevel(choice: Choice, gpu: string, software: boolean, touch: boolean): Level {
  if (choice !== 'auto') return choice;
  if (software) return 'low';
  // Shared-memory GPUs run out of bandwidth long before they run out of arithmetic.
  if (touch || /Mali|Adreno|PowerVR/i.test(gpu) || isBuiltIn(gpu)) return 'medium';
  return 'high';
}
export const lowerLevel = (level: Level): Level | null => ORDER[ORDER.indexOf(level) - 1] ?? null;

export function loadChoice(): Choice {
  try {
    return readChoice(location.search, localStorage.getItem(KEY));
  } catch {
    return 'auto';
  }
}
export function saveChoice(choice: Choice) {
  try {
    localStorage.setItem(KEY, choice);
  } catch {
    // Private windows may refuse storage. The choice then lasts until the tab closes.
  }
}

const LOST = 'taraz_card_lost_at';
/** The level at which the browser lost the graphics card, for as long as this tab lives. */
export function lossAt(): Level | null {
  try {
    const level = sessionStorage.getItem(LOST) as Level | null;
    return level && ORDER.includes(level) ? level : null;
  } catch {
    return null;
  }
}
export function rememberLoss(level: Level | null) {
  try {
    if (level) sessionStorage.setItem(LOST, level);
    else sessionStorage.removeItem(LOST);
  } catch {
    // Without storage the game starts with the usual level again.
  }
}
/** What was too much once is not tried again: the level below it, or less if less was asked for. */
export function safeLevel(level: Level, lost: Level | null): Level {
  if (!lost || ORDER.indexOf(level) < ORDER.indexOf(lost)) return level;
  return lowerLevel(lost) ?? 'low';
}
