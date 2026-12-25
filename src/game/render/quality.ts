// Graphics tiers and the frame budget they have to fit in.
export type Level = 'low' | 'medium' | 'high';
export type Choice = Level | 'auto';
export interface Tier {
  /** Multisampling of the scene buffer. */
  samples: number;
  /** Shadow map edge in texels, 0 turns shadows off. */
  shadow: number;
  /** Half the side of the shadowed square around the player, in metres. */
  shadowReach: number;
  /** Ambient occlusion taps per pixel, 0 turns it off. */
  ao: number;
  bloom: boolean;
  shafts: boolean;
  grass: number;
  /** How far whole blocks, building details and leafy trees are drawn, in metres. */
  range: number;
  detail: number;
  leaves: number;
  pixelRatio: number;
}
export const TIERS: Record<Level, Tier> = {
  low: {
    samples: 0,
    shadow: 0,
    shadowReach: 0,
    ao: 0,
    bloom: false,
    shafts: false,
    grass: 0,
    range: 530,
    detail: 110,
    leaves: 45,
    pixelRatio: 1,
  },
  medium: {
    samples: 2,
    shadow: 2048,
    shadowReach: 64,
    ao: 7,
    bloom: true,
    shafts: false,
    grass: 5000,
    range: 560,
    detail: 180,
    leaves: 90,
    pixelRatio: 1.25,
  },
  high: {
    samples: 4,
    shadow: 4096,
    shadowReach: 96,
    ao: 12,
    bloom: true,
    shafts: true,
    grass: 14000,
    range: 700,
    detail: 280,
    leaves: 150,
    pixelRatio: 1.75,
  },
};
/** 60 frames a second leave 16.7 ms. The dev overlay turns red past these counts. */
export const BUDGET = { frameMs: 16.7, drawCalls: 700, triangles: 1_500_000 } as const;

const KEY = 'taraz-graphics';
const isChoice = (v: unknown): v is Choice => v === 'auto' || v === 'low' || v === 'medium' || v === 'high';
/** `?gfx=high` wins over the saved choice, which is handy for tests and screenshots. */
export function readChoice(query: string, saved: string | null): Choice {
  const asked = new URLSearchParams(query).get('gfx');
  return isChoice(asked) ? asked : isChoice(saved) ? saved : 'auto';
}
export function resolveLevel(choice: Choice, gpu: string, software: boolean, touch: boolean): Level {
  if (choice !== 'auto') return choice;
  if (software) return 'low';
  // Shared-memory GPUs run out of bandwidth long before they run out of arithmetic.
  if (touch || /Mali|Adreno|PowerVR|Intel(?!.*Arc)|Radeon(\(TM\))? (Vega|Graphics)/i.test(gpu)) return 'medium';
  return 'high';
}
export const lowerLevel = (level: Level): Level | null =>
  level === 'high' ? 'medium' : level === 'medium' ? 'low' : null;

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
