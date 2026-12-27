import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { storefront } from './architecture';
import { districtKey, partitionInstances } from './cityMeshes';
import { lampLight, lotShadows, shadeTrees } from './districtLight';
import { buildInterior } from './interiorMeshes';
import { INTERIORS } from './interiors';
import { buildExpress } from './express';
import { Forge } from './forge';
import { buildGrounds, buildLandmarks } from './landmarkMeshes';
import {
  buildCityPickupMesh,
  buildInstancedParkBenches,
  buildInstancedUrbanProps,
  buildMergedTarazBuildings,
  buildPayNSprayBay,
  buildSafehouseMarker,
  buildSilkTokenMesh,
  buildStreetRaceMarker,
  buildStuntRampMesh,
} from './models';
import { junctionDegree } from './navigation';
import { BUSINESSES } from './places';
import { withAir } from './render/atmosphere';
import { residentialBlocks } from './render/facades';
import { buildFarCity } from './render/farcity';
import { buildTrees } from './render/greenery';
import { buildRiver } from './render/river';
import type { Stage } from './render/stage';
import { buildStation } from './station';
import {
  ABAI_ROUNDABOUT,
  roadsByCell,
  SAFEHOUSE_POS,
  TALAS_RIVER_BRIDGES,
  TALAS_RIVER_HALF_WIDTH,
  TALAS_RIVER_POINTS,
  TARAZ_BENCHES,
  TARAZ_BUILDINGS,
  TARAZ_COLLECTIBLES,
  TARAZ_COURTYARDS,
  TARAZ_PAYNSPRAYS,
  TARAZ_PICKUPS,
  TARAZ_RAILWAY_PATH,
  TARAZ_ROADS,
  TARAZ_STREET_RACE_START,
  TARAZ_STREETLIGHTS,
  TARAZ_STUNT_RAMPS,
  TARAZ_TREES,
  TARAZ_URBAN_PROPS,
} from './tarazMapData';
import type { ProceduralTextureSet } from './textures';

export interface City {
  /** The chase camera collides with these. */
  obstacles: T.Object3D[];
  blocks: T.InstancedMesh[];
  train: T.Group;
  collectibles: Record<string, T.Group>;
  pickups: Record<string, T.Group>;
  safehouse: T.Group;
  race: T.Group;
}
const item = new T.Object3D();
const place = (x: number, y: number, z: number, yaw = 0, sx = 1, sy = 1, sz = 1) => {
  item.position.set(x, y, z);
  item.rotation.set(0, yaw, 0);
  item.scale.set(sx, sy, sz);
  item.updateMatrix();
  return item.matrix;
};
function distToSegment(px: number, pz: number, x1: number, z1: number, x2: number, z2: number) {
  const dx = x2 - x1,
    dz = z2 - z1,
    len2 = dx * dx + dz * dz;
  if (len2 < 1e-5) return Math.hypot(px - x1, pz - z1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (pz - z1) * dz) / len2));
  return Math.hypot(px - (x1 + t * dx), pz - (z1 + t * dz));
}

