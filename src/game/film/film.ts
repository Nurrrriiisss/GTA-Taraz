import * as T from 'three';
import * as cue from '../introTiming';
import type { Meadow } from '../render/greenery';
import type { Shot, Stage } from '../render/stage';
import type { V3 } from '../forge';
import type { ProceduralTextureSet } from '../textures';
import type { CharacterVisualRig } from '../people';
import { gait, sit } from '../gait';
import { airUniforms } from '../render/atmosphere';
import { Puffs } from '../render/effects';
import { buildNpcCharacterMesh, buildPlayerCharacterMesh } from '../models';
import { buildTrees } from '../render/greenery';
import { campus, platform, skyline } from './astana';
import { Cabin, camera as viewfinder, CHAT } from './cabin';
import { Horse } from './herd';
import { LANDMARKS } from '../landmarks';
import { followLine } from '../train';
import { railPoint, stationMetres } from '../transit';
import { clamp, ease, FilmTrain, LOT, RAIL, rand, steppe, telegraph, yurts } from './lot';
import { DECK, ENTRY, EXIT, LAMP_GAP, shore, SIGN, townSign, tunnel, viaduct, WindFarm } from './places';

// The arrival film, played by the game itself: the same train, people, light and lens.
// Every picture is a function of the seconds since the first note, so it stays on the beat
// at any frame rate and can be scrubbed.

/** What the film borrows from the game. */
export interface Crew {
  stage: Stage;
  textures: ProceduralTextureSet;
  meadow: Meadow;
  /** The express that runs through the city. */
  express: T.Group;
  /** Finish a new figure for the light of the stage. */
  prepare(rig: CharacterVisualRig): CharacterVisualRig;
}
/** What a take leaves to the camera. */
export type Frame = Partial<Omit<Shot, 'camera' | 'focus'>> & { focus: V3 };
interface Take {
  at: number;
  /** Names of the sets in view. Each is built once. */
  set: SetName[];
  hours: number;
  /** Bearing of the sun, and the height of the mountains behind the set. */
  sun?: number;
  /** Height of the key light in degrees. */
  lift?: number;
  alps?: number;
  roll(t: number, u: number): Frame;
}
type SetName =
  | 'skyline'
  | 'campus'
  | 'platform'
  | 'steppe'
  | 'yurts'
  | 'cabin'
  | 'belt'
  | 'wind'
  | 'tunnel'
  | 'viaduct'
  | 'shore'
  | 'herd'
  | 'train'
  | 'sign';
/** Where the compartment stands inside the moving coach. */
const FLOOR = RAIL + 1.25;

/**
 * Sights of Taraz in quick cuts: the camera from and to, and what it looks at, measured from
 * the landmark with its front towards +z. Then the lens, the hour and the bearing of the sun.
 */
const SIGHTS: [id: string, from: V3, to: V3, target: V3, fov: number, hours: number, sun: number][] = [
  ['karakhan', [-13, 1.5, 21], [-9, 2.6, 19], [0, 5, 0], 44, 16.9, 48],
  ['hibatulla', [10, 1.7, 43], [5, 4.2, 39], [0, 11.5, 0], 47, 17.2, 46],
  ['baidibek', [11, 2.6, 19], [6, 3.6, 16], [0, 7.4, 0], 42, 17.4, 40],
];

export class Film {
  readonly root = new T.Group();
  private sets = new Map<SetName, T.Group>();
  private takes: Take[];
  private camera!: T.PerspectiveCamera;
  private train!: FilmTrain;
  private nurislam: CharacterVisualRig;
  private dimash: CharacterVisualRig;
  private lake: Partial<Record<SetName, T.Mesh[]>> = {};
  private cabin!: Cabin;
  private wind!: WindFarm;
  private horses: Horse[] = [];
  private dust = new Puffs(150);
  private tone = new T.Color();
  private finder!: ReturnType<typeof viewfinder>;
  private view = new T.WebGLRenderTarget(480, 226, { type: T.HalfFloatType, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter });
  private eye = new T.PerspectiveCamera(38, 480 / 226, 0.1, 3800);
  /** Everything `look` is told is measured from here, so a camera can ride along. */
  private base: V3 = [0, 0, 0];
  private birds!: T.Object3D;
  private plain?: T.Object3D;
  hours = 18;

