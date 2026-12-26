import * as T from 'three';
import { PARS, withAir } from './atmosphere';
import type { Detail } from './bake';

// Roads, pavements, lawns and yards. Everything is laid out in world metres,
// so a pattern never stretches with the length of a street.
export interface Surfaces {
  ground: T.MeshStandardMaterial;
  park: T.MeshStandardMaterial;
  plaza: T.MeshStandardMaterial;
  pavement: T.MeshStandardMaterial;
  road: T.MeshStandardMaterial;
  /** The roundabout lies on top of the streets that meet there. */
  ring: T.MeshStandardMaterial;
  water: T.MeshStandardMaterial;
  /** Stone banks and bridges, lit from below by the water. */
  bank: T.MeshStandardMaterial;
  /** Gravel under the railway, and paint on the streets. */
  ballast: T.MeshStandardMaterial;
  paint: T.MeshStandardMaterial;
  /** Switch to newly painted maps. */
  use(detail: Detail): void;
  /** Fewer layers for slow graphics. */
  lite(on: boolean): void;
  dispose(): void;
}
const SPOT = `
#ifdef USE_INSTANCING
  vSpot=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xz;
#else
  vSpot=(modelMatrix*vec4(transformed,1.)).xz;
#endif`;

export function createSurfaces(detail: Detail): Surfaces {
  const maps = {
    tzAsphalt: { value: detail.asphalt },
    tzPavers: { value: detail.pavers },
    tzTurf: { value: detail.turf },
  };
  const materials: T.MeshStandardMaterial[] = [];
  /**
   * `body` sets colour (linear), rough, and slope (the xz tilt of the stone).
   * `extra` runs in the vertex shader, `after` once the light has been added up.
   */
  const make = (
    name: string,
    body: string,
    p: T.MeshStandardMaterialParameters & { defines?: Record<string, string | number> } = {},
    { vary = '', attributes = '', extra = '', after = '' } = {}
  ) => {
    const { defines, ...rest } = p;
    const m = new T.MeshStandardMaterial({ roughness: 0.9, ...rest });
    m.name = name;
    m.defines = { ...m.defines, ...defines };
    m.onBeforeCompile = (s) => {
      withAir(s);
      Object.assign(s.uniforms, maps);
      s.vertexShader = `varying vec2 vSpot;${vary}${attributes}\n${s.vertexShader}`.replace(
        '#include <project_vertex>',
        `#include <project_vertex>\n${SPOT}\n${extra}\n`
      );
      s.fragmentShader = `varying vec2 vSpot;${vary}
        uniform sampler2D tzAsphalt,tzPavers,tzTurf;
        vec3 tzColor;float tzRough;vec2 tzSlope;
        ${PARS}
        ${LAYERS}
        ${s.fragmentShader}`
        .replace(
          '#include <map_fragment>',
          `{
            vec3 color=vec3(.5);float rough=.9;vec2 slope=vec2(0.);float far=length(vViewPosition);
            tzGx=dFdx(vSpot);tzGy=dFdy(vSpot);
            tzTexel=log2(max(length(tzGx),length(tzGy))*float(textureSize(uNoise,0).x)+1e-6);
            ${body}
            tzColor=color;tzRough=rough;tzSlope=slope*${name === 'water' ? '1.' : '(1.-smoothstep(26.,90.,far))'};
            diffuseColor.rgb*=color;
          }`
        )
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=tzRough;')
        .replace(
          '#include <normal_fragment_maps>',
          'normal=normalize(normal+(viewMatrix*vec4(-tzSlope.x,0.,-tzSlope.y,0.)).xyz);'
        )
        .replace('#include <opaque_fragment>', `${after}\n#include <opaque_fragment>`);
    };
    m.customProgramCacheKey = () => 'taraz-' + name;
    materials.push(m);
    return m;
  };
  const lift = (n: number) => ({ polygonOffset: true, polygonOffsetFactor: n, polygonOffsetUnits: n });
  return {
    // Yards, verges and squares, chosen by the painted map of the city. Streets that are too far
    // away for their own geometry are painted here as well.
    ground: make(
      'ground',
      `vec4 land=tzLand(vSpot);vec4 plan=texture2D(uPlan,(vSpot-uLandRect.xy)*uLandRect.zw);
      if(vSpot.x<uLandRect.x||vSpot.y<uLandRect.y||vSpot.x>uLandRect.x+1./uLandRect.z||vSpot.y>uLandRect.y+1./uLandRect.w){land=vec4(0.,.2,0.,1.);plan=vec4(0.);}
      // Most pixels are plainly grass or plainly stone, and only those between need both.
      float stone=step(.5,land.r),ragged=0.;
      if(land.r>.21&&land.r<.86){
        ragged=(fb(vSpot,.55)-.5)*.34+(nz(vSpot,3.1)-.5)*.12;
        stone=smoothstep(.45,.56,land.r+ragged);
      }
      if(stone<.999)yard(vSpot,land.g,color,rough,slope,far);
      if(stone>.001){
        vec3 paved;float pr;vec2 ps;
        paving(vSpot,paved,pr,ps,far);
        // Soil gathers where the paving ends.
        if(stone<.999)paved=mix(paved,color,.45*(1.-smoothstep(.5,.85,land.r+ragged*.6)));
        color=mix(color,paved,stone);rough=mix(rough,pr,stone);slope=mix(slope,ps,stone);
      }
      if(far>150.&&plan.g>.4){
        float street=smoothstep(.4,.62,plan.g)*smoothstep(150.,260.,far);
        color=mix(color,vec3(.115,.115,.12)*(.8+.4*nz(vSpot,.03)),street);rough=mix(rough,.86,street);
        plan.b*=1.-street;
      }
      color*=1.-.5*plan.b;`,
      { side: T.DoubleSide, defines: { TZ_FAR: 1 } }
    ),
    park: make('park', 'yard(vSpot,1.,color,rough,slope,far);', lift(-1)),
    plaza: make('plaza', 'paving(vSpot,color,rough,slope,far);color*=vec3(1.05,1.02,.97);', lift(-1)),
    // The strip beside a street. The kerb is painted with a lit and a shaded side.
    pavement: make(
      'pavement',
      `paving(vSpot,color,rough,slope,far);
      float beyond=abs(vAcross.x)-(vAcross.y-2.55);
      color*=.97+.03*step(.4,fract(beyond*.5));
      float aa=fwidth(beyond)*.75+.004;
      float kerb=smoothstep(-aa,aa,beyond+.06)*(1.-smoothstep(-aa,aa,beyond-.24));
      float joint=1.-smoothstep(0.,.02+fwidth(vAcross.z),abs(fract(vAcross.z)-.5));
      vec3 granite=vec3(.46,.45,.43)*(.9+.2*tzNoise(vec2(floor(vAcross.z+.5),7.)))*(1.-.35*joint*(1.-smoothstep(20.,50.,far)));
      color=mix(color,granite,kerb);
      color*=1.-.45*smoothstep(-aa-.05,0.,beyond-.24)*(1.-smoothstep(0.,.13+aa,beyond-.24));
      color*=1.-.55*(1.-smoothstep(-.06,.02+aa,beyond+.06));
      rough=mix(rough,.7,kerb);slope*=1.-kerb;`,
      { defines: { TZ_SWEPT: '.6' } },
      {
        vary: 'varying vec3 vAcross;',
        extra: `vec3 size=vec3(length(instanceMatrix[0].xyz),0.,length(instanceMatrix[2].xyz));
        vAcross=vec3(position.x*size.x,size.x*.5,position.z*size.z);`,
      }
    ),
    // `span` is half the width of the street, or zero where streets meet.
    road: make(
      'road',
      `tar(vSpot,color,rough,slope,far);
      if(vHalf>.1){
        float edge=vHalf-abs(vLane);
        // Two polished wheel tracks per lane, an oily strip between them.
        float lane=abs(vLane)/max(2.6,vHalf*.5);
        float track=exp(-pow((fract(lane)-.27)*9.,2.))+exp(-pow((fract(lane)-.73)*9.,2.));
        float worn=.6+.4*tzNoise(vec2(vSpot*.09));
        color*=1.+.13*track*worn-.12*exp(-pow((fract(lane)-.5)*7.,2.))*worn;
        rough-=.12*track*worn;
        float grit=(1.-smoothstep(.1,1.25,edge+(tzFbm(vSpot*1.3)-.5)*1.1))*.6;
        color=mix(color,vec3(.3,.25,.185),grit);rough=mix(rough,.95,grit);
        color*=.7+.3*smoothstep(.0,.35,edge);
      }`,
      { ...lift(-2), defines: { TZ_SWEPT: '.12' } },
      {
        vary: 'varying float vLane;varying float vHalf;',
        attributes: 'attribute float span;attribute float lane;',
        extra: 'vLane=lane;vHalf=span;',
      }
    ),
    ring: make('ring', 'tar(vSpot,color,rough,slope,far);', { ...lift(-8), defines: { TZ_SWEPT: '.12' } }),
    // The Talas: glacial turquoise. The bed and its caustics show through where it is shallow,
    // the mirrored banks and mountains where the eye meets it at a low angle.
    water: make(
      'water',
      `float t=uAir.w,fall=vFlow.y,across=vFlow.x;
      // Open water has no current. It is laid out in metres in both directions.
      float open=step(1.5,length(vAlong));vec2 along=vAlong/max(.001,length(vAlong));
      vec2 p=mix(vec2(across*10.,fall),vSpot*.75,open);if(open>.5)t*=.32;
      vec2 a=vec2(tzNoise(p*vec2(.9,.45)+vec2(0.,-t*1.5)),tzNoise(p*vec2(.9,.45)+vec2(31.,-t*1.35)))-.5;
      vec2 b=vec2(tzNoise(p*vec2(2.9,1.7)+vec2(t*.3,-t*2.6)),tzNoise(p*vec2(2.9,1.7)+vec2(11.,-t*2.4)))-.5;
      float calm=1.-smoothstep(30.,150.,far)*.75;
      vec2 ripple=(a*.22+b*.12)*calm;
      ripple*=1.-.45*open;
      slope=vec2(ripple.x*along.y+ripple.y*along.x,ripple.y*along.y-ripple.x*along.x);
      float depth=max(.02,(1.-across*across)*1.35+(tzFbm(p*.16)-.5)*.5);
      // Look down through the surface: the bed shifts with the angle and with every ripple.
      vec3 eye=normalize((vec4(vViewPosition,0.)*viewMatrix).xyz);
      vec2 bedAt=vSpot-eye.xz/max(.25,eye.y)*depth*.75+slope*depth*2.2;
      float stones=tzFbm(bedAt*1.7),pebble=tzNoise(bedAt*5.3);
      vec3 bed=mix(vec3(.2,.17,.115),vec3(.36,.33,.25),stones)*(.7+.6*pebble);
      // Caustics: two nets of light slide over each other and add up where they cross.
      vec2 drift=vec2(t*.021,-t*.033);
      float net=min(texture2D(uNoise,bedAt*.115+drift).b,texture2D(uNoise,bedAt*.093-drift.yx*.8+.37).b);
      float light=pow(net,1.6)*3.4*exp(-depth*.7)*smoothstep(.02,.3,uSun.y);
      bed*=1.+light*2.6*(1.-uAir.x);
      vec3 through=exp(-vec3(1.55,.42,.36)*depth*1.7);
      vec3 body=mix(vec3(.012,.105,.115),vec3(.04,.2,.195),tzFbm(p*.05+vec2(0.,-t*.04)));
      color=mix(body,bed,through);
      // White water along the banks and where the current breaks.
      float rush=tzFbm(p*vec2(1.4,.5)+vec2(0.,-t*1.9));
      float foam=(smoothstep(.93,.995,abs(across)+(rush-.5)*.12)*.8+smoothstep(.66,.8,rush)*.3*smoothstep(.3,.75,tzNoise(p*.07)))*(1.-open);
      color=mix(color,vec3(.62,.72,.71),foam);
      rough=.05+.5*foam;tzFoam=foam;`,
      { metalness: 0 },
      {
        vary: 'varying vec2 vFlow;varying vec2 vAlong;float tzFoam=0.;',
        attributes: 'attribute vec2 flow;attribute vec2 along;',
        extra: 'vFlow=flow;vAlong=along;',
        after: `{
          vec3 v=normalize(vViewPosition);
          float fresnel=.02+.98*pow(1.-saturate(dot(normal,v)),5.);
          // Without a mirror the water shows the sky: haze at the horizon, blue above.
          float high=abs((vec4(reflect(-v,normal),0.)*viewMatrix).y);
          #ifdef USE_FOG
            vec3 above=mix(fogColor,uSkyColor*.9,smoothstep(0.,.75,high));
          #else
            vec3 above=uSkyColor*.9;
          #endif
          vec3 seen=textureSize(uMirror,0).x>1&&uMirrorInfo.x<1.?tzMirror(vec2(tzSlope.x*.35,-abs(tzSlope.y)*.3-abs(tzSlope.x)*.1),.04):above;
          // The sun breaks into sparks on the crests. The mirror has no such bright point.
          outgoingLight=mix(reflectedLight.directDiffuse+reflectedLight.indirectDiffuse,seen,fresnel*(1.-tzFoam))+reflectedLight.directSpecular*1.4+totalEmissiveRadiance;
        }`,
      }
    ),
    bank: make(
      'bank',
      `vec3 w=(vec4(-vViewPosition,0.)*viewMatrix).xyz+cameraPosition,face=normalize((vec4(vNormal,0.)*viewMatrix).xyz);
      // Upright sides are laid out along the wall and up, the top from above.
      vec2 at=abs(face.y)>.6?vSpot:vec2(dot(vSpot,normalize(vec2(-face.z,face.x)+1e-4)),w.y);
      paving(at*1.3,color,rough,slope,far);color*=vec3(.95,.9,.82);slope*=0.;
      float damp=1.-smoothstep(-.2,.16,w.y+tzNoise(vSpot*.7)*.12);
      color*=1.-.55*damp;rough=mix(rough,.35,damp);tzLow=1.-smoothstep(-.1,2.2,w.y);`,
      {},
      {
        vary: 'float tzLow=0.;',
        // Sunlight thrown up from the moving water dances on stone close to it.
        after: `{
          vec2 at=tzW.xz*.11+tzW.y*vec2(.09,.13);vec2 drift=vec2(uAir.w*.024,-uAir.w*.031);
          float net=min(texture2D(uNoise,at+drift).b,texture2D(uNoise,at*.83-drift.yx+.4).b);
          float facing=1.-.75*saturate(tzN.y);
          outgoingLight+=diffuseColor.rgb*uSunColor*smoothstep(.12,.75,net)*tzLow*facing*.16*smoothstep(.04,.35,uSun.y);
        }`,
      }
    ),
    ballast: make(
      'ballast',
      `vec4 a=texture2D(tzAsphalt,vSpot/.92),b=texture2D(tzAsphalt,vSpot.yx/2.7+.2);
      float dust=tzFbm(vSpot*.35);
      color=mix(vec3(.24,.215,.19),vec3(.36,.33,.29),a.b)*(.35+1.1*a.b*(.6+.8*b.b));
      color=mix(color,vec3(.2,.13,.08),smoothstep(.45,.75,dust)*.45);
      rough=.95;slope=(a.rg-.5)*2.2+(b.rg-.5)*.8;`,
      { defines: { TZ_SWEPT: '.5' } }
    ),
    // Traffic has worn holes into the paint.
    paint: make(
      'paint',
      `vec4 a=texture2D(tzAsphalt,vSpot/2.3);
      float worn=smoothstep(.46,.7,tzFbm(vSpot*1.7)+(a.b-.4)*.55);
      color=mix(vec3(.86,.85,.8),vec3(.16,.155,.15),worn*.85)*(.75+.5*a.b);
      rough=.62+.25*worn;slope=(a.rg-.5)*.6;`,
      { ...lift(-5), defines: { TZ_SWEPT: '.1' } }
    ),
    use(next) {
      maps.tzAsphalt.value = next.asphalt;
      maps.tzPavers.value = next.pavers;
      maps.tzTurf.value = next.turf;
    },
    lite(on) {
      for (const m of materials) {
        if (on) m.defines!.TZ_LITE = 1;
        else delete m.defines!.TZ_LITE;
      }
    },
    dispose: () => materials.forEach((m) => m.dispose()),
  };
}

