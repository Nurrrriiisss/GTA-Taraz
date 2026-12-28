import { INTERIORS, indoorSolids, doorPoint, activityPoint } from './interiors';
import { BUSINESSES } from './places';
import { GROUNDS, inGround, LANDMARKS, sitePoint } from './landmarks';
import type {
  AABB,
  CityPickupDef,
  CollectibleDef,
  MissionDef,
  PayNSprayDef,
  RiverBridgeDef,
  RoadSegment,
  RoundaboutDef,
  StuntRampDef,
  TarazLandmark,
  VehicleArchetypeId,
  VehicleHandlingSpec,
} from './types';

import city from './city.json';
import { collisionIndex, indexBox, roadIndex } from './spatial';

// Local tangent plane, +X east / +Z south. Keep the cinematic station origin fixed.
export const TARAZ_CENTER_LAT = city.lat;
export const TARAZ_CENTER_LNG = city.lon;
const METERS_PER_DEG_LAT = 111132;
const METERS_PER_DEG_LNG = 111320 * Math.cos((TARAZ_CENTER_LAT * Math.PI) / 180);
export const MAP_WORLD_SCALE = 2;
const point = ([x, z]: number[]) => ({ x, z });

export function worldToLatLng(x: number, z: number): { lat: number; lng: number } {
  const lat = TARAZ_CENTER_LAT - (z * MAP_WORLD_SCALE) / METERS_PER_DEG_LAT;
  const lng = TARAZ_CENTER_LNG + (x * MAP_WORLD_SCALE) / METERS_PER_DEG_LNG;
  return { lat, lng };
}

export function latLngToWorld(lat: number, lng: number): { x: number; z: number } {
  const x = ((lng - TARAZ_CENTER_LNG) * METERS_PER_DEG_LNG) / MAP_WORLD_SCALE;
  const z = ((TARAZ_CENTER_LAT - lat) * METERS_PER_DEG_LAT) / MAP_WORLD_SCALE;
  return { x, z };
}

const [minX, minZ, maxX, maxZ] = city.bounds;
export const WORLD_PLAY_BOUNDS = { minX, minZ, maxX, maxZ };
export const TARAZ_RAILWAY_PATH = city.rail.map(point);
export const TARAZ_STATION_YAW = 0.43;
// The second coach stops 2.1 m along the track. The exit, platform and
// camera share its local axes. Negative across points toward the city.
export function stationPoint(along: number, across: number) {
  const origin = TARAZ_RAILWAY_PATH[2],
    c = Math.cos(TARAZ_STATION_YAW),
    s = Math.sin(TARAZ_STATION_YAW);
  return {
    x: origin.x + c * (along + 2.1) + s * across,
    z: origin.z - s * (along + 2.1) + c * across,
  };
}
export const ARRIVAL_POS = stationPoint(-0.86, -8.1);
export const STATION_WINGS = [-1, 1].map((side) => ({
  ...stationPoint(side * 19.75, -20),
  w: 29.5,
  d: 12,
}));
export const NURISLAM_SPAWN_POS = { x: -20, z: 515, yaw: 0.43 - Math.PI };

export const ABAI_ROUNDABOUT: RoundaboutDef = {
  id: 'abai_roundabout',
  name: 'Abai / Kosheney Roundabout',
  x: 816,
  z: -1835,
  innerRadius: 4.4,
  outerRadius: 15,
};

export const TALAS_RIVER_POINTS = city.river.map(point);
export const TALAS_RIVER_HALF_WIDTH = 10;

export function getTalasRiverCenterX(z: number): number {
  if (z <= TALAS_RIVER_POINTS[0].z) return TALAS_RIVER_POINTS[0].x;
  for (let i = 0; i < TALAS_RIVER_POINTS.length - 1; i++) {
    const a = TALAS_RIVER_POINTS[i];
    const b = TALAS_RIVER_POINTS[i + 1];
    if (z <= b.z) {
      const t = (z - a.z) / Math.max(0.001, b.z - a.z);
      return a.x + (b.x - a.x) * t;
    }
  }
  return TALAS_RIVER_POINTS[TALAS_RIVER_POINTS.length - 1].x;
}

// © OpenStreetMap contributors, ODbL. See MAP.md for sources and gameplay adjustments.
export const TARAZ_ROADS: RoadSegment[] = city.roads.map((row, i) => {
  const [x1, z1, x2, z2, width, name, bridge] = row as [
    number,
    number,
    number,
    number,
    number,
    string,
    string,
  ];
  return {
    id: bridge ? 'bridge_' + bridge : 'road_' + i,
    x1,
    z1,
    x2,
    z2,
    width,
    name,
    lanes: width >= 12 ? 4 : 2,
    isBridge: !!bridge,
  };
});
export const roadsByCell = roadIndex(TARAZ_ROADS);
export const TALAS_RIVER_BRIDGES: RiverBridgeDef[] = TARAZ_ROADS.filter((r) => r.isBridge);
export const SAFEHOUSE_POS = { x: -545, z: -1391 };

export const TARAZ_COURTYARDS: Array<[number, number, number, number]> = [[1115, -615, 54, 70]];

export interface BenchSpec {
  id: string;
  label: string;
  x: number;
  z: number;
  yaw: number;
}

export const TARAZ_BENCHES: BenchSpec[] = [
  {
    id: 'bench_vokzal_w',
    label: 'Vokzalnaya Bench',
    x: -34,
    z: 522,
    yaw: 0.43 + Math.PI,
  },
  {
    id: 'bench_vokzal_e',
    label: 'Vokzalnaya Bench',
    x: -2,
    z: 508,
    yaw: 0.43 + Math.PI,
  },
  ...TARAZ_COURTYARDS.flatMap(([x, z, w, d], i) =>
    [-1, 1].map((side) => ({
      id: 'park_' + i + '_' + side,
      label: 'Park Bench',
      x: x + side * (w / 2 - 5),
      z: z + d / 2 - 4,
      yaw: Math.PI,
    }))
  ),
];

export interface InteractiveVenueSpec {
  id: string;
  name: string;
  kind: 'gym' | 'mall' | 'cafe' | 'restaurant' | 'shop' | 'civic' | 'landmark';
  x: number;
  z: number;
  radius: number;
  prompt: string;
  actionToast: string;
  cashDelta: number;
  hpRestore: number;
  scoreBonus: number;
}

