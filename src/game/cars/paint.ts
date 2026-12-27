import * as T from 'three';
import { withAir } from '../render/atmosphere';
import { SPAN } from './dense';
import { JOINT, JOINTS } from './kit';
import { PART } from '../damage/anatomy';

// One material for everything on a vehicle. The kind of surface comes with every vertex; what differs
// from car to car (colour, lamps, wheels, open doors, missing parts, cracks) lies in a table with one
// row per car. So all cars can be drawn in one go, and a dented one is no special case.

/** Columns of the table. */
export const TEXELS = 16;
export const FLAG = {
  bike: 1,
  /** The panes are drawn apart, because somebody looks through them. */
  clear: 2,
  flash: 4,
  /** Wheels, panes and stance have to be looked up as well. */
  hurt: 8,
  /** A part that has come off. */
  loose: 16,
  /** From here on: lamps that are broken, front right, front left, rear right, rear left. */
  blind: 32,
} as const;

const VERTEX = /* glsl */ `
#define CAR_SPAN ${SPAN.toFixed(1)}
attribute vec4 kit;
uniform highp sampler2D uCars;uniform highp sampler2D uHinges;
#ifdef USE_BATCHING
int carRow(){return int(getIndirectIndex(gl_DrawID));}
#else
uniform int uCarRow;
int carRow(){return uCarRow;}
#endif
vec4 carCell(int row,int k){return texelFetch(uCars,ivec2(k,row),0);}
vec3 carX(vec3 v,float a){float c=cos(a),s=sin(a);return vec3(v.x,v.y*c-v.z*s,v.y*s+v.z*c);}
vec3 carY(vec3 v,float a){float c=cos(a),s=sin(a);return vec3(v.x*c+v.z*s,v.y,v.z*c-v.x*s);}
vec3 carZ(vec3 v,float a){float c=cos(a),s=sin(a);return vec3(v.x*c-v.y*s,v.x*s+v.y*c,v.z);}
/** Moves a vertex to where its part is now. */
void carPose(inout vec3 p,inout vec3 n){
  int row=carRow(),part=int(kit.y+.5);
  vec4 go=carCell(row,2),mask=carCell(row,5);
  int flags=int(go.w+.5);
  if((flags&${FLAG.loose})!=0)return;
  if(((int(mask.z+.5)>>part)&1)==1||((flags&${FLAG.clear})!=0&&int(kit.x+.5)==2&&CAR_SOLID)){p=vec3(0.);return;}
  vec4 lean=carCell(row,3),h=texelFetch(uHinges,ivec2(part,int(lean.w+.5)),0);
  bool hurt=(flags&${FLAG.hurt})!=0,bike=(flags&${FLAG.bike})!=0;
  if(part>=${PART.wheelFL}&&part<=${PART.wheelRR}){
    int w=part-${PART.wheelFL};
    bool front=(w&1)==0;
    float spin=front?go.x:go.y,turn=front?-go.z:0.,tilt=0.;
    vec3 c=h.xyz;
    if(hurt){
      turn+=carCell(row,6)[w];tilt=carCell(row,7)[w];
      c+=vec3(carCell(row,9)[w],-carCell(row,8)[w],carCell(row,10)[w]);
    }
    p=c+carY(carZ(carX(p-h.xyz,spin),tilt),turn);
    n=carY(carZ(carX(n,spin),tilt),turn);
    // A tyre without air stands on its rim and bulges out.
    if(hurt&&p.y<.004){p.x+=sign(p.x)*(.004-p.y)*.5;p.y=.004;}
    if(!bike)return;
  }else if(part==${PART.doorR}||part==${PART.doorL}){
    vec4 k=carCell(row,4);
    float a=part==${PART.doorR}?k.x*1.12:-k.y*1.12;
    p=h.xyz+carY(p-h.xyz,a);n=carY(n,a);
  }else if(part==${PART.hood}||part==${PART.trunk}){
    vec4 k=carCell(row,4);
    float a=part==${PART.hood}?-k.z:k.w;
    p=h.xyz+carX(p-h.xyz,a);n=carX(n,a);
  }else if(part==${PART.bumperF}||part==${PART.bumperR}){
    float a=part==${PART.bumperF}?mask.x:mask.y,s=a<0.?-1.:1.;
    vec3 c=vec3(h.x*s,h.yz);
    p=c+carZ(p-c,a);n=carZ(n,a);
    p.z+=sign(h.z)*min(.07,abs(a)*.3);
  }else if(part==${JOINT.busDoorA}||part==${JOINT.busDoorB}){
    float k=carCell(row,4).x;
    p+=vec3(-.07*min(1.,k*4.),0.,(part==${JOINT.busDoorB}?.53:-.53)*k);
  }else if(part==${JOINT.wheel}){
    vec3 q=carZ(carX(p-h.xyz,-h.w),go.z*CAR_TURNS);
    p=h.xyz+carX(q,h.w);n=carX(carZ(carX(n,-h.w),go.z*CAR_TURNS),h.w);
    if(hurt)p+=carCell(row,11).xyz;
  }else if(part==${JOINT.driver}&&hurt)p+=carCell(row,11).xyz;
  p=carX(carZ(p,lean.x),lean.y);n=carX(carZ(n,lean.x),lean.y);
  p.y+=lean.z;
}
`;
const VERTEX_LOOK = /* glsl */ `
attribute vec4 hue;attribute vec2 spot;attribute vec4 wear;
flat varying ivec4 vCar;varying vec3 vHue;varying vec4 vMat;varying vec3 vGlow;varying vec2 vSpot;varying vec3 vWear;varying float vDust;varying float vRim;varying float vSoot;varying float vFlash;
const vec4 CAR_KINDS[9]=vec4[9](vec4(.285,.34,1.,1.),vec4(.44,.24,0.,1.),vec4(.07,.15,0.,1.15),vec4(1.,0.,0.,1.),vec4(1.,0.,0.,1.),vec4(1.,0.,0.,1.),vec4(1.,0.,0.,1.),vec4(1.,0.,0.,0.),vec4(.86,0.,0.,1.));
void carLook(){
  int row=carRow(),kind=int(kit.x+.5),part=int(kit.y+.5),pane=int(kit.z+.5);
  vec4 tint=carCell(row,0),lamp=carCell(row,1);
  int flags=int(carCell(row,2).w+.5);
  bool hurt=(flags&${FLAG.hurt})!=0;
  vCar=ivec4(kind,part,pane,row);
  if(hurt&&pane>0&&((int(carCell(row,5).w+.5)>>(pane-${24}))&1)==1)vCar.z=-pane;
  if(!hurt)vCar.w=-1;
  vMat=CAR_KINDS[kind];vHue=hue.rgb*hue.rgb*1.6;vPart=position*CAR_SPAN;vGlow=vec3(0.);vSpot=spot;vWear=wear.xyz;vSoot=tint.a;
  vDust=kind==0?1.:0.;vRim=kind==0?.55:0.;vFlash=kind==0&&(flags&${FLAG.flash})!=0?.05:0.;
  if(kind==0)vHue*=tint.rgb;
  else if(kind>=3&&kind<=6){
    float power=kind==3?lamp.x:kind==4?lamp.y:kind==5?lamp.z:lamp.w;
    int which=part-${PART.lampFR};
    vHue*=kind==4?.64:.88;
    if(which>=0&&which<4&&(flags&(${FLAG.blind}<<which))!=0){power=0.;vHue*=.2;}
    vGlow=hue.rgb*hue.rgb*1.6*power*(1.-tint.a);
  }
}
`;
const FRAGMENT = /* glsl */ `
flat varying ivec4 vCar;varying vec3 vHue;varying vec4 vMat;varying vec3 vGlow;varying vec2 vSpot;varying vec3 vWear;varying float vDust;varying float vRim;varying float vSoot;varying float vFlash;
uniform highp sampler2D uCars;uniform sampler2D uSigns;
float carCoat=1.;vec3 carSign=vec3(0.);float carIsSign=0.;
`;
/** The baked noise, read without looking at the neighbouring pixels: these lines stand behind conditions. */
const GRAIN = /* glsl */ `
float carNoise(vec2 p,float l){return textureLod(uNoise,p/64.,l).g;}
float carFbm(vec2 p,float l){return textureLod(uNoise,p/32.,l).r;}
`;
/** After the colour is known, before light falls on it. */
const SURFACE = /* glsl */ `
float carFar=length(vViewPosition),carLod=clamp(log2(carFar*.16),0.,5.);
diffuseColor.rgb=vHue;
float carRough=vMat.x,carMetal=vMat.y;
carCoat=vMat.z;
if(vCar.x==7){carIsSign=1.;carSign=texture2D(uSigns,vSpot).rgb;diffuseColor.rgb=vec3(0.);}
if(vCar.x==2&&vCar.w>=0){
  if(vCar.z<0){
    // The pane is gone. Some teeth of glass still stick in the rubber.
    float rim=min(min(vSpot.x,1.-vSpot.x),min(vSpot.y,1.-vSpot.y)*.7),tooth=abs(fract((vSpot.x+vSpot.y)*9.+carNoise(vSpot*40.,carLod))-.5)*.16+carNoise(vSpot*23.+7.,carLod)*.05-.03;
    if(rim>tooth)discard;
    diffuseColor.rgb=vec3(.3,.36,.36);
  }else{
    float white=0.;
    for(int i=0;i<4;i++){
      vec4 c=texelFetch(uCars,ivec2(12+i,vCar.w),0);
      if(int(c.w)!=vCar.z)continue;
      float reach=fract(c.w)*2.;
      vec3 q=vPart-c.xyz;
      vec2 at=vCar.z>25?vec2(q.z,q.y):vec2(q.x,length(q.yz)*sign(q.y));
      float r=length(at),fine=carFar*.0013+.0012,seed=fract(c.x*7.3+c.y*3.7);
      if(r>reach)continue;
      // A web: rays that run out from the blow, each to a length of its own, and straight threads between them.
      float n=17.+floor(seed*8.),turn=(atan(at.y,at.x)*.15915+.5)*n+carNoise(vec2(r*2.6,seed*40.),0.)*1.1,ray=floor(turn+.5),part=turn-ray;
      float long_=(carNoise(vec2(ray*3.1,seed*20.),0.)*.95+.22)*reach;
      white=max(white,(1.-smoothstep(.0012,.0012+fine,abs(part)/n*6.2832*r))*step(r,long_)*.9);
      float web=r*cos((fract(turn)-.5)/n*6.2832)/reach*6.+carNoise(vec2(floor(turn)*4.7,seed*50.),0.)*.7,ring=floor(web+.5);
      white=max(white,(1.-smoothstep(.001,.001+fine,abs(web-ring)*reach/6.))*step(ring*.11+.12,carNoise(vec2(floor(turn)*5.7,ring*9.3+seed*30.),0.))*.75);
      // Where it was struck the glass is dust.
      white=max(white,(1.-smoothstep(.0,.07+reach*.05,r))*.9);
      white=max(white,(1.-r/reach)*.12);
    }
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.62,.68,.7),white);
    diffuseColor.a=max(diffuseColor.a,white*.95);
    carRough=mix(carRough,.7,white);
  }
}
if(vWear.x+vWear.y+vWear.z>.004&&vCar.x!=2){
  // Scratches run level along the body. Where it was pressed hard the paint has chipped off in small
  // flakes down to the primer, and where it has slid along there is bare metal.
  float along_=vPart.x+vPart.z,line=carNoise(vec2(along_*5.,vPart.y*190.),carLod),slant=carNoise(vec2(along_*21.+vPart.y*34.,vPart.y*88.-along_*17.),carLod);
  float flake=carFbm(vec2(along_*19.,vPart.y*23.+vPart.x*7.),carLod),rough_=carFbm(vec2(along_*3.1,vPart.y*4.+vPart.x),carLod);
  float cut=smoothstep(.0,.13,vWear.x*.62+max(line,slant)*.55-.9),chip=smoothstep(.0,.07,vWear.x*(.3+.4*rough_)+flake*.6-.79);
  float bare=smoothstep(.0,.22,vWear.y*.8+line*.5+rough_*.35-.98);
  if(vCar.x==0){
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.29,.285,.28)*(.75+.5*line),max(cut*.8,chip));
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.5,.51,.52)*(.7+.5*line),bare);
    float lost=max(max(cut,chip),bare);
    carRough=mix(mix(carRough,.66,max(cut,chip)),.34,bare);carMetal=mix(carMetal*(1.-max(cut,chip)*.7),.85,bare);
    carCoat*=1.-lost;
    // Crushed paint is dull and dusty all over.
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.3,.28,.25),vWear.x*.16*(1.-lost));carRough=mix(carRough,.6,vWear.x*.4*(1.-lost));carCoat*=1.-.55*vWear.x;
  }else diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.36,.36,.37)*(.7+.6*line),max(max(cut,chip),bare)*.6);
  diffuseColor.rgb*=1.-.4*vWear.z*(1.-bare*.5);
}
if(vSoot>0.){
  float ash=carFbm(vPart.xz*2.1+vPart.y*1.7,carLod);
  diffuseColor.rgb=mix(diffuseColor.rgb*.25,mix(vec3(.012),vec3(.16,.13,.115),smoothstep(.45,.75,ash)),vSoot);
  carSign*=1.-vSoot;carRough=mix(carRough,.93,vSoot);carMetal*=1.-.75*vSoot;carCoat*=1.-vSoot;
}
`;
const REPLACE: [string, string][] = [
  ['#include <lights_pars_begin>', '#include <lights_pars_begin>\n' + GRAIN],
  ['#include <color_fragment>', SURFACE],
  ['#include <roughnessmap_fragment>', 'float roughnessFactor=carRough;'],
  ['#include <metalnessmap_fragment>', 'float metalnessFactor=carMetal;'],
  ['#include <emissivemap_fragment>', 'totalEmissiveRadiance+=vGlow+vec3(vFlash);\n#include <emissivemap_fragment>'],
];

