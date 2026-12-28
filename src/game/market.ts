// Everything that takes your money: weapons, clothes, tuning, property and car export.
import { giveWeapon, holdWeapon, WEAPONS } from './arsenal';
import { restore } from './damage/state';
import { vehicleSpec } from './response';
import { EXPORTS, SPOTS, TAGS, type Spot } from './streetPlaces';
import { VEHICLE_SPECS } from './tarazMapData';
import type { WorldSimState } from './vehiclePhysics';
import type { VehicleState } from './types';

export interface Outfit {
  jacket: number;
  cap: number;
  pants: number;
}
export const CLOTHES = {
  jacket: [
    ['Orange student jacket', 0, 0xd4552a],
    ['Crew green', 4000, 0x2f8f4a],
    ['Midnight black', 6000, 0x1b1e26],
    ['Steppe blue', 5000, 0x00a3c4],
    ['Wine red', 5500, 0x7d1f35],
    ['Winter white', 7000, 0xe9e6dd],
    ['Gold bomber', 24000, 0xc89a2c],
  ],
  cap: [
    ['Navy cap', 0, 0x1e2b45],
    ['Green cap', 1500, 0x2c7a43],
    ['Red cap', 1500, 0xb32632],
    ['White cap', 1500, 0xefece2],
    ['Black cap', 1500, 0x15171c],
  ],
  pants: [
    ['Dark denim', 0, 0x23304a],
    ['Khaki', 2500, 0x8f7c5b],
    ['Black', 2500, 0x191b21],
    ['Grey sweats', 2000, 0x7c8087],
  ],
} as const;
export type Slot = keyof typeof CLOTHES;
export const PAINTS = [
  ['Tulpar white', 0xf2f0ea],
  ['Night black', 0x14161b],
  ['Steppe blue', 0x0aa5c4],
  ['Crew green', 0x23a04a],
  ['Racing red', 0xc81e2c],
  ['Sunset orange', 0xe8702a],
  ['Royal purple', 0x6b34b5],
  ['Gold', 0xd6a531],
] as const;
export interface Tune {
  engine: number;
  nitro: boolean;
  armour: boolean;
}

export function marketState() {
  return {
    menu: null as string | null,
    owned: [] as string[],
    /** Uncollected takings per business. */
    till: {} as Record<string, number>,
    exported: [] as string[],
    tags: [] as string[],
    spraying: null as { id: string; done: number } | null,
    outfit: { jacket: 0, cap: 0, pants: 0 } as Outfit,
    wardrobe: { jacket: [0], cap: [0], pants: [0] } as Record<Slot, number[]>,
  };
}
const say = (sim: WorldSimState, text: string, time = 3) => {
  sim.toastText = text;
  sim.toastTimer = time;
};
const cash = (n: number) => '₸ ' + n.toLocaleString('en-US');
const respect = (sim: WorldSimState, n: number) => {
  sim.stats.respect = Math.min(100, sim.stats.respect + n);
};
const playerCar = (sim: WorldSimState) => sim.vehicles.find((v) => v.id === sim.player.inVehicleId);
const twoWheels = (v: VehicleState) => !!VEHICLE_SPECS[v.specId].twoWheels;

