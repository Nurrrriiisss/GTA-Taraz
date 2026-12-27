import type { Actor } from './actor';

// The state machine. Every figure does exactly one action with its whole body. Actions say when
// they want to run and how important they are; layers for arms and head are drawn on top by the
// action itself. Every change is blended by the springs of the actor, so any action can interrupt
// any other one at any moment.

export interface Action<I> {
  readonly name: string;
  /** The more important action wins. */
  readonly rank: number;
  wants: (i: I) => boolean;
  /** Once started, the action may go on for a while although nothing calls for it any more. */
  keeps?: (i: I, seconds: number) => boolean;
  /** Seconds to take over: from anything, or from the actions named. */
  blend: number | (Record<string, number> & { any: number });
  /** The feet belong to the pose, not to the footwork: in the air, in water, on a seat. */
  free?: boolean;
  /** Start again when this changes, for example with every new blow. */
  key?: (i: I) => string;
  enter?: (i: I, a: Actor) => void;
  draw: (i: I, a: Actor, seconds: number, dt: number) => void;
}

export class Machine<I> {
  now: Action<I>;
  before: Action<I> | null = null;
  /** Seconds since the action started. */
  time = 0;
  constructor(private actions: readonly Action<I>[]) {
    this.actions = [...actions].sort((a, b) => b.rank - a.rank);
    this.now = this.actions[this.actions.length - 1];
  }
  pick(i: I): Action<I> {
    for (const a of this.actions) if (a.wants(i) || (a === this.now && a.keeps?.(i, this.time))) return a;
    return this.actions[this.actions.length - 1];
  }
  run(i: I, actor: Actor, dt: number) {
    const next = this.pick(i),
      changed = next !== this.now;
    if (changed) {
      if (this.now.free && !next.free) actor.regain();
      this.before = this.now;
      this.now = next;
    }
    const key = next.name + ' ' + (next.key?.(i) ?? '');
    const from = this.before?.name ?? '';
    const blend = typeof next.blend === 'number' ? next.blend : (next.blend[from] ?? next.blend.any);
    if (actor.layer('body', key, blend)) {
      this.time = 0;
      next.enter?.(i, actor);
    }
    next.draw(i, actor, this.time, dt);
    this.time += dt;
  }
}
