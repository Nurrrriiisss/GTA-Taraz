import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { partitionInstances } from '../cityMeshes';
import { withAir } from './atmosphere';
import { lawnNear } from './land';

// Trees made of leaf clusters with a plain crown for the distance, and grass that follows the camera.
function random(seed: number) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}
/** A spray of leaves on a clear background. */
function leafCluster() {
  const n = 256,
    cv = document.createElement('canvas');
  cv.width = cv.height = n;
  const c = cv.getContext('2d')!,
    rnd = random(771);
  // Coloured, fully transparent margins keep dark fringes out of the mipmaps.
  c.fillStyle = 'rgba(120,140,80,.004)';
  c.fillRect(0, 0, n, n);
  for (let i = 0; i < 190; i++) {
    const a = rnd() * Math.PI * 2,
      r = Math.sqrt(rnd()) * 96,
      depth = i / 190;
    const v = 92 + depth * 105 + rnd() * 34;
    c.save();
    c.translate(n / 2 + Math.cos(a) * r, n / 2 + Math.sin(a) * r);
    c.rotate(a + (rnd() - 0.5) * 1.7);
    c.fillStyle = `rgb(${v * 0.93},${v},${v * 0.66})`;
    c.beginPath();
    c.moveTo(-15, 0);
    c.quadraticCurveTo(0, -11, 17, 0);
    c.quadraticCurveTo(0, 11, -15, 0);
    c.fill();
    c.strokeStyle = 'rgba(40,60,25,.3)';
    c.lineWidth = 1.2;
    c.beginPath();
    c.moveTo(-13, 0);
    c.lineTo(14, 0);
    c.stroke();
    c.restore();
  }
  const map = new T.CanvasTexture(cv);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 2;
  return map;
}
type Blob = [x: number, y: number, z: number, r: number, tall: number];
const ROUND: Blob[] = [
  [0, 4.5, 0, 1.7, 0.92],
  [-1.05, 4.05, 0.7, 1.2, 0.85],
  [1.1, 4.25, -0.6, 1.25, 0.85],
  [0.2, 4, -1.2, 1.05, 0.85],
  [0.15, 5.75, 0.2, 1.3, 0.9],
];
// The pyramid poplar lines the canals and avenues of Taraz.
const POPLAR: Blob[] = [
  [0, 3.6, 0, 0.95, 1.5],
  [0.12, 5.8, 0.08, 0.98, 1.6],
  [-0.08, 8, -0.05, 0.74, 1.6],
  [0, 9.8, 0, 0.42, 1.6],
];
/** Leaf cards on the skin of a few ellipsoids. Normals point outwards, so light rolls over the crown. */
function leafyCrown(blobs: Blob[], cards: number, size: number, seed: number) {
  const rnd = random(seed),
    pos: number[] = [],
    nor: number[] = [],
    uv: number[] = [],
    col: number[] = [];
  const total = blobs.reduce((s, b) => s + b[3] ** 2 * b[4], 0);
  const top = Math.max(...blobs.map((b) => b[1] + b[3] * b[4])),
    low = Math.min(...blobs.map((b) => b[1] - b[3] * b[4]));
  const n = new T.Vector3(),
    a = new T.Vector3(),
    b2 = new T.Vector3(),
    q = new T.Quaternion();
  for (const [bx, by, bz, r, tall] of blobs)
    for (let i = 0, count = Math.round((cards * r * r * tall) / total); i < count; i++) {
      const y = 1 - (2 * (i + 0.5)) / count,
        phi = i * 2.39996 + rnd() * 0.6,
        k = Math.sqrt(1 - y * y);
      n.set(Math.cos(phi) * k, y, Math.sin(phi) * k);
      const depth = 0.74 + rnd() * 0.22,
        cx = bx + n.x * r * depth,
        cy = by + n.y * r * tall * depth,
        cz = bz + n.z * r * depth;
      // Cards tilt away from the surface at random, which breaks up the outline.
      a.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5)
        .multiplyScalar(1.5)
        .add(n)
        .normalize();
      q.setFromUnitVectors(new T.Vector3(0, 0, 1), a);
      const s = size * (0.8 + rnd() * 0.45),
        spin = rnd() * 6.283;
      const shade = (0.5 + 0.5 * ((cy - low) / (top - low))) * (0.88 + rnd() * 0.24);
      for (const [u, v] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, -1],
        [1, 1],
        [-1, 1],
      ]) {
        b2.set(u * Math.cos(spin) - v * Math.sin(spin), u * Math.sin(spin) + v * Math.cos(spin), 0)
          .multiplyScalar(s * 0.5)
          .applyQuaternion(q);
        pos.push(cx + b2.x, cy + b2.y, cz + b2.z);
        nor.push(n.x * 0.8, n.y * 0.8 + 0.35, n.z * 0.8);
        uv.push(u / 2 + 0.5, v / 2 + 0.5);
        col.push(shade, shade, shade * 0.96);
      }
    }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
  g.normalizeNormals();
  return g;
}
function plainCrown(blobs: Blob[]) {
  const top = Math.max(...blobs.map((b) => b[1] + b[3] * b[4]));
  const parts = blobs.map(([x, y, z, r, tall]) =>
    new T.IcosahedronGeometry(r * 1.06, 1).scale(1, tall, 1).translate(x, y, z)
  );
  const g = mergeGeometries(parts)!;
  parts.forEach((p) => p.dispose());
  const p = g.attributes.position,
    colors = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const wobble = 0.93 + 0.12 * Math.sin(p.getX(i) * 9 + p.getY(i) * 7 + p.getZ(i) * 8);
    p.setXYZ(i, p.getX(i) * wobble, p.getY(i), p.getZ(i) * wobble);
    const v = 0.36 + 0.4 * (p.getY(i) / top);
    colors.set([v, v, v * 0.92], i * 3);
  }
  g.setAttribute('color', new T.BufferAttribute(colors, 3));
  return g;
}
/** Gusts travel over the land as bands of the baked noise, so whole rows of trees lean together. */
const GUST = `
float tzPatch(vec2 at){return textureLod(uNoise,at/32.,0.).r*.7+textureLod(uNoise,at/7.,0.).r*.5;}
float gust(vec2 at){return textureLod(uNoise,at*.0021+vec2(-uAir.w*.011,uAir.w*.004),0.).r*1.5-.35;}`;
const SWAY = `#include <begin_vertex>
  float sway=max(0.,position.y-2.4)*.017;
  float phase=instanceMatrix[3].x*.14+instanceMatrix[3].z*.11,wind=gust(instanceMatrix[3].xz);
  transformed.x+=(wind*2.2+sin(uAir.w*1.3+phase+position.y*.4)*(.5+wind))*sway+sin(uAir.w*4.1+position.x*3.+phase)*sway*(.2+wind*.4);
  transformed.z+=cos(uAir.w*1.05+phase)*sway*(.3+wind*.7);`;
