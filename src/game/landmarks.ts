// Real places of Taraz, positioned from their surveyed OpenStreetMap footprints.
// Local +Z points out of the main entrance, +X is on the visitor's right.
// One set of numbers feeds the 3D model, the collisions, the lots and both maps.
export type Solid = [u: number, v: number, w: number, d: number, h: number, turn?: number];
export type Tread = [u: number, v: number, w: number, d: number, h: number, color: number];
/** A flight of steps up to a door. */
const flight = (n: number, v: number, w: number, d: number, rise: number, color: number, narrow = 0): Tread[] =>
  Array.from({ length: n }, (_, i) => [0, v - i * d, w - i * narrow, d, rise * (i + 1), color]);
export interface Site {
  id: string;
  name: string;
  district: string;
  about: string;
  x: number;
  z: number;
  yaw: number;
  solids: Solid[];
  /** Steps and raised slabs that people walk on. Drawn by landmarkMeshes.ts, climbed by terrain.ts. */
  steps?: Tread[];
  /** Forecourts kept free of ordinary lots, street trees and lamps. */
  open: [u: number, v: number, w: number, d: number][];
  /** Where a GPS pin and the walking path end. */
  door: [u: number, v: number];
  /** One bend on the footpath, when a straight line would cross a wall. */
  turn?: [u: number, v: number];
}
const ring = (n: number, r: number, size: number, h: number, skip: number): Solid[] =>
  Array.from({ length: n }, (_, i) => i)
    .filter((i) => i !== skip)
    .map((i) => {
      const a = (i * 2 * Math.PI) / n;
      return [r * Math.sin(a), r * Math.cos(a), size, size, h, a];
    });

