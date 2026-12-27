import * as T from 'three';
import { filmId, FILMS_GLSL, STRIPS, type Film } from './atlas';
import { DRIFT_GLSL, travel } from './drift';
import { FIRE_GLSL, LIGHT_GLSL } from './light';
import { cards, type Eye, Order, Pool } from './pool';

// Fire, smoke, dust, steam and spray: flat cards that play a film of simulated gas. All of them are
// one draw call. Colours are multiplied with their cover before they are blended, so one card can be
// pure light (fire), pure cover (soot) or anything between, and fire turns into smoke on its own.

/** Shapes that need no film: a soft glow, the thin shell of a shock wave. */
const EXTRA = { glow: 10, shell: 11 } as const;
export type Shape = Film | keyof typeof EXTRA;
const SPIN = 0,
  /** Stands on its foot, like a flame. */
  STAND = 1,
  /** Lies along its flight and is drawn out by it. */
  ALONG = 2,
  /** Starts at its place and points along its flight, like the flash of a gun. */
  JET = 3;

/** How one kind of billow looks and flies. */
export interface Look {
  film: Shape;
  /** Part of the film it shows, 0 to 1, and how much faster it plays at the start. */
  from?: number;
  to?: number;
  pace?: number;
  /** Colour of the smoke in daylight, linear. For a glow: colour times power. */
  tint: readonly [number, number, number];
  opacity: number;
  /** Heat of the fire in it, and how quickly that is lost: 0 keeps it, 1 falls evenly to the end. */
  heat?: number;
  cool?: number;
  /** 1 adds light and hides nothing. */
  add?: number;
  life: readonly [number, number];
  /** Radius in metres at birth and at the end, and how much faster it grows at the start. */
  size: readonly [number, number];
  grow?: number;
  drag: number;
  /** Speed at which it rises, or sinks when negative, metres per second. */
  lift: number;
  /** Share of the wind it takes on. */
  wind?: number;
  /** How far eddies carry it off its way, metres. */
  swirl?: number;
  spin?: number;
  way?: 'spin' | 'stand' | 'along' | 'jet';
  stretch?: number;
  /** Share of the life in which it appears, and from which on it goes. */
  rise?: number;
  fall?: number;
  /** How ragged it becomes towards the end, 0 to 1. */
  fray?: number;
  /** Depth over which it melts into whatever stands in it, as a share of its size. */
  soft?: number;
  /** Casts a shadow on the ground. */
  shades?: boolean;
}
const WAY = { spin: SPIN, stand: STAND, along: ALONG, jet: JET };

