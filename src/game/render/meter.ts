import { BUDGET, type Level } from './quality';

// Open the game with ?stats to see the frame against its budget. Red means over budget.
export class FrameMeter {
  private box: HTMLElement | null = null;
  private pace = 0;
  private calls = 0;
  private triangles = 0;
  private level = '';
  private wait = 0;
  constructor() {
    if (typeof document === 'undefined' || !new URLSearchParams(location.search).has('stats')) return;
    const box = (this.box = document.createElement('output'));
    box.className = 'frame-meter';
    document.body.append(box);
  }
  count(calls: number, triangles: number, level: Level) {
    this.calls = calls;
    this.triangles = triangles;
    this.level = level;
  }
  frame(seconds: number) {
    if (!this.box) return;
    this.pace = this.pace ? this.pace * 0.93 + seconds * 0.07 : seconds;
    this.wait -= seconds;
    if (this.wait > 0) return;
    this.wait = 0.4;
    const ms = this.pace * 1000;
    const rows: [string, boolean][] = [
      [`${Math.round(1000 / ms)} fps  ${ms.toFixed(1)} ms`, ms > BUDGET.frameMs * 1.08],
      [`${this.calls} draws`, this.calls > BUDGET.drawCalls],
      [`${(this.triangles / 1e6).toFixed(2)} M triangles`, this.triangles > BUDGET.triangles],
      [this.level, false],
    ];
    this.box.replaceChildren(
      ...rows.map(([text, over]) => {
        const row = document.createElement('span');
        row.textContent = text;
        if (over) row.className = 'over';
        return row;
      })
    );
  }
  dispose() {
    this.box?.remove();
  }
}
