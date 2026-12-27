import { currentRoom } from '../interiors';
import { TAGS } from '../streetPlaces';
import type { WorldSimState } from '../vehiclePhysics';
import { roll } from './budget';
import { dustOf, floorAt } from './ground';
import { BREEZE, CHIPDUST, FLASH, GROUNDDUST, MOTE, NITRO, PAINT, STREAMER, TRAILSMOKE } from './looks';
import type { VfxManager } from './manager';

// The air of the city: dust that the wind picks up, motes in the sun, steps on a dry path, and the
// things that Nurislam carries: a jetpack and a spray can.

export class Surroundings {
  private breeze = 0;
  private motes = 0;
  private step = 0;
  private flying = false;
  private fall = 0;
  private jet = 0;
  constructor(private v: VfxManager) {}

  update(sim: WorldSimState, dt: number) {
    const { v } = this,
      p = sim.player,
      room = currentRoom(p);
    if (!room) this.weather(dt, sim);
    if (v.preset.density >= 0.7) this.sunbeams(dt, sim, !!room);
    if (!p.inVehicleId) this.feet(sim, dt);
    if (sim.street.flight.jetpack && !p.inVehicleId && p.y > 0.2) this.jetpack(sim, dt);
    if (sim.street.market.spraying) this.paint(sim, dt);
  }

