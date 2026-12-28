import { FrameLog, type GpuClock } from './render/overlay';
import { roadsByCell, TARAZ_ROADS } from './tarazMapData';
import { laneOffset } from './traffic';
import type { VehicleArchetypeId, VehicleState } from './types';
import { addWantedHeat, createVehicle, type WorldSimState } from './vehiclePhysics';

// Nine scenes that are the same on every computer, one after another: the way to compare two
// graphics cards, two levels or two versions of the game. Everything in the report is measured while
// they play. Esc → Параметры → Графика → Подробные настройки → Замер скорости.

/** What the script may do with the game. */
export interface Stagehand {
  readonly sim: WorldSimState;
  keys(...codes: string[]): void;
  aim(on: boolean, fire: boolean): void;
  /** Turns the view around Nurislam, radians. */
  look(turn: number): void;
  /** The camera stands somewhere else from now on. */
  cut(): void;
}
interface Street {
  x: number;
  z: number;
  yaw: number;
  long: number;
}
interface Scene {
  name: string;
  /** Seconds before the measuring starts. */
  warm?: number;
  start(h: Stagehand): (t: number, dt: number) => void;
}
export interface Row {
  name: string;
  fps: number;
  low: number;
  worst: number;
  cpu: number;
  /** Null when the browser does not tell. */
  gpu: number | null;
  calls: number;
  triangles: number;
}
const WARM = 1.5,
  LONG = 7;

/** The longest wide streets, the longest first. */
let found: Street[] | undefined;
const street = (n: number) =>
  (found ??= TARAZ_ROADS.filter((r) => !r.isBridge && r.width >= 9)
    .map((r) => ({ x: r.x1, z: r.z1, yaw: Math.atan2(r.x2 - r.x1, r.z2 - r.z1), long: Math.hypot(r.x2 - r.x1, r.z2 - r.z1) }))
    .sort((a, b) => b.long - a.long)
    .slice(0, 6))[n];
const along = (q: Street, d: number, aside = 0) => ({
  x: q.x + Math.sin(q.yaw) * d + Math.cos(q.yaw) * aside,
  z: q.z + Math.cos(q.yaw) * d - Math.sin(q.yaw) * aside,
});

/** An empty stage: clear sky, nobody wanted, no cars left over from the scene before. */
function clear({ sim, aim, look, keys }: Stagehand, hour: number, at: { x: number; z: number }, yaw: number) {
  const p = sim.player;
  for (const v of sim.vehicles) v.occupiedByPlayer = false;
  sim.vehicles = sim.vehicles.filter((v) => !v.id.startsWith('bench_') && !v.id.startsWith('ambient') && v.aiRole !== 'police' && !v.wreck);
  sim.npcs = sim.npcs.filter((n) => !n.officer);
  sim.loose.length = 0;
  sim.wantedHeat = sim.wantedLevel = 0;
  sim.street.cheats.neverWanted = true;
  Object.assign(sim.street.weather, { kind: 'clear', amount: 0, left: 1e5 });
  sim.timeOfDayHours = hour;
  sim.street.flight.jetpack = false;
  Object.assign(p, { ...at, y: 0, vx: 0, vz: 0, vy: 0, yaw, isGrounded: true, inVehicleId: null, boarding: undefined, tumble: undefined });
  p.hp = p.maxHp = 1e6;
  aim(false, false);
  look(0);
  keys();
}
const put = (sim: WorldSimState, id: string, spec: VehicleArchetypeId, x: number, z: number, yaw: number, role: VehicleState['aiRole'] = 'none') => {
  const v = createVehicle('bench_' + id, spec, x, z, yaw, role);
  v.hp = v.maxHp = 1e6;
  sim.vehicles.push(v);
  return v;
};
/** Nurislam's car follows the street like a tram, whatever stands in its way. */
function ride(h: Stagehand, spec: VehicleArchetypeId, q: Street, speed: number) {
  const { sim } = h,
    v = put(sim, 'own', spec, q.x, q.z, q.yaw);
  v.occupiedByPlayer = true;
  sim.player.inVehicleId = v.id;
  let d = 30;
  const go = (dt: number) => {
    d += speed * dt;
    if (d > q.long - 30) d = 30;
    Object.assign(v, along(q, d, -2.4), { yaw: q.yaw, vx: Math.sin(q.yaw) * speed, vz: Math.cos(q.yaw) * speed, angularVel: 0 });
  };
  go(0);
  Object.assign(sim.player, { x: v.x, z: v.z, yaw: v.yaw });
  h.keys('KeyW');
  return go;
}
const KINDS: VehicleArchetypeId[] = ['silk_sedan', 'taraz_taxi', 'hatch_sport', 'steppe_suv', 'marshrutka_van', 'steppe_pickup', 'bazaar_delivery', 'tolebi_gt'];

