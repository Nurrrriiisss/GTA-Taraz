// Helpers for tests: things a player does with one key press and a moment of patience.
import assert from 'node:assert/strict';
import type { InputState } from './types';
import { stepSimulation, type WorldSimState } from './vehiclePhysics';

const idle: InputState = {
  forward: false,
  backward: false,
  left: false,
  right: false,
  handbrake: false,
  sprint: false,
  interactJustPressed: false,
};
const HZ = 60;
/** Press F and wait until he sits behind the wheel. Returns the seconds it took. */
export function getIn(sim: WorldSimState) {
  assert.equal(sim.player.inVehicleId, null, 'already in a vehicle');
  while (sim.player.boarding) stepSimulation(sim, idle, 1 / HZ);
  stepSimulation(sim, { ...idle, interactJustPressed: true }, 1 / HZ);
  let n = 1;
  while (!sim.player.inVehicleId && sim.player.boarding && n < 7 * HZ) {
    stepSimulation(sim, idle, 1 / HZ);
    n++;
  }
  return n / HZ;
}
/** Press F and wait until he stands outside with his hands free. */
export function getOut(sim: WorldSimState) {
  stepSimulation(sim, { ...idle, interactJustPressed: true }, 1 / HZ);
  let n = 1;
  while ((sim.player.boarding || sim.player.tumble) && n < 5 * HZ) {
    stepSimulation(sim, idle, 1 / HZ);
    n++;
  }
  return n / HZ;
}
