import * as T from 'three';
import { Sculpt } from '../sculpt';

// Solid things that fly, bounce and come to rest: shell casings, empty magazines, bits of concrete
// and glass, doors, wheels and sheet metal of a blown-up car. They need to know the ground and to
// make a sound when they hit it, so these few are moved here and not on the graphics card.

export type Piece = 'casing' | 'shell' | 'magazine' | 'chip' | 'panel' | 'wheel' | 'glass';
interface Shape {
  build: (b: Sculpt) => void;
  /** Distance from its middle to the ground when it lies flat, and share of speed kept in a bounce. */
  rest: number;
  bounce: number;
  metal: number;
  rough: number;
  share: number;
  shadow: boolean;
}
const tube = (b: Sculpt, color: number, r: number, from: number, to: number, n = 7, cap = 0x2a2119) => {
  const ring = (z: number, k: number): [number, number, number] => [Math.cos((k * 6.2832) / n) * r, Math.sin((k * 6.2832) / n) * r, z];
  for (let i = 0; i < n; i++) {
    b.quad(color, ring(from, i), ring(from, i + 1), ring(to, i + 1), ring(to, i));
    b.tri(color, [0, 0, from], ring(from, i + 1), ring(from, i));
    b.tri(cap, [0, 0, to - (to - from) * 0.12], ring(to, i), ring(to, i + 1));
  }
};
// `share` splits the room for scrap between the kinds. Casings have a room of their own.
const SHAPES: Record<Piece, Shape> = {
  // A little larger than life. True to scale they could not be seen from behind the shoulder.
  casing: { build: (b) => tube(b, 0xd8a544, 0.0085, -0.02, 0.02), rest: 0.009, bounce: 0.42, metal: 0.85, rough: 0.28, share: 1, shadow: false },
  shell: {
    build: (b) => {
      tube(b, 0xb52a22, 0.0145, -0.012, 0.036);
      tube(b, 0xd8a544, 0.0155, -0.034, -0.012);
    },
    rest: 0.0155,
    bounce: 0.34,
    metal: 0.3,
    rough: 0.45,
    share: 0.3,
    shadow: false,
  },
  magazine: {
    build: (b) => {
      b.box(0x1b1d23, 0, 0, 0, 0.034, 0.045, 0.17);
      b.box(0x30343d, 0, 0, 0.088, 0.036, 0.05, 0.014);
    },
    rest: 0.02,
    bounce: 0.2,
    metal: 0.4,
    rough: 0.5,
    share: 0.1,
    shadow: true,
  },
  chip: {
    build: (b) => {
      const p = [
        [0.9, 0.1, 0.2],
        [-0.7, 0.3, 0.6],
        [-0.2, -0.6, -0.8],
        [0.1, 0.85, -0.3],
        [0.3, -0.5, 0.8],
      ].map((v) => v.map((q) => q * 0.05) as [number, number, number]);
      for (const [i, j, k] of [
        [0, 3, 1],
        [0, 1, 4],
        [0, 4, 2],
        [0, 2, 3],
        [1, 3, 2],
        [1, 2, 4],
      ])
        b.tri(0xffffff, p[i], p[j], p[k]);
    },
    rest: 0.03,
    bounce: 0.3,
    metal: 0,
    rough: 0.95,
    share: 0.4,
    shadow: false,
  },
  panel: {
    build: (b) => {
      // A sheet that has been folded twice by the blast.
      const row = (x: number, z: number, y: number): [number, number, number][] => [
        [x, y, z - 0.36],
        [x + 0.05, y + 0.1, z],
        [x - 0.03, y - 0.03, z + 0.34],
      ];
      const rows = [row(-0.5, 0.04, 0.02), row(-0.16, 0, 0.12), row(0.2, -0.03, -0.02), row(0.52, 0.05, 0.14)];
      for (let i = 0; i < 3; i++)
        for (let j = 0; j < 2; j++) b.quad(0xffffff, rows[i][j], rows[i + 1][j], rows[i + 1][j + 1], rows[i][j + 1]);
    },
    rest: 0.06,
    bounce: 0.24,
    metal: 0.5,
    rough: 0.62,
    share: 0.3,
    shadow: true,
  },
  wheel: {
    build: (b) => {
      const n = 14,
        at = (r: number, x: number, k: number): [number, number, number] => [x, Math.cos((k * 6.2832) / n) * r, Math.sin((k * 6.2832) / n) * r];
      for (let i = 0; i < n; i++)
        for (const [r0, x0, r1, x1, c] of [
          [0.2, -0.1, 0.33, -0.1, 0x17181c],
          [0.33, -0.1, 0.33, 0.1, 0x1d1f24],
          [0.33, 0.1, 0.2, 0.1, 0x17181c],
          [0.2, -0.07, 0.2, 0.07, 0x3a3d42],
          [0.02, 0.03, 0.2, 0.06, 0x54575c],
        ])
          b.quad(c, at(r0, x0, i), at(r1, x1, i), at(r1, x1, i + 1), at(r0, x0, i + 1));
    },
    rest: 0.11,
    bounce: 0.46,
    metal: 0.1,
    rough: 0.85,
    share: 0.08,
    shadow: true,
  },
  glass: {
    build: (b) => {
      b.tri(0xffffff, [-0.03, 0, -0.02], [0.035, 0.002, -0.012], [0.004, 0, 0.034]);
      b.tri(0xffffff, [-0.03, 0.004, -0.02], [0.004, 0.004, 0.034], [0.035, 0.006, -0.012]);
    },
    rest: 0.006,
    bounce: 0.22,
    metal: 0.2,
    rough: 0.08,
    share: 0.5,
    shadow: false,
  },
};