/** Everything that stands still in Taraz, filed into the districts of the stage. */
export function buildCity(stage: Stage, textures: ProceduralTextureSet): City {
  const { scene, surfaces, districts, scenery } = stage,
    obstacles: T.Object3D[] = [];
  terrain(stage);
  river(stage);
  railway(stage);
  streets(stage);
  roundabout(stage);
  for (const [cx, cz, w, d] of TARAZ_COURTYARDS) {
    const lawn = new T.Mesh(new T.PlaneGeometry(w, d).rotateX(-Math.PI / 2), surfaces.park);
    lawn.position.set(cx, -0.02, cz);
    lawn.receiveShadow = true;
    scenery.add(lawn);
  }
  scenery.add(...buildGrounds(surfaces.park, surfaces.plaza, true));

  const open = new Set(INTERIORS.map((r) => r.id));
  for (const room of INTERIORS) {
    const group = buildInterior(room);
    scenery.add(group);
    obstacles.push(group);
  }
  const ordinary = TARAZ_BUILDINGS.filter((b) => !open.has(b.id) && b.id.startsWith('osm_'));
  const custom = buildMergedTarazBuildings(
    TARAZ_BUILDINGS.filter((b) => !open.has(b.id) && !b.id.startsWith('osm_')),
    textures,
    true
  );
  scenery.add(custom);
  obstacles.push(custom);
  const homes = residentialBlocks(ordinary);
  districts.add('solid', homes.blocks);
  districts.add('detail', homes.details);
  for (const shop of BUSINESSES) {
    if (open.has(shop.lot)) continue;
    const facade = storefront(shop.w, shop.name, shop.kind);
    facade.rotation.y = shop.yaw;
    facade.position.set(shop.x, 0, shop.z);
    scenery.add(facade);
  }
  for (const landmark of buildLandmarks(true)) {
    scenery.add(landmark);
    obstacles.push(landmark);
  }
  const terminal = buildStation();
  scenery.add(terminal);
  obstacles.push(terminal);

  for (const group of [
    buildInstancedParkBenches(TARAZ_BENCHES, true),
    buildInstancedUrbanProps(TARAZ_URBAN_PROPS, true),
  ])
    for (const m of [...group.children]) districts.add('detail', partitionInstances(m as T.InstancedMesh));

  const trees = buildTrees(TARAZ_TREES, textures.barkMap);
  districts.add('solid', trees.trunks);
  districts.add('leafy', trees.near);
  districts.add('plain', trees.far);
  districts.add('solid', streetLamps());
  districts.add('glow', lampLight(stage.night));
  districts.add('shade', [...shadeTrees(textures.contactShadowMap), ...lotShadows(TARAZ_BUILDINGS)]);
  const far = buildFarCity(ordinary, TARAZ_TREES, (x, z) => districts.indexAt(x, z), districts.flags);
  // Each square is dropped where the haze has swallowed it.
  scenery.add(...far.meshes);

  for (const p of TARAZ_PAYNSPRAYS) {
    const bay = buildPayNSprayBay(true);
    bay.position.set(p.x, 0, p.z);
    scenery.add(bay);
  }
  for (const ramp of TARAZ_STUNT_RAMPS) scenery.add(buildStuntRampMesh(ramp, true));
  districts.freeze();

  // What moves or comes and goes stays outside, in the hands of the engine.
  const train = buildExpress(true);
  scene.add(train);
  const small = <A extends { id: string; x: number; z: number }>(list: readonly A[], scale: number, build: (a: A) => T.Group) =>
    Object.fromEntries(
      list.map((a) => {
        const g = build(a);
        g.scale.setScalar(scale);
        g.position.set(a.x, 0, a.z);
        scene.add(g);
        return [a.id, g];
      })
    );
  const collectibles = small(TARAZ_COLLECTIBLES, 0.59, () => buildSilkTokenMesh());
  const pickups = small(TARAZ_PICKUPS, 0.58, (p) => buildCityPickupMesh(p.kind));
  const safehouse = buildSafehouseMarker();
  safehouse.position.set(SAFEHOUSE_POS.x, 0, SAFEHOUSE_POS.z);
  const race = buildStreetRaceMarker();
  race.position.set(TARAZ_STREET_RACE_START.x, 0, TARAZ_STREET_RACE_START.z);
  scene.add(safehouse, race);
  return { obstacles, blocks: homes.blocks, train, collectibles, pickups, safehouse, race };
}

/**
 * Cut a flat shape into squares. Triangles that are kilometres long lose their precision close to the
 * camera: as soon as it tilts a little, the ground would show through the streets that lie on it.
 */