// Shared by every surface above. Two scales of each tile are blended to hide the repeat.
const LAYERS = /* glsl */ `
/** Footprint of this pixel on the ground. Reading textures with it is allowed inside branches. */
vec2 tzGx,tzGy;float tzTexel;
vec4 tile(sampler2D m,vec2 p,float s){return textureGrad(m,p*s,tzGx*s,tzGy*s);}
vec4 turned(sampler2D m,vec2 p,float s,float o){return textureGrad(m,p.yx*s+o,tzGx.yx*s,tzGy.yx*s);}
/** The baked noise with cells of 1/s metres: one octave, and three. */
float nz(vec2 p,float s){return textureLod(uNoise,p*s/64.,tzTexel+log2(s/64.)).g;}
float fb(vec2 p,float s){return textureLod(uNoise,p*s/32.,tzTexel+log2(s/32.)).r;}
void tar(vec2 p,out vec3 color,out float rough,out vec2 slope,float far){
  vec4 a=tile(tzAsphalt,p,1./2.3);
  #ifdef TZ_LITE
    vec4 b=vec4(.5,.5,.5,0.);
  #else
    vec4 b=turned(tzAsphalt,p,1./11.7,.31);
  #endif
  float patches=fb(p,.045),wide=fb(p+364.,.011);
  float tone=a.b*.75+b.b*.32;
  color=mix(vec3(.105,.108,.118),vec3(.185,.18,.176),smoothstep(.3,.72,patches))*(.42+tone*1.2);
  // Rectangular repairs in fresher tar, with a seam around them.
  vec2 cell=floor(p/vec2(7.,5.)),f=fract(p/vec2(7.,5.));
  float fix=0.,seam=0.;
  if(tzHash(cell+17.)>.9){
    vec2 in_=min(f-vec2(.12,.2),vec2(.7,.8)-f);float rim=min(in_.x*7.,in_.y*5.);
    fix=smoothstep(-.02,.02,rim);seam=1.-smoothstep(.0,.07,abs(rim));
  }
  color*=1.-.26*fix;
  // Cracks only open where the street is old.
  float old=smoothstep(.46,.62,wide),crack=max(a.a*old,b.a*smoothstep(.4,.6,patches)*.8)*(1.-fix);
  color*=1.-.55*crack-.4*seam;
  rough=.9-.16*tone+.05*patches+.05*crack;
  slope=(a.rg-.5)*mix(.55,1.,old)+(b.rg-.5)*.35*(1.-fix);
  // A manhole now and then.
  vec2 hole=floor(p/37.);vec2 to=p-(hole+.5+(vec2(tzHash(hole),tzHash(hole+5.))-.5)*.5)*37.;
  float r=dot(to,to);
  if(r<.177){
    r=sqrt(r);
    float lid=1.-smoothstep(.36,.38,r),grid=abs(fract(to.x*14.)-.5)+abs(fract(to.y*14.)-.5);
    color=mix(color*.55,vec3(.085,.08,.078)*(.7+.6*smoothstep(.3,.6,grid)),lid);rough=mix(rough,.5,lid);
    slope=mix(slope,vec2(0.),lid);
  }
}
void paving(vec2 p,out vec3 color,out float rough,out vec2 slope,float far){
  vec4 a=tile(tzPavers,p,1./3.2);
  float wide=fb(p,.06),stain=fb(p+22.,.41);
  // Slabs were laid in batches: warm limestone, grey concrete and a little rose granite.
  vec3 stone=mix(vec3(.45,.375,.28),vec3(.355,.335,.305),smoothstep(.36,.62,wide));
  #ifndef TZ_LITE
    stone=mix(stone,vec3(.43,.3,.235),smoothstep(.62,.74,nz(p+1290.,.031))*.6);
  #endif
  color=stone*(.38+a.b*1.02)*(.86+.24*stain);
  color=mix(color,vec3(.12,.11,.085),a.a*.55);
  color=mix(color,vec3(.17,.2,.1),a.a*smoothstep(.52,.7,stain)*.7);
  rough=.86+.1*a.a-.14*a.b*stain;
  slope=(a.rg-.5)*1.15;
}
void yard(vec2 p,float lush,out vec3 color,out float rough,out vec2 slope,float far){
  vec4 a=tile(tzTurf,p,1./2.9);
  #ifdef TZ_LITE
    vec4 b=a;float fine=.5;
  #else
    vec4 b=turned(tzTurf,p,1./13.,.4);float fine=nz(p,1.7);
  #endif
  float n=fb(p,.12),m=fb(p+161.,.031);
  float blade=a.b*.7+b.b*.42;
  float cover=smoothstep(.3,.56,lush*.8+n*.5+(fine-.5)*.2);
  vec3 dry=mix(vec3(.33,.275,.125),vec3(.215,.235,.095),m);
  vec3 fresh=mix(vec3(.075,.17,.04),vec3(.155,.24,.06),n);
  vec3 grass=mix(dry,fresh,smoothstep(.22,.7,lush+(m-.5)*.6))*(.3+blade*1.55);
  vec3 soil=mix(vec3(.36,.275,.185),vec3(.265,.2,.14),m)*(.4+a.a*.75+b.a*.5);
  color=mix(soil,grass,cover);
  rough=.97-.05*blade*cover;
  slope=(a.rg-.5)*mix(.5,1.,cover);
}`;