export const TARAZ_VENUES: InteractiveVenueSpec[] = [
  {
    id: 'venue_gym',
    name: 'Fitness room',
    kind: 'gym',
    x: -188,
    z: -845,
    radius: 10,
    prompt: '[E] Work Out at Gym',
    actionToast: 'Gym workout complete! Stamina restored to 100% (+400 Score)',
    cashDelta: -500,
    hpRestore: 100,
    scoreBonus: 400,
  },
  {
    id: 'venue_safehouse',
    name: 'Student Safehouse',
    kind: 'civic',
    x: SAFEHOUSE_POS.x,
    z: SAFEHOUSE_POS.z,
    radius: 10,
    prompt: '[E] Save Progress & Rest at Safehouse',
    actionToast: 'Safehouse saved! Rested 6h, Health & Armor restored, Wanted Stars cleared.',
    cashDelta: 0,
    hpRestore: 100,
    scoreBonus: 200,
  },
];

export const VEHICLE_SPECS: Record<VehicleArchetypeId, VehicleHandlingSpec> = {
  steppe_bike: {
    id: 'steppe_bike',
    name: 'Steppe Bike 600',
    kazakhTag: 'TEMIR AT',
    primaryColor: 0xb3202a,
    accentColor: 0x1b1f27,
    length: 2.15,
    width: 0.72,
    height: 1.15,
    mass: 240,
    maxSpeed: 47,
    reverseSpeed: 3,
    accelForce: 38,
    brakeForce: 42,
    turnRate: 2.75,
    grip: 9,
    driftGrip: 3.4,
    maxHp: 70,
    twoWheels: true,
  },
  city_bmx: {
    id: 'city_bmx',
    name: 'BMX',
    kazakhTag: 'BMX',
    primaryColor: 0x1f9bb5,
    accentColor: 0xe9c04a,
    length: 1.7,
    width: 0.6,
    height: 1,
    mass: 90,
    maxSpeed: 14,
    reverseSpeed: 2,
    accelForce: 15,
    brakeForce: 24,
    turnRate: 3.2,
    grip: 10,
    driftGrip: 4,
    maxHp: 45,
    twoWheels: true,
  },
  city_bus: {
    id: 'city_bus',
    name: 'Taraz City Bus 08',
    kazakhTag: '08 · ВОКЗАЛ',
    primaryColor: 0x0b928f,
    accentColor: 0xffbd45,
    length: 9.8,
    width: 2.46,
    height: 3.16,
    mass: 9400,
    maxSpeed: 23,
    reverseSpeed: 6,
    accelForce: 9.4,
    brakeForce: 19.5,
    turnRate: 1.14,
    grip: 7.9,
    driftGrip: 3.2,
    maxHp: 265,
  },
  silk_sedan: {
    id: 'silk_sedan',
    name: 'Silk Road Sedan',
    kazakhTag: 'TARAZ-08 · SEDAN',
    primaryColor: 0x3b6e8c,
    accentColor: 0xd9c28f,
    length: 4.5,
    width: 1.95,
    height: 1.45,
    mass: 1450,
    maxSpeed: 36,
    reverseSpeed: 12,
    accelForce: 27,
    brakeForce: 39,
    turnRate: 2.55,
    grip: 7.4,
    driftGrip: 2.1,
    maxHp: 100,
  },
  taraz_taxi: {
    id: 'taraz_taxi',
    name: 'Cobalt City Taxi',
    kazakhTag: 'TAXI 08KZ',
    primaryColor: 0xe3b228,
    accentColor: 0x1e293b,
    length: 4.35,
    width: 1.9,
    height: 1.48,
    mass: 1320,
    maxSpeed: 34,
    reverseSpeed: 12,
    accelForce: 29,
    brakeForce: 40,
    turnRate: 2.8,
    grip: 7.8,
    driftGrip: 2.3,
    maxHp: 95,
    isTaxi: true,
  },
  steppe_suv: {
    id: 'steppe_suv',
    name: 'Alatau 4x4 Cruiser',
    kazakhTag: 'STEPPE 4WD',
    primaryColor: 0x5c6b53,
    accentColor: 0x26292e,
    length: 4.85,
    width: 2.15,
    height: 1.82,
    mass: 2250,
    maxSpeed: 32,
    reverseSpeed: 11,
    accelForce: 26,
    brakeForce: 35,
    turnRate: 2.2,
    grip: 7.0,
    driftGrip: 2.5,
    maxHp: 145,
  },
  tolebi_gt: {
    id: 'tolebi_gt',
    name: 'Tole Bi GT Coupe',
    kazakhTag: 'SPORT EDITION',
    primaryColor: 0xc93b2b,
    accentColor: 0xf4d35e,
    length: 4.55,
    width: 2.0,
    height: 1.32,
    mass: 1350,
    maxSpeed: 44,
    reverseSpeed: 14,
    accelForce: 36,
    brakeForce: 45,
    turnRate: 2.95,
    grip: 8.2,
    driftGrip: 1.75,
    maxHp: 90,
  },
  patrol_cruiser: {
    id: 'patrol_cruiser',
    name: 'Taraz Patrol Politsiya',
    kazakhTag: 'POLITSIYA 102',
    primaryColor: 0x1a2639,
    accentColor: 0x38bdf8,
    length: 4.6,
    width: 1.98,
    height: 1.5,
    mass: 1650,
    maxSpeed: 38,
    reverseSpeed: 13,
    accelForce: 31,
    brakeForce: 42,
    turnRate: 2.7,
    grip: 8.0,
    driftGrip: 2.2,
    maxHp: 120,
    isPolice: true,
  },
  hatch_sport: {
    id: 'hatch_sport',
    name: 'Taraz Street Hatch',
    kazakhTag: 'CITY HATCH',
    primaryColor: 0x2563eb,
    accentColor: 0xe2e8f0,
    length: 4.15,
    width: 1.9,
    height: 1.42,
    mass: 1180,
    maxSpeed: 39,
    reverseSpeed: 13,
    accelForce: 33,
    brakeForce: 43,
    turnRate: 3.05,
    grip: 8.1,
    driftGrip: 1.95,
    maxHp: 88,
  },
  steppe_pickup: {
    id: 'steppe_pickup',
    name: 'Steppe 4x4 Pickup',
    kazakhTag: 'TALAS TRUCK',
    primaryColor: 0xb45309,
    accentColor: 0x334155,
    length: 4.95,
    width: 2.15,
    height: 1.85,
    mass: 2400,
    maxSpeed: 31,
    reverseSpeed: 11,
    accelForce: 25,
    brakeForce: 34,
    turnRate: 2.15,
    grip: 6.9,
    driftGrip: 2.4,
    maxHp: 160,
  },
  marshrutka_van: {
    id: 'marshrutka_van',
    name: 'Taraz Marshrutka Van',
    kazakhTag: 'ROUTE 08 VAN',
    primaryColor: 0xf8fafc,
    accentColor: 0x0284c7,
    length: 4.85,
    width: 2.1,
    height: 2.05,
    mass: 2100,
    maxSpeed: 30,
    reverseSpeed: 10,
    accelForce: 23,
    brakeForce: 33,
    turnRate: 2.1,
    grip: 6.8,
    driftGrip: 2.6,
    maxHp: 140,
  },
  bazaar_delivery: {
    id: 'bazaar_delivery',
    name: 'Market Cargo Van',
    kazakhTag: 'SILK LOGISTICS',
    primaryColor: 0xd97706,
    accentColor: 0xfef3c7,
    length: 5.1,
    width: 2.2,
    height: 2.25,
    mass: 2650,
    maxSpeed: 28,
    reverseSpeed: 10,
    accelForce: 22,
    brakeForce: 31,
    turnRate: 1.95,
    grip: 6.5,
    driftGrip: 2.7,
    maxHp: 175,
  },
  silk_racer: {
    id: 'silk_racer',
    name: 'Astana Track Racer',
    kazakhTag: 'TURBO 01KZ',
    primaryColor: 0xdc2626,
    accentColor: 0xfacc15,
    length: 4.65,
    width: 2.08,
    height: 1.18,
    mass: 1220,
    maxSpeed: 48,
    reverseSpeed: 15,
    accelForce: 40,
    brakeForce: 48,
    turnRate: 3.1,
    grip: 8.8,
    driftGrip: 1.65,
    maxHp: 85,
  },
  taraz_ambulance: {
    id: 'taraz_ambulance',
    name: 'Taraz 103 Ambulance',
    kazakhTag: 'ZHAMBYL MED 103',
    primaryColor: 0xf8fafc,
    accentColor: 0xef4444,
    length: 5.1,
    width: 2.15,
    height: 2.2,
    mass: 2450,
    maxSpeed: 35,
    reverseSpeed: 12,
    accelForce: 28,
    brakeForce: 36,
    turnRate: 2.25,
    grip: 7.2,
    driftGrip: 2.5,
    maxHp: 155,
  },
};

