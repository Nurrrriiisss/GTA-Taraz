import * as T from 'three';
import { NPC_APPEARANCES } from '../people';
import { withAir } from '../render/atmosphere';
import { Sculpt, tint } from '../sculpt';
import type { NpcAppearanceId } from '../types';
import type { Reels } from './reels';
import { pull, type Cloth } from './skin';
import { BONE_COUNT, type Side } from './skeleton';

// The extras: everybody on the street who is too far away for a full figure. One light model with
// the same skeleton, dressed by colour. Its poses come from the reels, so it needs no joints on
// the processor and the whole crowd is two draw calls.

/** What the colours of an outfit belong to. */
const SLOTS = ['coat', 'dark coat', 'legs', 'skin', 'hair', 'accent', 'sleeve', 'cuff', 'shoe', 'sole', 'eye', 'mouth'] as const;
type Slot = (typeof SLOTS)[number];
/** Pieces that only some of them wear. */
const PIECES = ['all', 'bob', 'bun', 'tails', 'hood', 'collar'] as const;
type Piece = (typeof PIECES)[number];

function dress(id: NpcAppearanceId) {
  const a = NPC_APPEARANCES[id],
    coat = a.jacketColor,
    accent = a.shirtAccentColor ?? 0xf5f1e6;
  const colors: Record<Slot, number> = {
    coat,
    'dark coat': tint(coat, 0.72),
    legs: a.pantsColor,
    skin: a.skinColor,
    hair: a.hairColor,
    accent,
    sleeve: id === 'citizen_amber' ? a.skinColor : id === 'citizen_navy' ? 0xeff4fe : coat,
    cuff: tint(id === 'citizen_navy' ? 0xeff4fe : coat, 0.6),
    shoe: a.shoeColor ?? 0x48362c,
    sole: 0xe9dfcd,
    eye: 0x33242a,
    mouth: 0x8a4c40,
  };
  const hood = id === 'citizen_teal' || id === 'citizen_amber',
    wears: Record<Piece, boolean> = {
      all: true,
      bob: a.hairStyle === 'bob',
      bun: a.hairStyle === 'bun',
      tails: id === 'citizen_burgundy' || id === 'citizen_sand',
      hood,
      collar: !hood,
    };
  return { colors, wears };
}

class Figure {
  private pos: number[] = [];
  private normal: number[] = [];
  private skin: number[] = [];
  private index: number[] = [];
  private heap = new Float32Array(BONE_COUNT);
  add(slot: Slot, cloth: Cloth, side: Side, build: (s: Sculpt) => void, piece: Piece = 'all') {
    const s = new Sculpt();
    build(s);
    const g = s.geometry(),
      p = g.attributes.position,
      n = g.attributes.normal,
      base = this.pos.length / 3,
      { heap } = this;
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
      heap.fill(0);
      pull({ cloth, side }, x, y, z, (b, w) => void (heap[b] += w));
      // The two bones that matter most are enough here.
      let first = 0,
        second = 0;
      for (let b = 1; b < BONE_COUNT; b++) if (heap[b] > heap[first]) first = b;
      const strong = heap[first];
      heap[first] = -1;
      for (let b = 1; b < BONE_COUNT; b++) if (heap[b] > heap[second]) second = b;
      const weak = Math.max(0, heap[second]);
      this.pos.push(x, y, z);
      this.normal.push(n.getX(i), n.getY(i), n.getZ(i));
      this.skin.push(first, second, strong / (strong + weak), SLOTS.indexOf(slot) + 16 * PIECES.indexOf(piece));
    }
    for (const i of g.index!.array) this.index.push(base + i);
    g.dispose();
    return this;
  }
  done() {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(this.normal, 3));
    g.setAttribute('aSkin', new T.Float32BufferAttribute(this.skin, 4));
    g.setIndex(this.index);
    return g;
  }
}
const SIDES: Side[] = [0, 1];
const OUT = [-1, 1];

