import * as T from 'three';
import { layTrack } from '../cityScene';
import { enamel, Forge } from '../forge';
import { buildTrees } from '../render/greenery';
import type { Stage } from '../render/stage';
import { lake } from './astana';
import { stationSign } from '../station';
import { railPoint, stationMetres } from '../transit';
import { copies, ease, hills, rand } from './lot';

// The stops along the line: the wind farm, the tunnel, the viaduct at sunrise and the lake.

/** White turbines on the night steppe. A red lamp warns aircraft. */
export class WindFarm {
  readonly root = new T.Group();
  private rotors: T.InstancedMesh;
  private spots: [x: number, z: number, scale: number, phase: number][] = [];
  private item = new T.Object3D();
  constructor() {
    for (let i = 0; i < 26; i++) this.spots.push([-420 + i * 33 + rand(i) * 18, 120 + rand(i + 30) * 330, 0.72 + rand(i + 3) * 0.4, rand(i + 8) * 7]);
    const mast = new Forge();
    mast.ink(0xe6eaee, 0.5).rod([0, 0, 0], [0, 58, 0], 1.7, 0.95, 14);
    mast.slab(0, 58.6, 0.6, 2.3, 2.4, 6.2, 0.7);
    mast.ink(0xff2a18, 0.4, 0, 16).ball(0, 60.6, 1.6, 0.5, 0.5, 0.5, 8);
    const rotor = new Forge();
    rotor.ink(0xe6eaee, 0.5).ball(0, 0, 0, 1.3, 1.3, 1.6, 14);
    for (let k = 0; k < 3; k++)
      rotor.at(0, 0, 0, () => {
        rotor.limb(
          [
            [0, 0.6, 0, 0.45, 0.45],
            [0.3, 4, 0, 1.25, 0.32],
            [0.2, 14, 0, 0.8, 0.2],
            [0, 26, 0, 0.16, 0.06],
          ],
          8
        );
      }, 0, 0, (k * Math.PI * 2) / 3);
    this.root.add(copies(mast.geometry(), enamel(), this.spots.map(([x, z, s]) => [x, 0, z, 0, s] as const), false));
    this.rotors = new T.InstancedMesh(rotor.geometry(), enamel(), this.spots.length);
    this.rotors.frustumCulled = false;
    // Farms and villages: a handful of warm windows far away.
    const lights = new Forge();
    for (let i = 0; i < 90; i++) {
      const x = -520 + rand(i) * 1000,
        z = 190 + rand(i + 60) * 420;
      lights.ink(rand(i + 11) > 0.8 ? 0xcfe0ff : 0xffb765, 0.5, 0, 7).box(x, 1.4 + rand(i + 2) * 2.4, z, 1.5, 1, 0.2);
    }
    this.root.add(this.rotors, lights.mesh('Village', false));
  }
  turn(t: number) {
    this.spots.forEach(([x, z, s, phase], i) => {
      this.item.position.set(x, 58.6 * s, z - 3.4 * s);
      this.item.rotation.set(0, 0, t * 1.5 + phase);
      this.item.scale.setScalar(s);
      this.item.updateMatrix();
      this.rotors.setMatrixAt(i, this.item.matrix);
    });
    this.rotors.instanceMatrix.needsUpdate = true;
  }
}

/** The mountain with its tunnel. The train enters at `ENTRY` and leaves at `EXIT`. */
export const ENTRY = -60,
  EXIT = -190;