interface Body {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  turn: T.Quaternion;
  spin: T.Vector3;
  size: number;
  age: number;
  life: number;
  lies: boolean;
  hits: number;
  /** Seconds that it still burns. */
  fire: number;
  last: { x: number; y: number; z: number };
  soot: number;
}
export interface Ground {
  /** Height of the ground, and whether it is hard enough to make things bounce and ring. */
  (x: number, z: number): { y: number; hard: boolean };
}
export interface ScrapEvents {
  hit?: (kind: Piece, body: Readonly<Body>, speed: number, hard: boolean) => void;
  /** A burning piece moves on: leave fire and smoke along its way. */
  burn?: (body: Readonly<Body>, dt: number) => void;
}
const _m = new T.Matrix4(),
  _at = new T.Vector3(),
  _size = new T.Vector3(),
  _q = new T.Quaternion(),
  _flat = new T.Quaternion(),
  _axis = new T.Vector3(),
  _color = new T.Color(),
  UP = new T.Vector3(0, 1, 0);

class Heap {
  readonly mesh: T.InstancedMesh<T.BufferGeometry, T.MeshStandardMaterial>;
  readonly bodies: Body[];
  n = 0;
  constructor(
    readonly kind: Piece,
    readonly room: number
  ) {
    const b = new Sculpt(),
      s = SHAPES[kind];
    s.build(b);
    this.mesh = new T.InstancedMesh(
      b.geometry(),
      new T.MeshStandardMaterial({
        vertexColors: true,
        metalness: s.metal,
        roughness: s.rough,
        side: T.DoubleSide,
        // Splinters of glass catch the light and let the ground show through.
        ...(kind === 'glass' ? { transparent: true, opacity: 0.5, depthWrite: false, forceSinglePass: true, envMapIntensity: 2.2 } : {}),
      }),
      room
    );
    this.mesh.setColorAt(0, _color.set(0xffffff));
    this.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.mesh.name = 'Scrap ' + kind;
    this.mesh.castShadow = s.shadow;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    // One piece without any size is drawn in the first frames. Otherwise the shader for the shadows of
    // flying metal is only built at the first explosion, and the picture stops for a moment.
    this.mesh.setMatrixAt(0, _m.makeScale(0, 0, 0));
    this.mesh.count = 1;
    let frames = 4;
    this.mesh.onAfterRender = () => {
      if (--frames > 0) return;
      this.mesh.onAfterRender = () => {};
      if (!this.n) this.mesh.visible = false;
    };
    this.bodies = Array.from({ length: room }, () => ({
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      turn: new T.Quaternion(),
      spin: new T.Vector3(),
      size: 1,
      age: 0,
      life: 0,
      lies: false,
      hits: 0,
      fire: 0,
      last: { x: 0, y: 0, z: 0 },
      soot: 0,
    }));
  }
}

