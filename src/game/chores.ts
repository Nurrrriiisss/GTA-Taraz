// Work that is needed soon but not in this frame. Every job is a generator that hands back control
// again and again, and only as much of the list is done in a frame as there is time to spare.

interface Job<R> {
  run: Generator<void, R>;
  done: (r: R) => void;
  over: boolean;
}
export class Chores {
  private list: Job<unknown>[] = [];

  get waiting() {
    return this.list.length;
  }
  /** Returns a function that finishes the job at once, for when the result is needed right now. */
  add<R>(run: Generator<void, R>, done: (r: R) => void) {
    const job: Job<R> = { run, done, over: false };
    this.list.push(job as Job<unknown>);
    return () => {
      while (!job.over) this.advance(job as Job<unknown>);
      this.list = this.list.filter((j) => j !== (job as Job<unknown>));
    };
  }
  private advance(job: Job<unknown>) {
    const r = job.run.next();
    if (!r.done) return;
    job.over = true;
    job.done(r.value);
  }
  /** Spend at most this many milliseconds. One step is always taken, so the list gets shorter. */
  step(budget: number, now: () => number = () => performance.now()) {
    const start = now();
    while (this.list.length) {
      const job = this.list[0];
      this.advance(job);
      if (job.over) this.list.shift();
      if (now() - start >= budget) break;
    }
  }
  clear() {
    this.list = [];
  }
}
