import { Group, Quaternion, Vector3 } from 'three';

// The skeleton shared by everyone on foot. The model faces +Z, so the right hand is at -X.
// All joints have the axes of the model in the rest pose: arms and legs hang along -Y.

export const BONES = [
  'hips',
  'spine',
  'chest',
  'neck',
  'head',
  'claviR',
  'armR',
  'foreR',
  'handR',
  'gripR',
  'claviL',
  'armL',
  'foreL',
  'handL',
  'gripL',
  'legR',
  'shinR',
  'footR',
  'toeR',
  'legL',
  'shinL',
  'footL',
  'toeL',
] as const;
export type Bone = (typeof BONES)[number];
export const BONE_COUNT: number = BONES.length;
/** Bone numbers by name. */
export const at = Object.fromEntries(BONES.map((b, i) => [b, i])) as Record<Bone, number>;

/** Joints in the rest pose, measured from the ground between the feet. Metres. */
const right: Partial<Record<Bone, [number, number, number]>> = {
  claviR: [-0.05, 1.41, 0],
  armR: [-0.246, 1.37, 0],
  foreR: [-0.246, 1.121, 0],
  handR: [-0.246, 0.886, 0],
  gripR: [-0.246, 0.822, 0.012],
  legR: [-0.105, 0.84, 0],
  shinR: [-0.105, 0.45, 0],
  footR: [-0.105, 0.085, 0],
  toeR: [-0.105, 0.02, 0.115],
};
export const REST: Vector3[] = BONES.map((b) => {
  if (b === 'hips') return new Vector3(0, 0.9, 0);
  if (b === 'spine') return new Vector3(0, 1, 0);
  if (b === 'chest') return new Vector3(0, 1.19, -0.005);
  if (b === 'neck') return new Vector3(0, 1.455, -0.01);
  if (b === 'head') return new Vector3(0, 1.532, 0);
  const [x, y, z] = right[(b.slice(0, -1) + 'R') as Bone]!;
  return new Vector3(b.endsWith('R') ? x : -x, y, z);
});
const above: Partial<Record<Bone, Bone>> = {
  spine: 'hips',
  chest: 'spine',
  neck: 'chest',
  head: 'neck',
  claviR: 'chest',
  armR: 'claviR',
  foreR: 'armR',
  handR: 'foreR',
  gripR: 'handR',
  legR: 'hips',
  shinR: 'legR',
  footR: 'shinR',
  toeR: 'footR',
};
/** Number of the parent bone, -1 for the hips. Parents always come before their children. */
export const PARENT: number[] = BONES.map((b) => {
  const p = above[b] ?? above[(b.slice(0, -1) + 'R') as Bone];
  if (!p) return -1;
  return at[(b.endsWith('L') && p.endsWith('R') ? p.slice(0, -1) + 'L' : p) as Bone];
});
/** Position of each joint in its parent. */
export const OFFSET: Vector3[] = REST.map((r, i) =>
  PARENT[i] < 0 ? r.clone() : r.clone().sub(REST[PARENT[i]])
);
/** Everything above the belt. */
export const UPPER: boolean[] = BONES.map((b) => !/^(hips|leg|shin|foot|toe)/.test(b));

/** 0 is the right side, 1 the left. OUT turns "away from the body" into an X direction. */
export type Side = 0 | 1;
export const SIDES: Side[] = [0, 1];
export const OUT = [-1, 1] as const;
export const ARM = [at.armR, at.armL] as const,
  CLAVI = [at.claviR, at.claviL] as const,
  FORE = [at.foreR, at.foreL] as const,
  HAND = [at.handR, at.handL] as const,
  GRIP = [at.gripR, at.gripL] as const,
  LEG = [at.legR, at.legL] as const,
  SHIN = [at.shinR, at.shinL] as const,
  FOOT = [at.footR, at.footL] as const,
  TOE = [at.toeR, at.toeL] as const;

export const UPPER_ARM = 0.249,
  FOREARM = 0.235,
  THIGH = 0.39,
  SHANK = 0.365,
  /** Height of the ankle over the sole, and where heel and ball touch the ground, from the ankle. */
  ANKLE = 0.085,
  BALL = 0.115,
  HEEL = -0.08;

/** Local rotations of all joints, and how far the hips have moved from the rest pose. */
export class Pose {
  readonly hips = new Vector3();
  readonly q: Quaternion[] = BONES.map(() => new Quaternion());
  copy(p: Pose) {
    this.hips.copy(p.hips);
    for (let i = 0; i < BONE_COUNT; i++) this.q[i].copy(p.q[i]);
    return this;
  }
  /** Move towards another pose, the whole body or the bones of a mask only. */
  mix(p: Pose, t: number, mask?: readonly boolean[]) {
    if (t <= 0) return this;
    if (!mask) this.hips.lerp(p.hips, t);
    for (let i = 0; i < BONE_COUNT; i++) if (!mask || mask[i]) this.q[i].slerp(p.q[i], t);
    return this;
  }
}

/** Where the joints of a pose end up, in the space of the model. */
export class Frame {
  readonly pos: Vector3[] = BONES.map(() => new Vector3());
  readonly rot: Quaternion[] = BONES.map(() => new Quaternion());
  /** Work out joints from..to. The parents of the first one must be up to date. */
  solve(p: Pose, from = 0, to = BONE_COUNT) {
    for (let i = from; i < to; i++) {
      const up = PARENT[i];
      if (up < 0) {
        this.pos[i].copy(OFFSET[i]).add(p.hips);
        this.rot[i].copy(p.q[i]);
        continue;
      }
      this.pos[i].copy(OFFSET[i]).applyQuaternion(this.rot[up]).add(this.pos[up]);
      this.rot[i].multiplyQuaternions(this.rot[up], p.q[i]);
    }
    return this;
  }
}

/** One group per bone, hooked up like the skeleton. */
export function boneGroups() {
  const groups = BONES.map((name) => {
    const g = new Group();
    g.name = name;
    return g;
  });
  groups.forEach((g, i) => {
    g.position.copy(OFFSET[i]);
    if (PARENT[i] >= 0) groups[PARENT[i]].add(g);
  });
  return groups;
}
