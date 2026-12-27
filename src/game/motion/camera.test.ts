import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { createInitialSimState } from '../vehiclePhysics';
import { ChaseCamera, type View } from './camera';

const view: View = { dt: 1 / 60, wide: false, dragging: false, sights: null, beat: 0, sprint: 0, dip: 0, wall: () => Infinity };
function scene() {
  const sim = createInitialSimState('playing');
  sim.aabbs = [];
  sim.vehicles = [];
  Object.assign(sim.player, { inVehicleId: null, x: 0, z: 700, y: 0, yaw: 0, vx: 0, vz: 0, isGrounded: true });
  return { sim, p: sim.player, cam: new ChaseCamera() };
}
const far = (cam: ChaseCamera, p: { x: number; z: number }) => Math.hypot(cam.pos.x - p.x, cam.pos.z - p.z);

test('The camera falls back with speed and swings round behind him, without a jerk', () => {
  const { sim, p, cam } = scene();
  for (let i = 0; i < 60; i++) cam.update(sim, view);
  const standing = far(cam, p);
  assert.ok(cam.pos.z < p.z && standing > 4 && standing < 5.5);
  let last = cam.pos.clone(),
    speed = new Vector3(),
    jerk = 0;
  for (let i = 0; i < 240; i++) {
    p.vz = Math.min(11, p.vz + 0.45);
    if (i > 120) {
      p.yaw = Math.min(Math.PI / 2, p.yaw + 3.2 / 60);
      p.vx = Math.sin(p.yaw) * 11;
      p.vz = Math.cos(p.yaw) * 11;
    }
    p.x += p.vx / 60;
    p.z += p.vz / 60;
    cam.update(sim, { ...view, sprint: 1, beat: i / 30 });
    const now = cam.pos.clone().sub(last).multiplyScalar(60);
    if (i > 2) jerk = Math.max(jerk, now.distanceTo(speed) * 60);
    speed = now;
    last = cam.pos.clone();
    if (i === 119) assert.ok(far(cam, p) > standing + 0.5, 'further back at a sprint');
    // While he turns the camera comes after him, not with him.
    if (i === 140) assert.ok(Math.atan2(p.x - cam.pos.x, p.z - cam.pos.z) < p.yaw - 0.1);
  }
  assert.ok(Math.abs(Math.atan2(p.x - cam.pos.x, p.z - cam.pos.z) - p.yaw) < 0.12, 'behind him again');
  assert.ok(jerk < 130, 'peak acceleration ' + jerk.toFixed(0));
});
test('Walls push the camera in at once and let it go gently', () => {
  const { sim, p, cam } = scene();
  let wall = Infinity;
  const v = { ...view, wall: () => wall };
  for (let i = 0; i < 60; i++) cam.update(sim, v);
  const open = far(cam, p);
  wall = 2;
  for (let i = 0; i < 12; i++) cam.update(sim, v);
  assert.ok(cam.pos.distanceTo(new Vector3(p.x, 1.4, p.z)) < 2, 'in front of the wall');
  wall = Infinity;
  cam.update(sim, v);
  cam.update(sim, v);
  assert.ok(far(cam, p) < open * 0.55, 'no jump back');
  for (let i = 0; i < 120; i++) cam.update(sim, v);
  assert.ok(Math.abs(far(cam, p) - open) < 0.05);
  // The same without help from the meshes: a building in the list of obstacles.
  sim.aabbs = [{ id: 'house', kind: 'wall', minX: -6, maxX: 6, minZ: 690, maxZ: 697.6, height: 9 }];
  for (let i = 0; i < 60; i++) cam.update(sim, v);
  assert.ok(cam.pos.z > 697.6, 'outside of the house');
});
test('The picture is the same at 30, 60 and 144 frames', () => {
  const [a, b, c] = [30, 60, 144].map((fps) => {
    const { sim, p, cam } = scene();
    cam.update(sim, { ...view, dt: 1 / fps });
    for (let t = 0; t < 2; t += 1 / fps) {
      p.yaw = Math.min(1.2, t * 2);
      p.vx = Math.sin(p.yaw) * 6;
      p.vz = Math.cos(p.yaw) * 6;
      p.x += p.vx / fps;
      p.z += p.vz / fps;
      cam.update(sim, { ...view, dt: 1 / fps });
    }
    return cam.pos.clone().sub(new Vector3(p.x, 0, p.z));
  });
  assert.ok(a.distanceTo(b) < 0.12 && c.distanceTo(b) < 0.12, `${a.distanceTo(b).toFixed(2)} ${c.distanceTo(b).toFixed(2)}`);
});
test('Shaking is short and small', () => {
  const { sim, cam } = scene(),
    camera = { fov: 55, position: new Vector3(), rotation: { x: 0, y: 0, z: 0 }, updateProjectionMatrix() {}, lookAt() {} };
  let most = 0;
  for (let i = 0; i < 60; i++) {
    cam.update(sim, view);
    Object.assign(camera.rotation, { x: 0, y: 0, z: 0 });
    cam.apply(camera as never, 1);
    most = Math.max(most, Math.abs(camera.rotation.x), Math.abs(camera.rotation.y));
  }
  assert.ok(most > 0.002 && most < 0.02, 'less than 1.2 degrees at full force: ' + most.toFixed(4));
  Object.assign(camera.rotation, { x: 0, y: 0, z: 0 });
  cam.apply(camera as never, 0);
  assert.equal(camera.rotation.x, 0);
});