  constructor(private crew: Crew) {
    this.root.name = 'film';
    this.root.position.set(LOT.x, 0, LOT.z);
    crew.stage.scene.add(this.root);
    this.nurislam = crew.prepare(buildPlayerCharacterMesh(crew.textures, true));
    // On the train he is a student with a backpack like everybody else.
    this.dimash = crew.prepare(buildNpcCharacterMesh('dimash', crew.textures, true, undefined, { hasAk47OnBack: false }));
    this.takes = this.script().sort((a, b) => a.at - b.at);
    this.todo = this.plan();
    this.nurislam.root.visible = this.dimash.root.visible = false;
  }
  /** The set of one place, built when it is first needed. */
  private set(name: SetName, build: (root: T.Group) => void) {
    let root = this.sets.get(name);
    if (!root) {
      root = new T.Group();
      root.name = name;
      this.sets.set(name, root);
      build(root);
      this.root.add(root);
    }
    return root;
  }
  /** Place the camera on the lot. `keep` is the share of the width that a tall screen must still show. */
  private look(from: V3, to: V3, fov: number, keep = 0.62, roll = 0, near = 0.18) {
    const c = this.camera,
      [x, y, z] = this.base,
      wide = Math.tan(T.MathUtils.degToRad(fov / 2)),
      tan = Math.max(wide, (keep * wide * 1.78) / c.aspect);
    c.fov = T.MathUtils.radToDeg(Math.atan(Math.min(2.2, tan))) * 2;
    c.near = near;
    c.updateProjectionMatrix();
    c.position.set(from[0] + x + LOT.x, from[1] + y, from[2] + z + LOT.z);
    c.lookAt(to[0] + x + LOT.x, to[1] + y, to[2] + z + LOT.z);
    if (roll) c.rotateZ(roll);
  }
  /** The slight unrest of a camera that is held by hand. */
  private hand(t: number, size: number): V3 {
    return [
      (Math.sin(t * 1.7) * 0.6 + Math.sin(t * 3.9 + 1) * 0.3 + Math.sin(t * 9.1) * 0.08) * size,
      (Math.sin(t * 2.1 + 2) * 0.5 + Math.sin(t * 4.7) * 0.3 + Math.sin(t * 11.3) * 0.1) * size,
      (Math.sin(t * 1.3 + 4) * 0.5 + Math.sin(t * 5.3 + 2) * 0.25) * size,
    ];
  }

  /** The next take is shot in Taraz, in the coordinates of the map. */
  private city() {
    this.base = [-LOT.x, 0, -LOT.z];
    this.inTaraz = true;
  }
  /** True while the camera is in the real city, where cars and people have to be. */
  inTaraz = false;
  /** Put one of the friends on the set. */
  private put(rig: CharacterVisualRig, x: number, y: number, z: number, yaw: number) {
    const [bx, by, bz] = this.base;
    this.root.add(rig.root);
    rig.root.visible = true;
    rig.root.position.set(x + bx, y + by, z + bz);
    rig.root.rotation.set(0, yaw, 0);
    rig.emotionSprite.visible = false;
    if (rig.nameSprite) rig.nameSprite.visible = false;
    rig.shadowDisc.visible = false;
    rig.faceMat.color.setScalar(this.crew.stage.brightness);
  }

  /** A small lamp, measured like everything else from the base. */
  private bulb(i: 0 | 1, at: V3, reach: number, r: number, g: number, b: number) {
    const [x, y, z] = this.base;
    airUniforms.uBulb.value[i].set(at[0] + x + LOT.x, at[1] + y, at[2] + z + LOT.z, reach);
    airUniforms.uBulbColor.value[i].setRGB(r, g, b);
  }
  /** Keep the open sky out of a box around `at`. */
  private shelter(at: V3, half: V3, fill: number) {
    const [x, y, z] = this.base,
      [a, b] = airUniforms.uShelter.value;
    a.set(at[0] + x + LOT.x, at[1] + y, at[2] + z + LOT.z, fill);
    b.set(...half, 0);
  }
  /** Board the coach: from now on everything is measured from the floor of the compartment. */
  private ride(x: number, t: number, sway = 1) {
    this.base = [x, FLOOR + Math.sin(t * 13) * 0.0016 * sway + Math.sin(t * 7.3) * 0.0022 * sway, 0.07];
    this.cabin.root.position.set(...this.base);
    this.cabin.root.rotation.z = Math.sin(t * 2.2) * 0.0035 * sway;
    this.shelter([0, 1.2, 0.35], [1.12, 1.32, 1.25], 0.34);
  }
  /** Both friends by the window, facing each other. */
  private seated(t: number) {
    const { nurislam, dimash } = this;
    for (const [rig, s] of [
      [nurislam, 1],
      [dimash, -1],
    ] as const) {
      this.put(rig, s * 0.8, 0, 1.02, (-s * Math.PI) / 2);
      sit(rig, 0.48, 0.05);
      rig.upperBody.rotation.z = Math.sin(t * 1.9 + s) * 0.012;
    }
  }

