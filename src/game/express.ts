import * as T from 'three';
import { enamel, Forge, type V3 } from './forge';
import { withAir } from './render/atmosphere';
import { stationSign } from './station';

// The Astana to Taraz express: a diesel locomotive and four sleeping cars. The front faces -X.
// Everything solid on a carriage is one mesh, and so is all of its glass.
const BLUE = 0x0e4680,
  GOLD = 0xf2ae2e,
  CREAM = 0xf0e6d0,
  ROOF = 0x7f8990,
  DARK = 0x171c23,
  IRON = 0x2b3138,
  STEEL = 0xa9b2b8;

/** Half of the cross-section, from the skirt over the wall to the ridge of the roof. */
const RIB: [y: number, z: number][] = [
  [0.7, 1.45],
  [0.92, 1.57],
  [1.25, 1.62],
  [3.3, 1.62],
  [3.6, 1.585],
  [3.86, 1.46],
  [4.08, 1.22],
  [4.26, 0.82],
  [4.36, 0.4],
  [4.39, 0],
];
const LOW = 0.7,
  TALL = 3.69;
/** Shape of the body along the train: x, height of the roof, half the width, height of the skirt. */
type Hull = [x: number, top: number, half: number, low: number][];
const COACH: Hull = [
  [-9.25, 4.39, 1.62, LOW],
  [9.25, 4.39, 1.62, LOW],
];
const ENGINE: Hull = [
  [-9.8, 1.98, 1.22, 0.86],
  [-9.62, 2.34, 1.42, 0.74],
  [-9.3, 2.74, 1.53, LOW],
  [-8.9, 3.56, 1.58, LOW],
  [-8.45, 4.26, 1.61, LOW],
  [-7.9, 4.39, 1.62, LOW],
  [8, 4.39, 1.62, LOW],
];
function pointAt(hull: Hull, x: number, k: number): V3 {
  let i = 0;
  while (i < hull.length - 2 && hull[i + 1][0] < x) i++;
  const a = hull[i],
    b = hull[i + 1],
    t = T.MathUtils.clamp((x - a[0]) / (b[0] - a[0]), 0, 1),
    mix = (n: 1 | 2 | 3) => a[n] + (b[n] - a[n]) * t;
  // k counts knots of the rib, so 2.5 is half way between the third and the fourth.
  const j = Math.min(RIB.length - 2, Math.floor(k)),
    u = k - j,
    y = RIB[j][0] + (RIB[j + 1][0] - RIB[j][0]) * u,
    z = RIB[j][1] + (RIB[j + 1][1] - RIB[j][1]) * u,
    low = mix(3);
  return [x, low + ((y - LOW) / TALL) * (mix(1) - low), (z / 1.62) * mix(2)];
}
/** Knot at a height of the full cross-section. */
function knot(y: number) {
  let j = 0;
  while (j < RIB.length - 2 && RIB[j + 1][0] < y) j++;
  return j + T.MathUtils.clamp((y - RIB[j][0]) / (RIB[j + 1][0] - RIB[j][0]), 0, 1);
}
/** Part of the skin between two heights, on both sides, `out` metres proud of the body. */
function skin(hull: Hull, y0: number, y1: number, x0: number, x1: number, out = 0) {
  const from = knot(y0),
    to = knot(y1),
    rows = [from];
  for (let k = Math.floor(from) + 1; k < to; k++) rows.push(k);
  rows.push(to);
  const columns = [x0, ...hull.map((h) => h[0]).filter((x) => x > x0 + 0.01 && x < x1 - 0.01), x1],
    pos: number[] = [],
    nor: number[] = [],
    index: number[] = [];
  const u = new T.Vector3(),
    v = new T.Vector3(),
    n = new T.Vector3();
  for (const side of [1, -1]) {
    const base = pos.length / 3;
    for (const x of columns)
      for (const k of rows) {
        const p = pointAt(hull, x, k),
          a = pointAt(hull, Math.max(hull[0][0], x - 0.12), k),
          b = pointAt(hull, Math.min(hull[hull.length - 1][0], x + 0.12), k),
          c = pointAt(hull, x, Math.max(0, k - 0.3)),
          d = pointAt(hull, x, Math.min(RIB.length - 1, k + 0.3));
        u.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
        v.set(d[0] - c[0], d[1] - c[1], d[2] - c[2]);
        n.crossVectors(u, v).normalize();
        pos.push(p[0] + n.x * out, p[1] + n.y * out, (p[2] + n.z * out) * side);
        nor.push(n.x, n.y, n.z * side);
      }
    const w = rows.length;
    for (let i = 0; i < columns.length - 1; i++)
      for (let j = 0; j < w - 1; j++) {
        const a = base + i * w + j,
          b = a + w;
        if (side > 0) index.push(a, b, a + 1, a + 1, b, b + 1);
        else index.push(a, a + 1, b, a + 1, b + 1, b);
      }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
  g.setIndex(index);
  return g;
}
/** The flat wall that closes one end. */
function bulkhead(hull: Hull, end: 0 | 1) {
  const x = hull[end ? hull.length - 1 : 0][0],
    half = RIB.map((_, k) => pointAt(hull, x, k)),
    ring = [...half, ...half.slice(0, -1).reverse().map(([a, y, z]): V3 => [a, y, -z])],
    index: number[] = [];
  for (let i = 1; i < ring.length - 1; i++) end ? index.push(0, i + 1, i) : index.push(0, i, i + 1);
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(ring.flat(), 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/**
 * Carriage windows. Behind the glass the shader builds a small compartment: seats, curtains,
 * a table, and now and then a passenger. At night most of them have the light on.
 */
let panes: T.MeshStandardMaterial | undefined;
function glazing() {
  if (panes) return panes;
  const m = (panes = new T.MeshStandardMaterial({ roughness: 0.05, metalness: 0 }));
  m.name = 'carriage window';
  m.onBeforeCompile = (s) => {
    withAir(s);
    s.vertexShader = ('attribute vec4 pane;varying vec2 vAt;flat varying vec2 vKind;varying vec3 vRay;\n' + s.vertexShader).replace(
      '#include <project_vertex>',
      `#include <project_vertex>
      vAt=pane.xy;vKind=pane.zw;vRay=position-(inverse(modelMatrix)*vec4(cameraPosition,1.)).xyz;vRay.z*=-sign(normal.z+.001);`
    );
    s.fragmentShader = ('varying vec2 vAt;flat varying vec2 vKind;varying vec3 vRay;vec3 tzRoom=vec3(0.);float tzFrame=0.;\n' + s.fragmentShader)
      .replace(
        '#include <map_fragment>',
        `vec3 color=vec3(.012,.016,.02);
        if(vKind.y<.5){
          vec2 p=vAt,q=abs(p)-vec2(.5,.32);
          float edge=length(max(q,0.))+min(max(q.x,q.y),0.)-.16;
          if(edge>.075)discard;
          tzFrame=smoothstep(-.004,.004,edge);
          vec3 d=vec3(vRay.xy,max(.02,vRay.z));
          vec3 wall=vec3(((d.x>0.?.97:-.97)-p.x)/d.x,((d.y>0.?.8:-1.2)-p.y)/d.y,1.95/d.z);
          float t=min(wall.x,min(wall.y,wall.z));
          vec3 hit=vec3(p,0.)+d*t;
          float seed=vKind.x,one=tzHash(vec2(seed,3.)),two=tzHash(vec2(seed,7.));
          vec3 wood=vec3(.34,.19,.09),cloth=one>.5?vec3(.05,.13,.26):vec3(.3,.07,.05);
          vec3 room=wood;
          if(t==wall.z)room=mix(wood*1.1,vec3(.55,.47,.35),step(.1,hit.y))*(abs(hit.x)<.36&&hit.y<.55?.55:1.);
          else if(t==wall.x)room=hit.y<-.05?cloth*(.75+.25*step(.04,fract(hit.z*2.2))):hit.y<.34?wood:vec3(.62,.55,.43);
          else room=d.y>0.?vec3(.78,.72,.6):vec3(.12,.08,.06);
          room*=.5+.5*smoothstep(1.95,.2,hit.z);
          // The table under the window and whoever sits beside it.
          float shelf=(-.36-p.y)/d.y;
          if(shelf>0.&&shelf*d.z<.55&&shelf<t&&abs(p.x+d.x*shelf)<.3)room=vec3(.66,.58,.44);
          vec2 seat=p+d.xy*(.5/d.z);float side=two>.5?1.:-1.;
          for(int i=0;i<2;i++){
            float here=tzHash(vec2(seed,11.+float(i)));
            if(here>.42){
              vec2 at=seat-vec2(side*.62,-.02+here*.06);
              float head=length(at*vec2(1.,.85))-.125,body=length((at+vec2(0.,.52))*vec2(1.,.72))-.27;
              if(min(head,body)<0.)room=head<0.?vec3(.3,.17,.1)*(at.y>.03?.25:1.):mix(vec3(.1,.22,.24),vec3(.42,.16,.07),step(.7,here));
            }
            side=-side;
          }
          // Curtains, drawn open to a different width in every window.
          float open=.3+.24*one,fold=.72+.28*sin(p.x*62.+sin(p.y*3.)*1.2);
          float drape=smoothstep(open,open+.02,abs(p.x)-.1*smoothstep(-.5,.4,p.y)*one);
          room=mix(room,vec3(.6,.45,.25)*fold,drape*.94);
          float on=step(.24,two);
          tzRoom=room*(vec3(1.,.69,.38)*uAir.x*(.06+2.3*on)*(1.-.45*drape)+uSkyColor*.16*(1.-uAir.x))*(1.-tzFrame);
          color=mix(color,mix(vec3(.018),vec3(.42,.44,.45),smoothstep(.035,.045,edge)),tzFrame);
        }
        diffuseColor.rgb=color;`
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(.05,.45,tzFrame);')
      .replace(
        '#include <emissivemap_fragment>',
        'totalEmissiveRadiance+=tzRoom;\n#include <emissivemap_fragment>'
      );
  };
  m.customProgramCacheKey = () => 'taraz-carriage';
  return m;
}
/** Collects panes: rectangles on the side walls, or pieces of the curved skin. */
class Glass {
  private pos: number[] = [];
  private nor: number[] = [];
  private data: number[] = [];
  private index: number[] = [];
  /** A window with its frame, or a plain sheet of dark glass. */
  sheet(x: number, y: number, z: number, w: number, h: number, plain = false, seed = 0) {
    const i = this.pos.length / 3,
      s = Math.sign(z);
    for (const [u, v] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      this.pos.push(x + (u * s * w) / 2, y + (v * h) / 2, z);
      this.nor.push(0, 0, s);
      this.data.push((u * s * w) / 2, (v * h) / 2, seed, plain ? 1 : 0);
    }
    this.index.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  curved(g: T.BufferGeometry) {
    const at = this.pos.length / 3,
      p = g.attributes.position,
      n = g.attributes.normal;
    for (let i = 0; i < p.count; i++) {
      this.pos.push(p.getX(i), p.getY(i), p.getZ(i));
      this.nor.push(n.getX(i), n.getY(i), n.getZ(i));
      this.data.push(0, 0, 0, 1);
    }
    for (const i of g.index!.array) this.index.push(at + i);
    g.dispose();
  }
  mesh() {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('pane', new T.Float32BufferAttribute(this.data, 4));
    g.setIndex(this.index);
    g.computeBoundingSphere();
    const m = new T.Mesh(g, glazing());
    m.name = 'Windows';
    m.receiveShadow = true;
    return m;
  }
}
/** Painted letters on both sides, lit like the paint around them. */
function lettering(text: string, color: string, w: number, h: number, x: number, y: number, z: number) {
  const sign = stationSign(text, color, '', w, h),
    { map } = sign.material;
  sign.material.dispose();
  sign.geometry.dispose();
  const material = new T.MeshStandardMaterial({ map, alphaTest: 0.4, roughness: 0.4 });
  return () =>
    [1, -1].map((side) => {
      const m = new T.Mesh(new T.PlaneGeometry(w, h), material);
      m.position.set(x, y, z * side);
      m.rotation.y = side > 0 ? 0 : Math.PI;
      m.receiveShadow = true;
      return m;
    });
}
/** Side frames, springs, axle boxes and wheels of one bogie. */
function bogie(f: Forge, x: number, axles: number[]) {
  const reach = Math.max(...axles.map(Math.abs));
  for (const z of [-1, 1]) {
    f.ink(IRON, 0.75, 0.2).slab(x, 0.66, z * 1.36, reach * 2 + 1.1, 0.2, 0.14, 0.05);
    f.slab(x, 0.52, z * 1.36, reach * 0.9, 0.3, 0.16, 0.05);
    for (const a of axles) {
      f.ink(DARK, 0.8).slab(x + a, 0.5, z * 1.4, 0.36, 0.36, 0.18, 0.06);
      f.ink(STEEL, 0.35, 0.8).drum(x + a, 0.5, z * 1.5, 0.09, 0.04, 'z', 10);
      f.ink(IRON, 0.55, 0.5).drum(x + a, 0.52, z * 1.1, 0.47, 0.13, 'z', 22);
      f.ink(STEEL, 0.3, 0.85).drum(x + a, 0.52, z * 1.18, 0.45, 0.02, 'z', 22, 0.4);
    }
    for (const s of [-0.3, 0.3]) f.ink(GOLD, 0.6).rod([x + s, 0.38, z * 1.42], [x + s, 0.72, z * 1.42], 0.075, 0.075, 8);
  }
  for (const a of axles) f.ink(IRON, 0.6, 0.4).rod([x + a, 0.52, -1.1], [x + a, 0.52, 1.1], 0.085);
}

function locomotive(shadows: boolean) {
  const group = new T.Group(),
    f = new Forge(),
    glass = new Glass(),
    [front, back] = [ENGINE[0][0], ENGINE[ENGINE.length - 1][0]];
  const band = (y0: number, y1: number, hex: number, rough = 0.27, metal = 0.25) =>
    f.ink(hex, rough, metal).add(skin(ENGINE, y0, y1, front, back));
  band(0.7, 0.95, DARK, 0.7);
  band(0.95, 1.62, BLUE);
  band(1.62, 1.78, GOLD);
  band(1.78, 1.95, CREAM);
  band(1.95, 3.7, BLUE);
  band(3.7, 4.39, 0x3a444d, 0.6);
  f.ink(BLUE, 0.3, 0.25).add(bulkhead(ENGINE, 0));
  f.ink(DARK, 0.8).add(bulkhead(ENGINE, 1));
  // The windscreen wraps around the cab, with a pillar in the middle and wipers below.
  f.ink(DARK, 0.5).add(skin(ENGINE, 3.62, 4.39, -9.32, -8.36, 0.012));
  glass.curved(skin(ENGINE, 3.72, 4.352, -9.24, -8.47, 0.03));
  for (const z of [-0.5, 0.5]) f.ink(DARK, 0.6).rod([-9.33, 2.82, z], [-9.02, 3.42, z * 0.62], 0.014);
  // Lamps: two on the nose and a pair above the windscreen.
  for (const z of [-0.8, 0.8]) {
    f.ink(STEEL, 0.25, 0.9).drum(-9.79, 1.55, z, 0.23, 0.12, 'x', 20);
    f.ink(0xfff1cc, 0.3, 0, 5).drum(-9.86, 1.55, z, 0.17, 0.05, 'x', 20);
    f.ink(0xff3b22, 0.3, 0, 0.35).drum(-9.72, 1.18, z * 1.18, 0.07, 0.1, 'x', 12);
  }
  f.ink(DARK, 0.6).slab(-8.18, 4.5, 0, 0.44, 0.26, 0.86, 0.06);
  for (const z of [-0.2, 0.2]) f.ink(0xfff1cc, 0.3, 0, 6).drum(-8.41, 4.5, z, 0.115, 0.05, 'x', 16);
  for (const side of [-1, 1]) {
    // Cab: side window, door, rails and mirror.
    glass.sheet(-7.28, 2.98, side * 1.632, 1.16, 0.8, true);
    f.ink(STEEL, 0.35, 0.7).slab(-7.28, 2.55, side * 1.64, 1.3, 0.05, 0.05, 0.02);
    f.ink(0x0b3a6c, 0.35, 0.2).slab(-5.86, 2.3, side * 1.625, 0.86, 2.5, 0.05, 0.03);
    glass.sheet(-5.86, 3.02, side * 1.654, 0.56, 0.66, true);
    f.ink(CREAM, 0.4).rod([-6.42, 1.05, side * 1.72], [-6.42, 2.95, side * 1.72], 0.022);
    f.rod([-5.3, 1.05, side * 1.72], [-5.3, 2.95, side * 1.72], 0.022);
    for (const y of [0.3, 0.62]) f.ink(IRON, 0.8).slab(-5.86, y, side * 1.62, 0.8, 0.05, 0.3, 0.02);
    f.ink(DARK, 0.5).slab(-8.02, 3.1, side * 1.78, 0.07, 0.42, 0.2, 0.03);
    // Machine room: three grilles with louvres.
    for (const [x, w] of [
      [-2.7, 3.2],
      [1.2, 3.8],
      [5.1, 3.2],
    ]) {
      f.ink(DARK, 0.75).slab(x, 2.72, side * 1.62, w, 1.16, 0.06, 0.03);
      for (let i = 0; i < 7; i++) f.ink(0x55606a, 0.5, 0.5).box(x, 2.26 + i * 0.155, side * 1.655, w - 0.14, 0.05, 0.05, side * 0.5);
    }
    f.ink(IRON, 0.7, 0.2).slab(0, 0.62, side * 0.6, 5, 0.62, 1.15, 0.14);
    f.ink(STEEL, 0.4, 0.7).rod([-9.74, 1.95, side * 0.3], [-9.74, 1.95, side * 1.08], 0.018);
  }
  // Roof: fans, exhaust, horns.
  for (const x of [2.2, 3.9, 5.6]) {
    f.ink(DARK, 0.7).drum(x, 4.42, 0, 0.72, 0.16, 'y', 24);
    f.ink(0x59636c, 0.5, 0.4).drum(x, 4.51, 0, 0.62, 0.03, 'y', 24);
    for (let i = 0; i < 4; i++) f.ink(DARK, 0.6).box(x, 4.53, 0, 1.2, 0.02, 0.05, 0, (i * Math.PI) / 4);
  }
  f.ink(IRON, 0.8).slab(-0.6, 4.45, 0, 1.9, 0.26, 0.7, 0.06);
  f.ink(DARK, 0.9).box(-0.6, 4.585, 0, 1.5, 0.02, 0.4);
  for (const z of [-0.36, 0.36]) f.ink(STEEL, 0.25, 0.9).rod([-7.1, 4.52, z], [-7.62, 4.54, z], 0.035, 0.11, 12);
  // Underneath: bogies, coupling and the snow plough.
  bogie(f, -5.4, [-1.5, 0, 1.5]);
  bogie(f, 5.4, [-1.5, 0, 1.5]);
  f.ink(DARK, 0.8).slab(-10.0, 1.05, 0, 0.8, 0.34, 0.34, 0.08);
  for (const z of [-1, 1]) f.ink(IRON, 0.7, 0.2).box(-9.72, 0.46, z * 0.68, 0.12, 0.58, 1.5, 0, z * 0.34, -0.32);
  for (const z of [-1, 1]) for (let i = 0; i < 4; i++) f.ink(i % 2 ? DARK : GOLD, 0.6).box(-9.79, 0.72, z * (0.3 + i * 0.3), 0.06, 0.12, 0.3, 0, z * 0.34);
  const text = lettering('QAZAQSTAN', '#f7ecd4', 3.3, 0.4, 0.9, 3.5, 1.63);
  group.add(f.mesh('Locomotive', shadows, enamel({ TZ_CAR: '1.', TZ_RIM: '.4' })), glass.mesh(), ...text());
  return group;
}

/** Windows and doors sit in the same places on every carriage. The middle stays free. */
export const COACH_WINDOWS = [-5.75, -3.8, -1.85, 1.85, 3.8, 5.75];
export const COACH_WINDOW_Y = 2.56;
function carriageBody() {
  const f = new Forge();
  const band = (y0: number, y1: number, hex: number, rough = 0.3, metal = 0.2, out = 0, x0 = -9.25, x1 = 9.25) =>
    f.ink(hex, rough, metal).add(skin(COACH, y0, y1, x0, x1, out));
  band(0.7, 0.92, DARK, 0.7);
  band(0.92, 1.66, BLUE);
  band(1.66, 1.76, GOLD);
  band(1.76, 3.27, CREAM, 0.36, 0.05);
  band(3.27, 3.33, GOLD);
  band(3.33, 3.7, BLUE);
  band(3.7, 4.39, ROOF, 0.55, 0.3);
  for (let i = 0; i < 13; i++) band(3.74, 4.39, 0x929ba1, 0.5, 0.3, 0.025, -8.7 + i * 1.45, -8.62 + i * 1.45);
  f.ink(BLUE, 0.4, 0.2).add(bulkhead(COACH, 0)).add(bulkhead(COACH, 1));
  for (const end of [-1, 1]) {
    // Rubber gangway to the next carriage.
    f.ink(DARK, 0.9).slab(end * 9.5, 2.3, 0, 0.62, 2.7, 1.6, 0.1);
    f.ink(0x262c33, 0.9).slab(end * 9.56, 2.3, 0, 0.2, 2.86, 1.76, 0.1);
    for (const side of [-1, 1]) {
      f.ink(0x0b3a6c, 0.35, 0.2).slab(end * 8.3, 2.26, side * 1.62, 0.92, 2.5, 0.05, 0.03);
      f.ink(STEEL, 0.3, 0.8).rod([end * 7.74, 1.1, side * 1.7], [end * 7.74, 2.7, side * 1.7], 0.02);
      f.rod([end * 8.86, 1.1, side * 1.7], [end * 8.86, 2.7, side * 1.7], 0.02);
      for (const y of [0.34, 0.66]) f.ink(IRON, 0.8).slab(end * 8.3, y, side * 1.62, 0.86, 0.05, 0.28, 0.02);
      f.ink(0xffd890, 0.4, 0, -3.5).slab(end * 8.3, 3.58, side * 1.63, 0.5, 0.07, 0.04, 0.02);
      // Tail lamps, for whichever end runs last.
      f.ink(0xff2f1c, 0.3, 0, end > 0 ? 0.6 : 0).drum(end * 9.27, 3.3, side * 1.2, 0.085, 0.05, 'x', 12);
    }
    bogie(f, end * 6.02, [-0.66, 0.66]);
    f.ink(0x9aa3a8, 0.45, 0.4).slab(end * 5.4, 4.44, 0, 2.6, 0.24, 1.36, 0.08);
    for (let i = 0; i < 5; i++) f.ink(0x4a535b, 0.7).box(end * 5.4 - 0.9 + i * 0.45, 4.565, 0, 0.12, 0.02, 1);
  }
  for (const [x, w, h, z] of [
    [-3.2, 1.5, 0.52, 0.75],
    [-1.4, 1.2, 0.42, -0.7],
    [0.6, 2, 0.5, 0.6],
    [2.6, 1.1, 0.56, -0.75],
    [3.4, 0.9, 0.46, 0.75],
  ])
    f.ink(IRON, 0.8, 0.1).slab(x, 0.78 - h / 2 + 0.05, z, w, h, 0.9, 0.05);
  f.ink(DARK, 0.9).box(0, 0.8, 0, 16.6, 0.2, 2.5);
  for (const x of [-1.6, 0, 1.6]) f.ink(0x59636c, 0.6, 0.3).drum(x, 4.43, 0, 0.2, 0.14, 'y', 14);
  return f.mesh('Carriage', true, enamel({ TZ_CAR: '1.', TZ_RIM: '.4' }));
}
function carriageGlass(number: number) {
  const g = new Glass();
  for (const side of [-1, 1]) {
    COACH_WINDOWS.forEach((x, i) => g.sheet(x, COACH_WINDOW_Y, side * 1.628, 1.5, 1.14, false, number * 31 + i * 7 + side));
    for (const end of [-1, 1]) {
      g.sheet(end * 8.3, 2.86, side * 1.65, 0.5, 0.86, true);
      g.sheet(end * 7.14, 2.8, side * 1.628, 0.46, 0.5, true);
    }
  }
  return g.mesh();
}
/** The platform side of coach 02: a sliding door, a lit vestibule and a folding step. */
function platformDoor(coach: T.Group) {
  const f = new Forge();
  f.ink(0x2a1d15, 0.8, 0, 0.35).box(0, 2.02, -1.636, 1.52, 2.75, 0.04);
  f.ink(0xffcf86, 0.5, 0, 2.6).box(0, 3.34, -1.68, 1.46, 0.07, 0.06);
  for (const x of [-0.79, 0.79]) f.ink(STEEL, 0.35, 0.7).slab(x, 2.03, -1.69, 0.06, 2.8, 0.13, 0.02);
  f.ink(IRON, 0.7).slab(0, 0.6, -1.82, 1.52, 0.1, 0.42, 0.03);
  f.slab(0, 0.29, -2.02, 1.52, 0.1, 0.36, 0.03);
  f.ink(GOLD, 0.6).box(0, 0.655, -2.0, 1.5, 0.02, 0.05).box(0, 0.345, -2.17, 1.5, 0.02, 0.05);
  coach.add(f.mesh('Vestibule'));
  const door = new T.Group(),
    leaf = new Forge(),
    glass = new Glass();
  door.name = 'platform-door';
  leaf.ink(BLUE, 0.3, 0.2).slab(0, 2.04, -1.74, 1.48, 2.69, 0.08, 0.03);
  leaf.ink(GOLD, 0.35, 0.3).box(0, 1.71, -1.785, 1.46, 0.1, 0.01);
  leaf.ink(STEEL, 0.25, 0.9).rod([-0.56, 1.7, -1.83], [-0.56, 2.2, -1.83], 0.025);
  glass.sheet(0, 2.66, -1.79, 0.86, 0.9, true);
  door.add(leaf.mesh('Door leaf'), glass.mesh());
  const sign = stationSign('02    АСТАНА   →   ТАРАЗ', '#ffdb7a', '#12233a', 3.3, 0.36);
  sign.position.set(-3.64, 3.5, -1.66);
  sign.rotation.y = Math.PI;
  coach.add(door, sign);
}

/** Children in order: the locomotive, then the four carriages. Each follows the line by itself. */
export function buildExpress(shadows: boolean) {
  const train = new T.Group();
  const loco = locomotive(shadows);
  loco.position.x = -36;
  train.add(loco);
  const body = carriageBody(),
    name = lettering('ҚАЗАҚСТАН   ТЕМІР   ЖОЛЫ', '#f7ecd4', 4.4, 0.24, 3.9, 3.5, 1.615);
  body.castShadow = body.receiveShadow = shadows;
  for (let c = 0; c < 4; c++) {
    const coach = new T.Group();
    coach.position.x = -17.5 + c * 19.6;
    coach.add(c ? body.clone() : body, carriageGlass(c), ...name());
    if (c === 1) platformDoor(coach);
    train.add(coach);
  }
  return train;
}