const TEXELS = 10;
/** Added to the number of a billow that has to stand in for others. */
const DENSER = 8192;
const VERTEX = /* glsl */ `
${Pool.GLSL}
${FILMS_GLSL}
${DRIFT_GLSL}
${LIGHT_GLSL}
uniform vec4 uCar[8];uniform float uTime;uniform vec3 uFogInfo;uniform float uDense;
varying float vDense;varying vec2 v;varying vec4 vUv;varying float vMix;varying float vShape;
varying vec3 vAll;varying vec3 vRight;varying vec3 vUp;varying vec3 vBehind;
varying vec4 vTint;varying vec4 vFire;varying vec4 vDeep;varying vec2 vSeed;
void main(){
  vec4 a=texel(0),b=texel(1),c=texel(2),d=texel(3),e=texel(4),f=texel(5),g=texel(6),h=texel(7),k=texel(8),m=texel(9);
  float t=pick.y,life=a.w,age=clamp(t/max(life,1e-3),0.,1.),seed=h.z;
  gl_Position=vec4(0.,0.,2.,1.);
  if(life<=0.)return;
  // A jet keeps the place of the air for the direction it burns in.
  bool jet=k.x>2.5;
  vec3 p=jet?a.xyz+b.xyz*t:travel(a.xyz,b.xyz,b.w,c.xyz,t),speed=speedAt(b.xyz,b.w,c.xyz,t);
  float size=mix(d.x,d.y,1.-pow(1.-age,d.z));
  p+=eddy(a.xyz*.55+seed*3.,t)*c.w*(1.-exp(-t*1.1))*min(1.,t*2.);
  // Smoke flows around cars. It never shows inside one.
  if(k.w>.5)for(int i=0;i<4;i++){
    vec4 car=uCar[i*2],box=uCar[i*2+1];
    if(box.x<=0.)break;
    vec2 q=p.xz-car.xy;float s=sin(car.z),o=cos(car.z);
    vec2 in_=vec2(q.x*o-q.y*s,q.x*s+q.y*o),wall=box.xy+size*.3;
    vec2 deep=wall-abs(in_);
    // The hood and the boot are lower than the cabin.
    float along=in_.y/box.y,cabin=smoothstep(.66,.3,along)*smoothstep(-1.02,-.7,along);
    float over=car.w+mix(box.w,box.z,cabin)+size*.12-p.y;
    if(deep.x<=0.||deep.y<=0.||over<=0.)continue;
    if(over<min(deep.x,deep.y)*1.5)p.y+=over;
    else if(deep.x<deep.y)in_.x+=(in_.x<0.?-1.:1.)*deep.x;
    else in_.y+=(in_.y<0.?-1.:1.)*deep.y;
    p.xz=car.xy+vec2(in_.x*o+in_.y*s,-in_.x*s+in_.y*o);
  }
  p.y=max(p.y,m.x+size*.22);
  vec4 eye=viewMatrix*vec4(p,1.);
  float far=-eye.z;
  // Four ways to hold a card.
  int film=int(f.x+.5);float way=k.x,flip=fract(seed*7.31)<.5?-1.:1.;
  vec2 corner=position.xy,ax,ay;float wide=size,high=size;
  if(way<.5){
    float turn=h.x+h.y*t;ax=vec2(cos(turn),sin(turn));ay=vec2(-ax.y,ax.x);
  }else if(way<1.5){
    // It bends with the air that passes it: downwind, and backwards on a moving car.
    vec2 bend=c.xz*.11+(c.xz-speed.xz)*.055;
    vec2 up=(viewMatrix*vec4(bend.x,1.,bend.y,0.)).xy;
    ay=normalize(up+vec2(0.,1e-3));ax=vec2(ay.y,-ay.x);wide=size*.5;corner.y+=.86;
  }else{
    vec3 to=(viewMatrix*vec4((jet?c.xyz:speed)+vec3(0.,1e-3,0.),0.)).xyz;
    float len=length(to);ax=normalize(to.xy+1e-5);ay=vec2(-ax.y,ax.x)*(way>2.5?1.:flip);
    float seen=length(to.xy)/max(len,1e-4);
    if(way<2.5)wide=size*(1.+d.w*len*seen);
    else{corner.x+=.86;wide=size*max(.3,seen);ay*=flip;}
    flip=1.;
  }
  ax*=flip;
  vec2 off=ax*corner.x*wide+ay*corner.y*high;
  #ifdef SHADE
    // The shadow lies on the ground, where the sun throws it.
    vec3 sun=uSun;float reach=(p.y-m.x)/max(.12,sun.y);
    vec3 low=p-sun*reach;low.y=m.x+.05;
    low.xz+=corner*size*1.15;
    gl_Position=projectionMatrix*viewMatrix*vec4(low,1.);
    far=-(viewMatrix*vec4(low,1.)).z;
    if(k.w<1.5||sun.y<.06||reach>60.)gl_Position=vec4(0.,0.,2.,1.);
  #else
    gl_Position=projectionMatrix*(eye+vec4(off,0.,0.));
  #endif
  v=position.xy;vSeed=vec2(seed,fract(seed*13.7));vShape=film>=10?float(film):0.;
  // Which two frames, and how far between them.
  if(film<10){
    vec4 play=PLAY[film];float n=play.z,at_,next;
    if(play.w<0.){at_=f.y*-play.w;next=at_+n-1.;vMix=age*.85;}
    else if(play.w>0.){at_=mod(t*play.w+seed*n,n);next=mod(floor(at_)+1.,n);vMix=fract(at_);at_=floor(at_);}
    else{at_=mix(f.y,f.z,1.-pow(1.-age,f.w))*(n-1.);next=min(n-1.,floor(at_)+1.);vMix=fract(at_);at_=floor(at_);}
    vec2 inside=vec2(position.x*.5+.5,.5-position.y*.5)*FRAME[film].zw*.985+FRAME[film].zw*.0075;
    vUv=vec4(frameAt(film,at_)+inside,frameAt(film,next)+inside);
  }else{vUv=vec4(0.);vMix=0.;}
  float show=(k.y<.0021?1.:smoothstep(0.,k.y,age))*(1.-smoothstep(k.z,1.,age));
  // Too close to the eye it would only blind.
  float near=smoothstep(.1,1.1+size*.35,far);
  vTint=vec4(e.rgb,e.a*show*near);
  vFire=vec4(g.x*pow(1.-age*.999,g.y),g.z,h.w*age*age,near*show);
  vDeep=vec4(far,size,g.w,0.);
  float dist=length(eye.xyz);
  vDeep.w=1.-exp(-pow(dist*uFogInfo.x,2.)-dist*uFogInfo.y);
  vDense=pick.x>8191.5?uDense:1.;
  vAll=vRight=vUp=vBehind=vec3(0.);
  if(g.z<.99){
    Lit l=lightAt(p,size);
    vAll=l.all_;vRight=l.right*ax.x+l.up*ax.y;vUp=l.right*ay.x+l.up*ay.y;vBehind=l.behind;
  }
}`;
const FRAGMENT = /* glsl */ `
uniform sampler2D uSheet;uniform sampler2D uNoise;uniform sampler2D depth;uniform vec2 range;uniform vec2 uTexel;uniform float uSoft;
uniform vec3 uFogColor;
varying float vDense;varying vec2 v;varying vec4 vUv;varying float vMix;varying float vShape;
varying vec3 vAll;varying vec3 vRight;varying vec3 vUp;varying vec3 vBehind;
varying vec4 vTint;varying vec4 vFire;varying vec4 vDeep;varying vec2 vSeed;
${FIRE_GLSL}
float behind(){
  float d=texture2D(depth,gl_FragCoord.xy*uTexel).r;return range.x*range.y/(range.y-d*(range.y-range.x));
}
void main(){
  float r=length(v),round_=sqrt(max(0.,1.-r*r));
  #ifdef SHADE
    vec4 film=mix(texture2D(uSheet,vUv.xy),texture2D(uSheet,vUv.zw),vMix);
    // Only where there really is ground at this place.
    float lies=1.-smoothstep(.15,.5,abs(behind()-vDeep.x));
    float dark=film.r*vTint.a*.42*(1.-vDeep.w)*(1.-smoothstep(.7,1.,r))*lies;
    gl_FragColor=vec4(0.,0.,0.,dark);return;
  #endif
  // A billow is a ball, not a card: it melts into walls and ground where it really reaches them.
  float gap=mix(1e3,behind()-vDeep.x,uSoft)+round_*vDeep.y*.55;
  float soft=clamp(gap/(vDeep.y*vDeep.z+.03),0.,1.);
  if(soft<=0.)discard;
  if(vShape>9.){
    float k=vShape<10.5?pow(max(0.,1.-r),2.6):smoothstep(.62,.93,r)*(1.-smoothstep(.93,1.,r))*.8+.04*step(r,.93);
    gl_FragColor=vec4(vTint.rgb*k*vTint.a*soft*(1.-vDeep.w),0.);return;
  }
  vec4 s=mix(texture2D(uSheet,vUv.xy),texture2D(uSheet,vUv.zw),vMix);
  // Finer wisps than the film holds, and holes that open as it dissolves.
  float grain=texture2D(uNoise,v*.17+vSeed).r-.5;
  float edge=s.r*(1.-s.r)*4.;
  float cover=clamp((s.r+grain*edge*.55-vFire.z)/(1.-vFire.z*.7),0.,1.);
  float a=cover*vTint.a*soft;
  if(vDense>1.01)a=1.-pow(1.-min(a,.995),vDense);
  if(a<.002&&vFire.x<.01)discard;
  vec2 side=(s.ba*2.-1.)*.625;
  vec3 light=max(vAll+vRight*side.x*1.9+vUp*side.y*1.9,vAll*.14)+vBehind*(1.-cover)*(1.-cover)*1.6;
  vec3 color=vTint.rgb*light*a*(1.-vFire.y);
  color=mix(color,uFogColor*a*(1.-vFire.y),vDeep.w);
  vec3 glow=fire(s.g*1.5*vFire.x)*cover*vFire.w*soft*(1.-vDeep.w)*vDense;
  // Gas and nitrous burn in a colour of their own.
  if(vFire.y>.98&&vTint.r+vTint.b>.001)glow=vTint.rgb*(glow.r+glow.g)*.28;
  gl_FragColor=vec4(color+glow,a*(1.-vFire.y));
}`;

