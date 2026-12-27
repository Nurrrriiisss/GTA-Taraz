import * as T from 'three';
import { districtKey } from '../cityMeshes';
import type { Tier } from './quality';
import { bytesOf } from './overlay';
import { Stock } from './stock';

/**
 * solid   houses, trunks, poles, streets: always shown with their district
 * detail  balconies, chimneys, porches: only nearby
 * leafy   trees made of leaves
 * plain   the same trees as simple crowns, for the distance
 * glow    halos of the street lamps, at night
 * shade   painted shadows for GPUs that draw no real ones
 */
export type Part = 'solid' | 'detail' | 'leafy' | 'plain' | 'glow' | 'shade';
const TREES: Part[] = ['leafy', 'plain'];
interface District {
  /** Around everything in it. */
  sphere: T.Sphere;
  /** Drawn in full detail. The far city hides its copy. */
  near: boolean;
  /** Metres from the eye to its edge, as far as it is near. */
  away: number;
  index: number;
}
/** Metres that the eye may move, and the cosine of the angle it may turn, before the lists are made anew. */
const STEP = 1.6,
  TURN = Math.cos(0.022);

/**
 * The city in squares of 256 metres. A square decides which of its houses and trees are looked at at
 * all. Those in the picture go into one list for each kind of thing, see stock.ts.
 */
export class Districts {
  readonly root = new T.Group();
  readonly list: District[] = [];
  /** One texel per district, 255 while it is drawn in full detail. */
  readonly flags: T.DataTexture;
  private byKey = new Map<string, District>();
  private bits: Uint8Array;
  private waiting = new Map<string, { part: Part; meshes: T.InstancedMesh[] }>();
  private sheets = new Map<T.Material, { mesh: T.Mesh; district: District }[]>();
  /** One stock for each kind of thing. */
  readonly stocks: { part: Part; stock: Stock }[] = [];
  private quilts: { mesh: T.BatchedMesh; owner: District[] }[] = [];
  /** The same trees with leaves and without, and which of the two each tree wears now. */
  private species: { stocks: [Stock, Stock]; wears: Uint8Array }[] = [];
  private eye = new T.Vector3(1e9, 0, 0);
  private ahead = new T.Vector3();
  private last = '';
  private castAt = new T.Vector3(1e9, 0, 0);
  private castDir = new T.Vector3();
  /** Squares in full detail, and copies in the picture. For the performance overlay. */
  readonly count = { near: 0, shown: 0 };

  constructor(limit = 1024) {
    this.root.name = 'Districts';
    this.bits = new Uint8Array(limit);
    this.flags = new T.DataTexture(this.bits, limit, 1, T.RedFormat);
    this.flags.needsUpdate = true;
  }
  private district(key: string) {
    let d = this.byKey.get(key);
    if (!d) {
      d = { sphere: new T.Sphere(new T.Vector3(), -1), near: false, away: Infinity, index: this.list.length };
      this.byKey.set(key, d);
      this.list.push(d);
    }
    return d;
  }
  indexAt = (x: number, z: number) => this.district(districtKey(x, z)).index;

  /**
   * Things that come many times are given as instanced meshes, whole or in pieces. Other meshes must
   * carry the key of their district in userData.
   */
  add(part: Part, meshes: T.Mesh[]) {
    for (const mesh of meshes) {
      const material = mesh.material as T.Material;
      if (mesh instanceof T.InstancedMesh) {
        const key = [part, material.uuid, mesh.geometry.uuid, mesh.castShadow].join(),
          w = this.waiting.get(key);
        if (w) w.meshes.push(mesh);
        else this.waiting.set(key, { part, meshes: [mesh] });
        continue;
      }
      const list = this.sheets.get(material) ?? [];
      list.push({ mesh, district: this.district(mesh.userData.district) });
      this.sheets.set(material, list);
    }
  }
  /** Nothing in here ever moves, so everything is filed once and for all. */
  freeze() {
    const trees: Partial<Record<Part, Stock[]>> = {};
    for (const { part, meshes } of this.waiting.values()) {
      const stock = new Stock(meshes, this.indexAt, part === 'solid' || part === 'plain');
      this.stocks.push({ part, stock });
      if (TREES.includes(part)) (trees[part] ??= []).push(stock);
      this.root.add(...stock.meshes);
    }
    this.waiting.clear();
    for (const { stock } of this.stocks) {
      stock.sort(this.list.length);
      const s = stock.spheres,
        ball = new T.Sphere();
      for (const d of this.list)
        for (let i = stock.first[d.index]; i < stock.first[d.index + 1]; i++) d.sphere.union(ball.set(_at.fromArray(s, i * 4), s[i * 4 + 3]));
    }
    trees.leafy?.forEach((leafy, i) => {
      this.species.push({ stocks: [leafy, trees.plain![i]], wears: new Uint8Array(leafy.count).fill(1) });
    });
    for (const [material, list] of this.sheets) {
      const [first] = list,
        vertices = list.reduce((n, q) => n + q.mesh.geometry.attributes.position.count, 0),
        corners = list.reduce((n, q) => n + q.mesh.geometry.index!.count, 0),
        quilt = new T.BatchedMesh(list.length, vertices, corners, material);
      quilt.name = 'Streets';
      quilt.receiveShadow = first.mesh.receiveShadow;
      quilt.renderOrder = first.mesh.renderOrder;
      quilt.frustumCulled = quilt.matrixAutoUpdate = quilt.sortObjects = false;
      for (const { mesh, district } of list) {
        mesh.geometry.computeBoundingSphere();
        district.sphere.union(mesh.geometry.boundingSphere!);
        quilt.setVisibleAt(quilt.addInstance(quilt.addGeometry(mesh.geometry)), false);
        mesh.geometry.dispose();
      }
      this.quilts.push({ mesh: quilt, owner: list.map((q) => q.district) });
      this.root.add(quilt);
    }
    this.sheets.clear();
    this.root.updateMatrixWorld(true);
    this.root.updateMatrixWorld = () => {};
  }