export function cutUp(flat: T.BufferGeometry, cell = 240) {
  const at = flat.attributes.position,
    index = flat.index!,
    out: number[] = [];
  type Corner = [number, number];
  /** What is left of a convex outline on one side of a line across axis `k`. */
  const clip = (ring: Corner[], k: 0 | 1, line: number, above: boolean) => {
    const kept: Corner[] = [],
      inside = (p: Corner) => (above ? p[k] >= line : p[k] <= line);
    ring.forEach((p, i) => {
      const q = ring[(i + 1) % ring.length];
      if (inside(p)) kept.push(p);
      if (inside(p) !== inside(q)) {
        const t = (line - p[k]) / (q[k] - p[k]);
        kept.push(k ? [p[0] + (q[0] - p[0]) * t, line] : [line, p[1] + (q[1] - p[1]) * t]);
      }
    });
    return kept;
  };
  for (let i = 0; i < index.count; i += 3) {
    const tri = [0, 1, 2].map((j): Corner => [at.getX(index.getX(i + j)), at.getY(index.getX(i + j))]),
      from = (k: 0 | 1) => Math.floor(Math.min(...tri.map((p) => p[k])) / cell),
      to = (k: 0 | 1) => Math.ceil(Math.max(...tri.map((p) => p[k])) / cell);
    for (let a = from(0); a < to(0); a++) {
      const column = clip(clip(tri, 0, a * cell, true), 0, (a + 1) * cell, false);
      if (column.length < 3) continue;
      for (let b = from(1); b < to(1); b++) {
        const piece = clip(clip(column, 1, b * cell, true), 1, (b + 1) * cell, false);
        for (let j = 2; j < piece.length; j++) for (const p of [piece[0], piece[j - 1], piece[j]]) out.push(p[0], p[1], 0);
      }
    }
  }
  flat.dispose();
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(out, 3));
  g.setAttribute('normal', new T.Float32BufferAttribute(out.map((_, i) => (i % 3 === 2 ? 1 : 0)), 3));
  return g;
}

/** The steppe, and the ground of the city on both sides of the river. */
function terrain({ scenery, surfaces }: Stage) {
  const steppe = new T.Mesh(new T.PlaneGeometry(9000, 9000, 30, 30).rotateX(-Math.PI / 2), surfaces.ground);
  // Well below the river. A plane this large is too imprecise to sit just under the water.
  steppe.position.y = -0.9;
  const west = new T.Shape(),
    east = new T.Shape(),
    bank = TALAS_RIVER_POINTS,
    half = TALAS_RIVER_HALF_WIDTH;
  west.moveTo(-2060, 2700);
  for (const p of bank) west.lineTo(p.x - half, -p.z);
  west.lineTo(-2060, -1010);
  west.closePath();
  east.moveTo(bank[0].x + half, -bank[0].z);
  east.lineTo(3400, 2700);
  east.lineTo(3400, -1010);
  for (const p of [...bank].reverse()) east.lineTo(p.x + half, -p.z);
  east.closePath();
  const slabs = [west, east].map((shape) => {
    const m = new T.Mesh(cutUp(new T.ShapeGeometry(shape)).rotateX(-Math.PI / 2), surfaces.ground);
    m.position.y = -0.06;
    return m;
  });
  for (const m of [steppe, ...slabs]) {
    m.receiveShadow = true;
    // Last of all solid things: whatever stands on the ground has hidden most of it by then.
    m.renderOrder = m === steppe ? 61 : 60;
    scenery.fixed(m);
  }
}
function river({ river: water, scenery, surfaces }: Stage) {
  const { water: pieces, banks } = buildRiver(surfaces.water, surfaces.bank);
  water.push(...pieces);
  scenery.fixed(...pieces, ...banks);
  for (const br of TALAS_RIVER_BRIDGES) {
    const dx = br.x2 - br.x1,
      dz = br.z2 - br.z1,
      len = Math.hypot(dx, dz),
      half = br.width * 0.5 + 0.8;
    const parts = [
      new T.BoxGeometry(br.width + 2.4, 0.9, len).translate(0, -0.46, 0),
      ...[-1, 1].map((s) => new T.BoxGeometry(0.62, 0.95, len).translate(s * half, 0.45, 0)),
      ...[-1, 1].map((s) => new T.BoxGeometry(0.86, 0.16, len + 0.3).translate(s * half, 1.0, 0)),
    ];
    // Posts break up the long parapet.
    for (let k = -Math.floor(len / 9); k <= len / 9; k++)
      for (const s of [-1, 1])
        parts.push(new T.BoxGeometry(0.82, 1.2, 0.7).translate(s * half, 0.6, k * 4.4));
    const bridge = new T.Mesh(mergeGeometries(parts)!, surfaces.bank);
    parts.forEach((g) => g.dispose());
    bridge.position.set((br.x1 + br.x2) / 2, 0, (br.z1 + br.z2) / 2);
    bridge.rotation.y = Math.atan2(dx, dz);
    bridge.castShadow = bridge.receiveShadow = true;
    scenery.add(bridge);
  }
  // The railway crosses beside Baluan Sholak street.
  const yaw = Math.atan2(63, 4),
    f = new Forge(),
    long = 76,
    panels = 14,
    step = long / panels;
  f.ink(0x55606b, 0.75, 0.25).box(0, -0.47, 0, 12.6, 1.06, long);
  // Riveted trusses on both sides of the two tracks.
  for (const s of [-1, 1]) {
    const x = s * 6.15;
    f.ink(0x3f6a7d, 0.6, 0.35).slab(x, 0.42, 0, 0.36, 0.5, long, 0.05).slab(x, 4.1, 0, 0.34, 0.4, long - step * 2, 0.05);
    for (let i = 0; i <= panels; i++) {
      const z = -long / 2 + i * step,
        inner = i > 0 && i < panels;
      if (inner) f.rod([x, 0.5, z], [x, 4.1, z], 0.13, 0.13, 6);
      if (i === panels) continue;
      const up = i === 0 ? 1 : i === panels - 1 ? 0 : i % 2;
      f.rod([x, up ? 0.5 : 4.1, z], [x, up ? 4.1 : 0.5, z + step], 0.11, 0.11, 6);
    }
  }
  for (const z of [-15, 15]) f.ink(0x8d8576, 0.85).slab(0, -2.4, z, 13.4, 3, 2.6, 0.3);
  const bridge = f.mesh('Railway bridge');
  // Two tracks, so the middle lies beside the running line.
  bridge.position.set(1318.5 - Math.cos(yaw) * 2.85, 0, -388 + Math.sin(yaw) * 2.85);
  bridge.rotation.y = yaw;
  scenery.add(bridge);
}

