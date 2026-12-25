import * as T from 'three';
import type { Look } from './palette';
import type { Tier } from './quality';

// The picture after the scene is drawn: contact shade, sun haze and shafts, bloom, film curve, grade.
// The scene is kept in linear half floats until the last pass, so lamps and the sun can exceed white.
const FULL = 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}';
const DEPTH = `uniform sampler2D depth;uniform vec2 range;uniform vec2 lens;
float dist(vec2 p){float d=texture2D(depth,p).r;return range.x*range.y/(range.y-d*(range.y-range.x));}
vec3 view(vec2 p,float z){return vec3((p*2.-1.)*lens*z,-z);}`;

export class Post {
  private scene!: T.WebGLRenderTarget;
  private shade: T.WebGLRenderTarget;
  private shade2: T.WebGLRenderTarget;
  private rays: T.WebGLRenderTarget;
  private mips: T.WebGLRenderTarget[] = [];
  private quad = new T.Mesh(new T.PlaneGeometry(2, 2));
  private flat = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private stage = new T.Scene();
  private size = new T.Vector2();
  private lens = { value: new T.Vector2() };
  private range = { value: new T.Vector2() };
  private depth = { value: null as T.Texture | null };
  private readonly type: T.TextureDataType;
  private aoPass: T.ShaderMaterial;
  private blurPass: T.ShaderMaterial;
  private rayPass: T.ShaderMaterial;
  private downPass: T.ShaderMaterial;
  private upPass: T.ShaderMaterial;
  private finish: T.ShaderMaterial;
  private white: T.DataTexture;
  private black: T.DataTexture;
  /** Work of the whole frame. three.js resets its own counters on every pass. */
  calls = 0;
  triangles = 0;

