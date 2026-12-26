import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { partitionInstances } from '../cityMeshes';
import type { BuildingBlockSpec } from '../tarazMapData';
import { withAir } from './atmosphere';

// Thirteen thousand ordinary buildings from two boxes and one shader. The shader reads the size
// and place of each box and draws a panel block, a brick block, a plaster block or a village house.
export const HOUSE = 9;
/** Walls reach below the pavement, so no light leaks in under them. */
const FOOT = 0.3;
export const hash = (n: number) => {
  const s = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return s - Math.floor(s);
};
const styleOf = (b: BuildingBlockSpec) => hash(b.x * 0.37 + b.z * 1.31);

const WALLS = {
  // Limewash with a hint of the blue, ochre and rose found in the old streets.
  house: [0xe8dcc4, 0xd9c7a3, 0xcfdcd9, 0xe3c9a2, 0xbfd3dc, 0xdbb79a, 0xeee6d6, 0xc8b190, 0xa9c4c0],
  block: [0xd8cfbd, 0xc9c6bf, 0xd9c49c, 0xbfc6c4, 0xe0d3ba, 0xcdb596, 0xd2bfae, 0xb9c4cc],
};
const ROOFS = {
  house: [0x8c3f2c, 0x5e6e73, 0x3f6b58, 0x8b8a84, 0x355f82, 0xa6563a, 0x6f4a39, 0x9a9488],
  block: [0x5a5752, 0x6a655c, 0x4f5254],
};
export const wallColor = (b: BuildingBlockSpec) => {
  const list = b.h < HOUSE ? WALLS.house : WALLS.block;
  return list[Math.floor(styleOf(b) * list.length)];
};
export const roofColor = (b: BuildingBlockSpec) => {
  const list = b.h < HOUSE ? ROOFS.house : ROOFS.block;
  return list[Math.floor(hash(b.x * 3.3 + b.z) * list.length)];
};
export const roofRise = (b: BuildingBlockSpec) =>
  b.h < HOUSE ? Math.min(2.7, b.d * 0.26, b.w * 0.26) : 0.45;

const VERTEX = `
#define FOOT ${FOOT}
varying vec2 vWall;
// Constant across a wall. Interpolated, they would differ in the last digit from pixel to pixel,
// and the random numbers drawn from them would turn into static.
flat varying vec3 vFace;flat varying vec3 vStyle;
`;
/** Where on which wall we are, in metres. Reads the instance matrix of a unit box. */
export const WALL_PLACE = /* glsl */ `
      vec3 dims=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
      float wide=abs(normal.x)>.5?dims.z:dims.x;
      dims.y-=FOOT;
      vWall=uv*vec2(wide,dims.y+FOOT)-vec2(0.,FOOT);
      vFace=vec3(wide,dims.y,abs(normal.y)>.5?-9.:normal.z>.5?0.:normal.z<-.5?1.:normal.x>0.?2.:3.);
      vec2 lot=instanceMatrix[3].xz;
      vStyle=vec3(fract(sin(lot.x*.37+lot.y*1.31)*43.7585),fract(sin(lot.x*1.7-lot.y*.61)*91.37),step(dims.y,${HOUSE.toFixed(1)}));`;