export function spotHere(sim: WorldSimState): Spot | undefined {
  const p = sim.player,
    car = playerCar(sim);
  if (p.y > 2) return undefined;
  return SPOTS.find((s) => {
    if (Math.hypot(s.x - p.x, s.z - p.z) > s.radius) return false;
    return s.kind === 'tuning' || s.kind === 'export' || s.kind === 'contest'
      ? !!car && !twoWheels(car)
      : !car;
  });
}
export function tagHere(sim: WorldSimState) {
  const p = sim.player;
  if (p.inVehicleId || p.y > 1) return undefined;
  return TAGS.find((t) => !sim.street.market.tags.includes(t.id) && Math.hypot(t.sx - p.x, t.sz - p.z) < 2.7);
}
export function streetPrompt(sim: WorldSimState): string | null {
  const m = sim.street.market;
  if (sim.street.contest || m.menu) return null;
  const s = spotHere(sim);
  if (s) {
    if (s.kind === 'guns') return '[E] Buy weapons';
    if (s.kind === 'clothes') return '[E] Change clothes';
    if (s.kind === 'tuning') return '[E] Tune the car';
    if (s.kind === 'jetpack') return sim.street.flight.jetpack ? null : '[E] Take the jetpack';
    if (s.kind === 'contest') return '[E] Enter the lowrider contest';
    if (s.kind === 'export') {
      const car = playerCar(sim)!;
      if (!(EXPORTS as readonly string[]).includes(car.specId)) return 'Not on the export list';
      return m.exported.includes(car.specId)
        ? 'Already delivered'
        : '[E] Export this car · ' + cash(exportPrice(car));
    }
    if (!m.owned.includes(s.id)) return '[E] Buy ' + s.name + ' · ' + cash(s.price!);
    if (s.home) return '[E] Save and rest';
    const due = Math.floor(m.till[s.id] ?? 0);
    return due > 0 ? '[E] Collect ' + cash(due) : null;
  }
  return tagHere(sim) ? '[E] Spray over the tag' : null;
}
const exportPrice = (v: VehicleState) =>
  Math.round((9000 + VEHICLE_SPECS[v.specId].maxSpeed * 260) * (0.5 + (0.5 * v.hp) / v.maxHp));

/** E next to something of ours. Returns false when nothing took the press. */
export function interactStreet(sim: WorldSimState, save: () => void): boolean {
  const m = sim.street.market,
    s = spotHere(sim);
  if (!s) {
    const tag = tagHere(sim);
    if (!tag) return false;
    holdWeapon(sim, 'spray');
    m.spraying = { id: tag.id, done: 0 };
    return true;
  }
  if (s.kind === 'guns' || s.kind === 'clothes' || s.kind === 'tuning') {
    if (sim.wantedLevel > 0) {
      say(sim, 'Lose the police first');
      return true;
    }
    m.menu = s.id;
    sim.player.vx = sim.player.vz = 0;
    return true;
  }
  if (s.kind === 'jetpack') {
    if (sim.street.flight.jetpack) return false;
    sim.street.flight.jetpack = true;
    say(sim, 'Jetpack · Space up, Z down, F drops it', 5);
    sim.events.push({ type: 'pickup', x: s.x, z: s.z, intensity: 1 });
    return true;
  }
  if (s.kind === 'contest') {
    if (sim.sideJob || sim.activeMission || sim.wantedLevel) {
      say(sim, 'Finish what you are doing first');
      return true;
    }
    sim.street.openContest(sim);
    return true;
  }
  if (s.kind === 'export') {
    const car = playerCar(sim)!;
    if (!(EXPORTS as readonly string[]).includes(car.specId) || m.exported.includes(car.specId)) return true;
    const pay = exportPrice(car);
    m.exported.push(car.specId);
    sim.cashKzt += pay;
    sim.score += pay;
    respect(sim, 3);
    // The car leaves with the freight train. Parked city cars return to their spot later.
    sim.player.inVehicleId = null;
    car.occupiedByPlayer = false;
    sim.player.x = car.x + Math.cos(car.yaw) * 2.2;
    sim.player.z = car.z - Math.sin(car.yaw) * 2.2;
    sim.vehicles = sim.vehicles.filter((v) => v !== car);
    if (!car.ambient && !car.aiRole.startsWith('p')) sim.street.returns.push({ car, left: 90 });
    const all = m.exported.length === EXPORTS.length;
    if (all) sim.cashKzt += 100000;
    sim.stuntBanner = {
      title: all ? 'EXPORT LIST COMPLETE' : 'CAR EXPORTED ' + m.exported.length + '/' + EXPORTS.length,
      rewardKzt: pay + (all ? 100000 : 0),
      note: '+3 RESPECT',
      remainingSec: 4,
    };
    sim.events.push({ type: 'sidejob_complete', x: s.x, z: s.z, intensity: 1 });
    return true;
  }
  // Property
  if (!m.owned.includes(s.id)) {
    if (sim.cashKzt < s.price!) {
      say(sim, 'You need ' + cash(s.price! - sim.cashKzt) + ' more');
      return true;
    }
    sim.cashKzt -= s.price!;
    m.owned.push(s.id);
    respect(sim, 4);
    sim.stuntBanner = { title: 'PROPERTY BOUGHT', rewardKzt: 0, note: s.name.toUpperCase(), remainingSec: 4 };
    sim.events.push({ type: 'collectible', x: s.x, z: s.z, intensity: 1 });
    return true;
  }
  if (s.home) {
    sim.player.hp = sim.player.maxHp;
    sim.player.armor = sim.player.maxArmor;
    sim.timeOfDayHours = (sim.timeOfDayHours + 6) % 24;
    sim.street.lieLow(sim);
    save();
    say(sim, 'Progress saved · slept for 6 hours');
    return true;
  }
  const due = Math.floor(m.till[s.id] ?? 0);
  if (!due) return false;
  m.till[s.id] = 0;
  sim.cashKzt += due;
  say(sim, s.name + ' · +' + cash(due));
  sim.events.push({ type: 'pickup', x: s.x, z: s.z, intensity: 1 });
  return true;
}

