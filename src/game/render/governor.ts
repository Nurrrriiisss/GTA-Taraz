// Keeps the game at 60 frames a second. When frames take too long it first draws fewer pixels,
// then asks for a lower tier. Every step is measured, and undone if it did not help: a screen
// locked to 30 Hz or a busy processor would otherwise cost quality for nothing.
export type Order = 'scale' | 'lower' | 'raise' | null;
const STEP = 0.85,
  FLOOR = 0.6,
  /** With 60 as the goal, less than 55 frames a second counts as slow, more than 57 as settled. */
  SLOW = 55 / 60,
  FINE = 57 / 60;

export class Governor {
  /** Share of the usual resolution to draw at. */
  scale = 1;
  /** Frames per second to hold: 60, or less when the player has set a lower limit. */
  goal = 60;
  private time = 0;
  private frames = 0;
  private slowFor = 0;
  private fineFor = 0;
  private wait = 0;
  private trial: { kind: 'scale' | 'up' | 'tier'; pace: number; scale: number } | null = null;
  /** Fewer pixels did not help, so the limit is elsewhere. */
  private pixelsHelp = true;
  private tierHelps = true;
  constructor(
    private canLower: () => boolean,
    /** Whether the player lets the resolution change. */
    private canScale: () => boolean = () => true
  ) {}
  private slow(pace: number) {
    return pace > 1 / (this.goal * SLOW);
  }
  reset() {
    this.scale = 1;
    this.time = this.frames = this.slowFor = this.fineFor = 0;
    this.wait = 1;
    this.trial = null;
    this.pixelsHelp = this.tierHelps = true;
  }
  /** Feed the length of every frame in seconds. Returns what has to change now. */
  frame(seconds: number): Order {
    // A hidden tab or a loading hitch says nothing about the speed of the game.
    if (seconds > 0.25) return null;
    this.time += seconds;
    this.frames++;
    if (this.time < 1 || this.frames < 12) return null;
    const pace = this.time / this.frames;
    this.time = this.frames = 0;
    // The first second after a change still carries its cost.
    if (this.wait > 0) {
      this.wait--;
      return null;
    }
    return this.trial ? this.judge(pace) : this.watch(pace);
  }
  private judge(pace: number): Order {
    const t = this.trial!;
    this.trial = null;
    if (t.kind === 'up') {
      if (!this.slow(pace)) return null;
      this.scale = t.scale;
      this.fineFor = -40;
      return this.change('scale');
    }
    if (pace < t.pace * 0.94) return null;
    if (t.kind === 'scale') {
      this.pixelsHelp = false;
      this.scale = t.scale;
      return this.change('scale');
    }
    // Neither did, so the limit lies outside the game. Leave the picture alone from now on.
    this.tierHelps = this.pixelsHelp = false;
    return this.change('raise');
  }
  private watch(pace: number): Order {
    this.slowFor = this.slow(pace) ? this.slowFor + 1 : 0;
    this.fineFor = pace < 1 / (this.goal * FINE) ? this.fineFor + 1 : Math.min(0, this.fineFor);
    if (this.slowFor >= 2) {
      this.slowFor = this.fineFor = 0;
      if (this.pixelsHelp && this.scale > FLOOR && this.canScale()) {
        this.trial = { kind: 'scale', pace, scale: this.scale };
        this.scale = Math.max(FLOOR, this.scale * STEP);
        return this.change('scale');
      }
      if (this.tierHelps && this.canLower()) {
        this.trial = { kind: 'tier', pace, scale: this.scale };
        this.pixelsHelp = true;
        return this.change('lower');
      }
      return null;
    }
    if (this.scale < 1 && this.fineFor >= 10) {
      this.fineFor = 0;
      this.trial = { kind: 'up', pace, scale: this.scale };
      this.scale = Math.min(1, this.scale / STEP);
      return this.change('scale');
    }
    return null;
  }
  private change(order: Order) {
    this.wait = 1;
    return order;
  }
}