/**
 * Exact 2D Separating Axis Theorem check between an axis-aligned box and a road segment (arbitrary angle).
 */
export function doesBoxOverlapRoad(
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  road: RoadSegment,
  pad = 0
): boolean {
  const bCx = (minX + maxX) * 0.5;
  const bCz = (minZ + maxZ) * 0.5;
  const bHx = (maxX - minX) * 0.5 + pad;
  const bHz = (maxZ - minZ) * 0.5 + pad;

  const dx = road.x2 - road.x1;
  const dz = road.z2 - road.z1;
  const len = Math.hypot(dx, dz);
  if (len < 1e-4) return false;

  const tx = dx / len;
  const tz = dz / len;
  const nx = -tz;
  const nz = tx;

  const rCx = (road.x1 + road.x2) * 0.5;
  const rCz = (road.z1 + road.z2) * 0.5;
  const rHt = len * 0.5;
  const rHn = road.width * 0.5;

  const vx = bCx - rCx;
  const vz = bCz - rCz;

  // Axis 1 & 2: World X & Z (box normals)
  const rProjX = Math.abs(tx) * rHt + Math.abs(nx) * rHn;
  if (Math.abs(vx) >= bHx + rProjX) return false;
  const rProjZ = Math.abs(tz) * rHt + Math.abs(nz) * rHn;
  if (Math.abs(vz) >= bHz + rProjZ) return false;

  // Axis 3: Road tangent
  const distT = Math.abs(vx * tx + vz * tz);
  const bProjT = Math.abs(tx) * bHx + Math.abs(tz) * bHz;
  if (distT >= rHt + bProjT) return false;

  // Axis 4: Road normal
  const distN = Math.abs(vx * nx + vz * nz);
  const bProjN = Math.abs(nx) * bHx + Math.abs(nz) * bHz;
  if (distN >= rHn + bProjN) return false;

  return true;
}

function getBoxCornersAndAxes(cx: number, cz: number, hx: number, hz: number, yaw: number) {
  const cos = yaw !== 0 ? Math.cos(yaw) : 1;
  const sin = yaw !== 0 ? Math.sin(yaw) : 0;
  // Local +X -> (cos, -sin), Local +Z -> (sin, cos)
  const ux = cos;
  const uz = -sin;
  const vx = sin;
  const vz = cos;
  return { cx, cz, hx, hz, ux, uz, vx, vz };
}

function satBoxesOverlap(
  a: ReturnType<typeof getBoxCornersAndAxes>,
  b: ReturnType<typeof getBoxCornersAndAxes>
): boolean {
  const dx = b.cx - a.cx;
  const dz = b.cz - a.cz;
  const axes: Array<[number, number]> = [
    [a.ux, a.uz],
    [a.vx, a.vz],
    [b.ux, b.uz],
    [b.vx, b.vz],
  ];
  for (const [ax, az] of axes) {
    const dist = Math.abs(dx * ax + dz * az);
    const projA = a.hx * Math.abs(a.ux * ax + a.uz * az) + a.hz * Math.abs(a.vx * ax + a.vz * az);
    const projB = b.hx * Math.abs(b.ux * ax + b.uz * az) + b.hz * Math.abs(b.vx * ax + b.vz * az);
    if (dist >= projA + projB) return false;
  }
  return true;
}

export function doAABBsOverlap(a: AABB, b: AABB, pad = 0): boolean {
  // Most pairs are far apart. A look at the distance rules them out without any trigonometry.
  const near = (a.maxX - a.minX + a.maxZ - a.minZ + b.maxX - b.minX + b.maxZ - b.minZ) * 0.5 + pad * 2;
  if (Math.abs(a.minX + a.maxX - b.minX - b.maxX) >= near * 2) return false;
  if (Math.abs(a.minZ + a.maxZ - b.minZ - b.maxZ) >= near * 2) return false;
  const boxA = getBoxCornersAndAxes(
    (a.minX + a.maxX) * 0.5,
    (a.minZ + a.maxZ) * 0.5,
    (a.maxX - a.minX) * 0.5 + pad,
    (a.maxZ - a.minZ) * 0.5 + pad,
    a.yaw ?? 0
  );
  const boxB = getBoxCornersAndAxes(
    (b.minX + b.maxX) * 0.5,
    (b.minZ + b.maxZ) * 0.5,
    (b.maxX - b.minX) * 0.5,
    (b.maxZ - b.minZ) * 0.5,
    b.yaw ?? 0
  );
  return satBoxesOverlap(boxA, boxB);
}

