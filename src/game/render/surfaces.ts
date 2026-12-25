import * as T from 'three';
import { NOISE } from './atmosphere';

// Roads, pavements, lawns and yards. Everything is laid out in world metres,
// so a pattern never stretches with the length of a street.
type Pixel = (x: number, y: number) => number;
function random(seed: number) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}
/** Tileable value noise on a grid of `cells`. */
function noise(cells: number, seed: number): Pixel {
  const rnd = random(seed),
    g = Float32Array.from({ length: cells * cells }, rnd);
  return (x, y) => {
    const u = x * cells,
      v = y * cells,
      i = Math.floor(u),
      j = Math.floor(v);
    const s = (u - i) ** 2 * (3 - 2 * (u - i)),
      t = (v - j) ** 2 * (3 - 2 * (v - j));
    const at = (a: number, b: number) =>
      g[(((b % cells) + cells) % cells) * cells + (((a % cells) + cells) % cells)];
    const top = at(i, j) + (at(i + 1, j) - at(i, j)) * s,
      low = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * s;
    return top + (low - top) * t;
  };
}
/** RG: slope of the height field. B: brightness of the stone. A: spare mask. */
function detail(n: number, anisotropy: number, bump: number, paint: (x: number, y: number) => number[]) {
  const height = new Float32Array(n * n),
    data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const [h, tone, mask] = paint(x / n, y / n),
        i = y * n + x;
      height[i] = h;
      data[i * 4 + 2] = Math.max(0, Math.min(255, tone * 255));
      data[i * 4 + 3] = Math.max(0, Math.min(255, mask * 255));
    }
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const at = (a: number, b: number) => height[((b + n) % n) * n + ((a + n) % n)];
      const i = (y * n + x) * 4;
      data[i] = Math.max(0, Math.min(255, 127.5 + (at(x + 1, y) - at(x - 1, y)) * bump * 127));
      data[i + 1] = Math.max(0, Math.min(255, 127.5 + (at(x, y + 1) - at(x, y - 1)) * bump * 127));
    }
  const map = new T.DataTexture(data, n, n);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.magFilter = T.LinearFilter;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = anisotropy;
  map.needsUpdate = true;
  return map;
}
/** Bitumen with exposed aggregate and a net of hairline cracks in the mask. */
function asphalt(aniso: number) {
  const n = 512,
    a = noise(128, 11),
    b = noise(256, 12),
    c = noise(8, 13),
    d = noise(5, 14),
    e = noise(17, 15);
  return detail(n, aniso, 1.5, (x, y) => {
    const chip = Math.max(0, a(x, y) * 0.6 + b(x, y) * 0.55 - 0.52) * 2.4;
    const vein = Math.abs(d(x + e(x, y) * 0.05, y + e(y, x) * 0.05) - 0.5);
    const crack = Math.max(0, 1 - vein * 85) * (c(x, y) > 0.46 ? 1 : 0);
    return [chip - crack * 1.4, 0.42 + chip * 0.33 + (c(x, y) - 0.5) * 0.12, crack];
  });
}
/** Concrete pavers in running bond, 20 by 40 centimetres on a 3.2 metre tile. */
function pavers(aniso: number) {
  const n = 512,
    grain = noise(170, 21),
    stain = noise(9, 22),
    rnd = random(23),
    tones = Float32Array.from({ length: 128 }, rnd);
  return detail(n, aniso, 1.1, (x, y) => {
    const row = Math.floor(y * 16),
      u = x * 8 + (row % 2) * 0.5,
      col = ((Math.floor(u) % 8) + 8) % 8;
    const fx = (u - Math.floor(u)) * 0.4,
      fy = (y * 16 - row) * 0.2;
    const edge = Math.min(fx, 0.4 - fx, fy, 0.2 - fy);
    const joint = Math.max(0, 1 - edge / 0.009);
    const tone = tones[row * 8 + col];
    return [
      (1 - joint) * 0.9 + tone * 0.12 + grain(x, y) * 0.12,
      0.6 + (tone - 0.5) * 0.17 + (grain(x, y) - 0.5) * 0.1 + (stain(x, y) - 0.5) * 0.12 - joint * 0.2,
      joint,
    ];
  });
}
/** B: turf made of short strokes. A: dry soil with pebbles. */
function turf(aniso: number) {
  const n = 512,
    cv = new Float32Array(n * n).fill(0.32),
    rnd = random(31);
  for (let i = 0; i < 26000; i++) {
    let x = rnd() * n,
      y = rnd() * n;
    const lean = (rnd() - 0.5) * 1.1,
      len = 5 + rnd() * 12,
      tone = 0.3 + rnd() * 0.55;
    for (let k = 0; k < len; k++) {
      const at = (((y | 0) + n) % n) * n + (((x | 0) + n) % n);
      cv[at] = tone * (0.62 + (0.5 * k) / len);
      x += lean;
      y -= 1;
    }
  }
  const g = noise(200, 32),
    p = noise(46, 33),
    q = noise(7, 34);
  return detail(n, aniso, 0.7, (x, y) => {
    const t = cv[Math.floor(y * n) * n + Math.floor(x * n)];
    const pebble = Math.max(0, p(x, y) - 0.72) * 2.2;
    return [t * 0.8, t, 0.42 + (g(x, y) - 0.5) * 0.26 + (q(x, y) - 0.5) * 0.22 + pebble];
  });
}