export interface Shared {
  uniforms: Record<string, T.IUniform>;
}

export class Billows {
  readonly pool: Pool;
  readonly mesh: T.Mesh<T.InstancedBufferGeometry, T.ShaderMaterial>;
  /** The same cards laid flat on the ground as shadows. */
  readonly shade: T.Mesh<T.InstancedBufferGeometry, T.ShaderMaterial>;
  /** Pictures full of billows that the last frame asked for, and how many of them were drawn. */
  fill = 0;
  covered = 0;
  drawn = 0;
  /** Share of the large billows that is left out, and how much denser that makes the others. */
  private thin = 0;
  private dense = { value: 1 };
  private last = 0;
  private order: Order;
  constructor(capacity: number, shared: Record<string, T.IUniform>) {
    this.pool = new Pool(capacity, TEXELS);
    this.order = new Order(capacity);
    const uniforms = { ...shared, uParticles: { value: this.pool.texture }, uDense: this.dense };
    const material = (defines: Record<string, number>) =>
      new T.ShaderMaterial({
        uniforms,
        defines,
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        depthTest: false,
        depthWrite: false,
        transparent: true,
        // Mirrored cards turn their back to the camera.
        side: T.DoubleSide,
        blending: T.CustomBlending,
        blendSrc: T.OneFactor,
        blendDst: T.OneMinusSrcAlphaFactor,
      });
    const g = cards(this.pool);
    this.mesh = new T.Mesh(g, material({}));
    this.shade = new T.Mesh(g, material({ SHADE: 1 }));
    for (const m of [this.mesh, this.shade]) {
      m.frustumCulled = false;
      m.visible = false;
    }
  }
  /**
   * Let one billow go at (x, y, z) with a speed. `scale` multiplies its size, `alpha` its opacity,
   * `after` is how many seconds from now it is born (negative: it is that old already), and `floor`
   * the height of the ground below it.
   */
  emit(
    now: number,
    look: Look,
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    air: { x: number; z: number },
    scale = 1,
    alpha = 1,
    floor = -1e3,
    after = 0,
    version = -1,
    tint: readonly [number, number, number] = look.tint,
    /** The way a jet points. */
    way?: { dx: number; dy: number; dz: number }
  ) {
    const { pool } = this,
      life = look.life[0] + (look.life[1] - look.life[0]) * Math.random();
    if (after <= -life) return;
    const slot = pool.take(now + after, life),
      d = pool.data,
      at = slot * pool.stride,
      wind = look.wind ?? 1,
      seed = Math.random(),
      id =
        look.film in EXTRA
          ? EXTRA[look.film as keyof typeof EXTRA]
          : filmId(look.film as Film) + (version < 0 ? (seed < 0.5 ? 0 : 1) : version);
    d[at] = x;
    d[at + 1] = y;
    d[at + 2] = z;
    d[at + 3] = life;
    d[at + 4] = vx;
    d[at + 5] = vy;
    d[at + 6] = vz;
    d[at + 7] = look.drag;
    d[at + 8] = way ? way.dx : air.x * wind;
    d[at + 9] = way ? way.dy : look.lift;
    d[at + 10] = way ? way.dz : air.z * wind;
    d[at + 11] = (look.swirl ?? 0) * scale;
    d[at + 12] = look.size[0] * scale;
    d[at + 13] = look.size[1] * scale;
    d[at + 14] = look.grow ?? 1.6;
    d[at + 15] = look.stretch ?? 0;
    d[at + 16] = tint[0];
    d[at + 17] = tint[1];
    d[at + 18] = tint[2];
    d[at + 19] = look.opacity * alpha;
    d[at + 20] = id;
    // Flashes of guns: which of the four shots.
    d[at + 21] = look.film === 'jetSide' || look.film === 'jetFront' ? Math.floor(Math.random() * 4) : (look.from ?? 0);
    d[at + 22] = look.to ?? 1;
    d[at + 23] = look.pace ?? 1;
    d[at + 24] = (look.heat ?? 0) * (0.92 + 0.16 * Math.random());
    d[at + 25] = look.cool ?? 0;
    d[at + 26] = look.add ?? 0;
    d[at + 27] = look.soft ?? 0.5;
    d[at + 28] = Math.random() * 6.2832;
    d[at + 29] = (look.spin ?? 0) * (Math.random() < 0.5 ? -1 : 1) * (0.5 + Math.random());
    d[at + 30] = seed;
    d[at + 31] = look.fray ?? 0;
    d[at + 32] = WAY[look.way ?? 'spin'];
    d[at + 33] = Math.max(1e-3, look.rise ?? 0.05);
    d[at + 34] = look.fall ?? 0.45;
    // 0 passes through cars, 1 flows around them, 2 also shades the ground.
    d[at + 35] = look.way === 'jet' || look.way === 'stand' || (look.add ?? 0) > 0.98 ? 0 : look.shades ? 2 : 1;
    d[at + 36] = floor;
    pool.send(slot);
  }
  /**
   * Find out what can be seen and put it in order. Billows cover the picture at most about `most`
   * times. Beyond that some of the large ones are left out, drawn by lot, and the others get as much
   * denser: a thick cloud looks the same with half the layers and costs half as much.
   */
  prepare(now: number, eye: Eye, most = Infinity) {
    const { pool, order } = this,
      d = pool.data;
    pool.expire(now);
    order.begin();
    let fill = 0,
      large = 0;
    this.covered = 0;
    for (let i = 0; i < pool.count; i++) {
      const slot = pool.live[i],
        t = now - pool.born[slot];
      if (t < 0) continue;
      const at = slot * pool.stride,
        k = d[at + 7],
        x = travel(d[at], d[at + 4], k, d[at + 8], t),
        y = Math.max(d[at + 36], travel(d[at + 1], d[at + 5], k, d[at + 9], t)),
        z = travel(d[at + 2], d[at + 6], k, d[at + 10], t),
        size = d[at + 12] + (d[at + 13] - d[at + 12]) * (1 - (1 - t / d[at + 3]) ** d[at + 14]),
        // Eddies, long cards and flames that stand on their place reach a little further.
        reach = size * (d[at + 32] ? 2.6 : 1.45) + d[at + 11] * 1.5;
      if (!eye.sees(x, y, z, reach)) continue;
      const depth = eye.depth(x, y, z);
      if (depth < 0.1) continue;
      // The shader fades out what is too close to the eye. It need not be drawn at all then.
      const near = (depth - 0.1) / (1 + size * 0.35);
      if (near < 0.06) continue;
      const share = size / (depth * eye.high);
      // Smaller than a third of a pixel.
      if (share < 0.0006) continue;
      const cover = Math.min(1, (share * share * 0.7 * eye.high) / eye.wide) * Math.min(1, 0.4 + near);
      fill += cover;
      const big = cover > 0.25;
      if (big) {
        large += cover;
        // The seed is a lot drawn at birth, so it is always the same ones that stay away.
        if (d[at + 30] < this.thin) continue;
      }
      this.covered += cover;
      order.add(big ? slot + DENSER : slot, t, depth);
    }
    this.fill = fill;
    // Quick to give way, slow to come back, so that nothing flickers.
    const goal = large ? Math.max(0, Math.min(0.8, (fill - most) / large)) : 0,
      dt = Math.min(0.1, Math.max(0, now - this.last));
    this.last = now;
    this.thin += (goal - this.thin) * (1 - Math.exp(-dt * (goal > this.thin ? 12 : 1.5)));
    if (this.thin < 1e-3) this.thin = 0;
    this.dense.value = 1 / (1 - this.thin);
    this.drawn = this.mesh.geometry.instanceCount = order.write(pool.pick);
    this.mesh.visible = this.drawn > 0;
  }
  dispose() {
    this.pool.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.shade.material.dispose();
  }
}
/** How many frames a film has. Used by tests. */
export const framesOf = (f: Film) => STRIPS[f][0].frames;