export function doesAABBOverlapRoad(aabb: AABB, road: RoadSegment, pad = 0): boolean {
  const yaw = aabb.yaw ?? 0;
  if (yaw === 0) {
    return doesBoxOverlapRoad(aabb.minX, aabb.maxX, aabb.minZ, aabb.maxZ, road, pad);
  }
  const dx = road.x2 - road.x1;
  const dz = road.z2 - road.z1;
  const len = Math.hypot(dx, dz);
  if (len < 1e-4) return false;
  const roadYaw = Math.atan2(dx, dz);
  const boxA = getBoxCornersAndAxes(
    (aabb.minX + aabb.maxX) * 0.5,
    (aabb.minZ + aabb.maxZ) * 0.5,
    (aabb.maxX - aabb.minX) * 0.5 + pad,
    (aabb.maxZ - aabb.minZ) * 0.5 + pad,
    yaw
  );
  const boxR = getBoxCornersAndAxes(
    (road.x1 + road.x2) * 0.5,
    (road.z1 + road.z2) * 0.5,
    road.width * 0.5,
    len * 0.5,
    roadYaw
  );
  return satBoxesOverlap(boxA, boxR);
}

export function isPointInTalasRiver(x: number, z: number, extraMargin = 0): boolean {
  // Nearly every place that is asked for is far from the water.
  if (Math.abs(x - getTalasRiverCenterX(z)) >= TALAS_RIVER_HALF_WIDTH + extraMargin) return false;
  for (const br of TALAS_RIVER_BRIDGES) {
    const dx = br.x2 - br.x1;
    const dz = br.z2 - br.z1;
    const len2 = dx * dx + dz * dz;
    if (len2 > 1e-4) {
      const t = Math.max(0, Math.min(1, ((x - br.x1) * dx + (z - br.z1) * dz) / len2));
      const px = br.x1 + t * dx;
      const pz = br.z1 + t * dz;
      if (Math.hypot(x - px, z - pz) <= br.width * 0.5) return false;
    }
  }
  return true;
}

export interface BuildingBlockSpec {
  id: string;
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  yaw?: number;
  style: 'soviet_panel' | 'terracotta_modern' | 'civic_limestone' | 'shop_row';
  color: number;
  accentColor: number;
  label?: string;
}

export const TARAZ_BUILDINGS: BuildingBlockSpec[] = [
  {
    id: 'training_room',
    x: -198,
    z: -845,
    w: 14,
    d: 24,
    h: 10,
    style: 'shop_row',
    color: 0xd6c5ab,
    accentColor: 0x435870,
  },
  {
    id: 'student_home',
    x: -567,
    z: -1391,
    w: 32,
    d: 18,
    h: 18,
    style: 'soviet_panel',
    color: 0xd6c5ab,
    accentColor: 0x435870,
  },
  {
    id: 'clinic',
    x: 147,
    z: -1735,
    w: 20,
    d: 24,
    h: 12,
    style: 'civic_limestone',
    color: 0xd6d5cb,
    accentColor: 0x435870,
  },
];

export const TARAZ_TREES: Array<[number, number]> = [];
// Double avenues of poplars, with open paths down the middle of each park.
for (const [x, z, w, d] of TARAZ_COURTYARDS) {
  if (w < 80 || d < 60) continue;
  for (const side of [-1, 1]) {
    for (let k = -w / 2 + 10; k < w / 2 - 8; k += 10) {
      if (Math.abs(k) > 7) TARAZ_TREES.push([x + k, z + side * (d / 2 - 7)]);
    }
  }
}

export interface UrbanPropSpec {
  id: string;
  kind: 'bus_stop' | 'kiosk' | 'planter' | 'billboard' | 'bollard';
  x: number;
  z: number;
  yaw: number;
}

export const TARAZ_URBAN_PROPS: UrbanPropSpec[] = [
  { id: 'market_kiosk', kind: 'kiosk', x: 660, z: -918, yaw: 0 },
  { id: 'kiosk_mamyr', kind: 'kiosk', x: 1100, z: -600, yaw: 0 },
  { id: 'bus_vokzal', kind: 'bus_stop', x: -21, z: 469, yaw: 0.43 },
  { id: 'kiosk_vokzal', kind: 'kiosk', x: 13, z: 499, yaw: 0.43 },
  { id: 'ad_station', kind: 'billboard', x: -52, z: 466, yaw: 0.43 },
  { id: 'planter_station', kind: 'planter', x: 7, z: 503, yaw: 0.43 },
  { id: 'bollard_station', kind: 'bollard', x: 1, z: 506, yaw: 0 },
];
export const TARAZ_STREETLIGHTS: Array<[number, number, number]> = [];

let solids: readonly AABB[] | undefined;
/**
 * Everything solid in the finished city. The list never changes, so the simulation, the maps and
 * every new game share it, and with it the indexes that are built over it.
 */
