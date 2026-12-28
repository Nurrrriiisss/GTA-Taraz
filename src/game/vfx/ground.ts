import { pavedAt } from '../render/land';
import { groundAt, type Ground } from '../terrain';
import { isPointInTalasRiver } from '../tarazMapData';
import { WATER_LEVEL } from '../render/river';
import { EARTH, SNOW, STONE, TIMBER, TURF } from './looks';

// What lies under a place, as the effects see it: the ground of the city, plus the river.
export type Floor = Ground | 'water';
const under = { y: 0, kind: 'soil' as Floor, hard: false };
/** Height and material of the ground or the water. The result is reused by the next call. */
export function floorAt(x: number, z: number): Readonly<typeof under> {
  if (isPointInTalasRiver(x, z, -0.23)) {
    under.y = WATER_LEVEL;
    under.kind = 'water';
    under.hard = false;
    return under;
  }
  const g = groundAt(x, z);
  under.y = g.y;
  // Yards between tall houses are paved, though nothing in the map data says so.
  under.kind = g.kind === 'soil' && pavedAt(x, z) ? 'stone' : g.kind;
  under.hard = under.kind !== 'grass' && under.kind !== 'soil';
  return under;
}
/** Colour of the dust of a ground. */
export const dustOf = (kind: Floor, snow = 0) =>
  snow > 0.4 && kind !== 'floor' ? SNOW : kind === 'soil' ? EARTH : kind === 'grass' ? TURF : kind === 'metal' ? TIMBER : STONE;