  update(eye: T.Vector3, frustum: T.Frustum, tier: Tier, night: boolean, range = tier.range) {
    let changed = false;
    this.count.near = 0;
    for (const d of this.list) {
      if (d.sphere.radius < 0) continue;
      d.away = Math.max(0, d.sphere.center.distanceTo(eye) - d.sphere.radius);
      // A little later on the way out than on the way in.
      const near = d.away < (d.near ? range * 1.04 : range);
      if (near) this.count.near++;
      if (near === d.near) continue;
      d.near = near;
      this.bits[d.index] = near ? 255 : 0;
      changed = true;
    }
    if (changed) {
      this.flags.needsUpdate = true;
      for (const { mesh, owner } of this.quilts) owner.forEach((d, i) => mesh.setVisibleAt(i, d.near));
    }
    // Straight ahead is where the near plane faces.
    const dir = _dir.copy(frustum.planes[5].normal),
      way = [range, tier.detail, tier.leaves, tier.shadow > 0, night].join();
    if (!changed && way === this.last && this.eye.distanceToSquared(eye) < STEP * STEP && this.ahead.dot(dir) > TURN) return;
    if (way !== this.last) this.castAt.x = 1e9;
    this.last = way;
    this.eye.copy(eye);
    this.ahead.copy(dir);
    this.fill(eye, frustum, tier, night);
  }
  /** Which copies are in the picture. The planes give way a little, so the lists last for some frames. */
  private fill(eye: T.Vector3, { planes }: T.Frustum, tier: Tier, night: boolean) {
    // The sides only: water and wet streets also mirror what is above and below the picture.
    const [a, b] = planes,
      ax = a.normal.x,
      ay = a.normal.y,
      az = a.normal.z,
      bx = b.normal.x,
      by = b.normal.y,
      bz = b.normal.z,
      { x, y, z } = eye;
    this.count.shown = 0;
    // The nearest squares come first, so that their houses hide the others before those are painted.
    const near = this.list.filter((d) => d.near).sort((p, q) => p.away - q.away);
    const seen = (s: Float32Array, i: number, d: number) => {
      const r = s[i + 3] + STEP + 1 + d * 0.026;
      return ax * s[i] + ay * s[i + 1] + az * s[i + 2] + a.constant > -r && bx * s[i] + by * s[i + 1] + bz * s[i + 2] + b.constant > -r;
    };
    for (const { part, stock } of this.stocks) {
      if (TREES.includes(part)) continue;
      const { seen: shelf, spheres: s, first, matrices, colors } = stock,
        reach = part === 'detail' ? tier.detail : Infinity;
      shelf.begin();
      if ((part !== 'glow' || night) && (part !== 'shade' || !tier.shadow))
        for (const d of near) {
          if (d.away > reach) break;
          for (let i = first[d.index]; i < first[d.index + 1]; i++) {
            const o = i * 4,
              dx = s[o] - x,
              dy = s[o + 1] - y,
              dz = s[o + 2] - z,
              far = Math.sqrt(dx * dx + dy * dy + dz * dz);
            if (far - s[o + 3] < reach && seen(s, o, far)) shelf.put(matrices, colors, i);
          }
        }
      shelf.end();
      this.count.shown += shelf.count;
    }
    // Every tree changes its dress by itself, and not back again at the same place.
    for (const { stocks, wears } of this.species) {
      const { spheres: s, first } = stocks[0];
      for (const q of stocks) q.seen.begin();
      for (const d of near) {
        for (let i = first[d.index]; i < first[d.index + 1]; i++) {
          const o = i * 4,
            dx = s[o] - x,
            dy = s[o + 1] - y,
            dz = s[o + 2] - z,
            far = Math.sqrt(dx * dx + dy * dy + dz * dz);
          const w = (wears[i] = far < tier.leaves * (wears[i] ? 0.95 : 1.05) ? 0 : 1);
          if (seen(s, o, far)) stocks[w].seen.put(stocks[w].matrices, stocks[w].colors, i);
        }
      }
      for (const q of stocks) {
        q.seen.end();
        this.count.shown += q.seen.count;
      }
    }
  }
  /**
   * What throws shadows into the map around the player: a square of `reach` metres to each side of
   * `at`, seen from the light.
   */
  casters(at: T.Vector3, light: T.Vector3, reach: number) {
    if (this.castAt.distanceToSquared(at) < 1 && this.castDir.dot(light) > 0.99999) return;
    this.castAt.copy(at);
    this.castDir.copy(light);
    const right = _dir.set(light.z, 0, -light.x);
    if (right.lengthSq() < 1e-6) right.set(1, 0, 0);
    right.normalize();
    const up = _at.crossVectors(light, right),
      // Towards the sun, shadows of tall houses come from further away.
      far = reach * 1.5 + 40 / Math.max(0.12, light.y);
    this.gather(({ part, stock }, d, shelf) => {
      if (d.sphere.radius < 0 || Math.hypot(d.sphere.center.x - at.x, d.sphere.center.z - at.z) > far + d.sphere.radius) return;
      const { spheres: s, first } = stock,
        wears = part === 'solid' || part === 'detail' ? null : this.wearsOf(stock);
      for (let i = first[d.index]; i < first[d.index + 1]; i++) {
        if (wears && TREES[wears[i]] !== part) continue;
        const o = i * 4,
          dx = s[o] - at.x,
          dy = s[o + 1] - at.y,
          dz = s[o + 2] - at.z,
          r = reach * 1.42 + s[o + 3] + 1.5;
        if (Math.abs(dx * right.x + dy * right.y + dz * right.z) < r && Math.abs(dx * up.x + dy * up.y + dz * up.z) < r) shelf.put(stock.matrices, null, i);
      }
    });
  }
  private wearsOf(stock: Stock) {
    return this.species.find((q) => q.stocks.includes(stock))!.wears;
  }
  private gather(pick: (kind: { part: Part; stock: Stock }, d: District, shelf: NonNullable<Stock['cast']>) => void) {
    for (const kind of this.stocks) {
      const shelf = kind.stock.cast;
      if (!shelf) continue;
      shelf.begin();
      for (const d of this.list) pick(kind, d, shelf);
      shelf.end();
    }
  }
  /** Every static caster within `r` metres for the wide shadow map. The next frame needs the others again. */
  show = (at: T.Vector3, r: number) => {
    this.gather(({ part, stock }, d, shelf) => {
      if ((part !== 'solid' && part !== 'plain') || d.sphere.radius < 0) return;
      if (Math.hypot(d.sphere.center.x - at.x, d.sphere.center.z - at.z) > r + d.sphere.radius) return;
      const { spheres: s, first } = stock;
      for (let i = first[d.index]; i < first[d.index + 1]; i++) if (Math.hypot(s[i * 4] - at.x, s[i * 4 + 2] - at.z) < r + s[i * 4 + 3]) shelf.put(stock.matrices, null, i);
    });
    return () => void (this.castAt.x = 1e9);
  };
  dispose() {
    this.flags.dispose();
  }
}
const _at = new T.Vector3(),
  _dir = new T.Vector3();