/** For the middle distance: about a thousand triangles. */
export function nearExtra() {
  const f = new Figure();
  f.add('legs', 'torso', 0, (s) => s.loft(0, [[0.78, 0.165, 0.123], [0.854, 0.197, 0.132], [0.948, 0.169, 0.118]], 8, 0.8));
  f.add('dark coat', 'torso', 0, (s) => s.loft(0, [[0.865, 0.187, 0.13], [0.905, 0.206, 0.147]], 10, 0.76, false));
  f.add('coat', 'torso', 0, (s) =>
    s.loft(0, [[0.905, 0.206, 0.147], [1.027, 0.19, 0.138], [1.121, 0.192, 0.125], [1.274, 0.218, 0.145], [1.371, 0.234, 0.133], [1.428, 0.191, 0.109], [1.454, 0.099, 0.094]], 10, 0.76)
  );
  f.add('coat', 'coat', 0, (s) => s.loft(0, [[0.69, 0.238, 0.142], [0.77, 0.227, 0.157], [0.87, 0.215, 0.152], [0.95, 0.199, 0.144]], 10, 0.76, false), 'tails');
  f.add('skin', 'torso', 0, (s) => s.loft(0, [[1.394, 0.083, 0.084], [1.515, 0.076, 0.071], [1.57, 0.078, 0.076]], 8, 1, false));
  f.add('accent', 'torso', 0, (s) => s.loft(0, [[1.402, 0.121, 0.117], [1.454, 0.115, 0.107], [1.475, 0.088, 0.092]], 8), 'collar');
  // The zip follows the curve of the chest.
  const chest = [[1.02, 0.139], [1.121, 0.126], [1.274, 0.146], [1.38, 0.133]];
  for (let i = 1; i < chest.length; i++) {
    const [y0, z0] = chest[i - 1],
      [y1, z1] = chest[i];
    f.add('accent', 'torso', 0, (s) => s.box(0, 0, (y0 + y1) / 2, (z0 + z1) / 2, 0.013, y1 - y0 + 0.006, 0.012, Math.atan2(z1 - z0, y1 - y0)), 'collar');
  }
  f.add('dark coat', 'torso', 0, (s) => s.oval(0, 0, 1.368, -0.101, 0.198, 0.128, 0.12, 8), 'hood');
  f.add('dark coat', 'torso', 0, (s) => s.loft(0, [[0.967, 0.132, 0.03, 0.13], [1.083, 0.11, 0.024, 0.128]], 6, 0.52), 'hood');
  // Head
  f.add('skin', 'head', 0, (s) =>
    s.loft(0, [[1.478, 0.048, 0.056, 0.081], [1.505, 0.085, 0.091, 0.049], [1.551, 0.112, 0.113, 0.029], [1.638, 0.127, 0.127, 0.017], [1.7, 0.124, 0.122, 0.015], [1.763, 0.069, 0.07, 0.011]], 10)
  );
  f.add('hair', 'head', 0, (s) =>
    s.loft(0, [[1.665, 0.137, 0.12, -0.012], [1.71, 0.141, 0.144, 0.003], [1.765, 0.118, 0.124, 0.002], [1.8, 0.062, 0.066, 0]], 10)
  );
  f.add('hair', 'head', 0, (s) => s.loft(0, [[1.52, 0.108, 0.05, -0.075], [1.69, 0.133, 0.06, -0.07]], 8, 0.8));
  f.add('hair', 'head', 0, (s) => s.loft(0, [[1.43, 0.13, 0.075, -0.07], [1.56, 0.147, 0.1, -0.055], [1.7, 0.146, 0.12, -0.02]], 8, 0.8), 'bob');
  f.add('hair', 'head', 0, (s) => s.oval(0, 0, 1.735, -0.135, 0.075, 0.075, 0.066, 7), 'bun');
  f.add('mouth', 'head', 0, (s) => s.box(0, 0, 1.553, 0.139, 0.062, 0.009, 0.012));
  f.add('skin', 'head', 0, (s) => s.box(0, 0, 1.594, 0.149, 0.022, 0.034, 0.022));
  for (const side of SIDES) {
    const k = OUT[side],
      arm = 0.246 * k,
      leg = 0.105 * k;
    f.add('eye', 'head', 0, (s) => s.box(0, 0.05 * k, 1.636, 0.129, 0.028, 0.026, 0.02));
    f.add('coat', 'arm', side, (s) =>
      s.loft(0, [[1.09, 0.054, 0.059, 0, arm], [1.17, 0.056, 0.06, 0, arm], [1.29, 0.063, 0.069, 0, arm], [1.37, 0.071, 0.076, 0, arm - 0.004 * k], [1.42, 0.05, 0.058, 0, arm - 0.016 * k]], 7)
    );
    f.add('sleeve', 'arm', side, (s) =>
      s.loft(0, [[0.9, 0.039, 0.042, 0, arm], [0.99, 0.047, 0.051, 0, arm], [1.09, 0.053, 0.058, 0, arm], [1.135, 0.052, 0.057, 0, arm]], 7)
    );
    f.add('cuff', 'arm', side, (s) => s.loft(0, [[0.887, 0.043, 0.047, 0, arm], [0.918, 0.045, 0.049, 0, arm]], 7));
    f.add('skin', 'hand', side, (s) =>
      s.loft(0, [[0.775, 0.02, 0.028, 0.012, arm], [0.815, 0.026, 0.04, 0.008, arm], [0.86, 0.028, 0.043, 0.002, arm], [0.895, 0.025, 0.03, 0, arm]], 6)
    );
    f.add('legs', 'leg', side, (s) =>
      s.loft(0, [[0.075, 0.062, 0.068, 0, leg], [0.16, 0.06, 0.066, 0, leg], [0.32, 0.07, 0.076, -0.004, leg], [0.41, 0.071, 0.076, 0, leg], [0.49, 0.077, 0.084, 0.002, leg], [0.62, 0.087, 0.095, 0, leg], [0.86, 0.098, 0.115, 0, leg - 0.006 * k]], 8)
    );
    f.add('shoe', 'shoe', side, (s) =>
      s.loft(0, [[0.03, 0.053, 0.138, 0.044, leg], [0.07, 0.052, 0.125, 0.036, leg], [0.125, 0.046, 0.07, -0.006, leg]], 8, 0.8)
    );
    f.add('sole', 'shoe', side, (s) => s.loft(0, [[0.0, 0.054, 0.139, 0.045, leg], [0.034, 0.056, 0.142, 0.045, leg]], 8, 0.8));
  }
  return f.done();
}
/** For far away: two hundred triangles. */
export function farExtra() {
  const f = new Figure();
  f.add('coat', 'torso', 0, (s) => s.loft(0, [[0.86, 0.19, 0.13], [1.1, 0.188, 0.125], [1.35, 0.23, 0.136], [1.46, 0.09, 0.09]], 6, 0.8));
  f.add('coat', 'coat', 0, (s) => s.loft(0, [[0.69, 0.22, 0.138], [0.9, 0.2, 0.138]], 6, 0.8, false), 'tails');
  f.add('skin', 'head', 0, (s) => s.loft(0, [[1.44, 0.07, 0.07, 0], [1.52, 0.096, 0.1, 0.04], [1.66, 0.127, 0.127, 0.017], [1.75, 0.07, 0.07, 0.01]], 6));
  f.add('hair', 'head', 0, (s) => s.loft(0, [[1.62, 0.138, 0.1, -0.035], [1.72, 0.141, 0.144, 0.002], [1.8, 0.07, 0.07, 0]], 6));
  f.add('hair', 'head', 0, (s) => s.loft(0, [[1.43, 0.13, 0.07, -0.07], [1.65, 0.145, 0.09, -0.05]], 5, 0.8), 'bob');
  for (const side of SIDES) {
    const k = OUT[side],
      arm = 0.246 * k,
      leg = 0.105 * k;
    f.add('coat', 'arm', side, (s) => s.loft(0, [[1.1, 0.054, 0.058, 0, arm], [1.42, 0.062, 0.068, 0, arm - 0.006 * k]], 5));
    f.add('sleeve', 'arm', side, (s) => s.loft(0, [[0.88, 0.04, 0.044, 0, arm], [1.13, 0.053, 0.057, 0, arm]], 5));
    f.add('skin', 'hand', side, (s) => s.loft(0, [[0.78, 0.022, 0.03, 0.01, arm], [0.89, 0.028, 0.04, 0, arm]], 4));
    f.add('legs', 'leg', side, (s) => s.loft(0, [[0.08, 0.06, 0.066, 0, leg], [0.42, 0.072, 0.078, 0, leg], [0.5, 0.079, 0.086, 0, leg], [0.88, 0.1, 0.116, 0, leg - 0.006 * k]], 5));
    f.add('shoe', 'shoe', side, (s) => s.loft(0, [[0, 0.056, 0.138, 0.044, leg], [0.11, 0.05, 0.09, 0.008, leg]], 5, 0.8));
  }
  return f.done();
}

