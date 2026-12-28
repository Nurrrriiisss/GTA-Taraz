import * as T from 'three';
import { Chores } from '../chores';
import { anatomyOf, PANE, PART, WHEELS } from '../damage/anatomy';
import { frameOf, shiftAt } from '../damage/cage';
import { paintOf, type Loose } from '../damage/loose';
import { stanceOf, type Damage } from '../damage/state';
import { FLEET, vehicleSpec } from '../response';
import { VEHICLE_SPECS } from '../tarazMapData';
import type { VehicleHandlingSpec, VehicleState } from '../types';
import type { WorldSimState } from '../vehiclePhysics';
import { Bodywork } from './bend';
import { makeDense, pack, shrink, type Dense } from './dense';
import { fullHeap, JOINT, JOINTS, KIND, kitOf, plainHeap, type Kit } from './kit';
import { carMaterial, carShadow, FLAG, hingeTable, TEXELS, type CarUniforms } from './paint';
import { signSheet } from './signs';

// Draws every vehicle of the city, and every part that has come off one, in a single call. Whole cars
// share the three models of their kind. A car that is damaged, open or driven by the player gets a
// model of its own from a small store: a fine one nearby, a simple one further away.

export interface CarQuality {
  /** Metres up to which the full and the middle model are drawn, and where cars end. */
  full: number;
  middle: number;
  end: number;
  /** How many cars may have a fine model that can be bent, and how many a simple one. */
  fine: number;
  plain: number;
}
export interface CarScene {
  eye: T.Vector3;
  /** 1 for the normal view, less through a telescopic sight. */
  zoom: number;
  dt: number;
  night: number;
  /** How far the right and the left door are open. */
  doors: (v: VehicleState) => readonly [number, number];
  /** Extra turn of the driven wheels, and how much the body shakes. */
  spin: (id: string) => number;
  tremor: (id: string) => number;
  /** The car that somebody looks out of. */
  inside: string | null;
}

const CARS = 176,
  PIECES = 32,
  ROWS = CARS + PIECES,
  FINE = 12,
  PLAIN = 20;
/** Room for one car, in vertices and corners. */
export const ROOM = { fine: [13000, 41500], plain: [4700, 11700], piece: [800, 3000] } as const;
/** Metres up to which a damaged car keeps its fine model. */
const NEARBY = 58,
  /** Milliseconds in a frame for bending metal, first the car of the player, then the nearest. */
  SPEND = 2;

interface Slot {
  geometry: number;
  fine: boolean;
  owner: string | null;
  work: Bodywork | null;
  /** The state of the damage that it shows, or is on the way to. */
  version: number;
  /** The old dents of a car that has just come near are not in it yet. */
  fresh: boolean;
}
interface Entry {
  row: number;
  spec: VehicleHandlingSpec;
  kit: Kit;
  level: 0 | 1 | 2;
  slot: Slot | null;
  /** The model that takes over as soon as all its dents are in it. */
  next: Slot | null;
  alive: number;
  geometry: number;
}
interface Piece {
  row: number;
  geometry: number;
  alive: number;
}
type Models = { fine?: Dense; plain?: Dense; hurry: Partial<Record<'fine' | 'plain', () => void>> };

/** Places in two bytes each, see SPAN. */
const placesOf = (p: Float32Array) => new T.BufferAttribute(shrink(p, new Int16Array((p.length / 3) * 4)), 4, true);
const wrap = (d: Dense) => {
  const g = new T.BufferGeometry();
  g.setAttribute('position', placesOf(d.rest));
  g.setAttribute('normal', new T.BufferAttribute(d.normal, 4, true));
  g.setAttribute('hue', new T.BufferAttribute(d.hue, 4, true));
  g.setAttribute('kit', new T.BufferAttribute(d.kit, 4));
  g.setAttribute('spot', new T.BufferAttribute(d.spot, 2, true));
  g.setAttribute('wear', new T.BufferAttribute(new Uint8Array(d.count * 4), 4, true));
  g.setIndex(new T.BufferAttribute(d.index, 1));
  return g;
};
const sphereOf = (spec: VehicleHandlingSpec) => new T.Sphere(new T.Vector3(0, spec.height * 0.5, 0), Math.hypot(spec.length, spec.width, spec.height) / 2 + 0.7);

