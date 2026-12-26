import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { withAir } from './render/atmosphere';

// A workbench for detailed models that cost one draw call. Every vertex carries its colour and
// its finish: roughness, metalness and glow. Glow above zero always shines, below zero only at night.
export type V3 = [x: number, y: number, z: number];
export type Traits = Record<string, string | number>;

const shared = new Map<string, T.MeshStandardMaterial>();
/** The one material behind every forged model. Traits are the defines of render/atmosphere.ts. */
export function enamel(traits: Traits = {}, sides: T.Side = T.FrontSide) {
  const key = JSON.stringify(traits) + sides;
  let m = shared.get(key);
  if (m) return m;
  m = new T.MeshStandardMaterial({ vertexColors: true, side: sides });
  m.name = 'enamel';
  m.defines = { ...m.defines, ...traits };
  m.onBeforeCompile = (s) => {
    withAir(s);
    s.vertexShader = ('attribute vec3 finish;varying vec3 vFinish;\n' + s.vertexShader).replace(
      '#include <uv_vertex>',
      '#include <uv_vertex>\nvFinish=finish;'
    );
    s.fragmentShader = ('varying vec3 vFinish;\n' + s.fragmentShader)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=vFinish.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vFinish.y;')
      .replace(
        '#include <emissivemap_fragment>',
        'totalEmissiveRadiance+=vColor.rgb*(max(0.,vFinish.z)+max(0.,-vFinish.z)*uAir.x);\n#include <emissivemap_fragment>'
      );
  };
  m.customProgramCacheKey = () => 'taraz-enamel';
  shared.set(key, m);
  return m;
}

const _v = new T.Vector3(),
  _n = new T.Vector3(),
  _a = new T.Vector3(),
  _b = new T.Vector3(),
  _up = new T.Vector3(0, 1, 0);

export class Forge {
  private parts: T.BufferGeometry[] = [];
  private frame = new T.Matrix4();
  private color = new T.Color(1, 1, 1);
  private finish: V3 = [0.6, 0, 0];

