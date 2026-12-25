import * as T from 'three';
import { TARAZ_STREETLIGHTS, TARAZ_TREES } from './tarazMapData';
import { partitionInstances } from './cityMeshes';

// Halos around the street lamps, one mesh per district. The light they throw on the street,
// on cars and on people comes from the baked map in render/land.ts.
export function lampLight(night: { value: number }) {
  const mat = new T.ShaderMaterial({
    uniforms: { night },
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    vertexShader: `varying vec2 v;varying float level;
   void main(){
    v=uv-.5;
    vec4 view=modelViewMatrix*instanceMatrix[3];
    view.xy+=position.xy*clamp(-view.z*.03,2.2,9.);
    level=1.-smoothstep(380.,900.,-view.z);
    gl_Position=projectionMatrix*view;
   }`,
    fragmentShader: `varying vec2 v;varying float level;uniform float night;
   void main(){
      float f=max(0.,1.-length(v)*2.);
      gl_FragColor=vec4(vec3(1.,.5,.17)*(f*f*f*.55+pow(f,14.)*5.)*level*night,1.);
      #include <colorspace_fragment>
   }`,
  });
  const lights = new T.InstancedMesh(new T.PlaneGeometry(1, 1), mat, TARAZ_STREETLIGHTS.length);
  const m = new T.Matrix4();
  TARAZ_STREETLIGHTS.forEach(([x, z, angle], i) =>
    lights.setMatrixAt(
      i,
      m.identity().setPosition(x + Math.sin(angle) * 1.95, 6.38, z + Math.cos(angle) * 1.95)
    )
  );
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
