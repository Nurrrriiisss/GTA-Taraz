import * as T from 'three';
import { DISTRICT, districtKey } from '../cityMeshes';
import { STATIC } from './shadows';
import type { Tier } from './quality';

/**
 * solid   houses, trunks, poles, streets: always shown with their district
 * detail  balconies, chimneys, porches: only nearby
 * leafy   trees made of leaves, up close
 * plain   the same trees as simple crowns
 * glow    halos of the street lamps, at night
 * shade   painted shadows for GPUs that draw no real ones
 */
export type Part = 'solid' | 'detail' | 'leafy' | 'plain' | 'glow' | 'shade';
interface District {
  group: T.Group;
  sphere: T.Sphere;
  parts: Record<Part, T.Mesh[]>;
  /** Drawn in full detail. The far city hides its copy. */
  near: boolean;
  index: number;
}
const parts = (): Record<Part, T.Mesh[]> => ({
  solid: [],
  detail: [],
  leafy: [],
  plain: [],
  glow: [],
  shade: [],
});

/** The city in squares of 256 metres. One test per square decides about everything inside. */
export class Districts {
  readonly root = new T.Group();
  readonly list: District[] = [];
  /** One texel per district, 255 while it is drawn in full detail. */
  readonly flags: T.DataTexture;
  private byKey = new Map<string, District>();
  private bits: Uint8Array;
  constructor(limit = 1024) {
    this.root.name = 'Districts';
    this.bits = new Uint8Array(limit);
    this.flags = new T.DataTexture(this.bits, limit, 1, T.RedFormat);
    this.flags.needsUpdate = true;
  }
  private district(key: string) {
    let d = this.byKey.get(key);
    if (!d) {
      d = {
        group: new T.Group(),
        sphere: new T.Sphere(new T.Vector3(), -1),
        parts: parts(),
        near: false,
        index: this.list.length,
      };
      this.byKey.set(key, d);
      this.list.push(d);
      this.root.add(d.group);
    }
    return d;
  }
  indexAt(x: number, z: number) {
    return this.district(districtKey(x, z)).index;
  }
  /** Meshes must carry userData.district, as partitionInstances() leaves them. */
  add(part: Part, meshes: T.Mesh[]) {
    for (const mesh of meshes) {
      const d = this.district(mesh.userData.district);
      if (mesh instanceof T.InstancedMesh) {
        if (!mesh.boundingSphere) mesh.computeBoundingSphere();
        d.sphere.union(mesh.boundingSphere!);
      } else {
        if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
        d.sphere.union(mesh.geometry.boundingSphere!);
      }
      if (mesh.castShadow && (part === 'solid' || part === 'plain')) mesh.layers.enable(STATIC);
      d.parts[part].push(mesh);
      d.group.add(mesh);
    }
  }
  /** Nothing in here ever moves, so its matrices are settled once. */
  freeze() {
    this.root.updateMatrixWorld(true);
    this.root.updateMatrixWorld = () => {};
  }
  update(eye: T.Vector3, frustum: T.Frustum, tier: Tier, night: boolean, range = tier.range) {
    let changed = false;
    for (const d of this.list) {
      if (d.sphere.radius < 0) continue;
      const dist = Math.max(0, d.sphere.center.distanceTo(eye) - d.sphere.radius),
        near = dist < range;
      if (near !== d.near) {
        d.near = near;
        this.bits[d.index] = near ? 255 : 0;
        changed = true;
      }
      // Whatever stands close may throw its shadow into the picture from behind the camera.
      const seen = (d.group.visible = near && (dist < 60 || frustum.intersectsSphere(d.sphere)));
      if (!seen) continue;
      const leafy = dist < tier.leaves,
        detail = dist < tier.detail;
      for (const m of d.parts.detail) m.visible = detail;
      for (const m of d.parts.leafy) m.visible = leafy;
      for (const m of d.parts.plain) m.visible = !leafy;
      for (const m of d.parts.glow) m.visible = night;
      for (const m of d.parts.shade) m.visible = !tier.shadow;
    }
    if (changed) this.flags.needsUpdate = true;
  }
  /** Show every static caster within `r` metres for the wide shadow map. Returns the undo. */
  show = (at: T.Vector3, r: number) => {
    const undo: [T.Object3D, boolean][] = [];
    const set = (o: T.Object3D, visible: boolean) => {
      undo.push([o, o.visible]);
      o.visible = visible;
    };
    for (const d of this.list) {
      const inside = d.sphere.radius >= 0 && Math.hypot(d.sphere.center.x - at.x, d.sphere.center.z - at.z) < r + DISTRICT * 0.7;
      set(d.group, inside);
      if (inside) for (const m of d.parts.plain) set(m, true);
    }
    return () => undo.forEach(([o, visible]) => (o.visible = visible));
  };
  dispose() {
    this.flags.dispose();
  }
}

/**
 * Single pieces that stand still: landmarks, shops, bridges, lawns. Each is shown up to a
 * distance that fits its size.
 */
export class Scenery {
  private list: { object: T.Object3D; sphere: T.Sphere; reach: number }[] = [];
  constructor(private root: T.Object3D) {}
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
      this.list.push({ object, sphere, reach: r < 3 ? 130 : r < 6 ? 220 : r < 12 ? 340 : r < 20 ? 900 : Infinity });
    }
  }
  update(eye: T.Vector3, frustum: T.Frustum, tier: Tier) {
    for (const { object, sphere, reach } of this.list) {
      const dist = sphere.center.distanceTo(eye) - sphere.radius;
      object.visible = dist < Math.min(reach, tier.horizon) && (dist < 60 || frustum.intersectsSphere(sphere));
    }
  }
}