export const cityBoxes = () => (solids ??= buildCollisionAABBs()) as AABB[];
export function buildCollisionAABBs(): AABB[] {
  // Leave a ten-metre passage from platform 1 to the taxi forecourt.
  const boxes: AABB[] = STATION_WINGS.map(({ x, z, w, d }, i) => ({
    id: 'station_wing_' + i,
    label: 'Taraz Railway Station',
    kind: 'landmark',
    minX: x - w / 2,
    maxX: x + w / 2,
    minZ: z - d / 2,
    maxZ: z + d / 2,
    height: 10,
    yaw: TARAZ_STATION_YAW,
  }));

  for (const site of LANDMARKS)
    site.solids.forEach(([u, v, w, d, height, turn = 0], i) => {
      const { x, z } = sitePoint(site, u, v);
      boxes.push({
        id: 'site_' + site.id + '_' + i,
        label: site.name,
        kind: 'landmark',
        minX: x - w / 2,
        maxX: x + w / 2,
        minZ: z - d / 2,
        maxZ: z + d / 2,
        height,
        yaw: site.yaw + turn,
      });
    });

  for (const b of TARAZ_BUILDINGS) {
    const interior = INTERIORS.find((r) => r.id === b.id);
    if (interior) {
      boxes.push(...indoorSolids(interior));
      continue;
    }
    boxes.push({
      id: b.id,
      minX: b.x - b.w / 2,
      maxX: b.x + b.w / 2,
      minZ: b.z - b.d / 2,
      maxZ: b.z + b.d / 2,
      height: b.h,
      yaw: b.yaw,
      kind: b.label ? 'landmark' : 'building',
      label: b.label,
    });
  }

  // Abai / Kosheney Roundabout central monument island
  boxes.push({
    id: 'roundabout_island',
    minX: ABAI_ROUNDABOUT.x - 2.85,
    maxX: ABAI_ROUNDABOUT.x + 2.85,
    minZ: ABAI_ROUNDABOUT.z - 2.85,
    maxZ: ABAI_ROUNDABOUT.z + 2.85,
    height: 6,
    kind: 'landmark',
    label: 'Abai Roundabout Monument',
  });
  // Solid Tree Trunks
  TARAZ_TREES.forEach(([tx, tz], idx) => {
    boxes.push({
      id: `tree_${idx}`,
      minX: tx - 0.65,
      maxX: tx + 0.65,
      minZ: tz - 0.65,
      maxZ: tz + 0.65,
      height: 7,
      kind: 'wall',
      label: 'Taraz Poplar Tree',
    });
  });

  // Solid Streetlight Poles
  TARAZ_STREETLIGHTS.forEach(([lx, lz], idx) => {
    boxes.push({
      id: `lamp_${idx}`,
      minX: lx - 0.35,
      maxX: lx + 0.35,
      minZ: lz - 0.35,
      maxZ: lz + 0.35,
      height: 6.8,
      kind: 'wall',
      label: 'Streetlight Pole',
    });
  });

  // Solid Park & Plaza Benches
  for (const bench of TARAZ_BENCHES) {
    const alongZ = Math.abs(Math.sin(bench.yaw)) > 0.7;
    const hw = alongZ ? 0.38 : 1.12;
    const hd = alongZ ? 1.12 : 0.38;
    boxes.push({
      id: bench.id,
      minX: bench.x - hw,
      maxX: bench.x + hw,
      minZ: bench.z - hd,
      maxZ: bench.z + hd,
      height: 1.0,
      kind: 'wall',
      label: bench.label,
    });
  }

  // Solid Bus Shelters, Street Kiosks, Highway Billboards, Ornamental Planters & Bollards
  for (const prop of TARAZ_URBAN_PROPS) {
    if (prop.kind === 'bus_stop') {
      boxes.push({
        id: prop.id,
        minX: prop.x - 1.9,
        maxX: prop.x + 1.9,
        minZ: prop.z - 1.0,
        maxZ: prop.z + 1.0,
        height: 2.7,
        kind: 'wall',
        label: 'Taraz Bus Shelter',
        yaw: prop.yaw,
      });
    } else if (prop.kind === 'kiosk') {
      boxes.push({
        id: prop.id,
        minX: prop.x - 1.6,
        maxX: prop.x + 1.6,
        minZ: prop.z - 1.2,
        maxZ: prop.z + 1.2,
        height: 2.8,
        kind: 'wall',
        label: 'Street Kiosk',
        yaw: prop.yaw,
      });
    } else if (prop.kind === 'billboard') {
      boxes.push({
        id: prop.id,
        minX: prop.x - 1.85,
        maxX: prop.x + 1.85,
        minZ: prop.z - 0.35,
        maxZ: prop.z + 0.35,
        height: 6.5,
        kind: 'wall',
        label: 'City Billboard',
        yaw: prop.yaw,
      });
    } else if (prop.kind === 'planter') {
      boxes.push({
        id: prop.id,
        minX: prop.x - 1.32,
        maxX: prop.x + 1.32,
        minZ: prop.z - 0.65,
        maxZ: prop.z + 0.65,
        height: 1.3,
        kind: 'wall',
        label: 'Ornamental Planter',
        yaw: prop.yaw,
      });
    } else if (prop.kind === 'bollard') {
      boxes.push({
        id: prop.id,
        minX: prop.x - 0.22,
        maxX: prop.x + 0.22,
        minZ: prop.z - 0.22,
        maxZ: prop.z + 0.22,
        height: 0.95,
        kind: 'wall',
        label: 'Sidewalk Bollard',
      });
    }
  }

  // Solid Bridge Stone Parapet Guardrails (keep cars & pedestrians safely on bridge decks)
  for (const br of TALAS_RIVER_BRIDGES) {
    const dx = br.x2 - br.x1;
    const dz = br.z2 - br.z1;
    const len = Math.hypot(dx, dz);
    const yaw = Math.atan2(dx, dz);
    const mx = (br.x1 + br.x2) * 0.5;
    const mz = (br.z1 + br.z2) * 0.5;
    const halfW = br.width * 0.5 + 0.8;
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    for (const [side, suffix] of [
      [-1, 'left'],
      [1, 'right'],
    ] as const) {
      const px = mx + side * halfW * cos;
      const pz = mz - side * halfW * sin;
      boxes.push({
        id: `${br.id}_parapet_${suffix}`,
        minX: px - 0.45,
        maxX: px + 0.45,
        minZ: pz - len * 0.5,
        maxZ: pz + len * 0.5,
        height: 1.15,
        kind: 'wall',
        label: `${br.name} Guardrail`,
        yaw,
      });
    }
  }

  return boxes;
}

export const TARAZ_MISSIONS: MissionDef[] = [
  {
    id: 'm1_city_courier',
    title: 'Back in Town',
    subtitle: 'Deliver the parcels along the southern arterial roads before time runs out.',
    district: 'Southside → East Bank',
    type: 'courier',
    rewardKzt: 45000,
    timeLimitSec: 240,
    startX: -43,
    startZ: 502,
    checkpoints: [
      { id: 'cp1', label: 'South junction', x: 444.4, z: 236.9, radius: 11 },
      { id: 'cp2', label: 'Eastern approach', x: 785.7, z: -25.2, radius: 12 },
      { id: 'cp3', label: 'Riverside', x: 1027.7, z: -308.2, radius: 11 },
    ],
  },
  {
    id: 'm2_bazaar_supply',
    title: 'Market Express',
    subtitle: 'Pick up the archives at the market and bring them across town.',
    district: 'Market → West Side',
    type: 'supply_run',
    rewardKzt: 65000,
    timeLimitSec: 350,
    startX: 722,
    startZ: -979,
    checkpoints: [
      { id: 'cp1', label: 'Eastern pickup', x: 715, z: -939, radius: 11 },
      { id: 'cp2', label: 'North turn', x: 695.7, z: -1107.7, radius: 12 },
      { id: 'cp3', label: 'Crossroads', x: 583.3, z: -1355.8, radius: 12 },
      { id: 'cp4', label: 'West junction', x: -775.5, z: -1168.8, radius: 12 },
    ],
  },
  {
    id: 'm3_talas_interceptor',
    title: 'Talas Bridge Interceptor',
    subtitle: 'Ram & disable the rogue smuggler coupe near Zhaugash Batyr Bridge',
    district: 'Zhaugash Batyr · Talas River',
    type: 'interceptor',
    rewardKzt: 90000,
    timeLimitSec: 260,
    startX: 1233,
    startZ: -438,
    checkpoints: [
      {
        id: 'cp_intercept',
        label: 'Intercept Target Coupe',
        x: 1332,
        z: -454,
        radius: 12,
      },
    ],
  },
  {
    id: 'm4_silk_road_sprint',
    title: 'Tole Bi Grand Boulevard Trial',
    subtitle: 'Hit all 5 high-speed Taraz arterial checkpoints before the clock hits zero',
    district: 'Citywide Boulevard Loop',
    type: 'time_trial',
    rewardKzt: 120000,
    timeLimitSec: 320,
    startX: -108,
    startZ: -1199,
    checkpoints: [
      { id: 'cp1', label: 'Zhambyl & Tole Bi', x: -776, z: -1169, radius: 12 },
      {
        id: 'cp2',
        label: 'Zheltoksan & Suleimenov',
        x: -402,
        z: -1374,
        radius: 12,
      },
      {
        id: 'cp3',
        label: 'Abai & Suleimenov Hub',
        x: 39,
        z: -1287,
        radius: 12,
      },
      { id: 'cp4', label: 'East junction', x: 1087.3, z: -977.5, radius: 13 },
      {
        id: 'cp5',
        label: 'Zhaugash Batyr Bridge',
        x: 1332,
        z: -454,
        radius: 13,
      },
    ],
  },
];