export interface CarUniforms {
  uCars: { value: T.DataTexture };
  uHinges: { value: T.DataTexture };
  uSigns: { value: T.Texture | null };
}
const turns = (n: number) => n.toFixed(3);

/** `clear` is the material of panes that somebody looks through. */
export function carMaterial(u: CarUniforms, wheelTurns: number, clear = false) {
  const m = new T.MeshPhysicalMaterial({ metalness: 0.34, roughness: 0.285, clearcoat: 0.48, clearcoatRoughness: 0.12, side: T.DoubleSide });
  // Dust on the sills, uneven polish and a rim of sky light for the paint: render/atmosphere.ts
  m.defines = { ...m.defines, TZ_CAR: 'vDust', TZ_RIM: 'vRim', CAR_SOLID: clear ? 'false' : 'true', CAR_TURNS: turns(wheelTurns) };
  if (clear) Object.assign(m, { transparent: true, opacity: 0.4, depthWrite: false });
  const row = { value: 0 };
  m.onBeforeCompile = (shader) => {
    withAir(shader);
    Object.assign(shader.uniforms, u, { uCarRow: row });
    shader.vertexShader = shader.vertexShader
      .replace('#include <uv_pars_vertex>', '#include <uv_pars_vertex>\n' + VERTEX + VERTEX_LOOK)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvec3 carAt=position*CAR_SPAN;carPose(carAt,objectNormal);carLook();')
      .replace('#include <begin_vertex>', 'vec3 transformed=carAt;');
    let f = shader.fragmentShader.replace('#include <common>', '#include <common>\n' + FRAGMENT);
    for (const [a, b] of REPLACE) f = f.replace(a, b);
    // Glass mirrors a little more than the rest, and only the paint has a clear coat.
    f = f
      .replace('#include <envmap_physical_pars_fragment>', T.ShaderChunk.envmap_physical_pars_fragment.replaceAll('* envMapIntensity', '* envMapIntensity * vMat.w'))
      .replace('#include <lights_physical_fragment>', T.ShaderChunk.lights_physical_fragment.replace('material.clearcoat = clearcoat;', 'material.clearcoat = clearcoat * carCoat;'))
      .replace('#include <opaque_fragment>', 'if(carIsSign>.5)outgoingLight=carSign;\n#include <opaque_fragment>');
    shader.fragmentShader = f;
  };
  m.customProgramCacheKey = () => 'car' + (clear ? '-clear' : '');
  return Object.assign(m, { row });
}
/** Draws the same shapes into the shadow maps. */
export function carShadow(u: CarUniforms, wheelTurns: number) {
  const m = new T.MeshDepthMaterial();
  m.defines = { CAR_SOLID: 'false', CAR_TURNS: turns(wheelTurns) };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace('#include <uv_pars_vertex>', '#include <uv_pars_vertex>\n' + VERTEX)
      .replace('#include <begin_vertex>', 'vec3 transformed=position*CAR_SPAN,carN=vec3(0.,1.,0.);carPose(transformed,carN);');
  };
  m.customProgramCacheKey = () => 'car-shadow';
  return m;
}
export const hingeTable = (rows: number) => {
  const t = new T.DataTexture(new Float32Array(JOINTS * rows * 4), JOINTS, rows, T.RGBAFormat, T.FloatType);
  t.needsUpdate = true;
  return t;
};
