import type { NpcState } from '../types';
import { plain, type Style } from './gaits';
import { dice } from './idle';

// Who walks how. Decided by the name alone, so a passer-by keeps their walk and their habits when
// they come closer and change from a figure of the crowd to a full one.

const walk = (s: Partial<Style>): Style => ({ ...plain, ...s });
export const GAITS_OF_TARAZ: Style[] = [
  walk({}),
  walk({ arms: 1.25, stride: 1.07, slouch: -2, bounce: 1.1 }),
  walk({ arms: 0.6, stride: 0.86, slouch: 9, chin: -4, bounce: 0.75, width: 0.014, toes: 5 }),
  walk({ arms: 1.15, shoulders: 1.7, hips: 1.1, flare: 5, width: 0.014, toes: 5, slouch: -3 }),
  walk({ arms: 0.85, shoulders: 0.8, hips: 1.65, width: -0.03, toes: -3, stride: 0.95, flare: -1 }),
  walk({ arms: 0.8, shoulders: 0.9, slouch: 5, chin: 5, bounce: 1.25, elbows: 6 }),
  walk({ arms: 1.05, shoulders: 1.15, stride: 0.92, toes: 7, width: 0.022, slouch: 2 }),
];
const GRACEFUL = 4;
export const COP = walk({ arms: 0.95, shoulders: 1.05, width: 0.012, toes: 4, slouch: -3, flare: 5 }),
  THUG = walk({ arms: 1.1, shoulders: 1.75, hips: 1.1, flare: 7, width: 0.02, toes: 7, slouch: 3 }),
  FRIGHT = walk({ arms: 1.2, shoulders: 1.2, bounce: 1.15, slouch: 5, elbows: 8, flare: 6 });
/** Something the arms do on a calm walk. */
export type Habit = 'none' | 'pockets' | 'strap' | 'phone' | 'crossed';

type Who = Pick<NpcState, 'id' | 'appearance'> & Partial<Pick<NpcState, 'officer' | 'gang' | 'role'>>;
/** A few fixed random numbers for everybody. */
function traits(id: string) {
  let seed = 11;
  for (const c of id) seed = (seed * 37 + c.charCodeAt(0)) | 0;
  const roll = dice(seed);
  return { long: roll(), walk: roll(), habit: roll(), cover: roll() };
}
/** Number of the way somebody walks. */
export function walkOf(n: Who) {
  const t = traits(n.id),
    skirt = ['citizen_teal', 'citizen_burgundy', 'citizen_sand'].includes(n.appearance);
  return skirt && t.long < 0.7 ? GRACEFUL : Math.floor(t.walk * GAITS_OF_TARAZ.length);
}
export function habitOf(n: Who): Habit {
  if (n.officer || n.gang) return 'none';
  const h = traits(n.id).habit;
  if (n.role === 'friend') return h < 0.5 ? 'strap' : 'none';
  if (h < 0.14) return 'pockets';
  if (h < 0.24) return 'phone';
  if (h < 0.32) return 'strap';
  return h < 0.4 ? 'crossed' : 'none';
}
/** Some cover their head when they run for their life. */
export const runsCovered = (n: Who) => traits(n.id).cover < 0.4;
