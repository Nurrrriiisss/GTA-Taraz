// Ground response for the Taraz map. The carrier and interceptor share the
// civilian chassis' wheelbase, so they fit the same streets and collision tests.
import { VEHICLE_SPECS } from './tarazMapData';
import type { VehicleHandlingSpec, VehicleState } from './types';

export const RESPONSE = [
  { name: '', heat: 0, cars: 0, officers: 0, speed: 0 },
  { name: 'Foot pursuit', heat: 15, cars: 1, officers: 1, speed: 23 },
  { name: 'Armed patrol', heat: 35, cars: 2, officers: 1, speed: 32 },
  { name: 'Road patrol', heat: 55, cars: 2, officers: 2, speed: 36 },
  { name: 'Tactical units', heat: 75, cars: 3, officers: 3, speed: 38 },
  { name: 'Interceptors', heat: 92, cars: 3, officers: 4, speed: 41 },
  { name: 'City lockdown', heat: 115, cars: 4, officers: 5, speed: 44 },
] as const;
export const MAX_HEAT = 130;
export type Division = 'patrol' | 'tactical' | 'interceptor' | 'guard';
export const FLEET: Record<Division, VehicleHandlingSpec> = {
  patrol: VEHICLE_SPECS.patrol_cruiser,
  tactical: {
    ...VEHICLE_SPECS.marshrutka_van,
    isPolice: true,
    primaryColor: 0x192d48,
    accentColor: 0x7ac9e9,
    name: 'Taraz Tactical Van',
    kazakhTag: 'ARLAN',
    mass: 3270,
    maxHp: 225,
    maxSpeed: 35,
    accelForce: 26,
    brakeForce: 39,
    turnRate: 2.35,
  },
  interceptor: {
    ...VEHICLE_SPECS.steppe_suv,
    isPolice: true,
    primaryColor: 0x11171c,
    accentColor: 0xeac374,
    name: 'Taraz Interceptor',
    kazakhTag: 'SUNKAR',
    mass: 2510,
    maxHp: 182,
    maxSpeed: 46,
    accelForce: 36,
    brakeForce: 45,
    turnRate: 2.72,
  },
  guard: {
    ...VEHICLE_SPECS.marshrutka_van,
    isPolice: true,
    primaryColor: 0x4f644a,
    accentColor: 0xe8c693,
    name: 'Guard Carrier',
    kazakhTag: 'QORGAN',
    mass: 4080,
    maxHp: 304,
    maxSpeed: 36,
    accelForce: 29,
    brakeForce: 43,
    turnRate: 2.18,
  },
};
export function vehicleSpec(v: Pick<VehicleState, 'specId' | 'division'>) {
  return v.division ? FLEET[v.division] : VEHICLE_SPECS[v.specId];
}
export function divisionFor(level: number, slot: number): Division {
  if (level >= 6 && slot % 2 === 0) return 'guard';
  if (level >= 5) return 'interceptor';
  if (level === 4 && slot % 2 === 0) return 'tactical';
  return 'patrol';
}
