import type { Object3D, Vector3 } from 'three';
import { cabOf, placesOf } from '../bodywork';
import type { CharacterVisualRig } from '../people';
import type { ProceduralTextureSet } from '../textures';
import type { NpcState } from '../types';
import type { WorldSimState } from '../vehiclePhysics';
import { passenger } from './driving';
import { NpcMotion, type Noise } from './npc';
import type { Row } from './sheet';

// Everybody but Nurislam. People close by get a full figure, the rest belong to crowd.ts. Figures
// are kept for reuse, and those far from the camera are moved less often.

interface Player {
  rig: CharacterVisualRig;
  motion: NpcMotion;
}
export interface CastLimits {
  /** Full figures among the passers-by, and how close they have to be, metres. */
  most: number;
  reach: number;
}
/** Sounds that make people look up, and how far they carry. */
const LOUD: Partial<Record<string, number>> = {
  gunshot: 55,
  patrol_shot: 45,
  explosion: 110,
  collision_heavy: 38,
  collision_light: 14,
  horn: 20,
  player_hit: 12,
  pedestrian_hit: 16,
};
const HIDE = 130;
const lookOf = (n: Pick<NpcState, 'appearance' | 'officer'>) => (n.officer ? 'officer:' + n.officer.division : n.appearance);

/** Set the face and its light. */
export function face(rig: CharacterVisualRig, textures: ProceduralTextureSet, excited: boolean, brightness: number) {
  const map = excited
    ? textures.faceExcitedMap
    : rig.baseMood === 'cheerful'
      ? textures.faceCheerfulMap
      : rig.baseMood === 'calm'
        ? textures.faceCalmMap
        : textures.faceHappyMap;
  // Eyes and brows are painted without lighting. At noon they are bright, at night they are not.
  rig.faceMat.color.setScalar(brightness);
  if (rig.faceMat.map === map) return;
  rig.faceMat.map = map;
  rig.faceMat.needsUpdate = true;
}

export class Cast {
  /** Passers-by with a full figure. The crowd leaves them out. */
  readonly near = new Set<number>();
  private on = new Map<string, Player>();
  private spare: CharacterVisualRig[] = [];
  private noises: Noise[] = [];
  constructor(
    private stage: Object3D,
    private textures: ProceduralTextureSet,
    private build: (n: NpcState) => CharacterVisualRig,
    /** Phase of somebody the crowd has shown until now. */
    private step: (id: number) => number | undefined = () => undefined
  ) {}

  /**
   * Figures are sewn before anybody needs them. One takes several milliseconds, too long for the
   * frame in which somebody walks round the corner. `looks` tells how many of each.
   */
  *rehearse(looks: [n: Pick<NpcState, 'appearance' | 'officer'>, count: number][]): Generator<void, void> {
    for (const [n, count] of looks) {
      const name = lookOf(n);
      for (let have = this.spare.filter((r) => r.root.name === name).length; have < count; have++) {
        const rig = this.build(n as NpcState);
        rig.root.name = name;
        rig.root.visible = false;
        this.stage.add(rig.root);
        this.spare.push(rig);
        yield;
      }
    }
  }
  /** Somebody who is waiting for an entrance. */
  get understudy(): CharacterVisualRig | undefined {
    return this.spare[0];
  }
  rigOf(id: string) {
    return this.on.get(id)?.rig;
  }
  motionOf(id: string) {
    return this.on.get(id)?.motion;
  }
  /** Phase of the walk of a passer-by, for the crowd that takes over from here. */
  beatOf = (id: number) => this.on.get('walker_' + id)?.motion.actor.stride.phase;

  /** Remember what was loud in this step of the game. */
  listen(sim: WorldSimState, dt: number) {
    for (const q of this.noises) q.age += dt;
    this.noises = this.noises.filter((q) => q.age < 2.5);
    for (const e of sim.events) {
      const reach = LOUD[e.type];
      if (reach && this.noises.length < 12) this.noises.push({ x: e.x, z: e.z, age: 0, reach });
    }
  }

  /** Who gets a full figure? Those who have one keep it a little longer, so nobody flickers. */
  private choose(sim: WorldSimState, limits: CastLimits) {
    const p = sim.player,
      found: { id: number; d: number }[] = [];
    for (const n of sim.npcs) {
      if (n.routeId === undefined || n.inPlayerVehicle) continue;
      const d = Math.hypot(n.x - p.x, n.z - p.z) * (this.near.has(n.routeId) ? 0.8 : 1);
      if (d < limits.reach) found.push({ id: n.routeId, d });
    }
    found.sort((a, b) => a.d - b.d);
    this.near.clear();
    for (const f of found.slice(0, limits.most)) this.near.add(f.id);
  }

