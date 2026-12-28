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
  private color = new T.Color(1, 1, 1);
  private finish: V3 = [0.6, 0, 0];

  /** Colour and finish of everything that follows. */
  ink(hex: number, roughness = 0.6, metalness = 0, glow = 0) {
    this.color.setHex(hex);
    this.finish = [roughness, metalness, glow];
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
