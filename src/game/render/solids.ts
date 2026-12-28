import * as T from 'three';

// What stands in the way of the camera and of bullets: every wall of the city, exactly as it is
// drawn. T.Raycaster would test all the triangles of a house for each ray. Here every mesh is
// sorted into columns over the ground once, and a ray meets only what stands beside its path.
// The answers are the same.

/** Least width of a column, metres. Smaller ones put big walls into too many lists. */
const WIDTH = 2;

interface Columns {
  x: number;
  z: number;
  size: number;
  nx: number;
  nz: number;
  /** Where the list of each column begins in the long list of triangles or copies. */
  start: Uint32Array;
  items: Uint32Array;
}
interface Solid {
  mesh: T.Mesh;
  bounds: T.Box3;
  /** From the world to the mesh. */
  back: T.Matrix4;
  both: boolean;
  columns: Columns | null;
}
const _ray = new T.Ray(),
  _from = new T.Vector3(),
  _way = new T.Vector3(),
  _own = new T.Vector3(),
  _to = new T.Vector3(),
  _copy = new T.Matrix4(),
  _box = new T.Box3();

/** Sort things by the rectangles they cover on the ground: x0, z0, x1, z1 for each. */
function sort(areas: Float32Array): Columns {
  const n = areas.length / 4;
  let x0 = Infinity,
    z0 = Infinity,
    x1 = -Infinity,
    z1 = -Infinity;
  for (let i = 0; i < areas.length; i += 4) {
    x0 = Math.min(x0, areas[i]);
    z0 = Math.min(z0, areas[i + 1]);
    x1 = Math.max(x1, areas[i + 2]);
    z1 = Math.max(z1, areas[i + 3]);
  }
  if (!n) x0 = z0 = x1 = z1 = 0;
  // About one column for every second thing, a little air around them all.
  const size = Math.max(WIDTH, Math.sqrt(((x1 - x0 + 1) * (z1 - z0 + 1)) / Math.max(1, n / 2)));
  x0 -= 0.01;
  z0 -= 0.01;
  const nx = Math.floor((x1 + 0.01 - x0) / size) + 1,
    nz = Math.floor((z1 + 0.01 - z0) / size) + 1,
    start = new Uint32Array(nx * nz + 1);
  const each = (then: (column: number, i: number) => void) => {
    for (let i = 0; i < n; i++) {
      const k = i * 4,
        // Things that end exactly on a border belong to both sides of it.
        a = Math.max(0, Math.floor((areas[k] - 1e-3 - x0) / size)),
        b = Math.max(0, Math.floor((areas[k + 1] - 1e-3 - z0) / size)),
        c = Math.min(nx - 1, Math.floor((areas[k + 2] + 1e-3 - x0) / size)),
        d = Math.min(nz - 1, Math.floor((areas[k + 3] + 1e-3 - z0) / size));
      for (let z = b; z <= d; z++) for (let x = a; x <= c; x++) then(z * nx + x, i);
    }
  };
  each((column) => start[column + 1]++);
  for (let i = 1; i < start.length; i++) start[i] += start[i - 1];
  const items = new Uint32Array(start[nx * nz]),
    at = start.slice();
  each((column, i) => (items[at[column]++] = i));
  return { x: x0, z: z0, size, nx, nz, start, items };
}

function columnsOf(mesh: T.Mesh): Columns {
  const g = mesh.geometry;
  if (mesh instanceof T.InstancedMesh) {
    g.computeBoundingBox();
    const areas = new Float32Array(mesh.count * 4);
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, _copy);
      _box.copy(g.boundingBox!).applyMatrix4(_copy);
      areas.set([_box.min.x, _box.min.z, _box.max.x, _box.max.z], i * 4);
    }
    return sort(areas);
  }
  const p = g.attributes.position.array,
    index = g.index?.array,
    n = (index?.length ?? p.length / 3) / 3,
    areas = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const a = (index ? index[i * 3] : i * 3) * 3,
      b = (index ? index[i * 3 + 1] : i * 3 + 1) * 3,
      c = (index ? index[i * 3 + 2] : i * 3 + 2) * 3,
      k = i * 4;
    areas[k] = Math.min(p[a], p[b], p[c]);
    areas[k + 1] = Math.min(p[a + 2], p[b + 2], p[c + 2]);
    areas[k + 2] = Math.max(p[a], p[b], p[c]);
    areas[k + 3] = Math.max(p[a + 2], p[b + 2], p[c + 2]);
  }
  return sort(areas);
}

export class Solids {
  private list: Solid[] = [];
  /** Triangles that all rays so far were tested against. */
  tested = 0;
  /** Which way the surface looks that the last ray has hit, in the world. */
  readonly normal = new T.Vector3();