export const TRAFFIC_LOOP_WAYPOINTS = city.traffic.map(point);

function distPointToSeg(px: number, pz: number, x1: number, z1: number, x2: number, z2: number): number {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const len2 = dx * dx + dz * dz;
  if (len2 < 1e-4) return Math.hypot(px - x1, pz - z1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (pz - z1) * dz) / len2));
  return Math.hypot(px - (x1 + t * dx), pz - (z1 + t * dz));
}

export function getStreetNameAt(x: number, z: number): string {
  if (Math.hypot(x - ARRIVAL_POS.x, z - ARRIVAL_POS.z) < 24) return 'Taraz Railway Station';
  if (Math.hypot(x - ABAI_ROUNDABOUT.x, z - ABAI_ROUNDABOUT.z) <= ABAI_ROUNDABOUT.outerRadius + 4) {
    return 'Abai / Kosheney Roundabout';
  }
  for (const br of TALAS_RIVER_BRIDGES) {
    if (distPointToSeg(x, z, br.x1, br.z1, br.x2, br.z2) < br.width * 0.75) {
      return br.name;
    }
  }
  if (Math.abs(x - getTalasRiverCenterX(z)) < TALAS_RIVER_HALF_WIDTH + 4) {
    return 'Talas River';
  }

  let bestName: string | null = null;
  let bestDist = 14;
  for (const r of roadsByCell.at(x, z)) {
    const d = distPointToSeg(x, z, r.x1, r.z1, r.x2, r.z2);
    if (d < r.width * 0.68 && d < bestDist) {
      bestDist = d;
      bestName = r.name;
    }
  }
  if (bestName) return bestName;

  if (x > getTalasRiverCenterX(z)) return 'Aulie-Ata East Bank';
  return 'Taraz';
}

export const RESPRAY_COLORS: Array<{ name: string; hex: number }> = [
  { name: 'Astana Cobalt', hex: 0x1d4ed8 },
  { name: 'Steppe Emerald', hex: 0x0f766e },
  { name: 'Silk Road Gold', hex: 0xd97706 },
  { name: 'Alatau Crimson', hex: 0xb91c1c },
  { name: 'Obsidian Matte', hex: 0x1e293b },
  { name: 'Pearl Ivory', hex: 0xe2e8f0 },
];

export const TARAZ_PAYNSPRAYS: PayNSprayDef[] = [
  {
    id: 'pns_abai',
    name: 'Abai Auto Service · Tulpar Garage',
    x: 71,
    z: 361,
    radius: 6.5,
  },
  {
    id: 'pns_baizak',
    name: 'Tole Bi Auto Service · Tulpar Garage',
    x: 232,
    z: -1215,
    radius: 6.5,
  },
];

export const TARAZ_STUNT_RAMPS: StuntRampDef[] = [
  {
    id: 'ramp_west',
    label: 'West Side Jump',
    x: 76,
    z: -1222,
    yaw: Math.PI / 2,
    width: 5.8,
    length: 9.0,
    height: 2.2,
  },
  {
    id: 'ramp_freight_yard',
    label: 'Vokzal Freight Leap',
    x: 269,
    z: 293,
    yaw: -Math.PI / 2,
    width: 5.8,
    length: 9.0,
    height: 2.2,
  },
  {
    id: 'ramp_steppe_park_1',
    label: 'Steppe East Stunt Launch',
    x: 1711,
    z: -738,
    yaw: 0,
    width: 6.0,
    length: 9.5,
    height: 2.3,
  },
  {
    id: 'ramp_steppe_park_2',
    label: 'Steppe Return Launch',
    x: 1748,
    z: -683,
    yaw: Math.PI,
    width: 6.0,
    length: 9.5,
    height: 2.3,
  },
  {
    id: 'ramp_east',
    label: 'Baryskhan Steppe Ramp',
    x: 1720,
    z: -2060,
    yaw: Math.PI / 2,
    width: 5.8,
    length: 9.0,
    height: 2.25,
  },
];

export const TARAZ_COLLECTIBLES: CollectibleDef[] = [
  { id: 'coin_vokzaly', label: 'Southside Silk Token', x: 4, z: 512 },
  { id: 'coin_route_1', label: 'Roadside Token 1', x: 158.3, z: 410.5 },
  { id: 'coin_route_2', label: 'Roadside Token 2', x: 729.8, z: 30.7 },
  { id: 'coin_route_3', label: 'Roadside Token 3', x: 954.3, z: -241.1 },
  { id: 'coin_route_4', label: 'Roadside Token 4', x: 1016.8, z: -299.7 },
  { id: 'coin_route_5', label: 'Roadside Token 5', x: 1227.2, z: -498.7 },
  { id: 'coin_route_6', label: 'Roadside Token 6', x: 1179.0, z: -845.4 },
  { id: 'coin_route_7', label: 'Roadside Token 7', x: 1087.3, z: -977.5 },
  { id: 'coin_route_8', label: 'Roadside Token 8', x: 646.0, z: -1188.0 },
  { id: 'coin_route_9', label: 'Roadside Token 9', x: -776.3, z: -1133.8 },
  { id: 'coin_route_10', label: 'Roadside Token 10', x: -443.1, z: -277.0 },
  { id: 'coin_route_11', label: 'Roadside Token 11', x: -269.7, z: -55.6 },
  { id: 'coin_gym', label: 'Gym Token', x: -187, z: -835 },
];

export const SIDEJOB_DESTINATIONS: Array<{
  label: string;
  x: number;
  z: number;
}> = [
  { label: 'Baluan Sholak', x: -26, z: 496 },
  { label: 'South junction', x: 444.4, z: 236.9 },
  { label: 'Eastern approach', x: 785.7, z: -25.2 },
  { label: 'Riverside', x: 1027.7, z: -308.2 },
  { label: 'North turn', x: 695.7, z: -1107.7 },
  { label: 'Crossroads', x: 583.3, z: -1355.8 },
  { label: 'East pickup', x: 715, z: -939 },
];

