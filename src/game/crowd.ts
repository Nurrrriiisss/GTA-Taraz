import * as T from 'three';
import { resident, residentOutfit, residentOutfits } from './combat';
import { gather, pick, speaks, type Stay } from './gatherings';
import { INTERIORS, roomPoint } from './interiors';
import { extrasMaterials, farExtra, nearExtra } from './motion/extras';
import { FRIGHT, GAITS_OF_TARAZ, habitOf, runsCovered, walkOf } from './motion/manners';
import { rowAt, shootReels, TURN_TIME, type Reel, type Reels } from './motion/reels';
import { RISE } from './motion/fall';
import { BUSINESSES } from './places';
import { obstacleIndex } from './obstacles';
import { SpatialIndex } from './spatial';
import { TARAZ_ROADS, roadsByCell, isPointInTalasRiver } from './tarazMapData';
import type { AABB, NpcState, VehicleState } from './types';
import type { WorldSimState } from './vehiclePhysics';

/** A way along a pavement, or the place of somebody who stays where they are. */
type Walk = { x: number; z: number; dx: number; dz: number; len: number; id: number; stay?: Stay };
type Point = { x: number; z: number };
export function crowdPaths(boxes: AABB[]) {
  const grid = obstacleIndex(boxes),
    routes: Walk[] = [],
    ROOM = 0.6;
  // Asked a hundred thousand times while the city is built: is there room for somebody to stand?
  function valid(x: number, z: number) {
    const near = grid.at(x, z);
    for (let i = 0; i < near.length; i++) {
      const b = near[i],
        dx = x - b.x,
        dz = z - b.z,
        far = b.far + ROOM * 1.5;
      if (dx > far || dx < -far || dz > far || dz < -far) continue;
      // A square of this size around the feet against the turned box, along the axes of both.
      const c = Math.abs(b.c),
        s = Math.abs(b.s),
        turned = ROOM * (c + s);
      if (Math.abs(dx) >= b.hx * c + b.hz * s + ROOM || Math.abs(dz) >= b.hx * s + b.hz * c + ROOM) continue;
      if (Math.abs(dx * b.c - dz * b.s) < b.hx + turned && Math.abs(dx * b.s + dz * b.c) < b.hz + turned) return false;
    }
    const roads = roadsByCell.at(x, z);
    for (let i = 0; i < roads.length; i++) {
      const r = roads[i],
        u = r.x2 - r.x1,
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
  const square = routes.length;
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
  const outdoors = routes.slice();
  // Use the same clearance checks and persistent resident system indoors.
  for (const r of INTERIORS) {
    const lane = { mall: 11.2, lyceum: 8.33, hall: 1.42, coffee: 2.54 }[r.kind];
    for (const side of [-1, 1]) {
      const a = roomPoint(r, side * lane, -r.d / 2 + 5);
      trace(a.x, a.z, Math.sin(r.yaw), Math.cos(r.yaw), r.d - 9, 5);
    }
  }
  for (const s of gather(outdoors, square, valid)) routes.push({ ...s, dx: 0, dz: 1, len: 0, id: routes.length });
  return routes;
}

/** Metres per second of a passer-by. */
export const paceOf = (id: number) => 1.06 + (id % 9) * 0.092;
/** Some stop on the way to look at something: where, and for how many seconds. */
function stopOf(r: Walk) {
  const n = pick(r.id, 1);
  return n % 3 || r.len < 9 ? null : { at: r.len * (0.2 + ((n >>> 4) % 60) / 100), wait: 3 + ((n >>> 11) % 50) / 10 };
}

export interface Place {
  x: number;
  z: number;
  yaw: number;
  /** Not walking at this moment. */
  still: boolean;
  /** Progress of turning round at the end of the way, 0 to 1. */
  turn?: number;
  /** Seconds left of a stop on the way. */
  wait?: number;
}
/** Where a passer-by is at a time. Nobody has to walk there while nobody looks. */
export function walkAt(r: Walk, t: number): Place {
  if (r.stay) return { x: r.x, z: r.z, yaw: r.stay.yaw, still: true };
  const speed = paceOf(r.id),
    stop = stopOf(r),
    walking = r.len / speed + (stop?.wait ?? 0),
    duration = walking + TURN_TIME,
    phase = (t + r.id * 8.72) % (duration * 2),
    forward = phase < duration,
    step = phase % duration;
  let d = step * speed,
    wait = 0;
  if (stop && d > stop.at) {
    wait = Math.max(0, stop.at / speed + stop.wait - step);
    d = Math.max(stop.at, (step - stop.wait) * speed);
  }
  d = Math.min(r.len, d);
  const dist = forward ? d : r.len - d,
    turn = Math.max(0, step - walking) / TURN_TIME;
  return {
    x: r.x + r.dx * dist,
    z: r.z + r.dz * dist,
    yaw: Math.atan2(r.dx, r.dz) + (forward ? 0 : Math.PI) + turn * Math.PI,
    still: wait > 0 || turn > 0,
    turn: turn || undefined,
    wait: wait || undefined,
  };
}

function blocksWalker(p: Point, v: Point & Partial<Pick<VehicleState, 'specId' | 'yaw'>>, r: number) {
  const x = p.x - v.x,
    z = p.z - v.z;
  if (v.specId !== 'city_bus') return x * x + z * z < r * r;
  const c = Math.cos(v.yaw ?? 0),
    s = Math.sin(v.yaw ?? 0);
  return Math.abs(x * c - z * s) < 1.65 && Math.abs(x * s + z * c) < 5.33;
}
const CAP = 168,
  /** Full extras up to here, simple ones behind. Metres. */
  NEAR = 36,
  SIGHT = 104;

/** What the crowd remembers of somebody from one picture to the next. */
interface Extra {
  x: number;
  z: number;
  yaw: number;
  /** Way covered, in metres. Keeps the feet in step with the ground. */
  way: number;
  speed: number;
  reel: Reel;
  row: number;
  /** The picture before the last change, and how much of it is still seen. */
  old: number;
  fade: number;
  seen: number;
  walk: Reel;
  run: Reel;
  idle: Reel;
  clock: number;
}
interface Seen extends Place {
  id: number;
  dist: number;
  stay?: Stay;
}

/** Everybody on the street without a full figure. */
export class Crowd extends T.Group {
  private grid = new SpatialIndex<Walk>();
  private spot = new T.Object3D();
  private near: T.InstancedMesh;
  private far: T.InstancedMesh;
  private shadow: T.InstancedMesh;
  private people = new Map<number, Extra>();
  private clock = 0;
  private pictures = 0;
  private static routes: Walk[];
  private static reels: Reels;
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
    const reels = (Crowd.reels ??= shootReels(GAITS_OF_TARAZ, FRIGHT)),
      { body, shade } = extrasMaterials(reels, residentOutfits);
    this.near = this.layer(nearExtra(), body, true);
    this.far = this.layer(farExtra(), body, true);
    this.near.receiveShadow = this.far.receiveShadow = true;
    this.near.castShadow = true;
    this.near.customDepthMaterial = shade;
    this.shadow = this.layer(
      new T.CircleGeometry(0.4, 10).rotateX(-Math.PI / 2).scale(1, 1, 0.8),
      new T.MeshBasicMaterial({ color: 0x140e0b, transparent: true, opacity: 0.36, depthWrite: false }),
      false
    );
  }
  private layer(geometry: T.BufferGeometry, material: T.Material, posed: boolean) {
    const mesh = new T.InstancedMesh(geometry, material, CAP);
    mesh.frustumCulled = false;
    mesh.count = 0;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    if (posed) geometry.setAttribute('aPose', new T.InstancedBufferAttribute(new Float32Array(CAP * 4), 4).setUsage(T.DynamicDrawUsage));
    this.add(mesh);
    return mesh;
  }
  /** Phase of somebody's walk, 0 to 1, so a full figure can carry on with the same step. */
  beatOf(id: number) {
    const e = this.people.get(id);
    return e && e.reel === e.walk ? (e.way / e.walk.length) % 1 : undefined;
  }

  // Give nearby walkers persistent physics state while preserving their
  // instanced outfit, route and animation. Retire only outside the shot.
  /** Figures in the last picture. */
  get shown() {
    return this.near.count + this.far.count;
  }
  /** Share of the passers-by who are out in the streets, from the graphics settings. */
  share = 1;
  private stays(id: number) {
    return (id * 0.618034) % 1 >= this.share;
  }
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
      if (active.has(r.id) || this.stays(r.id)) continue;
      const q = walkAt(r, sim.elapsedTime);
      if (
        Math.hypot(q.x - p.x, q.z - p.z) > radius ||
        sim.npcs.some((n) => Math.hypot(n.x - q.x, n.z - q.z) < 0.68)
      )
        continue;
      if (sim.vehicles.some((v) => blocksWalker(q, v, 2.2))) continue;
      const actor = resident(
        r.id,
        q,
        q.yaw,
        r.stay
          ? [{ x: r.x, z: r.z }]
          : [
              { x: r.x, z: r.z },
              { x: r.x + r.dx * r.len, z: r.z + r.dz * r.len },
            ]
      );
      actor.stay = r.stay;
      actor.waypointIdx = !r.stay && Math.sin(q.yaw) * r.dx + Math.cos(q.yaw) * r.dz > 0 ? 1 : 0;
      actor.speed = paceOf(r.id);
      actor.pauseTimer = q.wait ?? 0;
      sim.npcs.push(actor);
    }
  }

  private meet(id: number, p: Seen): Extra {
    const who = { id: 'walker_' + id, appearance: residentOutfit(id) },
      { walk, run, still } = Crowd.reels,
      habit = habitOf(who),
      own = walk[walkOf(who)],
      e: Extra = {
        x: p.x,
        z: p.z,
        yaw: p.yaw,
        way: (pick(id, 7) % 1000) / 500,
        speed: 0,
        reel: own,
        row: own.row,
        old: own.row,
        fade: 0,
        seen: 0,
        walk: own,
        run: run[runsCovered(who) ? 1 : 0],
        idle: habit === 'phone' || habit === 'crossed' || habit === 'pockets' ? still[habit] : still.stand,
        clock: (pick(id, 9) % 1000) / 10,
      };
    this.people.set(id, e);
    return e;
  }
  /** Choose the picture for this moment. */
  private act(e: Extra, p: Seen, n: NpcState | undefined, time: number, dt: number) {
    const { still, turn, cower, fight, fall, rise } = Crowd.reels,
      moved = Math.hypot(p.x - e.x, p.z - e.z),
      jumped = moved > 2.5;
    if (!jumped) {
      e.way += moved;
      if (dt > 0) e.speed += (moved / dt - e.speed) * (1 - Math.exp(-14 * dt));
    }
    e.x = p.x;
    e.z = p.z;
    e.clock += dt;
    const swing = Math.atan2(Math.sin(p.yaw - e.yaw), Math.cos(p.yaw - e.yaw));
    e.yaw = jumped || p.turn ? p.yaw : e.yaw + swing * (1 - Math.exp(-11 * dt));
    let reel: Reel,
      at = e.clock;
    const chat = (n?.stay ?? p.stay)?.chat,
      down = n && (n.isDead || n.y > 0.05 || n.knockdownTimer > 0);
    if (down && !n.isDead && n.knockdownTimer < RISE && n.y <= 0.05) {
      reel = rise;
      at = RISE - n.knockdownTimer;
    } else if (down) {
      reel = fall;
      at = n.impact ? n.impact.age + 0.1 : n.y > 0.05 ? 0.35 : 9;
    } else if (n?.reaction?.cower) reel = cower;
    else if (n?.reaction && !n.reaction.fleeing) reel = fight;
    else if (e.speed > 2.6) {
      reel = e.run;
      at = e.way;
    } else if (p.turn && !n) {
      reel = turn;
      at = p.turn * TURN_TIME;
      // The reel holds the turn of the body already.
      e.yaw = p.yaw - p.turn * Math.PI;
    } else if (e.speed > 0.35 && !p.still) {
      reel = e.walk;
      at = e.way;
    } else if (chat) reel = speaks(chat, time) ? still.talk : still.listen;
    else reel = e.idle;
    if (reel !== e.reel) {
      // A turn ends in another direction than it began: the old picture has to turn along.
      if (e.reel === turn && !jumped) e.row = still.stand.row;
      e.old = e.row;
      e.fade = jumped || !e.seen ? 0 : 1;
      e.reel = reel;
    }
    e.row = rowAt(reel, at);
    e.fade = Math.max(0, e.fade - dt / (reel === fall ? 0.1 : 0.24));
  }

  update(
    camera: Point,
    time: number,
    _player: Point,
    vehicles: Point[] = [],
    npcs: NpcState[] = [],
    detailed?: ReadonlySet<number>,
    beat?: (id: number) => number | undefined
  ) {
    const dt = Math.min(0.1, Math.max(0, time - this.clock));
    this.clock = time;
    this.pictures++;
    this.near.count = this.far.count = this.shadow.count = 0;
    const visible: Seen[] = [];
    const active = new Map<number, NpcState>();
    for (const n of npcs) {
      if (n.routeId === undefined) continue;
      active.set(n.routeId, n);
      if (detailed?.has(n.routeId)) {
        // Shown as a full figure. Remember the step for the moment it goes back.
        const e = this.people.get(n.routeId),
          now = beat?.(n.routeId);
        if (!e) continue;
        Object.assign(e, { x: n.x, z: n.z, yaw: n.yaw, seen: this.pictures });
        if (now !== undefined) e.way = now * e.walk.length;
        continue;
      }
      const dist = (n.x - camera.x) ** 2 + (n.z - camera.z) ** 2;
      if (dist < SIGHT ** 2) visible.push({ x: n.x, z: n.z, yaw: n.yaw, id: n.routeId, dist, still: n.pauseTimer > 0 });
    }
    for (const r of this.grid.range(camera.x, camera.z, SIGHT)) {
      if (active.has(r.id) || this.stays(r.id)) continue;
      const p = walkAt(r, time),
        dist = (p.x - camera.x) ** 2 + (p.z - camera.z) ** 2;
      if (dist < SIGHT ** 2) visible.push({ ...p, dist, id: r.id, stay: r.stay });
    }
    visible.sort((a, b) => a.dist - b.dist);
    const cars = vehicles.filter((v) => (v.x - camera.x) ** 2 + (v.z - camera.z) ** 2 < 110 ** 2);
    const accepted: Seen[] = [];
    const { spot } = this;
    for (const p of visible) {
      if (accepted.length === CAP) break;
      const actor = active.get(p.id);
      if (!actor && cars.some((v) => blocksWalker(p, v, 2.4))) continue;
      if (!actor && accepted.some((q) => (q.x - p.x) ** 2 + (q.z - p.z) ** 2 < 0.47)) continue;
      accepted.push(p);
      const e = this.people.get(p.id) ?? this.meet(p.id, p);
      this.act(e, p, actor, time, dt);
      e.seen = this.pictures;
      const flying = actor && actor.y > 0.05;
      spot.position.set(p.x, 0.02 + (actor?.y ?? 0), p.z);
      spot.rotation.set(flying ? actor.rotX : 0, e.yaw, flying ? actor.rotZ : 0, 'YXZ');
      spot.scale.setScalar(0.91 + (p.id % 7) * 0.024);
      spot.updateMatrix();
      const mesh = p.dist > NEAR ** 2 ? this.far : this.near,
        i = mesh.count++;
      mesh.setMatrixAt(i, spot.matrix);
      const f = e.fade;
      mesh.geometry.attributes.aPose.setXYZW(i, e.row, e.old, f * f * (3 - 2 * f), p.id % residentOutfits.length);
      if (actor && (actor.isDead || actor.knockdownTimer > 0 || flying)) continue;
      spot.position.y = 0.03;
      spot.updateMatrix();
      this.shadow.setMatrixAt(this.shadow.count++, spot.matrix);
    }
    for (const [id, e] of this.people) if (this.pictures - e.seen > 240) this.people.delete(id);
    for (const mesh of [this.near, this.far, this.shadow]) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh !== this.shadow) mesh.geometry.attributes.aPose.needsUpdate = true;
    }
  }
}
