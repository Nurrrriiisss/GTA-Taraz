import * as T from 'three';
import { isPointInTalasRiver } from './tarazMapData';
import type { CharacterVisualRig } from './models';
import type { PlayerFootState } from './types';

export function inWater(p: PlayerFootState) {
  return !p.inVehicleId && p.isGrounded && isPointInTalasRiver(p.x, p.z, -0.23);
}
export function talasWake() {
  const root = new T.Group();
  const geo = new T.RingGeometry(0.915, 1, 28);
  geo.rotateX(-Math.PI / 2);
  const ripples = Array.from({ length: 4 }, () => {
    const ring = new T.Mesh(
      geo,
      new T.MeshBasicMaterial({ color: 0xd4f6ed, transparent: true, depthWrite: false })
    );
    root.add(ring);
    return ring;
  });
  function update(rig: CharacterVisualRig, p: PlayerFootState, time: number) {
    const wet = inWater(p);
    root.visible = wet;
    rig.shadowDisc.visible = !wet;
    if (!wet) return;
    const movement = Math.min(1, Math.hypot(p.vx, p.vz) / 2.6);
    const beat = time * 2.1 + p.walkCycle * 0.73;
    const tilt = 0.18 + movement * 0.73,
      bob = Math.cos(beat * 2) * 0.044;
    rig.root.position.set(p.x, -1.46 + 1.5 * (1 - Math.cos(tilt)) + bob, p.z);
    rig.upperBody.rotation.set(tilt, 0, Math.sin(beat) * 0.1);
    rig.headGroup.rotation.x = -tilt * 0.77;
    for (const sign of [-1, 1]) {
      const arm = sign < 0 ? rig.leftArm : rig.rightArm;
      const hand = sign < 0 ? rig.leftForearm : rig.rightForearm;
      const stroke = beat + (sign < 0 ? Math.PI : 0);
      arm.rotation.set(
        -1.03 - tilt - Math.cos(stroke) * (0.45 + movement),
        0,
        sign * (0.73 + 0.48 * Math.sin(stroke))
      );
      hand.rotation.x = -0.41 - 0.31 * Math.sin(stroke);
    }
    rig.leftLeg.rotation.x = tilt + 0.21 * Math.sin(beat * 2);
    rig.rightLeg.rotation.x = tilt - 0.21 * Math.sin(beat * 2);
    root.position.set(p.x, -0.071, p.z);
    root.rotation.y = p.yaw;
    ripples.forEach((r, i) => {
      const u = (time * 0.77 + i / 4) % 1;
      const w = 0.2 + u * 1.42;
      r.scale.set(w, 1, w * (1 + 0.18 * movement));
      r.position.z = -u * movement * 2.05 + 0.78 * movement;
      r.material.opacity = 0.63 * (1 - u);
    });
  }
  return { root, update };
}