export const WALL_VARY = VERTEX;
export const WALL_GLSL = /* glsl */ `
float tzRect(vec2 p,vec2 lo,vec2 hi,vec2 aa){
  vec2 a=smoothstep(lo-aa,lo+aa,p)*(1.-smoothstep(hi-aa,hi+aa,p));return a.x*a.y;
}`;
// vWall: metres along and up the wall. vFace: width, height, side. vStyle: style, seed, house.
/** Floors, windows, doors and lit rooms. Near and far houses share it, so nothing jumps. */
export const WALL_LAYOUT = /* glsl */ `
  bool house=vStyle.z>.5;
  float floors=house?max(1.,floor(vFace.y/3.4)):max(1.,floor(vFace.y/3.+.35));
  float columns=max(1.,floor(vFace.x/(house?3.7:3.2)+.35));
  vec2 size=vec2(vFace.x/columns,vFace.y/floors);
  vec2 cell=floor(vWall/size),p=vWall-cell*size;
  vec2 aa=fwidth(vWall)*.6+.002;
  float seed=vStyle.y*91.+vFace.z*13.;
  float pick=tzHash(cell+seed),pick2=tzHash(cell*1.7+seed+31.);
  float ground=step(cell.y,.5);
  bool shopfront=!house&&ground>.5&&vStyle.x>.72;
  bool door=ground>.5&&vFace.z<1.5&&(house?cell.x==floor(columns*vStyle.y):mod(cell.x,4.)==2.)&&!shopfront;
  float half_=(house?.62:(pick2>.7?.62:.82));
  if(shopfront)half_=size.x*.5-.28;
  half_=min(half_,size.x*.5-.3);
  float mid=size.x*.5;
  vec2 lo=vec2(mid-half_,shopfront?.62:house?1.25:.95),hi=vec2(mid+half_,shopfront?2.7:house?2.75:2.42);
  if(door){lo=vec2(mid-.62,.0);hi=vec2(mid+.62,2.25);}
  hi.y=min(hi.y,size.y-.3);
  float open=tzRect(p,lo,hi,aa);
  // Evening: some rooms are lit warm, a few by a television, stairwells stay on.
  float on=step(shopfront?.25:house?.42:.55,fract(pick*7.31+vStyle.y));
  vec3 lampTone=pick2>.93?vec3(.32,.6,1.):mix(vec3(1.,.5,.17),vec3(1.,.72,.4),pick2);
`;
const WALL_BODY = /* glsl */ `
float tzGlass=0.,tzRoughWall=.9,tzHeight=0.;vec3 tzGlow=vec3(0.);vec2 tzTilt=vec2(0.);
if(vFace.z>=0.){
  ${WALL_LAYOUT}
  vec4 clay=texture2D(tzBrick,vWall/4.32+vStyle.xy);
  vec4 render_=texture2D(tzPlaster,vWall/4.+vStyle.yx*7.);
  float near=1.-smoothstep(.02,.11,max(aa.x,aa.y));
  vec3 wall=diffuseColor.rgb;
  float stain=tzFbm(vWall*vec2(.55,.24)+seed);
  float runs=tzNoise(vec2(vWall.x*2.3+seed,vWall.y*.13));
  wall*=(.83+.27*stain)*(.8+.4*render_.b)*(1.-.16*render_.a);
  tzTilt=(render_.rg-.5)*.9;tzRoughWall=.93-.16*render_.b+.05*render_.a;
  if(house){
    // Whitewashed base, painted corner boards.
    if(vStyle.x>.62){
      wall=mix(vec3(.4,.185,.12)*(.55+.9*clay.b)*(.8+.3*stain),vec3(.5,.45,.38),clay.a*.72);
      tzTilt=(clay.rg-.5)*1.5;tzRoughWall=.84+.12*clay.a;
    }
    float base=1.-smoothstep(.55-aa.y,.55+aa.y,vWall.y);
    wall=mix(wall,vec3(.24,.23,.225)*(.8+.4*render_.b),base*.8);
    float corner=1.-smoothstep(.3-aa.x,.3+aa.x,min(vWall.x,vFace.x-vWall.x));
    wall=mix(wall,vec3(.78,.76,.7),corner*.6*(1.-base));
    tzHeight+=.05*base+.03*corner;
  }else if(vStyle.x<.42){
    // Prefabricated panels: open joints, each slab cast in a slightly different tone.
    wall*=.93+.14*tzHash(cell+seed+5.);
    vec2 d=min(p,size-p);
    float joint=1.-smoothstep(.018,.045+max(aa.x,aa.y),min(d.x,d.y));
    wall*=1.-.38*joint*mix(.35,1.,near);
    tzHeight-=.02*joint;
  }else if(vStyle.x<.72){
    // Silicate and red brick with pale bands between the floors.
    vec3 brick=vStyle.x<.58?vec3(.46,.24,.155):vec3(.6,.52,.41);
    wall=mix(brick*(.6+.8*clay.b)*(.82+.28*stain),vec3(.55,.52,.47),clay.a*.6);
    tzTilt=(clay.rg-.5)*1.5;tzRoughWall=.82+.13*clay.a;
    float band=1.-smoothstep(.16-aa.y,.16+aa.y,p.y);
    wall=mix(wall,vec3(.66,.62,.54)*(.85+.3*render_.b),band*.85);
    tzHeight+=.04*band;
  }else{
    // Plaster with pilasters and an ornament of the steppe under the eaves.
    float pil=1.-smoothstep(.2-aa.x,.2+aa.x,min(p.x,size.x-p.x));
    wall*=1.+.13*pil;
    float line=1.-smoothstep(.05,.09+aa.y,abs(p.y-.12));
    wall*=1.-.2*line*(1.-pil);
    float top=vFace.y-vWall.y;
    float frieze=tzRect(vec2(vWall.x,top),vec2(-1.,.25),vec2(1e3,.85),aa);
    vec2 o=vec2(fract(vWall.x/.9)-.5,(top-.55)/.6);
    float horn=1.-smoothstep(.05,.1+aa.x,abs(length(vec2(abs(o.x)-.22,o.y*.7))-.14));
    wall=mix(wall,mix(vec3(.03,.25,.27),vec3(.8,.72,.55),horn*near),frieze*.85);
    tzHeight+=.07*pil+.02*horn*frieze;
  }
  if(!house){
    float plinth=1.-smoothstep(.62-aa.y,.62+aa.y,vWall.y);
    wall=mix(wall,vec3(.2,.19,.18)*(.8+.4*render_.b),plinth*.8);
    tzHeight+=.05*plinth;
  }
  // Rain draws dust down from the eaves and splashes soil up from the ground.
  wall*=1.-.26*smoothstep(.45,.9,runs)*smoothstep(0.,vFace.y,vWall.y);
  wall=mix(wall,vec3(.27,.215,.15),.34*exp(-vWall.y*1.5)*(.5+stain));

  float frameWidth=.075;
  float inner=tzRect(p,lo+frameWidth,hi-frameWidth,aa);
  float sill=door?0.:tzRect(p,vec2(lo.x-.1,lo.y-.11),vec2(hi.x+.1,lo.y),aa);
  float under=door?0.:tzRect(p,vec2(lo.x-.05,lo.y-.5),vec2(hi.x+.05,lo.y-.11),aa+vec2(.0,.16));
  wall*=1.-.24*under;
  wall=mix(wall,vec3(.6,.58,.53),sill);
  tzHeight+=.09*sill;
  if(house&&!door){
    // Carved surround in turquoise, white or blue, with open shutters.
    vec3 trim=pick2>.0&&vStyle.y>.66?vec3(.05,.33,.36):vStyle.y>.33?vec3(.74,.73,.68):vec3(.1,.22,.42);
    float surround=tzRect(p,lo-.13,hi+vec2(.13,.2),aa)*(1.-open);
    wall=mix(wall,trim,surround);
    float wing=(tzRect(p,vec2(lo.x-.62,lo.y),vec2(lo.x-.15,hi.y),aa)+tzRect(p,vec2(hi.x+.15,lo.y),vec2(hi.x+.62,hi.y),aa))*step(.4,vStyle.x);
    float slat=abs(fract(p.y*9.)-.5)*2.;
    wall=mix(wall,trim*(.68+.22*slat*near),wing);
    tzHeight+=.035*surround+wing*(.04+.012*slat*near);
    tzRoughWall=mix(tzRoughWall,.55,max(surround,wing));
  }
  vec3 frame=door?vec3(.21,.12,.075)*(house?1.:.8):vec3(.68,.68,.66);
  if(!door&&vStyle.y>.8)frame=vec3(.17,.1,.065);
  float bar=1.-smoothstep(.026,.03+aa.x,abs(p.x-(pick2>.5?mid:mid+half_*.3)));
  float vent=(1.-smoothstep(.022,.026+aa.y,abs(p.y-(lo.y+(hi.y-lo.y)*.68))))*step(mid+(pick2>.5?0.:half_*.3),p.x);
  if(shopfront){bar=1.-smoothstep(.026,.03+aa.x,abs(abs(p.x-mid)-half_*.36));vent=0.;}
  if(door){bar=1.;vent=0.;}
  tzGlass=open*inner*(1.-clamp(bar+vent,0.,1.));
  // The wall is thirteen centimetres thick around a window. The sun decides where that shades it.
  vec3 across=normalize(cross(viewMatrix[1].xyz,tzFlat)),ray=normalize(vViewPosition);
  vec3 toSun=(viewMatrix*vec4(uSun,0.)).xyz;float square=max(.12,dot(toSun,tzFlat));
  vec2 slide=vec2(dot(toSun,across),uSun.y)/square*.13;
  float shaded=open*(1.-tzRect(p+slide,lo,hi,aa+.012));
  // A room with side walls, a ceiling and a floor, seen in true perspective.
  vec3 into=vec3(-dot(ray,across),-dot(ray,viewMatrix[1].xyz),max(.05,dot(ray,tzFlat)));
  vec3 box_=vec3(size.x,size.y,3.6);
  vec2 wallAt=(vec2(into.x>0.?box_.x:0.,into.y>0.?box_.y:0.)-p)/(abs(into.xy)+1e-4)*sign(into.xy+1e-6);
  float back=box_.z/into.z,reach=min(back,min(abs(wallAt.x),abs(wallAt.y)));
  vec3 hit=vec3(p,0.)+into*reach;
  vec3 paper=mix(vec3(.5,.43,.32),mix(vec3(.3,.42,.4),vec3(.5,.3,.26),pick),step(.5,pick2));
  vec3 inside=paper;
  if(abs(wallAt.y)<=reach+1e-3)inside=into.y>0.?vec3(.68,.66,.6):vec3(.26,.16,.1);
  // Something stands against the back wall: a cupboard, a sofa, a picture.
  if(back<=reach+1e-3){
    float piece=tzRect(hit.xy,vec2(.35+pick*.8,0.),vec2(1.3+pick*.9,.8+1.2*step(.55,pick2)),vec2(.02));
    inside=mix(inside,vec3(.19,.11,.07)*(.7+.6*pick2),piece);
  }
  float depthShade=exp(-hit.z*.42);
  float bulb=1./(1.+1.3*dot(hit-vec3(size.x*.5,size.y-.5,1.7),hit-vec3(size.x*.5,size.y-.5,1.7)));
  vec2 q=clamp((p-lo)/(hi-lo),0.,1.);
  float drape=smoothstep(.16+.2*pick,.1+.2*pick,min(q.x,1.-q.x)*(1.1+.4*q.y));
  float fold=.78+.22*sin(p.x*46.+pick*9.)*near;
  vec3 fabric=mix(vec3(.62,.57,.48),mix(vec3(.45,.2,.16),vec3(.2,.34,.36),pick2),step(.6,pick))*fold;
  vec3 room=mix(vec3(.045,.05,.055),inside*.2*depthShade,near);
  room=mix(room,fabric*.42,drape*step(.25,pick));
  vec3 leaf=frame;
  if(door){
    vec2 k=abs(q-vec2(.5,.28))-vec2(.3,.17),k2=abs(q-vec2(.5,.7))-vec2(.3,.17);
    float groove=1.-smoothstep(.0,.035,min(abs(max(k.x,k.y)),abs(max(k2.x,k2.y))));
    leaf*=1.-.4*groove*near;tzHeight-=.02*groove*open;
  }
  float dim=1.-.52*shaded;
  diffuseColor.rgb=mix(wall,mix(leaf*dim,room+vec3(.012,.02,.026),tzGlass),open);
  tzHeight=mix(tzHeight,-.13+.03*(1.-inner)+.03*clamp(bar+vent,0.,1.),open);
  tzTilt*=1.-open;tzRoughWall=mix(tzRoughWall,door?.55:.38,open);
  tzRoughWall=mix(tzRoughWall,.05,tzGlass);
  // By lamplight the room itself is visible, with the lamp under its ceiling.
  vec3 glowing=mix(vec3(.5),inside*(bulb*5.+.16),near);
  tzGlow=lampTone*on*mix(glowing,fabric*1.2,drape)*(.5+.75*pick)*uAir.x*tzGlass*(shopfront?3.6:2.7);
  tzHeight*=near;
}
`;

