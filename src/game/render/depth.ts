import * as T from 'three';

// three.js draws all shadows with one material. Whenever an instanced mesh follows a jointed or a
// plain one, it looks up the right program for it again, several times in every frame. With a
// material for each kind of mesh the answer never changes.

const make = (name: string) => Object.assign(new T.MeshDepthMaterial(), { name });
const plain = make('shadow'),
  many = make('shadow of many'),
  tinted = make('shadow of many, tinted'),
  jointed = make('shadow of a figure');
/** The right one for a mesh. Leaves need one of their own, because their shape is in a picture. */
export function depthFor(mesh: T.Mesh): T.Material {
  const m = mesh.material as T.Material & { alphaTest?: number };
  if (m.alphaTest) return make('shadow of leaves');
  if (mesh instanceof T.InstancedMesh) return mesh.instanceColor ? tinted : many;
  return mesh instanceof T.SkinnedMesh ? jointed : plain;
}
/** Give every mesh below that throws a shadow the material for its kind. */
export function sortShadows(root: T.Object3D) {
  root.traverse((o) => {
    if (!(o instanceof T.Mesh) || !o.castShadow || o.customDepthMaterial || Array.isArray(o.material) || o instanceof T.BatchedMesh) return;
    o.customDepthMaterial = depthFor(o);
  });
}
