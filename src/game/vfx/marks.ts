import * as T from 'three';
import { MARKS, type Mark } from './atlas';

// Bullet holes, cracked glass, burnt ground and rings on the water. Each is a flat card on a surface.
// It does not paint over the surface but dims or brightens the light that comes from it, so a hole
// in a shaded wall is in the shade as well. The oldest mark makes room for a new one.

const FLOATS = 16;
const VERTEX = /* glsl */ `
attribute vec4 place;attribute vec4 facing;attribute vec4 kind;attribute vec4 time;
uniform float uNow;uniform float uFar;
varying vec2 v;varying vec2 vTile;varying vec4 vLook;varying float vRing;
void main(){
  float age=uNow-time.x,left=1.-smoothstep(time.y*.72,time.y,age);
  vec3 n=facing.xyz,side=normalize(abs(n.y)>.99?vec3(1.,0.,0.):cross(vec3(0.,1.,0.),n)),up=cross(n,side);
  float c=cos(facing.w),s=sin(facing.w),size=place.w*(kind.z>.5?.25+1.6*pow(clamp(age/time.y,0.,1.),.62):min(1.,.5+age*30.));
  vec2 q=vec2(position.x*c-position.y*s,position.x*s+position.y*c)*size;
  vec3 p=place.xyz+side*q.x+up*q.y;
  vec4 eye=viewMatrix*vec4(p,1.);
  float far=length(eye.xyz);
  gl_Position=age<0.||age>time.y||far>uFar*(1.+size)?vec4(0.,0.,2.,1.):projectionMatrix*eye;
  v=position.xy;
  // Tile and how many tiles it is wide.
  vec2 cell=vec2(mod(kind.x,4.),floor(kind.x/4.));
  vTile=(cell+vec2(position.x*.5+.5,.5-position.y*.5)*kind.y)*.25;
  vLook=vec4(time.z*left*(1.-smoothstep(uFar*.7,uFar,far-size*4.)),time.w*exp(-age*.9),age/time.y,0.);vRing=kind.z;
}`;
const FRAGMENT = /* glsl */ `
uniform sampler2D uMarks;uniform vec3 uGlint;
varying vec2 v;varying vec2 vTile;varying vec4 vLook;varying float vRing;
void main(){
  if(vRing>.5){
    // Rings on water: light on one flank of the wave, shade on the other.
    float r=length(v);if(r>1.)discard;
    float wave=sin(r*19.)*exp(-pow((r-.78)*3.4,2.))*vLook.x*(1.-vLook.z);
    gl_FragColor=vec4(uGlint*max(0.,wave)*.5,1.-max(0.,-wave)*.45);return;
  }
  vec2 s=texture2D(uMarks,vTile).rg;
  float keep=s.r*2.-1.;keep=sign(keep)*max(0.,abs(keep)-.02);
  // Burnt ground still glows in its middle for a moment.
  float ember=vLook.y>0.?vLook.y*pow(max(0.,1.-length(v)*1.7),1.5)*(1.-s.r):0.;
  gl_FragColor=vec4(uGlint*s.g*s.g*vLook.x+vec3(2.6,.55,.08)*ember,1.+keep*vLook.x);
}`;