export interface Trees {
  trunks: T.InstancedMesh[];
  near: T.InstancedMesh[];
  far: T.InstancedMesh[];
}
export function buildTrees(spots: readonly (readonly [number, number])[], bark: T.Texture): Trees {
  const leaves = new T.MeshLambertMaterial({
    map: leafCluster(),
    vertexColors: true,
    alphaTest: 0.42,
    side: T.DoubleSide,
  });
  leaves.name = 'leaves';
  const plain = new T.MeshLambertMaterial({ vertexColors: true });
  plain.name = 'crown';
  for (const m of [leaves, plain]) {
    m.defines = { TZ_SSS: m === leaves ? '1.' : '.5' };
    m.onBeforeCompile = (s) => {
      withAir(s);
      s.vertexShader =
        `uniform vec4 uAir;uniform sampler2D uNoise;${GUST}\n` +
        s.vertexShader.replace('#include <begin_vertex>', SWAY);
      // Both faces of a leaf card use the crown's own normal. Sunlight also shines through.
      if (m === leaves)
        s.fragmentShader = s.fragmentShader.replace(
          '#include <normal_fragment_begin>',
          'vec3 normal=normalize(vNormal);vec3 nonPerturbedNormal=normal;'
        );
    };
    m.customProgramCacheKey = () => 'taraz-' + m.name;
  }
  const trunkGeo = new T.CylinderGeometry(0.13, 0.3, 4.4, 7).translate(0, 2.2, 0);
  const wood = new T.MeshStandardMaterial({ map: bark, bumpMap: bark, bumpScale: 2.4, roughness: 0.95 });
  const kinds = [
    { list: [] as number[], near: leafyCrown(ROUND, 88, 1.75, 5), far: plainCrown(ROUND) },
    { list: [] as number[], near: leafyCrown(POPLAR, 70, 1.35, 9), far: plainCrown(POPLAR) },
  ];
  spots.forEach((_, i) => kinds[i % 5 === 1 || i % 7 === 3 ? 1 : 0].list.push(i));
  const trunks = new T.InstancedMesh(trunkGeo, wood, spots.length);
  const item = new T.Object3D(),
    tint = new T.Color();
  const out: Trees = { trunks: [], near: [], far: [] };
  const greens = [0x7f9450, 0x6b8a50, 0x99904a, 0x64864e, 0x889648, 0x718f52, 0x5e7a4c];
  const place = (i: number) => {
    const s = 0.86 + ((i * 37) % 30) * 0.013;
    item.position.set(spots[i][0], 0, spots[i][1]);
    item.rotation.set(0, i * 0.85, 0);
    item.scale.set(s, s * (0.95 + (i % 3) * 0.07), s);
    item.updateMatrix();
    return item.matrix;
  };
  spots.forEach((_, i) => trunks.setMatrixAt(i, place(i)));
  trunks.castShadow = trunks.receiveShadow = true;
  out.trunks = partitionInstances(trunks);
  for (const { list, near, far } of kinds)
    for (const [geometry, material, into] of [
      [near, leaves, out.near],
      [far, plain, out.far],
    ] as const) {
      const mesh = new T.InstancedMesh(geometry, material, list.length);
      list.forEach((i, at) => {
        mesh.setMatrixAt(at, place(i));
        mesh.setColorAt(at, tint.setHex(greens[i % greens.length]));
      });
      mesh.castShadow = mesh.receiveShadow = true;
      into.push(...partitionInstances(mesh));
    }
  return out;
}

