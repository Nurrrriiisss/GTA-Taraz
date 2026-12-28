import * as T from 'three';
import { LAND, landTexture, planTexture } from './land';
import { SHADOW_GLSL } from './shadows';

// Light and weather for every lit material in the game, cars and people included.
// The code is added once to the shared shader chunks, so no model has to opt in.
// Optional traits are defines on the material:
//   TZ_RIM    Fresnel rim light, strength
//   TZ_SSS    light scattered through leaves and grass, strength
//   TZ_SKIN   light scattered under the skin and folds in the cloth, needs the attribute "flesh"
//   TZ_CAR    dust on the sills and flakes in the paint
//   TZ_SWEPT  how much snow stays, for streets that traffic keeps clear
//   TZ_NEON   signs that are switched on after dark, strength
//   TZ_FLOOR  polished floors of the halls, how clearly they mirror
//   TZ_FAR    ground and houses beyond the shadow maps, shaded from the plan of the city

/** x night, y wet, z snow, w seconds. */
export const air = new T.Vector4(0, 0, 0, 0);
const dot = (r: number, g: number, b: number, a = 255) => {
  const t = new T.DataTexture(new Uint8Array([r, g, b, a]), 1, 1);
  t.needsUpdate = true;
  return t;
};
/** Stand-ins while a picture is not available, or while it is being drawn itself. */
export const BLACK = dot(0, 0, 0);
/** Depth 1 everywhere and compared like a shadow map: nothing is in shade. */
export const OPEN = new T.DepthTexture(1, 1, T.UnsignedIntType);
OPEN.compareFunction = T.LessEqualCompare;
OPEN.minFilter = OPEN.magFilter = T.LinearFilter;
// Without this three.js binds a colour texture in its place, and the graphics card refuses to draw.
OPEN.needsUpdate = true;

/** Most lamps that can shine at the same time without being light objects. */
export const BULBS = 8;
/** One set of uniforms, shared by reference with every material. */
export const airUniforms = {
  uAir: { value: air },
  uLampColor: { value: new T.Color(1, 0.55, 0.23).multiplyScalar(9) },
  uLandRect: { value: new T.Vector4(LAND.x, LAND.z, 1 / LAND.w, 1 / LAND.d) },
  uLand: { value: landTexture as T.Texture },
  uPlan: { value: planTexture as T.Texture },
  uNoise: { value: BLACK as T.Texture },
  /** Direction towards the key light, its colour times power, and the colour of the open sky. */
  uSun: { value: new T.Vector3(0, 1, 0) },
  uSunColor: { value: new T.Color(1, 1, 1) },
  uSkyColor: { value: new T.Color(0.5, 0.6, 0.8) },
  /** Sunlight left under the clouds around the camera, and where that map lies: corner and 1/side. */
  uCloudMap: { value: BLACK as T.Texture },
  uCloudRect: { value: new T.Vector3(0, 0, 1) },
  uMirror: { value: BLACK as T.Texture },
  /** xy one pixel of the picture, z strength on wet streets, w strength on polished floors. */
  uMirrorInfo: { value: new T.Vector4(1, 1, 0, 0) },
  uShadowHz: { value: BLACK as T.Texture },
  /** x soft shadows on, y depth range in metres, z side of the near map in metres, w far map on. */
  uShadowInfo: { value: new T.Vector4(0, 410, 96, 0) },
  uFarShadow: { value: OPEN as T.Texture },
  uFarMatrix: { value: new T.Matrix4() },
  uNearMatrix: { value: new T.Matrix4() },
  /**
   * Small lamps that need no light object, so they can come and go without a new shader: position
   * and reach in metres, colour times power, and how many of them are lit now. The ceiling lamps of
   * a hall come first, then fire, blasts and shots, see vfx/lamps.ts.
   */
  uBulb: { value: Array.from({ length: BULBS }, () => new T.Vector4()) },
  uBulbColor: { value: Array.from({ length: BULBS }, () => new T.Color(0, 0, 0)) },
  uBulbs: { value: 0 },
  /**
   * A room or a tunnel that keeps out the light of the open sky. First xyz of the middle and the
   * share of sky light left inside (1 is off), then half the size and the turn.
   */
  uShelter: { value: [new T.Vector4(0, 0, 0, 1), new T.Vector4(0, 0, 0, 0)] },
  /** A headlight beam in the fog: where it starts and its reach, its direction and the cosine of its edge. */
  uBeam: { value: new T.Vector4() },
  uBeamDir: { value: new T.Vector4(0, 0, 1, 0.95) },
  uBeamColor: { value: new T.Color(0, 0, 0) },
  /** The baked relief maps: slope, tone and mask. */
  tzBrick: { value: BLACK as T.Texture },
  tzPlaster: { value: BLACK as T.Texture },
};
type Shader = { uniforms: Record<string, T.IUniform> };
/** Call first in every onBeforeCompile of our own. Plain materials get it by themselves. */
export const withAir = (shader: Shader) => void Object.assign(shader.uniforms, airUniforms);