export function wallMaterial() {
  const m = new T.MeshStandardMaterial({ roughness: 0.9 });
  m.name = 'facade';
  m.onBeforeCompile = (s) => {
    withAir(s);
    s.vertexShader = (VERTEX + s.vertexShader).replace('#include <uv_vertex>', `#include <uv_vertex>${WALL_PLACE}`);
    s.fragmentShader = s.fragmentShader
      .replace(
        'void main() {',
        `\n${VERTEX}${WALL_GLSL}\nuniform sampler2D tzBrick;uniform sampler2D tzPlaster;\nvoid main() {\nvec3 tzFlat=normalize(vNormal);`
      )
      .replace('#include <alphamap_fragment>', `${WALL_BODY}\n#include <alphamap_fragment>`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=vFace.z>=0.?tzRoughWall:.9;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=tzGlass*.35;')
      .replace(
        '#include <normal_fragment_maps>',
        `if(vFace.z>=0.){
          normal=tzBump(normal,-vViewPosition,tzHeight);
          normal=tzRelief(normal,-vViewPosition,vWall,tzTilt);
        }`
      )
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=tzGlow;\n#include <emissivemap_fragment>');
  };
  m.customProgramCacheKey = () => 'taraz-facade';
  return m;
}
/** Ribbed sheet metal on pitched roofs, felt and gravel on flat ones. */
export function roofMaterial() {
  const m = new T.MeshStandardMaterial({ roughness: 0.6, metalness: 0.25 });
  m.name = 'roof';
  const vary = 'varying vec3 vRoof;flat varying vec3 vSlope;';
  m.onBeforeCompile = (s) => {
    withAir(s);
    s.vertexShader = (vary + '\n' + s.vertexShader).replace(
      '#include <uv_vertex>',
      `#include <uv_vertex>
      vec3 dims=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
      vRoof=position*dims;vSlope=vec3(abs(normal.x)*dims.y*2.>abs(normal.z)*dims.y?1.:0.,step(.6,dims.y),fract(instanceMatrix[3].x*.37));`
    );
    s.fragmentShader = s.fragmentShader
      .replace('void main() {', `${vary}\nvoid main() {`)
      .replace(
        '#include <alphamap_fragment>',
        `float along=vSlope.x>.5?vRoof.z:vRoof.x;
        float ribs=1.-smoothstep(.02,.16,fwidth(along));
        float wave=sin(along*20.),tzRib=0.;
        float rust=tzFbm(vRoof.xz*.4+vSlope.z*50.),fleck=tzFbm(vRoof.xz*3.1+vSlope.z*9.);
        if(vSlope.y>.5){
          tzRib=.016*wave*ribs;
          diffuseColor.rgb*=(.92+.1*wave*ribs)*(.74+.42*rust)*(.9+.2*fleck);
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.23,.1,.05),smoothstep(.55,.72,rust+(fleck-.5)*.3)*.6);
        }else{
          diffuseColor.rgb*=(.7+.5*rust)*(.8+.4*fleck);
          tzRib=.01*fleck*ribs;
        }
        #include <alphamap_fragment>`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        'float roughnessFactor=mix(.95,.42+.45*smoothstep(.45,.7,rust+(fleck-.5)*.3),vSlope.y);'
      )
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=metalness*vSlope.y;')
      .replace('#include <normal_fragment_maps>', 'normal=tzBump(normal,-vViewPosition,tzRib);');
  };
  m.customProgramCacheKey = () => 'taraz-roof';
  return m;
}

/** Slab, three-sided parapet and glazing of one balcony, standing on its slab, back at z = 0. */
function balconyGeometry() {
  const parts: T.BufferGeometry[] = [];
  const box = (x: number, y: number, z: number, w: number, h: number, d: number, c: number) => {
    const g = new T.BoxGeometry(w, h, d).translate(x, y, z),
      tint = new T.Color(c);
    const n = g.attributes.position.count;
    g.setAttribute(
      'color',
      new T.Float32BufferAttribute(
        Array.from({ length: n }, () => tint.toArray()).flat(),
        3
      )
    );
    parts.push(g);
  };
  box(0, 0, 0.55, 2.7, 0.14, 1.1, 0xb8b2a6);
  box(0, 0.55, 1.06, 2.7, 0.96, 0.06, 0xffffff);
  for (const x of [-1.32, 1.32]) {
    box(x, 0.55, 0.53, 0.06, 0.96, 1.02, 0xe8e8e8);
    box(x, 1.72, 1.06, 0.06, 1.4, 0.06, 0xdddddd);
  }
  box(0, 1.06, 1.06, 2.74, 0.07, 0.12, 0x9a958b);
  return mergeGeometries(parts)!;
}
/** A box whose top is drawn in to a ridge. Shared by the near and the far city. */
export const RIDGE: [number, number] = [0.53, 0.09];
export interface Residential {
  /** Walls and roofs. The chase camera collides with these. */
  blocks: T.InstancedMesh[];
  /** Balconies, chimneys and porches. Drawn only near the camera. */
  details: T.InstancedMesh[];
}
export function residentialBlocks(lots: BuildingBlockSpec[]): Residential {
  const bodies = new T.InstancedMesh(new T.BoxGeometry(), wallMaterial(), lots.length);
  const roofGeo = new T.BoxGeometry(),
    peak = roofGeo.attributes.position;
  for (let i = 0; i < peak.count; i++)
    if (peak.getY(i) > 0) peak.setXYZ(i, peak.getX(i) * RIDGE[0], 0.5, peak.getZ(i) * RIDGE[1]);
  roofGeo.computeVertexNormals();
  const pitched = lots.filter((b) => b.h < HOUSE),
    flat = lots.filter((b) => b.h >= HOUSE);
  const metal = roofMaterial();
  const roofs = new T.InstancedMesh(roofGeo, metal, pitched.length);
  // A parapet stands around every flat roof.
  const slabs = new T.InstancedMesh(new T.BoxGeometry(), metal, flat.length);
  const item = new T.Object3D(),
    tint = new T.Color();
  const balconies: [T.Matrix4, number][] = [],
    boxes: [T.Matrix4, number][] = [];
  const add = (
    b: BuildingBlockSpec,
    list: [T.Matrix4, number][],
    u: number,
    y: number,
    v: number,
    size: [number, number, number],
    color: number,
    turn = 0
  ) => {
    const yaw = b.yaw ?? 0,
      c = Math.cos(yaw),
      s = Math.sin(yaw);
    item.position.set(b.x + u * c + v * s, y, b.z - u * s + v * c);
    item.rotation.set(0, yaw + turn, 0);
    item.scale.set(...size);
    item.updateMatrix();
    list.push([item.matrix.clone(), color]);
  };
  const paints = [0xd8d2c4, 0x7ea9b0, 0xc9a36a, 0xa9b7a0, 0xb06a4c, 0x8fa3b8];
  lots.forEach((b, i) => {
    const seed = styleOf(b),
      house = b.h < HOUSE;
    item.rotation.set(0, b.yaw ?? 0, 0);
    item.position.set(b.x, (b.h - FOOT) / 2, b.z);
    item.scale.set(b.w, b.h + FOOT, b.d);
    item.updateMatrix();
    bodies.setMatrixAt(i, item.matrix);
    bodies.setColorAt(i, tint.setHex(wallColor(b)));
    if (house) {
      const rise = roofRise(b);
      if (seed < 0.7)
        add(b, boxes, b.w * (0.12 + seed * 0.2), b.h + rise * 0.75, b.d * 0.1, [0.5, 1.5, 0.5], 0x8d5a45);
      // A small porch over the side door.
      if (b.w > 7 && seed > 0.3) add(b, boxes, 0, 2.62, b.d / 2 + 0.55, [2.1, 0.1, 1.2], 0x6b5747);
      return;
    }
    const floors = Math.max(1, Math.floor(b.h / 3 + 0.35)),
      rise = b.h / floors;
    const columns = Math.max(1, Math.floor(b.w / 3.2 + 0.35)),
      step = b.w / columns;
    const paint = paints[Math.floor(hash(b.z) * paints.length)];
    for (const side of [1, -1])
      for (let c = 0; c < columns; c++) {
        const u = (c + 0.5) * step - b.w / 2;
        if (side === 1 && c % 4 === 2) {
          add(b, boxes, u, 2.55, b.d / 2 + 0.7, [2.2, 0.14, 1.4], 0x9c968a);
          continue;
        }
        if (step < 2.85 || c % 4 !== (side === 1 ? 0 : 1)) continue;
        for (let f = 1; f < floors; f++) {
          const own = hash(b.x + c * 3.1 + f * 7.7 + side);
          add(
            b,
            balconies,
            u * side,
            f * rise + 0.08,
            (side * b.d) / 2,
            [1, 1, 1],
            own > 0.72 ? paints[Math.floor(own * 97) % paints.length] : paint,
            side === 1 ? 0 : Math.PI
          );
        }
      }
    for (let k = 0; k < Math.max(1, Math.floor(b.w / 18)); k++) {
      const u = (k + 0.5) * (b.w / Math.max(1, Math.floor(b.w / 18))) - b.w / 2;
      add(b, boxes, u, b.h + 1.1, 0, [2.6, 1.9, Math.min(2.4, b.d * 0.5)], 0xa39d92);
      add(b, boxes, u + 3.6, b.h + 0.75, b.d * 0.16, [0.7, 1.1, 0.7], 0x7f7a72);
    }
  });
  const cover = (mesh: T.InstancedMesh, list: BuildingBlockSpec[]) =>
    list.forEach((b, i) => {
      const rise = roofRise(b),
        over = b.h < HOUSE ? 1 : 0.35;
      item.rotation.set(0, b.yaw ?? 0, 0);
      item.position.set(b.x, b.h + rise * 0.5 - 0.05, b.z);
      item.scale.set(b.w + over, rise, b.d + over);
      item.updateMatrix();
      mesh.setMatrixAt(i, item.matrix);
      mesh.setColorAt(i, tint.setHex(roofColor(b)));
    });
  cover(roofs, pitched);
  cover(slabs, flat);
  const pack = (g: T.BufferGeometry, m: T.Material, list: [T.Matrix4, number][]) => {
    const mesh = new T.InstancedMesh(g, m, list.length);
    list.forEach(([matrix, color], i) => {
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, tint.setHex(color));
    });
    mesh.castShadow = mesh.receiveShadow = true;
    return partitionInstances(mesh);
  };
  for (const m of [bodies, roofs, slabs]) m.castShadow = m.receiveShadow = true;
  return {
    blocks: [bodies, roofs, slabs].flatMap((m) => partitionInstances(m)),
    details: [
      ...pack(balconyGeometry(), new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }), balconies),
      ...pack(new T.BoxGeometry(), new T.MeshStandardMaterial({ roughness: 0.88 }), boxes),
    ],
  };
}