export function stepMarket(sim: WorldSimState, holdingFire: boolean, dt: number) {
  const m = sim.street.market;
  for (const s of SPOTS)
    if (s.income && m.owned.includes(s.id))
      m.till[s.id] = Math.min(s.income * 10, (m.till[s.id] ?? 0) + (s.income * dt) / 60);
  sim.street.returns = sim.street.returns.filter(({ car, left }, i, all) => {
    all[i].left = left - dt;
    const p = sim.player,
      home = sim.street.homeOf(car.id);
    if (left > 0 || !home || Math.hypot(home.x - p.x, home.z - p.z) < 70) return !!home;
    Object.assign(car, home, { hp: car.maxHp, vx: 0, vz: 0, customColor: null, occupiedByPlayer: false });
    sim.vehicles.push(car);
    return false;
  });
  // Holding fire with the can near a wall works as well as pressing E.
  const tag = tagHere(sim);
  if (!m.spraying && holdingFire && tag && sim.street.arms.held === 'spray')
    m.spraying = { id: tag.id, done: 0 };
  if (!m.spraying) return;
  if (!tag || tag.id !== m.spraying.id) {
    m.spraying = null;
    return;
  }
  const p = sim.player;
  p.yaw = tag.yaw + Math.PI;
  m.spraying.done += dt / 1.7;
  if (m.spraying.done < 1) return;
  m.spraying = null;
  m.tags.push(tag.id);
  sim.cashKzt += 1500;
  sim.score += 300;
  respect(sim, 1.5);
  sim.events.push({ type: 'tag', x: tag.x, z: tag.z, intensity: 1 });
  const left = TAGS.length - m.tags.length;
  if (left) return say(sim, 'Tag ' + m.tags.length + '/' + TAGS.length + ' · +₸ 1,500');
  giveWeapon(sim, 'rifle', 240);
  giveWeapon(sim, 'rocket', 10);
  sim.cashKzt += 60000;
  sim.stuntBanner = {
    title: 'ALL TAGS SPRAYED',
    rewardKzt: 60000,
    note: 'AK RIFLE AND ROCKETS',
    remainingSec: 5,
  };
}

