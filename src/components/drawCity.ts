import {
  ABAI_ROUNDABOUT,
  TALAS_RIVER_POINTS,
  TALAS_RIVER_HALF_WIDTH,
  TARAZ_COURTYARDS,
  TARAZ_RAILWAY_PATH,
  TARAZ_ROADS,
  WORLD_PLAY_BOUNDS,
  buildCollisionAABBs,
} from '../game/tarazMapData';
import { GROUNDS } from '../game/landmarks';
import { CREWS, ZONES } from '../game/streetPlaces';
import { activeDestination, driveRoute, walkingLeg } from '../game/navigation';
import type { HudSnapshot } from '../game/types';

// Cache geometry, not pixels, so rotation and zoom stay sharp.
let footprints: ReturnType<typeof buildCollisionAABBs> | undefined;
function buildLayers(cx = 0, cz = 0, reach = Infinity) {
  const streets = new Map<number, Path2D>();
  for (const r of TARAZ_ROADS) {
    const margin = reach + r.width;
    if (
      Math.min(r.x1, r.x2) > cx + margin ||
      Math.max(r.x1, r.x2) < cx - margin ||
      Math.min(r.z1, r.z2) > cz + margin ||
      Math.max(r.z1, r.z2) < cz - margin
    )
      continue;
    const path = streets.get(r.width) ?? new Path2D();
    path.moveTo(r.x1, r.z1);
    path.lineTo(r.x2, r.z2);
    streets.set(r.width, path);
  }
  const blocks = new Path2D(),
    sites = new Path2D();
  for (const b of (footprints ??= buildCollisionAABBs())) {
    if (b.kind === 'wall') continue;
    const w = b.maxX - b.minX,
      d = b.maxZ - b.minZ;
    const margin = reach + (w + d) / 2;
    if (Math.abs(b.minX + w / 2 - cx) > margin || Math.abs(b.minZ + d / 2 - cz) > margin) continue;
    const path = new Path2D();
    path.rect(-w / 2, -d / 2, w, d);
    (b.kind === 'landmark' ? sites : blocks).addPath(
      path,
      new DOMMatrix().translate(b.minX + w / 2, b.minZ + d / 2).rotate((-(b.yaw ?? 0) * 180) / Math.PI)
    );
  }
  const water = new Path2D(),
    rail = new Path2D();
  for (const p of TALAS_RIVER_POINTS) water.lineTo(p.x - TALAS_RIVER_HALF_WIDTH, p.z);
  for (const p of [...TALAS_RIVER_POINTS].reverse()) water.lineTo(p.x + TALAS_RIVER_HALF_WIDTH, p.z);
  water.closePath();
  for (const p of TARAZ_RAILWAY_PATH) rail.lineTo(p.x, p.z);
  return { streets, blocks, sites, water, rail };
}
let layers: ReturnType<typeof buildLayers> | undefined;
// Keep a local overscan window for the rotating radar, separate from the full map.
// Its half diagonal fits within one canvas width even after a 45 degree turn.
let radar:
  | {
      x: number;
      z: number;
      radius: number;
      paths: ReturnType<typeof buildLayers>;
    }
  | undefined;
function localLayers(x: number, z: number, radius: number) {
  if (!radar || radar.radius !== radius || Math.abs(x - radar.x) > radius || Math.abs(z - radar.z) > radius) {
    radar = { x, z, radius, paths: buildLayers(x, z, radius * 2) };
  }
  return radar.paths;
}

// The radar redraws ten times a second. Search the street graph again only after
// the player has moved a few metres or the destination has changed.
let cached:
  | {
      px: number;
      pz: number;
      tx: number;
      tz: number;
      path: ReturnType<typeof driveRoute>;
    }
  | undefined;
function routeTo(hud: HudSnapshot, target: { x: number; z: number }) {
  if (
    !cached ||
    Math.hypot(cached.tx - target.x, cached.tz - target.z) > 6 ||
    Math.hypot(cached.px - hud.playerX, cached.pz - hud.playerZ) > 5
  )
    cached = {
      px: hud.playerX,
      pz: hud.playerZ,
      tx: target.x,
      tz: target.z,
      path: driveRoute({ x: hud.playerX, z: hud.playerZ }, target),
    };
  return cached.path;
}

