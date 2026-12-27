// Where the frames lie in the sprite sheets that scripts/effects/sheets.py packs. Places are pixels
// of the full-size sheet, counted from its upper left corner.
export const SHEET = { width: 2560, height: 2048 } as const;

export interface Strip {
  x: number;
  y: number;
  /** Size of one frame. */
  w: number;
  h: number;
  columns: number;
  /** Number of the first frame in this block, and how many follow. */
  first: number;
  frames: number;
  /**
   * Frames per second of a film that repeats. Others play once in the life of a particle. Below zero
   * there are several such films in the block, that many frames apart, and a particle picks one.
   */
  loop?: number;
}
const block = (x: number, y: number, w: number, h: number, columns: number) => (first: number, frames: number, loop?: number): Strip => ({
  x,
  y,
  w,
  h,
  columns,
  first,
  frames,
  loop,
});
const blast = block(0, 0, 192, 192, 8),
  smoke = block(1536, 0, 128, 128, 8),
  flame = block(0, 1536, 96, 192, 16),
  jets = block(1536, 1024, 256, 256, 4);
/** Every film twice, so that neighbours differ: a particle draws lots between the two. */
export const STRIPS = {
  blast: [blast(0, 32), blast(32, 32)],
  smoke: [smoke(0, 32), smoke(32, 32)],
  flame: [flame(0, 32, 26), flame(0, 32, 26)],
  // Four different shots, each with an early and a late picture that melt into each other.
  jetSide: [jets(0, 2, -4), jets(0, 2, -4)],
  jetFront: [jets(2, 2, -4), jets(2, 2, -4)],
} as const;
export type Film = keyof typeof STRIPS;
export const FILMS = Object.keys(STRIPS) as Film[];
/** Number of a film in the shader. Its second version comes right after it. */
export const filmId = (f: Film) => FILMS.indexOf(f) * 2;

const n = (v: number) => (Number.isInteger(v) ? v + '.' : String(v));
/** The table above for the graphics card. */
export const FILMS_GLSL = (() => {
  const all = FILMS.flatMap((f) => STRIPS[f]);
  const list = (pick: (s: Strip) => number[]) =>
    `vec4[${all.length}](${all.map((s) => `vec4(${pick(s).map(n).join()})`).join()})`;
  return /* glsl */ `
const vec4 FRAME[${all.length}]=${list((s) => [s.x / SHEET.width, s.y / SHEET.height, s.w / SHEET.width, s.h / SHEET.height])};
const vec4 PLAY[${all.length}]=${list((s) => [s.columns, s.first, s.frames, s.loop ?? 0])};
/** Upper left corner of a frame. */
vec2 frameAt(int film,float i){
  vec4 p=PLAY[film];i=floor(i+.5)+p.y;
  return FRAME[film].xy+FRAME[film].zw*vec2(mod(i,p.x),floor(i/p.x+1e-4));
}`;
})();

/** Marks on surfaces: tiles of a 4 by 4 sheet. The big burn takes four of them. */
export const MARKS = {
  stone: [0, 1, 14],
  metal: [2, 3],
  wood: [4],
  glass: [5, 6, 15],
  soil: [7],
  burn: [10, 11],
  bigBurn: [8],
} as const;
export type Mark = keyof typeof MARKS;
