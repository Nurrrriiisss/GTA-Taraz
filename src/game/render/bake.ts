import * as T from 'three';

// Procedural textures, painted once by the graphics card at the start of the game.
// Every pattern repeats without a seam, and every height field also stores its own slopes,
// so one read in the game gives relief, tone and a mask.
const COVER = 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}';

/** Noise on a wrapping grid. Integer hashing gives the same pattern on every GPU. */
const LATTICE = /* glsl */ `
varying vec2 v;
uint pcg(uint n){uint s=n*747796405u+2891336453u;uint w=((s>>((s>>28u)+4u))^s)*277803737u;return (w>>22u)^w;}
ivec2 wrap(ivec2 c,ivec2 p){return ivec2(((c.x%p.x)+p.x)%p.x,((c.y%p.y)+p.y)%p.y);}
float rnd(ivec2 c,ivec2 p,int seed){
  ivec2 q=wrap(c,p);
  return float(pcg(uint(q.x)+pcg(uint(q.y)+pcg(uint(seed)))))/4294967295.;
}
float vn(vec2 p,int cells,int seed){
  p*=float(cells);ivec2 i=ivec2(floor(p)),n=ivec2(cells);vec2 f=fract(p);
  f=f*f*f*(f*(f*6.-15.)+10.);
  return mix(mix(rnd(i,n,seed),rnd(i+ivec2(1,0),n,seed),f.x),
    mix(rnd(i+ivec2(0,1),n,seed),rnd(i+ivec2(1,1),n,seed),f.x),f.y);
}
/** Distance to the nearest and second nearest point, and the number of the nearest cell. */
vec3 cells(vec2 p,int count,int seed){
  p*=float(count);ivec2 i=ivec2(floor(p)),n=ivec2(count);vec2 f=fract(p);
  float a=9.,b=9.,id=0.;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
    ivec2 c=i+ivec2(x,y);
    vec2 d=vec2(x,y)+vec2(rnd(c,n,seed),rnd(c,n,seed+1))-f;
    float k=dot(d,d);
    if(k<a){b=a;a=k;id=rnd(c,n,seed+2);}else if(k<b)b=k;
  }
  return vec3(sqrt(a),sqrt(b),id);
}
float fbm(vec2 p,int n,int seed){return vn(p,n,seed)*.5+vn(p,n*2+1,seed+1)*.27+vn(p,n*4+3,seed+2)*.15+vn(p,n*8+5,seed+3)*.08;}
/** Hairline cracks that branch and die out, as in old tar and render. */
float cracks(vec2 p,int count,int seed,float width){
  vec2 q=p+(vec2(fbm(p,9,seed+3),fbm(p,9,seed+8))-.5)*.11;
  vec3 c=cells(q,count,seed);
  float gate=smoothstep(.5,.62,fbm(p,4,seed+13));
  return (1.-smoothstep(width*.35,width,c.y-c.x))*gate;
}
`;

/** R: three octaves of noise. G: one smooth octave. B: a net of light for caustics. A: cloud shapes. */
const NOISE = /* glsl */ `
void main(){
  float r=vn(v,32,1)*.53+vn(v,64,2)*.29+vn(v,128,3)*.18;
  float g=vn(v,64,4);
  vec2 bend=vec2(vn(v,12,20),vn(v,12,21))*.05;
  vec3 c=cells(fract(v+bend),14,5);
  float net=exp(-(c.y-c.x)*7.5);
  float a=0.,w=0.,k=1.;int n=6;
  for(int i=0;i<6;i++){a+=vn(v,n,30+i)*k;w+=k;k*=.52;n*=2;}
  gl_FragColor=vec4(r,g,net,a/w);
}`;

/** `field` returns height, tone and mask. Height is packed into two bytes for the second pass. */
interface Relief {
  field: string;
  /** Strength of the relief in the finished slopes. */
  bump: number;
}
const relief = (field: string, bump: number): Relief => ({
  field: /* glsl */ `
${field}
void main(){
  vec3 a=field(v);
  float h=clamp((a.x+2.)/5.,0.,1.)*255.;
  gl_FragColor=vec4(floor(h)/255.,fract(h),a.yz);
}`,
  bump,
});
/** Slope between neighbouring texels, tone and mask. */
const SLOPES = /* glsl */ `
uniform sampler2D map;uniform float bump;uniform int edge;
float height(ivec2 p){vec2 h=texelFetch(map,(p+edge)%edge,0).rg;return (h.r+h.g/255.)*5.;}
void main(){
  ivec2 p=ivec2(gl_FragCoord.xy);float h=height(p);
  vec2 slope=vec2(height(p+ivec2(1,0))-h,height(p+ivec2(0,1))-h);
  gl_FragColor=vec4(.5+slope*bump,texelFetch(map,p,0).ba);
}`;