export class FleetView {
  readonly root = new T.Group();
  readonly batch: T.BatchedMesh;
  private readonly glass: T.Mesh<T.BufferGeometry, ReturnType<typeof carMaterial>>;
  private readonly contact: T.InstancedMesh;
  private readonly uniforms: CarUniforms;
  private readonly table: Float32Array;
  private readonly levels = new Map<string, [number, number, number]>();
  private readonly models = new Map<string, Models>();
  private readonly spare = new Map<Dense, Bodywork[]>();
  private readonly slots: Slot[] = [];
  private readonly pieces: { geometry: number; owner: number }[] = [];
  private readonly cars = new Map<string, Entry>();
  private readonly loose = new Map<number, Piece>();
  private readonly rows: number[] = [];
  private round = 0;
  /** For the performance overlay. */
  readonly count = { shown: 0, fine: 0, plain: 0, pieces: 0 };

  constructor(
    contactMap: T.Texture,
    private quality: CarQuality,
    private readonly chores: Chores,
    wheelTurns: number
  ) {
    const specs = [...Object.values(VEHICLE_SPECS), FLEET.tactical, FLEET.interceptor, FLEET.guard],
      kits = specs.map(kitOf),
      soups = kits.flatMap((k) => k.levels),
      vertices = soups.reduce((n, s) => n + s.count, 0) + FINE * ROOM.fine[0] + PLAIN * ROOM.plain[0] + PIECES * ROOM.piece[0],
      corners = soups.reduce((n, s) => n + s.index.length, 0) + FINE * ROOM.fine[1] + PLAIN * ROOM.plain[1] + PIECES * ROOM.piece[1];
    this.table = new Float32Array(ROWS * TEXELS * 4);
    const cars = new T.DataTexture(this.table, TEXELS, ROWS, T.RGBAFormat, T.FloatType),
      hinges = hingeTable(kits.length);
    for (const k of kits) (hinges.image.data as Float32Array).set(k.hinges, k.row * JOINTS * 4);
    this.uniforms = { uCars: { value: cars }, uHinges: { value: hinges }, uSigns: { value: signSheet.texture } };
    this.batch = new T.BatchedMesh(ROWS, vertices, corners, carMaterial(this.uniforms, wheelTurns));
    this.batch.name = 'Vehicles';
    this.batch.frustumCulled = false;
    this.batch.castShadow = this.batch.receiveShadow = true;
    this.batch.customDepthMaterial = carShadow(this.uniforms, wheelTurns);
    kits.forEach((k) => {
      const ids = k.levels.map((s) => {
        const g = new T.BufferGeometry(),
          { normal, hue, spot } = pack(s);
        g.setAttribute('position', placesOf(s.position));
        g.setAttribute('normal', new T.BufferAttribute(normal, 4, true));
        g.setAttribute('hue', new T.BufferAttribute(hue, 4, true));
        g.setAttribute('kit', new T.BufferAttribute(s.kit, 4));
        g.setAttribute('spot', new T.BufferAttribute(spot, 2, true));
        g.setAttribute('wear', new T.BufferAttribute(new Uint8Array(s.count * 4), 4, true));
        g.setIndex(new T.BufferAttribute(s.index, 1));
        g.boundingSphere = sphereOf(k.spec);
        return this.batch.addGeometry(g);
      });
      this.levels.set(k.spec.name, ids as [number, number, number]);
    });
    const nothing = new T.BufferGeometry();
    for (const [name, a] of Object.entries(this.batch.geometry.attributes)) {
      const b = a as T.BufferAttribute;
      nothing.setAttribute(name, new T.BufferAttribute(new (b.array.constructor as Uint8ArrayConstructor)(b.itemSize * 3), b.itemSize, b.normalized));
    }
    nothing.setIndex([0, 1, 2]);
    nothing.boundingSphere = new T.Sphere(new T.Vector3(), 1);
    const reserve = ([v, i]: readonly [number, number]) => this.batch.addGeometry(nothing, v, i);
    for (let i = 0; i < FINE + PLAIN; i++)
      this.slots.push({ geometry: reserve(i < FINE ? ROOM.fine : ROOM.plain), fine: i < FINE, owner: null, work: null, version: -1, fresh: false });
    for (let i = 0; i < PIECES; i++) this.pieces.push({ geometry: reserve(ROOM.piece), owner: 0 });
    for (let i = 0; i < ROWS; i++) {
      const row = this.batch.addInstance(0);
      this.batch.setVisibleAt(row, false);
      this.rows.push(row);
    }
    this.rows.reverse();
    // The panes of the one car that is looked through come after everything else.
    const g = new T.BufferGeometry();
    for (const [name, a] of Object.entries(this.batch.geometry.attributes)) g.setAttribute(name, a);
    g.setIndex(new T.BufferAttribute(new Uint32Array(9000), 1));
    g.setDrawRange(0, 0);
    this.glass = new T.Mesh(g, carMaterial(this.uniforms, wheelTurns, true));
    this.glass.name = 'Clear panes';
    this.glass.frustumCulled = this.glass.matrixAutoUpdate = false;
    this.glass.renderOrder = 3;
    this.contact = new T.InstancedMesh(
      new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new T.MeshBasicMaterial({ map: contactMap, transparent: true, opacity: 0.68, depthWrite: false, color: 0x20191b }),
      CARS
    );
    this.contact.name = 'Contact shadows';
    this.contact.frustumCulled = false;
    this.contact.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.root.name = 'Fleet';
    this.root.matrixAutoUpdate = this.batch.matrixAutoUpdate = this.contact.matrixAutoUpdate = false;
    this.root.add(this.batch, this.contact, this.glass);
  }
  setQuality(q: CarQuality) {
    this.quality = q;
  }
  /**
   * Works out the models that can be bent ahead of time, a little in every frame. With a crashed car
   * the bending itself is practised too, so the first real crash finds everything translated.
   */
  prepare(sample?: VehicleState) {
    const specs = [...Object.values(VEHICLE_SPECS), FLEET.tactical, FLEET.interceptor, FLEET.guard];
    for (const s of specs) {
      this.order(s, 'fine');
      if (sample?.damage && vehicleSpec(sample) === s) this.chores.add(this.practise(s, sample.damage), () => {});
    }
    for (const s of specs) this.order(s, 'plain');
  }
  private *practise(spec: VehicleHandlingSpec, d: Damage): Generator<void, void> {
    const work = new Bodywork(this.denseOf(spec, 'fine')),
      to = new Int16Array(work.dense.count * 4);
    for (let i = 0; i < 4; i++) {
      work.reset();
      work.begin(d);
      while (work.busy) {
        work.go(0);
        yield;
      }
      work.show(to, 0);
      yield;
    }
  }
  private order(spec: VehicleHandlingSpec, kind: 'fine' | 'plain') {
    let m = this.models.get(spec.name);
    if (!m) this.models.set(spec.name, (m = { hurry: {} }));
    const own = m;
    if (own[kind] || own.hurry[kind]) return own;
    const run = function* (): Generator<void, Dense> {
      const heap = kind === 'fine' ? fullHeap(spec) : plainHeap(spec);
      yield;
      return yield* makeDense(spec.id, heap, kind === 'fine' ? 1 : 2.4);
    };
    own.hurry[kind] = this.chores.add(run(), (d) => {
      own[kind] = d;
      delete own.hurry[kind];
    });
    return own;
  }
  /** The model that can be bent. When it is not ready yet, it is finished now. */
  private denseOf(spec: VehicleHandlingSpec, kind: 'fine' | 'plain'): Dense {
    const m = this.order(spec, kind);
    m.hurry[kind]?.();
    return m[kind]!;
  }