export interface Surfaces {
  ground: T.MeshStandardMaterial;
  park: T.MeshStandardMaterial;
  plaza: T.MeshStandardMaterial;
  pavement: T.MeshStandardMaterial;
  road: T.MeshStandardMaterial;
  junction: T.MeshStandardMaterial;
  /** The roundabout lies on top of the streets that meet there. */
  ring: T.MeshStandardMaterial;
  water: T.MeshStandardMaterial;
  dispose(): void;
}
const SPOT = `
#ifdef USE_INSTANCING
  vSpot=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xz;
#else
  vSpot=(modelMatrix*vec4(transformed,1.)).xz;
#endif`;

export function createSurfaces(aniso: number): Surfaces {
  const maps = {
    asphalt: { value: asphalt(aniso) },
    pavers: { value: pavers(aniso) },
    turf: { value: turf(aniso) },
  };
  const materials: T.MeshStandardMaterial[] = [];
  /**
   * `body` sets colour (linear), rough, and slope (the xz tilt of the stone).
   * `extra` runs in the vertex shader.
   */
  const make = (
    name: string,
    body: string,
    p: T.MeshStandardMaterialParameters = {},
    vary = '',
    vertexPars = '',
    extra = ''
  ) => {
    const m = new T.MeshStandardMaterial({ roughness: 0.9, ...p });
    m.name = name;
    const swept = { pavement: '.6', road: '.12', junction: '.12', ring: '.12' }[name];
    if (swept) m.defines = { ...m.defines, TZ_SWEPT: swept };
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, {
        tzAsphalt: maps.asphalt,
        tzPavers: maps.pavers,
        tzTurf: maps.turf,
      });
      s.vertexShader = `varying vec2 vSpot;${vary}${vertexPars}\n${s.vertexShader}`.replace(
        '#include <project_vertex>',
        `#include <project_vertex>\n${SPOT}\n${extra}\n`
      );
      s.fragmentShader = `varying vec2 vSpot;${vary}
        uniform sampler2D tzAsphalt,tzPavers,tzTurf;
        vec3 tzColor;float tzRough;vec2 tzSlope;
        ${LAYERS}
        ${s.fragmentShader}`
        .replace(
          '#include <map_fragment>',
          `{
            vec3 color=vec3(.5);float rough=.9;vec2 slope=vec2(0.);float far=length(vViewPosition);
            ${body}
            tzColor=color;tzRough=rough;tzSlope=slope*(1.-smoothstep(18.,70.,far));
            diffuseColor.rgb*=color;
          }`
        )
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=tzRough;')
        .replace(
          '#include <normal_fragment_maps>',
          'normal=normalize(normal+(viewMatrix*vec4(-tzSlope.x,0.,-tzSlope.y,0.)).xyz);'
        );
    };
    m.customProgramCacheKey = () => 'taraz-' + name;
    materials.push(m);
    return m;
  };
  const lift = (n: number) => ({ polygonOffset: true, polygonOffsetFactor: n, polygonOffsetUnits: n });
  const dispose = () => {
    for (const m of Object.values(maps)) m.value.dispose();
    for (const m of materials) m.dispose();
  };
  return {
    // Yards, verges and squares, chosen by the painted map of the city.
    ground: make(
      'ground',
      `vec4 land=tzLand(vSpot);
      if(vSpot.x<uLandRect.x||vSpot.y<uLandRect.y||vSpot.x>uLandRect.x+1./uLandRect.z||vSpot.y>uLandRect.y+1./uLandRect.w)land=vec4(0.,.2,0.,1.);
      float ragged=(tzFbm(vSpot*.55)-.5)*.34+(tzNoise(vSpot*3.1)-.5)*.12;
      float stone=smoothstep(.45,.56,land.r+ragged);
      yard(vSpot,land.g,color,rough,slope,far);
      vec3 paved;float pr;vec2 ps;
      paving(vSpot,paved,pr,ps,far);
      // Soil gathers where the paving ends.
      paved=mix(paved,color,.45*(1.-smoothstep(.5,.85,land.r+ragged*.6)));
      color=mix(color,paved,stone);rough=mix(rough,pr,stone);slope=mix(slope,ps,stone);
      color*=.5+.5*land.a;`,
      { side: T.DoubleSide }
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
      {},
      'varying vec3 vAcross;',
      '',
      `vec3 size=vec3(length(instanceMatrix[0].xyz),0.,length(instanceMatrix[2].xyz));
      vAcross=vec3(position.x*size.x,size.x*.5,position.z*size.z);`
    ),
    road: make(
      'road',
      `tar(vSpot,color,rough,slope,far);
      float edge=vHalf-abs(vLane);
      // Two polished wheel tracks per lane, an oily strip between them.
      float lane=abs(vLane)/max(2.6,vHalf*.5);
      float track=exp(-pow((fract(lane)-.27)*9.,2.))+exp(-pow((fract(lane)-.73)*9.,2.));
      float worn=.6+.4*tzNoise(vec2(vSpot*.09));
      color*=1.+.13*track*worn-.12*exp(-pow((fract(lane)-.5)*7.,2.))*worn;
      rough-=.1*track*worn;
      float grit=(1.-smoothstep(.1,1.25,edge+(tzFbm(vSpot*1.3)-.5)*1.1))*.6;
      color=mix(color,vec3(.3,.25,.185),grit);rough=mix(rough,.95,grit);
      color*=.7+.3*smoothstep(.0,.35,edge);`,
      lift(-2),
      'varying float vLane;varying float vHalf;',
      'attribute float span;',
      'vLane=(uv.x-.5)*span*2.;vHalf=span;'
    ),
    junction: make('junction', 'tar(vSpot,color,rough,slope,far);', lift(-1)),
    ring: make('ring', 'tar(vSpot,color,rough,slope,far);', lift(-8)),
    // The Talas: glacial turquoise over a dark bed, with ripples that travel downstream.
    water: make(
      'water',
      `float t=uAir.w;
      vec2 p=vSpot*vec2(1.,.55);
      vec2 a=vec2(tzNoise(p*.9+vec2(0.,-t*.9)),tzNoise(p*.9+vec2(31.,-t*.8)))-.5;
      vec2 b=vec2(tzNoise(p*2.7+vec2(t*.3,-t*1.6)),tzNoise(p*2.7+vec2(11.,-t*1.5)))-.5;
      float depth=tzFbm(vSpot*.08+vec2(0.,-t*.05));
      color=mix(vec3(.012,.105,.115),vec3(.05,.24,.23),depth);
      float streak=smoothstep(.66,.8,tzFbm(vSpot*vec2(.8,.16)+vec2(0.,-t*.45)));
      color=mix(color,vec3(.42,.6,.58),streak*.45);
      rough=.07+.4*streak;
      slope=(a*.2+b*.13)*(1.-smoothstep(40.,160.,far)*.7);`,
      { metalness: 0.32, envMapIntensity: 1.5 }
    ),
    dispose,
  };
}

