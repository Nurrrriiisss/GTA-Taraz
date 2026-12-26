// The art direction in numbers. Every light, sky and grade value of the city comes from here.
// Lit faces lean to steppe gold, shaded faces lean to night indigo. Nothing falls to pure black.
export const PALETTE = {
  gold: 0xf2b04a,
  terracotta: 0xc4532d,
  turquoise: 0x1fa6a8,
  indigo: 0x1b2140,
  limestone: 0xe9dcc3,
} as const;

type Rgb = [number, number, number];
export interface Look {
  zenith: Rgb;
  horizon: Rgb;
  /** Colour and power of the key light: the sun, or the moon after dusk. */
  key: Rgb;
  power: number;
  sky: Rgb;
  ground: Rgb;
  fill: number;
  /** Strength of the sky reflections. */
  env: number;
  exposure: number;
  /** Height of the sun in degrees, below zero at night. */
  sun: number;
  night: number;
  /** Warm glow around a low sun, 0 to 1. */
  glow: number;
  /** How much light the clear air scatters per metre. Mornings and evenings are hazy. */
  mist: number;
}
const hex = (n: number): Rgb =>
  [n >> 16, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as Rgb;
const look = (
  zenith: number,
  horizon: number,
  key: number,
  power: number,
  sky: number,
  ground: number,
  fill: number,
  env: number,
  exposure: number,
  sun: number,
  night: number,
  glow: number,
  mist: number
): Look => ({
  zenith: hex(zenith),
  horizon: hex(horizon),
  key: hex(key),
  power,
  sky: hex(sky),
  ground: hex(ground),
  fill,
  env,
  exposure,
  sun,
  night,
  glow,
  mist,
});

const NIGHT = look(0x0d1430, 0x2c3858, 0xa9bfff, 0.7, 0x6478b4, 0x302e44, 0.55, 0.5, 1.62, -24, 1, 0, 0.0011);
/** Hours of the day and the look that belongs to them. Everything between is blended. */
export const HOURS: [hour: number, look: Look][] = [
  [0, NIGHT],
  [4.6, NIGHT],
  // Moon and sun change over while the key light is out: here and at 19.3.
  [5.4, look(0x24386f, 0xb9788a, 0xff9a62, 0, 0x7c8ac8, 0x4f4358, 0.62, 0.55, 1.46, -4, 0.8, 0.6, 0.0018)],
  [6.8, look(0x3f78bd, 0xffc48c, 0xffb067, 2.7, 0x9db8e4, 0x8a6a50, 0.6, 0.6, 1.26, 9, 0.08, 0.9, 0.0016)],
  [9, look(0x2d6fb5, 0xb4d3e6, 0xffdca6, 4.3, 0xa4caf2, 0x94784f, 0.56, 0.62, 1.04, 30, 0, 0.22, 0.0007)],
  [13, look(0x2f6caa, 0xb2d0e4, 0xffeccb, 4.9, 0xa8d2f8, 0x9b8056, 0.56, 0.64, 0.96, 52, 0, 0.1, 0.0004)],
  [15.6, look(0x2068b6, 0xc9d6d4, 0xffd694, 4.7, 0xa6c4ea, 0x9c794f, 0.54, 0.6, 1.04, 33, 0, 0.32, 0.0005)],
  [17.4, look(0x35679f, 0xf9b873, 0xffa448, 4.5, 0x98aadc, 0x946045, 0.52, 0.56, 1.16, 13, 0.02, 0.95, 0.001)],
  [18.6, look(0x2c4386, 0xf08a50, 0xff7430, 2.4, 0x7d8fcc, 0x6a4a44, 0.5, 0.5, 1.34, 3, 0.45, 1, 0.0014)],
  [19.3, look(0x222f68, 0xa9596a, 0xff7a4a, 0, 0x6f7bc2, 0x4a3b55, 0.66, 0.55, 1.5, -4, 0.8, 0.55, 0.0014)],
  [20.6, NIGHT],
  [24, NIGHT],
];

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** Blend the look for any hour into `out`, so the render loop allocates nothing. */
export function lookAt(hours: number, out: Look): Look {
  const h = ((hours % 24) + 24) % 24;
  let i = 0;
  while (i < HOURS.length - 2 && HOURS[i + 1][0] <= h) i++;
  const [from, a] = HOURS[i],
    [to, b] = HOURS[i + 1];
  const u = (h - from) / (to - from),
    t = u * u * (3 - 2 * u);
  for (const k of ['zenith', 'horizon', 'key', 'sky', 'ground'] as const)
    for (let c = 0; c < 3; c++) out[k][c] = mix(a[k][c], b[k][c], t);
  for (const k of ['power', 'fill', 'env', 'exposure', 'sun', 'night', 'glow', 'mist'] as const)
    out[k] = mix(a[k], b[k], t);
  return out;
}
export const blankLook = (): Look => ({
  ...NIGHT,
  zenith: [0, 0, 0],
  horizon: [0, 0, 0],
  key: [0, 0, 0],
  sky: [0, 0, 0],
  ground: [0, 0, 0],
});
