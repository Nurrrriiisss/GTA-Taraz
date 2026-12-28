import type { AABB, InputState } from './types';
import { createInitialSimState, createVehicle, stepSimulation, type WorldSimState } from './vehiclePhysics';

// A browser translates a function when it is called for the first time, and a graphics card prepares
// a shader when it first draws with it. Without a rehearsal all of that would happen at the very
// moment of the first crash, shot or blast, and the picture would stand still. So behind the loading
// screen all of them take place once, in a small empty world that nobody sees.

const IDLE: InputState = {
  forward: false,
  backward: false,
  left: false,
  right: false,
  handbrake: false,
  sprint: false,
  interactJustPressed: false,
};
/** Hands over that world after every step. `x`, `z` is the place that the camera looks at. */
export function* rehearsal(x: number, z: number): Generator<WorldSimState, void> {
  const wall: AABB = { id: 'rehearsal_wall', minX: x + 7, maxX: x + 9, minZ: z - 9, maxZ: z + 9, height: 4, kind: 'building' },
    sim = createInitialSimState('playing', [wall]),
    own = createVehicle('rehearsal_a', 'silk_sedan', x - 7, z, Math.PI / 2, 'none', true),
    taxi = createVehicle('rehearsal_b', 'taraz_taxi', x, z + 0.7, 0.3, 'none'),
    p = sim.player,
    arms = sim.street.arms;
  sim.vehicles = [own, taxi];
  p.inVehicleId = own.id;
  p.x = own.x;
  p.z = own.z;
  own.vx = 17;
  // Into the side of the taxi, and into the wall.
  for (let i = 0; i < 26; i++) {
    if (i === 14) Object.assign(own, { x: x + 3.6, z: z - 4, yaw: 1.4, vx: 13, vz: 1, angularVel: 0 });
    stepSimulation(sim, { ...IDLE, forward: true }, 1 / 60);
    yield sim;
  }
  // A few rounds into the wreck.
  own.occupiedByPlayer = false;
  p.inVehicleId = null;
  Object.assign(p, { x: x - 6, z, y: 0, vx: 0, vz: 0, yaw: Math.PI / 2, isGrounded: true, tumble: undefined });
  arms.owned = ['fists', 'rifle'];
  arms.held = 'rifle';
  arms.ammo.rifle = 60;
  arms.clip = 30;
  for (let i = 0; i < 14; i++) {
    stepSimulation(sim, { ...IDLE, aim: true, fire: true, precise: true, aimYaw: Math.PI / 2, aimPitch: i % 2 ? -0.12 : -0.02 }, 1 / 60);
    yield sim;
  }
  taxi.hp = 0;
  for (let i = 0; i < 12; i++) {
    stepSimulation(sim, IDLE, 1 / 60);
    yield sim;
  }
}
