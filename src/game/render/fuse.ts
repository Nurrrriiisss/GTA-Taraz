import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const still = new T.Matrix4();
/** Which vertices are bare skin: those painted in the skin colour, darker or lighter. */
export function markFlesh(g: T.BufferGeometry, skin: number) {
  const tone = new T.Color(skin),
    c = g.attributes.color,
    flesh = new Uint8Array(c.count),
    len = tone.r ** 2 + tone.g ** 2 + tone.b ** 2;
  for (let i = 0; i < c.count; i++) {
    const r = c.getX(i),
      gr = c.getY(i),
      b = c.getZ(i),
      k = (r * tone.r + gr * tone.g + b * tone.b) / len;
    const off = (r - k * tone.r) ** 2 + (gr - k * tone.g) ** 2 + (b - k * tone.b) ** 2;
    flesh[i] = k > 0.3 && off < 2e-5 * k * k ? 255 : 0;
  }
  g.setAttribute('flesh', new T.BufferAttribute(flesh, 1, true));
}
/**
 * Draw all parts of a jointed model that share a material in one call. The parts stay in the
 * scene graph as bones, so every pose, wheel and steering knuckle keeps working as before.
 */
export function fuse(root: T.Object3D, skin?: number) {
  root.updateMatrixWorld(true);
  const groups = new Map<T.Material, T.Mesh[]>();
  root.traverse((o) => {
    if (!(o instanceof T.Mesh) || o instanceof T.SkinnedMesh || o instanceof T.InstancedMesh) return;
    if (Array.isArray(o.material) || !o.visible || !o.geometry.attributes.color) return;
    const list = groups.get(o.material);
    if (list) list.push(o);
    else groups.set(o.material, [o]);
  });
  const inverse = root.matrixWorld.clone().invert(),
    made: T.SkinnedMesh[] = [];
  for (const [material, parts] of groups) {
    if (parts.length < 2) continue;
    const box = new T.Box3(),
      here = new T.Matrix4();
    const pieces = parts.map((part, bone) => {
      const g = part.geometry.clone(),
        n = g.attributes.position.count;
      for (const name of Object.keys(g.attributes))
        if (!['position', 'normal', 'color', 'finish'].includes(name)) g.deleteAttribute(name);
      if (!g.index) g.setIndex([...Array(n).keys()]);
      const index = new Uint8Array(n * 4),
        weight = new Uint8Array(n * 4);
      for (let i = 0; i < n; i++) {
        index[i * 4] = bone;
        weight[i * 4] = 255;
      }
      g.setAttribute('skinIndex', new T.BufferAttribute(index, 4));
      g.setAttribute('skinWeight', new T.BufferAttribute(weight, 4, true));
      g.computeBoundingBox();
      box.union(g.boundingBox!.clone().applyMatrix4(here.multiplyMatrices(inverse, part.matrixWorld)));
      return g;
    });
    const geometry = mergeGeometries(pieces);
    pieces.forEach((g) => g.dispose());
    if (!geometry) continue;
    if (skin !== undefined) markFlesh(geometry, skin);
    const mesh = new T.SkinnedMesh(geometry, material);
    mesh.name = 'Fused ' + (parts[0].name || 'parts');
    mesh.castShadow = parts.some((p) => p.castShadow);
    mesh.receiveShadow = parts.some((p) => p.receiveShadow);
    // Limbs swing out of the rest pose, so leave room around it.
    mesh.boundingSphere = box.getBoundingSphere(new T.Sphere());
    mesh.boundingSphere.radius = mesh.boundingSphere.radius * 1.15 + 0.5;
    root.add(mesh);
    mesh.bind(new T.Skeleton(parts as unknown as T.Bone[], parts.map(() => still)), still);
    // No camera sees the originals any more. Their transforms still move the bones.
    for (const p of parts) p.layers.mask = 0;
    made.push(mesh);
  }
  return made;
}
/** Hidden models cost nothing: their matrices are only worked out while they are on show. */
export function sleepWhenHidden(root: T.Object3D) {
  root.updateMatrixWorld = function (force?: boolean) {
    if (this.visible) T.Object3D.prototype.updateMatrixWorld.call(this, force);
  };
}
