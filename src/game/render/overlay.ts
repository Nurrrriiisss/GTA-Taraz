import * as T from 'three';
import { BUDGET } from './quality';

// The panel behind F3 (or ?stats in the address). Everything on it is measured in the running game.
// The two numbers that can only be estimated, memory on the graphics card among them, begin with a
// wave and say so. What the browser does not tell is shown as such and never made up.

/** Lengths of the last frames. A minute at sixty a second. */
const KEEP = 3600;
export class FrameLog {
  private list = new Float32Array(KEEP);
  private at = 0;
  count = 0;
  /** Milliseconds between two pictures. A hidden tab or a loading pause is no frame. */
  add(ms: number) {
    if (ms > 1000 || ms <= 0) return;
    this.list[this.at] = ms;
    this.at = (this.at + 1) % KEEP;
    this.count = Math.min(KEEP, this.count + 1);
  }
  clear() {
    this.at = this.count = 0;
  }
  /** The last `n` lengths, newest first. */
  last(n: number) {
    return Array.from({ length: Math.min(n, this.count) }, (_, i) => this.list[(this.at - 1 - i + KEEP) % KEEP]);
  }
  private mean(list: ArrayLike<number>, from = 0) {
    let sum = 0;
    for (let i = from; i < list.length; i++) sum += list[i];
    return sum / Math.max(1, list.length - from);
  }
  /** Frames per second now (half a second), on average and in the slowest hundredth, over a minute. */
  read() {
    if (!this.count) return { now: 0, average: 0, low: 0, ms: 0 };
    const recent: number[] = [];
    let sum = 0;
    for (const ms of this.last(120)) {
      recent.push(ms);
      if ((sum += ms) > 500) break;
    }
    const all = Float32Array.from(this.last(KEEP)).sort(),
      ms = this.mean(recent),
      slow = this.mean(all, Math.min(all.length - 1, Math.floor(all.length * 0.99)));
    return { now: 1000 / ms, average: 1000 / this.mean(all), low: 1000 / slow, ms };
  }
}

/** Time that the graphics card spends on a picture, where the browser is allowed to tell. */
export class GpuClock {
  private gl: WebGL2RenderingContext;
  private ext: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
  private asked: WebGLQuery[] = [];
  private spare: WebGLQuery[] = [];
  private open = false;
  /** Milliseconds, smoothed. Null until there is an answer, or when there will never be one. */
  ms: number | null = null;
  private sum = 0;
  private n = 0;
  /** The average since `restart`. */
  get mean(): number | null {
    return this.n ? this.sum / this.n : null;
  }
  restart() {
    this.sum = this.n = 0;
  }
  constructor(renderer: T.WebGLRenderer) {
    this.gl = renderer.getContext() as WebGL2RenderingContext;
    this.ext = this.gl.getExtension('EXT_disjoint_timer_query_webgl2');
  }
  /** The graphics card was lost, and all questions with it. */
  renew() {
    this.asked = [];
    this.spare = [];
    this.open = false;
    this.ms = null;
    this.ext = this.gl.getExtension('EXT_disjoint_timer_query_webgl2');
  }
  get supported() {
    return !!this.ext;
  }
  begin() {
    if (!this.ext || this.open || this.asked.length > 5) return;
    const q = this.spare.pop() ?? this.gl.createQuery();
    if (!q) return;
    this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, q);
    this.asked.push(q);
    this.open = true;
  }
  end() {
    if (!this.ext || !this.open) return;
    this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    this.open = false;
  }
  poll() {
    const { gl, ext } = this;
    if (!ext || this.open) return;
    const spoiled = gl.getParameter(ext.GPU_DISJOINT_EXT);
    while (this.asked.length && gl.getQueryParameter(this.asked[0], gl.QUERY_RESULT_AVAILABLE)) {
      const q = this.asked.shift()!,
        ms = Number(gl.getQueryParameter(q, gl.QUERY_RESULT)) / 1e6;
      this.spare.push(q);
      if (spoiled || ms <= 0) continue;
      this.ms = this.ms === null ? ms : this.ms * 0.85 + ms * 0.15;
      this.sum += ms;
      this.n++;
    }
  }
  dispose() {
    for (const q of [...this.asked, ...this.spare]) this.gl.deleteQuery(q);
    this.asked = [];
    this.spare = [];
  }
}