export interface MenuItem {
  id: string;
  label: string;
  detail: string;
  price: number;
  state?: string;
  disabled?: boolean;
  color?: number;
}
export function menuItems(sim: WorldSimState): { title: string; items: MenuItem[] } | null {
  const m = sim.street.market;
  const s = m.menu && SPOTS.find((q) => q.id === m.menu);
  if (!s) return null;
  const a = sim.street.arms,
    poor = (n: number) => sim.cashKzt < n;
  if (s.kind === 'guns') {
    const items: MenuItem[] = WEAPONS.filter((w) => w.price).map((w) => {
      const own = a.owned.includes(w.id),
        price = own ? Math.round(w.price * 0.22) : w.price;
      return {
        id: 'gun:' + w.id,
        label: own ? w.name + ' ammo' : w.name,
        detail: own ? '+' + w.box + ' rounds · you have ' + a.ammo[w.id] : w.box + ' rounds included',
        price,
        disabled: poor(price),
      };
    });
    items.push({
      id: 'armor',
      label: 'Body armor',
      detail: 'Full protection',
      price: 3000,
      state: sim.player.armor >= sim.player.maxArmor ? 'Full' : undefined,
      disabled: poor(3000) || sim.player.armor >= sim.player.maxArmor,
    });
    items.push({
      id: 'parachute',
      label: 'Parachute',
      detail: 'Press Space while falling',
      price: 5000,
      state: sim.street.flight.parachute ? 'Owned' : undefined,
      disabled: poor(5000) || sim.street.flight.parachute,
    });
    return { title: s.name, items };
  }
  if (s.kind === 'clothes') {
    const items = (Object.keys(CLOTHES) as Slot[]).flatMap((slot) =>
      CLOTHES[slot].map(([label, cost, color], i) => {
        const own = m.wardrobe[slot].includes(i),
          on = m.outfit[slot] === i;
        return {
          id: 'wear:' + slot + ':' + i,
          label,
          detail: slot === 'jacket' ? 'Jacket' : slot === 'cap' ? 'Cap' : 'Trousers',
          price: own ? 0 : cost,
          state: on ? 'Wearing' : own ? 'Owned' : undefined,
          disabled: on || (!own && poor(cost)),
          color,
        };
      })
    );
    return { title: s.name, items };
  }
  const car = playerCar(sim);
  if (!car) return null;
  const t = car.tune ?? { engine: 0, nitro: false, armour: false };
  const step = 12000 * (t.engine + 1);
  const items: MenuItem[] = [
    {
      id: 'tune:repair',
      label: 'Full repair',
      detail: 'Like new',
      price: 1000,
      disabled: poor(1000) || (car.hp >= car.maxHp && !car.damage?.version),
      state: car.hp >= car.maxHp && !car.damage?.version ? 'Perfect' : undefined,
    },
    {
      id: 'tune:engine',
      label: 'Engine stage ' + Math.min(3, t.engine + 1),
      detail: 'More speed and acceleration',
      price: t.engine > 2 ? 0 : step,
      state: t.engine > 2 ? 'Maxed' : undefined,
      disabled: t.engine > 2 || poor(step),
    },
    {
      id: 'tune:nitro',
      label: 'Big nitro bottle',
      detail: 'Lasts twice as long',
      price: 9000,
      state: t.nitro ? 'Fitted' : undefined,
      disabled: t.nitro || poor(9000),
    },
    {
      id: 'tune:armour',
      label: 'Bulletproof panels',
      detail: '40% less damage',
      price: 20000,
      state: t.armour ? 'Fitted' : undefined,
      disabled: t.armour || poor(20000),
    },
    ...PAINTS.map(([label, color]) => ({
      id: 'paint:' + color,
      label,
      detail: 'Paint',
      price: 1500,
      color,
      state: car.customColor === color ? 'On the car' : undefined,
      disabled: car.customColor === color || poor(1500),
    })),
  ];
  return { title: s.name + ' · ' + vehicleSpec(car).name, items };
}
export function buy(sim: WorldSimState, id: string): boolean {
  const item = menuItems(sim)?.items.find((i) => i.id === id);
  if (!item || item.disabled) return false;
  const m = sim.street.market,
    [kind, a, b] = id.split(':');
  sim.cashKzt -= item.price;
  if (kind === 'gun') {
    const w = WEAPONS.find((q) => q.id === a)!;
    const fresh = !sim.street.arms.owned.includes(w.id);
    giveWeapon(sim, w.id, w.box);
    if (fresh) holdWeapon(sim, w.id);
  } else if (kind === 'armor') sim.player.armor = sim.player.maxArmor;
  else if (kind === 'parachute') sim.street.flight.parachute = true;
  else if (kind === 'wear') {
    const slot = a as Slot,
      i = +b;
    if (!m.wardrobe[slot].includes(i)) {
      m.wardrobe[slot].push(i);
      respect(sim, 1);
    }
    m.outfit = { ...m.outfit, [slot]: i };
  } else {
    const car = playerCar(sim)!;
    const t = (car.tune ??= { engine: 0, nitro: false, armour: false });
    if (kind === 'paint') car.customColor = +a;
    else if (a === 'repair') {
      car.hp = car.maxHp;
      restore(car);
    }
    else if (a === 'engine') t.engine++;
    else if (a === 'nitro') t.nitro = true;
    else if (a === 'armour') t.armour = true;
    car.flashTimer = 0.2;
  }
  sim.events.push({ type: 'purchase', x: sim.player.x, z: sim.player.z, intensity: 1 });
  return true;
}
export function closeMenu(sim: WorldSimState) {
  sim.street.market.menu = null;
}