  /** Low veils of dust that a gust drives over the ground. */
  private weather(dt: number, sim: WorldSimState) {
    const { v } = this,
      w = sim.street.weather,
      storm = w.kind === 'dust' ? w.amount : 0,
      // Rain lays the dust. Snow drifts instead.
      dry = (1 - v.wet) * (w.kind === 'fog' ? 0.3 : 1),
      rate = (0.55 * v.wind.gust + 11 * storm + 1.6 * v.snow * v.wind.gust) * dry;
    if (storm > 0.05) this.storm(dt, storm);
    this.breeze += dt * rate * v.budget.load * Math.max(0.4, v.preset.density);
    while (this.breeze > 1) {
      this.breeze--;
      const a = Math.random() * 6.283,
        d = 5 + Math.random() * (storm ? 38 : 26),
        x = v.eye.at.x + v.eye.ahead.x * 10 + Math.cos(a) * d - v.wind.x,
        z = v.eye.at.z + v.eye.ahead.z * 10 + Math.sin(a) * d - v.wind.z,
        g = floorAt(x, z);
      if (g.kind === 'water' || g.kind === 'floor' || v.eye.at.y > 30) continue;
      // Swept streets have little to give.
      const loose = g.kind === 'soil' ? 1 : g.kind === 'grass' ? 0.5 : 0.55;
      v.puff(BREEZE, x, g.y + 0.25, z, v.wind.x * 0.6, 0.12, v.wind.z * 0.6, 0.8 + Math.random() * 0.6 + storm, loose * (1 + 2.2 * storm) * (0.6 + 0.6 * Math.random()), g.y, 0, -1, dustOf(g.kind, v.snow));
    }
  }
  /** In a storm sand runs over the ground in long threads. */
  private storm(dt: number, strength: number) {
    const { v } = this,
      wind = Math.hypot(v.wind.x, v.wind.z) || 1;
    this.sand += dt * 30 * strength * v.budget.load * Math.max(0.4, v.preset.density);
    while (this.sand > 1) {
      this.sand--;
      // They start upwind and pass through the picture.
      const d = 3 + Math.random() * 26,
        aside = (Math.random() - 0.5) * d * 1.8,
        x = v.eye.at.x + v.eye.ahead.x * d + v.eye.right.x * aside - v.wind.x * 0.9,
        z = v.eye.at.z + v.eye.ahead.z * d + v.eye.right.z * aside - v.wind.z * 0.9,
        g = floorAt(x, z);
      if (g.kind === 'water' || g.kind === 'floor' || v.eye.at.y > 30) continue;
      v.puff(STREAMER, x, g.y + 0.1 + Math.random() ** 3 * 1.3, z, v.wind.x * 1.2, 0.05, v.wind.z * 1.2, 0.7 + Math.random() * 0.8, strength * Math.min(1, wind / 6) * (0.5 + 0.5 * Math.random()), g.y);
    }
  }
  private sand = 0;
  /** Fine dust that shows where the sun shines through the air. */
  private sunbeams(dt: number, sim: WorldSimState, inside: boolean) {
    const { v } = this,
      h = sim.timeOfDayHours,
      low = Math.max(0, 1 - Math.abs(h - 7.5) / 2.2) + Math.max(0, 1 - Math.abs(h - 17.6) / 2.4);
    if (v.wet > 0.2 || v.snow > 0.2) return;
    this.motes += dt * (inside ? 6 : 9 * Math.min(1, low)) * v.budget.load;
    while (this.motes > 1) {
      this.motes--;
      const d = 1.5 + Math.random() * 7,
        aside = (Math.random() - 0.5) * d * 1.1,
        y = v.eye.at.y + (Math.random() - 0.55) * 3;
      v.spark(MOTE, v.eye.at.x + v.eye.ahead.x * d + v.eye.right.x * aside, Math.max(0.2, y), v.eye.at.z + v.eye.ahead.z * d + v.eye.right.z * aside, 0, 0, 0, -1e3, 0.7 + Math.random() * 0.7);
    }
  }
  /** Running on earth, and the dust of a hard landing. */
  private feet(sim: WorldSimState, dt: number) {
    const { v } = this,
      p = sim.player,
      speed = Math.hypot(p.vx, p.vz);
    if (!p.isGrounded) {
      this.flying = true;
      this.fall = Math.min(this.fall, p.vy);
      return;
    }
    const g = floorAt(p.x, p.z),
      tint = dustOf(g.kind, v.snow),
      soft = g.kind === 'soil' || g.kind === 'grass' || v.snow > 0.3;
    if (this.flying) {
      this.flying = false;
      const hard = Math.max(0, (-this.fall - 6) / 9);
      this.fall = 0;
      if (hard > 0 && g.kind !== 'water' && v.wet < 0.5)
        for (let i = roll((soft ? 9 : 5) * Math.min(1.6, hard) * v.preset.density); i > 0; i--) {
          const a = Math.random() * 6.283,
            f = 1.2 + Math.random() * 2.4;
          v.puff(CHIPDUST, p.x + Math.cos(a) * 0.2, g.y + 0.06, p.z + Math.sin(a) * 0.2, Math.cos(a) * f, 0.25, Math.sin(a) * f, 0.8 + 0.6 * hard, soft ? 0.7 : 0.4, g.y, 0, -1, tint);
        }
    }
    if (speed < 4.5 || !soft || v.wet > 0.3) return;
    this.step += dt * speed * 0.42;
    if (this.step < 1) return;
    this.step = 0;
    v.puff(CHIPDUST, p.x - Math.sin(p.yaw) * 0.2, g.y + 0.05, p.z - Math.cos(p.yaw) * 0.2, p.vx * 0.15, 0.3, p.vz * 0.15, 0.75, 0.28 + 0.02 * speed, g.y, 0, -1, tint);
  }
  private jetpack(sim: WorldSimState, dt: number) {
    const { v } = this,
      p = sim.player,
      s = Math.sin(p.yaw),
      c = Math.cos(p.yaw);
    for (const side of [-0.13, 0.13]) {
      const x = p.x - s * 0.36 + c * side,
        z = p.z - c * 0.36 - s * side,
        y = p.y + 0.84;
      v.jet(NITRO, x, y, z, { dx: -s * 0.12, dy: -1, dz: -c * 0.12 }, p.vx, p.vy, p.vz, 1 + Math.random() * 0.5);
      if (Math.random() < 0.35) v.puff({ ...FLASH, tint: [0.5, 1.4, 5], life: [0.04, 0.06], size: [0.12, 0.17] }, x, y, z, p.vx, 0, p.vz);
    }
    v.lamps.burn(v.now * 3, p.x - s * 0.36, p.y + 0.4, p.z - c * 0.36, 8, 4, 9, 26, 0.4);
    if (v.preset.haze) v.haze.shimmer(v.eye, p.x - s * 0.36, p.y - 0.7, p.z - c * 0.36, 0.5, 0.012, 0.3);
    this.jet += dt * 16 * v.budget.load * Math.max(0.5, v.preset.density);
    while (this.jet > 1) {
      this.jet--;
      v.puff(TRAILSMOKE, p.x - s * 0.36, p.y + 0.3, p.z - c * 0.36, p.vx * 0.3, -7, p.vz * 0.3, 0.8, 0.22, -1e3, 0, -1, [0.6, 0.6, 0.62]);
      // Close to the ground the blast drives the dust aside.
      const g = floorAt(p.x, p.z);
      if (p.y - g.y > 5 || g.kind === 'water') continue;
      const a = Math.random() * 6.283,
        f = 4 + Math.random() * 4;
      v.puff(GROUNDDUST, p.x + Math.cos(a) * 0.5, g.y + 0.12, p.z + Math.sin(a) * 0.5, Math.cos(a) * f, 0.3, Math.sin(a) * f, 0.4, 0.5 * (1 - (p.y - g.y) / 5), g.y, 0, -1, dustOf(g.kind, v.snow));
    }
  }
  /** Mist of paint between the can and the wall. */
  private paint(sim: WorldSimState, dt: number) {
    const { v } = this,
      p = sim.player,
      t = TAGS.find((q) => q.id === sim.street.market.spraying!.id);
    if (!t) return;
    const can = v.links.muzzle() ?? { x: p.x + Math.sin(p.yaw) * 0.7, y: p.y + 1.4, z: p.z + Math.cos(p.yaw) * 0.7 };
    if (v.now > this.hiss) {
      this.hiss = v.now + 0.3;
      v.sound('can', can.x, can.y, can.z, 1, 0.95 + Math.random() * 0.1);
    }
    this.mist += dt * 60 * Math.max(0.5, v.preset.density);
    while (this.mist > 1) {
      this.mist--;
      // A cone from the nozzle to the letters. The air stops it right at the wall.
      const w = (Math.random() - 0.5) * 0.9 + Math.sin(v.now * 5) * 0.8,
        dx = t.x + Math.cos(t.yaw) * w - can.x,
        dz = t.z - Math.sin(t.yaw) * w - can.z,
        k = 4.6 + Math.random();
      v.puff(PAINT, can.x, can.y, can.z, dx * k, (Math.random() - 0.4) * 1.3, dz * k, 0.8 + Math.random() * 0.5, 0.9);
    }
  }
  private mist = 0;
  private hiss = 0;
  clear() {
    this.flying = false;
    this.fall = 0;
  }
}
