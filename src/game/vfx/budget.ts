// Holds the particles inside their budget. When they cover the picture too often, when the places
// run out or when the game itself gets slow, everything new is made of fewer particles. It gives
// way quickly and comes back slowly, so the picture does not pump.
export class Budget {
  /** Share of the usual number of particles, 0.3 to 1. */
  load = 1;
  private pace = 1 / 60;
  private engines = 0;
  private counted = 0;
  /**
   * Call for every engine that smokes or steams in the picture. After a pile-up all of them together
   * make as much as five would: each still smokes, but nobody has to look through ten curtains.
   */
  engine() {
    this.counted++;
    return Math.min(1, 5 / Math.max(1, this.engines));
  }
  /**
   * @param fill how often particles cover the whole picture now, and how often they may
   * @param crowd share of the places in use
   * @param frame length of this frame in seconds
   */
  update(dt: number, fill: number, most: number, crowd: number, frame: number) {
    this.engines = this.counted;
    this.counted = 0;
    if (frame < 0.25) this.pace += (frame - this.pace) * Math.min(1, dt * 2);
    const busy = fill > most * 0.25 || crowd > 0.3,
      over = Math.max(fill / most, crowd / 0.88, busy && this.pace > 1 / 48 ? (this.pace * 48) ** 2 : 0);
    if (over > 1) this.load = Math.max(0.3, this.load - Math.min(1.2, over - 0.85) * dt * 1.3);
    else this.load = Math.min(1, this.load + dt * 0.22 * (1.05 - over));
    return this.load;
  }
}
/** A whole number that is right on average. */
export const roll = (n: number, random = Math.random) => Math.floor(n + random());