// The radar is a night chart, so it stays readable over bright paving. The full map is paper.
const PAPER = {
  land: '#e8e0cd',
  park: '#9cbb84',
  plaza: '#d5c8ae',
  water: '#3f9fb0',
  block: '#c2b9a6',
  site: '#d08a43',
  avenue: '#3a3f58',
  street: '#7c7b85',
  casing: '#312b45',
  foot: '#55307f',
};
const CHART: typeof PAPER = {
  land: '#222a45',
  park: '#2f6455',
  plaza: '#3a3f58',
  water: '#1f8f9c',
  block: '#36405f',
  site: '#d08a43',
  avenue: '#d9cba9',
  street: '#8c89a0',
  casing: '#11152a',
  foot: '#e0b8ff',
};
export function drawCity(
  ctx: CanvasRenderingContext2D,
  hud: HudSnapshot,
  x: number,
  z: number,
  scale: number,
  radarSize?: number
) {
  const { streets, blocks, sites, water, rail } = radarSize
    ? localLayers(x, z, radarSize / scale)
    : (layers ??= buildLayers());
  const { minX, maxX, minZ, maxZ } = WORLD_PLAY_BOUNDS,
    ink = radarSize ? CHART : PAPER;
  ctx.save();
  ctx.scale(scale, scale);
  ctx.translate(-x, -z);
  ctx.fillStyle = ink.land;
  ctx.fillRect(minX, minZ, maxX - minX, maxZ - minZ);
  ctx.beginPath();
  ctx.rect(minX, minZ, maxX - minX, maxZ - minZ);
  ctx.clip();
  ctx.fillStyle = ink.park;
  for (const [cx, cz, w, d] of TARAZ_COURTYARDS) ctx.fillRect(cx - w / 2, cz - d / 2, w, d);
  for (const g of GROUNDS) {
    ctx.fillStyle = g.kind === 'park' ? ink.park : ink.plaza;
    ctx.beginPath();
    for (const [gx, gz] of g.edge) ctx.lineTo(gx, gz);
    ctx.fill();
  }
  ctx.fillStyle = ink.water;
  ctx.fill(water);
  ctx.fillStyle = ink.block;
  ctx.fill(blocks);
  ctx.fillStyle = ink.site;
  ctx.fill(sites);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const [width, path] of streets) {
    ctx.lineWidth = Math.max(0.7 / scale, width);
    ctx.strokeStyle = width >= 8 ? ink.avenue : ink.street;
    ctx.stroke(path);
  }
  // Who runs which district. Contested ground pulses with the redraw.
  for (const zone of ZONES) {
    const [x0, z0, x1, z1] = zone.box,
      crew = CREWS[hud.street.turf[zone.id]];
    const hot = hud.street.war?.name === zone.name || hud.street.raid?.name === zone.name;
    ctx.globalAlpha = hot ? 0.34 : 0.17;
    ctx.fillStyle = hot ? '#e4502f' : crew.color;
    ctx.fillRect(x0, z0, x1 - x0, z1 - z0);
    ctx.globalAlpha = 0.5;
    ctx.strokeStyle = crew.color;
    ctx.lineWidth = 1.6 / scale;
    ctx.strokeRect(x0, z0, x1 - x0, z1 - z0);
  }
  ctx.globalAlpha = 1;
  const round = ABAI_ROUNDABOUT;
  ctx.fillStyle = ink.park;
  ctx.beginPath();
  ctx.arc(round.x, round.z, round.innerRadius, 0, 2 * Math.PI);
  ctx.fill();
  ctx.strokeStyle = '#895d44';
  ctx.lineWidth = 1.6 / scale;
  ctx.setLineDash([4 / scale, 3 / scale]);
  ctx.stroke(rail);
  ctx.setLineDash([]);
  const target = activeDestination(hud);
  if (target) {
    const route = routeTo(hud, target);
    ctx.beginPath();
    for (const p of route) ctx.lineTo(p.x, p.z);
    ctx.lineWidth = 5.5 / scale;
    ctx.strokeStyle = ink.casing;
    ctx.stroke();
    ctx.lineWidth = 3 / scale;
    ctx.strokeStyle = target.color;
    ctx.stroke();
    const foot = walkingLeg(target);
    if (foot.length && route.length) {
      ctx.beginPath();
      for (const p of foot) ctx.lineTo(p.x, p.z);
      ctx.setLineDash([2.1 / scale, 2.8 / scale]);
      ctx.lineWidth = 2.5 / scale;
      ctx.strokeStyle = ink.foot;
      ctx.stroke();
    }
  }
  ctx.restore();
}
