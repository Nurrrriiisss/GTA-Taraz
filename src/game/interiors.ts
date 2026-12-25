// One coordinate frame per venue. Local +Z points out of the street entrance.
// The geometry builder and collision system share these footprints, including furniture.
import type { AABB } from './types';

export type Room = {
  id: string;
  kind: 'mall' | 'lyceum' | 'hall' | 'coffee';
  name: string;
  district: string;
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  yaw: number;
  feature: string;
  visit: string;
};
export const INTERIORS: Room[] = [
  {
    id: 'mart',
    kind: 'mall',
    name: 'MART',
    district: 'Төле би',
    x: 429.12,
    z: -1124.02,
    w: 42,
    d: 37.4,
    h: 11,
    yaw: 2.719,
    feature: 'Shopping gallery',
    visit: 'Atrium · Fashion on the left, electronics on the right. Try the juice bar at the back.',
  },
  {
    id: 'it_lyceum',
    kind: 'lyceum',
    name: 'IT Lyceum',
    district: 'Әулие-Ата',
    x: 1702.31,
    z: -2134.22,
    w: 32,
    d: 23,
    h: 8,
    yaw: -2.274,
    feature: 'Robotics showcase',
    visit: 'Open day · Students built a rover to follow a line using two optical sensors.',
  },
  {
    id: 'dostyk',
    kind: 'hall',
    name: 'Достық үйі',
    district: 'Қылышбай ақын',
    x: 535.7,
    z: -1042.1,
    w: 22,
    d: 22,
    h: 7,
    yaw: 0,
    feature: 'Cultural exhibition',
    visit: 'Төрлетіңіз! · The golden patterns in this gallery are inspired by ram’s horns.',
  },
  // Reuse the full coffee shop lot. Face the short side towards Қойгелді.
  {
    id: 'osm_254242857',
    kind: 'coffee',
    name: 'Discovery Coffee',
    district: 'Қойгелді',
    x: -540.5,
    z: -1025.4,
    w: 16.9,
    d: 39.9,
    h: 7,
    yaw: 0.02216 - Math.PI / 2,
    feature: 'Coffee counter',
    visit: 'Discovery Coffee · A hot coffee and a quiet break. +38 HP',
  },
];

export function roomPoint(r: Room, u: number, v: number) {
  const c = Math.cos(r.yaw),
    s = Math.sin(r.yaw);
  return { x: r.x + u * c + v * s, z: r.z - u * s + v * c };
}
export function localPoint(r: Pick<Room, 'x' | 'z' | 'yaw'>, { x, z }: { x: number; z: number }) {
  const c = Math.cos(r.yaw),
    s = Math.sin(r.yaw);
  return { x: (x - r.x) * c - (z - r.z) * s, z: (x - r.x) * s + (z - r.z) * c };
}
export function currentRoom(p: { x: number; z: number }) {
  return INTERIORS.find((r) => {
    if (Math.abs(p.x - r.x) > 32 || Math.abs(p.z - r.z) > 32) return false;
    const { x, z } = localPoint(r, p);
    return Math.abs(x) < r.w / 2 && Math.abs(z) < r.d / 2;
  });
}
export const doorPoint = (r: Room) => roomPoint(r, 0, r.d / 2 + 2);
export const activityPoint = (r: Room) => roomPoint(r, 0, 4 - r.d / 2);
export const DOOR_HALF = 2.1;
export type Fixture = {
  kind:
    | 'wall'
    | 'back'
    | 'front'
    | 'shop'
    | 'island'
    | 'desk'
    | 'row'
    | 'table'
    | 'counter'
    | 'platform'
    | 'pot'
    | 'post';
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
};
export function roomPlan(r: Room) {
  const W = r.w / 2,
    D = r.d / 2;
  const pieces: Fixture[] = [];
  const add = (kind: Fixture['kind'], x: number, z: number, w: number, d: number, h: number) =>
    pieces.push({ kind, x, z, w, d, h });
  add('back', 0, -D + 0.2, r.w, 0.4, r.h);
  for (const side of [-1, 1]) {
    add('wall', side * (W - 0.2), 0, 0.4, r.d - 0.98, r.h);
    add('front', (side * (W + DOOR_HALF)) / 2, D - 0.2, W - DOOR_HALF, 0.4, r.h);
    add('post', side * 1.12, D + 1.19, 0.28, 0.28, 1.02);
    add('pot', side * 3.65, D - 2.1, 0.9, 0.9, 1.35);
    if (r.kind === 'mall') {
      for (let i = -2; i <= 2; i++) add('shop', side * (W - 3.15), i * 6.8, 5.2, 6.6, 4.1);
      for (const z of [-8, 7]) add('island', side * 6.8, z, 3.4, 4.4, 1.15);
    } else if (r.kind === 'lyceum') {
      for (const x of [5, 11.65])
        for (const z of [-4.3, 0.4, 5.1]) add('desk', side * x, z, 4.65, 2.17, 1.63);
    } else if (r.kind === 'hall') {
      for (let i = 0; i < 5; i++) add('row', side * 6.7, -4.6 + 2.7 * i, 7.4, 1.02, 1.1);
      add('pot', side * 9.6, -6.8, 1.15, 1.15, 1.65);
    } else {
      for (const z of [-12, -6, 0, 6, 12]) add('table', side * 5.1, z, 2.1, 3.2, 1.05);
    }
  }
  if (r.kind === 'hall') add('platform', 0, -D + 1.9, r.w - 5, 2.6, 0.76);
  else add('counter', 0, -D + 2.2, r.kind === 'mall' ? 10 : 7.6, 1.4, 1.14);
  return pieces;
}
export function indoorSolids(r: Room): AABB[] {
  return roomPlan(r).map((f, i) => {
    const { x, z } = roomPoint(r, f.x, f.z);
    return {
      id: i === 0 ? r.id : r.id + '_' + i,
      kind: 'landmark',
      label: r.name,
      minX: x - f.w / 2,
      maxX: x + f.w / 2,
      minZ: z - f.d / 2,
      maxZ: z + f.d / 2,
      height: f.h,
      yaw: r.yaw,
    };
  });
}