  private script(): Take[] {
    const { nurislam, dimash } = this;
    return [
      {
        at: 0,
        set: ['skyline'],
        hours: 18.72,
        sun: 196,
        alps: 0,
        roll: (t, u) => {
          this.birds.position.set(-70 + t * 11, 26 + t * 1.6, -60 - t * 5);
          this.birds.rotation.y = 1.9;
          this.look([-8 + t * 2, 2.2 + 3.4 * ease(u), 122 - t * 9], [10 + t * 2, 47 + 3 * u, -330], 34, 0.72);
          return { focus: [0, 0, 60], water: this.lake.skyline, mist: 1.4, clarity: 0.55 };
        },
      },
      {
        at: cue.CAMPUS,
        set: ['campus'],
        hours: 18.8,
        sun: 236,
        alps: 0,
        roll: (t) => {
          const way = 1 + t * 1.45;
          for (const [rig, x, lag] of [
            [nurislam, -0.5, 0],
            [dimash, 0.5, 0.35],
          ] as const) {
            this.put(rig, x, 0, way - lag, 0);
            gait(rig, way * 2.6 + lag * 4, true, false, false, t);
            rig.headGroup.rotation.set(0.02, x < 0 ? 0.55 * ease(t, 0.2, 0.7) : -0.62 * ease(t, 1.1, 1.6), 0);
          }
          const [a, b] = this.hand(t + 3, 0.018);
          this.bulb(0, [1.9, 2.5, way + 3], 7, 5.2, 3.6, 2.5);
          this.bulb(1, [-3.4, 3.2, way - 2.2], 7, 3.2, 3.6, 5.2);
          this.look([1.25 - t * 0.16 + a, 1.12 + b, way + 3.5], [-0.05, 1.5, way - 1], 42, 0.5);
          return { focus: [0, 0, way], reach: 9, film: { focus: 3.4, blur: 0.8 }, mist: 1.2 };
        },
      },
      {
        at: cue.PLATFORM,
        set: ['platform', 'train'],
        hours: 18.95,
        sun: 250,
        alps: 0,
        roll: (t, u) => {
          this.train.place(0);
          this.train.open(ease(t, 0.1, 0.6));
          const way = 9.4 - t * 2.1;
          for (const [rig, z, lag] of [
            [nurislam, -4.1, 0],
            [dimash, -5.1, 0.5],
          ] as const) {
            const x = way + lag;
            this.put(rig, x, 0, z + 1.1 * ease(u) * (lag ? 0.6 : 1), -Math.PI / 2 + 0.24 * ease(u));
            gait(rig, x * 2.5 + lag, true, false, false, t);
            rig.headGroup.rotation.set(-0.05, lag ? -0.3 : 0.35 * ease(t, 0.4, 0.9), 0);
          }
          const [a, b] = this.hand(t + 9, 0.02);
          this.bulb(0, [way + 1.5, 4.7, -5.4], 11, 15, 11, 7);
          this.bulb(1, [0, 2.9, -2.5], 7, 9, 5.6, 2.6);
          this.look([way + 4.6 - 0.5 * u, 1.35 + b, -5.9 + a], [way - 6, 2.0, -2.1], 46, 0.55);
          return { focus: [way - 3, 0, -3], reach: 16, film: { focus: 5.2, blur: 0.4 }, mist: 2.6 };
        },
      },
      {
        at: cue.TRAIN_REVEAL,
        set: ['steppe', 'yurts', 'train'],
        hours: 18.35,
        sun: 128,
        alps: 0.35,
        roll: (t) => {
          // The locomotive bursts out of the dusk, close enough to touch.
          const head = 58 - t * 37;
          this.train.place(head);
          const [a, b] = this.hand(t * 3, 0.02);
          this.look([-24, 0.62 + b, 4.4 + a], [-3, 2.1, -0.6], 58, 0.62, -0.05);
          return { focus: [-10, 0, 0], reach: 30, film: { focus: 14, blur: 0.35 }, speed: 0, mist: 2.2 };
        },
      },
      {
        at: 9.29,
        set: ['steppe', 'yurts', 'train'],
        hours: 18.4,
        sun: 146,
        alps: 0.35,
        roll: (t, u) => {
          const head = 60 - t * 33;
          this.train.place(head);
          this.look(
            [head - 76 + 9 * u, 1.9 + 3.4 * ease(u), 33 - 5 * u],
            [head - 27 + 3 * u, 3.9, -4],
            40,
            0.7
          );
          return { focus: [head - 34, 0, 4], reach: 46, speed: 0.55, still: 78, mist: 2 };
        },
      },
      {
        at: cue.TABLE,
        set: ['steppe', 'belt', 'cabin'],
        hours: 18,
        sun: 26,
        lift: 27,
        alps: 0.6,
        roll: (t, u) => {
          this.ride(120 - t * 27, t);
          this.cabin.table.visible = true;
          airUniforms.uShelter.value[0].w = 0.62;
          const { phone, steam } = this.cabin;
          phone.show(t);
          // It buzzes when a message comes in.
          const buzz = CHAT.some(([at, , mine]) => !mine && t > at && t < at + 0.32) ? Math.sin(t * 190) * 0.0007 : 0;
          phone.root.position.x = -0.015 + buzz;
          steam.material.uniforms.time.value = t + 20;
          steam.material.uniforms.ink.value.setRGB(1.5, 1.2, 0.9);
          this.bulb(0, [0.5, 1.5, 0.9], 2.2, 0.32, 0.22, 0.13);
          this.look(
            [-0.1 + 0.09 * u, 1.135 - 0.05 * u, 0.79 + 0.03 * u],
            [0.052 - 0.03 * u, 0.772, 1.158],
            35,
            0.6,
            0.05 - 0.05 * u,
            0.02
          );
          const [x, y, z] = this.base;
          return { focus: [x, 0, z + 1.1], lift: y + 0.75, reach: 0.62, film: { focus: 0.5, blur: 0.62 }, mist: 0.3 };
        },
      },
      {
        at: cue.NIGHT,
        set: ['steppe', 'wind', 'cabin'],
        hours: 23.2,
        sun: -52,
        alps: 0.7,
        roll: (t, u) => {
          this.ride(96 - t * 27, t);
          this.wind.turn(t);
          this.cabin.table.visible = true;
          this.cabin.phone.show(-1);
          this.cabin.steam.material.uniforms.time.value = t;
          this.cabin.steam.material.uniforms.ink.value.setRGB(0.24, 0.19, 0.14);
          this.seated(t);
          // Dimash asks, Nurislam smiles at the window and answers.
          dimash.headGroup.rotation.set(0.04, 0.24 - 0.2 * ease(t, 3, 3.6), 0);
          nurislam.headGroup.rotation.set(-0.03, -0.2 - 0.52 * ease(t, 2.5, 3.2), 0.02);
          this.bulb(0, [0.86, 1.36, 1.2], 2.4, 0.62, 0.36, 0.16);
          this.bulb(1, [-0.86, 1.36, 1.2], 2.4, 0.62, 0.36, 0.16);
          const [a, b] = this.hand(t, 0.006);
          this.look([0.09 - 0.12 * u + a, 1.3 + b, -0.72 + 0.16 * ease(u)], [0, 1.16, 1.5], 50, 0.78, 0, 0.06);
          const [x, y] = this.base;
          return { focus: [x, 0, 0.9], lift: y + 1, reach: 2.4, film: { focus: 1.75, blur: 0.22 }, mist: 0.6 };
        },
      },
      {
        at: cue.TUNNEL,
        set: ['steppe', 'tunnel', 'train'],
        hours: 5.05,
        sun: 250,
        roll: (t) => {
          // One pair of lamps passes on every beat.
          const speed = LAMP_GAP / 0.67416,
            x = ENTRY + speed * (1.655 - t),
            inside = x < ENTRY && x > EXIT;
          this.train.place(x + 48 - 2.5);
          this.set('steppe', () => {}).children[1].visible = false;
          this.hours = t > 2 ? 6.6 : 5.05;
          const next = ENTRY - LAMP_GAP * (Math.ceil((ENTRY - x) / LAMP_GAP - 0.5) + 0.5);
          if (inside || t < 1.7) {
            const lamp = Math.min(next, ENTRY - LAMP_GAP / 2);
            this.bulb(0, [lamp, 3.4, 0], 34, 130, 62, 20);
            if (lamp + LAMP_GAP < ENTRY) this.bulb(1, [lamp + LAMP_GAP, 3.4, 0], 34, 130, 62, 20);
            else this.bulb(1, [x - 15, 2.4, 1], 30, 46, 40, 28);
          }
          this.shelter([(ENTRY + EXIT) / 2, 3, 0], [(ENTRY - EXIT) / 2, 5, 6], 0.05);
          airUniforms.uBeam.value.set(x - 2.4 + LOT.x, 1.8, LOT.z, 90);
          airUniforms.uBeamDir.value.set(-1, -0.02, 0, 0.965).normalize();
          airUniforms.uBeamDir.value.w = 0.962;
          airUniforms.uBeamColor.value.setRGB(30, 26, 18);
          const rush = 0.012 + 0.012 * ease(t, 1.4, 2);
          const [a, b] = this.hand(t * 4, rush);
          this.look([x, 2.3 + b, 2.62 + a], [x - 20, 2.5 + b, 0.9], 66, 0.7, a * 0.4);
          // The far portal grows into white light.
          const out = ease(t, 4.75, 5.39);
          return { focus: [x - 12, 0, 0], reach: 34, speed: 0.6, still: 7, mist: 4, dark: -out };
        },
      },
      {
        at: cue.SUNRISE,
        set: ['viaduct', 'train'],
        hours: 6.72,
        sun: 31,
        roll: (t, u) => {
          this.train.place(58 - t * 17, DECK + 0.01, -0.1);
          this.look([-34 + 9 * u, 2.3 + 3.4 * ease(u), -176 + 12 * u], [-6 + 3 * u, 21.5, 0], 27, 0.66);
          return {
            focus: [10, 0, -20],
            reach: 120,
            water: this.lake.viaduct,
            mist: 2.6,
            clarity: 0.5,
            dark: -0.9 * (1 - ease(t, 0, 0.55)),
          };
        },
      },
      {
        at: cue.STEPPE,
        set: ['steppe', 'yurts', 'train', 'herd'],
        hours: 8.4,
        sun: 214,
        alps: 0.4,
        roll: (t, u) => {
          const x = 70 - t * 17;
          this.train.place(x + 36 - 9 * u);
          this.run(t, x);
          this.look([x - 13 - 2 * u, 1.35 + 0.35 * u, 21.5 - 1.5 * u], [x - 1.5, 1.9, 6], 38, 0.66);
          return { focus: [x - 2, 0, 9], reach: 26, speed: 0.6, still: 34, mist: 1.8 };
        },
      },
      {
        at: 37.6,
        set: ['steppe', 'yurts', 'train', 'herd'],
        hours: 8.5,
        sun: 226,
        alps: 0.4,
        roll: (t, u) => {
          const x = 30 - t * 17;
          this.train.place(x + 26 - 12 * u);
          this.run(t + 2.7, x);
          const [a, b] = this.hand(t * 3, 0.03);
          this.look([x - 15.5 + 3 * u, 0.8 + b, 11.4 + a], [x - 4, 1.65, 8.6], 34, 0.5, -0.03);
          return { focus: [x - 4, 0, 9], reach: 18, speed: 0.5, still: 40, film: { focus: 9.5, blur: 0.3 }, mist: 2.2 };
        },
      },
      {
        at: cue.AERIAL,
        set: [],
        hours: 15.4,
        roll: (t, u) => {
          this.city();
          const metres = stationMetres + 1760 - t * 34,
            p = railPoint(metres - 40);
          followLine(this.crew.express, metres);
          this.look([p.x + 64 - 26 * u, 31 + 16 * ease(u), p.z - 74 - 4 * u], [p.x - 74 + 34 * u, 3, p.z + 62 - 22 * u], 47, 0.6, 0.05 - 0.07 * u);
          return { focus: [p.x, 0, p.z], reach: 96, clarity: 0.62, speed: 0.25, still: 30 };
        },
      },
      {
        at: cue.OUTSKIRTS,
        set: ['sign'],
        hours: 16.6,
        sun: T.MathUtils.radToDeg(SIGN.yaw) + 42,
        roll: (t, u) => {
          this.city();
          followLine(this.crew.express, SIGN.metres + 30 - t * 27);
          const { x, z, yaw } = SIGN,
            c = Math.cos(yaw),
            n = Math.sin(yaw),
            at = (along: number, y: number, out: number): V3 => [x + along * c + out * n, y, z - along * n + out * c];
          this.look(at(-6.5 + 1.6 * u, 1.5 + 0.5 * u, 15.5 - 1.5 * u), at(1.2, 3.5, -2), 46, 0.62);
          return { focus: [x, 0, z], reach: 34, film: { focus: 16, blur: 0.16 } };
        },
      },
      ...SIGHTS.map(
        ([id, from, to, target, fov, hours, sun], i): Take => ({
          at: cue.SIGHTS + i * cue.BEAT * 2,
          set: [],
          hours,
          sun: T.MathUtils.radToDeg(LANDMARKS.find((l) => l.id === id)!.yaw) + sun,
          roll: (_, u) => {
            this.city();
            const site = LANDMARKS.find((l) => l.id === id)!,
              c = Math.cos(site.yaw),
              n = Math.sin(site.yaw),
              at = ([a, y, b]: V3): V3 => [site.x + a * c + b * n, y, site.z - a * n + b * c],
              mix = from.map((v, k) => v + (to[k] - v) * u) as V3;
            this.look(at(mix), at(target), fov, 0.6);
            return { focus: at([target[0] * 0.6, 0, target[2] * 0.6 + 8]), reach: 60 };
          },
        })
      ),
      {
        at: cue.SNAPSHOT,
        set: ['steppe', 'shore', 'cabin'],
        hours: 10.2,
        sun: 74,
        lift: 34,
        roll: (t) => {
          this.ride(110 - t * 25, t);
          this.cabin.table.visible = false;
          this.seated(t);
          const up = ease(t, 0.35, 1.5),
            click = 4.4;
          // Dimash stands up to the window and frames the lake.
          this.put(dimash, 0.2, -0.2, 0.42, -0.12);
          gait(dimash, 0, false, false, false, t);
          for (const [arm, fore, s] of [
            [dimash.leftArm, dimash.leftForearm, -1],
            [dimash.rightArm, dimash.rightForearm, 1],
          ] as const) {
            arm.rotation.set(-0.5 - 0.85 * up, s * 0.1, s * 0.05 - s * 0.36 * up);
            fore.rotation.set(-0.5 - 0.2 * up, 0, 0);
          }
          dimash.headGroup.rotation.set(0.03, 0, 0.02 * Math.sin(t * 2));
          nurislam.headGroup.rotation.set(-0.04, -0.75, 0);
          const [a, b] = this.hand(t, 0.006);
          this.finder.root.position.set(-0.03 + a * 0.5, 0.9 + 0.42 * up + b, 0.99 - 0.04 * up);
          this.finder.root.rotation.set(0.02 - 0.5 * (1 - up), 0.1, 0.02 * Math.sin(t * 1.7));
          this.finder.root.scale.setScalar(1.55);
          this.bulb(0, [-0.5, 2, -0.5], 3.4, 1.7, 1.6, 1.5);
          this.bulb(1, [0.2, 1.5, 1.3], 2.2, 0.5, 0.55, 0.62);
          this.look([-0.37 + a, 1.57 + b, -0.26 + 0.12 * ease(t, 0, 4)], [-0.06, 1.3, 1.5], 46, 0.6, 0, 0.05);
          this.expose(t < click);
          const [x, y] = this.base,
            flash = ease(t, click - 0.05, click) * (1 - ease(t, click, click + 0.4));
          return { focus: [x, 0, 0.9], lift: y + 1.1, reach: 2.4, film: { focus: 1.25, blur: 0.18 }, water: this.lake.shore, dark: -0.85 * flash, mist: 0.6, clarity: 0.6 };
        },
      },
    ];
  }
  /** The herd in full gallop around `x`. */
  private run(t: number, x: number) {
    this.horses.forEach((h, i) => {
      const lane = 7.4 + (i % 3) * 2.1 + rand(i) * 1.1,
        back = -8 + i * 2.35 + rand(i + 4) * 1.4 + Math.sin(t * 0.8 + i) * 0.7;
      h.root.position.set(x + back, 0, lane);
      h.root.rotation.y = -Math.PI / 2 + Math.sin(t * 0.9 + i * 2) * 0.05;
      h.gallop(t * 2.35 + rand(i + 9) * 3);
    });
    // Dust from the hooves hangs in the air behind the herd.
    const life = 1.5,
      n = 140;
    this.dust.begin();
    for (let k = 0; k < n; k++) {
      const age = (t / life + k / n) % 1,
        born = Math.floor(t / life + k / n) * 31 + k,
        h = this.horses[k % this.horses.length].root.position;
      this.tone.setRGB(0.62, 0.5, 0.36);
      this.dust.add(
        h.x + 0.4 + age * life * 15 + LOT.x,
        0.15 + age * (0.9 + 0.8 * rand(born)),
        h.z + (rand(born + 2) - 0.5) * 1.6 + LOT.z,
        0.35 + age * 1.9,
        this.tone,
        0.42 * (1 - age) * Math.min(1, age * 9),
        false,
        rand(born + 5)
      );
    }
    this.dust.end(this.crew.stage.smokeLight);
  }
  /** Show in the viewfinder what a second camera sees through the window. */
  private expose(live: boolean) {
    if (!live) return;
    const { eye, cabin, finder } = this,
      [x, y] = this.base,
      actors = [cabin.root, finder.root, this.nurislam.root, this.dimash.root],
      seen = actors.map((o) => o.visible);
    eye.position.set(x + LOT.x, y + 1.3, LOT.z + 2);
    eye.lookAt(x + LOT.x + 2, y + 2.4, LOT.z + 60);
    eye.updateMatrixWorld();
    for (const o of actors) o.visible = false;
    this.crew.stage.picture(eye, this.view);
    actors.forEach((o, i) => (o.visible = seen[i]));
  }
  private build(name: SetName) {
    const { stage, textures } = this.crew;
    if (name === 'skyline')
      this.set(name, (root) => {
        const { root: city, water, birds } = skyline(stage, textures.barkMap);
        root.add(city);
        this.lake.skyline = [water];
        this.birds = birds;
      });
    if (name === 'campus') this.set(name, (root) => root.add(campus(stage, textures.barkMap)));
    if (name === 'platform') this.set(name, (root) => root.add(platform(stage)));
    if (name === 'steppe')
      this.set(name, (root) => {
        const line = steppe(stage);
        // The lake has a shore of its own.
        this.plain = line.children[0];
        root.add(line, telegraph(-420, 420, -10.6));
      });
    if (name === 'yurts')
      this.set(name, (root) =>
        root.add(
          yurts([
            [-46, -44, 0.5, 1],
            [-36, -52, -0.3, 1.15],
            [-60, -58, 0.9, 0.95],
            [14, -46, 0.2, 1.1],
            [24, -56, -0.5, 1],
          ])
        )
      );
    if (name === 'train') this.set(name, (root) => root.add((this.train = new FilmTrain()).root));
    if (name === 'cabin')
      this.set(name, (root) => {
        this.cabin = new Cabin(airUniforms.uNoise);
        this.finder = viewfinder(this.view.texture);
        this.cabin.root.add(this.finder.root);
        root.add(this.cabin.root);
      });
    if (name === 'belt')
      this.set(name, (root) => {
        // A wind break of poplars. Its shade sweeps through the compartment.
        const { trunks, near } = buildTrees(
          Array.from({ length: 22 }, (_, i) => [-170 + i * 15 + rand(i) * 3, 9.4 + rand(i + 2)] as const),
          textures.barkMap
        );
        root.add(...trunks, ...near);
      });
    if (name === 'wind') this.set(name, (root) => root.add((this.wind = new WindFarm()).root));
    if (name === 'tunnel') this.set(name, (root) => root.add(tunnel(stage)));
    if (name === 'viaduct')
      this.set(name, (root) => {
        const { root: arches, water } = viaduct(stage, textures.barkMap);
        root.add(arches);
        this.lake.viaduct = [water];
      });
    if (name === 'shore')
      this.set(name, (root) => {
        const { root: bank, water } = shore(stage, textures.barkMap);
        root.add(bank);
        this.lake.shore = [water];
      });
    if (name === 'sign')
      this.set(name, (root) => {
        const sign = townSign();
        sign.position.set(SIGN.x - LOT.x, 0, SIGN.z - LOT.z);
        sign.rotation.y = SIGN.yaw;
        root.add(sign);
      });
    if (name === 'herd')
      this.set(name, (root) => {
        for (let i = 0; i < 10; i++) {
          const h = new Horse(i);
          this.horses.push(h);
          root.add(h.root);
        }
        root.add(this.dust.mesh);
      });
  }
  /** Pose the sets and the camera for second `t`. */
  play(t: number, camera: T.PerspectiveCamera): Frame {
    this.camera = camera;
    const { stage, meadow } = this.crew;
    let i = this.takes.length - 1;
    while (i > 0 && this.takes[i].at > t) i--;
    const take = this.takes[i],
      until = this.takes[i + 1]?.at ?? cue.ARRIVAL_START;
    if (take !== this.current) {
      this.current = take;
      for (const name of take.set) this.build(name);
      for (const [name, root] of this.sets) root.visible = take.set.includes(name);
      this.nurislam.root.visible = this.dimash.root.visible = false;
      if (this.finder) this.finder.root.visible = take.at === cue.SNAPSHOT;
      for (const o of this.sets.get('steppe')?.children ?? []) o.visible = true;
      stage.jumped();
    }
    this.hours = take.hours;
    stage.sunTurn = take.sun ?? null;
    stage.alps = take.alps ?? 1;
    stage.sunLift = take.lift ?? null;
    const lakeside = take.set.includes('shore');
    meadow.steppe.set(take.set.includes('steppe') ? 2.6 : 0.001, LOT.z - 2.75, 5.9, lakeside ? LOT.z + 10 : 1e6);
    if (take.set.includes('tunnel')) meadow.steppe.x = 0.001;
    if (this.plain) this.plain.visible = !lakeside;
    this.base = [0, 0, 0];
    this.inTaraz = false;
    for (const b of airUniforms.uBulb.value) b.w = 0;
    airUniforms.uShelter.value[0].w = 1;
    airUniforms.uBeam.value.w = 0;
    const frame = take.roll(t - take.at, clamp((t - take.at) / (until - take.at)));
    frame.focus = [frame.focus[0] + LOT.x, frame.focus[1], frame.focus[2] + LOT.z];
    return frame;
  }
  private current: Take | null = null;

