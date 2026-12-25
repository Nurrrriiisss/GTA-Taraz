import * as T from 'three';
import { TARAZ_ROADS, roadsByCell, doAABBsOverlap, isPointInTalasRiver } from './tarazMapData';
import { collisionIndex, SpatialIndex } from './spatial';
import { Sculpt, type Ring } from './sculpt';
import { NPC_APPEARANCES } from './people';
import type { VehicleState } from './types';
import { counterPose, flinch, resident, residentOutfit } from './combat';
import type { WorldSimState } from './vehiclePhysics';
import type { AABB, NpcState } from './types';
import { INTERIORS, roomPoint } from './interiors';
import { BUSINESSES } from './places';

type Walk = { x: number; z: number; dx: number; dz: number; len: number; id: number };
type Point = { x: number; z: number };
export function crowdPaths(boxes: AABB[]) {
  const grid = collisionIndex(boxes),
    routes: Walk[] = [];
  const body = { id: 'foot', kind: 'wall' as const, minX: 0, maxX: 0, minZ: 0, maxZ: 0, height: 2 };
  function valid(x: number, z: number) {
    body.minX = body.maxX = x;
    body.minZ = body.maxZ = z;
    for (const b of grid.at(x, z)) if (doAABBsOverlap(body, b, 0.6)) return false;
    for (const r of roadsByCell.at(x, z)) {
      const u = r.x2 - r.x1,
        v = r.z2 - r.z1;
      const t = Math.min(1, Math.max(0, ((x - r.x1) * u + (z - r.z1) * v) / (u * u + v * v)));
      if ((x - r.x1 - u * t) ** 2 + (z - r.z1 - v * t) ** 2 < (r.width * 0.5 + 0.37) ** 2) return false;
    }
    return !isPointInTalasRiver(x, z, 0.72);
  }
  // Split both sidewalks into continuous clear sections. Stop before intersections,
  // trees and bus shelters instead of sending people through geometry.
  function trace(x: number, z: number, dx: number, dz: number, len: number, min = 11) {
    let start = -1;
    for (let d = 0; d <= len + 0.65; d += 0.65) {
      if (d <= len && valid(x + d * dx, z + d * dz)) {
        if (start < 0) start = d;
        if (d - start < 40) continue;
      }
      if (start >= 0 && d - start > min + 0.65)
        routes.push({
          x: x + start * dx,
          z: z + start * dz,
          dx,
          dz,
          len: d - start - 0.65,
          id: routes.length,
        });
      start = -1;
    }
  }
  for (const [x, z, x2, z2] of [
    [-55, 492, 14, 465],
    [-43, 501, 18, 477],
    [-17, 514, 31, 493],
    [-46, 501, -9, 519],
    [654, -966, 654, -922],
    [666, -966, 666, -922],
  ]) {
    const length = Math.hypot(x2 - x, z2 - z);
    trace(x, z, (x2 - x) / length, (z2 - z) / length, length, 5);
  }
  for (const b of BUSINESSES) {
    const dx = Math.cos(b.yaw),
      dz = -Math.sin(b.yaw);
    trace(b.x - dz * 1.78 - dx * 7, b.z + dx * 1.78 - dz * 7, dx, dz, 14, 4);
  }
  for (const r of TARAZ_ROADS) {
    if (r.isBridge) continue;
    const len = Math.hypot(r.x2 - r.x1, r.z2 - r.z1);
    if (len < 14) continue;
    const dx = (r.x2 - r.x1) / len,
      dz = (r.z2 - r.z1) / len;
    for (const s of [-1, 1]) {
      const off = s * (r.width / 2 + 1.51);
      trace(r.x1 + dz * off, r.z1 - dx * off, dx, dz, len);
    }
  }
  // Use the same clearance checks and persistent resident system indoors.
  for (const r of INTERIORS) {
    const lane = { mall: 11.2, lyceum: 8.33, hall: 1.42, coffee: 2.54 }[r.kind];
    for (const side of [-1, 1]) {
      const a = roomPoint(r, side * lane, -r.d / 2 + 5);
      trace(a.x, a.z, Math.sin(r.yaw), Math.cos(r.yaw), r.d - 9, 5);
    }
  }
  return routes;
}

export function walkAt(r: Walk, t: number) {
  const speed = 1.06 + (r.id % 9) * 0.092,
    duration = r.len / speed + 0.92,
    phase = (t + r.id * 8.72) % (duration * 2);
  const forward = phase < duration,
    step = phase % duration;
  const d = Math.min(r.len, step * speed),
    dist = forward ? d : r.len - d;
  return {
    x: r.x + r.dx * dist,
    z: r.z + r.dz * dist,
    yaw:
      Math.atan2(r.dx, r.dz) + (forward ? 0 : Math.PI) + (Math.max(0, step - r.len / speed) * Math.PI) / 0.92,
    gait: step * speed >= r.len ? 0 : Math.sin(d * 4.13) * 0.55,
  };
}