const SIZES: Partial<Record<number, number>> = {
  [T.UnsignedByteType]: 1,
  [T.ByteType]: 1,
  [T.ShortType]: 2,
  [T.UnsignedShortType]: 2,
  [T.HalfFloatType]: 2,
  [T.FloatType]: 4,
  [T.UnsignedIntType]: 4,
  [T.UnsignedInt101111Type]: 4 / 3,
  [T.UnsignedInt5999Type]: 4 / 3,
};
const PARTS: Partial<Record<number, number>> = { [T.RedFormat]: 1, [T.DepthFormat]: 1, [T.RGFormat]: 2, [T.RGBFormat]: 3 };
/** Bytes of a picture on the graphics card, with its smaller copies. */
export function bytesOf(t: T.Texture, samples = 1) {
  const i = (t.image ?? {}) as { width?: number; height?: number; depth?: number },
    flat = (i.width ?? 0) * (i.height ?? 0) * (i.depth || 1) * (SIZES[t.type] ?? 1) * (PARTS[t.format] ?? 4);
  return flat * Math.max(1, samples) * (t.generateMipmaps && t.minFilter !== T.LinearFilter && t.minFilter !== T.NearestFilter ? 1.33 : 1);
}
/** What the scene and these other pictures take on the graphics card. The driver's own share is unknown. */
export function estimate(roots: T.Object3D[], more: Iterable<{ texture: T.Texture; samples: number }>) {
  const seen = new Set<object>();
  let bytes = 0;
  const array = (a?: { array?: ArrayLike<number> & { byteLength?: number }; data?: { array: { byteLength: number } } } | null) => {
    const store = a?.data?.array ?? a?.array;
    if (!store || seen.has(store)) return;
    seen.add(store);
    bytes += (store as { byteLength: number }).byteLength;
  };
  const picture = (t: unknown, samples = 1) => {
    if (!(t instanceof T.Texture) || seen.has(t.source)) return;
    seen.add(t.source);
    bytes += bytesOf(t, samples);
  };
  for (const root of roots) root.traverse((o) => {
    if (!(o instanceof T.Mesh || o instanceof T.Points || o instanceof T.Line || o instanceof T.Sprite)) return;
    const g = o.geometry as T.BufferGeometry;
    for (const a of Object.values(g.attributes)) array(a as T.BufferAttribute);
    array(g.index);
    if (o instanceof T.InstancedMesh) {
      array(o.instanceMatrix);
      array(o.instanceColor);
    }
    for (const m of [o.material].flat() as T.Material[])
      for (const v of Object.values(m)) {
        picture(v);
        if (v && typeof v === 'object' && m instanceof T.ShaderMaterial && v === m.uniforms) for (const u of Object.values(m.uniforms)) picture(u.value);
      }
  });
  for (const { texture, samples } of more) picture(texture, samples);
  return bytes;
}

export interface Reading {
  cpu: number;
  calls: number;
  triangles: number;
  meshes: number;
  chunks: [near: number, all: number, copies: number];
  people: [near: number, crowd: number];
  cars: [shown: number, all: number, own: number];
  bodies: [awake: number, all: number];
  particles: number;
  /** Bytes, estimated. */
  graphics: number;
  resolution: [width: number, height: number, scale: number];
  preset: string;
}
type Row = [label: string, value: string, over?: boolean];