export const SCENES: readonly Scene[] = [
  {
    name: 'Центр города',
    start(h) {
      clear(h, 15, { x: 402, z: -1105 }, 2.2);
      return () => {};
    },
  },
  {
    name: 'Полный газ',
    start(h) {
      const q = street(0);
      clear(h, 15, q, q.yaw);
      const go = ride(h, 'silk_racer', q, 52);
      return (_, dt) => go(dt);
    },
  },
  {
    name: 'Плотный поток',
    start(h) {
      const q = street(3),
        at = along(q, 90);
      clear(h, 16, q, q.yaw);
      const go = ride(h, 'silk_sedan', q, 11),
        roads = [...roadsByCell.range(at.x, at.z, 170)].filter((r) => r.width >= 6 && Math.hypot(r.x2 - r.x1, r.z2 - r.z1) > 24);
      for (let i = 0, made = 0; i < 300 && made < 36 && roads.length; i++) {
        const r = roads[i % roads.length],
          back = i % 2,
          a = back ? { x: r.x2, z: r.z2 } : { x: r.x1, z: r.z1 },
          b = back ? { x: r.x1, z: r.z1 } : { x: r.x2, z: r.z2 },
          yaw = Math.atan2(b.x - a.x, b.z - a.z),
          k = 0.12 + 0.76 * ((i * 0.37) % 1),
          lane = laneOffset(r.width),
          x = a.x + (b.x - a.x) * k - Math.cos(yaw) * lane,
          z = a.z + (b.z - a.z) * k + Math.sin(yaw) * lane;
        if (h.sim.vehicles.some((v) => Math.hypot(v.x - x, v.z - z) < 8)) continue;
        put(h.sim, 'flow' + made, KINDS[made % KINDS.length], x, z, yaw, 'traffic').aiSpeedTarget = 11;
        made++;
      }
      return (_, dt) => go(dt);
    },
  },
  {
    name: 'Погоня',
    warm: 7,
    start(h) {
      const q = street(1);
      clear(h, 17, q, q.yaw);
      const go = ride(h, 'silk_sedan', q, 17);
      h.sim.street.cheats.neverWanted = false;
      addWantedHeat(h.sim, 130);
      return (_, dt) => {
        h.sim.wantedHeat = 130;
        go(dt);
      };
    },
  },
  {
    name: 'Аварии',
    start(h) {
      const q = street(0),
        mid = along(q, 74);
      clear(h, 14, along(q, 60), q.yaw);
      const cars = KINDS.concat(KINDS.slice(0, 6)).map((spec, i) => put(h.sim, 'crash' + i, spec, mid.x + i * 6, mid.z + 40, 0));
      let next = 0;
      return (t) => {
        if (t < next) return;
        next = t + 1;
        // All of them towards the middle, every second anew.
        cars.forEach((v, i) => {
          const a = (i / cars.length) * Math.PI * 2 + t,
            d = 9 + (i % 3) * 4;
          Object.assign(v, { x: mid.x + Math.sin(a) * d, y: 0, z: mid.z + Math.cos(a) * d, yaw: a + Math.PI, vx: -Math.sin(a) * 17, vy: 0, vz: -Math.cos(a) * 17, angularVel: 0 });
        });
      };
    },
  },
  {
    name: 'Взрывы',
    warm: 0.4,
    start(h) {
      const q = street(0),
        { arms } = h.sim.street;
      clear(h, 16, along(q, 60), q.yaw);
      arms.owned = ['fists', 'rifle'];
      arms.held = 'rifle';
      arms.ammo.rifle = 9000;
      const cars = Array.from({ length: 10 }, (_, i) => {
        const at = along(q, 74 + i * 5, i % 2 ? 3.4 : -3.4);
        return put(h.sim, 'bomb' + i, KINDS[i % 5], at.x, at.z, q.yaw + i);
      });
      return (t) => {
        cars.forEach((v, i) => {
          if (t > 0.5 + i * 0.6 && !v.wreck) v.hp = 0;
        });
        h.sim.player.shoveX = h.sim.player.shoveZ = 0;
        arms.clip = Math.max(5, arms.clip);
        h.aim(true, t % 0.7 < 0.4);
      };
    },
  },
  {
    name: 'Ночная езда',
    start(h) {
      const q = street(1);
      clear(h, 22.5, q, q.yaw);
      const go = ride(h, 'tolebi_gt', q, 22);
      return (_, dt) => go(dt);
    },
  },
  {
    name: 'Весь город с высоты',
    start(h) {
      clear(h, 15, { x: 402, z: -1105 }, 2.2);
      const p = h.sim.player;
      h.sim.street.flight.jetpack = true;
      return () => {
        Object.assign(p, { y: 85, vy: 0, isGrounded: false });
      };
    },
  },
  {
    name: 'Быстрый поворот камеры',
    start(h) {
      clear(h, 15, { x: 402, z: -1105 }, 2.2);
      return (t) => h.look(((t * 4.19) % (Math.PI * 2)) - Math.PI);
    },
  },
];