// The local crowd is instanced by joint. Only visible residents have render
// instances, while the analytic walk cycle continues beyond the fog.
// Mid-distance silhouettes use the same palette as the foreground rigs.
function profile(rings: Ring[], sides = 8, shape = 0.78) {
  const skin = new Sculpt();
  skin.loft(0xffffff, rings, sides, shape);
  return skin.geometry();
}
function blocksWalker(p: Point, v: Point & Partial<Pick<VehicleState, 'specId' | 'yaw'>>, r: number) {
  const x = p.x - v.x,
    z = p.z - v.z;
  if (v.specId !== 'city_bus') return x * x + z * z < r * r;
  const c = Math.cos(v.yaw ?? 0),
    s = Math.sin(v.yaw ?? 0);
  return Math.abs(x * c - z * s) < 1.65 && Math.abs(x * s + z * c) < 5.33;
}
const cap = 168;
export class Crowd extends T.Group {
  private grid = new SpatialIndex<Walk>();
  private body = new T.Object3D();
  private item = new T.Object3D();
  private mat = new T.Matrix4();
  private color = new T.Color();
  private part(geo: T.BufferGeometry, n = 1) {
    const m = new T.InstancedMesh(geo, new T.MeshLambertMaterial({ flatShading: true }), cap * n);
    m.frustumCulled = false;
    m.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.add(m);
    return m;
  }
  private torso = this.part(
    profile(
      [
        [-0.306, 0.168, 0.106],
        [-0.26, 0.178, 0.123],
        [-0.125, 0.166, 0.12],
        [0.134, 0.21, 0.142],
        [0.22, 0.223, 0.127],
        [0.292, 0.096, 0.09],
      ],
      10
    )
  );
  private head = this.part(
    profile(
      [
        [-0.166, 0.063, 0.079, 0.035],
        [-0.12, 0.1, 0.113, 0.014],
        [-0.01, 0.131, 0.139],
        [0.098, 0.129, 0.131],
        [0.157, 0.085, 0.095],
      ],
      10
    )
  );
  private hair = this.part(
    profile(
      [
        [-0.003, 0.136, 0.145],
        [0.09, 0.142, 0.147],
        [0.141, 0.105, 0.115],
        [0.162, 0.056, 0.056],
      ],
      10
    )
  );
  private joint = this.part(
    profile([
      [-1, 0.52, 0.58],
      [-0.75, 0.87, 0.82],
      [0.08, 0.91, 0.92],
      [0.68, 1, 1],
      [1, 0.62, 0.67],
    ]),
    8
  );
  private boot = this.part(
    profile(
      [
        [-0.95, 0.82, 0.93],
        [-0.52, 0.95, 1],
        [0.21, 0.89, 0.94],
        [0.98, 0.7, 0.57, -0.24],
      ],
      8,
      0.66
    ),
    2
  );
  private palm = this.part(
    profile(
      [
        [-1, 0.62, 0.64],
        [-0.42, 0.88, 1],
        [0.2, 0.96, 0.89],
        [1, 0.62, 0.67],
      ],
      6
    ),
    2
  );
  private detail = this.part(new T.BoxGeometry(), 16);
  private far = this.part(
    profile(
      [
        [-0.5, 0.45, 0.43],
        [0.36, 0.51, 0.5],
        [0.5, 0.39, 0.37],
      ],
      6
    ),
    6
  );
  private shadow = this.part(new T.CircleGeometry(0.4, 10).rotateX(-Math.PI / 2));
  private static routes: Walk[];
  constructor(boxes: AABB[]) {
    super();
    for (const r of (Crowd.routes ??= crowdPaths(boxes))) {
      this.grid.add(
        r,
        r.x + (r.dx * r.len) / 2,
        r.z + (r.dz * r.len) / 2,
        Math.abs((r.dx * r.len) / 2),
        Math.abs((r.dz * r.len) / 2)
      );
    }
    Object.assign(this.shadow.material, { transparent: true, opacity: 0.39, depthWrite: false });
  }
  private put(m: T.InstancedMesh, x: number, y: number, z: number, col: number, w = 1, h = 1, d = 1, a = 0) {
    this.item.position.set(x, y, z);
    this.item.rotation.x = a;
    this.item.scale.set(w, h, d);
    this.item.updateMatrix();
    this.mat.multiplyMatrices(this.body.matrix, this.item.matrix);
    m.setMatrixAt(m.count, this.mat);
    m.setColorAt(m.count++, this.color.setHex(col));
  }
  // Give nearby walkers persistent physics state while preserving their
  // instanced outfit, route and animation. Retire only outside the shot.
  activate(sim: WorldSimState) {
    const p = sim.player;
    sim.npcs = sim.npcs.filter(
      (n) =>
        n.routeId === undefined || Math.hypot(n.x - p.x, n.z - p.z) < 112 || (n.isDead && n.deathTimer > 0)
    );
    const active = new Set(sim.npcs.map((n) => n.routeId));
    // Bullets need real people further away than fists do.
    const armed = sim.street.arms.held !== 'fists' && sim.street.arms.held !== 'spray';
    const radius = armed ? 34 : p.inVehicleId ? 15 : 9;
    for (const r of this.grid.range(p.x, p.z, radius)) {
      if (active.has(r.id)) continue;
      const q = walkAt(r, sim.elapsedTime);
      if (
        Math.hypot(q.x - p.x, q.z - p.z) > radius ||
        sim.npcs.some((n) => Math.hypot(n.x - q.x, n.z - q.z) < 0.68)
      )
        continue;
      if (sim.vehicles.some((v) => blocksWalker(q, v, 2.2))) continue;
      const actor = resident(r.id, q, q.yaw, [
        { x: r.x, z: r.z },
        { x: r.x + r.dx * r.len, z: r.z + r.dz * r.len },
      ]);
      actor.waypointIdx = Math.sin(q.yaw) * r.dx + Math.cos(q.yaw) * r.dz > 0 ? 1 : 0;
      actor.speed = 1.06 + (r.id % 9) * 0.092;
      actor.walkCycle = Math.asin(q.gait / 0.55);
      sim.npcs.push(actor);
    }
  }
  update(
    camera: Point,
    time: number,
    player: Point,
    vehicles: Point[] = [],
    npcs: NpcState[] = [],
    detailed?: ReadonlySet<number>
  ) {
    for (const m of this.children as T.InstancedMesh[]) m.count = 0;
    const visible = [];
    const active = new Map<number, NpcState>();
    for (const n of npcs) {
      if (n.routeId === undefined) continue;
      active.set(n.routeId, n);
      if (detailed?.has(n.routeId)) continue;
      const dist = (n.x - camera.x) ** 2 + (n.z - camera.z) ** 2;
      if (dist < 104 ** 2)
        visible.push({
          x: n.x,
          z: n.z,
          yaw: n.yaw,
          id: n.routeId,
          dist,
          gait:
            n.pauseTimer > 0 ||
            n.impact ||
            n.knockdownTimer > 0 ||
            n.isDead ||
            (n.reaction && !n.reaction.moving)
              ? 0
              : Math.sin(n.walkCycle) * (n.reaction?.fleeing ? 0.85 : 0.5),
        });
    }
    for (const r of this.grid.range(camera.x, camera.z, 104)) {
      if (active.has(r.id)) continue;
      const p = walkAt(r, time),
        dist = (p.x - camera.x) ** 2 + (p.z - camera.z) ** 2;
      if (dist < 104 ** 2) visible.push({ ...p, dist, id: r.id });
    }
    visible.sort((a, b) => a.dist - b.dist);
    const cars = vehicles.filter((v) => (v.x - camera.x) ** 2 + (v.z - camera.z) ** 2 < 110 ** 2);
    const accepted: Point[] = [];
    for (const p of visible) {
      if (accepted.length === cap) break;
      const actor = active.get(p.id);
      if (!actor && cars.some((v) => blocksWalker(p, v, 2.4))) continue;
      if (!actor && accepted.some((q) => (q.x - p.x) ** 2 + (q.z - p.z) ** 2 < 0.47)) continue;
      const { x, z, yaw, id, gait } = p,
        dx = x - player.x,
        dz = z - player.z;
      const fallen = actor && (actor.isDead || actor.knockdownTimer > 0 || actor.y > 0);
      const near = !fallen && !actor?.impact && !actor?.reaction && dx * dx + dz * dz < 7;
      accepted.push(p);
      const floor = actor?.impact?.down ? 0.19 * Math.abs(Math.sin(actor.rotX)) : 0.19;
      const r = !fallen && !actor?.reaction?.fleeing ? actor?.reaction : undefined;
      const punch = r && counterPose(r);
      this.body.position.set(x, fallen ? Math.max(floor, actor.y) : 0.02, z);
      this.body.rotation.set(
        fallen ? actor.rotX : actor ? -0.26 * flinch(actor) : 0,
        near ? Math.atan2(-dx, -dz) : yaw,
        fallen ? actor.rotZ : 0,
        'YXZ'
      );
      this.body.scale.setScalar(0.91 + (id % 7) * 0.024);
      this.body.updateMatrix();
      const look = residentOutfit(id);
      const {
        jacketColor: coat,
        pantsColor: leg,
        skinColor: face,
        hairColor: hair,
        hairStyle,
        shirtAccentColor: accent,
      } = NPC_APPEARANCES[look];
      const lift = Math.abs(gait) * 0.055;
      if (!fallen) this.put(this.shadow, 0, 0.025, 0, 0x2a201b, 1, 1, 0.71);
      if (p.dist > 36 ** 2) {
        this.put(this.far, 0, 1.14, 0, coat, 0.44, 0.68, 0.29);
        this.put(this.far, 0, 1.64, 0, face, 0.27, 0.33, 0.27);
        this.put(this.far, 0, 1.8, -0.02, hair, 0.31, 0.11, 0.32);
        for (const s of [-1, 1])
          this.put(this.far, 0.11 * s, 0.45, gait * s * 0.34, leg, 0.16, 0.88, 0.18, -gait * s);
        continue;
      }
      this.put(this.torso, 0, 1.161 + lift, 0, coat);
      this.put(this.head, 0, 1.65 + lift, 0.025, face);
      this.put(this.hair, 0, 1.69 + lift, 0.007, hair, 1.04, 0.98, 1.06);
      this.put(this.detail, 0, 1.48 + lift, 0, face, 0.14, 0.18, 0.14);
      this.put(this.detail, 0, 0.874 + lift, 0, leg, 0.35, 0.16, 0.25);
      if (hairStyle === 'bob') this.put(this.detail, 0, 1.555 + lift, -0.081, hair, 0.279, 0.315, 0.153);
      else if (hairStyle === 'bun') this.put(this.detail, 0, 1.731 + lift, -0.127, hair, 0.165, 0.16, 0.14);
      this.put(this.detail, 0, 1.43 + lift, 0, accent ?? 0xf5f1e6, 0.228, 0.063, 0.21);
      this.put(this.detail, 0, 1.243 + lift, 0.133, accent ?? 0xffffff, 0.012, 0.318, 0.019);
      this.put(this.detail, 0, 1.587 + lift, 0.162, 0x743f36, 0.065, 0.009, 0.012);
      if (look === 'citizen_burgundy' || look === 'citizen_sand')
        this.put(this.detail, 0, 0.883 + lift, 0, coat, 0.372, 0.251, 0.266);
      for (const s of [-1, 1]) {
        const fold = fallen && actor.impact?.down ? -0.32 * Math.sin(actor.rotX) : 0;
        const a = gait * s + fold,
          b = a - 0.48 * Math.max(0, -a) - 1.72 * fold,
          k = 0.86 + lift - 0.4 * Math.cos(a),
          u = 0.4 * Math.sin(a);
        this.put(this.detail, s * 0.055, 1.66 + lift, 0.158, 0x33242a, 0.028, 0.024, 0.022);
        this.put(this.joint, 0.096 * s, (0.86 + lift + k) / 2, u / 2, leg, 0.097, 0.242, 0.101, -a);
        this.put(
          this.joint,
          0.096 * s,
          k - 0.19 * Math.cos(b),
          u + 0.19 * Math.sin(b),
          leg,
          0.077,
          0.231,
          0.084,
          -b
        );
        this.put(
          this.boot,
          0.096 * s,
          k - 0.38 * Math.cos(b),
          u + 0.38 * Math.sin(b) + 0.039,
          0x332d2a,
          0.093,
          0.074,
          0.155
        );
        this.put(
          this.detail,
          s * 0.096,
          k - 0.38 * Math.cos(b) - 0.049,
          u + 0.38 * Math.sin(b) + 0.039,
          0xf9eed9,
          0.164,
          0.045,
          0.266
        );
        const active = punch && r?.side === s;
        const swing = fallen
          ? actor.impact?.down
            ? -0.05 + 0.38 * Math.sin(2 * actor.rotX)
            : -0.14
          : active
            ? -0.78 - 0.84 * punch.extension + 0.45 * punch.pull
            : r
              ? -0.78
              : near && s === 1
                ? -1.9
                : a * 0.82;
        const ey = 1.37 + lift - 0.29 * Math.cos(swing),
          ez = -0.29 * Math.sin(swing),
          f = r ? swing - 1.48 + (active ? 1.34 * punch.extension : 0) : swing - 0.3;
        this.put(this.joint, s * 0.235, (ey + 1.37 + lift) / 2, ez / 2, coat, 0.079, 0.188, 0.084, swing);
        this.put(
          this.joint,
          s * 0.24,
          ey - 0.127 * Math.cos(f),
          ez - 0.127 * Math.sin(f),
          look === 'citizen_amber' ? face : look === 'citizen_navy' ? 0xeff4fe : coat,
          0.063,
          0.163,
          0.071,
          f
        );
        this.put(
          this.palm,
          s * 0.24,
          ey - 0.27 * Math.cos(f),
          ez - 0.27 * Math.sin(f),
          face,
          0.055,
          0.082,
          0.065
        );
      }
    }
    for (const m of this.children as T.InstancedMesh[]) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }
}