// Shared by every surface above. Two scales of each tile are blended to hide the repeat.
const LAYERS = /* glsl */ `
#ifndef TARAZ_AIR
#define TARAZ_AIR
uniform vec4 uAir;uniform vec3 uLampColor;uniform vec4 uLandRect;uniform sampler2D uLand;
${NOISE}
vec4 tzLand(vec2 p){return texture2D(uLand,(p-uLandRect.xy)*uLandRect.zw);}
#endif
void tar(vec2 p,out vec3 color,out float rough,out vec2 slope,float far){
  vec4 a=texture2D(tzAsphalt,p/2.3),b=texture2D(tzAsphalt,p.yx/11.7+.31);
  float patches=tzFbm(p*.045);
  float tone=mix(a.b,.5,smoothstep(25.,90.,far))*.75+b.b*.32;
  color=mix(vec3(.105,.108,.118),vec3(.185,.18,.176),smoothstep(.3,.72,patches))*(.45+tone*1.15);
  // Rectangular repairs in fresher tar.
  vec2 cell=floor(p/vec2(7.,5.)),f=fract(p/vec2(7.,5.));
  float fix=step(.9,tzHash(cell+17.))*step(.12,f.x)*step(f.x,.7)*step(.2,f.y)*step(f.y,.8);
  color*=1.-.26*fix;
  color*=1.-.5*b.a*(1.-fix)-.25*a.a*step(.62,patches);
  rough=.86-.1*tone+.05*patches;
  slope=(a.rg-.5)*.85;
}
void paving(vec2 p,out vec3 color,out float rough,out vec2 slope,float far){
  vec4 a=texture2D(tzPavers,p/3.2);
  float wide=tzFbm(p*.06),stain=tzFbm(p*.41+9.);
  // Slabs were laid in batches: warm limestone, grey concrete and a little rose granite.
  vec3 stone=mix(vec3(.45,.375,.28),vec3(.355,.335,.305),smoothstep(.36,.62,wide));
  stone=mix(stone,vec3(.43,.3,.235),smoothstep(.62,.74,tzNoise(p*.031+40.))*.6);
  color=stone*(.42+a.b*.97)*(.86+.24*stain);
  color=mix(color,vec3(.17,.2,.1),a.a*smoothstep(.55,.75,stain)*.6*(1.-smoothstep(15.,45.,far)));
  rough=.84+.1*a.a-.08*stain;
  slope=(a.rg-.5)*1.1;
}
void yard(vec2 p,float lush,out vec3 color,out float rough,out vec2 slope,float far){
  vec4 a=texture2D(tzTurf,p/2.9),b=texture2D(tzTurf,p.yx/13.+.4);
  float n=tzFbm(p*.12),m=tzFbm(p*.031+5.),fine=tzNoise(p*1.7);
  float blade=mix(a.b,.42,smoothstep(12.,60.,far))*.7+b.b*.42;
  float cover=smoothstep(.3,.56,lush*.8+n*.5+(fine-.5)*.2);
  vec3 dry=mix(vec3(.33,.275,.125),vec3(.215,.235,.095),m);
  vec3 fresh=mix(vec3(.075,.17,.04),vec3(.155,.24,.06),n);
  vec3 grass=mix(dry,fresh,smoothstep(.22,.7,lush+(m-.5)*.6))*(.3+blade*1.4);
  vec3 soil=mix(vec3(.36,.275,.185),vec3(.265,.2,.14),m)*(.55+a.a*.55+b.a*.42);
  color=mix(soil,grass,cover);
  rough=.96;
  slope=(a.rg-.5)*.7;
}`;