const PARS = /* glsl */ `
attribute vec4 aSkin;attribute vec4 aPose;
uniform sampler2D uReels;uniform vec2 uReelPx;uniform vec3 uCloth[OUTFITS*SLOTS];uniform float uWears[OUTFITS*PIECES];
mat3x4 tzBone(float bone,float row){
  float u=bone*3.+.5,v=(row+.5)*uReelPx.y;
  return mat3x4(textureLod(uReels,vec2(u*uReelPx.x,v),0.),textureLod(uReels,vec2((u+1.)*uReelPx.x,v),0.),textureLod(uReels,vec2((u+2.)*uReelPx.x,v),0.));
}
mat3x4 tzLimb(float row){
  mat3x4 a=tzBone(aSkin.x,row);
  return aSkin.z>.995?a:a*aSkin.z+tzBone(aSkin.y,row)*(1.-aSkin.z);
}
/** Joints of this vertex: the picture now, and what is left of the one before. */
mat3x4 tzJoint(){
  mat3x4 now=tzLimb(aPose.x);
  return aPose.z<.004?now:now*(1.-aPose.z)+tzLimb(aPose.y)*aPose.z;
}`;

/** The skin of the extras, and the same shape for the shadow map. */
export function extrasMaterials(reels: Reels, outfits: readonly NpcAppearanceId[]) {
  const { width, height } = reels.texture.image,
    looks = outfits.map(dress);
  const uniforms = {
    uReels: { value: reels.texture },
    uReelPx: { value: new T.Vector2(1 / width, 1 / height) },
    uCloth: { value: looks.flatMap((l) => SLOTS.map((s) => new T.Color(l.colors[s]))) },
    uWears: { value: looks.flatMap((l) => PIECES.map((p) => (l.wears[p] ? 1 : 0))) },
  };
  const defines = { OUTFITS: outfits.length, SLOTS: SLOTS.length, PIECES: PIECES.length };
  const pose = /* glsl */ `
int tzOutfit=int(aPose.w+.5);
float tzPiece=floor(aSkin.w/16.);
mat3x4 tzM=tzJoint();
vec3 transformed=vec4(position,1.)*tzM;
// What this outfit does not have shrinks to nothing.
if(uWears[tzOutfit*PIECES+int(tzPiece)]<.5)transformed=vec3(0.,1.,0.);`;
  const body = new T.MeshLambertMaterial();
  Object.assign(body, { defines: { ...defines, TZ_RIM: '1.' } });
  body.onBeforeCompile = (s) => {
    withAir(s);
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCloth;' + PARS)
      .replace('#include <beginnormal_vertex>', pose + '\nvec3 objectNormal=vec4(normal,0.)*tzM;\nvCloth=uCloth[tzOutfit*SLOTS+int(mod(aSkin.w,16.)+.5)];')
      .replace('#include <begin_vertex>', '');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCloth;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb*=vCloth;');
  };
  body.customProgramCacheKey = () => 'extras';
  const shade = new T.MeshDepthMaterial();
  Object.assign(shade, { defines: { ...defines } });
  shade.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>' + PARS).replace('#include <begin_vertex>', pose);
  };
  shade.customProgramCacheKey = () => 'extras shade';
  return { body, shade };
}