export class Scrap {
  readonly root = new T.Group();
  private heaps: Record<Piece, Heap>;
  constructor(
    room: number,
    casings: number,
    private ground: Ground,
    private events: ScrapEvents = {}
  ) {
    this.root.name = 'Scrap';
    this.heaps = Object.fromEntries(
      (Object.keys(SHAPES) as Piece[]).map((k) => [
        k,
        new Heap(k, Math.max(3, Math.round((k === 'casing' || k === 'shell' ? casings : room) * SHAPES[k].share))),
      ])
    ) as Record<Piece, Heap>;
    this.root.add(...Object.values(this.heaps).map((h) => h.mesh));
  }
  /** Throw something. `spin` is in turns per second, `fire` seconds that it burns. */
  toss(kind: Piece, x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size = 1, color = 0xffffff, spin = 4, fire = 0) {
    const h = this.heaps[kind];
    let i = h.n;
    if (h.n < h.room) h.n++;
    else {
      // The oldest one goes.
      i = 0;
      for (let k = 1; k < h.n; k++) if (h.bodies[k].age / h.bodies[k].life > h.bodies[i].age / h.bodies[i].life) i = k;
    }
    const b = h.bodies[i],
      r = () => Math.random() - 0.5;
    Object.assign(b, { x, y, z, vx, vy, vz, size, life, fire, age: 0, lies: false, hits: 0, soot: 0 });
    b.last.x = x;
    b.last.y = y;
    b.last.z = z;
    b.turn.set(r(), r(), r(), r() + 0.01).normalize();
    b.spin.set(r(), r(), r()).normalize().multiplyScalar(spin * 6.2832 * (0.6 + 0.8 * Math.random()));
    h.mesh.setColorAt(i, _color.set(color));
    h.mesh.instanceColor!.needsUpdate = true;
    return b;
  }
  update(dt: number) {
    for (const h of Object.values(this.heaps)) {
      if (!h.n) continue;
      const s = SHAPES[h.kind];
      for (let i = h.n - 1; i >= 0; i--) {
        const b = h.bodies[i];
        b.age += dt;
        if (b.age >= b.life) {
          // The last one takes the place of the one that is gone, its colour included.
          const end = --h.n;
          h.bodies[i] = h.bodies[end];
          h.bodies[end] = b;
          h.mesh.getColorAt(end, _color);
          h.mesh.setColorAt(i, _color);
          h.mesh.instanceColor!.needsUpdate = true;
          continue;
        }
        if (!b.lies) this.fly(h.kind, s, b, dt);
        if (b.fire > 0) {
          b.fire -= dt;
          this.events.burn?.(b, dt);
        }
      }
      for (let i = 0; i < h.n; i++) {
        const b = h.bodies[i],
          // Sink away at the end instead of blinking out.
          k = Math.min(1, (b.life - b.age) / 0.7) * Math.min(1, b.age * 24 + 0.35);
        h.mesh.setMatrixAt(i, _m.compose(_at.set(b.x, b.y, b.z), b.turn, _size.setScalar(b.size * k)));
      }
      h.mesh.count = h.n;
      h.mesh.visible = h.n > 0;
      h.mesh.instanceMatrix.needsUpdate = true;
    }
  }
  private fly(kind: Piece, s: Shape, b: Body, dt: number) {
    // Steps of the same length at any frame rate.
    const n = Math.max(1, Math.ceil(dt / 0.009)),
      h = dt / n,
      rest = s.rest * b.size;
    for (let i = 0; i < n && !b.lies; i++) {
      b.vy -= 9.81 * h;
      const air = Math.exp(-h * (kind === 'panel' ? 0.55 : kind === 'glass' ? 0.8 : 0.12));
      b.vx *= air;
      b.vz *= air;
      b.x += b.vx * h;
      b.y += b.vy * h;
      b.z += b.vz * h;
      const w = b.spin.length();
      if (w > 1e-3) b.turn.premultiply(_q.setFromAxisAngle(_axis.copy(b.spin).divideScalar(w), w * h)).normalize();
      if (b.y - rest > 1.2) continue;
      const { y: floor, hard } = this.ground(b.x, b.z);
      if (b.y - rest > floor) continue;
      // Fallen through from the side of a kerb: it may only be lifted a little.
      b.y = floor + rest;
      const speed = -b.vy,
        keep = s.bounce * (hard ? 1 : 0.3) * (0.75 + 0.5 * Math.random());
      if (speed > 0.35) this.events.hit?.(kind, b, speed, hard);
      b.hits++;
      b.vy = speed * keep;
      const grip = hard ? 0.62 : 0.3;
      b.vx = b.vx * grip + (Math.random() - 0.5) * speed * 0.2 * keep;
      b.vz = b.vz * grip + (Math.random() - 0.5) * speed * 0.2 * keep;
      b.spin.multiplyScalar(0.55).add(_axis.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(speed * 3));
      if (b.vy < 0.4) {
        b.vy = 0;
        b.lies = Math.hypot(b.vx, b.vz) < 0.5 || b.hits > 7;
        if (b.lies) this.settle(kind, b);
      }
    }
  }
  /** Come to rest on a side it can really lie on. */
  private settle(kind: Piece, b: Body) {
    b.vx = b.vz = 0;
    if (kind === 'chip') return;
    // The axis that has to lie level, or stand upright.
    const upright = kind === 'casing' || kind === 'shell' || kind === 'magazine' ? _axis.set(0, 0, 1) : kind === 'wheel' ? _axis.set(1, 0, 0) : _axis.set(0, 1, 0);
    _at.copy(upright).applyQuaternion(b.turn);
    const goal = _size.copy(_at);
    if (kind === 'casing' || kind === 'shell' || kind === 'magazine') goal.y = 0;
    else goal.copy(UP).multiplyScalar(_at.y < 0 ? -1 : 1);
    if (goal.lengthSq() < 1e-4) goal.set(1, 0, 0);
    b.turn.premultiply(_flat.setFromUnitVectors(_at.normalize(), goal.normalize()));
  }
  get count() {
    return Object.values(this.heaps).reduce((n, h) => n + h.n, 0);
  }
  clear() {
    for (const h of Object.values(this.heaps)) {
      h.n = h.mesh.count = 0;
      h.mesh.visible = false;
    }
  }
  dispose() {
    for (const h of Object.values(this.heaps)) {
      h.mesh.geometry.dispose();
      h.mesh.material.dispose();
      h.mesh.dispose();
    }
  }
}