  /** A mesh with one material and plain numbers for places. It must not move afterwards. */
  add(mesh: T.Mesh) {
    this.list.push({
      mesh,
      bounds: new T.Box3().setFromObject(mesh),
      back: mesh.matrixWorld.clone().invert(),
      both: (mesh.material as T.Material).side === T.DoubleSide,
      columns: null,
    });
  }
  /** Sorts one mesh after the other, for the quiet moments after the start. */
  *prepare() {
    for (const s of this.list) {
      s.columns ??= columnsOf(s.mesh);
      yield;
    }
  }
  /** Metres to the first surface that looks at the beginning of the ray, or Infinity. */
  cast(from: T.Vector3, way: T.Vector3, far: number): number {
    _ray.origin.copy(from);
    _ray.direction.copy(way);
    let best = far,
      hit: Solid | null = null;
    for (const s of this.list) {
      if (s.bounds.distanceToPoint(from) > best || !_ray.intersectsBox(s.bounds)) continue;
      const t = this.search(s, best);
      if (t < 0) continue;
      best = t;
      hit = s;
      this.normal.copy(_own);
    }
    if (!hit) return Infinity;
    this.normal.transformDirection(hit.mesh.matrixWorld);
    return best;
  }
  /** Along the columns of one mesh. Returns −1 when there is nothing before `far`. */
  private search(s: Solid, far: number): number {
    const c = (s.columns ??= columnsOf(s.mesh)),
      { size, nx, nz } = c,
      from = _from.copy(_ray.origin).applyMatrix4(s.back);
    // The direction keeps its scale, so distances are those of the world.
    const way = _way.copy(_ray.origin).add(_ray.direction).applyMatrix4(s.back).sub(from);
    // The part of the ray above the columns.
    let t = 0,
      end = far;
    for (const [o, d, wide] of [
      [from.x - c.x, way.x, nx * size],
      [from.z - c.z, way.z, nz * size],
    ]) {
      if (Math.abs(d) < 1e-9) {
        if (o < 0 || o > wide) return -1;
        continue;
      }
      const a = -o / d,
        b = (wide - o) / d;
      t = Math.max(t, Math.min(a, b));
      end = Math.min(end, Math.max(a, b));
    }
    if (t > end) return -1;
    const inside = (v: number, n: number) => Math.max(0, Math.min(n - 1, Math.floor(v / size)));
    let x = inside(from.x + way.x * t - c.x, nx),
      z = inside(from.z + way.z * t - c.z, nz);
    const sx = way.x < 0 ? -1 : 1,
      sz = way.z < 0 ? -1 : 1,
      copies = s.mesh instanceof T.InstancedMesh ? s.mesh : null;
    let best = far,
      found = false;
    while (true) {
      const column = z * nx + x,
        tx = Math.abs(way.x) < 1e-9 ? Infinity : (c.x + (x + (sx > 0 ? 1 : 0)) * size - from.x) / way.x,
        tz = Math.abs(way.z) < 1e-9 ? Infinity : (c.z + (z + (sz > 0 ? 1 : 0)) * size - from.z) / way.z,
        out = Math.min(tx, tz);
      for (let i = c.start[column]; i < c.start[column + 1]; i++) {
        const hit = copies ? this.copy(copies, c.items[i], s.both, best) : this.triangle(s.mesh.geometry, c.items[i], from, way, s.both, best);
        if (hit < 0) continue;
        best = hit;
        found = true;
      }
      if (best <= out || out > end) break;
      if (tx < tz) x += sx;
      else z += sz;
      if (x < 0 || z < 0 || x >= nx || z >= nz) break;
    }
    return found ? best : -1;
  }
  private copy(mesh: T.InstancedMesh, i: number, both: boolean, far: number) {
    mesh.getMatrixAt(i, _copy);
    const place = _copy;
    _back.copy(place).invert();
    const from = _near.copy(_from).applyMatrix4(_back),
      way = _to.copy(_from).add(_way).applyMatrix4(_back).sub(from),
      g = mesh.geometry,
      n = (g.index?.count ?? g.attributes.position.count) / 3;
    let best = far,
      found = false;
    for (let k = 0; k < n; k++) {
      const hit = this.triangle(g, k, from, way, both, best);
      if (hit < 0) continue;
      best = hit;
      found = true;
    }
    if (!found) return -1;
    _own.transformDirection(place);
    return best;
  }
  /** The test of T.Ray without vectors. Leaves the side of the triangle in `_own`. */
  private triangle(g: T.BufferGeometry, i: number, from: T.Vector3, way: T.Vector3, both: boolean, far: number): number {
    this.tested++;
    const p = g.attributes.position.array,
      index = g.index?.array,
      a = (index ? index[i * 3] : i * 3) * 3,
      b = (index ? index[i * 3 + 1] : i * 3 + 1) * 3,
      c = (index ? index[i * 3 + 2] : i * 3 + 2) * 3;
    const ax = p[a],
      ay = p[a + 1],
      az = p[a + 2],
      ux = p[b] - ax,
      uy = p[b + 1] - ay,
      uz = p[b + 2] - az,
      vx = p[c] - ax,
      vy = p[c + 1] - ay,
      vz = p[c + 2] - az,
      nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    let slope = way.x * nx + way.y * ny + way.z * nz;
    if (slope === 0 || (slope > 0 && !both)) return -1;
    const sign = slope > 0 ? 1 : -1;
    slope *= sign;
    const x = from.x - ax,
      y = from.y - ay,
      z = from.z - az,
      high = -sign * (x * nx + y * ny + z * nz);
    if (high < 0 || high > far * slope) return -1;
    const e = sign * (way.x * (y * vz - z * vy) + way.y * (z * vx - x * vz) + way.z * (x * vy - y * vx));
    if (e < 0) return -1;
    const f = sign * (way.x * (uy * z - uz * y) + way.y * (uz * x - ux * z) + way.z * (ux * y - uy * x));
    if (f < 0 || e + f > slope) return -1;
    _own.set(nx, ny, nz).normalize();
    return high / slope;
  }
}
const _back = new T.Matrix4(),
  _near = new T.Vector3();