// Bitumen with exposed aggregate. The mask is a net of hairline cracks.
const ASPHALT = relief(
  `vec3 field(vec2 p){
    vec3 c=cells(p,150,1),d=cells(p,74,9);
    float stone=(1.-smoothstep(.1,.62,c.x))*(.35+.65*c.z);
    float big=(1.-smoothstep(.12,.55,d.x))*step(.55,d.z);
    float wear=vn(p,7,3);
    float h=max(stone*(.35+.65*wear),big*.95);
    float crack=max(cracks(p,4,40,.035),cracks(p,11,60,.05)*.8);
    float tone=.3+.3*stone*c.z+.34*big*d.z+(vn(p,40,4)-.5)*.16+(wear-.5)*.16;
    return vec3(h-crack*1.3,tone,crack);
  }`,
  0.42
);
// Concrete pavers in running bond, 20 by 40 centimetres on a 3.2 metre tile. The mask is the joint.
const PAVERS = relief(
  `vec3 field(vec2 p){
    p=fract(p);
    float row=floor(p.y*16.);
    float u=p.x*8.+mod(row,2.)*.5,col=mod(floor(u),8.);
    vec2 f=vec2(fract(u)*.4,fract(p.y*16.)*.2);
    float edge=min(min(f.x,.4-f.x),min(f.y,.2-f.y));
    ivec2 id=ivec2(int(col),int(row));ivec2 n=ivec2(8,16);
    float tone=rnd(id,n,1),tilt=rnd(id,n,2)-.5,roll=rnd(id,n,3)-.5;
    float chip=smoothstep(.72,.8,vn(p,60,6))*(1.-smoothstep(.0,.03,edge));
    float joint=1.-smoothstep(.0035,.0085,edge-chip*.012);
    float grain=vn(p,210,4),pit=smoothstep(.74,.86,vn(p,150,5));
    float round_=smoothstep(.004,.018,edge);
    float h=(1.-joint)*(.75+.35*round_)+tilt*f.x*.9+roll*f.y*1.6+grain*.09-pit*.16;
    return vec3(h,.56+(tone-.5)*.2+(grain-.5)*.13+(vn(p,9,7)-.5)*.13-pit*.13-joint*.17,joint);
  }`,
  1.5
);
// Turf made of overlapping blades in the tone channel, dry soil with pebbles in the mask.
const TURF = relief(
  `float blades(vec2 p){
    float top=.24,order=-1.;
    for(int k=0;k<4;k++){
      int n=46+k*13;vec2 q=p*float(n);ivec2 i=ivec2(floor(q));
      for(int y=-2;y<=0;y++)for(int x=-1;x<=1;x++){
        ivec2 c=i+ivec2(x,y);ivec2 m=ivec2(n);
        float a=rnd(c,m,11+k),b=rnd(c,m,31+k),d=rnd(c,m,51+k);
        vec2 from=vec2(c)+vec2(a,b),to=from+vec2((d-.5)*1.7,.95+a*.9);
        vec2 s=to-from,r=q-from;float t=clamp(dot(r,s)/dot(s,s),0.,1.);
        float w=.17*(1.-t*.85),far=length(r-s*t);
        float rank=float(k)+b*.9+t*.3;
        if(far<w&&rank>order){order=rank;top=(.34+.5*d)*(.5+.62*t)*(1.-.35*far/w);}
      }
    }
    return top;
  }
  vec3 field(vec2 p){
    float t=blades(fract(p));
    vec3 c=cells(p,34,3);
    float pebble=(1.-smoothstep(.12,.34,c.x))*step(.72,c.z);
    float soil=.4+(fbm(p,46,5)-.5)*.5+(fbm(p,7,6)-.5)*.3+pebble*.34;
    return vec3(t,t,soil);
  }`,
  0.55
);
// Bricks of 27 by 9 centimetres on a 4.32 metre tile. The mask is mortar.
const BRICK = relief(
  `vec3 field(vec2 p){
    p=fract(p);
    float row=floor(p.y*48.);
    float u=p.x*16.+mod(row,2.)*.5,col=mod(floor(u),16.);
    vec2 f=vec2(fract(u)*.27,fract(p.y*48.)*.09);
    float edge=min(min(f.x,.27-f.x),min(f.y,.09-f.y))+(vn(p,120,8)-.5)*.004;
    ivec2 id=ivec2(int(col),int(row)),n=ivec2(16,48);
    float joint=1.-smoothstep(.004,.0085,edge);
    float grain=vn(p,230,2),pit=smoothstep(.7,.85,vn(p,170,3));
    float h=(1.-joint)*(.82+.3*rnd(id,n,4))+grain*.14-pit*.2+joint*grain*.1;
    return vec3(h,.5+(rnd(id,n,1)-.5)*.5+(grain-.5)*.14-pit*.12,joint);
  }`,
  1.1
);
// Trowelled plaster and cast concrete on a 4 metre tile. The mask is stains and hairline cracks.
const PLASTER = relief(
  `vec3 field(vec2 p){
    float wave=fbm(p,11,1),grain=vn(p,240,4);
    float pore=smoothstep(.76,.88,vn(p,130,5));
    float crack=cracks(p,4,70,.022);
    return vec3(wave*1.5+grain*.16-pore*.35-crack*.7,.5+(wave-.5)*.42+(grain-.5)*.14-pore*.13,
      clamp(crack+smoothstep(.52,.74,fbm(p,6,10))*.45,0.,1.));
  }`,
  0.8
);

