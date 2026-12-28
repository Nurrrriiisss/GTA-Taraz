import * as THREE from 'three';

/** Edge of a district in metres. The renderer shows and hides the city district by district. */
export const DISTRICT = 256;
export const districtKey = (x: number, z: number, size = DISTRICT) =>
  Math.floor(x / size) + '_' + Math.floor(z / size);

/** Split one instanced mesh by district, so the renderer can skip what is far or behind. */
export function partitionInstances(source: THREE.InstancedMesh, size = DISTRICT) {
  const cells = new Map<string, number[]>();
  const matrix = new THREE.Matrix4(),
    color = new THREE.Color();
  for (let i = 0; i < source.count; i++) {
    source.getMatrixAt(i, matrix);
    const key = districtKey(matrix.elements[12], matrix.elements[14], size);
    const indices = cells.get(key);
    if (indices) indices.push(i);
    else cells.set(key, [i]);
  }
  const chunks: THREE.InstancedMesh[] = [];
  for (const [key, ids] of cells) {
    const part = new THREE.InstancedMesh(source.geometry, source.material, ids.length);
    part.userData.district = key;
    // Lets the caller attach more data per instance.
    part.userData.ids = ids;
    part.castShadow = source.castShadow;
    part.receiveShadow = source.receiveShadow;
    ids.forEach((id, i) => {
      source.getMatrixAt(id, matrix);
      part.setMatrixAt(i, matrix);
      if (source.instanceColor) {
        source.getColorAt(id, color);
        part.setColorAt(i, color);
      }
    });
    part.computeBoundingSphere();
    chunks.push(part);
  }
  source.dispose();
  return chunks;
}
