import * as T from 'three';
import { isPointInTalasRiver } from './tarazMapData';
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
  function update(p: PlayerFootState, time: number) {
    root.visible = inWater(p);
    if (!root.visible) return;
    const movement = Math.min(1, Math.hypot(p.vx, p.vz) / 2.6);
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
