import * as T from 'three';
import type { Eye } from './pool';

// Air that bends the picture behind it: over hot exhaust pipes and flames, and in the thin shell of
// a shock wave. The cards write by how much each pixel is moved. render/post.ts reads that.

const LIMIT = 40;
const VERTEX = /* glsl */ `
attribute vec4 place;attribute vec4 kind;
varying vec2 v;varying vec4 vKind;varying float vFar;
void main(){
  vec4 eye=viewMatrix*vec4(place.xyz,1.);
  vFar=-eye.z;v=position.xy;vKind=kind;
  // Hot air is a column, a shock wave a ball.
  vec2 size=kind.x>.5?vec2(place.w):vec2(place.w,place.w*1.7);
  gl_Position=vFar<.3?vec4(0.,0.,2.,1.):projectionMatrix*(eye+vec4(position.xy*size+vec2(0.,kind.x>.5?0.:place.w*.9),0.,0.));
}`;
const FRAGMENT = /* glsl */ `
uniform sampler2D uNoise;uniform sampler2D depth;uniform vec2 range;uniform vec2 uTexel;uniform float uTime;
varying vec2 v;varying vec4 vKind;varying float vFar;
void main(){
  float d=texture2D(depth,gl_FragCoord.xy*uTexel).r,scene=range.x*range.y/(range.y-d*(range.y-range.x));
  float open=clamp((scene-vFar)*1.5+.5,0.,1.),r=length(v);
  if(r>1.||open<=0.)discard;
  vec2 o;
  if(vKind.x>.5){
    float shell=smoothstep(.66,.93,r)*(1.-smoothstep(.93,1.,r));
    o=v/max(r,1e-3)*shell*vKind.y;
  }else{
    vec2 q=v*vec2(.045,.05)+vec2(vKind.z,vKind.z*.7-uTime*.075);
    vec2 n=vec2(texture2D(uNoise,q).r,texture2D(uNoise,q+.37).r)-.5;
    o=n*pow(1.-r,1.5)*vKind.y*2.;
  }
  gl_FragColor=vec4(o*open/max(1.,vFar*.12),0.,1.);
}`;

export class Haze {
  readonly mesh: T.Mesh<T.InstancedBufferGeometry, T.ShaderMaterial>;
  private place = new T.InstancedBufferAttribute(new Float32Array(LIMIT * 4), 4).setUsage(T.DynamicDrawUsage);
  private kind = new T.InstancedBufferAttribute(new Float32Array(LIMIT * 4), 4).setUsage(T.DynamicDrawUsage);
  private n = 0;
  private waves: { x: number; y: number; z: number; born: number; life: number; size: number; strength: number }[] = [];
  constructor(shared: Record<string, T.IUniform>) {
    const g = new T.InstancedBufferGeometry(),
      plane = new T.PlaneGeometry(2, 2);
    g.index = plane.index;
    g.setAttribute('position', plane.attributes.position);
    g.setAttribute('place', this.place);
    g.setAttribute('kind', this.kind);
    this.mesh = new T.Mesh(
      g,
      new T.ShaderMaterial({
        uniforms: shared,
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        depthTest: false,
        depthWrite: false,
        transparent: true,
        side: T.DoubleSide,
        blending: T.CustomBlending,
        blendSrc: T.OneFactor,
        blendDst: T.OneFactor,
      })
    );
    this.mesh.frustumCulled = false;
  }
  /** Hot air over a pipe or a fire. Call it every frame. Strength in shares of the picture. */
  shimmer(eye: Eye, x: number, y: number, z: number, size: number, strength: number, seed: number) {
    if (this.n === LIMIT || strength < 1e-4 || !eye.sees(x, y, z, size * 2.5)) return;
    this.put(x, y, z, size, 0, strength, seed);
  }
  /** A pressure wave that grows to `size` metres within `life` seconds. */
  wave(now: number, x: number, y: number, z: number, size: number, life: number, strength: number) {
    this.waves.push({ x, y, z, born: now, life, size, strength });
    if (this.waves.length > 8) this.waves.shift();
  }
  private put(x: number, y: number, z: number, size: number, kind: number, strength: number, seed: number) {
    const i = this.n++;
    this.place.setXYZW(i, x, y, z, size);
    this.kind.setXYZW(i, kind, strength, seed, 0);
  }
  /** Whether there is anything to draw in this picture. */
  prepare(now: number, eye: Eye) {
    this.waves = this.waves.filter((w) => now - w.born < w.life);
    for (const w of this.waves) {
      const k = (now - w.born) / w.life,
        size = w.size * (0.12 + 0.88 * (1 - (1 - k) ** 1.7));
      if (this.n < LIMIT && eye.sees(w.x, w.y, w.z, size)) this.put(w.x, w.y, w.z, size, 1, w.strength * (1 - k) ** 1.3, 0);
    }
    const n = this.n;
    this.n = 0;
    this.mesh.geometry.instanceCount = n;
    if (n) this.place.needsUpdate = this.kind.needsUpdate = true;
    return n > 0;
  }
  clear() {
    this.waves.length = this.n = 0;
  }
  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