/** Gravel, rails and sleepers of a line with a spare track beside it. */
function layTrack(path: readonly { x: number; z: number }[], surfaces: Stage['surfaces']) {
  const bed: T.BufferGeometry[] = [],
    steel: T.BufferGeometry[] = [],
    sleepers: T.Matrix4[] = [];
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i],
      b = path[i + 1],
      dx = b.x - a.x,
      dz = b.z - a.z,
      len = Math.hypot(dx, dz),
      yaw = Math.atan2(dx, dz);
    const to = (g: T.BufferGeometry) => g.applyMatrix4(place((a.x + b.x) / 2, 0, (a.z + b.z) / 2, yaw));
    bed.push(to(ballast(len + 2).translate(-2.85, 0, 0)));
    for (const x of [-1.1, 1.1, -4.4, -6.6]) {
      steel.push(to(new T.BoxGeometry(0.09, 0.1, len + 2).translate(x, 0.28, 0)));
      steel.push(to(new T.BoxGeometry(0.17, 0.04, len + 2).translate(x, 0.2, 0)));
    }
    for (let s = 0, n = Math.max(2, Math.floor(len / 1.9)); s < n; s++) {
      const t = (s + 0.5) / n;
      for (const x of [0, -5.5])
        sleepers.push(
          place(a.x + dx * t + Math.cos(yaw) * x, 0.15, a.z + dz * t - Math.sin(yaw) * x, yaw).clone()
        );
    }
  }
  const line = [
    new T.Mesh(mergeGeometries(bed)!, surfaces.ballast),
    new T.Mesh(
      mergeGeometries(steel)!,
      new T.MeshStandardMaterial({ color: 0x8d8f92, metalness: 0.9, roughness: 0.3 })
    ),
  ];
  [...bed, ...steel].forEach((g) => g.dispose());
  for (const m of line) m.receiveShadow = true;
  const ties = new T.InstancedMesh(
    new T.BoxGeometry(2.9, 0.12, 0.34),
    new T.MeshStandardMaterial({ color: 0x5a5148, roughness: 0.95 }),
    sleepers.length
  );
  sleepers.forEach((m, i) => ties.setMatrixAt(i, m));
  ties.receiveShadow = true;
  return { line, ties };
}
/** Two tracks of the TurkSib line. The spare one lies beyond the train, away from the platform. */
function railway({ scenery, districts, surfaces }: Stage) {
  const { line, ties } = layTrack(TARAZ_RAILWAY_PATH, surfaces);
  scenery.fixed(...line);
  districts.add('detail', partitionInstances(ties));
}
/** A bed of gravel with sloping shoulders. */
export function ballast(length: number) {
  const g = new T.BoxGeometry(11.4, 0.34, length),
    p = g.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) p.setX(i, p.getX(i) * 0.84);
  g.computeVertexNormals();
  return g.translate(0, -0.03, 0);
}