export interface Detail {
  noise: T.Texture;
  asphalt: T.Texture;
  pavers: T.Texture;
  turf: T.Texture;
  brick: T.Texture;
  plaster: T.Texture;
}
const PATTERNS = { asphalt: ASPHALT, pavers: PAVERS, turf: TURF, brick: BRICK, plaster: PLASTER };
type Pattern = keyof typeof PATTERNS;
const recipe = (body: string, uniforms: Record<string, T.IUniform> = {}) =>
  new T.ShaderMaterial({
    uniforms,
    vertexShader: COVER,
    fragmentShader: LATTICE + body,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
/** The shaders of the patterns. They are kept for the next size: Windows takes a second to compile them. */
export class Recipes {
  readonly noise = recipe(NOISE);
  readonly slopes = recipe(SLOPES, { map: { value: null }, bump: { value: 1 }, edge: { value: 1 } });
  readonly fields = Object.fromEntries(Object.entries(PATTERNS).map(([name, p]) => [name, recipe(p.field)])) as Record<Pattern, T.ShaderMaterial>;
  get all() {
    return [this.noise, this.slopes, ...Object.values(this.fields)];
  }
  dispose() {
    for (const m of this.all) m.dispose();
  }
}

export class Baker {
  private quad = new T.Mesh(new T.PlaneGeometry(2, 2));
  private stage = new T.Scene();
  private camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private kept: T.WebGLRenderTarget[] = [];
  /** Empty until `finish` was called. */
  readonly maps: Detail;
  private job: (() => void) | null;
  constructor(
    private renderer: T.WebGLRenderer,
    /** Edge of the detail maps in texels. */
    private size: number,
    private anisotropy: number,
    recipes: Recipes
  ) {
    this.stage.add(this.quad);
    this.quad.frustumCulled = false;
    const names = Object.keys(PATTERNS) as Pattern[],
      { noise, slopes, fields } = recipes;
    const draft = new T.WebGLRenderTarget(size, size, {
        depthBuffer: false,
        minFilter: T.NearestFilter,
        magFilter: T.NearestFilter,
      }),
      sky = this.target(Math.min(512, size)),
      targets = names.map(() => this.target(size));
    this.maps = Object.fromEntries([['noise', sky.texture], ...names.map((name, i) => [name, targets[i].texture])]) as unknown as Detail;
    // Start every compiler now. Drivers work on them side by side, while the city is being built.
    const back = renderer.getRenderTarget();
    renderer.setRenderTarget(draft);
    for (const m of recipes.all) {
      this.quad.material = m;
      renderer.compile(this.stage, this.camera);
    }
    renderer.setRenderTarget(back);
    this.job = () => {
      this.paint(noise, sky);
      slopes.uniforms.edge.value = size;
      names.forEach((name, i) => {
        this.paint(fields[name], draft);
        slopes.uniforms.map.value = draft.texture;
        slopes.uniforms.bump.value = (PATTERNS[name].bump * size) / 512;
        this.paint(slopes, targets[i]);
      });
      draft.dispose();
    };
  }
  /** Paints the maps, once. Call it as late as possible. */
  finish() {
    this.job?.();
    this.job = null;
    return this;
  }
  private target(size: number) {
    const target = new T.WebGLRenderTarget(size, size, {
      depthBuffer: false,
      generateMipmaps: true,
      minFilter: T.LinearMipmapLinearFilter,
      magFilter: T.LinearFilter,
      wrapS: T.RepeatWrapping,
      wrapT: T.RepeatWrapping,
      anisotropy: this.anisotropy,
    });
    this.kept.push(target);
    return target;
  }
  private paint(material: T.ShaderMaterial, target: T.WebGLRenderTarget) {
    const back = this.renderer.getRenderTarget();
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.stage, this.camera);
    this.renderer.setRenderTarget(back);
  }
  dispose() {
    this.kept.forEach((t) => t.dispose());
    this.quad.geometry.dispose();
  }
}
