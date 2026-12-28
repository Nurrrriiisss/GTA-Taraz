import type { WeaponId } from '../arsenal';
import { Bounce } from './settle';

// What a shot does to the body. The gun is thrown back and up, the hands catch it on a spring, the
// shoulder gives way and the trunk follows a moment later. A burst makes the barrel climb, and it
// sinks back when the trigger is let go. The legs know nothing of this and keep on walking.

interface Push {
  /** Metres back, radians up, for one shot. */
  back: number;
  rise: number;
  /** Degrees that the trunk is turned and pushed back. */
  body: number;
  /** Radians that the barrel climbs with every further shot, and at most. */
  climb: number;
  most: number;
  /** How stiffly it is held: heavy guns take longer to come back. */
  grip: number;
}
export const PUSH: Partial<Record<WeaponId, Push>> = {
  pistol: { back: 0.042, rise: 0.15, body: 1.5, climb: 0.02, most: 0.06, grip: 24 },
  smg: { back: 0.017, rise: 0.034, body: 1.1, climb: 0.009, most: 0.07, grip: 34 },
  shotgun: { back: 0.085, rise: 0.17, body: 6.5, climb: 0.02, most: 0.03, grip: 14 },
  rifle: { back: 0.031, rise: 0.042, body: 2.1, climb: 0.011, most: 0.085, grip: 28 },
  rocket: { back: 0.07, rise: 0.11, body: 7.5, climb: 0, most: 0, grip: 10 },
};
/** Speed that lifts a spring of stiffness w * w, damped by three quarters, to a height of 1. */
const START = 2.05;

export class Recoil {
  /** Metres that the gun has moved back, radians that it points up and to the left. */
  back = 0;
  rise = 0;
  turn = 0;
  /** Degrees for the trunk and the right shoulder. */
  body = 0;
  private hand = new Bounce();
  private muzzle = new Bounce();
  private aside = new Bounce();
  private trunk = new Bounce();
  private climb = 0;
  private before = 0;
  private grip = 24;
  private side = 1;

  /**
   * @param level the number that arsenal.ts sets to 1 with every shot and lets run out
   */
  update(weapon: WeaponId, level: number, dt: number) {
    const p = PUSH[weapon];
    if (p && level > this.before + 0.02) {
      const w = (this.grip = p.grip);
      this.hand.v += p.back * w * START;
      this.muzzle.v += p.rise * w * START;
      this.trunk.v += p.body * w * 0.5 * START;
      // Never exactly the same twice, and rarely twice to the same side.
      this.side = Math.random() < 0.7 ? -this.side : this.side;
      this.aside.v += this.side * p.rise * (0.12 + Math.random() * 0.2) * w * START;
      this.climb = Math.min(p.most, this.climb + p.climb);
    }
    this.before = level;
    const w = this.grip,
      hold = (b: Bounce, k = 1) => b.to(0, dt, (w * k) ** 2, 1.5 * w * k);
    this.climb *= Math.exp(-dt * (level > 0 ? 0.6 : 5));
    this.back = hold(this.hand);
    this.rise = hold(this.muzzle) + this.climb;
    this.turn = hold(this.aside);
    this.body = hold(this.trunk, 0.5);
    return this;
  }
}