  /** Colour and finish of everything that follows. */
  ink(hex: number, roughness = 0.6, metalness = 0, glow = 0) {
    this.color.setHex(hex);
    this.finish = [roughness, metalness, glow];
    return this;
  }
  /** Build a group of parts in another place. */
  at(x: number, y: number, z: number, build: () => void, ry = 0, rx = 0, rz = 0, scale: number | V3 = 1) {
    const outer = this.frame,
      s = typeof scale === 'number' ? _v.setScalar(scale) : _v.set(...scale);
    this.frame = outer
      .clone()
      .multiply(
        new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz, 'YXZ')), s)
      );
    build();
    this.frame = outer;
    return this;
  }
  add(g: T.BufferGeometry) {
    const n = g.attributes.position.count,
      rgb = new Float32Array(n * 3),
      finish = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      this.color.toArray(rgb, i * 3);
      finish.set(this.finish, i * 3);
    }
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
    if (!g.index) g.setIndex([...Array(n).keys()]);
    g.setAttribute('color', new T.BufferAttribute(rgb, 3));
    g.setAttribute('finish', new T.BufferAttribute(finish, 3));
    g.applyMatrix4(this.frame);
    // A mirrored frame turns every face inside out.
    if (this.frame.determinant() < 0) {
      const i = g.index!;
      for (let k = 0; k < i.count; k += 3) {
        const a = i.getX(k);
        i.setX(k, i.getX(k + 1));
        i.setX(k + 1, a);
      }
    }
    g.clearGroups();
    this.parts.push(g);
    return this;
  }
  /** x, y, z is the centre. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, rx = 0, ry = 0, rz = 0) {
    return this.add(
      new T.BoxGeometry(w, h, d).applyMatrix4(
        new T.Matrix4().makeRotationFromEuler(new T.Euler(rx, ry, rz)).setPosition(x, y, z)
      )
    );
  }
  /** A block with rounded edges, which catch the light. */
  slab(x: number, y: number, z: number, w: number, h: number, d: number, r = 0.02, rx = 0, ry = 0, rz = 0, steps = 1) {
    const radius = Math.min(r, w / 2.01, h / 2.01, d / 2.01);
    return this.add(
      new RoundedBoxGeometry(w, h, d, steps, radius).applyMatrix4(
        new T.Matrix4().makeRotationFromEuler(new T.Euler(rx, ry, rz)).setPosition(x, y, z)
      )
    );
  }
  /** A round bar between two points, thicker or thinner at the far end. */
  rod(from: V3, to: V3, r0: number, r1 = r0, sides = 8) {
    _a.set(...from);
    _b.set(...to);
    const len = _a.distanceTo(_b),
      turn = new T.Quaternion().setFromUnitVectors(_up, _n.subVectors(_b, _a).normalize());
    return this.add(
      new T.CylinderGeometry(r1, r0, len, sides).applyMatrix4(
        new T.Matrix4().compose(_a.add(_b).multiplyScalar(0.5), turn, _v.set(1, 1, 1))
      )
    );
  }
  /** A disc or drum whose axis is x, y or z. */
  drum(x: number, y: number, z: number, r: number, depth: number, axis: 'x' | 'y' | 'z' = 'y', sides = 20, r1 = r) {
    const g = new T.CylinderGeometry(r1, r, depth, sides);
    if (axis === 'x') g.rotateZ(-Math.PI / 2);
    if (axis === 'z') g.rotateX(Math.PI / 2);
    return this.add(g.translate(x, y, z));
  }
  ball(x: number, y: number, z: number, rx: number, ry = rx, rz = rx, sides = 16) {
    return this.add(new T.SphereGeometry(1, sides, Math.ceil(sides * 0.6)).scale(rx, ry, rz).translate(x, y, z));
  }
  /** A turned profile, [radius, height] from the bottom up. */
  lathe(x: number, y: number, z: number, points: [number, number][], sides = 24) {
    return this.add(new T.LatheGeometry(points.map(([r, h]) => new T.Vector2(r, h)), sides).translate(x, y, z));
  }
  /**
   * A skin over cross-sections with the same number of points. Sections run along the body and
   * their points run clockwise when you look along it.
   */
  loft(sections: V3[][], { closed = true, caps = true, smooth = true } = {}) {
    const n = sections[0].length,
      pos = sections.flat(2),
      index: number[] = [];
    for (let s = 0; s < sections.length - 1; s++)
      for (let i = 0; i < (closed ? n : n - 1); i++) {
        const a = s * n + i,
          b = s * n + ((i + 1) % n);
        index.push(a, b, a + n, b, b + n, a + n);
      }
    if (caps)
      for (const [s, flip] of [
        [0, true],
        [sections.length - 1, false],
      ] as const) {
        // Caps get their own points, so their edge stays sharp.
        const base = pos.length / 3;
        pos.push(...sections[s].flat());
        for (let i = 1; i < n - 1; i++)
          if (flip) index.push(base, base + i + 1, base + i);
          else index.push(base, base + i, base + i + 1);
      }
    let g: T.BufferGeometry = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setIndex(index);
    if (!smooth) g = g.toNonIndexed();
    g.computeVertexNormals();
    return this.add(g);
  }
  /** A round limb along a path: x, y, z, the radius across and the radius up. */
  limb(path: [x: number, y: number, z: number, across: number, up?: number][], sides = 10, caps = true) {
    const sections = path.map(([x, y, z, across, up = across], i): V3[] => {
      const a = path[Math.max(0, i - 1)],
        b = path[Math.min(path.length - 1, i + 1)];
      _n.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
      // Across is level, unless the limb stands upright.
      _a.crossVectors(Math.abs(_n.y) > 0.97 ? _v.set(0, 0, 1) : _up, _n).normalize();
      _b.crossVectors(_n, _a);
      return Array.from({ length: sides }, (_, k): V3 => {
        const t = (k / sides) * Math.PI * 2,
          c = Math.cos(t) * across,
          s = Math.sin(t) * up;
        return [x + _a.x * c + _b.x * s, y + _a.y * c + _b.y * s, z + _a.z * c + _b.z * s];
      });
    });
    return this.loft(sections, { caps });
  }
  /** A flat four-sided face, seen from the side where its corners run counter-clockwise. */
  face(a: V3, b: V3, c: V3, d: V3) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute([...a, ...b, ...c, ...d], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.computeVertexNormals();
    return this.add(g);
  }
  geometry() {
    const g = mergeGeometries(this.parts)!;
    this.parts.forEach((p) => p.dispose());
    this.parts = [];
    g.computeBoundingSphere();
    return g;
  }
  mesh(name: string, shadow = true, material: T.Material = enamel()) {
    const m = new T.Mesh(this.geometry(), material);
    m.name = name;
    m.castShadow = m.receiveShadow = shadow;
    return m;
  }
}
