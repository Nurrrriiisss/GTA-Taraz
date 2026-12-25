import * as T from 'three';
import { TARAZ_STREETLIGHTS, TARAZ_TREES } from './tarazMapData';
import { partitionInstances } from './cityMeshes';

// Both pools and halos use a single mesh per district. No additional shadow maps.
export function lampLight(night: { value: number }) {
  const geo = new T.PlaneGeometry(1, 1);
  const mat = new T.ShaderMaterial({
    uniforms: { night },
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    side: T.DoubleSide,
    vertexShader: `varying vec2 v; varying float level;
   void main(){
    v=uv-.5;
    vec4 centre=instanceMatrix[3];float floorLight=instanceMatrix[0].x;
    vec4 view=modelViewMatrix*centre;
    if(floorLight>1.5) {
       view=modelViewMatrix*(centre+vec4(position.x*20.,0.,position.y*20.,0.));
    }else view.xy+=position.xy*clamp(-view.z*.032,3.,10.);
    level=floorLight>1.5?.27:1.;
    level*=1.-smoothstep(400.,1130.,-view.z);
    gl_Position=projectionMatrix*view;
   }`,
    fragmentShader: `varying vec2 v;varying float level;uniform float night;
   void main(){
      float r=length(v)*2.;
      float f=max(0.,1.-r);
      float energy=f*f*(.41+step(.3,level)*pow(f,6.)*2.);
      gl_FragColor=vec4(vec3(1.,.52,.16)*energy*level*night,1.);
   }`,
  });
  const lights = new T.InstancedMesh(geo, mat, TARAZ_STREETLIGHTS.length * 2);
  const m = new T.Matrix4();
  TARAZ_STREETLIGHTS.forEach(([x, z, angle], i) => {
    x += Math.sin(angle) * 1.95;
    z += Math.cos(angle) * 1.95;
    lights.setMatrixAt(i * 2, m.makeScale(10, 10, 10).setPosition(x, 0.07, z));
    lights.setMatrixAt(i * 2 + 1, m.makeScale(1, 1, 1).setPosition(x, 6.38, z));
  });
  return partitionInstances(lights);
}
export function shadeTrees(map: T.Texture) {
  const geo = new T.PlaneGeometry(1, 1);
  geo.rotateX(-Math.PI / 2);
  const material = new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false, opacity: 0.49 });
  const trees = new T.InstancedMesh(geo, material, TARAZ_TREES.length);
  const m = new T.Matrix4();
  TARAZ_TREES.forEach(([x, z], i) => {
    trees.setMatrixAt(i, m.makeScale(8 + (i % 3), 1, 6 + (i % 2)).setPosition(x + 0.85, 0.034, z - 0.7));
  });
  return partitionInstances(trees);
}
export function leafTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  let seed = 87192;
  function random() {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  }
  ctx.fillStyle = '#819070';
  ctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 440; i++) {
    const x = random() * 128,
      y = random() * 128,
      r = random() * 8 + 2;
    const value = 76 + random() * 85;
    for (let j = 0; j < 9; j++) {
      ctx.fillStyle =
        j < 3 ? 'rgba(19,35,24,.34)' : 'rgba(' + value + ',' + (value + 12) + ',' + value * 0.68 + ',.75)';
      ctx.beginPath();
      ctx.ellipse(x + random() * 13, y + random() * 8 - j, r * 0.7, r * 0.43, random() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.wrapS = map.wrapT = T.RepeatWrapping;
  return map;
}

// Soft contact at the base of the city blocks even on GPUs without a shadow map.
export function lotShadows(lots: import('./tarazMapData').BuildingBlockSpec[]) {
  const geo = new T.PlaneGeometry(1, 1);
  geo.rotateX(-Math.PI / 2);
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: `varying vec2 edge;varying float shade;
    void main(){

      edge=uv;
      vec4 p=modelViewMatrix*instanceMatrix*vec4(position,1.);
      shade=1.-smoothstep(170.,520.,-p.z);
      gl_Position=projectionMatrix*p;
    }`,
    fragmentShader: `varying vec2 edge;varying float shade;
    void main(){
      vec2 dist=min(edge,1.-edge);
      gl_FragColor=vec4(.022,.019,.027,.44*shade*smoothstep(0.,.137,min(dist.x,dist.y)));
    }`,
  });
  const blocks = new T.InstancedMesh(geo, mat, lots.length),
    m = new T.Matrix4(),
    scale = new T.Vector3();
  lots.forEach(({ w, d, x, z, yaw }, i) =>
    blocks.setMatrixAt(
      i,
      m
        .makeRotationY(yaw || 0)
        .scale(scale.set(w + 4, 1, d + 4))
        .setPosition(x + 0.67, 0.026, z - 0.46)
    )
  );
  return partitionInstances(blocks);
}
