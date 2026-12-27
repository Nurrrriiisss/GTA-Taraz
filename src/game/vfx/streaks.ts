import * as T from 'three';
import { DRIFT_GLSL, landing, speedAt, travel } from './drift';
import { FIRE_GLSL, LIGHT_GLSL } from './light';
import { cards, type Eye, Pool } from './pool';

// Sparks, embers, tracers, drops of water and chips of stone: thin lines from where a thing is now to
// where it was a moment ago. One draw call. Heavy ones bounce off the ground once and stay there.

export interface Streak {
  /** Heat for things that glow: 1 is white, 0.4 dark red. 0 for things lit by the sun. */
  heat?: number;
  /** Colour times power for a glow that is not fire, or the colour of a thing in daylight. */
  tint?: readonly [number, number, number];
  /** Brightness of the glow. */
  power?: number;
  opacity?: number;
  life: readonly [number, number];
  /** Thickness in metres, and the seconds of flight that a streak shows. */
  width: number;
  tail: number;
  drag: number;
  /** Metres per second squared downwards. Negative rises. */
  gravity: number;
  wind?: number;
  swirl?: number;
  /** Share of the speed left after the ground, 0 lies still. */
  bounce?: number;
}
const TEXELS = 6;
const VERTEX = /* glsl */ `
${Pool.GLSL}
${DRIFT_GLSL}
${LIGHT_GLSL}
${FIRE_GLSL}
uniform vec2 uPixel;uniform vec3 uFogInfo;
varying vec3 vTint;varying float vCover;varying vec2 v;varying float vLong;varying float vFar;varying float vLit;
vec3 o,s,air,after;float k,hit,ground;
vec3 place(float t){
  if(t<=hit)return travel(o,s,k,air,t);
  vec3 at=travel(o,s,k,air,hit),p=travel(at,after,k,air,t-hit);
  p.y=max(p.y,ground+.012);return p;
}
void main(){
  vec4 a=texel(0),b=texel(1),c=texel(2),d=texel(3),e=texel(4),f=texel(5);
  float t=pick.y,life=a.w,age=clamp(t/max(life,1e-3),0.,1.);
  gl_Position=vec4(0.,0.,2.,1.);
  if(life<=0.)return;
  o=a.xyz;s=b.xyz;k=b.w;air=c.xyz;hit=d.w;ground=d.z;
  vec3 land=speedAt(s,k,air,hit);after=vec3(land.x,-land.y*.55,land.z)*f.x;
  vec3 head=place(t),tail=place(max(0.,t-c.w));
  vec3 curl=eddy(o*.6+f.w*5.,t*1.4)*f.y*(1.-exp(-t));
  head+=curl;tail+=curl;head.y=max(head.y,ground+.012);
  vec4 A=viewMatrix*vec4(head,1.),B=viewMatrix*vec4(tail,1.);
  float far=-A.z;
  if(far<.08)return;
  if(B.z>-.08)B=mix(A,B,(A.z+.08)/(A.z-B.z));
  // Never thinner than a pixel: a thin thing far away gets dimmer instead, so it does not flicker.
  float least=far*uPixel.y*.75,wide=max(d.x,least);
  vCover=d.x/wide;
  vec2 along=A.xy/-A.z-B.xy/-B.z;float len=length(along)*far;
  along=len>1e-5?normalize(along):vec2(1.,0.);vec2 aside=vec2(-along.y,along.x);
  vec4 at=position.x>0.?A:B;
  at.xy+=(along*position.x+aside*position.y)*wide;
  gl_Position=projectionMatrix*at;
  vLong=len/wide*.5;v=vec2(position.x*(1.+vLong),position.y);vFar=far;
  float fade=1.-smoothstep(f.z,1.,age),fog=exp(-pow(far*uFogInfo.x,2.)-far*uFogInfo.y);
  // Right in front of the eye a grain of dust would be a plate.
  vCover*=fade*fog*(e.w<.5?smoothstep(.1,.5,far):smoothstep(.3,1.7,far));
  if(e.w<.5){
    // Glowing: it cools from yellow to dark red. A spark twinkles as it burns.
    float flicker=.75+.25*sin(t*47.+f.w*40.);
    vTint=d.y>0.?fire(d.y*(1.-age*.55))*e.r*flicker:e.rgb;
  }else{
    Lit l=lightAt(head,.1);
    vTint=e.rgb*(l.all_+l.up*.4+l.behind*1.5);
  }
  vLit=e.w;
}`;
const FRAGMENT = /* glsl */ `
uniform sampler2D depth;uniform vec2 range;uniform vec2 uTexel;uniform float uSoft;
varying vec3 vTint;varying float vCover;varying vec2 v;varying float vLong;varying float vFar;varying float vLit;
void main(){
  float d=texture2D(depth,gl_FragCoord.xy*uTexel).r,scene=range.x*range.y/(range.y-d*(range.y-range.x));
  if(uSoft>.5&&scene<vFar-.04)discard;
  float r=length(vec2(max(0.,abs(v.x)-vLong),v.y));
  if(r>=1.)discard;
  if(vLit>.5){
    float a=(1.-smoothstep(.55,1.,r))*vCover;
    gl_FragColor=vec4(vTint*a,a);
  }else{
    // Brightest at the head, with a soft edge.
    float run=clamp((v.x+vLong+1.)/(2.*vLong+2.),0.,1.);
    float k=pow(1.-r,1.4)*mix(1.,run*run,step(.6,vLong))*vCover;
    gl_FragColor=vec4(vTint*k,0.);
  }
}`;

