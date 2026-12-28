import * as T from 'three';

// A fixed number of places for particles. A place is taken at birth, given back at the end of the
// life and used again, so nothing is ever allocated while the game runs. The description of each
// particle lies in a texture of floats. Every frame only a short list goes to the graphics card:
// which particles to draw, in which order, and how old they are.

/** Particles in one row of the texture. A particle never wraps around, so it uploads in one piece. */
const ROW = 32;

export class Pool {
  readonly data: Float32Array;
  readonly texture: T.DataTexture;
  /** Number of the place, age in seconds. */
  readonly pick: T.InstancedBufferAttribute;
  /** Moment of birth and end of life by the clock of the effects. */
  readonly born: Float64Array;
  readonly ends: Float64Array;
  readonly stride: number;
  /** The places in use, in no order. */
  readonly live: Int32Array;
  count = 0;
  private free: Int32Array;
  private left: number;

  constructor(
    readonly capacity: number,
    /** Texels of four floats that describe one particle. */
    readonly texels: number
  ) {
    const rows = Math.ceil(capacity / ROW);
    this.stride = texels * 4;
    this.data = new Float32Array(rows * ROW * this.stride);
    this.texture = new T.DataTexture(this.data, ROW * texels, rows, T.RGBAFormat, T.FloatType);
    this.texture.needsUpdate = true;
    this.pick = new T.InstancedBufferAttribute(new Float32Array(capacity * 2), 2).setUsage(T.DynamicDrawUsage);
    this.born = new Float64Array(capacity);
    this.ends = new Float64Array(capacity);
    this.live = new Int32Array(capacity);
    this.free = Int32Array.from({ length: capacity }, (_, i) => capacity - 1 - i);
    this.left = capacity;
  }

  /** A place for a particle that lives from `born` for `life` seconds. */
  take(born: number, life: number) {
    let slot: number;
    if (this.left > 0) {
      slot = this.free[--this.left];
      this.live[this.count++] = slot;
    } else {
      // Full. The one closest to its end makes room, out of a few drawn by lot.
      let best = 0,
        rest = Infinity;
      for (let i = 0; i < 7; i++) {
        const k = Math.floor(Math.random() * this.count),
          r = this.ends[this.live[k]];
        if (r < rest) {
          rest = r;
          best = k;
        }
      }
      slot = this.live[best];
    }
    this.born[slot] = born;
    this.ends[slot] = born + life;
    return slot;
  }
  /** The description of `slot` has been written. Send it with the next picture. */
  send(slot: number) {
    this.texture.addUpdateRange(slot * this.stride, this.stride);
    this.texture.needsUpdate = true;
  }
  /** Give back the place at index `i` of the list. The last one takes its index. */
  drop(i: number) {
    this.free[this.left++] = this.live[i];
    this.live[i] = this.live[--this.count];
  }
  /** Forget everything that is over. */
  expire(now: number) {
    for (let i = this.count - 1; i >= 0; i--) if (this.ends[this.live[i]] <= now) this.drop(i);
  }
  clear() {
    while (this.count) this.drop(this.count - 1);
  }
  dispose() {
    this.texture.dispose();
  }
  /** GLSL that reads texel `i` of the particle being drawn. */
  static readonly GLSL = /* glsl */ `
uniform highp sampler2D uParticles;attribute vec2 pick;
vec4 texel(int i){
  int slot=int(pick.x+.5)&8191,wide=textureSize(uParticles,0).x/${ROW};
  return texelFetch(uParticles,ivec2((slot%${ROW})*wide+i,slot/${ROW}),0);
}`;
}

/** What a camera sees, worked out once a frame. */
export class Eye {
  readonly at = new T.Vector3();
  readonly ahead = new T.Vector3();
  readonly right = new T.Vector3();
  readonly up = new T.Vector3();
  /** Half the width and height of the picture at a distance of one metre. */
  wide = 1;
  high = 1;
  look(camera: T.PerspectiveCamera) {
    const m = camera.matrixWorld;
    m.extractBasis(this.right, this.up, this.ahead);
    this.ahead.negate();
    this.at.setFromMatrixPosition(m);
    this.high = Math.tan(T.MathUtils.degToRad(camera.fov / 2));
    this.wide = this.high * camera.aspect;
  }
  /** Distance along the line of sight. */
  depth(x: number, y: number, z: number) {
    const { at, ahead } = this;
    return (x - at.x) * ahead.x + (y - at.y) * ahead.y + (z - at.z) * ahead.z;
  }
  distance(x: number, y: number, z: number) {
    return Math.hypot(x - this.at.x, y - this.at.y, z - this.at.z);
  }
  /** Whether any part of a ball can be in the picture. */
  sees(x: number, y: number, z: number, radius: number) {
    const { at, right, up } = this,
      dx = x - at.x,
      dy = y - at.y,
      dz = z - at.z,
      d = this.depth(x, y, z);
    if (d < -radius) return false;
    const e = Math.max(0, d);
    // The sides of the view lean outwards, which makes a ball reach further by that much.
    return (
      Math.abs(dx * right.x + dy * right.y + dz * right.z) < e * this.wide + radius * Math.sqrt(1 + this.wide ** 2) &&
      Math.abs(dx * up.x + dy * up.y + dz * up.z) < e * this.high + radius * Math.sqrt(1 + this.high ** 2)
    );
  }
}

const BUCKETS = 256;
/** Sorts particles from far to near in one pass: 256 distances, each four percent further. */
export class Order {
  private key: Uint8Array;
  private slot: Int32Array;
  private age: Float32Array;
  private start = new Int32Array(BUCKETS + 1);
  private n = 0;
  constructor(capacity: number) {
    this.key = new Uint8Array(capacity);
    this.slot = new Int32Array(capacity);
    this.age = new Float32Array(capacity);
  }
  begin() {
    this.n = 0;
    this.start.fill(0);
  }
  add(slot: number, age: number, depth: number) {
    const k = Math.max(0, Math.min(BUCKETS - 1, Math.floor((Math.log2(Math.max(0.25, depth)) + 2) * 21))),
      i = this.n++;
    this.key[i] = k;
    this.slot[i] = slot;
    this.age[i] = age;
    this.start[k]++;
  }
  /** Write the list, furthest first. Returns its length. */
  write(pick: T.InstancedBufferAttribute) {
    const { start, n } = this,
      to = pick.array as Float32Array;
    let sum = 0;
    for (let k = BUCKETS - 1; k >= 0; k--) {
      const c = start[k];
      start[k] = sum;
      sum += c;
    }
    for (let i = 0; i < n; i++) {
      const at = start[this.key[i]]++ * 2;
      to[at] = this.slot[i];
      to[at + 1] = this.age[i];
    }
    if (n) {
      pick.clearUpdateRanges();
      pick.addUpdateRange(0, n * 2);
      pick.needsUpdate = true;
    }
    return n;
  }
}

/** A square for every particle in the list. */
export function cards(pool: Pool) {
  const g = new T.InstancedBufferGeometry(),
    plane = new T.PlaneGeometry(2, 2);
  g.index = plane.index;
  g.setAttribute('position', plane.attributes.position);
  g.setAttribute('pick', pool.pick);
  g.instanceCount = 0;
  return g;
}