  private cell(row: number, k: number, a: number, b: number, c: number, d: number) {
    const o = (row * TEXELS + k) * 4,
      t = this.table;
    t[o] = a;
    t[o + 1] = b;
    t[o + 2] = c;
    t[o + 3] = d;
  }

  sync(sim: WorldSimState, scene: CarScene) {
    const round = ++this.round,
      { eye, zoom, night } = scene,
      q = this.quality;
    this.count.shown = this.count.fine = this.count.plain = this.count.pieces = 0;
    for (const v of sim.vehicles) {
      const e = this.cars.get(v.id);
      if (e && e.spec === vehicleSpec(v)) e.alive = round;
      else {
        if (e) this.leave(v.id, e);
        this.enter(v, round);
      }
    }
    for (const [id, e] of this.cars) if (e.alive !== round) this.leave(id, e);
    this.share(sim, scene);
    let shadows = 0,
      panes = false;
    const blink = Math.sin(sim.elapsedTime * 16) > 0;
    for (const v of sim.vehicles) {
      const e = this.cars.get(v.id);
      if (!e) continue;
      const d = Math.hypot(v.x - eye.x, v.y - eye.y, v.z - eye.z) * zoom,
        mine = v.id === sim.player.inVehicleId,
        shown = mine || d < q.end;
      if (!shown) {
        if (e.geometry >= 0) this.batch.setVisibleAt(e.row, false);
        e.geometry = -1;
        continue;
      }
      // A little late in both directions, so that nothing flickers at the border.
      const size = Math.max(1, e.spec.length / 5),
        edge = (at: number, further: boolean) => d > at * size * (further ? 0.93 : 1.07);
      e.level = edge(q.middle, e.level > 1) ? 2 : edge(q.full, e.level > 0) ? 1 : 0;
      const geometry = e.slot ? e.slot.geometry : this.levels.get(e.spec.name)![e.level];
      if (geometry !== e.geometry) {
        if (e.geometry < 0) this.batch.setVisibleAt(e.row, true);
        this.batch.setGeometryIdAt(e.row, geometry);
        e.geometry = geometry;
      }
      _m.makeRotationY(v.yaw).setPosition(v.x, v.y, v.z);
      this.batch.setMatrixAt(e.row, _m);
      this.write(v, e, scene, night, blink);
      this.count.shown++;
      if (e.slot) this.count[e.slot.fine ? 'fine' : 'plain']++;
      if (v.id === scene.inside && e.slot?.fine && v.hp > 0) {
        panes = true;
        this.glass.matrix.copy(_m);
        this.glass.matrixWorldNeedsUpdate = true;
        this.glass.material.row.value = e.row;
        if (this.glass.userData.slot !== e.slot || this.glass.userData.work !== e.slot.work) this.cutPanes(e.slot);
      }
      if (v.y < 1.2 && d < 190 && shadows < CARS) {
        const { width, length } = e.spec;
        _m.makeRotationY(v.yaw).setPosition(v.x, v.y + 0.026, v.z);
        _m.scale(_s.set(width * 1.48, 1, length * 1.27));
        this.contact.setMatrixAt(shadows++, _m);
      }
    }
    this.glass.visible = panes;
    this.contact.count = shadows;
    this.contact.visible = shadows > 0;
    if (shadows) this.contact.instanceMatrix.needsUpdate = true;
    this.showLoose(sim, scene, round);
    this.uniforms.uCars.value.needsUpdate = true;
  }

