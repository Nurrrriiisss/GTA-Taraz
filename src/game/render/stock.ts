import * as T from 'three';
import { CASTER, STATIC } from './shadows';

// All copies of one thing in the whole city (a house, a balcony, a street lamp, a tree) in one long
// list. For every picture only those that can be seen are copied into a short list, and that is drawn
// in one call. There used to be a mesh for every square of the city, some 3500 of them.

/** A list that is filled again and again and grows when it has to. */
class Shelf {
  readonly mesh: T.InstancedMesh;
  private room: number;
  count = 0;
  constructor(source: T.InstancedMesh, tinted: boolean) {
    this.room = 64;
    this.mesh = new T.InstancedMesh(source.geometry, source.material, this.room);
    this.mesh.name = source.name;
    this.mesh.receiveShadow = source.receiveShadow;
    this.mesh.renderOrder = source.renderOrder;
    this.mesh.frustumCulled = this.mesh.matrixAutoUpdate = false;
    if (tinted) this.mesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(this.room * 3), 3);
    this.dynamic();
    this.mesh.count = 0;
    this.mesh.visible = false;
  }
  private dynamic() {
    this.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.mesh.instanceColor?.setUsage(T.DynamicDrawUsage);
  }
  begin() {
    this.count = 0;
  }
  private grow() {
    const { mesh } = this,
      m = new Float32Array(this.room * 2 * 16);
    m.set(mesh.instanceMatrix.array);
    const c = mesh.instanceColor ? new Float32Array(this.room * 2 * 3) : null;
    if (c) c.set(mesh.instanceColor!.array);
    // Frees the small buffers on the graphics card. The mesh goes on with the large ones.
    mesh.dispose();
    this.room *= 2;
    mesh.instanceMatrix = new T.InstancedBufferAttribute(m, 16);
    if (c) mesh.instanceColor = new T.InstancedBufferAttribute(c, 3);
    this.dynamic();
  }
  put(matrices: Float32Array, colors: Float32Array | null, i: number) {
    if (this.count >= this.room) this.grow();
    const n = this.count++,
      to = this.mesh.instanceMatrix.array as Float32Array;
    for (let k = 0, a = i * 16, b = n * 16; k < 16; k++) to[b + k] = matrices[a + k];
    if (!colors) return;
    const tint = this.mesh.instanceColor!.array as Float32Array;
    tint[n * 3] = colors[i * 3];
    tint[n * 3 + 1] = colors[i * 3 + 1];
    tint[n * 3 + 2] = colors[i * 3 + 2];
  }
  end() {
    const { mesh, count } = this;
    mesh.count = count;
    mesh.visible = count > 0;
    if (!count) return;
    mesh.instanceMatrix.clearUpdateRanges();
    mesh.instanceMatrix.addUpdateRange(0, count * 16);
    mesh.instanceMatrix.needsUpdate = true;
    if (!mesh.instanceColor) return;
    mesh.instanceColor.clearUpdateRanges();
    mesh.instanceColor.addUpdateRange(0, count * 3);
    mesh.instanceColor.needsUpdate = true;
  }
}

export class Stock {
  readonly seen: Shelf;
  readonly cast: Shelf | null;
  readonly count: number;
  readonly matrices: Float32Array;
  readonly colors: Float32Array | null;
  /** Middle and radius of every copy. */
  readonly spheres: Float32Array;
  /** Where the copies of a district begin, and one more at the end. */
  first = new Uint32Array(1);
  private order: Uint16Array | null;
  /** Number of triangles of one copy. */
  readonly triangles: number;

  /** `districtOf` files a place. The meshes must share geometry and material. */
  constructor(sources: T.InstancedMesh[], districtOf: (x: number, z: number) => number, wide: boolean) {
    const [source] = sources,
      n = (this.count = sources.reduce((sum, m) => sum + m.count, 0)),
      g = source.geometry;
    if (!g.boundingSphere) g.computeBoundingSphere();
    const b = g.boundingSphere!,
      matrices = new Float32Array(n * 16),
      colors = source.instanceColor ? new Float32Array(n * 3) : null,
      order = new Uint16Array(n);
    let at = 0;
    for (const m of sources) {
      matrices.set((m.instanceMatrix.array as Float32Array).subarray(0, m.count * 16), at * 16);
      if (colors && m.instanceColor) colors.set((m.instanceColor.array as Float32Array).subarray(0, m.count * 3), at * 3);
      at += m.count;
    }
    for (let i = 0; i < n; i++) order[i] = districtOf(matrices[i * 16 + 12], matrices[i * 16 + 14]);
    this.matrices = matrices;
    this.colors = colors;
    this.order = order;
    this.spheres = new Float32Array(n * 4);
    this.triangles = (g.index ? g.index.count : g.attributes.position.count) / 3;
    this.measure(b);
    this.seen = new Shelf(source, !!colors);
    this.cast = source.castShadow ? new Shelf(source, false) : null;
    if (this.cast) {
      this.cast.mesh.castShadow = true;
      this.cast.mesh.receiveShadow = false;
      this.cast.mesh.layers.set(CASTER);
      if (wide) this.cast.mesh.layers.enable(STATIC);
      if (source.customDepthMaterial) this.cast.mesh.customDepthMaterial = source.customDepthMaterial;
    }
    for (const m of sources) m.dispose();
  }
  private measure(b: T.Sphere) {
    const { matrices: m, spheres: s } = this,
      { x, y, z } = b.center;
    for (let i = 0; i < this.count; i++) {
      const o = i * 16;
      for (let k = 0; k < 3; k++) s[i * 4 + k] = m[o + k] * x + m[o + 4 + k] * y + m[o + 8 + k] * z + m[o + 12 + k];
      const long = (a: number) => m[o + a] ** 2 + m[o + a + 1] ** 2 + m[o + a + 2] ** 2;
      s[i * 4 + 3] = b.radius * Math.sqrt(Math.max(long(0), long(4), long(8)));
    }
  }
  /** Put the copies of a district next to each other. Call when the number of districts is known. */
  sort(districts: number) {
    const { order, count: n, matrices, colors, spheres } = this;
    if (!order) return;
    const first = (this.first = new Uint32Array(districts + 1));
    for (let i = 0; i < n; i++) first[order[i] + 1]++;
    for (let d = 0; d < districts; d++) first[d + 1] += first[d];
    const next = first.slice(),
      m = matrices.slice(),
      c = colors?.slice(),
      s = spheres.slice();
    for (let i = 0; i < n; i++) {
      const to = next[order[i]]++;
      matrices.set(m.subarray(i * 16, i * 16 + 16), to * 16);
      if (c) colors!.set(c.subarray(i * 3, i * 3 + 3), to * 3);
      spheres.set(s.subarray(i * 4, i * 4 + 4), to * 4);
    }
    this.order = null;
  }
  get meshes() {
    return this.cast ? [this.seen.mesh, this.cast.mesh] : [this.seen.mesh];
  }
}