/** One pair of lamps for every beat of the song. */
export const LAMP_GAP = 24.2;
export function tunnel(stage: Stage) {
  const root = new T.Group();
  const height = (x: number, z: number) => {
    const along = ease(x, ENTRY + 26, ENTRY - 34) * ease(x, EXIT - 30, EXIT + 40),
      ridge = 30 + 16 * Math.sin(x * 0.03 + 1) + 13 * Math.sin(z * 0.037) + 7 * Math.sin(x * 0.09 + z * 0.07),
      // The cutting in front of the portal.
      cut = Math.max(ease(Math.abs(z), 7, 34), ease(x, ENTRY + 1, ENTRY - 7) * ease(x, EXIT - 1, EXIT + 7));
    return -0.4 + ridge * along * cut + 0.6 * Math.sin(x * 0.4 + z * 0.31) * along;
  };
  const R = 4.7,
    mountain = hills(stage, height, [EXIT - 70, ENTRY + 60, -230, 230], 110, 130),
    at = mountain.geometry.attributes.position,
    faces = mountain.geometry.index!.array,
    kept: number[] = [];
  // Open the slope where the line runs into it. The portal hides the ragged edge.
  for (let i = 0; i < faces.length; i += 3) {
    const corner = [faces[i], faces[i + 1], faces[i + 2]];
    const inside = corner.some(
      (k) => Math.abs(at.getZ(k)) < R + 2 && at.getY(k) < 8.8 && at.getX(k) < ENTRY + 2.5 && at.getX(k) > EXIT - 2.5
    );
    if (!inside) kept.push(...corner);
  }
  mountain.geometry.setIndex(kept);
  root.add(mountain);
  const f = new Forge(),
    spring = 2.1,
    arch = (r: number, x: number, n = 18): [number, number, number][] => {
      const ring: [number, number, number][] = [[x, -0.2, -r]];
      for (let i = 0; i <= n; i++) {
        const a = Math.PI - (i / n) * Math.PI;
        ring.push([x, spring + Math.sin(a) * r, Math.cos(a) * r]);
      }
      ring.push([x, -0.2, r]);
      return ring;
    };
  // The lining is seen from inside only.
  for (let x = ENTRY; x > EXIT; x -= 6) {
    const dark = 0.5 + 0.5 * rand(x);
    f.ink(dark > 0.75 ? 0x5a5550 : 0x4d4a47, 0.92).loft([arch(R, x), arch(R, Math.max(EXIT, x - 6))], { closed: false, caps: false });
    f.ink(0x3a3836, 0.85).loft([arch(R - 0.12, x), arch(R - 0.12, x - 0.5)], { closed: false, caps: false });
  }
  for (const [x, out] of [
    [ENTRY, 1],
    [EXIT, -1],
  ]) {
    // Stone portal with a crown of long voussoirs.
    const s = new T.Shape();
    s.moveTo(-15, -0.5).lineTo(-R, -0.5).lineTo(-R, spring).absarc(0, spring, R, Math.PI, 0, true);
    s.lineTo(R, -0.5).lineTo(15, -0.5).lineTo(15, 9.6).lineTo(-15, 9.6).closePath();
    f.ink(0xa8957a, 0.9).add(
      new T.ExtrudeGeometry(s, { depth: 1.6, bevelEnabled: false, curveSegments: 20 }).rotateY(Math.PI / 2).translate(x - (out > 0 ? 0.2 : 1.4), 0, 0)
    );
    for (let i = 0; i <= 14; i++) {
      const a = (i / 14) * Math.PI;
      f.ink(i === 7 ? 0xd8c39a : i % 2 ? 0xbda888 : 0xb09a78, 0.85).box(
        x + out * 0.95 + (out > 0 ? 0.6 : -0.6),
        spring + Math.sin(a) * (R + 0.5),
        Math.cos(a) * (R + 0.5),
        0.5,
        i === 7 ? 1.5 : 1.08,
        0.94,
        -a + Math.PI / 2
      );
    }
    f.ink(0xc4b08c, 0.85).box(x + out * 0.8, 9.9, 0, 2.4, 0.7, 31);
    // Courses of stone, open where the arch is.
    for (let k = 0; k < 9; k++) {
      const y = 0.5 + k,
        gap = y < spring ? R : Math.sqrt(Math.max(0, R * R - (y - spring) ** 2));
      for (const s of [-1, 1])
        f.ink(k % 2 ? 0x9a876c : 0xb09c7d, 0.9).box(x + out * 1.45, y, (s * (15 + gap)) / 2, 0.12, 0.06, 15 - gap);
    }
  }
  for (let x = ENTRY - LAMP_GAP / 2; x > EXIT; x -= LAMP_GAP)
    for (const z of [-1, 1]) {
      f.ink(0x24272b, 0.7).slab(x, 4.3, z * 3.92, 0.9, 0.24, 0.16, 0.04, z * 0.6);
      f.ink(0xffb45e, 0.4, 0, 14).slab(x, 4.24, z * 3.83, 0.78, 0.15, 0.06, 0.03, z * 0.6);
    }
  for (const z of [-1, 1]) f.ink(0x1c1e21, 0.8).rod([ENTRY, 3.4, z * 4.42], [EXIT, 3.4, z * 4.42], 0.05, 0.05, 6);
  const floor = new T.Mesh(
    new T.PlaneGeometry(ENTRY - EXIT + 24, R * 2).rotateX(-Math.PI / 2).translate((ENTRY + EXIT) / 2, 0.02, 0),
    stage.surfaces.ballast
  );
  floor.receiveShadow = true;
  root.add(floor, f.mesh('Tunnel', true, enamel({}, T.DoubleSide)));
  return root;
}