  private enter(v: VehicleState, round: number) {
    const row = this.rows.pop();
    if (row === undefined) return;
    const spec = vehicleSpec(v);
    this.cars.set(v.id, { row, spec, kit: kitOf(spec), level: 2, slot: null, next: null, alive: round, geometry: -1 });
  }
  private leave(id: string, e: Entry) {
    this.batch.setVisibleAt(e.row, false);
    this.rows.push(e.row);
    this.clear(e);
    this.cars.delete(id);
  }
  private clear(e: Entry) {
    if (e.slot) this.free(e.slot);
    if (e.next) this.free(e.next);
    e.slot = e.next = null;
  }
  private free(s: Slot) {
    if (s.work) {
      const list = this.spare.get(s.work.dense) ?? [];
      if (list.length < 2) list.push(s.work);
      this.spare.set(s.work.dense, list);
    }
    s.owner = s.work = null;
    s.version = -1;
  }

  /** Decides which cars get a model of their own, and brings those models up to date. */
  private share(sim: WorldSimState, scene: CarScene) {
    const { eye, dt } = scene,
      want: { v: VehicleState; e: Entry; far: number; fine: boolean }[] = [];
    for (const v of sim.vehicles) {
      const e = this.cars.get(v.id);
      if (!e) continue;
      const doors = scene.doors(v),
        open = doors[0] > 0.004 || doors[1] > 0.004,
        hurt = (v.damage?.version ?? 0) > 0,
        mine = v.id === sim.player.inVehicleId || v.id === scene.inside;
      let far = Math.hypot(v.x - eye.x, v.z - eye.z);
      if (mine) far = -1000;
      else if (open) far -= 200;
      const fine = mine || open || (hurt && far < (e.slot?.fine ? NEARBY * 1.15 : NEARBY));
      if ((fine || (hurt && far < this.quality.end)) && !(e.spec.twoWheels && !hurt)) want.push({ v, e, far, fine });
      else this.clear(e);
    }
    want.sort((a, b) => a.far - b.far);
    let fine = 0,
      plain = 0;
    for (const w of want) {
      if (w.fine && fine < Math.min(FINE, this.quality.fine)) fine++;
      else {
        w.fine = false;
        if (plain >= Math.min(PLAIN, this.quality.plain)) {
          this.clear(w.e);
          continue;
        }
        plain++;
      }
    }
    // A pile-up bends many cars at once. The nearest are done first, the others some frames later.
    const until = performance.now() + SPEND;
    for (const { v, e, fine: kind } of want) {
      if (e.next && e.next.fine !== kind) {
        this.free(e.next);
        e.next = null;
      }
      if (!e.next && e.slot?.fine !== kind && performance.now() < until) {
        let s = this.slots.find((q) => !q.owner && q.fine === kind);
        if (!s && e.slot) {
          // Two cars that want to change places must not wait for each other for ever.
          this.free(e.slot);
          e.slot = null;
          s = this.slots.find((q) => !q.owner && q.fine === kind);
        }
        if (s) {
          this.fill(s, v.id, e.spec);
          e.next = s;
        }
      }
      if (e.next && this.follow(e.next, v.damage, dt, until)) {
        if (e.slot) this.free(e.slot);
        e.slot = e.next;
        e.next = null;
      } else if (e.slot) this.follow(e.slot, v.damage, dt, until);
    }
  }
  private fill(s: Slot, owner: string, spec: VehicleHandlingSpec) {
    const dense = this.denseOf(spec, s.fine ? 'fine' : 'plain'),
      work = this.spare.get(dense)?.pop() ?? new Bodywork(dense);
    work.reset();
    s.owner = owner;
    s.work = work;
    s.version = -1;
    const g = wrap(dense);
    g.boundingSphere = sphereOf(spec);
    this.batch.setGeometryAt(s.geometry, g);
  }
  /** Brings a model up to date, as far as there is time. Returns whether it can be shown. */
  private follow(s: Slot, d: Damage | undefined, dt: number, until: number): boolean {
    const work = s.work!,
      first = s.version < 0;
    if (!d) {
      // Repaired: as it left the factory.
      if (s.version > 0) {
        work.reset();
        this.batch.setGeometryAt(s.geometry, wrap(work.dense));
      }
      s.version = 0;
      return true;
    }
    if (!work.busy && !work.ready && d.version !== s.version && performance.now() < until) {
      work.begin(d, first);
      s.version = d.version;
      s.fresh = first;
    }
    const start = this.batch.getGeometryRangeAt(s.geometry)!.vertexStart,
      a = this.batch.geometry.attributes as Record<string, T.BufferAttribute>;
    let moved = !work.busy && work.moving;
    if (work.busy && performance.now() < until) work.go(until);
    if (work.take()) {
      moved = true;
      for (let r = 0; r < work.runs.length; r += 2) {
        const from = work.runs[r],
          to = work.runs[r + 1];
        (a.normal.array as Int8Array).set(work.normal.subarray(from * 4, to * 4), (start + from) * 4);
        (a.wear.array as Uint8Array).set(work.wear.subarray(from * 4, to * 4), (start + from) * 4);
        a.normal.addUpdateRange((start + from) * 4, (to - from) * 4);
        a.wear.addUpdateRange((start + from) * 4, (to - from) * 4);
      }
      a.normal.needsUpdate = a.wear.needsUpdate = true;
    }
    if (moved) {
      work.step(dt);
      work.show(a.position.array as Int16Array, start);
      for (let r = 0; r < work.runs.length; r += 2) a.position.addUpdateRange((start + work.runs[r]) * 4, (work.runs[r + 1] - work.runs[r]) * 4);
      a.position.needsUpdate = true;
    }
    if (!work.busy) s.fresh = false;
    return !s.fresh && s.version >= 0;
  }
  /** The triangles of the panes of one car, for the material one can look through. */
  private cutPanes(s: Slot) {
    const { index, kit } = s.work!.dense,
      start = this.batch.getGeometryRangeAt(s.geometry)!.vertexStart,
      to = this.glass.geometry.index!,
      list = to.array as Uint32Array;
    let n = 0;
    for (let i = 0; i < index.length && n + 3 <= list.length; i += 3) {
      if (kit[index[i] * 4] !== KIND.glass) continue;
      for (let k = 0; k < 3; k++) list[n++] = start + index[i + k];
    }
    to.needsUpdate = true;
    this.glass.geometry.setDrawRange(0, n);
    Object.assign(this.glass.userData, { slot: s, work: s.work });
  }

