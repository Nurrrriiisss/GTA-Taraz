import * as T from 'three';
import { airUniforms, depthRead, OPEN, PARS } from './atmosphere';
import type { Look } from './palette';
import type { Tier } from './quality';

// The picture after the scene is drawn: contact shade, volumetric fog, lens, bloom, the ACES film
// curve and the grade. The scene stays in linear light until the last pass, so lamps, fire and
// the sun can be far brighter than paper white.
const FULL = 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}';
const DEPTH = /* glsl */ `
uniform sampler2D depth;uniform vec2 range;uniform vec2 lens;
float dist(vec2 p){float d=texture2D(depth,p).r;return range.x*range.y/(range.y-d*(range.y-range.x));}
vec3 view(vec2 p,float z){return vec3((p*2.-1.)*lens*z,-z);}`;

/** How a film shot is focused. Gameplay keeps everything sharp. */
export interface Lens {
  /** Distance of the sharp plane in metres, and the size of the blur far from it, 0 to 1. */
  focus: number;
  blur: number;
}
/** Fire, smoke and sparks. They are drawn into a picture of their own, see vfx/manager.ts. */
export interface Overlay {
  scene: T.Scene;
  /** Cards that write by how much hot air moves the picture behind it. */
  bend: T.Scene;
  /** Size of that picture relative to the scene. */
  scale: number;
  /** Whether there is anything to see now. */
  shown: boolean;
  bends: boolean;
}
export interface Picture {
  scene: T.Scene;
  camera: T.PerspectiveCamera;
  look: Look;
  /** Direction of the sun and weather cover, for the haze. */
  sun: T.Vector3;
  cover: number;
  time: number;
  /** Extinction of the air per metre, and how quickly it thins with height. */
  mist: number;
  thinning: number;
  /** Shadow map of the key light, once it exists. */
  shadow: T.Texture | null;
  /** Streaks from a fast camera, 0 to 1. Things closer than `still` metres stay sharp. */
  speed: number;
  still: number;
  film?: Lens | null;
  /** Exposure in multiples of the hour. */
  gain?: number;
  overlay?: Overlay | null;
}

export class Post {
  private scene!: T.WebGLRenderTarget;
  private shade: T.WebGLRenderTarget;
  private shade2: T.WebGLRenderTarget;
  private fogA: T.WebGLRenderTarget;
  private fogB: T.WebGLRenderTarget;
  private fogC: T.WebGLRenderTarget;
  private softA: T.WebGLRenderTarget;
  private softB: T.WebGLRenderTarget;
  private flatPicture: T.WebGLRenderTarget;
  private layer: T.WebGLRenderTarget;
  private hazeMap: T.WebGLRenderTarget;
  /** Frames since the two above were last used. Then their memory is given back. */
  private unused = 0;
  private mips: T.WebGLRenderTarget[] = [];
  private quad = new T.Mesh(new T.PlaneGeometry(2, 2));
  private flat = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private stage = new T.Scene();
  private size = new T.Vector2();
  private lens = { value: new T.Vector2() };
  private range = { value: new T.Vector2() };
  private depth = { value: null as T.Texture | null };
  private toWorld = { value: new T.Matrix4() };
  private before = { value: new T.Matrix4() };
  private nearShadow = { value: OPEN as T.Texture };
  private shaded = { value: 0 };
  private texel = { value: new T.Vector2(1, 1) };
  /** What the shaders of the particles need to know about the picture they are laid over. */
  readonly eyes = {
    depth: this.depth,
    range: this.range,
    uTexel: this.texel,
    uNearShadow: this.nearShadow,
    uShaded: this.shaded,
    uSoft: { value: 1 },
  };
  private readonly float: boolean;
  private aoPass: T.ShaderMaterial;
  private blurPass: T.ShaderMaterial;
  private fogPass: T.ShaderMaterial;
  private fogBlur: T.ShaderMaterial;
  private fogLift: T.ShaderMaterial;
  private lensPass: T.ShaderMaterial;
  private bokehPass: T.ShaderMaterial;
  private downPass: T.ShaderMaterial;
  private upPass: T.ShaderMaterial;
  private finish: T.ShaderMaterial;
  private edges: T.ShaderMaterial;
  private white: T.DataTexture;
  private black: T.DataTexture;
  private clear: T.DataTexture;
  private seenBefore = false;
  /** Share of the canvas resolution that the scene is drawn at. */
  private scale = 1;
  /** Work of the whole frame. three.js resets its own counters on every pass. */
  calls = 0;
  triangles = 0;

