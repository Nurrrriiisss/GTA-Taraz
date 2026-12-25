import { LANDMARKS, sitePoint } from './landmarks';
import { CITY_GUIDE, roadsByCell, TARAZ_ROADS, WORLD_PLAY_BOUNDS as bounds } from './tarazMapData';
import type { HudSnapshot, RoadSegment } from './types';

type Point = { x: number; z: number };
type Node = Point & { edges: Map<Node, number> };
const vertices = new Map<string, Node>();
function vertex(x: number, z: number): Node {
  const key = x + ',' + z;
  let n = vertices.get(key);
  if (!n) {
    n = { x, z, edges: new Map() };
    vertices.set(key, n);
  }
  return n;
}
const length = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.z - a.z);
function ends(r: RoadSegment) {
  return [vertex(r.x1, r.z1), vertex(r.x2, r.z2)];
}
for (const r of TARAZ_ROADS) {
  const [a, b] = ends(r);
  a.edges.set(b, length(a, b));
  b.edges.set(a, length(a, b));
}

// Project onto the segment, not its nearest endpoint. Long avenues can span
// hundreds of metres between junctions.
export function streetAccess({ x, z }: Point) {
  let best = Infinity,
    point = { x, z },
    road = TARAZ_ROADS[0];
  const nearby = roadsByCell.range(x, z, 64);
  function consider(r: RoadSegment) {
    const dx = r.x2 - r.x1,
      dz = r.z2 - r.z1;
    const t = Math.max(0, Math.min(1, ((x - r.x1) * dx + (z - r.z1) * dz) / (dx * dx + dz * dz)));
    const px = r.x1 + dx * t,
      pz = r.z1 + dz * t;
    const d = (x - px) ** 2 + (z - pz) ** 2;
    if (d < best) {
      best = d;
      point = { x: px, z: pz };
      road = r;
    }
  }
  nearby.forEach(consider);
  if (best > 64 * 64) TARAZ_ROADS.forEach(consider);
  return { point, road };
}
export function inCity(p: Point) {
  return p.x >= bounds.minX && p.x <= bounds.maxX && p.z >= bounds.minZ && p.z <= bounds.maxZ;
}

// Bidirectional game streets. Only shared nodes permit turns, so an overpass
// cannot accidentally join the road below it.
export function driveRoute(from: Point, to: Point): Point[] {
  const start = streetAccess(from),
    goal = streetAccess(to);
  if (start.road === goal.road) return [start.point, goal.point];
  const distance = new Map<Node, number>(),
    previous = new Map<Node, Node>();
  const open = new Map<Node, number>();
  const targets = ends(goal.road);
  for (const n of ends(start.road)) {
    distance.set(n, length(n, start.point));
    open.set(n, distance.get(n)! + length(n, goal.point));
  }
  while (open.size) {
    let current: Node | undefined,
      lowest = Infinity;
    for (const [node, value] of open)
      if (value < lowest) {
        current = node;
        lowest = value;
      }
    if (!current) break;
    if (targets.includes(current)) {
      const path: Point[] = [goal.point];
      for (let n: Node | undefined = current; n; n = previous.get(n)) path.push({ x: n.x, z: n.z });
      path.push(start.point);
      return path.reverse();
    }
    open.delete(current);
    for (const [next, cost] of current.edges) {
      const d = distance.get(current)! + cost;
      if (d >= (distance.get(next) ?? Infinity)) continue;
      previous.set(next, current);
      distance.set(next, d);
      open.set(next, d + length(next, goal.point));
    }
  }
  return [];
}

// Final walking legs are separate from driving and patrol routes. These turns
// clear the tree, lamp or adjacent building between the road and the entrance.
const footTurns: Record<string, Point> = {
  walk_dostyk: { x: 535.7, z: -1019.8 },
  walk_mart: { x: 438.8, z: -1146.2 },
  local_4348126797: { x: -1658, z: -182 },
  local_4764579127: { x: 1073, z: -985 },
  local_4769494226: { x: 253, z: -2192 },
  local_6100203500: { x: -1117, z: -545 },
  local_6961472985: { x: 383, z: -2246 },
  local_10228161082: { x: 230, z: -1471 },
};
export function walkingLeg(to: Point): Point[] {
  const place = CITY_GUIDE.find((p) => Math.abs(to.x - p.x) < 0.001 && Math.abs(to.z - p.z) < 0.001);
  if (!place) return [];
  const site = LANDMARKS.find((s) => 'site_' + s.id === place.id);
  const turn = site?.turn ? sitePoint(site, ...site.turn) : footTurns[place.id];
  const door = { x: place.x, z: place.z };
  return [streetAccess(door).point, ...(turn ? [turn] : []), door];
}
export function activeDestination(hud: HudSnapshot) {
  return hud.activeMission
    ? {
        x: hud.activeMission.checkpointX,
        z: hud.activeMission.checkpointZ,
        color: '#22d3ee',
      }
    : hud.sideJob
      ? { x: hud.sideJob.targetX, z: hud.sideJob.targetZ, color: '#10b981' }
      : hud.customWaypoint
        ? { ...hud.customWaypoint, color: '#c084fc' }
        : null;
}

// Ambient drivers walk the same street graph. Junction degree separates a real
// crossing from a joint between two pieces of one avenue.
export type RoadNode = Node;
export const roadEnds = (r: RoadSegment) => ends(r) as [Node, Node];
export function junctionDegree(x: number, z: number) {
  return vertices.get(x + ',' + z)?.edges.size ?? 0;
}
const widths = new Map<string, number>();
for (const r of TARAZ_ROADS) {
  const a = r.x1 + ',' + r.z1,
    b = r.x2 + ',' + r.z2;
  widths.set(a + '|' + b, r.width);
  widths.set(b + '|' + a, r.width);
}
export const linkWidth = (a: Point, b: Point) => widths.get(a.x + ',' + a.z + '|' + b.x + ',' + b.z) ?? 6;