  /** The row of a car in the table. */
  private write(v: VehicleState, e: Entry, scene: CarScene, night: number, blink: boolean) {
    const { row, spec, kit } = e,
      d = v.damage,
      b = anatomyOf(v.specId),
      tint = _c.setHex(v.customColor ?? spec.primaryColor),
      driven = v.occupiedByPlayer || v.aiRole !== 'none',
      live = v.aiRole === 'police' || v.specId === 'taraz_ambulance',
      dead = !!v.wreck || !!d?.dead,
      clear = scene.inside === v.id && v.hp > 0 && !!e.slot?.fine,
      doors = scene.doors(v);
    let flags = (spec.twoWheels ? FLAG.bike : 0) | (clear ? FLAG.clear : 0) | (v.flashTimer > 0 ? FLAG.flash : 0),
      gone = v.wreck || v.occupiedByPlayer || v.aiRole === 'none' || v.patrol?.parked ? 1 << JOINT.driver : 0,
      panes = 0,
      hood = 0,
      trunk = 0,
      right = doors[0],
      left = doors[1],
      front = 0,
      rear = 0;
    this.cell(row, 0, tint.r, tint.g, tint.b, v.wreck ? 1 : 0);
    this.cell(row, 1, dead ? 0 : 0.66 + (driven ? 9 * night : 0), dead ? 0 : v.braking ? 7 : 0.7 + 2.2 * night, live && !dead ? (blink ? 9 : 0.3) : 0, live && !dead ? (blink ? 0.3 : 9) : 0);
    stanceOf(v, _stance);
    if (d) {
      flags |= FLAG.hurt;
      for (let p = 0; p < d.state.length; p++) if (d.state[p] === 2) gone |= 1 << p;
      for (const p of d.panes) if (p.state === 2) panes |= 1 << (p.id - PANE);
      hood = d.swing[PART.hood]?.angle ?? 0;
      trunk = d.swing[PART.trunk]?.angle ?? 0;
      right = Math.max(right, (d.swing[PART.doorR]?.angle ?? 0) / 1.12);
      left = Math.max(left, (d.swing[PART.doorL]?.angle ?? 0) / 1.12);
      const f = d.swing[PART.bumperF],
        r = d.swing[PART.bumperR];
      if (f) front = f.angle * f.side;
      if (r) rear = r.angle * r.side;
      [PART.lampFR, PART.lampFL, PART.lampRR, PART.lampRL].forEach((p, i) => {
        if (d.state[p]) flags |= FLAG.blind << i;
      });
      const c = d.corners,
        fr = frameOf(v.specId);
      WHEELS.forEach((id, i) => {
        const p = b.parts.find((q) => q.id === id);
        if (p) shiftAt(fr, d.move, p.x, p.y, p.z, _wheel, i * 3);
      });
      const pushed = (i: number, k: number) => Math.max(-0.14, Math.min(0.14, _wheel[i * 3 + k] * 0.8));
      this.cell(row, 6, c[0].toe, c[1].toe, c[2].toe, c[3].toe);
      this.cell(row, 7, c[0].camber, c[1].camber, c[2].camber, c[3].camber);
      this.cell(row, 8, flat(c[0].air), flat(c[1].air), flat(c[2].air), flat(c[3].air));
      this.cell(row, 9, pushed(0, 0), pushed(1, 0), pushed(2, 0), pushed(3, 0));
      this.cell(row, 10, pushed(0, 2), pushed(1, 2), pushed(2, 2), pushed(3, 2));
      shiftAt(fr, d.move, 0.36, b.belt, (b.frontZ + b.rearZ) / 2 + 0.2, _wheel, 0);
      this.cell(row, 11, _wheel[0], _wheel[1], _wheel[2], 0);
      let n = 0;
      for (const p of d.panes) {
        if (p.state !== 1) continue;
        for (const k of p.cracks) if (n < 4) this.cell(row, 12 + n++, k.x, k.y, k.z, p.id + Math.min(0.98, k.r / 2));
      }
      while (n < 4) this.cell(row, 12 + n++, 0, 0, 0, 0);
    }
    this.cell(row, 2, v.wheelSpin, v.wheelSpin + scene.spin(v.id), v.steerAngle, flags);
    this.cell(row, 3, v.rollAngle + _stance.roll, v.pitchAngle + _stance.pitch, scene.tremor(v.id) - _stance.drop, kit.row);
    this.cell(row, 4, right, left, hood, trunk);
    this.cell(row, 5, front, rear, gone, panes);
  }

