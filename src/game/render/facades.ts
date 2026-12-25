import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { partitionInstances } from '../cityMeshes';
import type { BuildingBlockSpec } from '../tarazMapData';

// Thirteen thousand ordinary buildings from two boxes and one shader. The shader reads the size
// and place of each box and draws a panel block, a brick block, a plaster block or a village house.
const HOUSE = 9;
const hash = (n: number) => {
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

/** Walls reach below the pavement, so no light leaks in under them. */
const FOOT = 0.3;
const VERTEX = `
#define FOOT ${FOOT}
varying vec2 vWall;varying vec3 vFace;varying vec3 vStyle;
`;
const WALL_GLSL = /* glsl */ `
float tzRect(vec2 p,vec2 lo,vec2 hi,vec2 aa){
  vec2 a=smoothstep(lo-aa,lo+aa,p)*(1.-smoothstep(hi-aa,hi+aa,p));return a.x*a.y;
}`;
// vWall: metres along and up the wall. vFace: width, height, side. vStyle: style, seed, house.
const WALL_BODY = /* glsl */ `
float tzGlass=0.;vec3 tzGlow=vec3(0.);
if(vFace.z>=0.){
  bool house=vStyle.z>.5;
  float floors=house?max(1.,floor(vFace.y/3.4)):max(1.,floor(vFace.y/3.+.35));
  float columns=max(1.,floor(vFace.x/(house?3.7:3.2)+.35));
  vec2 size=vec2(vFace.x/columns,vFace.y/floors);
  vec2 cell=floor(vWall/size),p=vWall-cell*size;
  vec2 aa=fwidth(vWall)*.6+.002;
  float near=1.-smoothstep(.02,.11,max(aa.x,aa.y));
  float seed=vStyle.y*91.+vFace.z*13.;
  float pick=tzHash(cell+seed),pick2=tzHash(cell*1.7+seed+31.);
  vec3 wall=diffuseColor.rgb;
  float stain=tzFbm(vWall*vec2(.55,.24)+seed);
  float runs=tzNoise(vec2(vWall.x*2.3+seed,vWall.y*.13));
  wall*=.83+.27*stain;
  float ground=step(cell.y,.5);
  if(house){
    // Whitewashed base, painted corner boards.
    float base=1.-smoothstep(.55-aa.y,.55+aa.y,vWall.y);
    wall=mix(wall,vec3(.24,.23,.225),base*.8);
    float corner=1.-smoothstep(.3-aa.x,.3+aa.x,min(vWall.x,vFace.x-vWall.x));
    wall=mix(wall,vec3(.78,.76,.7),corner*.6*(1.-base));
    if(vStyle.x>.62){
      vec2 b=vec2(vWall.x/.26+.5*mod(floor(vWall.y/.085),2.),vWall.y/.085);
      vec2 f=abs(fract(b)-.5);
      float mortar=smoothstep(.4,.47,max(f.x*1.02,f.y))*near;
      wall=mix(vec3(.4,.185,.12)*(.8+.35*tzHash(floor(b)))*(.8+.3*stain),vec3(.5,.45,.38),mortar*.7);
      wall=mix(wall,vec3(.24,.23,.225),base*.8);
    }
  }else if(vStyle.x<.42){
    // Prefabricated panels: open joints, each slab cast in a slightly different tone.
    wall*=.93+.14*tzHash(cell+seed+5.);
    vec2 d=min(p,size-p);
    float joint=1.-smoothstep(.018,.045+max(aa.x,aa.y),min(d.x,d.y));
    wall*=1.-.38*joint*mix(.35,1.,near);
    wall*=1.-.1*near*tzNoise(vWall*19.);
  }else if(vStyle.x<.72){
    // Silicate and red brick with pale bands between the floors.
    vec2 b=vec2(vWall.x/.27+.5*mod(floor(vWall.y/.09),2.),vWall.y/.09);
    vec2 f=abs(fract(b)-.5);
    float mortar=smoothstep(.39,.47,max(f.x*1.02,f.y))*near;
    vec3 brick=vStyle.x<.58?vec3(.46,.24,.155):vec3(.6,.52,.41);
    wall=brick*(.82+.3*tzHash(floor(b))*near+.15*(1.-near))*(.82+.28*stain);
    wall=mix(wall,vec3(.55,.52,.47),mortar*.55);
    float band=1.-smoothstep(.16-aa.y,.16+aa.y,p.y);
    wall=mix(wall,vec3(.66,.62,.54),band*.85);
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
  }
  if(!house){
    float plinth=1.-smoothstep(.62-aa.y,.62+aa.y,vWall.y);
    wall=mix(wall,vec3(.2,.19,.18),plinth*.8);
  }
  // Rain draws dust down from the eaves and splashes soil up from the ground.
  wall*=1.-.26*smoothstep(.45,.9,runs)*smoothstep(0.,vFace.y,vWall.y);
  wall=mix(wall,vec3(.27,.215,.15),.34*exp(-vWall.y*1.5)*(.5+stain));

  // Openings, in metres inside the cell.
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
  float frameWidth=.075;
  vec2 fl=lo+frameWidth,fh=hi-frameWidth;
  float inner=tzRect(p,fl,fh,aa);
  // Sill, lintel and the shadow the reveal throws on the glass.
  float sill=door?0.:tzRect(p,vec2(lo.x-.1,lo.y-.11),vec2(hi.x+.1,lo.y),aa);
  float under=door?0.:tzRect(p,vec2(lo.x-.05,lo.y-.5),vec2(hi.x+.05,lo.y-.11),aa+vec2(.0,.16));
  wall*=1.-.24*under;
  wall=mix(wall,vec3(.6,.58,.53),sill);
  if(house&&!door){
    // Carved surround in turquoise, white or blue, with open shutters.
    vec3 trim=pick2>.0&&vStyle.y>.66?vec3(.05,.33,.36):vStyle.y>.33?vec3(.74,.73,.68):vec3(.1,.22,.42);
    float surround=tzRect(p,lo-.13,hi+vec2(.13,.2),aa)*(1.-open);
    wall=mix(wall,trim,surround);
    float wing=(tzRect(p,vec2(lo.x-.62,lo.y),vec2(lo.x-.15,hi.y),aa)+tzRect(p,vec2(hi.x+.15,lo.y),vec2(hi.x+.62,hi.y),aa))*step(.4,vStyle.x);
    float slat=.82+.18*step(.5,fract(p.y*9.))*near;
    wall=mix(wall,trim*.82*slat,wing);
  }
  vec3 frame=door?vec3(.21,.12,.075)*(house?1.:.8):vec3(.68,.68,.66);
  if(!door&&vStyle.y>.8)frame=vec3(.17,.1,.065);
  float bar=1.-smoothstep(.026,.03+aa.x,abs(p.x-(pick2>.5?mid:mid+half_*.3)));
  float vent=(1.-smoothstep(.022,.026+aa.y,abs(p.y-(lo.y+(hi.y-lo.y)*.68))))*step(mid+(pick2>.5?0.:half_*.3),p.x);
  if(shopfront){bar=1.-smoothstep(.026,.03+aa.x,abs(abs(p.x-mid)-half_*.36));vent=0.;}
  if(door){bar=1.;vent=0.;}
  tzGlass=open*inner*(1.-clamp(bar+vent,0.,1.));
  // Behind the glass: curtains, a lit ceiling, a dark room.
  vec2 q=clamp((p-lo)/(hi-lo),0.,1.);
  float drape=smoothstep(.16+.2*pick,.1+.2*pick,min(q.x,1.-q.x)*(1.1+.4*q.y));
  float fold=.78+.22*sin(p.x*46.+pick*9.)*near;
  vec3 fabric=mix(vec3(.62,.57,.48),mix(vec3(.45,.2,.16),vec3(.2,.34,.36),pick2),step(.6,pick))*fold;
  vec3 room=mix(vec3(.035,.045,.055),vec3(.09,.08,.07),q.y);
  room=mix(room,fabric*.42,drape*step(.25,pick));
  float reveal=1.-.55*(1.-smoothstep(0.,.17,hi.y-p.y))-.3*(1.-smoothstep(0.,.12,p.x-lo.x));
  vec3 glass=room+vec3(.02,.035,.045);
  vec3 leaf=frame;
  if(door){
    vec2 k=abs(q-vec2(.5,.28))-vec2(.3,.17),k2=abs(q-vec2(.5,.7))-vec2(.3,.17);
    float groove=1.-smoothstep(.0,.035,min(abs(max(k.x,k.y)),abs(max(k2.x,k2.y))));
    leaf*=1.-.4*groove*near;
  }
  diffuseColor.rgb=mix(wall,mix(leaf*reveal,glass*reveal,tzGlass),open);
  // Evening: some rooms are lit warm, a few by a television, stairwells stay on.
  float on=step(shopfront?.25:house?.42:.55,fract(pick*7.31+vStyle.y));
  vec3 lampTone=pick2>.93?vec3(.32,.6,1.):mix(vec3(1.,.5,.17),vec3(1.,.72,.4),pick2);
  float interior=.35+.65*q.y+.25*exp(-pow((q.x-.5)*3.,2.));
  tzGlow=lampTone*on*interior*mix(1.,.6*fold,drape)*(.45+.75*pick)*uAir.x*tzGlass*(shopfront?2.6:1.9);
}
`;

export function wallMaterial() {
  const m = new T.MeshStandardMaterial({ roughness: 0.9 });
  m.name = 'facade';
  m.onBeforeCompile = (s) => {
    s.vertexShader = (VERTEX + s.vertexShader).replace(
      '#include <uv_vertex>',
      `#include <uv_vertex>
      vec3 dims=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
      float wide=abs(normal.x)>.5?dims.z:dims.x;
      dims.y-=FOOT;
      vWall=uv*vec2(wide,dims.y+FOOT)-vec2(0.,FOOT);
      vFace=vec3(wide,dims.y,abs(normal.y)>.5?-9.:normal.z>.5?0.:normal.z<-.5?1.:normal.x>0.?2.:3.);
      vec2 lot=instanceMatrix[3].xz;
      vStyle=vec3(fract(sin(lot.x*.37+lot.y*1.31)*43.7585),fract(sin(lot.x*1.7-lot.y*.61)*91.37),step(dims.y,${HOUSE.toFixed(1)}));`
    );
    s.fragmentShader = s.fragmentShader
      .replace('void main() {', `\n${VERTEX}${WALL_GLSL}\nvoid main() {`)
      .replace('#include <alphamap_fragment>', `${WALL_BODY}\n#include <alphamap_fragment>`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(roughness,.09,tzGlass);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=tzGlass*.35;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=tzGlow;\n#include <emissivemap_fragment>');
  };
  m.customProgramCacheKey = () => 'taraz-facade';
  return m;
}
/** Ribbed sheet metal on pitched roofs, felt and gravel on flat ones. */
export function roofMaterial() {
  const m = new T.MeshStandardMaterial({ roughness: 0.6, metalness: 0.25 });
  m.name = 'roof';
  const vary = 'varying vec3 vRoof;varying vec3 vSlope;';
  m.onBeforeCompile = (s) => {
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
        float wave=sin(along*20.);
        float rust=tzFbm(vRoof.xz*.4+vSlope.z*50.);
        if(vSlope.y>.5){
          diffuseColor.rgb*=(.92+.14*wave*ribs)*(.74+.42*rust);
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.23,.1,.05),smoothstep(.6,.82,rust)*.55);
        }else diffuseColor.rgb*=(.7+.5*rust)*(.9+.2*tzNoise(vRoof.xz*7.));
        #include <alphamap_fragment>`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        'float roughnessFactor=mix(.95,.5+.35*smoothstep(.5,.8,rust),vSlope.y);'
      )
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=metalness*vSlope.y;');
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
    if (peak.getY(i) > 0) peak.setXYZ(i, peak.getX(i) * 0.53, 0.5, peak.getZ(i) * 0.09);
  roofGeo.computeVertexNormals();
  const pitched = lots.filter((b) => b.h < HOUSE),
    flat = lots.filter((b) => b.h >= HOUSE);
  const roofs = new T.InstancedMesh(roofGeo, roofMaterial(), pitched.length);
  // A parapet stands around every flat roof.
  const slabs = new T.InstancedMesh(new T.BoxGeometry(), roofMaterial(), flat.length);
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
      house = b.h < HOUSE,
      walls = house ? WALLS.house : WALLS.block;
    item.rotation.set(0, b.yaw ?? 0, 0);
    item.position.set(b.x, (b.h - FOOT) / 2, b.z);
    item.scale.set(b.w, b.h + FOOT, b.d);
    item.updateMatrix();
    bodies.setMatrixAt(i, item.matrix);
    bodies.setColorAt(i, tint.setHex(walls[Math.floor(seed * walls.length)]));
    if (house) {
      const rise = Math.min(2.7, b.d * 0.26, b.w * 0.26);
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
  const cover = (mesh: T.InstancedMesh, list: BuildingBlockSpec[], house: boolean) =>
    list.forEach((b, i) => {
      const rise = house ? Math.min(2.7, b.d * 0.26, b.w * 0.26) : 0.45,
        over = house ? 1 : 0.35;
      const tones = house ? ROOFS.house : ROOFS.block;
      item.rotation.set(0, b.yaw ?? 0, 0);
      item.position.set(b.x, b.h + rise * 0.5 - 0.05, b.z);
      item.scale.set(b.w + over, rise, b.d + over);
      item.updateMatrix();
      mesh.setMatrixAt(i, item.matrix);
      mesh.setColorAt(i, tint.setHex(tones[Math.floor(hash(b.x * 3.3 + b.z) * tones.length)]));
    });
  cover(roofs, pitched, true);
  cover(slabs, flat, false);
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
