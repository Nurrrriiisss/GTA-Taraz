import { BULBS } from '../render/atmosphere';

// Light on smoke, dust and spray. A billow is one flat card, but the films know for every pixel from
// which side it is lit. So the light that arrives is split into three parts, once per corner of the
// card: what falls on all of it, what comes from the right and what comes from above.
export const LIGHT_GLSL = /* glsl */ `
uniform vec4 uAir;uniform vec3 uLampColor;uniform vec4 uLandRect;uniform sampler2D uLand;
uniform vec3 uSun;uniform vec3 uSunColor;uniform vec3 uSkyColor;uniform sampler2D uCloudMap;uniform vec3 uCloudRect;
uniform vec4 uBulb[${BULBS}];uniform vec3 uBulbColor[${BULBS}];uniform float uBulbs;
uniform vec4 uBeam;uniform vec4 uBeamDir;uniform vec3 uBeamColor;uniform vec4 uShelter[2];
uniform sampler2DShadow uNearShadow;uniform sampler2DShadow uFarShadow;
uniform mat4 uNearMatrix;uniform mat4 uFarMatrix;uniform vec4 uShadowInfo;uniform float uShaded;
/**
 * Sunlight that gets past houses, trees and cars to this place in the air.
 * This runs for every corner, not for every pixel, so it must be texture() and never textureLod(): Direct3D
 * cannot compare depths with a chosen level there, and Windows would compile the shader anew for every draw.
 */
float sunAt(vec3 p){
  if(uShaded<.5)return 1.;
  vec3 c=(uNearMatrix*vec4(p,1.)).xyz;vec2 e=abs(c.xy-.5);
  if(max(e.x,e.y)<.49)return texture(uNearShadow,c);
  c=(uFarMatrix*vec4(p,1.)).xyz;e=abs(c.xy-.5);
  return uShadowInfo.w>.5&&max(e.x,e.y)<.49?texture(uFarShadow,c):1.;
}
struct Lit{vec3 all_;vec3 right;vec3 up;vec3 behind;};
void add(inout Lit l,vec3 color,vec3 dir,float round_){
  // dir points to the light and is seen from the camera.
  l.all_+=color*(1.-round_*.45);l.right+=color*dir.x*round_;l.up+=color*dir.y*round_;
  l.behind+=color*pow(max(0.,-dir.z),6.);
}
Lit lightAt(vec3 p,float size){
  Lit l=Lit(vec3(0.),vec3(0.),vec3(0.),vec3(0.));
  mat3 view=mat3(viewMatrix);
  float sun=(sunAt(p)+sunAt(p+vec3(0.,size*.6,0.)))*.5*textureLod(uCloudMap,(p.xz-uCloudRect.xy)*uCloudRect.z,0.).r;
  add(l,uSunColor*sun*.27,view*uSun,.85);
  // The open sky, unless we are inside a hall.
  float open=1.;
  if(uShelter[0].w<1.){
    vec3 q=p-uShelter[0].xyz;float c=cos(uShelter[1].w),s=sin(uShelter[1].w);
    q.xz=vec2(q.x*c-q.z*s,q.x*s+q.z*c);
    if(all(lessThan(abs(q),uShelter[1].xyz)))open=uShelter[0].w;
  }
  add(l,uSkyColor*.36*open,view*vec3(0.,1.,0.),.5);
  if(uAir.x>.01){
    float pool=textureLod(uLand,(p.xz-uLandRect.xy)*uLandRect.zw,0.).b;
    add(l,uLampColor*pool*pool*uAir.x*.2*exp(-abs(p.y-3.5)*.22),view*vec3(0.,1.,0.),.8);
  }
  if(uBeam.w>0.){
    vec3 to=p-uBeam.xyz;float far=length(to),c=dot(to,uBeamDir.xyz)/max(.01,far);
    add(l,uBeamColor*.5*smoothstep(uBeamDir.w-.05,1.,c)*max(0.,1.-far/uBeam.w)/(1.+far*far*.01),view*normalize(-to+1e-4),.8);
  }
  for(int i=0;i<${BULBS};i++){
    if(float(i)>=uBulbs)break;
    vec3 to=uBulb[i].xyz-p;float d2=dot(to,to),r2=uBulb[i].w*uBulb[i].w;
    if(d2<r2){
      float fade=1.-d2/r2;
      add(l,uBulbColor[i]*fade*fade/(size*size*.5+1.3+d2)*.32,view*normalize(to+vec3(0.,1e-3,0.)),.9);
    }
  }
  return l;
}`;

/** Glowing soot from dark red to white. The same curve is in scripts/effects/preview.py. */
export const FIRE_GLSL = /* glsl */ `
vec3 fire(float h){h=clamp(h,0.,1.5);return vec3(7.5,5.2,3.2)*pow(vec3(h),vec3(2.3,3.6,7.))*vec3(1.,.62,.42);}`;