  // ---- Parts that have come off
  private showLoose(sim: WorldSimState, scene: CarScene, round: number) {
    let cut = false;
    for (const o of sim.loose) {
      let p = this.loose.get(o.id);
      if (!p) {
        const own = this.modelOf(o);
        // The blow that tore it off is still being worked into the metal. That takes some frames,
        // and a hard one tears off several parts, which are cut out one after another.
        if ((own?.busy || cut) && o.age < 0.2) continue;
        cut = true;
        own?.go();
        p = this.pick(o, own) ?? undefined;
        if (!p) continue;
        this.loose.set(o.id, p);
      }
      p.alive = round;
      const near = Math.hypot(o.x - scene.eye.x, o.z - scene.eye.z) * scene.zoom < Math.min(150, this.quality.end);
      this.batch.setVisibleAt(p.row, near);
      if (!near) continue;
      this.count.pieces++;
      _m.compose(_v.set(o.x, o.y, o.z), _q.set(...o.q), _s.set(1, 1, 1));
      this.batch.setMatrixAt(p.row, _m);
    }
    for (const [id, p] of this.loose) {
      if (p.alive === round) continue;
      this.batch.setVisibleAt(p.row, false);
      this.rows.push(p.row);
      const s = this.pieces.find((q) => q.geometry === p.geometry);
      if (s) s.owner = 0;
      this.loose.delete(id);
    }
  }
  /** The bent model of the car that a part has come from. */
  private modelOf(o: Loose): Bodywork | null {
    const e = this.cars.get(o.car);
    if (!e || e.spec !== vehicleSpec({ specId: o.spec, division: o.division })) return null;
    return (e.next?.fine ? e.next : e.slot?.fine ? e.slot : null)?.work ?? null;
  }
  /** Cuts the part out of the car as it is now, with all its dents. */
  private pick(o: Loose, work: Bodywork | null): Piece | null {
    const store = this.pieces.find((s) => !s.owner);
    if (!store || !this.rows.length) return null;
    const dense = work?.dense ?? this.denseOf(vehicleSpec({ specId: o.spec, division: o.division }), 'fine'),
      from = work?.goal ?? dense.rest,
      { list, index } = dense.cuts[o.part] ?? { list: [], index: [] };
    if (!list.length || list.length > ROOM.piece[0] || index.length > ROOM.piece[1]) return null;
    const box = new T.Box3();
    for (const i of list) box.expandByPoint(_v.set(from[i * 3], from[i * 3 + 1], from[i * 3 + 2]));
    const mid = o.wheel ? new T.Vector3(...o.middle) : box.getCenter(new T.Vector3()),
      g = new T.BufferGeometry(),
      take = <A extends Float32Array | Int8Array | Uint8Array | Uint16Array>(src: A, k: number, to: A) => {
        for (let j = 0, o = 0; j < list.length; j++) for (let c = 0, i = list[j] * k; c < k; c++) to[o++] = src[i + c];
        return to;
      },
      n = list.length,
      position = take(from, 3, new Float32Array(n * 3));
    for (let i = 0; i < n; i++) {
      position[i * 3] -= mid.x;
      position[i * 3 + 1] -= mid.y;
      position[i * 3 + 2] -= mid.z;
    }
    g.setAttribute('position', placesOf(position));
    g.setAttribute('normal', new T.BufferAttribute(take(work?.normal ?? dense.normal, 4, new Int8Array(n * 4)), 4, true));
    g.setAttribute('hue', new T.BufferAttribute(take(dense.hue, 4, new Uint8Array(n * 4)), 4, true));
    g.setAttribute('kit', new T.BufferAttribute(take(dense.kit, 4, new Uint8Array(n * 4)), 4));
    g.setAttribute('spot', new T.BufferAttribute(take(dense.spot, 2, new Uint16Array(n * 2)), 2, true));
    g.setAttribute('wear', new T.BufferAttribute(work ? take(work.wear, 4, new Uint8Array(n * 4)) : new Uint8Array(n * 4), 4, true));
    g.setIndex(index);
    g.boundingSphere = box.getBoundingSphere(new T.Sphere());
    g.boundingSphere.center.sub(mid);
    this.batch.setGeometryAt(store.geometry, g);
    store.owner = o.id;
    const row = this.rows.pop()!,
      tint = _c.setHex(paintOf(o)),
      burnt = this.wrecked(o.car);
    this.batch.setGeometryIdAt(row, store.geometry);
    this.batch.setVisibleAt(row, true);
    for (let k = 0; k < TEXELS; k++) this.cell(row, k, 0, 0, 0, 0);
    this.cell(row, 0, tint.r, tint.g, tint.b, burnt ? 0.8 : 0);
    this.cell(row, 2, 0, 0, 0, FLAG.loose);
    return { row, geometry: store.geometry, alive: this.round };
  }
  /** Set by the engine: whether this car has burnt out. */
  wrecked: (id: string) => boolean = () => false;

  dispose() {
    this.batch.dispose();
    this.batch.material.dispose();
    this.batch.customDepthMaterial?.dispose();
    this.glass.geometry.dispose();
    this.glass.material.dispose();
    this.contact.geometry.dispose();
    this.contact.dispose();
    (this.contact.material as T.Material).dispose();
    this.uniforms.uCars.value.dispose();
    this.uniforms.uHinges.value.dispose();
  }
}
const flat = (air: number) => (1 - air) * 0.055,
  _m = new T.Matrix4(),
  _v = new T.Vector3(),
  _s = new T.Vector3(),
  _q = new T.Quaternion(),
  _c = new T.Color(),
  _wheel = new Float32Array(12),
  _stance = { drop: 0, roll: 0, pitch: 0 };