export class Marks {
  readonly mesh: T.Mesh<T.InstancedBufferGeometry, T.ShaderMaterial>;
  private buffer: T.InstancedInterleavedBuffer;
  private next = 0;
  private used = 0;
  /** Marks on things that move: which car, and where on it. */
  private riding: { slot: number; car: string; x: number; y: number; z: number; nx: number; ny: number; nz: number }[] = [];
  constructor(
    readonly capacity: number,
    shared: Record<string, T.IUniform>
  ) {
    const g = new T.InstancedBufferGeometry(),
      plane = new T.PlaneGeometry(2, 2);
    g.index = plane.index;
    g.setAttribute('position', plane.attributes.position);
    this.buffer = new T.InstancedInterleavedBuffer(new Float32Array(capacity * FLOATS), FLOATS).setUsage(T.DynamicDrawUsage);
    ['place', 'facing', 'kind', 'time'].forEach((name, i) =>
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
        polygonOffsetFactor: -16,
        polygonOffsetUnits: -16,
        blending: T.CustomBlending,
        blendSrc: T.OneFactor,
        // Above one it brightens, which needs a picture in floating point.
        blendDst: T.SrcAlphaFactor,
        blendSrcAlpha: T.ZeroFactor,
        blendDstAlpha: T.OneFactor,
      })
    );
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 4;
  }
  /** Leave a mark at a place on a surface with the normal (nx, ny, nz). Returns its number. */
  add(
    now: number,
    kind: Mark | 'ring',
    x: number,
    y: number,
    z: number,
    nx: number,
    ny: number,
    nz: number,
    size: number,
    life: number,
    strength = 1,
    glow = 0,
    turn = Math.random() * 6.2832
  ) {
    const i = this.next,
      d = this.buffer.array as Float32Array,
      at = i * FLOATS,
      tiles: readonly number[] = kind === 'ring' ? [0] : MARKS[kind];
    this.next = (i + 1) % this.capacity;
    this.used = Math.max(this.used, i + 1);
    if (this.riding.length) this.riding = this.riding.filter((r) => r.slot !== i);
    d.set(
      [
        x + nx * 0.006,
        y + ny * 0.006,
        z + nz * 0.006,
        size,
        nx,
        ny,
        nz,
        kind === 'wood' ? 0 : turn,
        tiles[Math.floor(Math.random() * tiles.length)],
        kind === 'bigBurn' ? 2 : 1,
        kind === 'ring' ? 1 : 0,
        0,
        now,
        life,
        strength,
        glow,
      ],
      at
    );
    this.send(at, FLOATS);
    return i;
  }
  private send(at: number, count: number) {
    this.buffer.addUpdateRange(at, count);
    this.buffer.needsUpdate = true;
    this.mesh.geometry.instanceCount = this.used;
    this.mesh.visible = true;
  }
  /** Fix a mark to a car. The place and the normal are seen from the car. */
  ride(slot: number, car: string, x: number, y: number, z: number, nx: number, ny: number, nz: number) {
    this.riding.push({ slot, car, x, y, z, nx, ny, nz });
    if (this.riding.length > 60) this.riding.shift();
  }
  /** Move the marks on cars along with them. */
  follow(find: (id: string) => { x: number; y: number; z: number; yaw: number } | undefined) {
    if (!this.riding.length) return;
    const d = this.buffer.array as Float32Array;
    this.riding = this.riding.filter((r) => {
      const v = find(r.car),
        at = r.slot * FLOATS;
      if (!v) {
        // The car is gone, and its holes with it.
        d[at + 13] = 0;
        this.send(at, FLOATS);
        return false;
      }
      const c = Math.cos(v.yaw),
        s = Math.sin(v.yaw);
      d[at] = v.x + r.x * c + r.z * s;
      d[at + 1] = v.y + r.y;
      d[at + 2] = v.z - r.x * s + r.z * c;
      d[at + 4] = r.nx * c + r.nz * s;
      d[at + 5] = r.ny;
      d[at + 6] = -r.nx * s + r.nz * c;
      this.send(at, 8);
      return true;
    });
  }
  /** Hide the draw call once the last mark has faded. */
  tidy(now: number) {
    if (!this.used) return;
    const d = this.buffer.array as Float32Array;
    for (let i = 0; i < this.used; i++) if (now - d[i * FLOATS + 12] < d[i * FLOATS + 13]) return;
    this.clear();
  }
  get count() {
    return this.used;
  }
  clear() {
    this.used = this.next = 0;
    this.riding.length = 0;
    this.mesh.geometry.instanceCount = 0;
    this.mesh.visible = false;
  }
  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
