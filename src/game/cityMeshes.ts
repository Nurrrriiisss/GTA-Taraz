import * as THREE from 'three';

// Partition by block so the renderer can cull distant districts and the chase
// camera only raycasts against facades close enough to obstruct its view.
export function partitionInstances(source: THREE.InstancedMesh) {
  const cells = new Map<string, number[]>();
  const matrix = new THREE.Matrix4(),
    color = new THREE.Color();
  for (let i = 0; i < source.count; i++) {
    source.getMatrixAt(i, matrix);
    const key = Math.floor(matrix.elements[12] / 256) + '_' + Math.floor(matrix.elements[14] / 256);
    const indices = cells.get(key);
    if (indices) indices.push(i);
    else cells.set(key, [i]);
  }
  const chunks: THREE.InstancedMesh[] = [];
  for (const ids of cells.values()) {
    const part = new THREE.InstancedMesh(source.geometry, source.material, ids.length);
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