  private todo: { build: boolean; run(): void }[];
  private compiling = false;
  /** Every set stands, and every shader and buffer has been on the graphics card. */
  get ready() {
    return !this.todo.length && !this.compiling;
  }
  /**
   * One more step towards that, so no cut stutters: first the sets, then all shaders at once in
   * the background, then a glance at every take. Call it now and then behind the title screen.
   */
  prepare(camera: T.PerspectiveCamera) {
    if (this.compiling) return;
    this.scout = camera;
    this.todo.shift()?.run();
  }
  /** The player will not wait: build what is missing and leave the rest to the first frame. */
  hurry() {
    for (const { build, run } of this.todo.splice(0)) if (build) run();
    this.compiling = false;
  }
  private scout!: T.PerspectiveCamera;
  private plan() {
    const names = new Set(this.takes.flatMap((t) => t.set));
    return [
      ...[...names].map((name) => ({
        build: true,
        run: () => {
          this.build(name);
          this.sets.get(name)!.visible = false;
        },
      })),
      {
        build: false,
        run: () => {
          this.compiling = true;
          void this.crew.stage.warm(this.scout).then(() => (this.compiling = false));
        },
      },
      ...this.takes.map((take) => ({
        build: false,
        run: () => {
          const c = new T.PerspectiveCamera(50, this.scout.aspect, 0.18, 3800);
          this.play(take.at + 0.1, c);
          c.updateMatrixWorld();
          this.crew.stage.prime(c);
          this.rest();
        },
      })),
    ];
  }
  /** Hand the stage back to the game. */
  rest() {
    const { stage, meadow } = this.crew;
    this.current = null;
    for (const root of this.sets.values()) root.visible = false;
    this.nurislam.root.visible = this.dimash.root.visible = false;
    stage.sunTurn = stage.sunLift = null;
    stage.alps = 1;
    meadow.steppe.x = 0;
    for (const b of airUniforms.uBulb.value) b.w = 0;
    airUniforms.uShelter.value[0].w = 1;
    airUniforms.uBeam.value.w = 0;
    stage.jumped();
  }
  dispose() {
    this.rest();
    this.root.removeFromParent();
    const shared = new Set<unknown>(Object.values(this.crew.textures));
    this.root.traverse((o) => {
      if (o instanceof T.SkinnedMesh) o.skeleton.dispose();
      if (o instanceof T.InstancedMesh) o.dispose();
      if (!(o instanceof T.Mesh || o instanceof T.LineSegments)) return;
      o.geometry.dispose();
      const { map } = o.material as T.MeshBasicMaterial;
      if (map instanceof T.CanvasTexture && !shared.has(map)) map.dispose();
    });
    this.view.dispose();
    this.sets.clear();
  }
}