interface Piece {
  object: T.Object3D;
  sphere: T.Sphere;
  /** Metres at which it is still drawn. */
  reach: number;
  /** What belongs to it alone and takes room on the graphics card. */
  geometries: T.BufferGeometry[];
  textures: T.Texture[];
  bytes: number;
  /** It is on the graphics card, and when it was last needed. */
  there: boolean;
  seen: number;
}
/** Seconds of driving that are looked ahead, and after which an unseen building may be put away. */
const AHEAD = 4,
  AWAY = 20;
/**
 * Single pieces that stand still: landmarks, shops, bridges, lawns. Each is shown up to a
 * distance that fits its size. Their shapes and signs come to the graphics card a little before
 * they are needed and leave it when the room is wanted for others.
 */
export class Scenery {
  private list: Piece[] = [];
  private fetch: T.Texture[] = [];
  private last = new T.Vector3(1e9, 0, 0);
  private way = new T.Vector3();
  private clock = 0;
  private rest = 0;
  /** Bytes on the graphics card, pictures and shapes of all pieces together, and the limit. */
  bytes = 0;
  constructor(
    private root: T.Object3D,
    /** Sends a picture to the graphics card. */
    private upload: (t: T.Texture) => void = () => {},
    public limit = 40e6
  ) {}
  private settle(object: T.Object3D) {
    this.root.add(object);
    object.updateMatrixWorld(true);
    object.updateMatrixWorld = () => {};
  }
  /** Always present: ground, river, the far city. three.js still culls them by itself. */
  fixed(...objects: T.Object3D[]) {
    objects.forEach((o) => this.settle(o));
  }
  add(...objects: T.Object3D[]) {
    for (const object of objects) {
      this.settle(object);
      const sphere = new T.Box3().setFromObject(object).getBoundingSphere(new T.Sphere());
      if (sphere.isEmpty()) continue;
      const r = sphere.radius;
      this.list.push({
        object,
        sphere,
        reach: r < 3 ? 130 : r < 6 ? 220 : r < 12 ? 340 : r < 20 ? 900 : Infinity,
        geometries: [],
        textures: [],
        bytes: 0,
        there: false,
        seen: -1e9,
      });
    }
  }
  /** Find out what every piece has for itself. What two of them share always stays. */
  freeze() {
    const owners = new Map<object, Piece | null>(),
      note = (thing: object, p: Piece) => owners.set(thing, owners.has(thing) && owners.get(thing) !== p ? null : p);
    for (const p of this.list)
      p.object.traverse((o) => {
        if (!(o instanceof T.Mesh)) return;
        note(o.geometry, p);
        for (const m of [o.material].flat() as T.Material[])
          for (const v of Object.values(m)) if (v instanceof T.Texture) note(v, p);
      });
    for (const [thing, p] of owners) {
      if (!p) continue;
      if (thing instanceof T.Texture) {
        p.textures.push(thing);
        p.bytes += bytesOf(thing);
      } else {
        const g = thing as T.BufferGeometry;
        p.geometries.push(g);
        for (const a of [...Object.values(g.attributes), g.index]) if (a) p.bytes += (a.array as Uint8Array).byteLength ?? 0;
      }
    }
  }
  update(eye: T.Vector3, frustum: T.Frustum, tier: Tier, seconds = 0) {
    this.clock += seconds;
    // Where he will be in some seconds. A jump across the city is no movement.
    if (seconds > 0) {
      _dir.copy(eye).sub(this.last).divideScalar(seconds);
      if (_dir.length() < 90) this.way.lerp(_dir, Math.min(1, seconds * 3));
      else this.way.set(0, 0, 0);
      this.last.copy(eye);
    }
    for (const p of this.list) {
      const dist = p.sphere.center.distanceTo(eye) - p.sphere.radius;
      const shown = (p.object.visible = dist < Math.min(p.reach, tier.horizon) && (dist < 60 || frustum.intersectsSphere(p.sphere)));
      if (!shown) continue;
      p.seen = this.clock;
      if (!p.there) this.arrive(p, false);
    }
    // One picture in a frame, so that a whole street of shops does not arrive at once.
    const next = this.fetch.pop();
    if (next) this.upload(next);
    this.rest -= seconds;
    if (this.rest > 0) return;
    this.rest = 0.25;
    this.lookAhead(eye);
    if (this.bytes > this.limit) this.tidy();
  }
  private arrive(p: Piece, early: boolean) {
    p.there = true;
    this.bytes += p.bytes;
    if (early) this.fetch.unshift(...p.textures);
  }
  /** Pieces that will come into reach soon, the nearest first. */
  private lookAhead(eye: T.Vector3) {
    if (this.fetch.length > 6) return;
    _at.copy(eye).addScaledVector(this.way, AHEAD);
    let best: Piece | null = null,
      least = Infinity;
    for (const p of this.list) {
      if (p.there || !p.textures.length) continue;
      const dist = p.sphere.center.distanceTo(_at) - p.sphere.radius;
      if (dist < Math.min(p.reach, 700) && dist < least) {
        least = dist;
        best = p;
      }
    }
    if (!best) return;
    best.seen = this.clock;
    this.arrive(best, true);
  }
  /** Put away what has not been seen for the longest time. It comes back by itself when it is drawn. */
  private tidy() {
    let oldest: Piece | null = null;
    for (const p of this.list) if (p.there && this.clock - p.seen > AWAY && (!oldest || p.seen < oldest.seen)) oldest = p;
    if (!oldest) return;
    oldest.there = false;
    this.bytes -= oldest.bytes;
    for (const g of oldest.geometries) g.dispose();
    for (const t of oldest.textures) t.dispose();
  }
}
