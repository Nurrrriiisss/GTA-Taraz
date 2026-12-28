// The San Andreas layer: one state object, one step and one HUD view for
// weapons, crews, shops, flight, weather, the contest and cheat codes.
import {
  arsenalState,
  giveWeapon,
  stepArsenal,
  stepWrecks,
  weaponSpec,
  WEAPONS,
  type WeaponId,
} from './arsenal';
import { startContest, stepContest, type Contest } from './contest';
import { crewState, stepCrew } from './crew';
import { restore } from './damage/state';
import { marketState, menuItems, stepMarket, streetPrompt, CLOTHES, type Outfit, type Slot } from './market';
import { gripOf, setWeather, stepWeather, WEATHER, weatherState, type WeatherKind } from './weather';
import { CREWS, EXPORTS, SPOTS, TAGS, ZONES, zoneAt, type CrewId } from './streetPlaces';
import { VEHICLE_SPECS } from './tarazMapData';
import type { WorldSimState } from './vehiclePhysics';
import type { InputState, VehicleState } from './types';

export interface StreetHooks {
  hurt: (sim: WorldSimState, amount: number) => void;
  lieLow: (sim: WorldSimState) => void;
  spawnCar: (sim: WorldSimState, spec: VehicleState['specId']) => void;
}
export function streetState(hooks: StreetHooks, vehicles: VehicleState[]) {
  const homes = new Map(vehicles.map((v) => [v.id, { x: v.x, z: v.z, yaw: v.yaw }]));
  let seed = 90210;
  return {
    ...hooks,
    arms: arsenalState(),
    crew: crewState(),
    market: marketState(),
    weather: weatherState(),
    flight: { jetpack: false, parachute: false, canopy: false },
    contest: null as Contest | null,
    openContest: startContest,
    /** 0..100. Food adds, running and the gym take away. */
    fat: 10,
    wheelie: 0,
    cheats: { neverWanted: false, used: 0 },
    returns: [] as { car: VehicleState; left: number }[],
    homeOf: (id: string) => homes.get(id),
    random: () => (seed = (seed * 16807) % 2147483647) / 2147483647,
  };
}
export type Street = ReturnType<typeof streetState>;

/** Runs before the ordinary step. Returns true while a menu or the contest owns the controls. */
export function stepStreetFirst(sim: WorldSimState, input: InputState, dt: number) {
  if (sim.street.market.menu) return true;
  stepWeather(sim.street.weather, dt);
  const beat = input.beat;
  return stepContest(sim, beat, !!input.interactJustPressed, dt);
}
export function stepStreet(
  sim: WorldSimState,
  input: InputState,
  dt: number,
  report: (heat: number) => void
) {
  const s = sim.street;
  const spraying = s.arms.held === 'spray' && (!!input.fire || !!input.hitJustPressed);
  stepArsenal(sim, input, dt, (heat) => {
    // The police stay out of a territory war unless it gets loud.
    if (heat) report(s.crew.war ? heat * 0.25 : heat);
  });
  stepWrecks(sim, dt);
  stepMarket(sim, spraying, dt);
  stepCrew(sim, dt, (n) => s.hurt(sim, n));
  if (s.cheats.neverWanted && sim.wantedHeat > 0) s.lieLow(sim);
  const p = sim.player;
  if (p.isSprinting) s.fat = Math.max(0, s.fat - dt * 0.05);
  const car = sim.vehicles.find((v) => v.id === p.inVehicleId);
  if (car) {
    car.gripScale = gripOf(s.weather);
    stepWheelie(sim, car, input, dt);
  } else s.wheelie = 0;
}
function stepWheelie(sim: WorldSimState, v: VehicleState, input: InputState, dt: number) {
  const s = sim.street;
  if (!VEHICLE_SPECS[v.specId].twoWheels || !input.sprint || !input.forward || Math.hypot(v.vx, v.vz) < 7) {
    if (s.wheelie > 2.5) {
      const prize = Math.round(s.wheelie * 700);
      sim.cashKzt += prize;
      sim.score += prize;
      sim.stats.respect = Math.min(100, sim.stats.respect + 1);
      sim.stuntBanner = {
        title: 'WHEELIE ' + s.wheelie.toFixed(1) + ' s',
        rewardKzt: prize,
        note: '+1 RESPECT',
        remainingSec: 2.6,
      };
      sim.events.push({ type: 'stunt_bonus', x: v.x, z: v.z, intensity: 1 });
    }
    s.wheelie = 0;
    return;
  }
  s.wheelie += dt;
}

