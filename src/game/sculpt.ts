// A tiny mesh builder. Build detail into the vertex buffers instead of making
// a draw call per seam, door handle, cuff, hair lock or wheel spoke.
import * as T from 'three';
export type P = [number, number, number];
export type Ring = [y: number, rx: number, rz: number, z?: number, x?: number, gain?: number];
const cube = new T.BoxGeometry().toNonIndexed();
export const tint = (color: number, k: number) => new T.Color(color).multiplyScalar(k).getHex();
export class Sculpt {
  private pos: number[] = [];
  private colors: number[] = [];
  private indices: number[] = [];
  private paint = new T.Color();
  /** Vehicles only: what comes next belongs to this part and this pane, see damage/anatomy.ts. */
  part = 0;
  pane = 0;
  /** Boxes that are thinner than this in two directions are left out. For the simple models far away. */
  least = 0;
  private marks: number[] = [];
  point(v: P, c: number, gain = 1) {
    const n = this.pos.length / 3;
    this.pos.push(...v);
    this.marks.push(this.part, this.pane);
    this.paint.setHex(c).multiplyScalar(gain);
    this.colors.push(this.paint.r, this.paint.g, this.paint.b);
    return n;
  }
  quad(c: number, a: P, b: P, d: P, e: P, shade = 1) {
    const i = this.point(a, c);
    this.point(b, c);
    this.point(d, c, shade);
    this.point(e, c, shade);
    this.indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  tri(c: number, a: P, b: P, d: P) {
    this.indices.push(this.point(a, c), this.point(b, c), this.point(d, c));
  }
  // Dimensions are full widths. Euler angles rotate around the centre of the part.
  box(c: number, x: number, y: number, z: number, w: number, h: number, d: number, rx = 0, ry = 0, rz = 0) {
    if (this.least && w + h + d - Math.max(w, h, d) - Math.min(w, h, d) < this.least) return;
    const q = new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz));
    const a = cube.attributes.position;
    const p = new T.Vector3();
    for (let i = 0; i < a.count; i++) {
      p.set(a.getX(i) * w, a.getY(i) * h, a.getZ(i) * d).applyQuaternion(q);
      this.indices.push(this.point([x + p.x, y + p.y, z + p.z], c));
    }
  }
  // Rings run from bottom to top. Shared vertices smooth the silhouette.
  // A lower exponent flattens the sides for tailored cloth or rounded luggage.
  loft(c: number, rings: Ring[], n = 10, power = 1, cap = true) {
    const shape = (v: number) => Math.sign(v) * Math.abs(v) ** power;
    const start = this.pos.length / 3;
    for (const [y, w, d, z = 0, x = 0, l = 1] of rings)
      for (let i = 0; i < n; i++) {
        const t = (2 * Math.PI * i) / n;
        this.point([x + w * shape(Math.sin(t)), y, z + d * shape(Math.cos(t))], c, l);
      }
    for (let row = 0; row < rings.length - 1; row++)
      for (let i = 0; i < n; i++) {
        const a = start + row * n + i,
          b = start + row * n + ((i + 1) % n);
        this.indices.push(a, b, b + n, a, b + n, a + n);
      }
    if (cap)
      for (const j of [0, rings.length - 1]) {
        const k = start + j * n;
        for (let i = 1; i < n - 1; i++) {
          if (j === 0) this.indices.push(k, k + i + 1, k + i);
          else this.indices.push(k, k + i, k + i + 1);
        }
      }
  }
  oval(c: number, x: number, y: number, z: number, w: number, h: number, d: number, n = 8) {
    this.loft(
      c,
      [
        [-1, 0.2],
        [-0.62, 0.79],
        [0, 1],
        [0.62, 0.79],
        [1, 0.2],
      ].map(([a, b]) => [y + a * h, w * b, d * b, z, x]),
      n
    );
  }
  geometry(marked = false) {
    const g = new T.BufferGeometry();
    if (marked) g.setAttribute('mark', new T.Uint8BufferAttribute(this.marks, 2));
    g.setAttribute('position', new T.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(this.colors, 3));
    g.setIndex(this.indices);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  }
  mount(parent: T.Object3D, material: T.Material, name: string, shadow = false, marked = false) {
    const mesh = new T.Mesh(this.geometry(marked), material);
    mesh.name = name;
    mesh.castShadow = mesh.receiveShadow = shadow;
    parent.add(mesh);
    return mesh;
  }
}