export class Overlay {
  readonly frames = new FrameLog();
  private box: HTMLElement | null = null;
  private graph: HTMLCanvasElement | null = null;
  private wait = 0;
  constructor(
    readonly gpu: GpuClock,
    private read: () => Reading
  ) {
    if (typeof document !== 'undefined' && new URLSearchParams(location.search).has('stats')) this.toggle();
  }
  get open() {
    return !!this.box;
  }
  toggle() {
    if (this.box) {
      this.box.remove();
      this.box = this.graph = null;
      return;
    }
    const box = (this.box = document.createElement('output'));
    box.className = 'perf';
    box.dataset.testid = 'perf-overlay';
    document.body.append(box);
    this.wait = 0;
  }
  /** Feed the length of every frame, in seconds. */
  frame(seconds: number) {
    this.frames.add(seconds * 1000);
    if (!this.box) return;
    this.gpu.poll();
    this.wait -= seconds;
    if (this.wait > 0) return;
    this.wait = 0.5;
    this.paint();
  }
  private paint() {
    const f = this.frames.read(),
      r = this.read(),
      n = (v: number) => Math.round(v).toLocaleString('en-US').replaceAll(',', ' '),
      ms = (v: number) => v.toFixed(1) + ' ms',
      heap = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory,
      measured: Row[] = [
        ['FPS now', n(f.now), f.ms > BUDGET.frameMs * 1.08],
        ['FPS average', n(f.average)],
        ['FPS 1% low', n(f.low), f.low < 45],
        ['Frame', ms(f.ms), f.ms > BUDGET.frameMs * 1.08],
        ['CPU', ms(r.cpu), r.cpu > BUDGET.frameMs * 0.7],
        ['GPU', !this.gpu.supported ? 'not told by the browser' : this.gpu.ms === null ? '...' : ms(this.gpu.ms), (this.gpu.ms ?? 0) > BUDGET.frameMs],
        ['Draw calls', n(r.calls), r.calls > BUDGET.drawCalls],
        ['Triangles', n(r.triangles), r.triangles > BUDGET.triangles],
        ['Active meshes', n(r.meshes)],
        ['Active chunks', `${r.chunks[0]} / ${r.chunks[1]}, ${n(r.chunks[2])} objects`],
        ['NPCs', `${r.people[0]} near, ${n(r.people[1])} in the crowd`],
        ['Vehicles', `${r.cars[0]} shown / ${r.cars[1]}, ${r.cars[2]} with own model`],
        ['Physics bodies', `${r.bodies[0]} awake / ${r.bodies[1]}`],
        ['Particles', n(r.particles)],
        ['JS memory', heap ? n(heap.usedJSHeapSize / 1048576) + ' MB' : 'not told by the browser'],
        ['Resolution', `${r.resolution[0]} x ${r.resolution[1]} (${Math.round(r.resolution[2] * 100)} %)`],
        ['Preset', r.preset],
      ],
      estimated: Row[] = [['Graphics memory', '~ ' + n(r.graphics / 1048576) + ' MB']];
    const part = (title: string, rows: Row[]) => {
      const head = document.createElement('b');
      head.textContent = title;
      return [
        head,
        ...rows.flatMap(([label, value, over]) => {
          const a = document.createElement('span'),
            b = document.createElement('span');
          a.textContent = label;
          b.textContent = value;
          if (over) b.className = 'over';
          return [a, b];
        }),
      ];
    };
    this.graph ??= Object.assign(document.createElement('canvas'), { width: 240, height: 44 });
    this.box!.replaceChildren(...part('Measured', measured), this.graph, ...part('Estimated', estimated));
    this.curve(this.graph);
  }
  /** One bar for every frame, newest on the right. The lines are 60 and 30 frames a second. */
  private curve(cv: HTMLCanvasElement) {
    const c = cv.getContext('2d');
    if (!c) return;
    const { width: w, height: h } = cv,
      y = (ms: number) => h - Math.min(h, (ms / 50) * h);
    c.clearRect(0, 0, w, h);
    this.frames.last(w).forEach((ms, i) => {
      c.fillStyle = ms > 33.4 ? '#ff6b57' : ms > 17.6 ? '#ffd257' : '#7be08a';
      c.fillRect(w - 1 - i, y(ms), 1, h);
    });
    c.fillStyle = 'rgba(255,255,255,.35)';
    for (const line of [16.67, 33.33]) c.fillRect(0, y(line), w, 1);
  }
  dispose() {
    this.box?.remove();
    this.box = null;
    this.gpu.dispose();
  }
}