// ---- Cheat codes, typed in the console (the key above Tab).
const refill = (sim: WorldSimState) => {
  sim.player.hp = sim.player.maxHp;
  sim.player.armor = sim.player.maxArmor;
};
export const CHEATS: { codes: string[]; about: string; run: (sim: WorldSimState) => void }[] = [
  {
    codes: ['NAURYZ', 'HESOYAM'],
    about: 'Health, armor and ₸ 250,000',
    run: (sim) => {
      refill(sim);
      sim.cashKzt += 250000;
      const car = sim.vehicles.find((v) => v.id === sim.player.inVehicleId);
      if (car) {
        car.hp = car.maxHp;
        restore(car);
      }
    },
  },
  {
    codes: ['BATYR', 'LXGIWYL'],
    about: 'All weapons',
    run: (sim) => {
      for (const w of WEAPONS) if (w.price) giveWeapon(sim, w.id, w.box * 3);
    },
  },
  {
    codes: ['OQSHEKSIZ', 'FULLCLIP'],
    about: 'Endless ammo on or off',
    run: (sim) => (sim.street.arms.endless = !sim.street.arms.endless),
  },
  {
    codes: ['TYNYSH', 'AEZAKMI'],
    about: 'Police ignore you, on or off',
    run: (sim) => {
      sim.street.cheats.neverWanted = !sim.street.cheats.neverWanted;
      sim.street.lieLow(sim);
    },
  },
  {
    codes: ['BAIQONYR', 'ROCKETMAN'],
    about: 'Jetpack',
    run: (sim) => {
      if (sim.player.inVehicleId) return;
      sim.street.flight.jetpack = true;
      sim.street.flight.canopy = false;
    },
  },
  { codes: ['PARASHUT', 'AIYPWZQP'], about: 'Parachute', run: (sim) => (sim.street.flight.parachute = true) },
  { codes: ['TULPAR'], about: 'Racing car', run: (sim) => sim.street.spawnCar(sim, 'silk_racer') },
  { codes: ['TEMIRAT'], about: 'Motorbike', run: (sim) => sim.street.spawnCar(sim, 'steppe_bike') },
  { codes: ['QAR'], about: 'Snow', run: (sim) => pin(sim, 'snow') },
  { codes: ['JANBYR'], about: 'Rain', run: (sim) => pin(sim, 'rain') },
  { codes: ['TUMAN', 'CFVFGMJ'], about: 'Fog', run: (sim) => pin(sim, 'fog') },
  { codes: ['BORAN', 'CWJXUOC'], about: 'Dust storm', run: (sim) => pin(sim, 'dust') },
  { codes: ['KUN', 'AFZLLQLL'], about: 'Clear sky', run: (sim) => pin(sim, 'clear') },
  { codes: ['TUN'], about: 'Night', run: (sim) => (sim.timeOfDayHours = 22.5) },
  { codes: ['TANGERTEN'], about: 'Morning', run: (sim) => (sim.timeOfDayHours = 8) },
];
function pin(sim: WorldSimState, kind: WeatherKind) {
  setWeather(sim.street.weather, kind, 600);
}
export function enterCheat(sim: WorldSimState, text: string) {
  const code = text.toUpperCase().replace(/[^A-Z]/g, '');
  const cheat = CHEATS.find((c) => c.codes.includes(code));
  if (!cheat) return false;
  cheat.run(sim);
  sim.street.cheats.used++;
  sim.toastText = 'Cheat activated · ' + cheat.about;
  sim.toastTimer = 3;
  sim.events.push({ type: 'pickup', x: sim.player.x, z: sim.player.z, intensity: 1 });
  return true;
}