/** One mesh of asphalt, one of paving and one of paint per district. */
function streets({ districts, surfaces }: Stage) {
  interface Sheet {
    pos: number[];
    lane: number[];
    span: number[];
    index: number[];
  }
  const sheets = new Map<string, Sheet>();
  const sheet = (x: number, z: number) => {
    const key = districtKey(x, z);
    let s = sheets.get(key);
    if (!s) sheets.set(key, (s = { pos: [], lane: [], span: [], index: [] }));
    return s;
  };
  const corners = new Map<string, { x: number; z: number; radius: number }>();
  const paving = new T.InstancedMesh(
    new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    surfaces.pavement,
    TARAZ_ROADS.length
  );
  const paint: [T.Matrix4, number][] = [],
    yellow = 0xd9d4c6,
    white = 0xe2e8f0;
  const crossing = (x: number, z: number, skip: string, joinedTo: (typeof TARAZ_ROADS)[number]) =>
    roadsByCell.at(x, z).some((other) => {
      if (other.id === skip) return false;
      const touch = (px: number, pz: number) =>
        (other.x1 === px && other.z1 === pz) || (other.x2 === px && other.z2 === pz);
      const joined = touch(joinedTo.x1, joinedTo.z1) || touch(joinedTo.x2, joinedTo.z2);
      return distToSegment(x, z, other.x1, other.z1, other.x2, other.z2) < (joined ? 1.2 : other.width * 0.55);
    });
  let paved = 0;
  TARAZ_ROADS.forEach((road, i) => {
    const dx = road.x2 - road.x1,
      dz = road.z2 - road.z1,
      len = Math.hypot(dx, dz),
      yaw = Math.atan2(dx, dz),
      cx = (road.x1 + road.x2) / 2,
      cz = (road.z1 + road.z2) / 2,
      half = road.width / 2,
      nx = dz / len,
      nz = -dx / len;
    // Neighbours lie a hair apart in height, or their edges would flicker.
    if (!road.isBridge)
      paving.setMatrixAt(paved++, place(cx, -0.013 + (i % 7) * 0.0008, cz, yaw, road.width + 5.1, 1, len + 1.6));
    const s = sheet(cx, cz),
      base = s.pos.length / 3,
      y = 0.01 + (i % 6) * 0.0012;
    for (const [end, side] of [
      [0, -1],
      [0, 1],
      [1, -1],
      [1, 1],
    ]) {
      s.pos.push(road.x1 + dx * end + nx * half * side, y, road.z1 + dz * end + nz * half * side);
      s.lane.push(side * half);
      s.span.push(half);
    }
    s.index.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
    for (const p of [
      { x: road.x1, z: road.z1 },
      { x: road.x2, z: road.z2 },
    ]) {
      const key = p.x + ',' + p.z;
      if ((corners.get(key)?.radius ?? 0) < half) corners.set(key, { ...p, radius: half });
    }
    if (road.width < 8) return;
    // Avenues arrive as many short pieces, so measure from real crossings only: a joint between
    // two pieces of one street keeps its markings.
    const from = junctionDegree(road.x1, road.z1) !== 2 ? 9 : 0,
      to = len - (junctionDegree(road.x2, road.z2) !== 2 ? 9 : 0);
    const nearRing = (x: number, z: number) =>
      Math.hypot(x - ABAI_ROUNDABOUT.x, z - ABAI_ROUNDABOUT.z) < ABAI_ROUNDABOUT.outerRadius + 4;
    for (let k = 0, n = Math.max(1, Math.round(len / 10)); k < n; k++) {
      const along = ((k + 0.5) / n) * len;
      if (along < from || along > to) continue;
      const x = road.x1 + (dx * along) / len,
        z = road.z1 + (dz * along) / len;
      if (nearRing(x, z) || crossing(x, z, road.id, road)) continue;
      paint.push([place(x, 0.025, z, yaw, 0.2, 1, 4.2).clone(), yellow]);
    }
    // Edge lines in pieces, so a side street interrupts them.
    for (const side of [-1, 1])
      for (let a = from + 2; a < to - 2; a += 12) {
        const b = Math.min(to - 2, a + 12),
          mid = (a + b) / 2,
          x = road.x1 + (dx * mid) / len + nx * side * (half - 0.45),
          z = road.z1 + (dz * mid) / len + nz * side * (half - 0.45);
        if (b - a < 1 || nearRing(x, z) || crossing(x, z, road.id, road)) continue;
        paint.push([place(x, 0.024, z, yaw, 0.13, 1, b - a + 0.05).clone(), white]);
      }
  });
  // Round caps close the joints between pieces that meet at an angle.
  for (const { x, z, radius } of corners.values()) {
    const s = sheet(x, z),
      base = s.pos.length / 3;
    s.pos.push(x, 0.009, z);
    s.lane.push(0);
    s.span.push(0);
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      s.pos.push(x + Math.sin(a) * radius, 0.009, z + Math.cos(a) * radius);
      s.lane.push(0);
      s.span.push(0);
      s.index.push(base, base + 1 + k, base + 1 + ((k + 1) % 12));
    }
  }
  for (const [key, s] of sheets) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(s.pos, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(s.pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    g.setAttribute('lane', new T.Float32BufferAttribute(s.lane, 1));
    g.setAttribute('span', new T.Float32BufferAttribute(s.span, 1));
    g.setIndex(s.index);
    const mesh = new T.Mesh(g, surfaces.road);
    mesh.userData.district = key;
    mesh.receiveShadow = true;
    mesh.renderOrder = 40;
    districts.add('solid', [mesh]);
  }
  paving.count = paved;
  paving.receiveShadow = true;
  const strips = partitionInstances(paving);
  for (const m of strips) m.renderOrder = 50;
  districts.add('solid', strips);

  // Zebra crossings and stop lines where avenues meet.
  for (const r of TARAZ_ROADS) {
    if (r.width < 10 || r.isBridge || Math.hypot(r.x2 - r.x1, r.z2 - r.z1) <= 55) continue;
    const meet = roadsByCell
      .at(r.x2, r.z2)
      .filter((o) => (o.x1 === r.x2 && o.z1 === r.z2) || (o.x2 === r.x2 && o.z2 === r.z2));
    if (meet.length < 3) continue;
    const yaw = Math.atan2(r.x2 - r.x1, r.z2 - r.z1),
      fx = Math.sin(yaw),
      fz = Math.cos(yaw);
    const stripes = Math.floor((r.width - 1) / 1.1);
    for (let s = 0; s < stripes; s++) {
      const off = (s - (stripes - 1) / 2) * 1.1;
      paint.push([place(r.x2 - fx * 14 + fz * off, 0.028, r.z2 - fz * 14 - fx * off, yaw, 0.55, 1, 2.8).clone(), white]);
    }
    paint.push([
      place(r.x2 - fx * 17 - (fz * r.width) / 4, 0.028, r.z2 - fz * 17 + (fx * r.width) / 4, yaw, r.width / 2 - 0.7, 1, 0.38).clone(),
      white,
    ]);
  }
  const marks = new T.InstancedMesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), surfaces.paint, paint.length),
    tint = new T.Color();
  paint.forEach(([m, c], i) => {
    marks.setMatrixAt(i, m);
    marks.setColorAt(i, tint.setHex(c));
  });
  marks.receiveShadow = true;
  const painted = partitionInstances(marks);
  for (const m of painted) m.renderOrder = 30;
  districts.add('solid', painted);
}