export const TARAZ_PICKUPS: CityPickupDef[] = [
  {
    id: 'bribe_talas',
    kind: 'bribe',
    label: 'Police Bribe (-1 ★)',
    x: 1115,
    z: -615,
  },
  {
    id: 'bribe_zhambyl',
    kind: 'bribe',
    label: 'Police Bribe (-1 ★)',
    x: -515,
    z: -1219,
  },
  {
    id: 'bribe_vokzal',
    kind: 'bribe',
    label: 'Police Bribe (-1 ★)',
    x: 20,
    z: 495,
  },
  {
    id: 'armor_bazaar',
    kind: 'armor',
    label: 'Body Armor (+100%)',
    x: 664,
    z: -966,
  },
  {
    id: 'health_clinic',
    kind: 'health',
    label: 'First Aid (+HP)',
    x: 130,
    z: -1735,
  },
];

export const TARAZ_STREET_RACE_START = {
  ...point(city.race[0]),
  radius: 12,
  label: 'Taraz Midnight Grand Prix',
};
export const TARAZ_STREET_RACE_CHECKPOINTS = [...city.race.slice(1), city.race[0]].map((p, i) => ({
  ...point(p),
  label: i === city.race.length - 1 ? 'Abai Finish' : getStreetNameAt(p[0], p[1]),
}));

export function formatGameClock(hours: number): string {
  const hNorm = ((hours % 24) + 24) % 24;
  const hh = Math.floor(hNorm);
  const mm = Math.floor((hNorm - hh) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

// Keep clear areas for players, NPC paths, stunt landings and the arrival shot.
// The same accepted lots feed rendering, both maps and physical collisions.
function populateCity() {
  const reserved = buildCollisionAABBs();
  const grid = collisionIndex(reserved);
  function rect(x: number, z: number, w: number, d: number, yaw = 0): AABB {
    return {
      minX: x - w / 2,
      maxX: x + w / 2,
      minZ: z - d / 2,
      maxZ: z + d / 2,
      yaw,
      id: 'reserved',
      height: 0,
      kind: 'wall',
    };
  }
  function clear(box: AABB, x: number, z: number, r: number) {
    for (const other of grid.range(x, z, r)) if (doAABBsOverlap(box, other, 0.65)) return false;
    return true;
  }
  // Forecourts of the landmarks, and a footpath from the nearest street to each door.
  const path = (a: { x: number; z: number }, b: { x: number; z: number }) => {
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    return rect((a.x + b.x) / 2, (a.z + b.z) / 2, 2.4, len, Math.atan2(b.x - a.x, b.z - a.z));
  };
  for (const site of LANDMARKS) {
    for (const [u, v, w, d] of site.open) {
      const p = sitePoint(site, u, v);
      indexBox(grid, rect(p.x, p.z, w, d, site.yaw));
    }
    const door = sitePoint(site, ...site.door),
      bend = site.turn && sitePoint(site, ...site.turn);
    if (bend) indexBox(grid, path(bend, door));
    indexBox(grid, path(nearestStreet(door), bend ?? door));
  }
  // Keep the halls and their approaches clear when allocating lots and street trees.
  for (const r of INTERIORS) {
    if (r.kind !== 'coffee') indexBox(grid, rect(r.x, r.z, r.w, r.d, r.yaw));
    const door = doorPoint(r);
    indexBox(grid, rect(door.x + 2 * Math.sin(r.yaw), door.z + 2 * Math.cos(r.yaw), 7, 7, r.yaw));
  }
  for (const p of [...TARAZ_VENUES, ...TARAZ_COLLECTIBLES, ...TARAZ_PICKUPS, ...SIDEJOB_DESTINATIONS])
    indexBox(grid, rect(p.x, p.z, 8, 8));
  for (const [x, z, w, d] of TARAZ_COURTYARDS) indexBox(grid, rect(x, z, w, d));
  for (const p of TARAZ_STUNT_RAMPS) indexBox(grid, rect(p.x, p.z, 16, 36, p.yaw));
  for (const p of TARAZ_PAYNSPRAYS) indexBox(grid, rect(p.x, p.z, 16, 24));
  for (const [x, z, w, d] of [
    [-16, 495, 156, 142],
    [664, -945, 66, 60],
    [-199, -845, 42, 38],
    [-275, -561, 38, 32],
    [-563, -1391, 50, 42],
    [143, -1735, 40, 40],
  ])
    indexBox(grid, rect(x, z, w, d));

  for (const [x, z, w, d, h, yaw, id] of city.lots) {
    const box = rect(x, z, w, d, yaw);
    if (!clear(box, x, z, Math.hypot(w, d) / 2 + 1)) continue;
    indexBox(grid, box);
    TARAZ_BUILDINGS.push({
      id: 'osm_' + id,
      x,
      z,
      w,
      d,
      h,
      yaw,
      style: h > 11 ? 'soviet_panel' : h < 7 ? 'shop_row' : 'terracotta_modern',
      color: [0xdecdb7, 0xd6d0c4, 0xb9c5c8, 0xe3c098, 0xc9b19b][id % 5],
      accentColor: [0x7c5445, 0x375766, 0x526764, 0x806e5c][id % 4],
    });
  }
  function plant(x: number, z: number, lampYaw?: number) {
    // Keep the running line and its parallel rail free of trunks and poles.
    for (let i = 1; i < TARAZ_RAILWAY_PATH.length; i++) {
      const a = TARAZ_RAILWAY_PATH[i - 1],
        b = TARAZ_RAILWAY_PATH[i];
      const dx = b.x - a.x,
        dz = b.z - a.z;
      const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)));
      if (Math.hypot(x - a.x - dx * t, z - a.z - dz * t) < 8.1) return;
    }
    const box = rect(x, z, 2.6, 2.6);
    if (
      x < minX + 3 ||
      x > maxX - 3 ||
      z < minZ + 3 ||
      z > maxZ - 3 ||
      isPointInTalasRiver(x, z, 5) ||
      !clear(box, x, z, 4)
    )
      return;
    for (const r of roadsByCell.at(x, z)) {
      const dist = distPointToSeg(x, z, r.x1, r.z1, r.x2, r.z2);
      if (dist < r.width / 2 + 2) return;
      if (
        lampYaw !== undefined &&
        dist < 11 &&
        distPointToSeg(x + 2 * Math.sin(lampYaw), z + 2 * Math.cos(lampYaw), r.x1, r.z1, r.x2, r.z2) >
          dist - 1.1
      )
        return;
    }
    indexBox(grid, box);
    if (lampYaw === undefined) TARAZ_TREES.push([x, z]);
    else TARAZ_STREETLIGHTS.push([x, z, lampYaw]);
  }
  for (const r of TARAZ_ROADS) {
    if (r.isBridge) continue;
    const dx = r.x2 - r.x1,
      dz = r.z2 - r.z1,
      len = Math.hypot(dx, dz);
    const nx = dz / len,
      nz = -dx / len;
    const count = Math.floor(len / (r.width >= 8 ? 21 : 42));
    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count;
      for (const side of [-1, 1]) {
        const lamp = r.width >= 8 && i % 2 === 0;
        const offset = (r.width / 2 + (lamp ? 2.6 : 5)) * side;
        plant(
          r.x1 + t * dx + offset * nx,
          r.z1 + t * dz + offset * nz,
          lamp ? Math.atan2(-side * nx, -side * nz) : undefined
        );
      }
    }
  }
  // Fill the parks last, leaving the doorsteps and footpaths of the shops around them open.
  for (const b of BUSINESSES) {
    const door = { x: b.x + 2 * Math.sin(b.yaw), z: b.z + 2 * Math.cos(b.yaw) };
    indexBox(grid, path(nearestStreet(door), door));
    indexBox(grid, rect(door.x, door.z, 9, 9));
  }
  for (const g of GROUNDS) {
    if (g.kind !== 'park') continue;
    const xs = g.edge.map((p) => p[0]),
      zs = g.edge.map((p) => p[1]);
    let i = 0;
    for (let x = Math.min(...xs) + 4; x < Math.max(...xs); x += 12)
      for (let z = Math.min(...zs) + 4; z < Math.max(...zs); z += 12) {
        i++;
        const px = x + ((i * 47) % 13) * 0.5 - 3,
          pz = z + ((i * 31) % 11) * 0.6 - 3;
        if (i % 6 && inGround(g, px, pz)) plant(px, pz);
      }
  }
}
function nearestStreet(p: { x: number; z: number }) {
  let best = Infinity,
    at = p;
  for (const r of TARAZ_ROADS) {
    const dx = r.x2 - r.x1,
      dz = r.z2 - r.z1;
    const t = Math.max(0, Math.min(1, ((p.x - r.x1) * dx + (p.z - r.z1) * dz) / (dx * dx + dz * dz)));
    const q = { x: r.x1 + t * dx, z: r.z1 + t * dz },
      d = Math.hypot(p.x - q.x, p.z - q.z);
    if (d < best) {
      best = d;
      at = q;
    }
  }
  return at;
}
populateCity();
for (const r of INTERIORS) {
  const lot = TARAZ_BUILDINGS.find((b) => b.id === r.id);
  if (lot) Object.assign(lot, { w: r.w, d: r.d, h: r.h, yaw: r.yaw, label: r.name });
  else
    TARAZ_BUILDINGS.push({
      ...r,
      label: r.name,
      style: 'civic_limestone',
      color: 0xe2d9c5,
      accentColor: 0x235b76,
    });
  const coffee = r.kind === 'coffee';
  TARAZ_VENUES.push({
    id: 'inside_' + r.id,
    name: r.name,
    ...activityPoint(r),
    kind: coffee ? 'cafe' : 'landmark',
    radius: 3.05,
    prompt: coffee ? '[E] Order coffee · ₸450' : '[E] ' + r.feature,
    actionToast: r.visit,
    cashDelta: coffee ? -450 : 0,
    hpRestore: coffee ? 38 : 0,
    scoreBonus: coffee ? 180 : 0,
  });
}

