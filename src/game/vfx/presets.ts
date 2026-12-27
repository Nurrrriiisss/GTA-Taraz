import type { Level } from '../render/quality';

// What the effects may cost at each graphics level. The frame budget as a whole is in
// render/quality.ts.
export interface VfxPreset {
  /** Billows of fire and smoke alive at once, and sparks, drops and tracers alive at once. */
  puffs: number;
  sparks: number;
  /** Share of the particles a full effect is made of. */
  density: number;
  /** Size of the picture that particles are drawn into, relative to the scene. */
  layer: number;
  /** Size of the sprite sheets relative to the files. */
  sheet: 0.5 | 1;
  /** Lamps lit at once by fire, blasts and shots. */
  lamps: number;
  /** Bullet marks and burns, pieces of skid marks, flying scrap, shell casings. */
  marks: number;
  skids: number;
  scrap: number;
  casings: number;
  /** How far away small things are still worth drawing, metres. */
  reach: number;
  /** How often the whole picture may be covered by particles before they are thinned out. */
  fill: number;
  /** Hot air and shock waves bend the picture. */
  haze: boolean;
  /** Smoke darkens the ground below it. */
  shade: boolean;
  /** Fire and smoke are seen in the river and in puddles. */
  mirrored: boolean;
  /** Sounds playing at the same time. */
  voices: number;
}
export const VFX: Record<Level, VfxPreset> = {
  low: {
    puffs: 260,
    sparks: 160,
    density: 0.4,
    layer: 0.5,
    sheet: 0.5,
    lamps: 2,
    marks: 48,
    skids: 256,
    scrap: 16,
    casings: 14,
    reach: 45,
    fill: 3,
    haze: false,
    shade: false,
    mirrored: false,
    voices: 14,
  },
  medium: {
    puffs: 620,
    sparks: 420,
    density: 0.7,
    layer: 0.5,
    sheet: 0.5,
    lamps: 3,
    marks: 110,
    skids: 640,
    scrap: 34,
    casings: 30,
    reach: 70,
    fill: 6,
    haze: true,
    shade: false,
    mirrored: false,
    voices: 22,
  },
  high: {
    puffs: 1200,
    sparks: 900,
    density: 1,
    layer: 0.5,
    sheet: 1,
    lamps: 5,
    marks: 220,
    skids: 1400,
    scrap: 64,
    casings: 56,
    reach: 100,
    fill: 10,
    haze: true,
    shade: true,
    mirrored: false,
    voices: 28,
  },
  ultra: {
    puffs: 2400,
    sparks: 1800,
    density: 1.5,
    layer: 1,
    sheet: 1,
    lamps: 8,
    marks: 400,
    skids: 2800,
    scrap: 110,
    casings: 96,
    reach: 140,
    fill: 16,
    haze: true,
    shade: true,
    mirrored: true,
    voices: 32,
  },
};
