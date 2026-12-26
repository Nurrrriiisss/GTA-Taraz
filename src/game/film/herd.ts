import * as T from 'three';
import { enamel, Forge } from '../forge';
import { fuse } from '../render/fuse';
import { rand } from './lot';

// Horses of the steppe at full gallop. The origin is on the ground, the front faces +z.
interface Coat {
  body: number;
  points: number;
  mane: number;
  sock: number;
}
const COATS: Coat[] = [
  { body: 0x63321a, points: 0x1c1512, mane: 0x17110e, sock: 0x1c1512 },
  { body: 0x8c4c22, points: 0x74401d, mane: 0xcaa068, sock: 0xe9e2d4 },
  { body: 0x2a2220, points: 0x17120f, mane: 0x120e0c, sock: 0x17120f },
  { body: 0xc9c3b8, points: 0x6d6963, mane: 0xe9e5dc, sock: 0x8d8880 },
  { body: 0x7a4726, points: 0x5e3318, mane: 0x2b1a10, sock: 0xe9e2d4 },
];
interface Leg {
  upper: T.Group;
  lower: T.Group;
  /** Share of the stride at which it reaches forward. */
  beat: number;
  hind: boolean;
}
export class Horse {
  readonly root = new T.Group();
  private barrel = new T.Group();
  private neck = new T.Group();
  private tail = new T.Group();
  private brush = new T.Group();
  private legs: Leg[] = [];
  constructor(i: number) {
    const coat = COATS[i % COATS.length],
      hide = (f: Forge, hex: number) => f.ink(hex, 0.5),
      material = enamel({ TZ_RIM: '.9' });
    const body = new Forge();
    hide(body, coat.body).limb(
      [
        [0, 0.06, -0.86, 0.06, 0.09],
        [0, 0.06, -0.78, 0.17, 0.22],
        [0, 0.03, -0.6, 0.255, 0.3],
        [0, -0.02, -0.3, 0.29, 0.325],
        [0, -0.05, 0.02, 0.295, 0.33],
        [0, -0.02, 0.3, 0.27, 0.34],
        [0, 0.03, 0.52, 0.225, 0.32],
        [0, 0.05, 0.7, 0.14, 0.22],
        [0, 0.06, 0.78, 0.05, 0.1],
      ],
      14
    );
    this.barrel.add(body.mesh('Barrel', true, material));
    const neck = new Forge();
    hide(neck, coat.body).limb(
      [
        [0, -0.12, -0.14, 0.15, 0.28],
        [0, 0.1, 0.06, 0.12, 0.215],
        [0, 0.33, 0.25, 0.092, 0.165],
        [0, 0.52, 0.42, 0.078, 0.125],
        [0, 0.6, 0.53, 0.06, 0.09],
      ],
      12
    );
    neck.limb(
      [
        [0, 0.64, 0.42, 0.062, 0.08],
        [0, 0.585, 0.56, 0.085, 0.125],
        [0, 0.48, 0.72, 0.068, 0.094],
        [0, 0.375, 0.88, 0.05, 0.068],
        [0, 0.32, 0.97, 0.05, 0.062],
        [0, 0.3, 1.0, 0.03, 0.04],
      ],
      12
    );
    hide(neck, coat.points).ball(0, 0.32, 0.985, 0.042, 0.05, 0.036, 10);
    for (const s of [-1, 1]) {
      hide(neck, coat.body).rod([s * 0.045, 0.69, 0.45], [s * 0.062, 0.82, 0.45], 0.032, 0.006, 6);
      neck.ink(0x0c0908, 0.15).ball(s * 0.075, 0.585, 0.62, 0.018, 0.022, 0.024, 8);
    }
    // The mane streams backwards.
    const crest = (u: number): [number, number] => [0.14 + 0.56 * u, -0.17 + 0.56 * u + 0.05 * Math.sin(u * 3.1)];
    neck.ink(coat.mane, 0.85).limb(
      [0, 0.2, 0.4, 0.6, 0.8, 1].map((u) => [0, crest(u)[0] + 0.01, crest(u)[1] - 0.02, 0.03, 0.07] as [number, number, number, number, number]),
      8
    );
    for (let k = 0; k < 22; k++) {
      const [y, z] = crest(k / 21),
        s = k % 2 ? 1 : -1,
        wild = rand(k + i * 7);
      neck.limb(
        [
          [0.012 * s, y + 0.02, z, 0.016, 0.055],
          [0.04 * s, y + 0.06 + 0.02 * wild, z - 0.08, 0.014, 0.055],
          [0.06 * s, y + 0.02 + 0.05 * wild, z - 0.19, 0.01, 0.042],
          [0.075 * s, y - 0.05 + 0.06 * wild, z - 0.29 - 0.06 * wild, 0.003, 0.012],
        ],
        5
      );
    }
    neck.limb(
      [
        [0, 0.69, 0.47, 0.03, 0.03],
        [0, 0.68, 0.58, 0.03, 0.025],
        [0.01, 0.6, 0.68, 0.006, 0.01],
      ],
      6
    );
    this.neck.position.set(0, 0.12, 0.56);
    this.neck.add(neck.mesh('Neck', true, material));
    const tail = new Forge(),
      brush = new Forge();
    tail.ink(coat.mane, 0.85).limb(
      [
        [0, 0, 0.04, 0.035],
        [0, 0.03, -0.14, 0.05],
        [0, -0.02, -0.34, 0.062],
      ],
      8
    );
    brush.ink(coat.mane, 0.85).limb(
      [
        [0, 0, 0.03, 0.06],
        [0, -0.07, -0.2, 0.075],
        [0, -0.19, -0.42, 0.05],
        [0, -0.3, -0.58, 0.008],
      ],
      8
    );
    this.tail.position.set(0, 0.16, -0.8);
    this.brush.position.set(0, -0.02, -0.33);
    this.brush.add(brush.mesh('Brush', true, material));
    this.tail.add(tail.mesh('Tail', true, material), this.brush);
    this.barrel.add(this.neck, this.tail);
    for (const hind of [false, true])
      for (const s of [-1, 1]) {
        const upper = new T.Group(),
          lower = new T.Group(),
          a = new Forge(),
          b = new Forge();
        if (hind) {
          hide(a, coat.body).limb(
            [
              [0, 0.14, 0.02, 0.1, 0.2],
              [0, -0.1, 0.03, 0.115, 0.185],
              [0, -0.3, -0.02, 0.07, 0.105],
              [0, -0.5, -0.1, 0.045, 0.055],
              [0, -0.56, -0.11, 0.04, 0.05],
            ],
            10
          );
          upper.position.set(s * 0.16, 0.02, -0.55);
          lower.position.set(0, -0.53, -0.1);
        } else {
          hide(a, coat.body).limb(
            [
              [0, 0.16, -0.02, 0.075, 0.17],
              [0, -0.06, 0, 0.08, 0.12],
              [0, -0.26, 0, 0.052, 0.068],
              [0, -0.46, 0.01, 0.042, 0.05],
            ],
            10
          );
          upper.position.set(s * 0.15, -0.06, 0.46);
          lower.position.set(0, -0.45, 0.01);
        }
        const len = hind ? 0.5 : 0.46;
        hide(b, coat.points).limb(
          [
            [0, 0.03, 0, 0.042, 0.05],
            [0, -0.12, 0, 0.029, 0.036],
            [0, -len * 0.72, 0, 0.028, 0.034],
          ],
          8
        );
        hide(b, coat.sock).limb(
          [
            [0, -len * 0.7, 0, 0.029, 0.035],
            [0, -len * 0.86, 0.01, 0.037, 0.042],
            [0, -len, 0.045, 0.031, 0.036],
          ],
          8
        );
        b.ink(0x191512, 0.5).limb(
          [
            [0, -len + 0.01, 0.045, 0.038, 0.044],
            [0, -len - 0.075, 0.075, 0.054, 0.062],
          ],
          10
        );
        lower.add(b.mesh('Cannon', true, material));
        upper.add(a.mesh('Thigh', true, material), lower);
        this.barrel.add(upper);
        this.legs.push({ upper, lower, beat: hind ? (s < 0 ? 0 : 0.11) : s < 0 ? 0.44 : 0.56, hind });
      }
    this.root.add(this.barrel);
    const size = 0.98 + 0.12 * rand(i + 5);
    this.root.scale.setScalar(size);
    fuse(this.root);
  }
  /** `stride` counts gallop strides. One covers about six metres. */
  gallop(stride: number) {
    const turn = Math.PI * 2,
      wave = (at: number) => Math.sin((stride - at) * turn);
    this.barrel.position.y = 1.19 + 0.085 * wave(0.62);
    this.barrel.rotation.x = -0.085 * wave(0.1);
    this.neck.rotation.x = 0.26 + 0.15 * wave(0.22);
    this.tail.rotation.set(0.1 + 0.16 * wave(0.4), 0.16 * wave(0.7), 0);
    this.brush.rotation.set(0.2 + 0.24 * wave(0.55), 0.24 * wave(0.9), 0);
    for (const { upper, lower, beat, hind } of this.legs) {
      const swing = wave(beat),
        // The hoof comes forward folded and reaches out just before it lands.
        fold = Math.max(0, wave(beat - 0.21));
      if (hind) {
        upper.rotation.x = -0.12 - 0.72 * swing;
        lower.rotation.x = 0.42 + 0.95 * fold - 0.3 * Math.max(0, -swing);
      } else {
        upper.rotation.x = -0.05 - 0.82 * swing;
        lower.rotation.x = 0.06 + 1.5 * fold;
      }
    }
  }
}
