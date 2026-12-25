// Territories, shops, property and tag walls. Every spot is snapped to a real kerb
// and checked against the finished city, so nothing ends up inside a wall.
import { streetAccess } from './navigation';
import { BUSINESSES } from './places';
import { collisionIndex } from './spatial';
import {
  buildCollisionAABBs,
  CITY_GUIDE,
  doAABBsOverlap,
  isPointInTalasRiver,
  TARAZ_BUILDINGS,
  worldToLatLng,
} from './tarazMapData';

export type CrewId = 'talas' | 'cobra' | 'wolf';
/** Invented crews. Any likeness to real groups is accidental. */
export const CREWS: Record<CrewId, { name: string; color: string; hex: number }> = {
  talas: { name: 'Talas Brothers', color: '#3fae5a', hex: 0x2f8f4a },
  cobra: { name: 'Bazaar Cobras', color: '#a262d6', hex: 0x7a3fae },
  wolf: { name: 'Steppe Wolves', color: '#e0a92e', hex: 0xd09a22 },
};
export interface Zone {
  id: string;
  name: string;
  box: [x0: number, z0: number, x1: number, z1: number];
  owner: CrewId;
}
export const ZONES: Zone[] = [
  { id: 'vokzal', name: 'Вокзал', box: [-260, 300, 260, 720], owner: 'talas' },
  { id: 'abay', name: 'Абай', box: [-260, -160, 260, 300], owner: 'wolf' },
  { id: 'zhibek', name: 'Жібек Жолы', box: [260, 60, 900, 480], owner: 'wolf' },
  { id: 'baizak', name: 'Байзақ батыр', box: [260, -560, 900, 60], owner: 'wolf' },
  { id: 'koigeldi', name: 'Қойгелді', box: [-760, -700, -260, -160], owner: 'cobra' },
  { id: 'zhansugirov', name: 'Жансүгіров', box: [-260, -700, 260, -160], owner: 'wolf' },
  { id: 'square', name: 'Достық алаңы', box: [-260, -1340, 220, -1000], owner: 'cobra' },
  { id: 'mart', name: 'MART', box: [220, -1340, 740, -940], owner: 'cobra' },
  { id: 'tolebi', name: 'Төле би', box: [-760, -1340, -260, -1000], owner: 'cobra' },
  { id: 'zhenis', name: 'Жеңіс', box: [-1260, -1340, -760, -700], owner: 'cobra' },
  { id: 'student', name: 'Студенттік', box: [-760, -1740, -260, -1340], owner: 'wolf' },
  { id: 'river', name: 'Талас жағасы', box: [900, -760, 1330, -160], owner: 'wolf' },
];
export const zoneAt = (x: number, z: number) =>
  ZONES.find(({ box: [x0, z0, x1, z1] }) => x >= x0 && x < x1 && z >= z0 && z < z1);

const solids = buildCollisionAABBs();
const grid = collisionIndex(solids);
function free(x: number, z: number, r: number) {
  if (isPointInTalasRiver(x, z, r + 0.5)) return false;
  for (const b of grid.at(x, z))
    if (doAABBsOverlap({ ...b, yaw: 0, minX: x, maxX: x, minZ: z, maxZ: z }, b, r)) return false;
  return true;
}
/** A clear place beside the street closest to the given point. */
export function kerb(x: number, z: number, gap = 3.2, room = 1.3) {
  for (let ring = 0; ring < 26; ring++)
    for (let k = 0; k < (ring ? 12 : 1); k++) {
      const a = (k * Math.PI) / 6 + ring,
        q = { x: x + Math.sin(a) * ring * 5, z: z + Math.cos(a) * ring * 5 };
      const { point, road } = streetAccess(q);
      const len = Math.hypot(road.x2 - road.x1, road.z2 - road.z1) || 1;
      const nx = (road.z2 - road.z1) / len,
        nz = -(road.x2 - road.x1) / len;
      for (const side of [1, -1]) {
        const d = side * (road.width / 2 + gap),
          at = { x: Math.round((point.x + nx * d) * 10) / 10, z: Math.round((point.z + nz * d) * 10) / 10 };
        if (!free(at.x, at.z, room)) continue;
        const back = streetAccess(at).point,
          steps = Math.ceil(Math.hypot(at.x - back.x, at.z - back.z) * 3);
        let open = true;
        for (let i = 0; i <= steps && open; i++)
          open = free(back.x + ((at.x - back.x) * i) / steps, back.z + ((at.z - back.z) * i) / steps, 0.62);
        if (open) return { ...at, yaw: Math.atan2(back.x - at.x, back.z - at.z) };
      }
    }
  throw new Error('No free kerb near ' + x + ', ' + z);
}