const FIELD = 46;
/** Tufts on a wrapping grid around the camera. The painted land map decides where they grow. */
export class Meadow {
  readonly mesh: T.Mesh<T.InstancedBufferGeometry, T.MeshLambertMaterial>;
  private eye = { value: new T.Vector3() };
  /**
   * Feather grass of the open steppe instead of lawns: its height in metres over 0.3 (0 is off),
   * the railway it leaves free, as z of the line and half its width, and the z of the shore.
   */
  readonly steppe = new T.Vector4(0, 0, 0, 1e6);
  constructor(private most: number) {
    const blade: number[] = [],
      tip: number[] = [],
      rnd = random(99);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + rnd(),
        r = 0.05 + rnd() * 0.12,
        lean = 0.05 + rnd() * 0.14,
        h = 0.14 + rnd() * 0.2,
        w = 0.022;
      const x = Math.cos(a) * r,
        z = Math.sin(a) * r,
        px = -Math.sin(a) * w,
        pz = Math.cos(a) * w;
      blade.push(x - px, 0, z - pz, x + px, 0, z + pz, x + Math.cos(a) * lean, h, z + Math.sin(a) * lean);
      tip.push(0, 0, 1);
    }
    const g = new T.InstancedBufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(blade, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(Array(blade.length / 3).fill([0, 1, 0]).flat(), 3));
    g.setAttribute('tip', new T.Float32BufferAttribute(tip, 1));
    const spot = new Float32Array(most * 4);
    for (let i = 0; i < spot.length; i++) spot[i] = rnd();
    g.setAttribute('spot', new T.InstancedBufferAttribute(spot, 4));
    const m = new T.MeshLambertMaterial({ side: T.DoubleSide });
    m.defines = { TZ_SSS: '.9' };
    m.onBeforeCompile = (s) => {
      withAir(s);
      s.uniforms.eye = this.eye;
      s.uniforms.steppe = { value: this.steppe };
      s.vertexShader =
        `attribute vec4 spot;attribute float tip;uniform vec3 eye;uniform vec4 steppe;varying vec3 vBlade;
        uniform vec4 uAir,uLandRect;uniform sampler2D uLand,uPlan,uNoise;${GUST}\n` +
        s.vertexShader.replace(
          '#include <begin_vertex>',
          `const float F=${FIELD.toFixed(1)};
          vec2 at=mod(spot.xy*F-eye.xz,F)-F*.5+eye.xz;
          vec2 here=(at-uLandRect.xy)*uLandRect.zw;
          vec4 land=textureLod(uLand,here,0.);
          float grow=smoothstep(.5,.75,land.g+(spot.z-.5)*.35)*(1.-smoothstep(.2,.42,land.r))*(1.-smoothstep(.08,.3,textureLod(uPlan,here,0.).b));
          if(steppe.x>0.)grow=steppe.x*smoothstep(.28,.6,tzPatch(at))*smoothstep(steppe.z,steppe.z+1.2,abs(at.y-steppe.y))*smoothstep(steppe.w,steppe.w-3.,at.y);
          grow*=1.-smoothstep(F*.3,F*.49,distance(at,eye.xz));
          float c=cos(spot.w*6.283),n=sin(spot.w*6.283);
          vec3 transformed=position*(.6+spot.z*.8)*grow;
          // Feather grass is tall and fine.
          if(steppe.x>0.)transformed.xz*=.42;
          transformed.xz=mat2(c,n,-n,c)*transformed.xz;
          float wind=gust(at);
          if(steppe.x>0.)wind*=1.7;
          transformed.x+=(wind*.16+sin(uAir.w*3.1+at.x*1.6+at.y*1.4)*.035)*tip*grow;
          transformed.y-=wind*wind*.05*tip*grow;
          transformed+=vec3(at.x,-.05,at.y);
          if(grow<.02)transformed.y=-9.;
          float hue=fract(spot.z*7.3+spot.w);
          vBlade=mix(vec3(.13,.21,.05),mix(vec3(.3,.36,.09),vec3(.46,.41,.17),step(.7,hue)),tip*.8+.12)*(.8+.4*hue);
          if(steppe.x>0.)vBlade=mix(vec3(.2,.16,.07),mix(vec3(.5,.4,.19),vec3(.72,.62,.4),hue),tip)*(.85+.3*hue);`
        );
      s.fragmentShader = ('varying vec3 vBlade;\n' + s.fragmentShader)
        .replace('#include <map_fragment>', 'diffuseColor.rgb*=vBlade;')
        .replace(
          '#include <normal_fragment_begin>',
          'vec3 normal=normalize(vNormal);vec3 nonPerturbedNormal=normal;'
        );
    };
    m.customProgramCacheKey = () => 'taraz-grass';
    this.mesh = new T.Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.name = 'Meadow';
  }
  update(camera: T.Camera, count: number, high: boolean) {
    // Centre the field ahead of the camera, where the blades are seen.
    const e = camera.matrixWorld.elements,
      k = (FIELD * 0.34) / Math.max(0.2, Math.hypot(e[8], e[10]));
    const at = this.eye.value.set(e[12] - e[8] * k, 0, e[14] - e[10] * k);
    // Paved squares and streets pay nothing for grass they do not have.
    const grows = this.steppe.x ? this.steppe.x > 0.01 : lawnNear(at.x, at.z, FIELD * 0.49);
    this.mesh.visible = count > 0 && !high && grows;
    this.mesh.geometry.instanceCount = Math.min(count, this.most);
  }
}