export const LANDMARKS: Site[] = [
  {
    // OSM way 458098406. The walk-in atrium of interiors.ts sits behind the brown portal.
    id: 'mart_center',
    name: 'MART shopping centre',
    district: 'Төле би даңғылы 27',
    about: 'The big arch with the white ornament. Walk through it into the atrium.',
    x: 412.7,
    z: -1131.4,
    yaw: 2.719,
    solids: [
      [27.8, 0, 49.4, 37.6, 12],
      [-45.8, 0, 13.4, 37.6, 12],
      [-26.2, 19.9, 4, 2.2, 21],
      [-9.8, 19.9, 4, 2.2, 21],
      [-44, 27, 2.4, 2.4, 15],
    ],
    open: [
      [0, 0, 105, 38],
      [-10, 24.5, 84, 11],
    ],
    door: [-18, 25],
  },
  {
    // OSM way 477133033. Eight arches hold the dome; the ninth opening is the entrance shell.
    id: 'dostyk_house',
    name: 'Достық үйі (Friendship House)',
    district: 'Қылышбай ақын',
    about: 'An eight-pointed star under a shell dome, opened in 2016. The hall inside is open.',
    x: 535.7,
    z: -1042.1,
    yaw: 0,
    solids: [...ring(8, 18.6, 1.5, 3, 0), [-3.7, 18.9, 0.9, 1.6, 5], [3.7, 18.9, 0.9, 1.6, 5]],
    open: [[0, 0, 41, 41]],
    door: [0, 23],
  },
  {
    id: 'karakhan',
    name: 'Karakhan Mausoleum',
    district: 'Байзақ батыр',
    about: 'Қарахан кесенесі · 11th century memorial of the Karakhanid ruler, rebuilt in brick.',
    x: 246.1,
    z: -1060.1,
    yaw: 0,
    solids: [[0, 0, 9.4, 9.4, 9]],
    open: [[0, 7, 9, 7]],
    door: [0, 8],
  },
  {
    id: 'dauitbek',
    name: 'Dauitbek Mausoleum',
    district: 'Байзақ батыр',
    about: 'Дәуітбек (Шамансұр) кесенесі · 13th century tomb in the old city park.',
    x: 298.9,
    z: -1080.1,
    yaw: 0,
    solids: [[0, 0, 6.6, 6.6, 6]],
    open: [[0, 5.5, 7, 6]],
    door: [0, 6.5],
  },
  {
    id: 'stadium',
    name: 'Taraz Central Stadium',
    district: 'Төле би даңғылы',
    about: 'Орталық стадион · Home of FC Taraz. The south gate is open: drive onto the track.',
    x: 138.3,
    z: -1233.3,
    yaw: -0.137,
    solids: [
      [-29.6, 0, 7, 74, 7],
      [29.6, 0, 7, 74, 5],
      [0, -48.6, 38, 6.6, 5],
      [-12.3, 48.6, 13.4, 6.6, 5],
      [12.3, 48.6, 13.4, 6.6, 5],
      [24.3, 42.9, 16, 6.4, 5, 0.742],
      [-24.3, 42.9, 16, 6.4, 5, -0.742],
      [24.3, -42.9, 16, 6.4, 5, -0.742],
      [-24.3, -42.9, 16, 6.4, 5, 0.742],
      [-35, 41, 1, 1, 24],
      [35, 41, 1, 1, 24],
      [-35, -41, 1, 1, 24],
      [35, -41, 1, 1, 24],
    ],
    open: [
      [0, 0, 52, 90],
      [0, 53, 14, 8],
    ],
    door: [0, 55.5],
  },
  {
    id: 'drama_theatre',
    name: 'Drama Theatre',
    district: 'Абай даңғылы',
    about: 'Облыстық драма театры · Look for the glass front and the yellow masks.',
    x: 30.4,
    z: -1213.2,
    yaw: -1.73,
    solids: [[0, 0, 35.3, 26.9, 13]],
    steps: flight(3, 14.05, 32, 0.6, 0.12, 0xb8b3a9),
    open: [[0, 16.5, 30, 6]],
    door: [0, 17],
  },
  {
    id: 'akimat',
    name: 'City Akimat',
    district: 'Достық алаңы',
    about: 'Тараз қаласының әкімдігі · City hall on the north side of the main square.',
    x: -68.5,
    z: -1255.2,
    yaw: -0.152,
    solids: [
      [0, 0, 62, 10, 12],
      [0, 5.9, 18.4, 2.2, 12],
    ],
    steps: flight(3, 8.6, 14, 0.5, 0.1, 0xc4bcae),
    open: [[0, 10, 56, 10]],
    door: [0, 11],
  },
  {
    id: 'baidibek',
    name: 'Baidibek Batyr monument',
    district: 'Достық алаңы',
    about: 'Бәйдібек батыр · The rider in the middle of the main square.',
    x: -84.5,
    z: -1218.9,
    yaw: -0.152,
    solids: [[0, 0, 6.4, 6.4, 13]],
    steps: [
      [0, 0, 9.8, 9.2, 0.24, 0xb9aea0],
      [0, 0, 8, 7.6, 0.48, 0xa89c8d],
    ],
    open: [[0, 0, 84, 17]],
    door: [0, 6.5],
  },
  {
    // OSM way 204515268, Tole Bi 89B.
    id: 'hibatulla',
    name: 'Hibatulla Tarazi Mosque',
    district: 'Төле би даңғылы 89Б',
    about: 'Һибатулла Тарази мешіті · The central mosque, two blue-topped minarets.',
    x: -1047.8,
    z: -1126.6,
    yaw: 3.11,
    solids: [
      [0, -1.4, 17.6, 17, 8],
      [0, 8.2, 13.4, 3, 11],
      [-12.6, 8, 3.4, 3.4, 26],
      [12.6, 8, 3.4, 3.4, 26],
    ],
    steps: flight(4, 11.6, 5.6, 0.5, 0.07, 0xb5b2ac, 0.2),
    open: [[0, 14, 27, 9]],
    door: [0, 14],
  },
  {
    id: 'aulie_ata_mosque',
    name: 'Aulie-Ata Mosque',
    district: 'Қылышбай ақын',
    about: 'Әулие-Ата мешіті · Brick mosque with a turquoise dome behind MART.',
    x: 465.4,
    z: -1032.6,
    yaw: 2.9,
    solids: [[0, 0, 12, 13, 7]],
    open: [[0, 8.5, 10, 5]],
    door: [0, 9],
  },
  {
    id: 'cathedral',
    name: 'Dormition Cathedral',
    district: 'Төле би даңғылы 81А',
    about: 'Собор Успения Божией Матери · Silver roof and blue star-covered domes.',
    x: -856.8,
    z: -1138.3,
    yaw: 3.11,
    solids: [
      [0, -2.2, 11.8, 13.6, 9],
      [0, 7.3, 5.4, 5.4, 17],
    ],
    open: [[0, 13, 9, 7]],
    door: [0, 12.5],
  },
  {
    id: 'tekturmas',
    name: 'Tekturmas',
    district: 'Талас жағалауы',
    about: 'Тектұрмас кесенесі · Mausoleum and lookout above the Talas river.',
    x: 1595.8,
    z: 130.2,
    yaw: 2.4,
    solids: [
      [0, 0, 8.6, 8.6, 8],
      [-13.4, 6.9, 1.5, 1.5, 8],
      [-9, 6.9, 1.5, 1.5, 8],
      [-13.4, 11.3, 1.5, 1.5, 8],
      [-9, 11.3, 1.5, 1.5, 8],
      [0, -8, 20, 0.8, 1.2],
      [10, -1, 0.8, 14.8, 1.2],
    ],
    open: [[-3, 3, 28, 24]],
    door: [0, 8],
  },
  {
    id: 'abdykadyr',
    name: 'Abdykadyr Mosque',
    district: 'Абай даңғылы 5Б',
    about: 'Әбдіқадыр мешіті · Early 20th century mosque with a brick gate and twin turrets.',
    x: 796.4,
    z: -1811.6,
    yaw: -1.82,
    solids: [
      [0, -1.6, 9.6, 7.4, 6],
      [-3, 6.6, 2.4, 1.6, 7],
      [3, 6.6, 2.4, 1.6, 7],
    ],
    open: [[0, 8, 9, 5]],
    door: [0, 9.4],
  },
  {
    id: 'kone_taraz',
    name: 'Kone Taraz (Ancient Taraz)',
    district: 'Көне Тараз',
    about: 'Көне Тараз тарихи-мәдени кешені · Crossing arches at the archaeological park.',
    x: 592,
    z: -1126,
    yaw: -0.4,
    solids: [
      [-7.6, -7.6, 1.9, 1.9, 6],
      [7.6, -7.6, 1.9, 1.9, 6],
      [-7.6, 7.6, 1.9, 1.9, 6],
      [7.6, 7.6, 1.9, 1.9, 6],
    ],
    open: [[0, 0, 22, 22]],
    door: [0, 0],
  },
];

