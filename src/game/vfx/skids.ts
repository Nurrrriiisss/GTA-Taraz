import * as T from 'three';

// Rubber on the road. Every wheel that slides draws a strip, piece by piece, and the strip fades
// over a minute. Pieces share their edges, so a curve has no gaps. One draw call for all of them.

const FLOATS = 16;
const VERTEX = /* glsl */ `
attribute vec4 from;attribute vec4 to;attribute vec4 edge;attribute vec4 info;
uniform float uNow;uniform float uFar;
varying vec2 v;varying float vDark;varying float vSoil;
void main(){
  float end=step(0.,position.y);
  vec3 p=mix(from.xyz,to.xyz,end);vec2 aside=mix(edge.xy,edge.zw,end)*info.x*position.x;
  p.xz+=aside;
  float age=uNow-info.y;
  vec4 eye=viewMatrix*vec4(p,1.);float far=length(eye.xyz);
  gl_Position=age>info.z||far>uFar*1.4?vec4(0.,0.,2.,1.):projectionMatrix*eye;
  v=vec2(position.x,info.w);
  vDark=mix(from.w,to.w,end)*(1.-smoothstep(info.z*.45,info.z,age))*(1.-smoothstep(uFar*.8,uFar*1.4,far));
  vSoil=step(100.,info.w);v.y=mod(info.w,100.)+end*length(to.xyz-from.xyz);
}`;
const FRAGMENT = /* glsl */ `
uniform sampler2D uNoise;
varying vec2 v;varying float vDark;varying float vSoil;
void main(){
  float across=abs(v.x);
  // Shoulders press harder than the middle, and grooves stay clean.
  float tread=.72+.28*smoothstep(.25,.75,across)-.4*(1.-smoothstep(.03,.1,abs(across-.34)));
  float worn=texture2D(uNoise,vec2(v.x*.03,v.y*.11)).r;
  float dark=vDark*tread*(1.-smoothstep(.86,1.,across))*(.55+.9*worn);
  gl_FragColor=vec4(vec3(.028,.02,.011)*vSoil*dark,1.-clamp(dark,0.,.92));
}`;

interface Track {
  x: number;
  y: number;
  z: number;
  nx: number;
  nz: number;
  dark: number;
  /** Metres since the strip began. */
  run: number;
  on: boolean;
}
export class Skids {
  readonly mesh: T.Mesh<T.InstancedBufferGeometry, T.ShaderMaterial>;
  private buffer: T.InstancedInterleavedBuffer;
  private next = 0;
  private used = 0;
  private last = -1e9;
  private tracks = new Map<string, Track>();
  constructor(
    readonly capacity: number,
    shared: Record<string, T.IUniform>
  ) {
    const g = new T.InstancedBufferGeometry(),
      plane = new T.PlaneGeometry(2, 2);
    g.index = plane.index;
    g.setAttribute('position', plane.attributes.position);
    this.buffer = new T.InstancedInterleavedBuffer(new Float32Array(capacity * FLOATS), FLOATS).setUsage(T.DynamicDrawUsage);
    ['from', 'to', 'edge', 'info'].forEach((name, i) =>
      g.setAttribute(name, new T.InterleavedBufferAttribute(this.buffer, 4, i * 4))
    );
    g.instanceCount = 0;
    this.mesh = new T.Mesh(
      g,
      new T.ShaderMaterial({
        uniforms: shared,
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        transparent: true,
        depthWrite: false,
        side: T.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -14,
        polygonOffsetUnits: -14,
        blending: T.CustomBlending,
        blendSrc: T.OneFactor,
        blendDst: T.SrcAlphaFactor,
        blendSrcAlpha: T.ZeroFactor,
        blendDstAlpha: T.OneFactor,
      })
    );
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 3;
  }
  /**
   * The wheel `id` touches the ground here and slides by this much, 0 to 1. Call it every frame
   * while the wheel is on the ground, and with 0 to end the strip.
   */
  roll(now: number, id: string, x: number, y: number, z: number, dark: number, half: number, soil: boolean, life: number) {
    const t = this.tracks.get(id);
    if (!t || !t.on || dark <= 0.02) {
      if (dark <= 0.02) {
        // Let the strip run out thin instead of cutting it.
        if (t?.on) this.lay(now, t, x, y, z, 0, half, soil, life);
        this.tracks.delete(id);
        return;
      }
      this.tracks.set(id, { x, y, z, nx: 0, nz: 0, dark: 0, run: Math.random() * 40, on: true });
      return;
    }
    const step = Math.hypot(x - t.x, z - t.z);
    if (step < 0.22) return;
    if (step > 4) {
      this.tracks.delete(id);
      return;
    }
    this.lay(now, t, x, y, z, dark, half, soil, life);
  }
  private lay(now: number, t: Track, x: number, y: number, z: number, dark: number, half: number, soil: boolean, life: number) {
    const dx = x - t.x,
      dz = z - t.z,
      len = Math.hypot(dx, dz);
    if (len < 0.02) return;
    const nx = dz / len,
      nz = -dx / len;
    if (!t.nx && !t.nz) {
      t.nx = nx;
      t.nz = nz;
    }
    const at = this.next * FLOATS;
    this.next = (this.next + 1) % this.capacity;
    this.used = Math.max(this.used, at / FLOATS + 1);
    (this.buffer.array as Float32Array).set(
      [t.x, t.y, t.z, t.dark, x, y, z, dark, t.nx, t.nz, nx, nz, half, now, life, (t.run % 100) + (soil ? 100 : 0)],
      at
    );
    this.buffer.addUpdateRange(at, FLOATS);
    this.buffer.needsUpdate = true;
    this.mesh.geometry.instanceCount = this.used;
    this.mesh.visible = true;
    this.last = now + life;
    Object.assign(t, { x, y, z, nx, nz, dark, run: t.run + len });
  }
  tidy(now: number) {
    if (this.used && now > this.last) this.clear();
  }
  get count() {
    return this.used;
  }
  clear() {
    this.used = this.next = 0;
    this.tracks.clear();
    this.mesh.geometry.instanceCount = 0;
    this.mesh.visible = false;
  }
  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