/** Cloud shapes in the plane of the clouds. The sky draws them, the ground is shaded by them. */
export const CLOUDS = /* glsl */ `
#define CLOUD_LOW .515
#define CLOUD_HIGH .68
float tzCloudShape(sampler2D noise,vec2 q,float time,float lod){
  vec2 wind=vec2(time*.0011,time*.0005);
  return textureLod(noise,q*.055+wind,lod).a*.66+textureLod(noise,q*.19-wind*1.6,lod).a*.25+textureLod(noise,q*.61+wind*2.,lod).a*.09;
}`;
export const NOISE = /* glsl */ `
float tzHash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
/** One smooth octave with cells of size one, and three octaves of it. Both read the baked noise. */
float tzNoise(vec2 p){return texture2D(uNoise,p/64.).g;}
float tzFbm(vec2 p){return texture2D(uNoise,p/32.).r;}`;

export const PARS = /* glsl */ `
#ifndef TARAZ_AIR
#define TARAZ_AIR
uniform vec4 uAir;uniform vec3 uLampColor;uniform vec4 uLandRect;uniform sampler2D uLand;uniform sampler2D uPlan;
uniform sampler2D uNoise;uniform vec3 uSun;uniform vec3 uSunColor;uniform vec3 uSkyColor;uniform sampler2D uCloudMap;uniform vec3 uCloudRect;
uniform sampler2D uMirror;uniform vec4 uMirrorInfo;uniform vec4 uBulb[${BULBS}];uniform vec3 uBulbColor[${BULBS}];uniform float uBulbs;uniform vec4 uShelter[2];
${NOISE}
/** World position and normal of this pixel, for code outside main(). */
vec3 tzW=vec3(0.);vec3 tzN=vec3(0.,1.,0.);
/** Standing water and polish of this pixel. */
float tzPuddle=0.;float tzDamp=0.;float tzPolish=0.;
vec4 tzLand(vec2 p){return texture2D(uLand,(p-uLandRect.xy)*uLandRect.zw);}
float tzIgn(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
/** Sunlight left under the clouds that drift overhead. */
float tzCloudLight(vec3 w){return textureLod(uCloudMap,(w.xz-uCloudRect.xy)*uCloudRect.z,0.).r;}
/** Tilt a normal by the slopes of a relief laid out in uv. No tangents needed. */
vec3 tzRelief(vec3 n,vec3 pos,vec2 uv,vec2 slope){
  vec3 q0=dFdx(pos),q1=dFdy(pos),a=cross(q1,n),b=cross(n,q0);vec2 s0=dFdx(uv),s1=dFdy(uv);
  vec3 t=a*s0.x+b*s1.x,u=a*s0.y+b*s1.y;
  float most=max(dot(t,t),dot(u,u));
  return most<=0.?n:normalize(n-(t*slope.x+u*slope.y)*inversesqrt(most)*(gl_FrontFacing?1.:-1.));
}
/** The same for a height in metres that is computed on the spot. */
vec3 tzBump(vec3 n,vec3 pos,float h){
  vec3 q0=dFdx(pos),q1=dFdy(pos),a=cross(q1,n),b=cross(n,q0);
  float det=dot(q0,a);
  return normalize(abs(det)*n-sign(det)*(dFdx(h)*a+dFdy(h)*b));
}
/** The mirrored city. Rougher surfaces read a blurred copy, stretched towards the viewer. */
vec3 tzMirror(vec2 wobble,float blur){
  vec2 uv=gl_FragCoord.xy*uMirrorInfo.xy;uv=vec2(1.-uv.x,uv.y)+wobble;
  vec3 c=textureLod(uMirror,uv,blur*4.5).rgb;
  if(blur>.05){
    c+=textureLod(uMirror,uv+vec2(0.,.035*blur),blur*5.).rgb+textureLod(uMirror,uv-vec2(0.,.035*blur),blur*5.).rgb;
    c+=textureLod(uMirror,uv+vec2(0.,.09*blur),blur*5.5).rgb+textureLod(uMirror,uv-vec2(0.,.09*blur),blur*5.5).rgb;
    c*=.2;
  }
  return c;
}
#endif
`;
// viewMatrix is a rotation and a shift, so multiplying from the left undoes the rotation.
const SURFACE = /* glsl */ `
vec3 tzWorld=(vec4(-vViewPosition,0.)*viewMatrix).xyz+cameraPosition;
vec3 tzUpView=viewMatrix[1].xyz;
float tzUp=dot(normal,tzUpView);
tzW=tzWorld;tzN=(vec4(normal,0.)*viewMatrix).xyz;
#ifdef TZ_NEON
  totalEmissiveRadiance*=mix(.55,float(TZ_NEON),uAir.x);
#endif
#if defined( TZ_FLOOR ) && defined( STANDARD )
  if(tzUp>.9&&tzWorld.y<.2){
    float worn=tzFbm(tzWorld.xz*.45);
    tzPolish=float(TZ_FLOOR)*(1.-.5*smoothstep(.45,.7,worn));
    roughnessFactor=mix(.16,.42,worn);
  }
#endif
#ifdef TZ_SKIN
{
  // Folds and weave for cloth, pores and a little oil for skin.
  float close=1.-smoothstep(4.,11.,length(vViewPosition));
  if(close>0.){
    vec2 at=vPart.xy*vec2(1.,.8)+vPart.z*vec2(.7,.4);
    float fold=tzFbm(at*13.)*.011,weave=(tzNoise(at*420.)-.5)*.0007;
    normal=tzBump(normal,-vViewPosition,(fold+weave)*close*(1.-vFlesh*.93));
  }
  roughnessFactor=mix(roughnessFactor,.46+.16*tzNoise(vPart.xy*90.),vFlesh);
}
#endif
#ifdef TZ_CAR
{
  float dust=(1.-smoothstep(.1,.85,vPart.y))*(.35+.65*tzFbm(vPart.zy*3.+vPart.x))*float(TZ_CAR);
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.33,.26,.18),dust*.5);
  roughnessFactor=mix(roughnessFactor,.85,dust*.8)+(tzFbm(vPart.xz*2.3)-.5)*.1*min(1.,float(TZ_CAR));
  metalnessFactor*=1.-dust*.7;
}
#endif
{
  float flatness=smoothstep(.5,.95,tzUp);
  diffuseColor.rgb*=mix(mix(.8,1.,smoothstep(-.05,1.3,tzWorld.y)),1.,smoothstep(.2,.7,abs(tzUp)));
  if(uAir.y>.01){
    float low=1.-smoothstep(.1,.5,tzWorld.y);
    tzDamp=flatness*uAir.y*low;
    tzPuddle=tzDamp*smoothstep(.47,.6,tzFbm(tzWorld.xz*.21));
    diffuseColor.rgb*=1.-uAir.y*(.2+.24*flatness)-.2*tzPuddle;
    #ifdef STANDARD
      roughnessFactor=mix(roughnessFactor,min(roughnessFactor,.42),uAir.y*(.3+.6*flatness));
      roughnessFactor=mix(roughnessFactor,.05,tzPuddle);
    #endif
    // Rings where drops fall into standing water.
    vec2 cell=tzWorld.xz*2.6,id=floor(cell),at=fract(cell)-.5;
    float age=fract(uAir.w*1.3+tzHash(id)*7.),reach=length(at-(vec2(tzHash(id+3.),tzHash(id+9.))-.5)*.4);
    float ring=sin((reach-age*.42)*52.)*exp(-abs(reach-age*.42)*24.)*(1.-age)*tzPuddle*uAir.y;
    vec3 drop=(viewMatrix*vec4(normalize(at+.001)*ring*.4,0.,0.).xzyw).xyz;
    normal=normalize(mix(normal,tzUpView,tzPuddle*.94)+drop*(1.-smoothstep(12.,34.,length(vViewPosition))));
  }
  if(uAir.z>.01){
    float drift=smoothstep(.62-uAir.z*.62,.95-uAir.z*.5,tzUp*.72+tzFbm(tzWorld.xz*.35)*.42)*step(.3,tzUp);
    // Traffic keeps the streets dark, so a driver can always read the road.
    #ifdef TZ_SWEPT
      drift*=TZ_SWEPT+.25*smoothstep(.45,.7,tzFbm(tzWorld.xz*.5));
    #endif
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.78,.84,.94),drift*uAir.z*.9);
    #ifdef STANDARD
      roughnessFactor=mix(roughnessFactor,.82,drift*uAir.z);
      metalnessFactor*=1.-drift*uAir.z;
    #endif
  }
}
`;
const LAMPS = /* glsl */ `
#if defined( RE_IndirectDiffuse )
  if(uShelter[0].w<1.){
    vec3 q=tzWorld-uShelter[0].xyz;float c=cos(uShelter[1].w),s=sin(uShelter[1].w);
    q.xz=vec2(q.x*c-q.z*s,q.x*s+q.z*c);
    if(all(lessThan(abs(q),uShelter[1].xyz))){
      irradiance*=uShelter[0].w;
      #if defined( STANDARD ) && defined( USE_ENVMAP )
        iblIrradiance*=uShelter[0].w;radiance*=uShelter[0].w;
      #endif
    }
  }
  if(uAir.x>.01){
    float pool=tzLand(tzWorld.xz).b;
    irradiance+=uLampColor*pool*pool*uAir.x*(.38+.62*max(0.,tzUp))*exp(-max(0.,tzWorld.y-.6)*.2);
  }
  for(int i=0;i<${BULBS};i++){
    if(float(i)>=uBulbs)break;
    vec3 to=uBulb[i].xyz-tzWorld;float d2=dot(to,to),r2=uBulb[i].w*uBulb[i].w;
    if(d2<r2){
      float fade=1.-d2/r2;
      irradiance+=uBulbColor[i]*fade*fade/(.04+d2)*(.16+.84*saturate(dot(tzN,to*inversesqrt(d2+1e-5))));
    }
  }
#endif
`;
// Runs after all light has been added up.
const FINISH = /* glsl */ `
#ifdef TZ_RIM
{
  // Fresnel rim: the sky behind a figure wraps around its outline, stronger against the sun.
  float facing=saturate(dot(geometryNormal,geometryViewDir));
  float edge=pow(1.-facing,3.4);
  #ifdef TZ_SKIN
    edge*=1.-.55*vFlesh;
  #endif
  float behind=.5+.5*dot(-geometryViewDir,(viewMatrix*vec4(uSun,0.)).xyz);
  vec3 rim=uSkyColor*(.5+.5*tzUp)*.9+uSunColor*behind*behind*.3;
  reflectedLight.indirectDiffuse+=rim*edge*float(TZ_RIM)*(diffuseColor.rgb*.7+.1);
}
#endif
#if defined( STANDARD ) && defined( RE_IndirectSpecular )
{
  // Water on the street and polished stone show the city upside down.
  float gloss=max(tzDamp*uMirrorInfo.z,tzPolish*uMirrorInfo.w);
  if(gloss>.01){
    float still=max(tzPuddle*uMirrorInfo.z,tzPolish*uMirrorInfo.w);
    float facing=saturate(dot(tzUpView,geometryViewDir));
    float fresnel=.03+.97*pow(1.-facing,5.);
    vec2 wobble=(geometryNormal-tzUpView*dot(geometryNormal,tzUpView)).xy*.05;
    vec3 seen=tzMirror(wobble,mix(.85,.0,still));
    reflectedLight.indirectSpecular=mix(reflectedLight.indirectSpecular,seen*max(fresnel,.05+.07*tzPolish),gloss*mix(.65,1.,still));
  }
}
#endif
`;
// Foliage: light from behind shines through the leaf in its own warm colour.
const LEAF_LIGHT = /* glsl */ `
#ifdef TZ_SSS
void RE_Direct_Leaf(const in IncidentLight l,const in vec3 p,const in vec3 n,const in vec3 v,const in vec3 cn,const in LambertMaterial m,inout ReflectedLight r){
  RE_Direct_Lambert(l,p,n,v,cn,m,r);
  float through=pow(saturate(dot(v,-normalize(l.direction+n*.3))),4.);
  float wrap=saturate((dot(-n,l.direction)+.4)/1.4);
  r.directDiffuse+=l.color*BRDF_Lambert(m.diffuseColor)*vec3(1.15,1.08,.46)*(through*1.5+wrap*.26)*float(TZ_SSS);
}
#undef RE_Direct
#define RE_Direct RE_Direct_Leaf
#endif
`;
// Skin: light bleeds past the edge of the shade in red, and glows through ears and fingers.
const SKIN_LIGHT = /* glsl */ `
#ifdef TZ_SKIN
varying float vFlesh;
#endif
#if defined( TZ_SKIN ) || defined( TZ_CAR )
varying vec3 vPart;
#endif
#ifdef TZ_SKIN
void RE_Direct_Skin(const in IncidentLight l,const in vec3 p,const in vec3 n,const in vec3 v,const in vec3 cn,const in PhysicalMaterial m,inout ReflectedLight r){
  RE_Direct_Physical(l,p,n,v,cn,m,r);
  float ndl=dot(n,l.direction);
  float bleed=saturate((ndl+.45)/1.45)-saturate(ndl);
  float through=pow(saturate(dot(v,-l.direction)),5.)*pow(1.-saturate(dot(n,v)),1.5);
  r.directDiffuse+=l.color*BRDF_Lambert(m.diffuseColor)*(vec3(1.,.42,.27)*bleed*.6+vec3(1.,.34,.18)*through*.8)*vFlesh;
}
#undef RE_Direct
#define RE_Direct RE_Direct_Skin
#endif
`;