/** Height of the rails on the viaduct. */
export const DECK = 17;
/** Stone arches across the river at sunrise. */
export function viaduct(stage: Stage, bark: T.Texture) {
  const root = new T.Group(),
    span = 26,
    count = 13;
  const water = lake(stage, 2400, 520);
  water.position.z = 20;
  root.add(water);
  const wall = new T.Shape(),
    half = (span * count) / 2;
  wall.moveTo(-half, -1);
  for (let i = 0; i < count; i++) {
    const x = -half + span * (i + 0.5),
      r = span / 2 - 2.1,
      top = DECK - 2.6 - r;
    wall.lineTo(x - r, -1).lineTo(x - r, top).absarc(x, top, r, Math.PI, 0, true).lineTo(x + r, -1);
  }
  wall.lineTo(half, -1).lineTo(half, DECK - 0.35).lineTo(-half, DECK - 0.35).closePath();
  const stone = new T.Mesh(
    new T.ExtrudeGeometry(wall, { depth: 7, bevelEnabled: false, curveSegments: 22 }).translate(0, 0, -3.5),
    stage.surfaces.bank
  );
  stone.castShadow = stone.receiveShadow = true;
  root.add(stone);
  const f = new Forge();
  for (let i = 0; i <= count; i++) {
    const x = -half + span * i;
    for (const z of [-3.6, 3.6]) {
      f.ink(0xa99a82, 0.85).box(x, DECK / 2 - 0.6, z, 2.2, DECK - 0.4, 0.9);
      f.ink(0x9c8c74, 0.9).box(x, 0.1, z * 1.12, 4.6, 1.4, 2);
    }
  }
  for (const z of [-3.85, 3.85]) {
    f.ink(0xbcae95, 0.8).box(0, DECK - 0.2, z, half * 2, 0.5, 0.9);
    for (let x = -half; x <= half; x += 3.25) f.ink(0x3b4148, 0.5, 0.4).rod([x, DECK, z], [x, DECK + 1.15, z], 0.05, 0.05, 6);
    for (const y of [0.6, 1.12]) f.ink(0x3b4148, 0.5, 0.4).rod([-half, DECK + y, z], [half, DECK + y, z], 0.04, 0.04, 6);
  }
  root.add(f.mesh('Parapet'));
  const { line, ties } = layTrack(
    [half, half / 2, 0, -half / 2, -half].map((x) => ({ x, z: -2.8 })),
    stage.surfaces
  );
  const track = new T.Group();
  track.add(...line, ties);
  track.position.y = DECK - 0.2;
  // The gravel is wider than the arches, so only its middle is used.
  track.scale.z = 0.56;
  root.add(track);
  // The far bank: a belt of poplars in front of the steppe and low hills.
  root.add(
    hills(
      stage,
      (x, z) => -1.2 + 2.2 * ease(z, 262, 300) + ease(z, 300, 900) * (22 + 14 * Math.sin(x * 0.006 + 1) + 7 * Math.sin(x * 0.017 + z * 0.01)),
      [-1500, 1500, 250, 1500],
      90,
      50
    )
  );
  const { trunks, far } = buildTrees(
    Array.from({ length: 150 }, (_, i) => [-560 + i * 7.6 + rand(i) * 6, 292 + rand(i + 9) * 46] as const),
    bark
  );
  root.add(...trunks, ...far);
  return { root, water };
}

