import { TIERS, type Level, type Tier } from './quality';

// The fine print of the graphics menu. A preset sets everything at once. Every single item can be
// taken from another preset, or switched off, and stays that way whichever preset is chosen.

export interface Settings {
  /** Share of the full resolution, and whether it may drop for a moment when the game gets slow. */
  resolution?: number;
  dynamic?: boolean;
  shadows?: Level | 'off';
  view?: Level;
  textures?: Level;
  /** Edges: not at all, in the last pass, or by drawing two or four samples for each pixel. */
  edges?: 'off' | 'fast' | 'two' | 'four';
  plants?: Level;
  traffic?: Level;
  people?: Level;
  particles?: Level;
  reflections?: Level | 'off';
  corners?: Level | 'off';
  post?: 'off' | 'light' | 'full';
  damage?: Level;
  /** Most frames in a second, 0 for as many as the screen shows. */
  fps?: number;
}
export type Item = keyof Settings;
type Choice = readonly [value: string, label: string];
const LEVELS: readonly Choice[] = [
    ['low', 'Низко'],
    ['medium', 'Средне'],
    ['high', 'Высоко'],
    ['ultra', 'Ультра'],
  ],
  OFF: Choice = ['off', 'Выкл'];
/** What the menu shows. Values are strings there; an empty one means "as in the preset". */
export const ITEMS: readonly { id: Item; label: string; choices: readonly Choice[] }[] = [
  { id: 'resolution', label: 'Разрешение картинки', choices: [['0.5', '50 %'], ['0.67', '67 %'], ['0.8', '80 %'], ['1', '100 %']] },
  { id: 'dynamic', label: 'Динамическое разрешение', choices: [['on', 'Вкл'], OFF] },
  { id: 'shadows', label: 'Тени', choices: [OFF, ...LEVELS.slice(1)] },
  { id: 'view', label: 'Дальность прорисовки', choices: LEVELS },
  { id: 'textures', label: 'Текстуры', choices: LEVELS.slice(0, 3) },
  { id: 'edges', label: 'Сглаживание', choices: [OFF, ['fast', 'Быстрое'], ['two', 'MSAA 2x'], ['four', 'MSAA 4x']] },
  { id: 'plants', label: 'Растительность', choices: LEVELS },
  { id: 'traffic', label: 'Машины на улицах', choices: LEVELS },
  { id: 'people', label: 'Прохожие', choices: LEVELS },
  { id: 'particles', label: 'Частицы', choices: LEVELS },
  { id: 'reflections', label: 'Отражения', choices: [OFF, ...LEVELS.slice(1)] },
  { id: 'corners', label: 'Затенение углов', choices: [OFF, ...LEVELS.slice(1)] },
  { id: 'post', label: 'Постобработка', choices: [OFF, ['light', 'Лёгкая'], ['full', 'Полная']] },
  { id: 'damage', label: 'Детальность повреждений', choices: LEVELS },
  { id: 'fps', label: 'Предел кадров в секунду', choices: [['30', '30'], ['60', '60'], ['90', '90'], ['120', '120'], ['144', '144'], ['0', 'Нет']] },
];

/** Cars that drive around the player and the share of the passers-by that are out in the streets. */
export const CROWDS: Record<Level, { cars: number; people: number }> = {
  low: { cars: 12, people: 0.5 },
  medium: { cars: 16, people: 0.75 },
  high: { cars: 18, people: 1 },
  ultra: { cars: 24, people: 1 },
};

/** A setting as the menu writes it, or nothing when it makes no sense. */
export function parse(id: Item, value: string): Settings[Item] {
  const item = ITEMS.find((i) => i.id === id);
  if (!item?.choices.some(([v]) => v === value)) return undefined;
  if (id === 'resolution' || id === 'fps') return Number(value);
  return id === 'dynamic' ? value === 'on' : (value as Level);
}
export const show = (id: Item, s: Settings) => {
  const v = s[id];
  return v === undefined ? '' : v === true ? 'on' : v === false ? 'off' : String(v);
};

/** The numbers of a preset with the single items put over them. */
export function compose(level: Level, s: Settings): Tier {
  const t = { ...TIERS[level] },
    take = <K extends keyof Tier>(from: Level, ...keys: K[]) => {
      for (const k of keys) t[k] = TIERS[from][k];
    };
  if (s.shadows === 'off') Object.assign(t, { shadow: 0, shadowReach: 0, soft: false, farShadow: 0, farReach: 0 });
  else if (s.shadows) take(s.shadows, 'shadow', 'shadowReach', 'soft', 'farShadow', 'farReach');
  if (s.view) {
    take(s.view, 'range', 'horizon', 'detail');
    const { full, middle, end } = TIERS[s.view].cars;
    t.cars = { ...t.cars, full, middle, end };
  }
  if (s.textures) take(s.textures, 'detailMap', 'sheet');
  if (s.edges) {
    t.samples = s.edges === 'two' ? 2 : s.edges === 'four' ? 4 : 0;
    t.smooth = s.edges === 'fast';
  }
  if (s.plants) take(s.plants, 'grass', 'leaves');
  if (s.people) take(s.people, 'people');
  if (s.reflections === 'off') Object.assign(t, { mirror: 0, wetMirror: false });
  else if (s.reflections) take(s.reflections, 'mirror', 'wetMirror');
  if (s.corners === 'off') t.ao = 0;
  else if (s.corners) take(s.corners, 'ao');
  if (s.post === 'off') Object.assign(t, { bloom: false, fog: 0 });
  else if (s.post) take(s.post === 'light' ? 'medium' : 'high', 'bloom', 'fog');
  if (s.damage) {
    const { fine, plain } = TIERS[s.damage].cars;
    t.cars = { ...t.cars, fine, plain };
  }
  return t;
}
export const crowdsOf = (level: Level, s: Settings) => ({ cars: CROWDS[s.traffic ?? level].cars, people: CROWDS[s.people ?? level].people });

const KEY = 'taraz-graphics-items';
/** Only what the menu could have written is taken over. */
export function readSettings(saved: string | null): Settings {
  try {
    const raw = JSON.parse(saved ?? '{}') as Record<string, unknown>,
      s: Settings = {};
    for (const { id } of ITEMS) {
      const v = parse(id, String(raw[id] ?? ''));
      if (v !== undefined) Object.assign(s, { [id]: v });
    }
    return s;
  } catch {
    return {};
  }
}
export const writeSettings = (s: Settings) => JSON.stringify(Object.fromEntries(ITEMS.flatMap(({ id }) => (s[id] === undefined ? [] : [[id, show(id, s)]]))));
export function loadSettings(): Settings {
  try {
    return readSettings(localStorage.getItem(KEY));
  } catch {
    return {};
  }
}
export function saveSettings(s: Settings) {
  try {
    localStorage.setItem(KEY, writeSettings(s));
  } catch {
    // Private windows may refuse storage. The settings then last until the tab closes.
  }
}

/**
 * Leaves out screen refreshes to keep to a limit. A refresh a little early still counts, or a limit
 * of 60 would show 30 frames on a screen with 60 of them.
 */
export class Limiter {
  private next = 0;
  skip(now: number, fps: number): boolean {
    if (!fps) return false;
    const step = 1000 / fps;
    if (now < this.next - 1.5) return true;
    this.next = now - this.next > step * 2 ? now + step : this.next + step;
    return false;
  }
}