// Attach storefronts after allocating the city lots. Reserving them earlier
// would remove their own backing buildings during the layout pass.
export const LOCAL_PLACES: TarazLandmark[] = [];
for (const b of BUSINESSES) {
  const x = b.x + 2 * Math.sin(b.yaw),
    z = b.z + 2 * Math.cos(b.yaw);
  const [category, verb, price, gain] = (
    {
      gym: ['Sports club', 'Train', 550, 95],
      shop: ['Shop', 'Browse', 350, 10],
      cafe: ['Café', 'Take a break', 450, 38],
      restaurant: ['Restaurant', 'Dine', 850, 80],
    } as const
  )[b.kind];
  const id = 'local_' + b.osm;
  TARAZ_VENUES.push({
    id,
    name: b.name,
    x,
    z,
    kind: b.kind,
    radius: 3.8,
    prompt: '[E] ' + verb + ' · ' + b.name + '  −₸' + price,
    actionToast: b.name + ' · ' + category + '  +' + gain + ' HP  −₸' + price,
    cashDelta: -price,
    hpRestore: gain,
    scoreBonus: 180,
  });
  let street = getStreetNameAt(x, z),
    distance = 48;
  for (const r of roadsByCell.range(x, z, 48)) {
    const d = distPointToSeg(x, z, r.x1, r.z1, r.x2, r.z2);
    if (d < distance && r.name) {
      distance = d;
      street = r.name;
    }
  }
  LOCAL_PLACES.push({
    id,
    name: b.name,
    kazakhName: category,
    district: street,
    x,
    z,
    ...worldToLatLng(x, z),
    radius: 4,
    description: street + ' · [E] ' + verb + '  ₸' + price,
  });
}

const entrance = stationPoint(0, -28);
export const CITY_GUIDE: TarazLandmark[] = [
  {
    id: 'taraz_rail',
    name: 'Taraz Railway Station',
    kazakhName: 'Rail',
    district: 'Privokzalnaya',
    ...entrance,
    ...worldToLatLng(entrance.x, entrance.z),
    radius: 9,
    description: 'Тараз вокзалы · Walk through the central hall to reach platform 1.',
  },
  ...INTERIORS.map((r) => {
    const p = doorPoint(r);
    return {
      id: 'walk_' + r.id,
      name: r.name,
      kazakhName: 'Interiors',
      district: r.district,
      ...p,
      ...worldToLatLng(p.x, p.z),
      radius: 3,
      description: r.feature + ' · Walk in on foot. Press E at the back.',
    };
  }),
  // MART and Достық үйі are already listed as walk-in interiors.
  ...LANDMARKS.filter((s) => s.id !== 'mart_center' && s.id !== 'dostyk_house').map((s) => {
    const p = sitePoint(s, ...s.door);
    return {
      id: 'site_' + s.id,
      name: s.name,
      kazakhName: 'Landmarks',
      district: s.district,
      ...p,
      ...worldToLatLng(p.x, p.z),
      radius: 4,
      description: s.about,
    };
  }),
  ...LOCAL_PLACES.filter((p) => !INTERIORS.some((r) => r.name === p.name)),
];
