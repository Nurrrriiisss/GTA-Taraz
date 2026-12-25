import * as T from 'three';
import { LAND, landTexture } from './land';

// Weather, street lamps and grime for every lit material in the game, cars and people included.
// The code is added once to the shared shader chunks, so no model has to opt in.
// Cloning a material normally copies its uniforms. These return themselves and stay shared.
const share = <V extends { clone(): unknown }>(value: V): V => {
  value.clone = () => value;
  return value;
};
/** x night, y wet, z snow, w seconds. */
export const air = share(new T.Vector4(0, 0, 0, 0));
const lamp = share(new T.Color(1, 0.55, 0.23).multiplyScalar(9));
const rect = share(new T.Vector4(LAND.x, LAND.z, 1 / LAND.w, 1 / LAND.d));
export const airUniforms = {
  uAir: { value: air },
  uLampColor: { value: lamp },
  uLandRect: { value: rect },
  uLand: { value: landTexture as T.Texture },
};

export const NOISE = /* glsl */ `
float tzHash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float tzNoise(vec2 p){
  vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(tzHash(i),tzHash(i+vec2(1,0)),f.x),mix(tzHash(i+vec2(0,1)),tzHash(i+vec2(1,1)),f.x),f.y);
}
float tzFbm(vec2 p){return tzNoise(p)*.53+tzNoise(p*2.13+7.1)*.29+tzNoise(p*4.41+3.7)*.18;}`;

const PARS = /* glsl */ `
#ifndef TARAZ_AIR
#define TARAZ_AIR
uniform vec4 uAir;uniform vec3 uLampColor;uniform vec4 uLandRect;uniform sampler2D uLand;
${NOISE}
vec4 tzLand(vec2 p){return texture2D(uLand,(p-uLandRect.xy)*uLandRect.zw);}
#endif
`;
// viewMatrix is a rotation and a shift, so multiplying from the left undoes the rotation.
const SURFACE = /* glsl */ `
vec3 tzWorld=(vec4(-vViewPosition,0.)*viewMatrix).xyz+cameraPosition;
vec3 tzUpView=viewMatrix[1].xyz;
float tzUp=dot(normal,tzUpView);
{
  float flatness=smoothstep(.5,.95,tzUp);
  diffuseColor.rgb*=mix(mix(.8,1.,smoothstep(-.05,1.3,tzWorld.y)),1.,smoothstep(.2,.7,abs(tzUp)));
  if(uAir.y>.01){
    float low=1.-smoothstep(.1,.5,tzWorld.y);
    float puddle=flatness*low*smoothstep(.46,.6,tzFbm(tzWorld.xz*.21))*uAir.y;
    diffuseColor.rgb*=1.-uAir.y*(.2+.24*flatness)-.2*puddle;
    #ifdef STANDARD
      roughnessFactor=mix(roughnessFactor,min(roughnessFactor,.42),uAir.y*(.3+.6*flatness));
      roughnessFactor=mix(roughnessFactor,.05,puddle);
    #endif
    normal=normalize(mix(normal,tzUpView,puddle*.92));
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
  if(uAir.x>.01){
    float pool=tzLand(tzWorld.xz).b;
    irradiance+=uLampColor*pool*pool*uAir.x*(.38+.62*max(0.,tzUp))*exp(-max(0.,tzWorld.y-.6)*.2);
  }
#endif
`;

let installed = false;
/** Call before the first material compiles. Safe to call again. */
export function installAtmosphere() {
  if (installed) return;
  installed = true;
  const chunk = T.ShaderChunk as Record<string, string>;
  chunk.lights_pars_begin = PARS + chunk.lights_pars_begin;
  chunk.emissivemap_fragment += SURFACE;
  chunk.lights_fragment_end = LAMPS + chunk.lights_fragment_end;
  for (const name of ['standard', 'physical', 'lambert'] as const)
    Object.assign(T.ShaderLib[name].uniforms, airUniforms);
}
