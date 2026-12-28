import * as T from 'three';
import { partitionInstances } from '../cityMeshes';
import type { BuildingBlockSpec } from '../tarazMapData';
import { withAir } from './atmosphere';
import { RIDGE, roofColor, roofRise, WALL_GLSL, WALL_LAYOUT, WALL_PLACE, WALL_VARY, wallColor } from './facades';

// The rest of Taraz, out to the haze. Every house and tree of the city stands in here a second
// time in its simplest form, in squares of a kilometre with one draw call each. Districts that
// are drawn in full detail raise a flag, and their copies fold up in the vertex shader.
const SQUARE = 1024;
const HIDE = /* glsl */ `
#include <begin_vertex>
if(texelFetch(uNear,ivec2(int(far.x+.5),0),0).r>.5)transformed=vec3(0.,-9e3,0.);`;

export interface FarCity {
  meshes: T.InstancedMesh[];
  materials: T.Material[];
}
export function buildFarCity(
  lots: BuildingBlockSpec[],
  trees: readonly (readonly [number, number])[],
  indexAt: (x: number, z: number) => number,
  flags: T.Texture
): FarCity {
  const near = { value: flags };
  // Without its floor a box needs ten triangles.
  const box = new T.BoxGeometry(),
    faces: number[] = [];
  const up = box.attributes.normal,
    old = box.index!;
  for (let i = 0; i < old.count; i += 3)
    if (up.getY(old.getX(i)) > -0.5) faces.push(old.getX(i), old.getX(i + 1), old.getX(i + 2));
  box.setIndex(faces);
  const houses = new T.MeshLambertMaterial();
  houses.name = 'far houses';
  houses.defines = { TZ_FAR: 1 };
  houses.onBeforeCompile = (s) => {
    withAir(s);
    s.uniforms.uNear = near;
    s.vertexShader = (
      `${WALL_VARY}attribute vec4 far;uniform sampler2D uNear;flat varying float vRoof;\n` + s.vertexShader
    )
      .replace('#include <uv_vertex>', `#include <uv_vertex>${WALL_PLACE}\nvRoof=far.w;`)
      // far: district, how much the top is drawn in, whether this box is a roof
      .replace('#include <begin_vertex>', `${HIDE}\nif(position.y>0.)transformed.xz*=far.yz;`);
    s.fragmentShader = s.fragmentShader
      .replace(
        'void main() {',
        `\n${WALL_VARY}${WALL_GLSL}\nflat varying float vRoof;\nvoid main() {\nvec3 tzGlow=vec3(0.);`
      )
      .replace(
        '#include <alphamap_fragment>',
        `if(vRoof<.5&&vFace.z>=0.){
          ${WALL_LAYOUT}
          vec3 wall=diffuseColor.rgb*.82;
          if(house?vStyle.x>.62:(vStyle.x>=.42&&vStyle.x<.72))wall=(house||vStyle.x<.58)?vec3(.36,.19,.125):vec3(.5,.43,.34);
          wall*=.8+.34*tzNoise(vWall*vec2(.5,.2)+seed);
          vec3 glass=mix(vec3(.06,.08,.1),uSkyColor*.35,.35);
          diffuseColor.rgb=mix(wall,door?vec3(.13,.08,.05):glass,open*.92);
          tzGlow=lampTone*on*(.5+.75*pick)*uAir.x*open*(door?0.:1.)*(shopfront?2.2:1.35);
        }else diffuseColor.rgb*=.72+.4*tzNoise(vWall*.6);
        #include <alphamap_fragment>`
      )
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=tzGlow;\n#include <emissivemap_fragment>')
      // Pitched roofs are boxes with a narrow top, so their faces lean. Take the real slope.
      .replace(
        '#include <normal_fragment_begin>',
        `vec3 normal=normalize(vNormal);
        if(vRoof>.5){vec3 lean=normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition)));normal=lean*sign(dot(lean,vViewPosition));}
        vec3 nonPerturbedNormal=normal;`
      );
  };
  houses.customProgramCacheKey = () => 'taraz-far-houses';
  const mesh = new T.InstancedMesh(box, houses, lots.length * 2),
    item = new T.Object3D(),
    tint = new T.Color(),
    houseData: number[][] = [];
  lots.forEach((b, i) => {
    const district = indexAt(b.x, b.z),
      rise = roofRise(b),
      over = b.h < 9 ? 1 : 0.35;
    item.rotation.set(0, b.yaw ?? 0, 0);
    item.position.set(b.x, (b.h - 0.3) / 2, b.z);
    item.scale.set(b.w, b.h + 0.3, b.d);
    item.updateMatrix();
    mesh.setMatrixAt(i * 2, item.matrix);
    mesh.setColorAt(i * 2, tint.setHex(wallColor(b)));
    houseData.push([district, 1, 1, 0]);
    item.position.y = b.h + rise / 2 - 0.05;
    item.scale.set(b.w + over, rise, b.d + over);
    item.updateMatrix();
    mesh.setMatrixAt(i * 2 + 1, item.matrix);
    mesh.setColorAt(i * 2 + 1, tint.setHex(roofColor(b)));
    houseData.push(b.h < 9 ? [district, ...RIDGE, 1] : [district, 1, 1, 1]);
  });
  const crown = new T.IcosahedronGeometry(1, 0).scale(1.75, 2.6, 1.75).translate(0, 4.5, 0),
    colors = new Float32Array(crown.attributes.position.count * 3);
  for (let i = 0; i < colors.length / 3; i++) colors.fill(0.4 + 0.05 * crown.attributes.position.getY(i), i * 3, i * 3 + 3);
  crown.setAttribute('color', new T.BufferAttribute(colors, 3));
  const leaves = new T.MeshLambertMaterial({ vertexColors: true, color: 0x64803f });
  leaves.name = 'far trees';
  leaves.defines = { TZ_FAR: 1 };
  leaves.onBeforeCompile = (s) => {
    withAir(s);
    s.uniforms.uNear = near;
    s.vertexShader = ('attribute vec4 far;uniform sampler2D uNear;\n' + s.vertexShader).replace(
      '#include <begin_vertex>',
      HIDE
    );
  };
  leaves.customProgramCacheKey = () => 'taraz-far-trees';
  const wood = new T.InstancedMesh(crown, leaves, trees.length);
  trees.forEach(([x, z], i) => {
    const s = 0.86 + ((i * 37) % 30) * 0.013,
      slim = i % 5 === 1 || i % 7 === 3;
    item.rotation.set(0, i * 0.85, 0);
    item.position.set(x, 0, z);
    item.scale.set(slim ? s * 0.52 : s * 1.15, slim ? s * 1.45 : s, slim ? s * 0.52 : s * 1.15);
    item.updateMatrix();
    wood.setMatrixAt(i, item.matrix);
  });
  const split = (whole: T.InstancedMesh, data: (i: number) => number[]) =>
    partitionInstances(whole, SQUARE).map((part) => {
      const far = new Float32Array(part.count * 4);
      (part.userData.ids as number[]).forEach((id, i) => far.set(data(id), i * 4));
      // The squares share one geometry. Each needs its own list of districts.
      part.geometry = part.geometry.clone();
      part.geometry.setAttribute('far', new T.InstancedBufferAttribute(far, 4));
      part.name = 'Far city';
      part.receiveShadow = true;
      part.matrixAutoUpdate = false;
      return part;
    });
  return {
    meshes: [
      ...split(mesh, (i) => houseData[i]),
      ...split(wood, (i) => [indexAt(trees[i][0], trees[i][1]), 0, 0, 0]),
    ],
    materials: [houses, leaves],
  };
}