  constructor(
    private renderer: T.WebGLRenderer,
    private tier: Tier
  ) {
    const gl = renderer.extensions;
    this.type =
      gl.has('EXT_color_buffer_float') || gl.has('EXT_color_buffer_half_float')
        ? T.HalfFloatType
        : T.UnsignedByteType;
    const target = (type = this.type) =>
      new T.WebGLRenderTarget(4, 4, { type, depthBuffer: false, minFilter: T.LinearFilter });
    this.shade = target(T.UnsignedByteType);
    this.shade2 = target(T.UnsignedByteType);
    this.rays = target();
    for (let i = 0; i < 6; i++) this.mips.push(target());
    const pixel = (n: number) => {
      const t = new T.DataTexture(new Uint8Array([n, n, n, 255]), 1, 1);
      t.needsUpdate = true;
      return t;
    };
    this.white = pixel(255);
    this.black = pixel(0);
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
      `${DEPTH}uniform vec2 texel;
      void main(){
        float z=dist(v);
        if(z>95.){gl_FragColor=vec4(1.,min(1.,z/160.),0.,1.);return;}
        vec3 p=view(v,z);
        // The smaller step on each axis keeps silhouettes out of the normal.
        float l=dist(v-vec2(texel.x,0.)),r=dist(v+vec2(texel.x,0.)),d=dist(v-vec2(0.,texel.y)),u=dist(v+vec2(0.,texel.y));
        vec3 dx=abs(l-z)<abs(r-z)?p-view(v-vec2(texel.x,0.),l):view(v+vec2(texel.x,0.),r)-p;
        vec3 dy=abs(d-z)<abs(u-z)?p-view(v-vec2(0.,texel.y),d):view(v+vec2(0.,texel.y),u)-p;
        vec3 n=normalize(cross(dx,dy));
        float turn=fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))))*6.283;
        float reach=mix(.75,2.4,smoothstep(6.,50.,z)),sum=0.;
        vec2 radius=min(vec2(.11),reach/(z*lens*2.));
        for(int i=0;i<TAPS;i++){
          float k=(float(i)+.5)/float(TAPS),a=turn+float(i)*2.39996;
          vec2 q=v+vec2(cos(a),sin(a))*radius*k;
          vec3 s=view(q,dist(q))-p;
          float len=length(s);
          sum+=max(0.,dot(n,s)/(len+.001)-.12-.0012*z)*(1.-smoothstep(reach*.55,reach*1.35,len));
        }
        float ao=1.-sum/float(TAPS)*2.3;
        gl_FragColor=vec4(mix(clamp(ao,0.,1.),1.,smoothstep(55.,95.,z)),min(1.,z/160.),0.,1.);
      }`,
      { defines: { TAPS: Math.max(1, tier.ao) } }
    );
    this.blurPass = pass(
      { map: { value: null }, step_: { value: new T.Vector2() } },
      `uniform sampler2D map;uniform vec2 step_;
      void main(){
        vec2 c=texture2D(map,v).rg;float sum=c.r,w=1.;
        for(int i=-3;i<=3;i++){if(i==0)continue;
          vec2 s=texture2D(map,v+step_*float(i)).rg;
          float k=exp(-float(i*i)*.16)*max(0.,1.-abs(s.g-c.g)*160./(.35+c.g*9.));
          sum+=s.r*k;w+=k;}
        gl_FragColor=vec4(sum/w,c.g,0.,1.);
      }`
    );
    this.rayPass = pass(
      { depth: this.depth, sun: { value: new T.Vector3() }, aspect: { value: 1 } },
      `uniform sampler2D depth;uniform vec3 sun;uniform float aspect;
      void main(){
        vec2 to=(sun.xy-v)*.85/20.,p=v+to*fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
        float light=0.,fade=1.;
        for(int i=0;i<20;i++){
          float open=step(.99999,texture2D(depth,clamp(p,0.,1.)).r);
          vec2 d=(p-sun.xy)*vec2(aspect,1.);
          light+=open*fade*exp(-dot(d,d)*7.);p+=to;fade*=.955;
        }
        gl_FragColor=vec4(vec3(light/20.*sun.z),1.);
      }`
    );
    this.downPass = pass(
      { map: { value: null }, texel: { value: new T.Vector2() }, first: { value: 0 } },
      `uniform sampler2D map;uniform vec2 texel;uniform float first;
      vec3 tap(vec2 o){
        vec3 c=min(texture2D(map,v+o*texel).rgb,vec3(24.));
        // Only light past paper white blooms. The knee keeps sunlit plaster out.
        if(first>.5){float l=max(c.r,max(c.g,c.b));float k=max(0.,l-1.05);c*=k*k/(k*k+.6*l+.001);c/=1.+.12*l;}
        return c;
      }
      void main(){
        vec3 c=tap(vec2(0.))*.25+(tap(vec2(-1.,-1.))+tap(vec2(1.,-1.))+tap(vec2(-1.,1.))+tap(vec2(1.)))*.1375
          +(tap(vec2(-2.,0.))+tap(vec2(2.,0.))+tap(vec2(0.,-2.))+tap(vec2(0.,2.)))*.05;
        gl_FragColor=vec4(c,1.);
      }`
    );
    this.upPass = pass(
      { map: { value: null }, texel: { value: new T.Vector2() } },
      `uniform sampler2D map;uniform vec2 texel;
      vec3 t(float x,float y){return texture2D(map,v+vec2(x,y)*texel).rgb;}
      void main(){
        vec3 c=t(0.,0.)*4.+(t(-1.,0.)+t(1.,0.)+t(0.,-1.)+t(0.,1.))*2.+t(-1.,-1.)+t(1.,-1.)+t(-1.,1.)+t(1.,1.);
        gl_FragColor=vec4(c/16.*.82,1.);
      }`,
      { blending: T.AdditiveBlending, transparent: true }
    );
    this.finish = pass(
      {
        ...camera,
        map: { value: null },
        ao: { value: null },
        bloom: { value: null },
        rays: { value: null },
        exposure: { value: 1 },
        glow: { value: 0 },
        night: { value: 0 },
        tint: { value: new T.Color() },
        sun: { value: new T.Vector3() },
        cover: { value: 0 },
        time: { value: 0 },
      },
      `${DEPTH}uniform sampler2D map,ao,bloom,rays;uniform float exposure,glow,night,cover,time;
      uniform vec3 tint,sun;
      vec3 film(vec3 x){return clamp((x*(2.43*x+.05))/(x*(2.33*x+.62)+.13),0.,1.);}
      void main(){
        vec3 c=max(texture2D(map,v).rgb,0.);
        float z=dist(v);
        vec3 ray=view(v,1.);float sky=step(range.y*.98,z);
        // Shade leans to indigo, never to black.
        float shade=texture2D(ao,v).r;
        c*=mix(mix(vec3(.3,.29,.4),vec3(1.),shade),vec3(1.),sky);
        // Dust between the camera and the houses catches a low sun.
        float towards=max(0.,dot(normalize(ray),sun));
        float dust=1.-exp(-min(z,900.)*.0016);
        c+=tint*(pow(towards,8.)*.3*glow+pow(towards,3.)*.03)*dust*(1.-night)*(1.-cover)*(1.-sky*.75);
        c+=texture2D(rays,v).rgb*tint*.26*(1.-cover);
        c+=texture2D(bloom,v).rgb*(.2+.12*night);
        c*=exposure;
        // Half of the curve follows brightness and half each channel, which keeps colours clean.
        float l=dot(c,vec3(.2126,.7152,.0722));
        c=mix(clamp(c*(film(vec3(l)).r/max(l,1e-4)),0.,1.),film(c),.68);
        l=dot(c,vec3(.2126,.7152,.0722));
        // Split tone: indigo shadows and golden highlights.
        c+=vec3(-.006,.0,.02)*(1.-smoothstep(0.,.4,l))+vec3(.016,.007,-.014)*smoothstep(.45,1.,l)*(1.-night);
        c=mix(vec3(l),c,1.16-.16*cover-.24*night);
        // A gentle S keeps the midtones open and the shade deep.
        c=mix(c,c*c*(3.-2.*c),.3*(1.-night*.6));
        vec2 q=v-.5;
        c*=1.-dot(q,q)*.42;
        c=mix(c*12.92,1.055*pow(max(c,1e-5),vec3(1./2.4))-.055,step(.0031308,c));
        // A little grain stops the evening sky from banding.
        c+=(fract(sin(dot(gl_FragCoord.xy+fract(time)*61.,vec2(12.9898,78.233)))*43758.5453)-.5)/170.;
        gl_FragColor=vec4(c,1.);
      }`
    );
    this.stage.add(this.quad);
    this.quad.frustumCulled = false;
    this.build();
  }
  private build() {
    this.scene?.depthTexture?.dispose();
    this.scene?.dispose();
    const { x, y } = this.renderer.getDrawingBufferSize(this.size);
    this.scene = new T.WebGLRenderTarget(x, y, {
      type: this.type,
      samples: this.tier.samples,
      depthTexture: new T.DepthTexture(x, y, T.UnsignedIntType),
    });
    this.depth.value = this.scene.depthTexture;
    const half = (t: T.WebGLRenderTarget, n: number) =>
      t.setSize(Math.max(1, Math.round(x / n)), Math.max(1, Math.round(y / n)));
    half(this.shade, 2);
    half(this.shade2, 2);
    half(this.rays, 4);
    this.mips.forEach((m, i) => half(m, 2 ** (i + 1)));
    this.aoPass.uniforms.texel.value.set(1 / x, 1 / y);
    this.rayPass.uniforms.aspect.value = x / y;
  }
  /** Compile materials for the buffer they will be drawn into. */
  warm(scene: T.Scene, camera: T.Camera) {
    this.renderer.setRenderTarget(this.scene);
    this.renderer.compile(scene, camera);
    this.renderer.setRenderTarget(null);
  }
  /** Change the tier while the game runs. */
  setTier(tier: Tier) {
    this.tier = tier;
    this.aoPass.defines.TAPS = Math.max(1, tier.ao);
    this.aoPass.needsUpdate = true;
    this.build();
  }
  private draw(material: T.ShaderMaterial, target: T.WebGLRenderTarget | null) {
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.stage, this.flat);
    this.calls++;
  }
  private sunAt = new T.Vector3();
  render(scene: T.Scene, camera: T.PerspectiveCamera, look: Look, sun: T.Vector3, cover: number, time: number) {
    const r = this.renderer,
      size = r.getDrawingBufferSize(this.size);
    if (size.x !== this.scene.width || size.y !== this.scene.height) this.build();
    const tan = Math.tan(T.MathUtils.degToRad(camera.fov / 2));
    this.lens.value.set(tan * camera.aspect, tan);
    this.range.value.set(camera.near, camera.far);
    r.setRenderTarget(this.scene);
    r.render(scene, camera);
    this.calls = r.info.render.calls;
    this.triangles = r.info.render.triangles;
    const auto = r.autoClear;
    r.autoClear = false;
    const f = this.finish.uniforms;
    f.map.value = this.scene.texture;
    f.ao.value = this.white;
    f.bloom.value = f.rays.value = this.black;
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
    // The sun in view space for the haze, and on the screen for the shafts.
    this.sunAt.copy(sun).transformDirection(camera.matrixWorldInverse);
    f.sun.value.copy(this.sunAt);
    const ahead = -this.sunAt.z;
    if (this.tier.shafts && ahead > 0.15 && look.night < 0.7 && cover < 0.6) {
      const x = this.sunAt.x / ahead / this.lens.value.x / 2 + 0.5,
        y = this.sunAt.y / ahead / this.lens.value.y / 2 + 0.5;
      const off = Math.max(Math.abs(x - 0.5), Math.abs(y - 0.5));
      if (off < 1) {
        this.rayPass.uniforms.sun.value.set(x, y, (1 - T.MathUtils.smoothstep(off, 0.55, 1)) * (0.35 + look.glow));
        this.draw(this.rayPass, this.rays);
        f.rays.value = this.rays.texture;
      }
    }
    if (this.tier.bloom) {
      const d = this.downPass.uniforms,
        u = this.upPass.uniforms;
      this.mips.forEach((m, i) => {
        const from = i ? this.mips[i - 1] : this.scene;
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
    f.exposure.value = look.exposure;
    f.glow.value = look.glow;
    f.night.value = look.night;
    f.tint.value.setRGB(...look.key);
    f.cover.value = cover;
    f.time.value = time;
    this.draw(this.finish, null);
    r.autoClear = auto;
  }
  dispose() {
    this.scene.depthTexture?.dispose();
    for (const t of [this.scene, this.shade, this.shade2, this.rays, ...this.mips]) t.dispose();
    for (const m of [this.aoPass, this.blurPass, this.rayPass, this.downPass, this.upPass, this.finish])
      m.dispose();
    this.white.dispose();
    this.black.dispose();
    this.quad.geometry.dispose();
  }
}
