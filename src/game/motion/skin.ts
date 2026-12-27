import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { markFlesh } from '../render/fuse';
import type { CharacterVisualRig } from '../people';
import { ANKLE, at, BONE_COUNT, REST, type Side } from './skeleton';

// One skin over all parts of a figure. Near a joint the surface follows both bones, so sleeves,
// knees and the waist bend instead of breaking apart like a puppet.

/** Which part of the clothes a mesh is. Decides how its points follow the bones. */
export type Cloth = 'torso' | 'coat' | 'pack' | 'head' | 'arm' | 'hand' | 'leg' | 'shoe';
export interface Part {
  cloth: Cloth;
  side: Side;
}
export type Pull = (bone: number, weight: number) => void;
const step = T.MathUtils.smoothstep;

/** Weights of one point, given where it lies in the rest pose. */
export function pull({ cloth, side }: Part, x: number, y: number, z: number, add: Pull) {
  const { hips, spine, chest, neck, head } = at;
  const arm = side ? at.armL : at.armR,
    clavi = side ? at.claviL : at.claviR,
    leg = side ? at.legL : at.legR;
  if (cloth === 'head') return add(head, 1);
  if (cloth === 'pack') return add(chest, 1);
  if (cloth === 'torso' || cloth === 'coat') {
    const up = step(y, 0.93, 1.06),
      high = step(y, 1.08, 1.26),
      throat = step(y, 1.43, 1.5),
      jaw = 0.7 * step(y, 1.5, 1.58);
    const trunk = 1 - throat;
    // The tails of a long coat swing with the legs.
    const tail = cloth === 'coat' ? 0.62 * (1 - step(y, 0.7, 0.9)) : 0;
    if (tail > 0) {
      const left = step(x, -0.12, 0.12);
      add(at.legL, tail * left);
      add(at.legR, tail * (1 - left));
    }
    add(hips, (1 - up) * (1 - tail));
    add(spine, trunk * up * (1 - high));
    // The seam of the sleeve lifts with the shoulder.
    const seam = 0.75 * step(Math.abs(x), 0.1, 0.2) * step(y, 1.24, 1.36);
    add(chest, trunk * high * (1 - seam));
    add(x < 0 ? at.claviR : at.claviL, trunk * high * seam);
    add(neck, throat * (1 - jaw));
    add(head, throat * jaw);
    return;
  }
  if (cloth === 'arm' || cloth === 'hand') {
    const shoulder = REST[arm].y,
      elbow = REST[arm + 1].y,
      wrist = REST[arm + 2].y,
      knuckle = REST[arm + 3].y;
    const own = 0.25 + 0.75 * step(shoulder - y, -0.06, 0.05),
      low = step(elbow - y, -0.06, 0.06),
      hand = step(wrist - y, cloth === 'hand' ? -0.012 : -0.02, cloth === 'hand' ? 0.012 : 0.05),
      curl = cloth === 'hand' ? step(knuckle - y, -0.012, 0.022) : 0;
    add(clavi, 1 - own);
    add(arm, own * (1 - low));
    add(arm + 1, own * low * (1 - hand));
    add(arm + 2, own * low * hand * (1 - curl));
    add(arm + 3, own * low * hand * curl);
    return;
  }
  if (cloth === 'shoe') {
    const bend = step(z, 0.085, 0.135) * (1 - step(y, 0.07, 0.12));
    add(leg + 2, 1 - bend);
    add(leg + 3, bend);
    return;
  }
  const own = 0.3 + 0.7 * step(REST[leg].y - y, -0.07, 0.07),
    low = step(REST[leg + 1].y - y, -0.075, 0.075),
    cuff = 0.35 * step(ANKLE + 0.05 - y, -0.03, 0.03);
  add(hips, 1 - own);
  add(leg, own * (1 - low));
  add(leg + 1, own * low * (1 - cuff));
  add(leg + 2, own * low * cuff);
}

/** Replace the separate parts of a figure by one skinned mesh. Bones and attachments stay. */
export function dressBones(rig: CharacterVisualRig) {
  const parts: T.Mesh[] = [];
  rig.root.traverse((o) => {
    if (o instanceof T.Mesh && o.userData.part) parts.push(o);
  });
  if (!parts.length) return;
  rig.root.updateMatrixWorld(true);
  const inverse = rig.root.matrixWorld.clone().invert(),
    here = new T.Matrix4(),
    heap = new Float32Array(BONE_COUNT);
  const pieces = parts.map((mesh) => {
    const g = mesh.geometry.clone().applyMatrix4(here.multiplyMatrices(inverse, mesh.matrixWorld)),
      p = g.attributes.position,
      index = new Uint8Array(p.count * 4),
      weight = new Float32Array(p.count * 4);
    const add: Pull = (bone, w) => void (heap[bone] += w);
    for (let i = 0; i < p.count; i++) {
      heap.fill(0);
      pull(mesh.userData.part as Part, p.getX(i), p.getY(i), p.getZ(i), add);
      let sum = 0;
      for (let k = 0; k < 4; k++) {
        let best = 0;
        for (let b = 1; b < BONE_COUNT; b++) if (heap[b] > heap[best]) best = b;
        index[i * 4 + k] = best;
        sum += weight[i * 4 + k] = heap[best];
        heap[best] = 0;
      }
      for (let k = 0; k < 4; k++) weight[i * 4 + k] /= sum;
    }
    g.setAttribute('skinIndex', new T.BufferAttribute(index, 4));
    g.setAttribute('skinWeight', new T.BufferAttribute(weight, 4));
    return g;
  });
  const geometry = mergeGeometries(pieces)!;
  pieces.forEach((g) => g.dispose());
  markFlesh(geometry, rig.skin);
  const mesh = new T.SkinnedMesh(geometry, parts[0].material as T.Material);
  mesh.name = 'Body';
  mesh.castShadow = parts.some((p) => p.castShadow);
  mesh.receiveShadow = parts.some((p) => p.receiveShadow);
  // Room for a leap, a high kick and a body on the ground.
  mesh.boundingSphere = new T.Sphere(new T.Vector3(0, 0.9, 0), 1.9);
  for (const p of parts) {
    p.removeFromParent();
    p.geometry.dispose();
  }
  rig.root.add(mesh);
  mesh.bind(
    new T.Skeleton(rig.flesh as unknown as T.Bone[], REST.map((r) => new T.Matrix4().makeTranslation(-r.x, -r.y, -r.z))),
    new T.Matrix4()
  );
  return mesh;
}