export class Streaks {
  readonly pool: Pool;
  readonly mesh: T.Mesh<T.InstancedBufferGeometry, T.ShaderMaterial>;
  drawn = 0;
  constructor(capacity: number, shared: Record<string, T.IUniform>) {
    this.pool = new Pool(capacity, TEXELS);
    this.mesh = new T.Mesh(
      cards(this.pool),
      new T.ShaderMaterial({
        uniforms: { ...shared, uParticles: { value: this.pool.texture } },
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        depthTest: false,
        depthWrite: false,
        transparent: true,
        side: T.DoubleSide,
        blending: T.CustomBlending,
        blendSrc: T.OneFactor,
        blendDst: T.OneMinusSrcAlphaFactor,
      })
    );
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }
  emit(
    now: number,
    look: Streak,
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    air: { x: number; z: number },
    floor = -1e3,
    scale = 1,
    after = 0,
    life = look.life[0] + (look.life[1] - look.life[0]) * Math.random(),
    tint = look.tint
  ) {
    const { pool } = this,
      slot = pool.take(now + after, life),
      d = pool.data,
      at = slot * pool.stride,
      wind = look.wind ?? 0,
      sink = -look.gravity / Math.max(0.05, look.drag),
      glows = look.heat || (look.power ?? 0) > 0;
    d[at] = x;
    d[at + 1] = y;
    d[at + 2] = z;
    d[at + 3] = life;
    d[at + 4] = vx;
    d[at + 5] = vy;
    d[at + 6] = vz;
    d[at + 7] = Math.max(0.05, look.drag);
    d[at + 8] = air.x * wind;
    d[at + 9] = sink;
    d[at + 10] = air.z * wind;
    d[at + 11] = look.tail;
    d[at + 12] = look.width * scale;
    d[at + 13] = look.heat ? look.heat * (0.85 + 0.3 * Math.random()) : 0;
    d[at + 14] = floor;
    d[at + 15] = floor > -999 ? Math.min(1e3, landing(y, vy, d[at + 7], sink, floor)) : 1e3;
    const power = look.power ?? 1;
    d[at + 16] = look.heat ? power : (tint?.[0] ?? 1) * power;
    d[at + 17] = (tint?.[1] ?? 1) * power;
    d[at + 18] = (tint?.[2] ?? 1) * power;
    d[at + 19] = glows ? 0 : 1;
    d[at + 20] = look.bounce ?? 0;
    d[at + 21] = look.swirl ?? 0;
    d[at + 22] = 0.55;
    d[at + 23] = Math.random();
    pool.send(slot);
  }
  prepare(now: number, eye: Eye) {
    const { pool } = this,
      d = pool.data,
      pick = pool.pick.array as Float32Array;
    pool.expire(now);
    let n = 0;
    for (let i = 0; i < pool.count; i++) {
      const slot = pool.live[i],
        t = now - pool.born[slot];
      if (t < 0) continue;
      const at = slot * pool.stride,
        k = d[at + 7],
        x = travel(d[at], d[at + 4], k, d[at + 8], t),
        y = Math.max(d[at + 14], travel(d[at + 1], d[at + 5], k, d[at + 9], t)),
        z = travel(d[at + 2], d[at + 6], k, d[at + 10], t),
        trail = d[at + 11],
        long =
          trail *
          Math.hypot(speedAt(d[at + 4], k, d[at + 8], t), speedAt(d[at + 5], k, d[at + 9], t), speedAt(d[at + 6], k, d[at + 10], t));
      // After the bounce it is somewhere else, so leave room.
      if (!eye.sees(x, y, z, long + 0.3 + (t > d[at + 15] ? 2.5 : 0) + d[at + 21])) continue;
      pick[n * 2] = slot;
      pick[n * 2 + 1] = t;
      n++;
    }
    if (n) {
      pool.pick.clearUpdateRanges();
      pool.pick.addUpdateRange(0, n * 2);
      pool.pick.needsUpdate = true;
    }
    this.drawn = this.mesh.geometry.instanceCount = n;
    this.mesh.visible = n > 0;
  }
  dispose() {
    this.pool.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