/** Abai / Kosheney: the ring, its lane marking and the monument in the middle. */
function roundabout({ scenery, surfaces }: Stage) {
  const { x, z, innerRadius: inner, outerRadius: outer } = ABAI_ROUNDABOUT,
    lane = (inner + outer) / 2;
  const flat = (g: T.BufferGeometry, m: T.Material, y: number) => {
    const mesh = new T.Mesh(g.rotateX(-Math.PI / 2), m);
    mesh.position.set(x, y, z);
    mesh.receiveShadow = true;
    scenery.add(mesh);
  };
  flat(new T.RingGeometry(inner - 0.5, outer + 1.5, 48), surfaces.ring, 0.02);
  flat(new T.RingGeometry(lane - 0.1, lane + 0.1, 48), surfaces.paint, 0.026);
  flat(new T.CircleGeometry(inner - 0.45, 32), surfaces.park, 0.43);
  const solid = (g: T.BufferGeometry, m: T.Material, y: number) => {
    const mesh = new T.Mesh(g, m);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    scenery.add(mesh);
  };
  solid(new T.CylinderGeometry(inner, inner + 0.45, 0.42, 32), surfaces.bank, 0.21);
  solid(
    new T.CylinderGeometry(2.6, 3.2, 1.4, 8),
    new T.MeshStandardMaterial({ color: 0xe5d7be, roughness: 0.65 }),
    1.1
  );
  solid(
    new T.ConeGeometry(1.1, 4.4, 8),
    new T.MeshStandardMaterial({ color: 0x0e86a4, roughness: 0.3, metalness: 0.35 }),
    4
  );
}