/** A lake right beside the line, with the mountains behind it. */
export function shore(stage: Stage, bark: T.Texture) {
  const root = new T.Group();
  const water = lake(stage, 2600, 620);
  water.position.z = 318;
  const strip = new T.Mesh(new T.PlaneGeometry(3000, 640).rotateX(-Math.PI / 2).translate(0, -0.06, -312), stage.surfaces.ground);
  strip.receiveShadow = true;
  // The bank slopes under the water with a ragged edge.
  root.add(
    water,
    strip,
    hills(stage, (x, z) => -0.07 - ease(z + 1.8 * Math.sin(x * 0.05) + 1.1 * Math.sin(x * 0.17), 9, 20) * 1.6, [-700, 700, 7, 28], 300, 10),
    hills(
      stage,
      (x, z) => -1.2 + 3 * ease(z, 560, 600) + ease(z, 600, 1100) * (26 + 15 * Math.sin(x * 0.005 + 2) + 8 * Math.sin(x * 0.014)),
      [-1500, 1500, 550, 1600],
      80,
      40
    )
  );
  const { trunks, near, far } = buildTrees(
    Array.from({ length: 60 }, (_, i) => (i < 9 ? ([-250 + i * 58 + rand(i) * 20, 8.6 + rand(i + 4) * 2] as const) : ([-520 + i * 19, 600 + rand(i) * 40] as const))),
    bark
  );
  void near;
  root.add(...trunks, ...far);
  // Reeds in clumps at the water's edge.
  const reeds = new Forge();
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4,
      r = 0.05 + 0.26 * rand(i);
    reeds.ink(i % 3 ? 0x7d8a3c : 0xa79a52, 0.9).limb(
      [
        [Math.cos(a) * r, -0.3, Math.sin(a) * r, 0.018, 0.018],
        [Math.cos(a) * r * 1.3, 0.8, Math.sin(a) * r * 1.3, 0.013, 0.013],
        [Math.cos(a) * r * 1.9, 1.5 + rand(i) * 0.5, Math.sin(a) * r * 1.9, 0.003, 0.003],
      ],
      4
    );
    if (i % 4 === 0) reeds.ink(0x5a3a22, 0.9).rod([Math.cos(a) * r * 1.6, 1.3, Math.sin(a) * r * 1.6], [Math.cos(a) * r * 1.7, 1.55, Math.sin(a) * r * 1.7], 0.03, 0.03, 6);
  }
  root.add(
    copies(
      reeds.geometry(),
      enamel({ TZ_RIM: '.6' }),
      Array.from({ length: 420 }, (_, i) => [-460 + i * 2.2 + rand(i) * 3, -0.1, 11.5 + 3 * rand(i + 77) - 1.6 * Math.sin(i * 0.13), rand(i) * 6, 0.45 + 0.4 * rand(i + 6)] as const)
    )
  );
  return { root, water };
}

/** The town sign beside the line, where the first houses begin. */
export const SIGN = (() => {
  const metres = stationMetres + 1010,
    p = railPoint(metres),
    // Coaches drive towards -x of their own axis. The sign stands on the city side.
    yaw = p.yaw,
    out = 8.5;
  return { metres, yaw, x: p.x + Math.sin(yaw) * out, z: p.z + Math.cos(yaw) * out };
})();
export function townSign() {
  const f = new Forge();
  f.ink(0xc9bda6, 0.85).slab(0, 0.35, 0, 10.4, 0.7, 1.7, 0.08);
  f.ink(0xb7a98f, 0.85).slab(0, 0.8, 0, 9.6, 0.3, 1.2, 0.05);
  f.ink(0x1b5f86, 0.35, 0.15).slab(0, 2.75, -0.05, 9, 3.4, 0.34, 0.06);
  f.ink(0xd9a441, 0.35, 0.6).slab(0, 4.5, 0, 9.3, 0.16, 0.5, 0.04).slab(0, 1.05, 0, 9.3, 0.16, 0.5, 0.04);
  // The pointed arch of the old mausoleums, with the sun of the flag.
  for (const s of [-1, 1]) {
    f.ink(0xc4532d, 0.8).slab(s * 5, 2.9, 0, 0.9, 5, 0.9, 0.05);
    f.ink(0xd9a441, 0.35, 0.6).slab(s * 5, 5.5, 0, 1.15, 0.22, 1.15, 0.05);
    f.ink(0x1fa6a8, 0.25, 0.2).ball(s * 5, 5.6, 0, 0.5, 0.66, 0.5, 18);
  }
  const g = new T.Group();
  g.add(f.mesh('Town sign'));
  const word = stationSign('ТАРАЗ', '#fff3d6', '', 8.6, 2.9),
    line = stationSign('TARAZ  ·  QAZAQSTAN', '#f2c66a', '', 7.6, 0.5);
  for (const [m, y] of [
    [word, 3.1],
    [line, 1.55],
  ] as const) {
    m.position.set(0, y, 0.135);
    const { map } = m.material;
    m.material.dispose();
    (m as T.Mesh).material = new T.MeshStandardMaterial({ map, alphaTest: 0.4, roughness: 0.5 });
    g.add(m);
  }
  return g;
}
