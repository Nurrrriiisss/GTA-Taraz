import { MathUtils } from 'three';
import { INTRO_LENGTH, STEP_OUT } from '../introTiming';
import type { CharacterVisualRig } from '../people';
import { stationPoint, TARAZ_STATION_YAW } from '../tarazMapData';
import type { ProceduralTextureSet } from '../textures';
import { Actor } from './actor';
import { face } from './cast';
import { blend, row, TORSO } from './sheet';
import { Idle } from './idle';
import { STRAP } from './social';

const smooth = MathUtils.smoothstep;
/** Floor of the coach, its step, and the platform, by the distance from the middle of the train. */
const floorAt = (d: number) => (d < 1.78 ? 0.86 : d < 2.2 ? 0.44 : 0.034);
const door = stationPoint(0, 0),
  ahead = stationPoint(0, -1),
  outX = ahead.x - door.x,
  outZ = ahead.z - door.z;

/** The two students get off the train and walk out onto the platform. */
export class Arrival {
  private friend = new Actor();
  private last = -1;
  private idle = [new Idle(20), new Idle(4)];
  private rows = [row(), row()];
  constructor(private me: Actor) {}

  update(
    t: number,
    mine: CharacterVisualRig,
    other: CharacterVisualRig | undefined,
    at: { x: number; z: number; yaw: number },
    brightness: number,
    textures: ProceduralTextureSet
  ) {
    const dt = MathUtils.clamp(t - this.last, 0, 0.1),
      jumped = this.last < 0 || t < this.last || t - this.last > 0.5;
    this.last = t;
    this.step(this.me, mine, 0, t, dt, jumped, t < INTRO_LENGTH ? null : at);
    face(mine, textures, false, brightness);
    if (other && t < INTRO_LENGTH) {
      this.step(this.friend, other, 1, t, dt, jumped, null);
      face(other, textures, false, brightness);
      if (other.nameSprite) other.nameSprite.visible = false;
    }
  }

  private step(a: Actor, rig: CharacterVisualRig, who: 0 | 1, t: number, dt: number, jumped: boolean, end: { x: number; z: number; yaw: number } | null) {
    const late = who * 0.57,
      age = t - STEP_OUT - late;
    rig.root.visible = !!end || age >= 0;
    rig.shadowDisc.visible = true;
    rig.emotionSprite.visible = false;
    if (!rig.root.visible) return;
    const u = MathUtils.clamp(age / (INTRO_LENGTH - STEP_OUT - late), 0, 1),
      lane = (who ? 1.16 : -0.86) * smooth(u, 0.05, 0.73),
      dist = 1.62 + (who ? 6.03 : 6.48) * (1 - (1 - u) ** 1.33);
    const p = end ?? { ...stationPoint(lane, -dist), yaw: TARAZ_STATION_YAW - Math.PI - (who ? 1 : -1) * 0.31 * Math.sin(u * Math.PI) };
    a.ground = (x, z) => floorAt((x - door.x) * outX + (z - door.z) * outZ);
    if (jumped || dt <= 0) a.cut();
    const b = a.body,
      go = !jumped && dt > 0;
    a.follow({ x: p.x, y: 0, z: p.z, yaw: p.yaw, vx: go ? (p.x - b.x) / dt : 0, vz: go ? (p.z - b.z) / dt : 0, grounded: true }, Math.max(dt, 1e-3));
    const r = this.idle[who].draw(this.rows[who], dt, 1 - a.go, true);
    a.locomotion(r, Math.max(dt, 1e-3));
    // Dimash keeps a hand on the strap of his bag.
    if (who) blend(a.row, STRAP, 0.9, RIGHT);
    this.idle[who].breathe(a.row, dt, 0);
    // A look around: home at last.
    a.gaze(who ? -0.5 * smooth(u, 0.3, 0.5) * (1 - smooth(u, 0.75, 0.95)) : 0.55 * smooth(u, 0.35, 0.55) * (1 - smooth(u, 0.8, 1)), -0.05, Math.max(dt, 1e-3));
    a.y = a.stride.level;
    a.finish(Math.max(dt, 1e-3));
    a.apply(rig);
  }
}
const RIGHT = new Uint8Array(TORSO);
for (let i = 0; i < 18; i++) RIGHT[i] = 0;
for (let i = 18 + (RIGHT.length - 18) / 2; i < RIGHT.length; i++) RIGHT[i] = 0;