/** Pole, arm and lamp in one piece. The glass lights up by itself when it gets dark. */
function streetLamps() {
  const piece = (g: T.BufferGeometry, color: number, lit: number) => {
    const n = g.attributes.position.count,
      c = new T.Color(color);
    g.setAttribute('color', new T.Float32BufferAttribute(Array(n).fill([c.r, c.g, c.b]).flat(), 3));
    g.setAttribute('lit', new T.Float32BufferAttribute(Array(n).fill(lit), 1));
    return g;
  };
  const shape = mergeGeometries([
    piece(new T.CylinderGeometry(0.075, 0.13, 6.6, 7).translate(0, 3.3, 0), 0x2c343d, 0),
    piece(new T.CylinderGeometry(0.17, 0.2, 0.7, 7).translate(0, 0.35, 0), 0x20262d, 0),
    piece(new T.BoxGeometry(0.09, 0.09, 2.2).translate(0, 6.5, 1.05), 0x2c343d, 0),
    piece(new T.BoxGeometry(0.36, 0.12, 0.62).translate(0, 6.47, 1.95), 0x2c343d, 0),
    piece(new T.BoxGeometry(0.28, 0.06, 0.5).translate(0, 6.38, 1.95), 0xfff5d6, 1),
  ])!;
  const m = new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.6, roughness: 0.42 });
  m.name = 'street lamp';
  m.onBeforeCompile = (s) => {
    withAir(s);
    s.vertexShader = ('attribute float lit;varying float vLit;\n' + s.vertexShader).replace(
      '#include <uv_vertex>',
      '#include <uv_vertex>\nvLit=lit;'
    );
    s.fragmentShader = ('varying float vLit;\n' + s.fragmentShader).replace(
      '#include <emissivemap_fragment>',
      'totalEmissiveRadiance+=vLit*vec3(1.,.62,.3)*(.15+uAir.x*11.);\n#include <emissivemap_fragment>'
    );
  };
  m.customProgramCacheKey = () => 'taraz-lamp';
  const lamps = new T.InstancedMesh(shape, m, TARAZ_STREETLIGHTS.length);
  TARAZ_STREETLIGHTS.forEach(([x, z, yaw], i) => lamps.setMatrixAt(i, place(x, 0, z, yaw)));
  lamps.castShadow = lamps.receiveShadow = true;
  return partitionInstances(lamps);
}