// ---- Saving
export function saveStreet(s: Street) {
  const { arms: a, crew: c, market: m } = s;
  return {
    held: a.held,
    weapons: a.owned,
    ammo: a.ammo,
    skill: a.skill,
    turf: c.turf,
    owned: m.owned,
    till: m.till,
    exported: m.exported,
    tags: m.tags,
    outfit: m.outfit,
    wardrobe: m.wardrobe,
    parachute: s.flight.parachute,
    fat: s.fat,
  };
}
/** Everything is checked: a damaged save must never break the game. */
export function loadStreet(sim: WorldSimState, raw: unknown) {
  if (!raw || typeof raw !== 'object') return;
  const d = raw as Record<string, unknown>,
    s = sim.street;
  const strings = (v: unknown, allowed: readonly string[]) =>
    Array.isArray(v) ? allowed.filter((id) => v.includes(id)) : [];
  const amount = (v: unknown, max: number, fallback = 0) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(0, v)) : fallback;
  const table = (v: unknown) => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});
  s.arms.owned = [
    ...new Set([
      ...s.arms.owned,
      ...strings(
        d.weapons,
        WEAPONS.map((w) => w.id)
      ),
    ]),
  ] as WeaponId[];
  for (const id of Object.keys(s.arms.ammo)) s.arms.ammo[id] = Math.floor(amount(table(d.ammo)[id], 9999));
  s.arms.skill = amount(d.skill, 100);
  if (typeof d.held === 'string' && s.arms.owned.includes(d.held as WeaponId))
    s.arms.held = d.held as WeaponId;
  s.arms.clip = Math.min(weaponSpec(s.arms.held).clip, s.arms.ammo[s.arms.held] ?? 0);
  for (const z of ZONES) {
    const owner = table(d.turf)[z.id];
    if (typeof owner === 'string' && owner in CREWS) s.crew.turf[z.id] = owner as CrewId;
  }
  s.market.owned = strings(
    d.owned,
    SPOTS.filter((q) => q.kind === 'property').map((q) => q.id)
  );
  for (const id of s.market.owned) s.market.till[id] = amount(table(d.till)[id], 1e6);
  s.market.exported = strings(d.exported, EXPORTS);
  s.market.tags = strings(
    d.tags,
    TAGS.map((t) => t.id)
  );
  for (const slot of Object.keys(CLOTHES) as Slot[]) {
    const have = table(d.wardrobe)[slot],
      on = table(d.outfit)[slot];
    if (Array.isArray(have))
      s.market.wardrobe[slot] = CLOTHES[slot].map((_, i) => i).filter((i) => i === 0 || have.includes(i));
    if (typeof on === 'number' && s.market.wardrobe[slot].includes(on))
      s.market.outfit = { ...s.market.outfit, [slot]: on } as Outfit;
  }
  s.flight.parachute = d.parachute === true;
  s.fat = amount(d.fat, 100, 10);
}

// ---- HUD
export function streetHud(sim: WorldSimState) {
  const s = sim.street,
    a = s.arms,
    w = weaponSpec(a.held),
    p = sim.player;
  const zone = zoneAt(p.x, p.z);
  const owner = zone && s.crew.turf[zone.id];
  const war = s.crew.war;
  const car = sim.vehicles.find((v) => v.id === p.inVehicleId);
  return {
    weapon: a.held,
    weaponName: w.name,
    clip: a.clip,
    ammo: Math.max(0, (a.ammo[a.held] ?? 0) - a.clip),
    endless: a.endless,
    reloading: a.reload > 0 ? 1 - a.reload / w.reload : 0,
    aiming: a.aiming,
    precise: a.precise,
    canCycle: a.owned.length > 2,
    skill: a.skill,
    zone:
      zone && owner
        ? {
            id: zone.id,
            name: zone.name,
            crew: CREWS[owner].name,
            color: CREWS[owner].color,
            mine: owner === 'talas',
          }
        : null,
    war: war
      ? {
          name: ZONES.find((z) => z.id === war.zone)!.name,
          wave: war.wave,
          waves: war.waves.length,
          left: sim.npcs.filter((n) => n.gang?.war && n.gang.crew !== 'talas' && !n.isDead).length,
          defend: war.defend,
        }
      : null,
    raid: s.crew.raid
      ? { name: ZONES.find((z) => z.id === s.crew.raid!.zone)!.name, left: Math.ceil(s.crew.raid.left) }
      : null,
    turf: { ...s.crew.turf },
    held: ZONES.filter((z) => s.crew.turf[z.id] === 'talas').length,
    zones: ZONES.length,
    tags: s.market.tags.length,
    totalTags: TAGS.length,
    tagIds: s.market.tags,
    spraying: s.market.spraying?.done ?? 0,
    owned: s.market.owned,
    totalProperty: SPOTS.filter((q) => q.kind === 'property').length,
    exported: s.market.exported,
    prompt: streetPrompt(sim),
    menu: menuItems(sim),
    contest: s.contest
      ? {
          time: s.contest.time,
          notes: s.contest.notes.filter((n) => n.at > s.contest!.time - 0.5 && n.at < s.contest!.time + 2.6),
          score: s.contest.score,
          rival: s.contest.rival,
          streak: s.contest.streak,
          call: s.contest.callTimer > 0 ? s.contest.call : 0,
        }
      : null,
    weather: WEATHER[s.weather.kind].label,
    fat: s.fat,
    jetpack: s.flight.jetpack,
    canopy: s.flight.canopy,
    altitude: car ? 0 : Math.round(p.y),
    burning: car?.burn !== undefined ? Math.max(0, car.burn) : 0,
    twoWheels: !!car && !!VEHICLE_SPECS[car.specId].twoWheels,
    crew: sim.npcs
      .filter((n) => n.gang && !n.isDead)
      .map((n) => ({ x: n.x, z: n.z, color: CREWS[n.gang!.crew].color, hostile: n.gang!.hostile })),
  };
}
export type StreetHud = ReturnType<typeof streetHud>;
