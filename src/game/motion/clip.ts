import { COLUMNS, row, write, type Look, type Row } from './sheet';

// Clips are drawn pose to pose, like animation on paper: a few key poses with their times.
// The curves between them ease in and out of every extreme and never overshoot it.

export interface Key extends Look {
  /** Seconds, or any other unit the clip is played in. */
  t: number;
}
export interface Clip {
  readonly name: string;
  readonly length: number;
  readonly loop: boolean;
  readonly times: Float64Array;
  readonly rows: Row[];
  /** Slope of every column at every key. */
  readonly slopes: Row[];
}

/** Slope through a key: flat at a turning point, otherwise never steeper than the curve allows. */
function slope(before: number, here: number, after: number, dt0: number, dt1: number) {
  const a = (here - before) / dt0,
    b = (after - here) / dt1;
  if (a * b <= 0) return 0;
  const mean = (a * dt1 + b * dt0) / (dt0 + dt1);
  return Math.sign(mean) * Math.min(Math.abs(mean), 3 * Math.abs(a), 3 * Math.abs(b));
}

/**
 * Make a clip from its keys. What a key does not mention is taken from the key before it,
 * and at the start from `base`. A loop must end with the pose it starts with; the end key is added.
 */
export function clip(name: string, base: Row, keys: Key[], options: { loop?: number } = {}): Clip {
  const rows: Row[] = [],
    times: number[] = [];
  let last = base;
  for (const key of keys) {
    last = write(row().map((_, i) => last[i]), key);
    rows.push(last);
    times.push(key.t);
  }
  return fromRows(name, times, rows, options.loop);
}
export function fromRows(name: string, times: number[], rows: Row[], loop?: number): Clip {
  const n = rows.length,
    cycle = loop ?? 0;
  if (cycle) {
    rows = [...rows, rows[0]];
    times = [...times, times[0] + cycle];
  }
  const slopes = rows.map((r, i) => {
    const s = row();
    const prev = i > 0 ? i - 1 : cycle ? n - 1 : -1,
      next = i < rows.length - 1 ? i + 1 : cycle ? 1 : -1;
    if (prev < 0 || next < 0) return s;
    const dt0 = i > 0 ? times[i] - times[prev] : times[n] - times[n - 1],
      dt1 = i < rows.length - 1 ? times[next] - times[i] : times[1] - times[0];
    for (let c = 0; c < COLUMNS; c++) s[c] = slope(rows[prev][c], r[c], rows[next][c], dt0, dt1);
    return s;
  });
  return {
    name,
    length: cycle || times[times.length - 1],
    loop: !!cycle,
    times: Float64Array.from(times),
    rows,
    slopes,
  };
}

/** Read a clip at a time. */
export function sample(c: Clip, t: number, out: Row): Row {
  const { times, rows, slopes } = c,
    end = times.length - 1;
  if (c.loop) t = times[0] + ((((t - times[0]) % c.length) + c.length) % c.length);
  if (t <= times[0] || end === 0) {
    out.set(rows[0]);
    return out;
  }
  if (t >= times[end]) {
    out.set(rows[end]);
    return out;
  }
  let i = 1;
  while (times[i] < t) i++;
  const h = times[i] - times[i - 1],
    u = (t - times[i - 1]) / h,
    a = rows[i - 1],
    b = rows[i],
    da = slopes[i - 1],
    db = slopes[i],
    u2 = u * u,
    u3 = u2 * u,
    wa = 2 * u3 - 3 * u2 + 1,
    wb = 1 - wa,
    sa = (u3 - 2 * u2 + u) * h,
    sb = (u3 - u2) * h;
  for (let k = 0; k < COLUMNS; k++) out[k] = wa * a[k] + wb * b[k] + sa * da[k] + sb * db[k];
  return out;
}

/** One periodic curve through evenly spaced values, for walk cycles. Phase 0 to 1. */
export function wave(values: readonly number[]) {
  const n = values.length,
    m = values.map((_, i) => (values[(i + 1) % n] - values[(i + n - 1) % n]) / 2);
  return (phase: number) => {
    const x = (phase - Math.floor(phase)) * n,
      i = Math.floor(x) % n,
      u = x - Math.floor(x),
      j = (i + 1) % n,
      u2 = u * u,
      u3 = u2 * u;
    return (
      values[i] * (2 * u3 - 3 * u2 + 1) +
      values[j] * (3 * u2 - 2 * u3) +
      m[i] * (u3 - 2 * u2 + u) +
      m[j] * (u3 - u2)
    );
  };
}
/** A curve through points at uneven places between 0 and 1. Eases like a clip. */
export function curve(points: readonly (readonly [number, number])[]) {
  const n = points.length,
    s = points.map(([x, y], i) => {
      if (i === 0) return (points[1][1] - y) / (points[1][0] - x);
      if (i === n - 1) return (y - points[i - 1][1]) / (x - points[i - 1][0]);
      return slope(points[i - 1][1], y, points[i + 1][1], x - points[i - 1][0], points[i + 1][0] - x);
    });
  return (x: number) => {
    if (x <= points[0][0]) return points[0][1];
    if (x >= points[n - 1][0]) return points[n - 1][1];
    let i = 1;
    while (points[i][0] < x) i++;
    const [x0, a] = points[i - 1],
      [x1, b] = points[i],
      h = x1 - x0,
      u = (x - x0) / h,
      u2 = u * u,
      u3 = u2 * u;
    return (
      a * (2 * u3 - 3 * u2 + 1) + b * (3 * u2 - 2 * u3) + s[i - 1] * h * (u3 - 2 * u2 + u) + s[i] * h * (u3 - u2)
    );
  };
}
