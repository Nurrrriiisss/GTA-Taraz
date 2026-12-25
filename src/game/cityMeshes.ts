import * as THREE from 'three';
import type { BuildingBlockSpec } from './tarazMapData';
import type { ProceduralTextureSet } from './textures';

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

export function residentialBlocks(
  lots: BuildingBlockSpec[],
  textures: ProceduralTextureSet,
  shadows: boolean,
  night: { value: number }
) {
  const wall = new THREE.MeshStandardMaterial({ map: textures.facadeMap, roughness: 0.86 });
  // Repeat the window pattern in metres instead of stretching it across long blocks.
  wall.onBeforeCompile = (shader) => {
    shader.uniforms.night = night;
    const facade = 'varying vec2 panes; varying float wallLight; varying vec2 lot;\n';
    shader.vertexShader =
      facade +
      shader.vertexShader.replace(
        '#include <uv_vertex>',
        `
      #include <uv_vertex>
      vec3 dims=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
      vec2 count=max(vec2(1.),floor(vec2(abs(normal.x)>0.5 ? dims.z : dims.x, dims.y)/vec2(3.25,3.1)+.5));
      panes=uv*count;vMapUv=panes*.125;lot=instanceMatrix[3].xz;
      wallLight=.54+.46*uv.y;
    `
      );
    shader.fragmentShader =
      facade +
      'uniform float night;\n' +
      shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `
      #include <emissivemap_fragment>
      diffuseColor.rgb*=wallLight;
      vec2 cell=floor(panes)+floor(lot);
      float lit=fract(sin(dot(cell,vec2(93.1,17.2)))*354.94);
      vec2 pane=abs(fract(panes)-vec2(.50,.44));
      vec2 aa=max(vec2(.018),fwidth(panes)*.48);
      vec2 mask=1.-smoothstep(vec2(.265,.297)-aa,vec2(.265,.297)+aa,pane);
      float curtain=mix(.48,1.,smoothstep(.01,.055,pane.x));
      vec3 lamp=lit>.92?vec3(.36,.68,.89):vec3(1.,.56,.185);
      totalEmissiveRadiance+=lamp*step(.62,lit)*night*mask.x*mask.y*curtain*(.42+lit*.58);
      `
      );
  };
  const geometry = new THREE.BoxGeometry();
  const bodies = new THREE.InstancedMesh(geometry, wall, lots.length);
  const roofGeo = new THREE.BoxGeometry();
  const peak = roofGeo.attributes.position;
  for (let i = 0; i < peak.count; i++) {
    if (peak.getY(i) > 0) peak.setXYZ(i, peak.getX(i) * 0.53, 0.5, peak.getZ(i) * 0.09);
  }
  roofGeo.computeVertexNormals();
  const roofs = new THREE.InstancedMesh(
    roofGeo,
    new THREE.MeshStandardMaterial({ roughness: 0.85 }),
    lots.length
  );
  const dummy = new THREE.Object3D(),
    color = new THREE.Color();
  lots.forEach(({ x, z, w, d, h, yaw, color: tint, accentColor }, i) => {
    dummy.rotation.y = yaw ?? 0;
    dummy.position.set(x, h / 2, z);
    dummy.scale.set(w, h, d);
    dummy.updateMatrix();
    bodies.setMatrixAt(i, dummy.matrix);
    bodies.setColorAt(i, color.setHex(tint));
    const rise = h < 9 && i % 4 !== 1 ? Math.min(2.7, d * 0.23, w * 0.25) : 0.49;
    dummy.position.y = h + rise * 0.5 - 0.05;
    dummy.scale.set(w + 0.78, rise, d + 0.78);
    dummy.updateMatrix();
    roofs.setMatrixAt(i, dummy.matrix);
    roofs.setColorAt(i, color.setHex(accentColor));
  });
  bodies.castShadow = shadows;
  bodies.receiveShadow = shadows;
  return [...partitionInstances(bodies), ...partitionInstances(roofs)];
}