  constructor(
    private renderer: T.WebGLRenderer,
    private tier: Tier
  ) {
    const gl = renderer.extensions;
    this.float = gl.has('EXT_color_buffer_float') || gl.has('EXT_color_buffer_half_float');
    const byte = () =>
      new T.WebGLRenderTarget(4, 4, { depthBuffer: false, minFilter: T.LinearFilter, magFilter: T.LinearFilter });
    const wide = () =>
      new T.WebGLRenderTarget(4, 4, {
        type: this.float ? T.HalfFloatType : T.UnsignedByteType,
        depthBuffer: false,
        minFilter: T.LinearFilter,
        magFilter: T.LinearFilter,
      });
    this.shade = byte();
    this.shade2 = byte();
    this.flatPicture = byte();
    this.fogA = wide();
    this.fogB = wide();
    this.fogC = wide();
    this.softA = wide();
    this.softB = wide();
    this.layer = wide();
    this.hazeMap = wide();
    for (let i = 0; i < 5; i++) this.mips.push(new T.WebGLRenderTarget(4, 4, { ...this.colour(false), depthBuffer: false }));
    const pixel = (r: number, a = 255) => {
      const t = new T.DataTexture(new Uint8Array([r, r, r, a]), 1, 1);
      t.needsUpdate = true;
      return t;
    };
    this.white = pixel(255);
    this.black = pixel(0);
    // No light added and all of the scene let through.
    this.clear = pixel(0, 255);
    const pass = (uniforms: Record<string, T.IUniform>, fragmentShader: string, more = {}) =>
      new T.ShaderMaterial({
        uniforms,
        vertexShader: FULL,
        fragmentShader: 'varying vec2 v;' + fragmentShader,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
        ...more,
      });
    const camera = { depth: this.depth, range: this.range, lens: this.lens };
    this.aoPass = pass(
      { ...camera, texel: { value: new T.Vector2() } },
      /* glsl */ `${DEPTH}uniform vec2 texel;
      // This pass runs at half size. Reading whole texels, and placing each point at the centre of
      // its own texel, keeps flat walls flat.
      vec3 at(ivec2 t){
        ivec2 n=textureSize(depth,0);t=clamp(t,ivec2(0),n-1);
        float d=texelFetch(depth,t,0).r;
        return view((vec2(t)+.5)*texel,range.x*range.y/(range.y-d*(range.y-range.x)));
      }
      void main(){
        ivec2 t=ivec2(gl_FragCoord.xy)*2;
        vec3 p=at(t);float z=-p.z;
        if(z>130.){gl_FragColor=vec4(1.,min(1.,z/160.),0.,1.);return;}
        // The smaller step on each axis keeps silhouettes out of the normal.
        vec3 l=at(t-ivec2(1,0)),r=at(t+ivec2(1,0)),d=at(t-ivec2(0,1)),u=at(t+ivec2(0,1));
        ivec2 last=textureSize(depth,0)-1;
        vec3 dx=t.x>0&&(t.x>=last.x||abs(l.z-p.z)<abs(r.z-p.z))?p-l:r-p,dy=t.y>0&&(t.y>=last.y||abs(d.z-p.z)<abs(u.z-p.z))?p-d:u-p;
        vec3 n=normalize(cross(dx,dy));
        float turn=fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))))*6.283;
        // Small creases and wide corners in one spiral: every second tap stays close.
        float reach=mix(.8,3.4,smoothstep(5.,60.,z)),sum=0.;
        vec2 radius=min(vec2(.13),reach/(z*lens*2.))/texel;
        for(int i=0;i<TAPS;i++){
          float k=(float(i)+.5)/float(TAPS),a=turn+float(i)*2.39996;
          float wide=i%2==0?1.:.34;
          vec3 s=at(t+ivec2(vec2(cos(a),sin(a))*radius*k*wide))-p;
          float len=length(s);
          sum+=max(0.,dot(n,s)/(len+.001)-.1-.0009*z)*(1.-smoothstep(reach*.55,reach*1.35,len));
        }
        float ao=1.-sum/float(TAPS)*2.7;
        gl_FragColor=vec4(mix(clamp(ao,0.,1.),1.,smoothstep(80.,130.,z)),min(1.,z/160.),0.,1.);
      }`,
      { defines: { TAPS: Math.max(1, tier.ao) } }
    );
    this.blurPass = pass(
      { map: { value: null }, step_: { value: new T.Vector2() } },
      /* glsl */ `uniform sampler2D map;uniform vec2 step_;
      void main(){
        vec2 c=texture2D(map,v).rg;float sum=c.r,w=1.;
        for(int i=-2;i<=2;i++){if(i==0)continue;
          vec2 s=texture2D(map,v+step_*float(i)*1.4).rg;
          float k=exp(-float(i*i)*.26)*max(0.,1.-abs(s.g-c.g)*160./(.35+c.g*9.));
          sum+=s.r*k;w+=k;}
        gl_FragColor=vec4(sum/w,c.g,0.,1.);
      }`
    );
    // Volumetric fog. Walk along the view ray, ask the shadow maps at every step whether the sun
    // reaches that bit of air, and add the light it scatters towards the eye.
    this.fogPass = pass(
      {
        ...camera,
        ...airUniforms,
        uCamera: this.toWorld,
        uNearShadow: this.nearShadow,
        uMist: { value: new T.Vector3() },
        uShaded: this.shaded,
      },
      /* glsl */ `${depthRead()}${DEPTH}${PARS}
      uniform mat4 uCamera;uniform sampler2DShadow uNearShadow;uniform sampler2DShadow uFarShadow;
      uniform mat4 uNearMatrix;uniform mat4 uFarMatrix;uniform vec4 uShadowInfo;uniform vec3 uMist;uniform float uShaded;
      uniform vec4 uBeam;uniform vec4 uBeamDir;uniform vec3 uBeamColor;
      float henyey(float c,float g){return (1.-g*g)/(12.566*pow(max(1e-3,1.+g*g-2.*g*c),1.5));}
      float sunAt(vec3 p){
        vec3 c=(uNearMatrix*vec4(p,1.)).xyz;vec2 e=abs(c.xy-.5);
        if(max(e.x,e.y)<.49)return tzDepth(uNearShadow,c);
        c=(uFarMatrix*vec4(p,1.)).xyz;e=abs(c.xy-.5);
        return uShadowInfo.w>.5&&max(e.x,e.y)<.49?tzDepth(uFarShadow,c):1.;
      }
      void main(){
        float z=dist(v);
        vec3 ray=mat3(uCamera)*vec3((v*2.-1.)*lens,-1.);
        float stretch=length(ray);vec3 d=ray/stretch,eye=uCamera[3].xyz;
        float reach=min(z*stretch,REACH);
        float jitter=tzIgn(gl_FragCoord.xy),facing=dot(d,uSun);
        float phase=mix(henyey(facing,.74),henyey(facing,.12),.4);
        float clouds=tzCloudLight(eye+d*reach*.4);
        vec3 light=vec3(0.);float pass_=1.;
        for(int i=0;i<STEPS;i++){
          float u=(float(i)+jitter)/float(STEPS),t=reach*pow(u,1.7),dt=reach*1.7*pow(u,.7)/float(STEPS);
          vec3 p=eye+d*t;
          float swirl=textureLod(uNoise,(p.xz+p.y*.8)*.0042+vec2(uAir.w*.0017,uAir.w*.0008),0.).a;
          float density=uMist.x*exp(-max(0.,p.y)*uMist.y)*(.25+1.5*swirl);
          float lit=uShaded>.5?sunAt(p):1.;
          vec3 glow=uSunColor*phase*lit*clouds+uSkyColor*.2;
          if(uAir.x>.02){
            // Cones of light hang under the street lamps.
            float pool=textureLod(uLand,(p.xz-uLandRect.xy)*uLandRect.zw,0.).b;
            glow+=uLampColor*pow(pool,mix(1.8,9.,clamp(p.y/6.2,0.,1.)))*smoothstep(7.3,5.9,p.y)*uAir.x*.16;
          }
          if(uBeam.w>0.){
            // The beam of a headlight: bright along its axis, and thinning with the distance.
            vec3 to=p-uBeam.xyz;float far=length(to),c=dot(to,uBeamDir.xyz)/max(.01,far);
            glow+=uBeamColor*smoothstep(uBeamDir.w,mix(uBeamDir.w,1.,.8),c)*max(0.,1.-far/uBeam.w)/(1.+far*far*.004);
          }
          float stay=exp(-density*dt);
          light+=glow*pass_*(1.-stay);pass_*=stay;
        }
        gl_FragColor=vec4(light,pass_);
      }`,
      { defines: { STEPS: Math.max(1, tier.fog), REACH: '230.' } }
    );
    this.fogBlur = pass(
      { ...camera, map: { value: null }, step_: { value: new T.Vector2() } },
      /* glsl */ `${DEPTH}uniform sampler2D map;uniform vec2 step_;
      void main(){
        float z=dist(v),w=1.;vec4 sum=texture2D(map,v);
        for(int i=-2;i<=2;i++){if(i==0)continue;
          vec2 q=v+step_*float(i)*1.3;
          float k=exp(-float(i*i)*.2)/(1.+abs(dist(q)-z)/(z*.08+.05));
          sum+=texture2D(map,q)*k;w+=k;}
        gl_FragColor=sum/w;
      }`
    );
    // From a quarter of the size to half of it. Four coarse samples, weighed by how close they
    // are in depth, keep silhouettes clean. The last pass then needs a single look.
    this.fogLift = pass(
      { ...camera, fog: { value: null }, fogTexel: { value: new T.Vector2(1, 1) } },
      /* glsl */ `${DEPTH}uniform sampler2D fog;uniform vec2 fogTexel;
      void main(){
        float z=dist(v);vec2 g=v/fogTexel-.5,f=fract(g),b=(floor(g)+.5)*fogTexel;vec4 sum=vec4(0.);float w=1e-4;
        for(int i=0;i<4;i++){
          vec2 o=vec2(i%2,i/2),q=b+o*fogTexel;
          float k=mix(1.-f.x,f.x,o.x)*mix(1.-f.y,f.y,o.y)/(.03+abs(dist(q)-z)/z);
          sum+=texture2D(fog,q)*k;w+=k;
        }
        gl_FragColor=sum/w;
      }`
    );
    this.lensPass = pass(
      { ...camera, map: { value: null }, uLens: { value: new T.Vector2() } },
      /* glsl */ `${DEPTH}uniform sampler2D map;uniform vec2 uLens;
      void main(){
        float z=dist(v);
        // Negative in front of the sharp plane, positive behind it.
        float coc=clamp((z-uLens.x)/z*1.6,-1.,1.)*uLens.y;
        gl_FragColor=vec4(min(texture2D(map,v).rgb,vec3(30.)),coc*.5+.5);
      }`
    );
    this.bokehPass = pass(
      { map: { value: null }, texel: { value: new T.Vector2() } },
      /* glsl */ `uniform sampler2D map;uniform vec2 texel;
      void main(){
        vec4 c=texture2D(map,v);float mine=abs(c.a*2.-1.);
        // Four turned patterns in a square of pixels. The last pass averages them again.
        vec2 odd=mod(floor(gl_FragCoord.xy),2.);float turn=(odd.x+odd.y*2.)*.0524;
        vec3 sum=c.rgb*.2;float w=.2,cover=mine;
        for(int i=0;i<34;i++){
          float r=sqrt((float(i)+.5)/34.),a=turn+float(i)*2.39996;
          vec4 s=texture2D(map,v+vec2(cos(a),sin(a))*r*texel*RADIUS);
          float far=s.a*2.-1.,size=abs(far);
          // A point spreads its light only as far as its own disc, and never over what is in front.
          float k=smoothstep(r-.12,r+.04,size)*(far>0.&&s.a>c.a+.02?mine*.9+.1:1.);
          // Lamps keep their round discs instead of melting away.
          k*=1.+min(3.,dot(s.rgb,vec3(.33))*.4);
          sum+=s.rgb*k;w+=k;if(far<0.)cover=max(cover,size*k*.6);
        }
        gl_FragColor=vec4(sum/w,min(1.,cover));
      }`,
      { defines: { RADIUS: '17.' } }
    );
    this.downPass = pass(
      {
        map: { value: null },
        texel: { value: new T.Vector2() },
        first: { value: 0 },
        exposure: { value: 1 },
        layer: { value: null },
        uLayer: { value: 0 },
      },
      /* glsl */ `uniform sampler2D map,layer;uniform vec2 texel;uniform float first,exposure,uLayer;
      vec4 tap(vec2 o,float w){
        vec3 c=min(texture2D(map,v+o*texel).rgb,vec3(60.));
        if(first>.5){
          if(uLayer>.5){vec4 f=texture2D(layer,v+o*texel);c=min(c*(1.-f.a)+f.rgb,vec3(60.));}
          // Only light past paper white blooms. The knee keeps sunlit plaster out.
          float l=max(c.r,max(c.g,c.b))*exposure,k=max(0.,l-1.15);
          c*=k*k/(k*k+.7*l+.001);
          // Weigh single bright pixels down, or distant windows would flicker.
          w/=1.+max(c.r,max(c.g,c.b))*.6;
        }
        return vec4(c*w,w);
      }
      void main(){
        vec4 c=tap(vec2(0.),.25)+tap(vec2(-1.,-1.),.1375)+tap(vec2(1.,-1.),.1375)+tap(vec2(-1.,1.),.1375)+tap(vec2(1.),.1375)
          +tap(vec2(-2.,0.),.05)+tap(vec2(2.,0.),.05)+tap(vec2(0.,-2.),.05)+tap(vec2(0.,2.),.05);
        gl_FragColor=vec4(c.rgb/c.a,1.);
      }`
    );
    this.upPass = pass(
      { map: { value: null }, texel: { value: new T.Vector2() } },
      /* glsl */ `uniform sampler2D map;uniform vec2 texel;
      vec3 t(float x,float y){return texture2D(map,v+vec2(x,y)*texel).rgb;}
      void main(){
        vec3 c=t(0.,0.)*4.+(t(-1.,0.)+t(1.,0.)+t(0.,-1.)+t(0.,1.))*2.+t(-1.,-1.)+t(1.,-1.)+t(-1.,1.)+t(1.,1.);
        gl_FragColor=vec4(c/16.*.9,1.);
      }`,
      { blending: T.AdditiveBlending, transparent: true }
    );
    this.finish = pass(
      {
        ...camera,
        map: { value: null },
        ao: { value: null },
        bloom: { value: null },
        fog: { value: null },
        soft: { value: null },
        layer: { value: null },
        uLayer: { value: new T.Vector3() },
        haze: { value: null },
        uHaze: { value: 0 },
        /** A picture that is stretched gets its edges back. */
        sharpen: { value: 0 },
        texel: { value: new T.Vector2() },
        exposure: { value: 1 },
        glow: { value: 0 },
        night: { value: 0 },
        tint: { value: new T.Color() },
        sun: { value: new T.Vector3() },
        cover: { value: 0 },
        time: { value: 0 },
        film: { value: 0 },
        speed: { value: new T.Vector2() },
        toWorld: this.toWorld,
        before: this.before,
      },
      /* glsl */ `${DEPTH}uniform sampler2D map,ao,bloom,fog,soft,layer,haze;uniform vec2 texel,speed;uniform vec3 uLayer;uniform float uHaze,sharpen;
      uniform float exposure,glow,night,cover,time,film;uniform vec3 tint,sun;uniform mat4 toWorld,before;
      // ACES filmic tone mapping: the fit of the reference and output transforms by Stephen Hill.
      vec3 aces(vec3 c){
        const mat3 into=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777);
        const mat3 out_=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);
        c=into*(c/.6);
        c=(c*(c+.0245786)-.000090537)/(c*(.983729*c+.4329510)+.238081);
        return clamp(out_*c,0.,1.);
      }
      /** The particles, z metres away or closer. */
      vec4 particles(float z){
        vec4 plain=texture2D(layer,v);
        if(uLayer.z<1.5)return plain;
        // Their picture is coarser. Along the outline of something in front it would bleed over the
        // edge, so there only the neighbours count that looked at the same depth.
        vec2 g=v/uLayer.xy-.5,f=fract(g),b=(floor(g)+.5)*uLayer.xy;vec4 sum=vec4(0.);float w=1e-4,lo=z,hi=z;
        for(int i=0;i<4;i++){
          vec2 o=vec2(i%2,i/2),q=b+o*uLayer.xy;float d=dist(q);
          lo=min(lo,d);hi=max(hi,d);
          float k=mix(1.-f.x,f.x,o.x)*mix(1.-f.y,f.y,o.y)/(.02+abs(d-z)/z);
          sum+=texture2D(layer,q)*k;w+=k;
        }
        return hi-lo>.12*z?sum/w:plain;
      }
      void main(){
        float z=dist(v);
        vec2 at=v;
        // Hot air and shock waves bend what lies behind them.
        if(uHaze>.5)at+=texture2D(haze,v).rg;
        vec3 c=texture2D(map,at).rgb;
        if(sharpen>0.){
          // Give back the crispness that drawing at a lower resolution takes away.
          vec3 a=texture2D(map,at+vec2(texel.x,0.)).rgb,b=texture2D(map,at-vec2(texel.x,0.)).rgb,
            d=texture2D(map,at+vec2(0.,texel.y)).rgb,e=texture2D(map,at-vec2(0.,texel.y)).rgb;
          vec3 lo=min(c,min(min(a,b),min(d,e))),hi=max(c,max(max(a,b),max(d,e)));
          c=clamp(c+(c*4.-a-b-d-e)*sharpen,lo,hi);
        }
        if(speed.x>.001){
          vec4 w=toWorld*vec4(view(v,z),1.),p=before*w;
          vec2 path=(v-(p.xy/p.w*.5+.5))*speed.x*smoothstep(speed.y,speed.y+9.,z);
          path*=min(1.,.045/max(1e-5,length(path)));
          float j=fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
          for(int i=1;i<7;i++)c+=texture2D(map,v-path*(float(i)+j-.5)/6.).rgb;
          c/=7.;
        }
        if(film>.001){
          vec4 s=.25*(texture2D(soft,v+texel)+texture2D(soft,v-texel)+texture2D(soft,v+vec2(texel.x,-texel.y))+texture2D(soft,v+vec2(-texel.x,texel.y)));
          c=mix(c,s.rgb,smoothstep(.04,.3,s.a));
        }
        c=max(c,0.);
        vec3 ray=view(v,1.);float sky=step(range.y*.98,z);
        // Shade leans to indigo, never to black. Bright surfaces are in the sun and keep more of theirs.
        float shade=mix(texture2D(ao,v).r,1.,min(.45,dot(c,vec3(.12))));
        c*=mix(mix(vec3(.24,.23,.33),vec3(1.),shade),vec3(1.),sky);
        vec4 mist=texture2D(fog,v);
        c=c*mist.a+mist.rgb;
        // Beyond the reach of the fog, dust still catches a low sun.
        float towards=max(0.,dot(normalize(ray),sun));
        float dust=1.-exp(-max(0.,min(z,2200.)-200.)*.0011);
        c+=tint*pow(towards,8.)*.24*glow*dust*(1.-night)*(1.-cover)*(1.-sky*.8);
        // Billows bring their own haze along. They come after it and before the lens.
        if(uLayer.z>.5){vec4 fx=particles(z);c=c*(1.-fx.a)+fx.rgb;}
        c+=texture2D(bloom,v).rgb*(.17+.1*night);
        c=aces(c*exposure);
        float l=dot(c,vec3(.2126,.7152,.0722));
        // Split tone: indigo shadows and golden highlights.
        c+=vec3(-.006,.0,.018)*(1.-smoothstep(0.,.4,l))+vec3(.014,.006,-.012)*smoothstep(.45,1.,l)*(1.-night);
        c=max(mix(vec3(l),c,1.24-.2*cover-.2*night),0.);
        vec2 q=v-.5;
        c*=1.-dot(q,q)*.44;
        c=mix(c*12.92,1.055*pow(max(c,1e-5),vec3(1./2.4))-.055,step(.0031308,c));
        // A little grain stops the evening sky from banding.
        c+=(fract(sin(dot(gl_FragCoord.xy+fract(time)*61.,vec2(12.9898,78.233)))*43758.5453)-.5)*(.006+.012*film);
        gl_FragColor=vec4(c,1.);
      }`
    );
    // Edge smoothing on the finished picture, for tiers without multisampling.
    this.edges = pass(
      { map: { value: null }, texel: { value: new T.Vector2() } },
      /* glsl */ `uniform sampler2D map;uniform vec2 texel;
      float luma(vec3 c){return dot(c,vec3(.299,.587,.114));}
      void main(){
        vec3 m=texture2D(map,v).rgb;
        float nw=luma(texture2D(map,v-texel).rgb),ne=luma(texture2D(map,v+vec2(texel.x,-texel.y)).rgb),
          sw=luma(texture2D(map,v+vec2(-texel.x,texel.y)).rgb),se=luma(texture2D(map,v+texel).rgb),mid=luma(m);
        float lo=min(mid,min(min(nw,ne),min(sw,se))),hi=max(mid,max(max(nw,ne),max(sw,se)));
        if(hi-lo<max(.028,hi*.11)){gl_FragColor=vec4(m,1.);return;}
        vec2 dir=vec2(-((nw+ne)-(sw+se)),(nw+sw)-(ne+se));
        float ease=max((nw+ne+sw+se)*.03125,.0078);
        dir=clamp(dir/(min(abs(dir.x),abs(dir.y))+ease),-8.,8.)*texel;
        vec3 a=.5*(texture2D(map,v-dir*.16667).rgb+texture2D(map,v+dir*.16667).rgb);
        vec3 b=a*.5+.25*(texture2D(map,v-dir*.5).rgb+texture2D(map,v+dir*.5).rgb);
        float lb=luma(b);
        gl_FragColor=vec4(lb<lo||lb>hi?a:b,1.);
      }`
    );
    this.stage.add(this.quad);
    this.quad.frustumCulled = false;
    this.build();
  }
  /** Colour format of light. Packed floats need half the memory traffic of the wide ones. */
  colour(wide: boolean): T.RenderTargetOptions {
    if (!this.float) return { type: T.UnsignedByteType };
    return wide ? { type: T.HalfFloatType } : { type: T.UnsignedInt101111Type, format: T.RGBFormat };
  }
  private build() {
    this.scene?.depthTexture?.dispose();
    this.scene?.dispose();
    const full = this.renderer.getDrawingBufferSize(this.size);
    const most = this.tier.megapixels * 1e6,
      fit = Math.min(1, Math.sqrt(most / Math.max(1, full.x * full.y))) * this.scale;
    const x = Math.max(2, Math.round(full.x * fit)),
      y = Math.max(2, Math.round(full.y * fit));
    this.scene = new T.WebGLRenderTarget(x, y, {
      ...this.colour(this.tier.wide),
      samples: this.tier.samples,
      depthTexture: new T.DepthTexture(x, y, T.UnsignedIntType),
    });
    this.depth.value = this.scene.depthTexture;
    const part = (t: T.WebGLRenderTarget, n: number) =>
      t.setSize(Math.max(1, Math.round(x / n)), Math.max(1, Math.round(y / n)));
    const off = (t: T.WebGLRenderTarget) => t.setSize(1, 1);
    for (const t of [this.shade, this.shade2]) this.tier.ao ? part(t, 2) : off(t);
    for (const t of [this.fogA, this.fogB]) this.tier.fog ? part(t, 4) : off(t);
    if (this.tier.fog) part(this.fogC, 2);
    else off(this.fogC);
    this.mips.forEach((m, i) => (this.tier.bloom ? part(m, 2 ** (i + 2)) : off(m)));
    for (const t of [this.softA, this.softB, this.layer, this.hazeMap]) off(t);
    if (this.tier.samples || !this.tier.smooth) off(this.flatPicture);
    else this.flatPicture.setSize(full.x, full.y);
    this.aoPass.uniforms.texel.value.set(1 / x, 1 / y);
    this.finish.uniforms.texel.value.set(1 / x, 1 / y);
    this.fogLift.uniforms.fogTexel.value.set(1 / this.fogA.width, 1 / this.fogA.height);
    this.edges.uniforms.texel.value.set(1 / full.x, 1 / full.y);
    this.finish.uniforms.sharpen.value = this.tier.bloom && fit < 0.97 ? 0.1 : 0;
    airUniforms.uMirrorInfo.value.x = 1 / x;
    airUniforms.uMirrorInfo.value.y = 1 / y;
  }
  /** Size of the scene buffer in pixels. */
  get resolution() {
    return { width: this.scene.width, height: this.scene.height };
  }
  /** Draw at a share of the usual resolution. The last pass brings it back to full size. */
  setScale(scale: number) {
    if (Math.abs(scale - this.scale) < 0.01) return;
    this.scale = scale;
    this.build();
  }
  /** Compile the passes for the buffers they will be drawn into, without waiting for the result. */
  start() {
    const r = this.renderer,
      last = this.tier.samples || !this.tier.smooth ? null : this.flatPicture;
    for (const [material, target, used] of [
      [this.aoPass, this.shade, this.tier.ao],
      [this.blurPass, this.shade, this.tier.ao],
      [this.fogPass, this.fogA, this.tier.fog],
      [this.fogBlur, this.fogA, this.tier.fog],
      [this.fogLift, this.fogC, this.tier.fog],
      [this.downPass, this.mips[0], this.tier.bloom],
      [this.upPass, this.mips[0], this.tier.bloom],
      [this.finish, last, true],
      [this.edges, null, last],
    ] as const) {
      if (!used) continue;
      this.quad.material = material;
      r.setRenderTarget(target);
      r.compile(this.stage, this.flat);
    }
    r.setRenderTarget(null);
  }
  /** The same for the scene and the effects. */
  compile(scene: T.Scene, camera: T.Camera, overlay?: Overlay) {
    this.start();
    this.compileFor(scene, scene, camera, overlay);
  }
  /** Some things of the scene, and the effects. Compilers are not asked for what is there already. */
  compileFor(things: T.Object3D, scene: T.Scene, camera: T.Camera, overlay?: Overlay) {
    const r = this.renderer;
    if (overlay) {
      r.setRenderTarget(this.layer);
      r.compile(overlay.scene, camera);
      r.setRenderTarget(this.hazeMap);
      r.compile(overlay.bend, camera);
    }
    r.setRenderTarget(this.scene);
    r.compile(things, camera, scene);
    r.setRenderTarget(null);
  }
  /** Everything in a tier that decides about shaders. The buffers come with setTier(). */
  dress(tier: Tier) {
    this.tier = tier;
    this.aoPass.defines.TAPS = Math.max(1, tier.ao);
    this.fogPass.defines.STEPS = Math.max(1, tier.fog);
    this.aoPass.needsUpdate = this.fogPass.needsUpdate = true;
  }
  /** Change the tier while the game runs. */
  setTier(tier: Tier) {
    this.dress(tier);
    this.build();
  }
  private draw(material: T.ShaderMaterial, target: T.WebGLRenderTarget | null) {
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.stage, this.flat);
    this.calls++;
  }
  private ready() {
    const size = this.renderer.getDrawingBufferSize(this.size);
    if (size.x !== this.known.x || size.y !== this.known.y) {
      this.known.copy(size);
      this.build();
    }
  }
  /** Draw the particles. Their shaders read how deep the scene is, so it has to be finished. */
  private overlay(o: Overlay | null | undefined, camera: T.PerspectiveCamera) {
    const f = this.finish.uniforms,
      d = this.downPass.uniforms;
    f.uLayer.value.set(1, 1, 0);
    f.uHaze.value = d.uLayer.value = 0;
    f.layer.value = f.haze.value = d.layer.value = this.black;
    if (!o || !(o.shown || o.bends)) {
      // Nothing for ten seconds: free the memory.
      if (this.layer.width > 1 && ++this.unused > 600) for (const t of [this.layer, this.hazeMap]) t.setSize(1, 1);
      return;
    }
    this.unused = 0;
    const r = this.renderer,
      w = Math.max(1, Math.round(this.scene.width * o.scale)),
      h = Math.max(1, Math.round(this.scene.height * o.scale)),
      alpha = r.getClearAlpha();
    r.getClearColor(this.clearColor);
    r.setClearColor(0x000000, 0);
    this.texel.value.set(1 / w, 1 / h);
    const paint = (scene: T.Scene, target: T.WebGLRenderTarget) => {
      if (target.width !== w || target.height !== h) target.setSize(w, h);
      r.setRenderTarget(target);
      r.clear();
      r.render(scene, camera);
      this.calls += r.info.render.calls;
      this.triangles += r.info.render.triangles;
    };
    if (o.shown) {
      paint(o.scene, this.layer);
      f.layer.value = d.layer.value = this.layer.texture;
      f.uLayer.value.set(1 / w, 1 / h, o.scale > 0.9 ? 1 : 2);
      d.uLayer.value = 1;
    }
    if (o.bends && this.float) {
      paint(o.bend, this.hazeMap);
      f.haze.value = this.hazeMap.texture;
      f.uHaze.value = 1;
    }
    r.setClearColor(this.clearColor, alpha);
  }
  private clearColor = new T.Color();
  private known = new T.Vector2();
  private sunAt = new T.Vector3();
  render(p: Picture) {
    const { scene, camera, look } = p,
      r = this.renderer;
    this.ready();
    const tan = Math.tan(T.MathUtils.degToRad(camera.fov / 2));
    this.lens.value.set(tan * camera.aspect, tan);
    this.range.value.set(camera.near, camera.far);
    r.setRenderTarget(this.scene);
    r.render(scene, camera);
    this.calls = r.info.render.calls;
    this.triangles = r.info.render.triangles;
    this.toWorld.value.copy(camera.matrixWorld);
    this.nearShadow.value = p.shadow ?? OPEN;
    this.shaded.value = p.shadow ? 1 : 0;
    const auto = r.autoClear;
    r.autoClear = false;
    this.overlay(p.overlay, camera);
    const f = this.finish.uniforms;
    f.map.value = this.scene.texture;
    f.ao.value = this.white;
    f.fog.value = this.clear;
    f.bloom.value = f.soft.value = this.black;
    if (this.tier.ao) {
      this.draw(this.aoPass, this.shade);
      const b = this.blurPass.uniforms;
      b.map.value = this.shade.texture;
      b.step_.value.set(1 / this.shade.width, 0);
      this.draw(this.blurPass, this.shade2);
      b.map.value = this.shade2.texture;
      b.step_.value.set(0, 1 / this.shade.height);
      this.draw(this.blurPass, this.shade);
      f.ao.value = this.shade.texture;
    }
    if (this.tier.fog && this.float && p.mist > 0) {
      const u = this.fogPass.uniforms,
        b = this.fogBlur.uniforms;
      u.uMist.value.set(p.mist, p.thinning, 0);
      this.draw(this.fogPass, this.fogA);
      b.map.value = this.fogA.texture;
      b.step_.value.set(1 / this.fogA.width, 0);
      this.draw(this.fogBlur, this.fogB);
      b.map.value = this.fogB.texture;
      b.step_.value.set(0, 1 / this.fogA.height);
      this.draw(this.fogBlur, this.fogA);
      this.fogLift.uniforms.fog.value = this.fogA.texture;
      this.draw(this.fogLift, this.fogC);
      f.fog.value = this.fogC.texture;
    }
    // The sun in view space for the haze.
    this.sunAt.copy(p.sun).transformDirection(camera.matrixWorldInverse);
    f.sun.value.copy(this.sunAt);
    const film = p.film && this.tier.bloom && this.float ? p.film : null;
    if (film) {
      const { width, height } = this.scene,
        w = width >> 1,
        h = height >> 1;
      if (this.softA.width !== w || this.softA.height !== h) {
        this.softA.setSize(w, h);
        this.softB.setSize(w, h);
      }
      this.lensPass.uniforms.map.value = this.scene.texture;
      this.lensPass.uniforms.uLens.value.set(film.focus, film.blur);
      this.draw(this.lensPass, this.softA);
      this.bokehPass.uniforms.map.value = this.softA.texture;
      this.bokehPass.uniforms.texel.value.set(1 / width, 1 / height).multiplyScalar(height / 540);
      this.draw(this.bokehPass, this.softB);
      f.soft.value = this.softB.texture;
    }
    f.film.value = film ? 1 : 0;
    if (this.tier.bloom) {
      const d = this.downPass.uniforms,
        u = this.upPass.uniforms;
      d.exposure.value = look.exposure * (p.gain ?? 1);
      this.mips.forEach((m, i) => {
        const from = i ? this.mips[i - 1] : film ? this.softB : this.scene;
        d.map.value = from.texture;
        d.texel.value.set(1 / from.width, 1 / from.height);
        d.first.value = i ? 0 : 1;
        this.draw(this.downPass, m);
      });
      for (let i = this.mips.length - 1; i > 0; i--) {
        u.map.value = this.mips[i].texture;
        u.texel.value.set(1 / this.mips[i].width, 1 / this.mips[i].height);
        this.draw(this.upPass, this.mips[i - 1]);
      }
      f.bloom.value = this.mips[0].texture;
    }
    f.exposure.value = look.exposure * (p.gain ?? 1);
    f.glow.value = look.glow;
    f.night.value = look.night;
    f.tint.value.setRGB(...look.key);
    f.cover.value = p.cover;
    f.time.value = p.time;
    f.speed.value.set(this.seenBefore && this.tier.wide ? p.speed : 0, p.still);
    if (this.tier.samples || !this.tier.smooth) this.draw(this.finish, null);
    else {
      this.draw(this.finish, this.flatPicture);
      this.edges.uniforms.map.value = this.flatPicture.texture;
      this.draw(this.edges, null);
    }
    this.before.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.seenBefore = true;
    r.autoClear = auto;
  }
  /** The next frame shows another place. Do not smear it over the last one. */
  cut() {
    this.seenBefore = false;
  }
  /** All pictures between the scene and the screen, for the count of memory. */
  *pictures(): Generator<{ texture: T.Texture; samples: number }> {
    const s = this.scene,
      samples = s.samples ? s.samples + 1 : 1;
    yield { texture: s.texture, samples };
    if (s.depthTexture) yield { texture: s.depthTexture, samples };
    for (const t of [this.shade, this.shade2, this.fogA, this.fogB, this.fogC, this.softA, this.softB, this.flatPicture, this.layer, this.hazeMap, ...this.mips]) yield { texture: t.texture, samples: 1 };
  }
  dispose() {
    this.scene.depthTexture?.dispose();
    for (const t of [
      this.scene,
      this.shade,
      this.shade2,
      this.fogA,
      this.fogB,
      this.fogC,
      this.softA,
      this.softB,
      this.flatPicture,
      this.layer,
      this.hazeMap,
      ...this.mips,
    ])
      t.dispose();
    for (const m of [
      this.aoPass,
      this.blurPass,
      this.fogPass,
      this.fogBlur,
      this.fogLift,
      this.lensPass,
      this.bokehPass,
      this.downPass,
      this.upPass,
      this.finish,
      this.edges,
    ])
      m.dispose();
    for (const t of [this.white, this.black, this.clear]) t.dispose();
    this.quad.geometry.dispose();
  }
}