let installed = false;
/** Call before the first material compiles. Safe to call again. */
/**
 * How a shader compares a depth with a shadow map: `tzDepth(map, vec3)`. The maps have one level only, so every way gives
 * the same answer. But Direct3D cannot skip samples that are asked for by level: it takes all of them for every pixel, needed
 * or not. With fixed gradients it can. Other systems skip either way, and some of them are slow with gradients.
 * A directive needs a line of its own, whatever stands before it.
 */
export const depthRead = () => `\n#define tzDepth(map,c) ${platform.direct3d ? 'textureGrad(map,c,vec2(0.),vec2(0.))' : 'textureLod(map,c,0.)'}\n`;
/** Known before the first shader is written. */
export const platform = { direct3d: false };

export function installAtmosphere() {
  if (installed) return;
  installed = true;
  const chunk = T.ShaderChunk as Record<string, string>;
  chunk.lights_pars_begin = PARS + chunk.lights_pars_begin;
  chunk.emissivemap_fragment += SURFACE;
  chunk.lights_fragment_end = LAMPS + chunk.lights_fragment_end + FINISH;
  chunk.lights_lambert_pars_fragment += LEAF_LIGHT;
  chunk.lights_physical_pars_fragment += SKIN_LIGHT;
  chunk.uv_pars_vertex += '\n#ifdef TZ_SKIN\nattribute float flesh;varying float vFlesh;\n#endif\n#if defined( TZ_SKIN ) || defined( TZ_CAR )\nvarying vec3 vPart;\n#endif\n';
  chunk.uv_vertex += '\n#ifdef TZ_SKIN\nvFlesh=flesh;\n#endif\n#if defined( TZ_SKIN ) || defined( TZ_CAR )\nvPart=position;\n#endif\n';
  // The plain filter stays available under another name. Ours chooses between the two.
  chunk.shadowmap_pars_fragment =
    depthRead() +
    chunk.shadowmap_pars_fragment
      .replace('float getShadow( sampler2DShadow shadowMap,', 'float getShadowPlain( sampler2DShadow shadowMap,')
      .replaceAll('texture( shadowMap, vec3(', 'tzDepth( shadowMap, vec3(') +
    SHADOW_GLSL;
  T.Material.prototype.onBeforeCompile = function (shader) {
    withAir(shader);
  };
}