export class Benchmark {
  readonly rows: Row[] = [];
  private at = -1;
  private t = 0;
  private play: (t: number, dt: number) => void = () => {};
  private log = new FrameLog();
  private sum = { cpu: 0, calls: 0, triangles: 0, n: 0, worst: 0 };
  private dice = Math.random;
  constructor(
    private hand: Stagehand,
    private gpu: GpuClock,
    private done: () => void
  ) {
    // The same traffic and the same passers-by for everybody.
    let seed = 20260101;
    Math.random = () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    this.next();
  }
  get over() {
    return this.at >= SCENES.length;
  }
  /** For the line at the bottom of the picture. */
  get title() {
    return this.over ? '' : `Замер ${this.at + 1} из ${SCENES.length} · ${SCENES[this.at].name} · Esc прервёт`;
  }
  private next() {
    if (++this.at >= SCENES.length) {
      this.stop();
      this.done();
      return;
    }
    this.t = 0;
    this.play = SCENES[this.at].start(this.hand);
    this.hand.cut();
    this.log.clear();
    this.gpu.restart();
    this.sum = { cpu: 0, calls: 0, triangles: 0, n: 0, worst: 0 };
  }
  /** Before every step of the game. */
  step(dt: number) {
    if (this.over) return;
    const { sim } = this.hand;
    this.t += dt;
    sim.player.hp = 1e6;
    sim.player.tumble = undefined;
    sim.pursuit.arrest = 0;
    this.play(this.t, dt);
  }
  /** After every picture: time since the last one, time of the processor, and what was drawn. */
  note(frame: number, cpu: number, calls: number, triangles: number) {
    if (this.over) return;
    const { warm = WARM, name } = SCENES[this.at],
      s = this.sum;
    if (this.t < warm) {
      this.gpu.restart();
      return;
    }
    this.log.add(frame);
    s.cpu += cpu;
    s.calls += calls;
    s.triangles += triangles;
    s.worst = Math.max(s.worst, frame);
    s.n++;
    if (this.t < warm + LONG) return;
    const { average, low } = this.log.read();
    this.rows.push({ name, fps: average, low, worst: s.worst, cpu: s.cpu / s.n, gpu: this.gpu.mean, calls: s.calls / s.n, triangles: s.triangles / s.n });
    this.next();
  }
  /** Also when it is called off. */
  stop() {
    this.at = SCENES.length;
    Math.random = this.dice;
    this.hand.aim(false, false);
    this.hand.keys();
    this.hand.look(0);
    this.hand.sim.street.flight.jetpack = false;
  }
}

/** The report as text, for a message or a table. */
export const asText = (rows: readonly Row[], about: string) =>
  [
    about,
    ['Сцена', 'FPS', '1% low', 'Худший кадр, мс', 'CPU, мс', 'GPU, мс', 'Вызовы', 'Треугольники'].join('\t'),
    ...rows.map((r) => [r.name, r.fps.toFixed(1), r.low.toFixed(1), r.worst.toFixed(1), r.cpu.toFixed(2), r.gpu?.toFixed(2) ?? 'нет данных', Math.round(r.calls), Math.round(r.triangles)].join('\t')),
  ].join('\n');
/** The same as a table over the title screen, with a button to copy it. */
export function showReport(rows: readonly Row[], about: string): HTMLElement {
  const box = document.createElement('section'),
    make = (tag: string, text = '', to: HTMLElement = box) => to.appendChild(Object.assign(document.createElement(tag), { textContent: text }));
  box.className = 'perf-report';
  box.dataset.testid = 'bench-report';
  // The title screen below also listens to the keyboard.
  box.tabIndex = -1;
  box.onkeydown = (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') box.remove();
  };
  make('h2', 'Замер скорости');
  make('p', about);
  const table = make('table'),
    head = make('tr', '', table);
  for (const t of ['Сцена', 'FPS', '1% low', 'Худший кадр', 'CPU', 'GPU', 'Вызовы', 'Треугольники']) make('th', t, head);
  for (const r of rows) {
    const line = make('tr', '', table);
    for (const [text, slow] of [
      [r.name],
      [r.fps.toFixed(0), r.fps < 55],
      [r.low.toFixed(0), r.low < 45],
      [r.worst.toFixed(1) + ' мс', r.worst > 34],
      [r.cpu.toFixed(1) + ' мс', r.cpu > 11],
      [r.gpu === null ? 'нет данных' : r.gpu.toFixed(1) + ' мс', (r.gpu ?? 0) > 14],
      [r.calls.toFixed(0)],
      [(r.triangles / 1e3).toFixed(0) + ' тыс.'],
    ] as [string, boolean?][]) {
      const cell = make('td', text, line);
      if (slow) cell.className = 'over';
    }
  }
  make('p', 'Браузер не показывает больше кадров, чем обновляет экран. Запас видно по времени CPU и GPU: на 60 кадров в секунду есть 16,7 мс.');
  const row = make('div'),
    copy = make('button', 'Скопировать', row) as HTMLButtonElement,
    back = make('button', 'Закрыть', row) as HTMLButtonElement;
  copy.onclick = () => {
    const text = asText(rows, about);
    navigator.clipboard?.writeText(text).then(
      () => (copy.textContent = 'Скопировано'),
      () => {
        // Not allowed here: show the text, so it can be copied by hand.
        const area = Object.assign(document.createElement('textarea'), { value: text, readOnly: true });
        copy.replaceWith(area);
        area.select();
      }
    );
  };
  back.onclick = () => box.remove();
  document.body.append(box);
  back.focus();
  return box;
}