export function sitePoint(s: Site, u: number, v: number) {
  const c = Math.cos(s.yaw),
    q = Math.sin(s.yaw);
  return { x: s.x + u * c + v * q, z: s.z - u * q + v * c };
}

/** The landmark, park or square the player is standing at, for the HUD. */
export function placeAt(x: number, z: number) {
  for (const s of LANDMARKS) {
    const dx = x - s.x,
      dz = z - s.z;
    if (Math.abs(dx) > 75 || Math.abs(dz) > 75) continue;
    const c = Math.cos(s.yaw),
      q = Math.sin(s.yaw);
    const u = dx * c - dz * q,
      v = dx * q + dz * c;
    const rects = [...s.open, ...s.solids.map(([a, b, w, d]) => [a, b, w, d])];
    if (rects.some(([a, b, w, d]) => Math.abs(u - a) < w / 2 + 5 && Math.abs(v - b) < d / 2 + 5))
      return s.name;
  }
  return GROUNDS.find((g) => inGround(g, x, z))?.name;
}

// Green areas and the paved main square, traced along the same map.
export type Ground = {
  id: string;
  name: string;
  kind: 'park' | 'plaza';
  edge: [number, number][];
};
export const GROUNDS: Ground[] = [
  {
    id: 'rysqulbekov',
    name: 'Rysqulbekov Park',
    kind: 'park',
    edge: [
      [-443.1, -1102.3],
      [-436.9, -1011.2],
      [-298.3, -1020.7],
      [-307, -1166.8],
      [-248.3, -1171.4],
      [-249.6, -1189.5],
      [-409.2, -1178.6],
      [-404.2, -1105],
    ],
  },
  {
    id: 'kone',
    name: 'Ancient Taraz park',
    kind: 'park',
    edge: [
      [559.7, -1134.8],
      [596.3, -1111.1],
      [690.3, -1077],
      [696.2, -1099.4],
      [668.3, -1148],
      [650.1, -1173.1],
      [618, -1207.9],
      [578.2, -1170.9],
    ],
  },
  {
    id: 'karakhan_park',
    name: 'Karakhan park',
    kind: 'park',
    edge: [
      [222, -1044],
      [222, -1096],
      [286, -1112],
      [330, -1092],
      [318, -1056],
    ],
  },
  {
    id: 'victory',
    name: 'Victory Park',
    kind: 'park',
    edge: [
      [-1135, -915],
      [-965, -978],
      [-860, -982],
      [-834, -859],
      [-878, -710],
      [-1009, -780],
    ],
  },
  {
    id: 'dostyk_square',
    name: 'Dostyk Square',
    kind: 'plaza',
    edge: [
      [-131, -1242],
      [-36, -1227.4],
      [-40, -1207],
      [-130, -1204],
    ],
  },
];
export function inGround(g: Ground, x: number, z: number) {
  let inside = false;
  for (let i = 0, j = g.edge.length - 1; i < g.edge.length; j = i++) {
    const ax = g.edge[i][0],
      az = g.edge[i][1],
      bx = g.edge[j][0],
      bz = g.edge[j][1];
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
  }
  return inside;
}