export type SpotKind = 'guns' | 'clothes' | 'tuning' | 'export' | 'contest' | 'jetpack' | 'property';
export interface Spot {
  id: string;
  kind: SpotKind;
  name: string;
  about: string;
  x: number;
  z: number;
  yaw: number;
  radius: number;
  /** Property only. */
  price?: number;
  /** ₸ earned per real minute. */
  income?: number;
  /** Property that also saves the game. */
  home?: boolean;
}
const spot = (
  id: string,
  kind: SpotKind,
  name: string,
  about: string,
  x: number,
  z: number,
  extra: Partial<Spot> = {}
): Spot => {
  const drive = kind === 'tuning' || kind === 'export';
  return {
    id,
    kind,
    name,
    about,
    ...kerb(x, z, drive ? 5 : 3.2, drive ? 2.6 : 1.3),
    radius: drive ? 8 : 3.4,
    ...extra,
  };
};
export const SPOTS: Spot[] = [
  spot('guns_vokzal', 'guns', 'Arsenal · Vokzal', 'Weapons, ammo, armor and parachutes', 120, 425),
  spot('guns_tolebi', 'guns', 'Arsenal · Tole Bi', 'Weapons, ammo, armor and parachutes', -300, -1215),
  spot('clothes_mart', 'clothes', 'Taraz Wear', 'Jackets, caps and trousers', 330, -1190),
  spot('clothes_abay', 'clothes', 'Student Style', 'Jackets, caps and trousers', -60, 60),
  spot('tuning_baizak', 'tuning', 'Tulpar Tuning', 'Engine, armour, nitro and paint', 330, 330),
  spot('tuning_west', 'tuning', 'Steppe Customs', 'Engine, armour, nitro and paint', -600, -900),
  spot('export', 'export', 'Vokzal Export', 'Brings cash for every car on the list', 210, 330),
  spot('contest', 'contest', 'Lowrider contest', 'Bring any car and hit the beat', -136, -1178, { radius: 7 }),
  spot('hangar', 'jetpack', 'Steppe Hangar', 'A prototype jetpack, no questions asked', 1650, -700),
  spot('home_abay', 'property', 'Abay apartment', 'Saves the game', -20, -330, { price: 60000, home: true }),
  spot('home_river', 'property', 'River house', 'Saves the game', 1080, -480, { price: 90000, home: true }),
  spot('carwash', 'property', 'Car wash', '', -430, -150, { price: 45000, income: 2200 }),
  spot('bakery', 'property', 'Tandoor bakery', '', 560, -300, { price: 35000, income: 1600 }),
  spot('tyres', 'property', 'Tyre workshop', '', 700, 250, { price: 50000, income: 2500 }),
  spot('taxi', 'property', 'Taxi depot', '', -520, -1560, { price: 80000, income: 4200 }),
  spot('teahouse', 'property', 'Tea house', '', -980, -1240, { price: 65000, income: 3300 }),
  spot('cinema', 'property', 'Open-air cinema', '', 60, -900, { price: 120000, income: 6500 }),
];
export const EXPORTS = [
  'taraz_taxi',
  'steppe_suv',
  'tolebi_gt',
  'hatch_sport',
  'steppe_pickup',
  'marshrutka_van',
  'bazaar_delivery',
  'silk_racer',
] as const;

export interface Tag {
  id: string;
  /** Centre of the painting on the wall. */
  x: number;
  z: number;
  yaw: number;
  /** Where to stand. */
  sx: number;
  sz: number;
}
function wallNear(id: string, x: number, z: number): Tag | null {
  const shops = new Set<string>(BUSINESSES.map((b) => b.lot));
  const lots = TARAZ_BUILDINGS.filter(
    (b) =>
      b.h > 5 && !b.label && !shops.has(b.id) && b.id.startsWith('osm_') && Math.hypot(b.x - x, b.z - z) < 90
  ).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
  for (const b of lots) {
    const yaw = b.yaw ?? 0;
    for (let side = 0; side < 4; side++) {
      const a = yaw + (side * Math.PI) / 2,
        half = side % 2 ? b.w / 2 : b.d / 2,
        width = side % 2 ? b.d : b.w;
      if (width < 6) continue;
      const nx = Math.sin(a),
        nz = Math.cos(a);
      const at = { x: b.x + nx * half, z: b.z + nz * half },
        stand = { x: at.x + nx * 1.9, z: at.z + nz * 1.9 };
      const road = streetAccess(stand);
      const d = Math.hypot(road.point.x - stand.x, road.point.z - stand.z);
      if (d > 26 || d < road.road.width / 2) continue;
      if (!free(stand.x, stand.z, 1.1) || !free(at.x + nx * 4, at.z + nz * 4, 0.8)) continue;
      return { id, x: at.x + nx * 0.08, z: at.z + nz * 0.08, yaw: a, sx: stand.x, sz: stand.z };
    }
  }
  return null;
}
export const TAGS: Tag[] = (
  [
    [-150, 420],
    [150, 480],
    [60, 150],
    [-160, 40],
    [420, 200],
    [640, 380],
    [420, -180],
    [720, -400],
    [-60, -420],
    [150, -600],
    [-420, -480],
    [-640, -260],
    [-130, -1100],
    [60, -1290],
    [330, -1230],
    [620, -1010],
    [-420, -1130],
    [-640, -1240],
    [-900, -1080],
    [-1120, -860],
    [-420, -1480],
    [-660, -1620],
    [980, -480],
    [1000, -700],
    [-330, 220],
    [240, -60],
  ] as [number, number][]
)
  .map(([x, z], i) => wallNear('tag_' + (i + 1), x, z))
  .filter((t): t is Tag => !!t)
  .slice(0, 20);

// Listed in the city guide, so GPS, search and the walking path work as for any place.
for (const s of SPOTS)
  if (!CITY_GUIDE.some((p) => p.id === 'spot_' + s.id))
    CITY_GUIDE.push({
      id: 'spot_' + s.id,
      name: s.name,
      kazakhName: 'Street life',
      district: zoneAt(s.x, s.z)?.name ?? 'Taraz',
      x: s.x,
      z: s.z,
      ...worldToLatLng(s.x, s.z),
      radius: s.radius,
      description: s.price
        ? '₸ ' +
          s.price.toLocaleString('en-US') +
          (s.income ? ' · earns ₸ ' + s.income.toLocaleString('en-US') + ' a minute' : ' · safehouse')
        : s.about,
    });