  update(sim: WorldSimState, camera: Vector3, dt: number, brightness: number, limits: CastLimits) {
    this.choose(sim, limits);
    const here = new Set<string>();
    for (const n of sim.npcs) if (n.routeId === undefined || this.near.has(n.routeId)) here.add(n.id);
    for (const [id, q] of this.on) {
      if (here.has(id)) continue;
      q.rig.root.visible = false;
      this.spare.push(q.rig);
      this.on.delete(id);
    }
    for (const n of sim.npcs) {
      if (!here.has(n.id)) continue;
      const q = this.on.get(n.id) ?? this.enter(n);
      this.show(q, n, sim, camera, dt, brightness);
    }
  }

  /** A friend in the car: the place is given out in the order of the squad. */
  private seat(n: NpcState, sim: WorldSimState) {
    const v = sim.vehicles.find((c) => c.id === sim.player.inVehicleId);
    if (!v) return null;
    const i = sim.npcs.filter((o) => o.inPlayerVehicle).indexOf(n),
      key = v.specId + i;
    let row = this.seats.get(key);
    if (row === undefined) {
      const place = placesOf(v.specId)[i];
      this.seats.set(key, (row = place ? passenger(cabOf(v.specId), place, v.specId === 'steppe_bike') : null));
    }
    return row && { v, row };
  }
  private seats = new Map<string, Row | null>();

  private enter(n: NpcState): Player {
    const look = lookOf(n),
      i = this.spare.findIndex((r) => r.root.name === look);
    const rig = i < 0 ? this.build(n) : this.spare.splice(i, 1)[0];
    rig.root.name = look;
    const scale = n.routeId === undefined ? 1 : 0.91 + (n.routeId % 7) * 0.024;
    rig.root.scale.setScalar(scale);
    if (i < 0) this.stage.add(rig.root);
    const q = { rig, motion: new NpcMotion(n, scale) },
      beat = n.routeId === undefined ? undefined : this.step(n.routeId);
    if (beat !== undefined && !n.pauseTimer && !n.stay) q.motion.join(n, beat);
    this.on.set(n.id, q);
    return q;
  }

  private show({ rig, motion }: Player, n: NpcState, sim: WorldSimState, camera: Vector3, dt: number, brightness: number) {
    const far = Math.hypot(n.x - camera.x, n.z - camera.z);
    motion.riding = n.inPlayerVehicle ? this.seat(n, sim) : null;
    rig.root.visible = (!n.inPlayerVehicle || !!motion.riding) && far < HIDE;
    if (!rig.root.visible) return;
    // Beyond 25 metres every second frame is enough, beyond 50 every third.
    if (motion.update(n, sim, dt, this.noises, far < 25 ? 1 : far < 50 ? 2 : 3)) motion.apply(rig);
    const down = n.isDead || n.knockdownTimer > 0 || n.y > 0.1;
    rig.shadowDisc.visible = !down && !motion.riding;
    this.gear(rig, n, sim, down);
    if (rig.nameSprite) {
      // Limit the projected width when a friend is close to the camera.
      const distance = camera.distanceTo(rig.root.position),
        width = Math.min(2.5, distance * 0.27);
      rig.nameSprite.scale.set(width, width * 0.248, 1);
      rig.nameSprite.visible = sim.phase === 'playing' && distance > 2.25 && !down && !motion.riding;
    }
    const excited = n.role === 'friend' && n.greetPauseTimer > 0 && !down;
    face(rig, this.textures, excited, brightness);
    rig.emotionSprite.visible = sim.phase === 'playing' && excited;
    if (excited) rig.emotionSprite.position.set(0, 2.94 + Math.sin(sim.elapsedTime * 7) * 0.06, 0);
  }

  /** Pistols of the police and of the crews. What comes out of them is made in vfx/guns.ts. */
  private gear(rig: CharacterVisualRig, n: NpcState, sim: WorldSimState, down: boolean) {
    const kit = rig.service;
    if (!kit) return;
    const g = n.gang,
      o = n.officer;
    if (g) {
      kit.gun.visible = !down && (g.hostile || g.war);
      return;
    }
    kit.gun.visible = !!o && !down && sim.wantedLevel >= 2 && !o.grabbing && !o.emerging;
  }
}
