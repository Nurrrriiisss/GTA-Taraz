import { gearAt } from './drivetrain';
import { obstacleIndex, outlineOf, push, pushed } from './obstacles';
import { carContact, landing, poleContact, roofContact, spring, trainContact, wallContact } from './damage/contact';
import { stepLoose, type Loose } from './damage/loose';
import { handicapOf, restore } from './damage/state';
import { stepDamage } from './damage/wear';
import { cabOf, fromCar, onCar, placesOf } from './bodywork';
import { BAIL_SPEED, heldByPlayer, startEntering, startLeaving, stepBoarding } from './boarding';
import { placeAt } from './landmarks';
import { armed } from './arsenal';
import { airSpeed, standsOn, STEP_UP, stepHeight } from './flight';
import { accelerate, footingOf, PACE, recovery, steer } from './footing';
import { interactStreet } from './market';
import {
  loadStreet,
  saveStreet,
  stepStreet,
  stepStreetFirst,
  streetHud,
  streetState,
  type Street,
} from './street';
import { kerb } from './streetPlaces';
import { MAX_HEAT, vehicleSpec } from './response';
import { INTRO_LENGTH, ARRIVAL_START } from './introTiming';
import { inWater } from './talas';
import { wheelRadius } from './fleet';
import { railPoint, separateExpress, trainDistance } from './transit';
import {
  patrolInput,
  pursuitState,
  standDown,
  stepPursuit,
  policeHud,
  wantedStars,
  reportPosition,
  responseNames,
  reduceHeat,
} from './police';
import { currentRoom } from './interiors';
import { ambientInputs, laneOffset, yieldToTraffic } from './traffic';
import { streetAccess } from './navigation';
import { startResting, standUp, stepResting } from './resting';
import { rampAt } from './terrain';
import {
  clearReach,
  cancelMelee,
  combatState,
  combatHud,
  dodgeSpeed,
  fright,
  KICKING,
  lungeSpeed,
  resident,
  startDodge,
  stepMelee,
  updateRivals,
} from './combat';
import { collisionIndex } from './spatial';
import {
  ARRIVAL_POS,
  stationPoint,
  buildCollisionAABBs,
  doAABBsOverlap,
  formatGameClock,
  getStreetNameAt,
  getTalasRiverCenterX,
  isPointInTalasRiver,
  NURISLAM_SPAWN_POS,
  RESPRAY_COLORS,
  SIDEJOB_DESTINATIONS,
  TALAS_RIVER_HALF_WIDTH,
  TARAZ_COLLECTIBLES,
  TARAZ_MISSIONS,
  TARAZ_PAYNSPRAYS,
  TARAZ_PICKUPS,
  TARAZ_STREET_RACE_CHECKPOINTS,
  TARAZ_STREET_RACE_START,
  TARAZ_STUNT_RAMPS,
  TRAFFIC_LOOP_WAYPOINTS,
  VEHICLE_SPECS,
  WORLD_PLAY_BOUNDS,
  worldToLatLng,
} from './tarazMapData';
import {
  createInitialNpcs,
  getNearbyInteractPrompt,
  getNearbySquadPrompt,
  interactWithNearestNpcOrVenue,
  stepNpcs,
  toggleSquadRecruit,
} from './tarazNpcs';
import type {
  AABB,
  ActiveMissionState,
  ActiveNpcDialogue,
  CityPickupState,
  GameOutcome,
  GamePhase,
  HudSnapshot,
  InputState,
  NpcState,
  PlayerFootState,
  PlayerStats,
  SideJobState,
  SimEvent,
  VehicleArchetypeId,
  VehicleState,
} from './types';

export interface WorldSimState {
  street: Street;
  combat: ReturnType<typeof combatState>;
  phase: GamePhase;
  outcome: GameOutcome;
  elapsedTime: number;
  timeOfDayHours: number; // 0..24
  introElapsed: number;
  hitstopTimer: number;
  cameraTrauma: number;
  cashKzt: number;
  score: number;
  stats: PlayerStats;
  stuntsLanded: number;
  sideJobsCompleted: number;
  completedMissionIds: string[];
  activeMission: ActiveMissionState | null;
  /** Beacon the player is still standing in after cancelling or finishing. */
  beaconLock: string | null;
  sideJob: SideJobState | null;
  collectedIds: string[];
  pickups: CityPickupState[];
  customWaypoint: { label: string; x: number; z: number } | null;
  wantedLevel: number; // 0..6
  wantedHeat: number; // 0..130
  wantedDecayCooldown: number;
  radioStationName: string;
  radioBannerTimer: number;
  resprayIndex: number;
  resprayCooldown: number;
  respawnBanner: {
    kind: 'busted' | 'wasted';
    subtitle: string;
    remainingSec: number;
  } | null;
  stuntBanner: {
    title: string;
    note?: string;
    rewardKzt: number;
    remainingSec: number;
  } | null;
  vehicles: VehicleState[];
  /** Parts that have come off vehicles and lie or fly around. */
  loose: Loose[];
  npcs: NpcState[];
  activeDialogue: ActiveNpcDialogue | null;
  player: PlayerFootState;
  aabbs: AABB[];
  toastText: string | null;
  toastTimer: number;
  pursuit: ReturnType<typeof pursuitState>;
  events: SimEvent[];
}

// A long bus needs contact along the chassis, including both overhangs.
const busRadius = 1.39;
const spine = VEHICLE_SPECS.city_bus.length * 0.5 - busRadius;
// Cars use the same capsule as the bus: a circle sized to the width, swept from
// bumper to bumper. A single circle let the hood sink 85 cm into every wall.
const carRadius = (v: VehicleState) => vehicleSpec(v).width * 0.5 + 0.06;
const carSpine = (v: VehicleState) => Math.max(0, vehicleSpec(v).length * 0.5 - carRadius(v));
/** The capsule as it is now: ends of the spine, radius, and how far it lies left of the middle. */
interface Hull {
  rear: number;
  front: number;
  radius: number;
  side: number;
}
function hullShape(v: VehicleState, out: Hull, block = false): Hull {
  const bus = v.specId === 'city_bus';
  out.radius = block ? 1.13 : bus ? busRadius : carRadius(v);
  out.front = block ? vehicleSpec(v).length / 2 - 1 : bus ? spine : carSpine(v);
  out.rear = -out.front;
  out.side = 0;
  const o = v.damage?.outline;
  if (o) {
    // A crushed body is shorter and narrower than a new one.
    const thin = Math.min(out.radius * 0.35, (o.left + o.right) / 2);
    out.radius -= thin;
    out.side = (o.right - o.left) / 2;
    out.front = Math.max(0, out.front + thin - o.front);
    out.rear = Math.min(0, out.rear - thin + o.rear);
  }
  return out;
}
const hullA: Hull = { rear: 0, front: 0, radius: 0, side: 0 },
  hullB: Hull = { ...hullA },
  spotA = { x: 0, z: 0 },
  spotB = { x: 0, z: 0 };
function nearestBody(v: VehicleState, h: Hull, px: number, pz: number, out: { x: number; z: number }) {
  const s = Math.sin(v.yaw),
    c = Math.cos(v.yaw),
    x = v.x + h.side * c,
    z = v.z - h.side * s,
    offset = clamp((px - x) * s + (pz - z) * c, h.rear, h.front);
  out.x = x + offset * s;
  out.z = z + offset * c;
  return out;
}
// The HUD and F must agree. A nearby parked car behind glass or a wall
// cannot be entered and must not steal a punch input.
function accessibleCar(sim: WorldSimState) {
  let best: VehicleState | null = null;
  let range = 4.8;
  for (const v of sim.vehicles) {
    if (v.hp <= 0 || v.aiRole === 'target') continue;
    const point = nearestBody(v, hullShape(v, hullA, !!v.patrol?.block), sim.player.x, sim.player.z, spotA);
    const d = Math.hypot(point.x - sim.player.x, point.z - sim.player.z);
    if (d < range && clearReach(sim, sim.player, point, 0.1, v.id)) {
      best = v;
      range = d;
    }
  }
  return best;
}
export function createVehicle(
  id: string,
  specId: VehicleArchetypeId,
  x: number,
  z: number,
  yaw: number,
  aiRole: VehicleState['aiRole'] = 'none',
  occupiedByPlayer = false
): VehicleState {
  const spec = VEHICLE_SPECS[specId];
  return {
    id,
    specId,
    x,
    y: 0,
    z,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw,
    angularVel: 0,
    steerAngle: 0,
    wheelSpin: 0,
    rollAngle: 0,
    pitchAngle: 0,
    hp: spec.maxHp,
    maxHp: spec.maxHp,
    nitro: 100,
    customColor: null,
    airTime: 0,
    hydraulicBounce: 0,
    isDrifting: false,
    driftIntensity: 0,
    braking: false,
    throttle: 0,
    occupiedByPlayer,
    aiRole,
    aiWaypointIdx: 0,
    aiSpeedTarget: 13,
    flashTimer: 0,
  };
}

// Kerb spots for the bikes, worked out once from the finished map.
let stands: { id: string; spec: VehicleArchetypeId; x: number; z: number; yaw: number }[] | undefined;
function bikeStands() {
  return (stands ??= (
    [
      ['bike_vokzal', 'steppe_bike', 60, 440],
      ['bike_square', 'steppe_bike', -120, -1180],
      ['bike_student', 'steppe_bike', -590, -1370],
      ['bmx_vokzal', 'city_bmx', 40, 470],
      ['bmx_park', 'city_bmx', -300, -1100],
      ['bmx_mart', 'city_bmx', 470, -1180],
    ] as const
  ).map(([id, spec, x, z]) => {
    const k = kerb(x, z, 1.9, 1.5);
    return { id, spec, x: k.x, z: k.z, yaw: k.yaw + Math.PI / 2 };
  }));
}
/** A cheat drops the car on the street next to Nurislam. */
function deliverCar(sim: WorldSimState, spec: VehicleArchetypeId): void {
  const ahead = {
    x: sim.player.x + Math.sin(sim.player.yaw) * 7,
    z: sim.player.z + Math.cos(sim.player.yaw) * 7,
  };
  const { point, road } = streetAccess(ahead);
  const near = Math.hypot(point.x - sim.player.x, point.z - sim.player.z) < 40;
  const at = near ? point : ahead;
  const v = createVehicle(
    'gift_' + Math.round(sim.elapsedTime * 1000),
    spec,
    at.x,
    at.z,
    Math.atan2(road.x2 - road.x1, road.z2 - road.z1)
  );
  sim.vehicles = sim.vehicles.filter((o) => o.occupiedByPlayer || Math.hypot(o.x - v.x, o.z - v.z) > 4);
  sim.vehicles.push(v);
}

export function createInitialSimState(startPhase: GamePhase = 'title', aabbs?: AABB[]): WorldSimState {
  const startInCar = startPhase === 'playing';
  const vehicles: VehicleState[] = [
    // Nurislam's starting sedan parked cleanly along the station curb of Baluan Sholak Ave facing ENE
    createVehicle('player_sedan', 'silk_sedan', -15.6, 496.3, 1.98, 'none', startInCar),
    // Parked / Street vehicles neatly along curb lanes ready to commandeer near roads
    createVehicle('parked_vokzal_bus', 'city_bus', -43.5, 512.6, 1.8676),
    createVehicle('parked_vokzal_taxi', 'taraz_taxi', -3, 477, 1.979, 'none', false),
    createVehicle('parked_hatch', 'hatch_sport', -65, 498, 0.098, 'none', false),
    createVehicle('parked_gt', 'tolebi_gt', 123, -1158, -1.736, 'none', false),
    createVehicle('parked_suv', 'steppe_suv', -74, -1229, 1.418, 'none', false),
    createVehicle('parked_marshrutka', 'marshrutka_van', -443, -1228, 2.912, 'none', false),
    createVehicle('parked_ambulance', 'taraz_ambulance', 129, -1716, -2.581, 'none', false),
    createVehicle('parked_racer', 'silk_racer', -28, -1200, -2.356, 'none', false),
    createVehicle('parked_bazaar_taxi', 'taraz_taxi', 709, -933, 3.108, 'none', false),
    createVehicle('parked_delivery', 'bazaar_delivery', 224, 196, 0.415, 'none', false),
    createVehicle('parked_pickup', 'steppe_pickup', 1649, 81, -0.707, 'none', false),
    createVehicle('parked_sedan_east', 'silk_sedan', 1680.85, -2140.61, -0.703, 'none', false),
    createVehicle('parked_mamyr_suv', 'steppe_suv', 1078, -529, -1.888, 'none', false),
    createVehicle('parked_vokzal_east_van', 'marshrutka_van', 26, 464, 1.979, 'none', false),
    createVehicle('parked_baryskhan_racer', 'silk_racer', 1666, -2123, -0.703, 'none', false),
    ...bikeStands().map((b) => createVehicle(b.id, b.spec, b.x, b.z, b.yaw)),
  ];
  const trafficTypes: VehicleArchetypeId[] = [
    'taraz_taxi',
    'silk_sedan',
    'steppe_suv',
    'patrol_cruiser',
    'city_bus',
    'hatch_sport',
    'marshrutka_van',
    'steppe_pickup',
    'bazaar_delivery',
  ];
  trafficTypes.forEach((type, i) => {
    const idx = Math.floor(((i + 0.5) * TRAFFIC_LOOP_WAYPOINTS.length) / trafficTypes.length);
    const a = TRAFFIC_LOOP_WAYPOINTS[idx],
      b = TRAFFIC_LOOP_WAYPOINTS[idx + 1];
    const v = createVehicle(
      'traffic_' + (i + 1),
      type,
      a.x,
      a.z,
      Math.atan2(b.x - a.x, b.z - a.z),
      'traffic',
      false
    );
    v.aiWaypointIdx = idx + 1;
    v.aiSpeedTarget = 12 + (i % 3) * 2.5;
    vehicles.push(v);
  });

  return {
    street: streetState({ hurt: applyDamageToPlayer, lieLow: standDown, spawnCar: deliverCar }, vehicles),
    phase: startPhase,
    combat: combatState(),
    outcome: 'none',
    elapsedTime: 0,
    timeOfDayHours: 16.7,
    introElapsed: 0,
    hitstopTimer: 0,
    cameraTrauma: 0,
    cashKzt: 25000,
    score: 0,
    stats: { respect: 15, stamina: 35, muscle: 25 },
    stuntsLanded: 0,
    sideJobsCompleted: 0,
    completedMissionIds: [],
    activeMission: null,
    beaconLock: null,
    sideJob: null,
    collectedIds: [],
    pickups: TARAZ_PICKUPS.map((p) => ({ id: p.id, kind: p.kind, cooldown: 0 })),
    customWaypoint: null,
    wantedLevel: 0,
    wantedHeat: 0,
    wantedDecayCooldown: 0,
    radioStationName: 'Radio off',
    radioBannerTimer: 0,
    resprayIndex: 0,
    resprayCooldown: 0,
    respawnBanner: null,
    stuntBanner: null,
    vehicles,
    loose: [],
    npcs: createInitialNpcs(),
    activeDialogue: null,
    player: {
      x: startInCar ? vehicles[0].x : NURISLAM_SPAWN_POS.x,
      y: 0,
      z: startInCar ? vehicles[0].z : NURISLAM_SPAWN_POS.z,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: startInCar ? 1.98 : NURISLAM_SPAWN_POS.yaw,
      hp: 118,
      maxHp: 118,
      armor: 50,
      maxArmor: 100,
      walkCycle: 0,
      isGrounded: true,
      isSitting: false,
      isSprinting: false,
      sitBenchLabel: null,
      greetTimer: 0,
      inVehicleId: startInCar ? 'player_sedan' : null,
    },
    aabbs: aabbs ?? buildCollisionAABBs(),
    toastText: null,
    toastTimer: 0,
    pursuit: pursuitState(),
    events: [],
  };
}

// The final tracking shot and Skip use exactly the same arrival pose.
function stageArrival(sim: WorldSimState): void {
  sim.player.inVehicleId = null;
  sim.player.x = ARRIVAL_POS.x;
  sim.player.y = 0;
  sim.player.z = ARRIVAL_POS.z;
  sim.player.yaw = NURISLAM_SPAWN_POS.yaw;
  sim.player.vx = 0;
  sim.player.vy = 0;
  sim.player.vz = 0;
  sim.player.isGrounded = true;
  sim.player.isSitting = false;
  sim.player.isSprinting = false;
  sim.player.sitBenchLabel = null;
  sim.player.greetTimer = 1.2;

  const dimash = sim.npcs.find((n) => n.id === 'npc_dimash');
  if (dimash) {
    Object.assign(dimash, stationPoint(1.16, -7.65));
    dimash.yaw = Math.atan2(sim.player.x - dimash.x, sim.player.z - dimash.z);
    dimash.pauseTimer = 1.8;
    dimash.greetPauseTimer = 1.4;
  }
  const damir = sim.npcs.find((n) => n.id === 'npc_damir');
  if (damir) {
    Object.assign(damir, stationPoint(3.1, -12.6));
    damir.yaw = Math.atan2(sim.player.x - damir.x, sim.player.z - damir.z);
    damir.greetPauseTimer = 2.2;
  }

  sim.toastText = 'Platform 1 · Walk through the hall for the station square';
  sim.toastTimer = 4;
}

export function finishIntro(sim: WorldSimState) {
  stageArrival(sim);
  sim.introElapsed = INTRO_LENGTH;
  sim.phase = 'playing';
}

export function stepIntroCutscene(sim: WorldSimState, dt: number) {
  if (sim.phase !== 'intro') return false;
  const previous = sim.introElapsed;
  sim.introElapsed += Math.max(0, dt);
  if (sim.introElapsed >= INTRO_LENGTH) {
    finishIntro(sim);
    return true;
  }
  if (previous < ARRIVAL_START && sim.introElapsed >= ARRIVAL_START) stageArrival(sim);
  return false;
}

export function getPlayerVehicle(sim: WorldSimState): VehicleState | null {
  if (!sim.player.inVehicleId) return null;
  return sim.vehicles.find((v) => v.id === sim.player.inVehicleId) ?? null;
}

export function startMission(sim: WorldSimState, missionId: string): boolean {
  const def = TARAZ_MISSIONS.find((m) => m.id === missionId);
  if (!def) return false;

  // Clean up any previous mission target vehicle
  sim.vehicles = sim.vehicles.filter((v) => v.aiRole !== 'target');

  let targetVehicleId: string | null = null;
  if (def.type === 'interceptor') {
    const rogue = createVehicle(
      'mission_target_gt',
      'tolebi_gt',
      TRAFFIC_LOOP_WAYPOINTS[26].x,
      TRAFFIC_LOOP_WAYPOINTS[26].z,
      2.4,
      'target',
      false
    );
    const next = TRAFFIC_LOOP_WAYPOINTS[27];
    rogue.yaw = Math.atan2(next.x - rogue.x, next.z - rogue.z);
    rogue.aiWaypointIdx = 27;
    rogue.aiSpeedTarget = 22;
    rogue.maxHp = 100;
    rogue.hp = 100;
    sim.vehicles.push(rogue);
    targetVehicleId = rogue.id;
  }

  sim.activeMission = {
    missionId: def.id,
    checkpointIndex: 0,
    collectedCount: 0,
    totalCount: def.checkpoints.length,
    timeRemaining: def.timeLimitSec,
    targetVehicleId,
    targetHits: 0,
    targetHitsRequired: 3,
  };
  sim.toastText = `MISSION STARTED: ${def.title}`;
  sim.toastTimer = 4;
  return true;
}

export function abandonMission(sim: WorldSimState): void {
  // Leave the ring before it can start the same contract again.
  sim.beaconLock = sim.activeMission?.missionId ?? null;
  sim.activeMission = null;
  sim.vehicles = sim.vehicles.filter((v) => v.aiRole !== 'target');
  sim.toastText = 'Mission cancelled.';
  sim.toastTimer = 2.5;
}

export function addWantedHeat(sim: WorldSimState, amount: number): void {
  const prevLevel = sim.wantedLevel;
  if (amount <= 0 || sim.street.cheats.neverWanted) return;
  const chase = sim.pursuit;
  if (chase.probation > 0) {
    sim.wantedHeat = Math.max(sim.wantedHeat, chase.suspendedHeat);
    chase.probation = chase.suspendedHeat = 0;
  }
  sim.wantedHeat = Math.min(MAX_HEAT, sim.wantedHeat + amount);
  chase.reported = true;
  sim.wantedDecayCooldown = 8;
  sim.wantedLevel = wantedStars(sim.wantedHeat);
  reportPosition(sim);
  if (sim.wantedLevel > prevLevel) {
    sim.events.push({
      type: 'wanted_up',
      x: sim.player.x,
      z: sim.player.z,
      intensity: sim.wantedLevel,
    });
    sim.toastText =
      sim.wantedLevel === 1
        ? 'Keep moving to avoid arrest'
        : sim.wantedLevel === 2
          ? 'Armed officers · Watch for the aim warning'
          : responseNames[sim.wantedLevel] + ' dispatched';
    sim.toastTimer = 3.5;
  }
}

function pickNextSideJobTarget(fromX: number, fromZ: number): { label: string; x: number; z: number } {
  const candidates = SIDEJOB_DESTINATIONS.filter((d) => Math.hypot(d.x - fromX, d.z - fromZ) > 95);
  const pool = candidates.length > 0 ? candidates : SIDEJOB_DESTINATIONS;
  const idx = Math.floor((Math.abs(fromX) + Math.abs(fromZ)) * 13) % pool.length;
  return pool[idx];
}

export function triggerHydraulics(sim: WorldSimState): boolean {
  const car = getPlayerVehicle(sim);
  if (!car || car.y > 0.3) return false;
  car.hydraulicBounce = 0.42;
  car.vy = 2.6;
  car.y = 0.1;
  car.pitchAngle = -0.15;
  car.rollAngle = (Math.sin(sim.elapsedTime * 11) > 0 ? 1 : -1) * 0.08;
  sim.events.push({ type: 'hydraulics', x: car.x, z: car.z, intensity: 1 });
  return true;
}

const SAVE_STORAGE_KEY = 'taraz_explorer_save_v1';

export function saveSafehouseProgress(sim: WorldSimState): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    const payload = {
      cashKzt: sim.cashKzt,
      score: sim.score,
      stats: sim.stats,
      stuntsLanded: sim.stuntsLanded,
      sideJobsCompleted: sim.sideJobsCompleted,
      completedMissionIds: sim.completedMissionIds,
      collectedIds: sim.collectedIds,
      timeOfDayHours: sim.timeOfDayHours,
      armor: sim.player.armor,
      kills: sim.combat.kills,
      x: Math.round(sim.player.x * 10) / 10,
      z: Math.round(sim.player.z * 10) / 10,
      yaw: sim.player.yaw,
      street: saveStreet(sim.street),
    };
    localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

const finite = (n: unknown, min: number, max: number): number | null =>
  typeof n === 'number' && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : null;

export function hasSavedProgress(): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    const data: unknown = JSON.parse(localStorage.getItem(SAVE_STORAGE_KEY) ?? 'null');
    return typeof data === 'object' && data !== null;
  } catch {
    return false;
  }
}

// Return Nurislam to the saved street. Every trip starts beside a car on the curb.
function restorePosition(sim: WorldSimState, x: number, z: number, yaw: number): void {
  const old = getPlayerVehicle(sim);
  if (old) {
    old.occupiedByPlayer = false;
    old.throttle = old.vx = old.vz = 0;
  }
  const p = sim.player;
  p.inVehicleId = null;
  p.x = x;
  p.z = z;
  p.y = p.vx = p.vy = p.vz = 0;
  p.yaw = yaw;
  p.isGrounded = true;
  p.isSitting = false;
  p.sitBenchLabel = null;
  for (let pass = 0; pass < 3; pass++)
    for (const box of collisionIndex(sim.aabbs).at(p.x, p.z)) {
      const r = resolveCircleAABBCollision(p.x, p.z, 0, 0, 0.55, box);
      p.x = r.x;
      p.z = r.z;
    }
  // The city can gain a building where an older save was made. Start on the street then.
  const dot = { minX: p.x, maxX: p.x, minZ: p.z, maxZ: p.z };
  if (
    [...collisionIndex(sim.aabbs).at(p.x, p.z)].some((box) =>
      doAABBsOverlap({ ...box, ...dot, yaw: 0 }, box, 0.3)
    )
  )
    Object.assign(p, streetAccess(p).point);
  if (sim.vehicles.some((v) => v.hp > 0 && Math.hypot(v.x - p.x, v.z - p.z) < 35)) return;
  const sedan = sim.vehicles.find((v) => v.id === 'player_sedan');
  if (!sedan) return;
  const { point, road } = streetAccess(p);
  const along = Math.atan2(road.x2 - road.x1, road.z2 - road.z1);
  const lane = laneOffset(road.width);
  sedan.x = point.x - Math.cos(along) * lane;
  sedan.z = point.z + Math.sin(along) * lane;
  sedan.yaw = along;
  sedan.vx = sedan.vz = 0;
  sedan.hp = sedan.maxHp;
}

export function loadSafehouseProgress(sim: WorldSimState, atSavedSpot = false): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    const raw = localStorage.getItem(SAVE_STORAGE_KEY);
    if (!raw) return false;
    const data = JSON.parse(raw) as Record<string, unknown> | null;
    if (!data || typeof data !== 'object') return false;
    sim.cashKzt = Math.round(finite(data.cashKzt, 0, 1e12) ?? sim.cashKzt);
    sim.score = Math.round(finite(data.score, 0, 1e12) ?? sim.score);
    const stats = data.stats as Partial<PlayerStats> | undefined;
    if (stats)
      sim.stats = {
        respect: finite(stats.respect, 0, 100) ?? sim.stats.respect,
        stamina: finite(stats.stamina, 0, 100) ?? sim.stats.stamina,
        muscle: finite(stats.muscle, 0, 100) ?? sim.stats.muscle,
      };
    sim.stuntsLanded = finite(data.stuntsLanded, 0, 1e9) ?? sim.stuntsLanded;
    sim.sideJobsCompleted = finite(data.sideJobsCompleted, 0, 1e9) ?? sim.sideJobsCompleted;
    sim.combat.kills = finite(data.kills, 0, 1e9) ?? sim.combat.kills;
    const missions = data.completedMissionIds,
      tokens = data.collectedIds;
    if (Array.isArray(missions))
      sim.completedMissionIds = TARAZ_MISSIONS.filter((m) =>
        missions.some((id) => typeof id === 'string' && id.split('_')[0] === m.id.split('_')[0])
      ).map((m) => m.id);
    if (Array.isArray(tokens))
      sim.collectedIds = TARAZ_COLLECTIBLES.filter((c) => tokens.includes(c.id)).map((c) => c.id);
    sim.timeOfDayHours = finite(data.timeOfDayHours, 0, 23.99) ?? sim.timeOfDayHours;
    sim.player.armor = finite(data.armor, 0, sim.player.maxArmor) ?? sim.player.armor;
    sim.player.maxHp = 100 + Math.round(sim.stats.stamina * 0.5);
    sim.player.hp = sim.player.maxHp;
    loadStreet(sim, data.street);
    // A loaded game never inherits the contract, race or chase that was running.
    sim.activeMission = null;
    sim.beaconLock = null;
    sim.sideJob = null;
    sim.vehicles = sim.vehicles.filter((v) => v.aiRole !== 'racer' && v.aiRole !== 'target');
    standDown(sim);
    if (atSavedSpot) {
      const x = finite(data.x, WORLD_PLAY_BOUNDS.minX, WORLD_PLAY_BOUNDS.maxX),
        z = finite(data.z, WORLD_PLAY_BOUNDS.minZ, WORLD_PLAY_BOUNDS.maxZ);
      if (x !== null && z !== null && !isPointInTalasRiver(x, z, 0.6))
        restorePosition(sim, x, z, finite(data.yaw, -Math.PI, Math.PI) ?? 0);
      else restorePosition(sim, NURISLAM_SPAWN_POS.x, NURISLAM_SPAWN_POS.z, NURISLAM_SPAWN_POS.yaw);
    }
    sim.toastText = 'Loaded Taraz Safehouse Save!';
    sim.toastTimer = 3.2;
    return true;
  } catch {
    return false;
  }
}

export function applyDamageToPlayer(sim: WorldSimState, amount: number): void {
  if (amount <= 0) return;
  let remaining = amount;
  if (sim.player.armor > 0) {
    const absorbed = Math.min(sim.player.armor, remaining);
    sim.player.armor = Math.max(0, sim.player.armor - absorbed);
    remaining -= absorbed;
  }
  if (remaining > 0) {
    sim.player.hp = Math.max(0, sim.player.hp - remaining);
  }
}

export function toggleSideJob(sim: WorldSimState): boolean {
  if (sim.sideJob) {
    sim.sideJob = null;
    sim.vehicles = sim.vehicles.filter((v) => v.aiRole !== 'racer');
    sim.toastText = 'Vehicle side-job ended.';
    sim.toastTimer = 2.5;
    return true;
  }
  const car = getPlayerVehicle(sim);
  if (!car) return false;

  // Check if at street race start
  if (
    Math.hypot(car.x - TARAZ_STREET_RACE_START.x, car.z - TARAZ_STREET_RACE_START.z) <=
    TARAZ_STREET_RACE_START.radius
  ) {
    sim.vehicles = sim.vehicles.filter((v) => v.aiRole !== 'racer');
    const cp0 = TARAZ_STREET_RACE_CHECKPOINTS[0];
    const yaw = Math.atan2(cp0.x - car.x, cp0.z - car.z);
    const r1 = createVehicle(
      'race_rival_1',
      'tolebi_gt',
      car.x + 2.2 * Math.cos(yaw) + 5 * Math.sin(yaw),
      car.z - 2.2 * Math.sin(yaw) + 5 * Math.cos(yaw),
      yaw,
      'racer',
      false
    );
    r1.aiSpeedTarget = 29;
    r1.aiWaypointIdx = 0;
    const r2 = createVehicle(
      'race_rival_2',
      'hatch_sport',
      car.x - 2.2 * Math.cos(yaw) + 5 * Math.sin(yaw),
      car.z + 2.2 * Math.sin(yaw) + 5 * Math.cos(yaw),
      yaw,
      'racer',
      false
    );
    r2.aiSpeedTarget = 27;
    r2.aiWaypointIdx = 0;
    sim.vehicles.push(r1, r2);

    sim.sideJob = {
      kind: 'race',
      stage: 'checkpoint',
      targetX: cp0.x,
      targetZ: cp0.z,
      targetLabel: cp0.label,
      completedCount: 0,
      totalCheckpoints: TARAZ_STREET_RACE_CHECKPOINTS.length,
      timeRemaining: 240,
      place: 1,
    };
    sim.toastText = `${TARAZ_STREET_RACE_START.label} GO! Hit ${cp0.label} first!`;
    sim.toastTimer = 4.0;
    return true;
  }

  const kind: SideJobState['kind'] | null =
    car.specId === 'taraz_taxi'
      ? 'taxi'
      : car.specId === 'taraz_ambulance'
        ? 'ambulance'
        : car.specId === 'patrol_cruiser'
          ? 'vigilante'
          : null;
  if (!kind) return false;

  const dest = pickNextSideJobTarget(car.x, car.z);
  sim.sideJob = {
    kind,
    stage: kind === 'vigilante' ? 'chase' : 'pickup',
    targetX: dest.x,
    targetZ: dest.z,
    targetLabel: dest.label,
    completedCount: 0,
    timeRemaining: 300,
  };
  sim.toastText =
    kind === 'taxi'
      ? `Taxi Fare started! Pick up passenger at ${dest.label}.`
      : kind === 'ambulance'
        ? `Paramedic Dispatch! Respond to ${dest.label}.`
        : `Vigilante Patrol! Intercept suspect near ${dest.label}.`;
  sim.toastTimer = 4.0;
  return true;
}

export function triggerTarazRespawn(sim: WorldSimState, kind: 'busted' | 'wasted'): void {
  sim.combat = { ...combatState(), style: sim.combat.style, kills: sim.combat.kills };
  sim.activeDialogue = null;
  for (const n of sim.npcs) n.reaction = undefined;
  sim.street.flight.jetpack = sim.street.flight.canopy = false;
  sim.street.contest = null;
  sim.street.market.menu = null;
  sim.street.crew.war = null;
  sim.street.arms.rockets = [];
  sim.npcs = sim.npcs.filter((n) => !n.gang);
  const fee = Math.min(2500, Math.round(sim.cashKzt * 0.1));
  sim.cashKzt = Math.max(0, sim.cashKzt - fee);
  standDown(sim);
  sim.vehicles = sim.vehicles.filter((v) => v.aiRole !== 'racer' && v.aiRole !== 'target');
  sim.activeMission = null;
  sim.sideJob = null;

  // Release player cleanly outside clinic or by the street
  const car = getPlayerVehicle(sim);
  if (car) {
    car.occupiedByPlayer = false;
    car.vx = 0;
    car.vz = 0;
    car.vy = 0;
    car.y = 0;
    if (!car.wreck) {
      car.hp = car.maxHp;
      car.burn = undefined;
    }
    car.nitro = 100;
  }

  sim.player.inVehicleId = null;
  sim.player.x = kind === 'busted' ? -34 : 130;
  sim.player.y = 0;
  sim.player.z = kind === 'busted' ? 510 : -1735;
  sim.player.vx = 0;
  sim.player.vy = 0;
  sim.player.vz = 0;
  sim.player.yaw = 0;
  sim.player.hp = sim.player.maxHp;
  sim.player.isGrounded = true;
  sim.player.shoveX = sim.player.shoveZ = 0;
  sim.player.boarding = sim.player.tumble = undefined;
  sim.player.footing = undefined;
  sim.player.isSitting = false;
  sim.player.sitBenchLabel = null;

  sim.respawnBanner = {
    kind,
    subtitle:
      kind === 'busted'
        ? `Released on Taraz Politsiya bail (-₸ ${fee.toLocaleString()})`
        : `Treated at Taraz City Clinic (-₸ ${fee.toLocaleString()})`,
    remainingSec: 2.8,
  };
  sim.events.push({
    type: kind,
    x: sim.player.x,
    z: sim.player.z,
    intensity: 1,
  });
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function normalizeAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

export function stepVehicleKinematics(
  v: VehicleState,
  throttleInput: number, // -1..1
  steerInput: number, // -1..1 (-1 left, +1 right)
  handbrake: boolean,
  dt: number,
  nitroBoost = false
): void {
  const spec = vehicleSpec(v);
  // What earlier crashes have left of engine, steering and tyres. A sound car loses nothing here.
  const hurt = handicapOf(v);
  const power = (1 + (v.tune?.engine ?? 0) * 0.11) * hurt.power;
  if (v.damage) {
    if (v.damage.dead) {
      // It still rolls, and the brakes still work.
      nitroBoost = false;
      const rolling = v.vx * Math.sin(v.yaw) + v.vz * Math.cos(v.yaw);
      if (throttleInput > 0 ? rolling > -1 : rolling < 1) throttleInput = 0;
    }
    steerInput = clamp(steerInput * hurt.steer + hurt.pull * Math.min(1, Math.hypot(v.vx, v.vz) / 9), -1, 1);
  }

  // Forward unit vector in XZ plane: yaw=0 -> (0, 1), yaw=PI/2 -> (1, 0)
  const fx = Math.sin(v.yaw);
  const fz = Math.cos(v.yaw);
  // Right-hand lateral unit vector
  const rx = Math.cos(v.yaw);
  const rz = -Math.sin(v.yaw);

  let forwardSpeed = v.vx * fx + v.vz * fz;
  let lateralSpeed = v.vx * rx + v.vz * rz;

  // Steering smoothing
  const targetSteer = steerInput * 0.62;
  v.steerAngle += (targetSteer - v.steerAngle) * Math.min(1, dt * 11);

  const absForward = Math.abs(forwardSpeed);
  v.throttle = throttleInput;
  v.braking =
    handbrake || (throttleInput < -0.1 && forwardSpeed > 1.5) || (throttleInput > 0.1 && forwardSpeed < -1.5);

  const isBoosting =
    nitroBoost && v.specId !== 'city_bmx' && v.nitro > 0.5 && throttleInput > 0.1 && !handbrake;
  v.boosting = isBoosting;
  if (isBoosting) {
    v.nitro = Math.max(0, v.nitro - dt * (v.tune?.nitro ? 13 : 26));
  } else {
    v.nitro = Math.min(100, v.nitro + dt * 4.5);
  }

  // Longitudinal engine / brake forces
  const effectiveMaxSpeed = spec.maxSpeed * (isBoosting ? 1.24 : 1) * (1 + ((v.tune?.engine ?? 0) * 0.11) * 0.55) * hurt.top;
  let longAccel = 0;
  if (handbrake) {
    // Handbrake locks rear wheels moderately while allowing drift rotation
    longAccel = -Math.sign(forwardSpeed) * spec.brakeForce * 0.55;
    if (absForward < 0.8) forwardSpeed = 0;
  } else if (throttleInput > 0.05) {
    if (forwardSpeed < -1.0) {
      longAccel = spec.brakeForce;
    } else {
      const speedRatio = clamp(forwardSpeed / effectiveMaxSpeed, 0, 1);
      // Realistic torque taper near top speed + Nitro thrust boost
      const boostMul = isBoosting ? 1.58 : 1.0;
      longAccel = spec.accelForce * power * boostMul * (1 - speedRatio * 0.68) * throttleInput;
    }
  } else if (throttleInput < -0.05) {
    if (forwardSpeed > 1.0) {
      longAccel = -spec.brakeForce;
    } else {
      const revRatio = clamp(-forwardSpeed / spec.reverseSpeed, 0, 1);
      longAccel = spec.accelForce * 0.65 * (1 - revRatio * 0.75) * throttleInput;
    }
  } else {
    // Engine braking + rolling resistance
    longAccel = -forwardSpeed * 1.15;
  }

  // Quadratic aerodynamic drag
  const aeroDrag = -0.0085 * forwardSpeed * absForward;
  forwardSpeed += (longAccel + aeroDrag) * dt;
  // A flat tyre or a wheel that drags along slows the car down.
  if (hurt.drag) forwardSpeed -= clamp(forwardSpeed, -hurt.drag * dt, hurt.drag * dt);
  forwardSpeed = clamp(forwardSpeed, -spec.reverseSpeed, effectiveMaxSpeed);

  // Speed-sensitive steering authority + handbrake oversteer boost
  const speedSteerFactor = clamp(absForward / 5.5, 0, 1) * (1 - clamp(absForward / 55, 0, 0.35));
  const reverseSign = forwardSpeed >= -0.2 ? 1 : -1;
  const handbrakeYawBoost = handbrake && absForward > 6 ? 1.38 : 1.0;

  // Note: steerInput = -1 means Left (+yaw in right-handed Y-up when +Z is forward), +1 means Right (-yaw)
  const targetYawRate = -steerInput * spec.turnRate * speedSteerFactor * reverseSign * handbrakeYawBoost;
  v.angularVel += (targetYawRate - v.angularVel) * Math.min(1, dt * 10);
  v.yaw = normalizeAngle(v.yaw + v.angularVel * dt);

  // Lateral tire friction (grip vs drift slip)
  const isSliding = handbrake || Math.abs(lateralSpeed) > 4.2;
  const activeGrip = handbrake ? spec.driftGrip * 0.75 : isSliding ? spec.driftGrip : spec.grip;
  lateralSpeed *= Math.exp(-activeGrip * (v.gripScale ?? 1) ** 2 * hurt.grip * dt);

  const absLat = Math.abs(lateralSpeed);
  v.isDrifting = absForward > 7.5 && (handbrake || absLat > 3.6);
  v.driftIntensity = v.isDrifting ? clamp((absLat - 2.0) / 9.0, 0.15, 1) : 0;

  // Recompute world velocity from updated heading
  const nfx = Math.sin(v.yaw);
  const nfz = Math.cos(v.yaw);
  const nrx = Math.cos(v.yaw);
  const nrz = -Math.sin(v.yaw);

  v.vx = nfx * forwardSpeed + nrx * lateralSpeed;
  v.vz = nfz * forwardSpeed + nrz * lateralSpeed;

  v.x += v.vx * dt;
  v.z += v.vz * dt;
  v.wheelSpin += (forwardSpeed * dt) / wheelRadius(v.specId);

  // Weight transfer: pitch on braking/accel, body roll on cornering
  // Bikes lean into the corner, and lift the front wheel under full power.
  const wheelie = spec.twoWheels && nitroBoost && throttleInput > 0.1 && forwardSpeed > 7;
  const targetPitch = wheelie ? -0.52 : clamp(-longAccel * 0.0022, -0.065, 0.065);
  const targetRoll = spec.twoWheels
    ? clamp(-v.angularVel * Math.min(1, absForward / 9) * 0.3, -0.62, 0.62)
    : clamp(-lateralSpeed * 0.014, -0.11, 0.11);
  v.pitchAngle += (targetPitch - v.pitchAngle) * Math.min(1, dt * 9);
  v.rollAngle += (targetRoll - v.rollAngle) * Math.min(1, dt * 9);

  if (v.flashTimer > 0) {
    v.flashTimer = Math.max(0, v.flashTimer - dt);
  }
}

export function resolveCircleAABBCollision(
  x: number,
  z: number,
  vx: number,
  vz: number,
  radius: number,
  aabb: AABB
): { x: number; z: number; vx: number; vz: number; hitSpeed: number } {
  const yaw = aabb.yaw ?? 0;
  const cx = (aabb.minX + aabb.maxX) * 0.5;
  const cz = (aabb.minZ + aabb.maxZ) * 0.5;
  const hx = (aabb.maxX - aabb.minX) * 0.5;
  const hz = (aabb.maxZ - aabb.minZ) * 0.5;

  const cos = yaw !== 0 ? Math.cos(yaw) : 1;
  const sin = yaw !== 0 ? Math.sin(yaw) : 0;

  const relX = x - cx;
  const relZ = z - cz;
  const lx = yaw !== 0 ? relX * cos - relZ * sin : relX;
  const lz = yaw !== 0 ? relX * sin + relZ * cos : relZ;

  const closestX = clamp(lx, -hx, hx);
  const closestZ = clamp(lz, -hz, hz);
  const dx = lx - closestX;
  const dz = lz - closestZ;
  const distSq = dx * dx + dz * dz;

  if (distSq >= radius * radius) {
    return { x, z, vx, vz, hitSpeed: 0 };
  }

  let lnx = 0;
  let lnz = 0;
  let overlap = 0;

  if (distSq > 1e-6) {
    const dist = Math.sqrt(distSq);
    lnx = dx / dist;
    lnz = dz / dist;
    overlap = radius - dist;
  } else {
    // Center inside OBB: push out nearest edge
    const leftPen = Math.abs(lx + hx);
    const rightPen = Math.abs(hx - lx);
    const topPen = Math.abs(lz + hz);
    const botPen = Math.abs(hz - lz);
    const minPen = Math.min(leftPen, rightPen, topPen, botPen);
    if (minPen === leftPen) {
      lnx = -1;
      overlap = leftPen + radius;
    } else if (minPen === rightPen) {
      lnx = 1;
      overlap = rightPen + radius;
    } else if (minPen === topPen) {
      lnz = -1;
      overlap = topPen + radius;
    } else {
      lnz = 1;
      overlap = botPen + radius;
    }
  }

  const nx = yaw !== 0 ? lnx * cos + lnz * sin : lnx;
  const nz = yaw !== 0 ? -lnx * sin + lnz * cos : lnz;

  const outX = x + nx * overlap;
  const outZ = z + nz * overlap;
  const vn = vx * nx + vz * nz;
  if (vn < 0) {
    const restitution = 0.28;
    const outVx = vx - (1 + restitution) * vn * nx;
    const outVz = vz - (1 + restitution) * vn * nz;
    return { x: outX, z: outZ, vx: outVx, vz: outVz, hitSpeed: -vn };
  }
  return { x: outX, z: outZ, vx, vz, hitSpeed: 0 };
}

function resolveRiverCollision(
  x: number,
  z: number,
  vx: number,
  vz: number,
  margin: number
): { x: number; z: number; vx: number; vz: number; hitSpeed: number } | null {
  if (!isPointInTalasRiver(x, z, margin)) return null;
  const cx = getTalasRiverCenterX(z);
  const nx = x < cx ? -1 : 1;
  const outX = cx + nx * (TALAS_RIVER_HALF_WIDTH + margin);
  const vn = vx * nx;
  if (vn < 0) {
    return { x: outX, z, vx: vx - 1.28 * vn * nx, vz: vz * 0.85, hitSpeed: -vn };
  }
  return { x: outX, z, vx, vz, hitSpeed: 0 };
}

function stepAiInputs(
  v: VehicleState,
  sim: WorldSimState,
  dt: number
): { throttle: number; steer: number; handbrake: boolean } {
  let desiredSpeed = v.aiSpeedTarget;
  const route = v.aiRole === 'racer' ? TARAZ_STREET_RACE_CHECKPOINTS : TRAFFIC_LOOP_WAYPOINTS;
  let idx = v.aiWaypointIdx % route.length;
  // Pass the junction before turning. The old 18-unit trigger skipped
  // short links, sending traffic through the inside of city blocks.
  for (let i = 0; i < route.length; i++) {
    const next = route[idx],
      prev = route[(idx + route.length - 1) % route.length];
    const dx = next.x - v.x,
      dz = next.z - v.z;
    if (Math.hypot(dx, dz) > 3.1 && dx * (next.x - prev.x) + dz * (next.z - prev.z) > 0) break;
    idx = (idx + 1) % route.length;
    if (idx === 0 && v.aiRole === 'racer') v.raceDone = true;
  }
  v.aiWaypointIdx = idx;
  // Cross the line, then roll to a stop instead of starting another lap.
  if (v.raceDone) return { throttle: Math.hypot(v.vx, v.vz) > 2 ? -0.5 : 0, steer: 0, handbrake: false };
  const next = route[idx],
    prev = route[(idx + route.length - 1) % route.length];
  const dx = next.x - prev.x,
    dz = next.z - prev.z;
  const len = Math.hypot(dx, dz);
  const remaining = clamp(((next.x - v.x) * dx + (next.z - v.z) * dz) / len, 0, len);
  const behind = Math.max(0, remaining - 6);
  // Civilian drivers keep to the right-hand lane.
  const lane = v.aiRole === 'traffic' ? ((v.driver?.pass ?? 0) > 0 ? -1.2 : 1.35) : 0;
  const targetX = next.x - (behind * dx) / len - (dz / len) * lane;
  const targetZ = next.z - (behind * dz) / len + (dx / len) * lane;
  // Brake in advance, looking past short segments for the next bend.
  let distance = remaining,
    angle = Math.atan2(dx, dz);
  for (let k = 0; k < 6 && distance < 42; k++) {
    const a = route[(idx + k) % route.length],
      b = route[(idx + k + 1) % route.length];
    const heading = Math.atan2(b.x - a.x, b.z - a.z);
    const turn = Math.abs(normalizeAngle(heading - angle));
    const cornerSpeed = Math.max(4, 6 / (turn + 0.03));
    desiredSpeed = Math.min(desiredSpeed, Math.sqrt(cornerSpeed ** 2 + 20 * Math.max(0, distance - 5)));
    distance += Math.hypot(b.x - a.x, b.z - a.z);
    angle = heading;
  }

  const desiredYaw = Math.atan2(targetX - v.x, targetZ - v.z);
  const yawDiff = normalizeAngle(desiredYaw - v.yaw);
  // Note: steer = -1 turns +yaw (left), steer = +1 turns -yaw (right)
  const steer = clamp(-yawDiff * 2.6, -1, 1);
  const currentSpeed = Math.hypot(v.vx, v.vz);
  if (v.aiRole === 'traffic') {
    desiredSpeed = yieldToTraffic(sim, v, desiredSpeed, dt);
    if (desiredSpeed < 0.4)
      return { throttle: currentSpeed > 1.05 ? -0.7 : 0, steer, handbrake: currentSpeed < 1.2 };
    if (currentSpeed > desiredSpeed + 2.5) return { throttle: -0.7, steer, handbrake: false };
  }
  const cornerSlowdown = Math.abs(yawDiff) > 0.7 ? Math.min(1, 4 / desiredSpeed) : 1.0;
  const throttle = currentSpeed < desiredSpeed * cornerSlowdown ? 0.78 : -0.1;

  return { throttle, steer, handbrake: false };
}

/** The stone bank of the Talas, as high as a bumper. */
const BANK = { height: 0.75 };
/** Middle of the express at this moment, and a count that lets the drivers take turns. */
const train = { x: Infinity, z: 0, yaw: 0 };
let steps = 0;
/** Nobody drives it, nobody is at its door, and the train is somewhere else. */
const parked = (sim: WorldSimState, v: VehicleState) =>
  !v.occupiedByPlayer &&
  v.burn === undefined &&
  v.flashTimer <= 0 &&
  (v.aiRole === 'none' || v.hp <= 0) &&
  v.hydraulicBounce <= 0 &&
  !heldByPlayer(sim, v) &&
  (Math.abs(v.x - train.x) > 75 || Math.abs(v.z - train.z) > 75);
const still = (v: VehicleState) =>
  Math.abs(v.vx) + Math.abs(v.vz) < 0.02 &&
  !v.vy &&
  !v.y &&
  Math.abs(v.angularVel) + Math.abs(v.steerAngle) + Math.abs(v.rollAngle) + Math.abs(v.pitchAngle) < 0.004 &&
  (v.nitro ?? 100) >= 100;
/** What the player notices of a collision with something that stands still: health, a jolt, a sound. */
function bump(sim: WorldSimState, v: VehicleState, hitSpeed: number) {
  if (!v.occupiedByPlayer || hitSpeed <= 4.5) return;
  const dmg = Math.round((hitSpeed - 4.0) * 1.4);
  if (dmg <= 0) return;
  v.hp = Math.max(0, v.hp - dmg);
  sim.cameraTrauma = Math.min(1, sim.cameraTrauma + clamp(hitSpeed / 26, 0.2, 0.7));
  if (hitSpeed > 12) {
    sim.hitstopTimer = 0.04;
    sim.events.push({ type: 'collision_heavy', x: v.x, z: v.z, intensity: hitSpeed });
  } else sim.events.push({ type: 'collision_light', x: v.x, z: v.z, intensity: hitSpeed });
}
/** Two vehicles at different heights. Returns true when they do not touch at their sides. */
function overhead(sim: WorldSimState, a: VehicleState, b: VehicleState) {
  const [upper, lower] = a.y > b.y ? [a, b] : [b, a],
    roof = lower.y + vehicleSpec(lower).height;
  if (upper.y > roof + 0.05) return true;
  if (upper.y < roof - 0.55 || upper.vy > 0.5) return false;
  const d = fromCar(lower, upper),
    s = vehicleSpec(lower);
  if (Math.abs(d.x) > s.width * 0.75 || Math.abs(d.z) > s.length * 0.62) return true;
  const fall = lower.vy - upper.vy;
  if (fall > 1) roofContact(sim, upper, lower, fall);
  // It bounces off and slides down to the side it leans to.
  upper.y = roof;
  upper.vy = Math.max(1.6, fall * 0.24);
  const side = d.x < 0 ? -1 : 1;
  upper.vx += Math.cos(lower.yaw) * side * 1.6;
  upper.vz -= Math.sin(lower.yaw) * side * 1.6;
  if (upper.occupiedByPlayer || lower.occupiedByPlayer) bump(sim, upper.occupiedByPlayer ? upper : lower, fall);
  return true;
}
/** Nothing runs any more. The driver of a car in traffic gets out and leaves it where it is. */
function strand(sim: WorldSimState, v: VehicleState, dt: number) {
  if (Math.hypot(v.vx, v.vz) > 1.2) return;
  if (v.aiRole === 'traffic') {
    v.aiRole = 'none';
    v.driver = undefined;
    if (Math.hypot(v.x - sim.player.x, v.z - sim.player.z) < 70) chaseOut(sim, v, -1);
  } else if (v.patrol && !v.patrol.parked) {
    // The crew waits for the player to come close, then counts as parked.
    v.patrol.stalled = (v.patrol.stalled ?? 0) + dt;
    if (v.patrol.stalled > 4) v.patrol.parked = true;
  }
}

/** A frame longer than this is divided, so that a slow computer gets the same physics as a fast one. */
const LONGEST = 1 / 30;
/** One frame of the game: one step, or two when it took long. Keys that were just pressed count once. */
export function advance(sim: WorldSimState, input: InputState, dt: number): void {
  const n = dt > LONGEST * 1.02 ? 2 : 1;
  stepSimulation(sim, input, dt / n);
  if (n === 1) return;
  const events = sim.events.slice(),
    held = { ...input, weaponSlot: undefined, weaponStep: undefined, beat: undefined } as InputState & Record<string, unknown>;
  for (const k of Object.keys(held)) if (k.endsWith('JustPressed')) held[k] = false;
  stepSimulation(sim, held, dt / n);
  sim.events.unshift(...events);
}

export function stepSimulation(sim: WorldSimState, input: InputState, rawDt: number): void {
  const dt = Math.min(Math.max(rawDt, 0), 0.05);
  sim.events.length = 0;

  if (sim.phase !== 'playing') return;
  // A shop counter or the lowrider contest holds the controls.
  if (sim.street.market.menu) return;

  sim.elapsedTime += dt;
  sim.timeOfDayHours = (sim.timeOfDayHours + dt * 0.055) % 24;
  sim.cameraTrauma = Math.max(0, sim.cameraTrauma - dt * 1.6);

  if (sim.radioBannerTimer > 0) {
    sim.radioBannerTimer = Math.max(0, sim.radioBannerTimer - dt);
  }
  if (sim.resprayCooldown > 0) {
    sim.resprayCooldown = Math.max(0, sim.resprayCooldown - dt);
  }
  if (sim.respawnBanner) {
    sim.respawnBanner.remainingSec -= dt;
    if (sim.respawnBanner.remainingSec <= 0) sim.respawnBanner = null;
  }
  if (sim.stuntBanner) {
    sim.stuntBanner.remainingSec -= dt;
    if (sim.stuntBanner.remainingSec <= 0) sim.stuntBanner = null;
  }
  if (sim.toastTimer > 0) {
    sim.toastTimer = Math.max(0, sim.toastTimer - dt);
    if (sim.toastTimer === 0) sim.toastText = null;
  }

  if (stepStreetFirst(sim, input, dt))
    input = {
      forward: false,
      backward: false,
      left: false,
      right: false,
      handbrake: true,
      sprint: false,
      interactJustPressed: false,
    };
  // Radio, Side-Job, Hydraulics & Squad actions
  if (input.sideJobJustPressed) {
    toggleSideJob(sim);
  }
  if (input.hydraulicsJustPressed) {
    triggerHydraulics(sim);
  }
  if (input.squadJustPressed && !sim.player.inVehicleId) {
    const res = toggleSquadRecruit(sim.player, sim.npcs);
    sim.toastText = res.toastText;
    sim.toastTimer = 3.5;
  }

  // Vehicle collision hit-stop only. Melee holds individual poses.
  if (sim.hitstopTimer > 0) {
    sim.hitstopTimer = Math.max(0, sim.hitstopTimer - dt);
    for (const v of sim.vehicles) {
      if (v.flashTimer > 0) v.flashTimer = Math.max(0, v.flashTimer - dt);
    }
    return;
  }

  const chase = sim.pursuit;
  if (chase.probation > 0) {
    chase.probation = Math.max(0, chase.probation - dt);
    if (!chase.probation) chase.suspendedHeat = 0;
  }
  // Minor violations expire quietly. Active pursuits clear only after losing sight.
  if (!sim.wantedLevel && sim.wantedHeat > 0) {
    sim.wantedDecayCooldown -= dt;
    if (sim.wantedDecayCooldown <= 0) sim.wantedHeat = Math.max(0, sim.wantedHeat - 4.5 * dt);
  }

  sim.combat.hurt = Math.max(0, sim.combat.hurt - dt);
  // F always prioritizes enter/exit. Away from a usable car it doubles as Punch.
  let punchWithF = false;
  const currentCar = getPlayerVehicle(sim);
  if (input.interactJustPressed && sim.player.tumble) {
    // Flat on the ground.
  } else if (input.interactJustPressed && sim.player.boarding) {
    // Pressed again on the way to the door: he changes his mind.
    if (sim.player.boarding.stage === 'go') sim.player.boarding = undefined;
  } else if (input.interactJustPressed && sim.street.flight.jetpack && !currentCar) {
    sim.street.flight.jetpack = false;
    sim.player.isGrounded = false;
    sim.toastText = 'Jetpack dropped';
    sim.toastTimer = 1.6;
  } else if (input.interactJustPressed && !currentCar && sim.player.y > 1.2) {
    // No car doors in the air or on a roof.
  } else if (input.interactJustPressed) {
    if (currentCar) leaveCar(sim, currentCar, input);
    else {
      const best = accessibleCar(sim);
      if (best) {
        cancelMelee(sim.combat);
        // With both doors blocked he climbs in through the window.
        if (!startEntering(sim, best, input)) takeSeat(sim, best);
      } else punchWithF = true;
    }
  }

  const trainAt = trainDistance(sim.elapsedTime),
    trainSpeed = dt > 0 ? (trainAt - trainDistance(sim.elapsedTime - dt)) / dt : 0,
    obstacles = obstacleIndex(sim.aabbs);
  // Step all vehicles
  const { player } = sim;
  train.x = Infinity;
  if (dt > 0) Object.assign(train, railPoint(trainAt));
  steps++;
  for (let n = 0; n < sim.vehicles.length; n++) {
    const v = sim.vehicles[n];
    // A parked car sleeps until something touches it, gets in or drives a train over it.
    if (v.rest) {
      if (!v.vx && !v.vz && !v.vy && !v.y && !v.angularVel && parked(sim, v)) continue;
      v.rest = false;
    }
    if (v.occupiedByPlayer) {
      const throttle = (input.forward ? 1 : 0) - (input.backward ? 1 : 0);
      const steer = (input.right ? 1 : 0) - (input.left ? 1 : 0);
      stepVehicleKinematics(v, throttle, steer, input.handbrake, dt, input.sprint);
    } else if (heldByPlayer(sim, v)) {
      stepVehicleKinematics(v, 0, 0, true, dt, false);
    } else if (v.aiRole !== 'none' && v.hp > 0 && v.damage?.dead) {
      stepVehicleKinematics(v, 0, 0, Math.hypot(v.vx, v.vz) < 2, dt, false);
      strand(sim, v, dt);
    } else if (v.aiRole !== 'none' && v.hp > 0) {
      // Drivers far away look around less often, each in a frame of its own. In between they hold the wheel still.
      const far = Math.max(Math.abs(v.x - player.x), Math.abs(v.z - player.z)),
        pace = v.aiRole !== 'traffic' || far < 90 ? 1 : far < 200 ? 4 : 8,
        wait = (v.lag ?? 0) + dt;
      if (!v.drive || (steps + n) % pace === 0) {
        v.drive =
          v.aiRole === 'police'
            ? patrolInput(v, sim, wait)
            : v.ambient && v.aiRole === 'traffic'
              ? ambientInputs(sim, v, wait)
              : stepAiInputs(v, sim, wait);
        v.lag = 0;
      } else v.lag = wait;
      const ai = v.drive;
      stepVehicleKinematics(v, ai.throttle, ai.steer, ai.handbrake, dt, false);
    } else {
      // Parked vehicle rolls to a stop
      stepVehicleKinematics(v, 0, 0, false, dt, false);
      if (parked(sim, v) && still(v)) {
        v.vx = v.vz = v.angularVel = v.steerAngle = v.rollAngle = v.pitchAngle = 0;
        v.rest = true;
      }
    }

    // Stunt Ramps & Vertical Jump Gravity
    let onRamp = false;
    for (const ramp of TARAZ_STUNT_RAMPS) {
      const dx = v.x - ramp.x;
      const dz = v.z - ramp.z;
      if (dx > ramp.length || dx < -ramp.length || dz > ramp.length || dz < -ramp.length) continue;
      const rfx = Math.sin(ramp.yaw);
      const rfz = Math.cos(ramp.yaw);
      const rrx = Math.cos(ramp.yaw);
      const rrz = -Math.sin(ramp.yaw);
      const localFwd = dx * rfx + dz * rfz;
      const localRight = dx * rrx + dz * rrz;
      if (Math.abs(localFwd) <= ramp.length * 0.5 && Math.abs(localRight) <= ramp.width * 0.5) {
        const progress = clamp((localFwd + ramp.length * 0.5) / ramp.length, 0, 1);
        const rampH = progress * ramp.height;
        if (v.y <= rampH + 0.45) {
          v.y = rampH;
          onRamp = true;
          const rampSpeed = v.vx * rfx + v.vz * rfz;
          if (rampSpeed > 10) {
            v.pitchAngle = -0.22;
          }
          if (progress > 0.72 && rampSpeed > 12 && v.vy < 4) {
            v.vy = Math.min(11.5, 4.6 + rampSpeed * 0.28);
          }
        }
      }
    }

    if (v.hydraulicBounce > 0) {
      v.hydraulicBounce = Math.max(0, v.hydraulicBounce - dt);
    }

    if (!onRamp && (v.y > 0 || v.vy > 0)) {
      v.y += v.vy * dt;
      v.vy -= 18.5 * dt;
      if (v.y > 0.35) {
        v.airTime += dt;
      }
      if (v.y <= 0) {
        landing(v, -v.vy);
        v.y = 0;
        v.vy = 0;
        if (v.occupiedByPlayer && v.airTime >= 0.55) {
          const reward = 8000 + Math.round(v.airTime * 4000);
          sim.cashKzt += reward;
          sim.score += reward;
          sim.stuntsLanded += 1;
          sim.stats.respect = Math.min(100, sim.stats.respect + 6);
          sim.stuntBanner = {
            title: 'INSANE STUNT BONUS!',
            rewardKzt: reward,
            remainingSec: 3.2,
          };
          sim.events.push({ type: 'stunt_bonus', x: v.x, z: v.z, intensity: v.airTime });
        }
        v.airTime = 0;
      }
    } else if (!onRamp && v.y <= 0) {
      v.y = 0;
      v.vy = 0;
    }

    const isBus = v.specId === 'city_bus',
      { radius, front, rear, side: aside } = hullShape(v, hullA),
      spots = isBus ? 5 : 3;
    for (let i = 0; i < spots; i++) {
      const middle = i === (spots - 1) / 2,
        offset = middle ? 0 : rear + ((front - rear) * i) / (spots - 1);
      const dx = Math.sin(v.yaw) * offset + Math.cos(v.yaw) * aside,
        dz = Math.cos(v.yaw) * offset - Math.sin(v.yaw) * aside;
      v.x += dx;
      v.z += dz;
      // Play bounds clamp
      if (v.x < WORLD_PLAY_BOUNDS.minX) {
        v.x = WORLD_PLAY_BOUNDS.minX;
        v.vx = Math.abs(v.vx) * 0.3;
      } else if (v.x > WORLD_PLAY_BOUNDS.maxX) {
        v.x = WORLD_PLAY_BOUNDS.maxX;
        v.vx = -Math.abs(v.vx) * 0.3;
      }
      if (v.z < WORLD_PLAY_BOUNDS.minZ) {
        v.z = WORLD_PLAY_BOUNDS.minZ;
        v.vz = Math.abs(v.vz) * 0.3;
      } else if (v.z > WORLD_PLAY_BOUNDS.maxZ) {
        v.z = WORLD_PLAY_BOUNDS.maxZ;
        v.vz = -Math.abs(v.vz) * 0.3;
      }

      // Resolve building & river collisions
      const hitByTrain = separateExpress(v, radius, trainAt);
      if (hitByTrain) {
        v.x -= dx;
        v.z -= dz;
        trainContact(sim, v, hitByTrain, trainSpeed, dt);
        v.x += dx;
        v.z += dz;
      }
      for (const q of obstacles.at(v.x, v.z)) {
        if (v.y > q.box.height + 0.5) continue; // Jump cleanly over low barriers
        if (q.pole) {
          // Only once per vehicle, from its middle.
          if (!middle || Math.abs(q.x - v.x) > 8 || Math.abs(q.z - v.z) > 8) continue;
          v.x -= dx;
          v.z -= dz;
          const blow = poleContact(sim, v, q.box, q.pole, dt);
          v.x += dx;
          v.z += dz;
          if (blow > 0) bump(sim, v, blow);
          continue;
        }
        if (!push(q, v.x, v.z, radius)) continue;
        const { x, z, nx, nz } = pushed,
          vn = v.vx * nx + v.vz * nz;
        // The solver works on circles along the spine. The blow belongs to the middle of the car.
        v.x -= dx;
        v.z -= dz;
        const blow = wallContact(sim, v, q.box, outlineOf(q), x - nx * radius, z - nz * radius, nx, nz, Math.max(0, -vn), v.vx * nz - v.vz * nx, dt);
        v.x += dx;
        v.z += dz;
        // A glancing bumper turns the car along the wall instead of pinning it.
        if (offset && !isBus) {
          const side = (x - v.x) * Math.cos(v.yaw) - (z - v.z) * Math.sin(v.yaw);
          v.yaw = normalizeAngle(v.yaw + clamp((side / offset) * 0.55, -0.05, 0.05));
        }
        // Metal that folds up lets the car come closer, and takes the bounce out of it.
        const give = blow?.give ?? 0;
        v.x = x - nx * give;
        v.z = z - nz * give;
        if (vn < 0) {
          const back = (1 + 0.28 * spring(blow)) * vn;
          v.vx -= back * nx;
          v.vz -= back * nz;
          bump(sim, v, -vn);
        }
      }

      if (v.y <= 1.2) {
        const riverRes = resolveRiverCollision(v.x, v.z, v.vx, v.vz, radius);
        if (riverRes) {
          const nx = Math.sign(riverRes.x - v.x) || 1,
            edge = riverRes.x - nx * radius;
          v.x -= dx;
          v.z -= dz;
          const shore = [
            { x: edge, z: v.z - 9 },
            { x: edge, z: v.z + 9 },
            { x: edge - nx, z: v.z },
          ];
          const blow = wallContact(sim, v, BANK, shore, edge, v.z, nx, 0, riverRes.hitSpeed, -v.vz * nx, dt);
          v.z += dz;
          v.x = riverRes.x - nx * (blow?.give ?? 0);
          v.vx = riverRes.vx;
          v.vz = riverRes.vz;
          if (v.occupiedByPlayer && riverRes.hitSpeed > 6) {
            sim.events.push({ type: 'collision_light', x: v.x, z: v.z, intensity: riverRes.hitSpeed });
          }
        }
      }
      v.x -= dx;
      v.z -= dz;
    }
  }

  // Vehicle-to-vehicle impulse collisions
  for (let i = 0; i < sim.vehicles.length; i++) {
    for (let j = i + 1; j < sim.vehicles.length; j++) {
      const a = sim.vehicles[i];
      const b = sim.vehicles[j];
      if (Math.abs(b.x - a.x) > 11 || Math.abs(b.z - a.z) > 11) continue;
      // One of them is in the air: it flies over the other, or comes down on its roof.
      if (Math.abs(a.y - b.y) > 0.75 && overhead(sim, a, b)) continue;
      const ha = hullShape(a, hullA, !!a.patrol?.block),
        hb = hullShape(b, hullB, !!b.patrol?.block),
        ra = ha.radius,
        minDist = ra + hb.radius;
      const p = nearestBody(a, ha, b.x, b.z, spotA);
      const q = nearestBody(b, hb, p.x, p.z, spotB);
      const dx = q.x - p.x;
      const dz = q.z - p.z;
      const distSq = dx * dx + dz * dz;
      if (distSq < minDist * minDist && distSq > 1e-6) {
        const dist = Math.sqrt(distSq);
        const nx = dx / dist;
        const nz = dz / dist;
        const overlap = minDist - dist;
        const ma = vehicleSpec(a).mass;
        const mb = vehicleSpec(b).mass;
        const invTotal = 1 / (ma + mb);

        a.x -= nx * overlap * (mb * invTotal);
        a.z -= nz * overlap * (mb * invTotal);
        b.x += nx * overlap * (ma * invTotal);
        b.z += nz * overlap * (ma * invTotal);

        const rvx = b.vx - a.vx;
        const rvz = b.vz - a.vz;
        const velAlongNormal = rvx * nx + rvz * nz;

        if (velAlongNormal < 0) {
          const playerClosingSpeed = a.occupiedByPlayer ? a.vx * nx + a.vz * nz : -(b.vx * nx + b.vz * nz);
          // The usual bounce, as long as the metal holds.
          const restitution = 0.45 * carContact(sim, a, b, p.x + nx * ra, p.z + nz * ra, nx, nz, -velAlongNormal, rvx * nz - rvz * nx, dt);
          const jImp = -(1 + restitution) * velAlongNormal * invTotal;
          a.vx -= jImp * mb * nx;
          a.vz -= jImp * mb * nz;
          b.vx += jImp * ma * nx;
          b.vz += jImp * ma * nz;

          const impactSpeed = -velAlongNormal;
          if (impactSpeed > 4.5 && (a.occupiedByPlayer || b.occupiedByPlayer)) {
            sim.cameraTrauma = Math.min(1, sim.cameraTrauma + clamp(impactSpeed / 22, 0.25, 0.85));

            const playerCar = a.occupiedByPlayer ? a : b;
            const otherCar = a.occupiedByPlayer ? b : a;
            const playerDmg = Math.max(1, Math.round(impactSpeed * 0.65));
            playerCar.hp = Math.max(0, playerCar.hp - playerDmg);

            if (otherCar.aiRole === 'traffic') {
              if (playerClosingSpeed > 4.5)
                // Streets are busy now. A scrape is a warning, a real crash is a star.
                addWantedHeat(sim, otherCar.specId === 'patrol_cruiser' ? 36 : impactSpeed > 11 ? 22 : 8);
            } else if (otherCar.aiRole === 'police') {
              if (playerClosingSpeed > 5) addWantedHeat(sim, 30);
            } else if (otherCar.aiRole === 'target' && sim.activeMission?.targetVehicleId === otherCar.id) {
              otherCar.hp = Math.max(0, otherCar.hp - 36);
              sim.activeMission.targetHits += 1;
              sim.hitstopTimer = 0.055;
              sim.events.push({
                type: 'target_hit',
                x: otherCar.x,
                z: otherCar.z,
                intensity: impactSpeed,
              });
              sim.toastText = `TARGET HIT (${sim.activeMission.targetHits}/${sim.activeMission.targetHitsRequired})`;
              sim.toastTimer = 2.5;
            }

            if (impactSpeed > 10) {
              sim.hitstopTimer = Math.max(sim.hitstopTimer, 0.045);
              sim.events.push({
                type: 'collision_heavy',
                x: (a.x + b.x) * 0.5,
                z: (a.z + b.z) * 0.5,
                intensity: impactSpeed,
              });
            } else {
              sim.events.push({
                type: 'collision_light',
                x: (a.x + b.x) * 0.5,
                z: (a.z + b.z) * 0.5,
                intensity: impactSpeed,
              });
            }
          }
        }
      }
    }
  }

  stepDamage(sim, dt);
  stepLoose(sim, dt);

  // Vehicle-to-NPC collision detection (launches hit pedestrians airborne & awards Wanted Heat)
  for (const v of sim.vehicles) {
    if (v.hp <= 0) continue;
    const vSpeed = Math.hypot(v.vx, v.vz);
    if (vSpeed < 3.2) continue;
    const spec = vehicleSpec(v);
    const fx = Math.sin(v.yaw);
    const fz = Math.cos(v.yaw);
    const rx = Math.cos(v.yaw);
    const rz = -Math.sin(v.yaw);
    const halfLen = spec.length * 0.5 + 0.45;
    const halfWid = spec.width * 0.5 + 0.45;

    for (const npc of sim.npcs) {
      if (npc.inPlayerVehicle || npc.isDead || npc.knockdownTimer > 2.2) continue;
      const dx = npc.x - v.x;
      const dz = npc.z - v.z;
      const localFwd = dx * fx + dz * fz;
      const localRight = dx * rx + dz * rz;
      if (Math.abs(localFwd) < halfLen && Math.abs(localRight) < halfWid) {
        const outDist = Math.hypot(dx, dz) || 1;
        const outX = dx / outDist;
        const outZ = dz / outDist;

        if (npc.role === 'friend') {
          npc.x += outX * 1.45;
          npc.z += outZ * 1.45;
          npc.hp = npc.maxHp;
          npc.isDead = false;
          npc.knockdownTimer = 0;
          if (v.occupiedByPlayer) {
            sim.toastText = `${npc.name} is invincible!`;
            sim.toastTimer = 1.8;
          }
          continue;
        }

        const vDirX = v.vx / vSpeed;
        const vDirZ = v.vz / vSpeed;
        const dirX = vDirX * 0.72 + outX * 0.48;
        const dirZ = vDirZ * 0.72 + outZ * 0.48;
        const dirLen = Math.hypot(dirX, dirZ) || 1;

        const launchSpeed = Math.min(26, Math.max(10, vSpeed * 1.15));
        npc.impact = undefined;
        npc.reaction = undefined;
        npc.vx = (dirX / dirLen) * launchSpeed;
        npc.vz = (dirZ / dirLen) * launchSpeed;
        npc.vy = Math.min(13.5, 5.2 + vSpeed * 0.34);
        npc.y = Math.max(npc.y, 0.25);
        npc.pauseTimer = 0;
        npc.greetPauseTimer = 0;

        const vehDmg = Math.round(vSpeed * 2.6);
        npc.hp = Math.max(0, npc.hp - vehDmg);
        const killed = npc.hp <= 0;
        if (killed) {
          npc.isDead = true;
          npc.deathTimer = 28.0;
          npc.knockdownTimer = 0;
          npc.recruited = false;
          npc.inPlayerVehicle = false;
        } else {
          npc.knockdownTimer = 3.2;
        }

        v.vx *= 0.94;
        v.vz *= 0.94;

        if (sim.activeDialogue?.npcId === npc.id) {
          sim.activeDialogue = null;
        }

        if (v.occupiedByPlayer) {
          if (killed) sim.combat.kills++;
          addWantedHeat(sim, npc.officer ? 40 : killed ? 32 : 28);
          sim.hitstopTimer = Math.max(sim.hitstopTimer, killed ? 0.055 : 0.035);
          sim.cameraTrauma = Math.min(1, sim.cameraTrauma + (killed ? 0.45 : 0.35));
          sim.events.push({
            type: 'pedestrian_hit',
            x: npc.x,
            z: npc.z,
            intensity: vSpeed,
          });
          if (killed) {
            const cashDrop = 500;
            sim.cashKzt += cashDrop;
            sim.score += 150;
            sim.events.push({
              type: 'pedestrian_dead',
              x: npc.x,
              z: npc.z,
              intensity: vSpeed,
            });
            sim.toastText = `Eliminated ${npc.name}! (+₸ ${cashDrop})`;
            sim.toastTimer = 2.6;
          }
        }
      }
    }
  }

  // Update player position (either synced to driven car or walking on foot)
  const drivenCar = getPlayerVehicle(sim);
  if (drivenCar) {
    cancelMelee(sim.combat);
    sim.player.x = drivenCar.x;
    sim.player.y = drivenCar.y;
    sim.player.z = drivenCar.z;
    sim.player.vx = drivenCar.vx;
    sim.player.vz = drivenCar.vz;
    sim.player.yaw = drivenCar.yaw;
    sim.player.isSprinting = false;

    // Tulpar Garage drive-in repair, respray, nitro refill & wanted clear
    if (sim.resprayCooldown <= 0) {
      const vSpeed = Math.hypot(drivenCar.vx, drivenCar.vz);
      for (const pns of TARAZ_PAYNSPRAYS) {
        const dist = Math.hypot(drivenCar.x - pns.x, drivenCar.z - pns.z);
        if (
          dist <= pns.radius &&
          vSpeed < 9.0 &&
          (drivenCar.hp < drivenCar.maxHp ||
            !!drivenCar.damage?.version ||
            sim.wantedLevel > 0 ||
            drivenCar.nitro < 95 ||
            Boolean(input.talkJustPressed))
        ) {
          const cost = sim.cashKzt >= 1500 ? 1500 : 0;
          sim.cashKzt -= cost;
          const color = RESPRAY_COLORS[sim.resprayIndex % RESPRAY_COLORS.length];
          sim.resprayIndex += 1;
          drivenCar.customColor = color.hex;
          drivenCar.hp = drivenCar.maxHp;
          restore(drivenCar);
          drivenCar.nitro = 100;
          drivenCar.flashTimer = 0.2;
          const oldHeat = sim.wantedHeat;
          standDown(sim);
          if (wantedStars(oldHeat)) {
            sim.pursuit.probation = 6;
            sim.pursuit.suspendedHeat = oldHeat;
          }
          sim.resprayCooldown = 6.0;
          sim.events.push({ type: 'respray', x: pns.x, z: pns.z, intensity: 1 });
          sim.toastText = sim.pursuit.probation
            ? 'New paint · Stay out of trouble for 6 seconds'
            : `Tulpar Garage · ${color.name} paint, repairs & nitro`;
          sim.toastTimer = 4.2;
          break;
        }
      }
    }

    // A hard crash throws the rider off.
    if (vehicleSpec(drivenCar).twoWheels && sim.hitstopTimer > 0.039 && sim.cameraTrauma > 0.5)
      throwRider(sim, drivenCar);
    if (input.jumpJustPressed && drivenCar.specId === 'city_bmx' && drivenCar.y < 0.05) {
      drivenCar.vy = 6.4;
      drivenCar.y = 0.06;
    }
    if (drivenCar.hp <= 0) {
      triggerTarazRespawn(sim, 'wasted');
      return;
    }
  } else input = stepOnFoot(sim, input, dt, punchWithF, trainAt);

  if (drivenCar && input.talkJustPressed) interactStreet(sim, () => saveSafehouseProgress(sim));
  stepStreet(sim, input, dt, (heat) => addWantedHeat(sim, heat));
  updateRivals(sim, dt, (amount) => applyDamageToPlayer(sim, amount));
  if (sim.player.hp <= 0) {
    triggerTarazRespawn(sim, 'wasted');
    return;
  }
  // Step walking Taraz NPCs & trigger realistic proximity speech when Nurislam crosses paths
  const currentSpeed = Math.hypot(sim.player.vx, sim.player.vz);
  sim.activeDialogue = stepNpcs(
    sim.npcs,
    sim.player.x,
    sim.player.z,
    currentSpeed,
    Boolean(drivenCar),
    dt,
    sim.aabbs,
    sim.activeDialogue,
    !sim.combat.swing,
    sim.player.yaw
  );

  // Hidden Silk Road Coin Collectibles
  for (const coin of TARAZ_COLLECTIBLES) {
    if (sim.collectedIds.includes(coin.id)) continue;
    if (Math.hypot(sim.player.x - coin.x, sim.player.z - coin.z) <= 3.8) {
      sim.collectedIds.push(coin.id);
      sim.cashKzt += 5000;
      sim.score += 500;
      sim.stats.respect = Math.min(100, sim.stats.respect + 4);
      sim.events.push({ type: 'collectible', x: coin.x, z: coin.z, intensity: 1 });
      sim.toastText = `Silk Token (${sim.collectedIds.length}/${TARAZ_COLLECTIBLES.length}): ${coin.label} (+₸ 5,000)`;
      sim.toastTimer = 3.8;
    }
  }

  // Silk Road City Pickups (Police Bribe Stars, Body Armor Vests & First Aid Medkits)
  for (let i = 0; i < sim.pickups.length; i++) {
    const pState = sim.pickups[i];
    if (pState.cooldown > 0) {
      pState.cooldown = Math.max(0, pState.cooldown - dt);
      continue;
    }
    const def = TARAZ_PICKUPS[i];
    if (!def) continue;
    if (Math.hypot(sim.player.x - def.x, sim.player.z - def.z) <= 4.0) {
      let consumed = false;
      if (def.kind === 'bribe' && sim.wantedHeat > 0) {
        sim.wantedHeat = reduceHeat(sim.wantedHeat);
        sim.pursuit.lostHeat = sim.wantedHeat;
        sim.wantedLevel = wantedStars(sim.wantedHeat);
        if (sim.wantedLevel === 0) {
          standDown(sim);
        }
        consumed = true;
      } else if (def.kind === 'armor' && sim.player.armor < sim.player.maxArmor) {
        sim.player.armor = sim.player.maxArmor;
        consumed = true;
      } else if (def.kind === 'health' && sim.player.hp < sim.player.maxHp) {
        sim.player.hp = sim.player.maxHp;
        consumed = true;
      }
      if (consumed) {
        pState.cooldown = 45;
        sim.events.push({ type: 'pickup', x: def.x, z: def.z, intensity: 1 });
        sim.toastText = `Picked up ${def.label}!`;
        sim.toastTimer = 3.0;
      }
    }
  }

  // Taxi / Paramedic / Vigilante / Street Race Side-Jobs
  if (sim.sideJob) {
    if (!drivenCar) {
      sim.sideJob = null;
      sim.vehicles = sim.vehicles.filter((v) => v.aiRole !== 'racer');
      sim.toastText = 'Side-job cancelled (exited vehicle).';
      sim.toastTimer = 2.5;
    } else {
      sim.sideJob.timeRemaining = Math.max(0, sim.sideJob.timeRemaining - dt);
      if (sim.sideJob.kind === 'race') {
        const job = sim.sideJob;
        const left = Math.hypot(drivenCar.x - job.targetX, drivenCar.z - job.targetZ);
        job.place =
          1 +
          sim.vehicles.filter((v) => {
            if (v.aiRole !== 'racer') return false;
            if (v.raceDone || v.aiWaypointIdx > job.completedCount) return true;
            const cp = TARAZ_STREET_RACE_CHECKPOINTS[v.aiWaypointIdx];
            return v.aiWaypointIdx === job.completedCount && Math.hypot(v.x - cp.x, v.z - cp.z) < left;
          }).length;
      }
      if (sim.sideJob.timeRemaining <= 0) {
        sim.toastText = 'Side-job time expired!';
        sim.toastTimer = 3.0;
        sim.sideJob = null;
        sim.vehicles = sim.vehicles.filter((v) => v.aiRole !== 'racer');
      } else if (Math.hypot(drivenCar.x - sim.sideJob.targetX, drivenCar.z - sim.sideJob.targetZ) <= 11.0) {
        if (
          (sim.sideJob.kind === 'taxi' || sim.sideJob.kind === 'ambulance') &&
          Math.hypot(drivenCar.vx, drivenCar.vz) > 3.5
        ) {
          // Nobody boards a car doing 100 km/h.
          sim.toastText = sim.sideJob.stage === 'pickup' ? 'Stop to pick up' : 'Stop to drop off';
          sim.toastTimer = 0.6;
        } else if (sim.sideJob.kind === 'race') {
          sim.sideJob.completedCount += 1;
          if (sim.sideJob.completedCount >= TARAZ_STREET_RACE_CHECKPOINTS.length) {
            const place = 1 + sim.vehicles.filter((v) => v.aiRole === 'racer' && v.raceDone).length;
            const prize = [25000, 10000, 4000][place - 1] ?? 0;
            const respect = place === 1 ? 12 : 3;
            sim.cashKzt += prize;
            sim.score += prize;
            sim.sideJobsCompleted += 1;
            sim.stats.respect = Math.min(100, sim.stats.respect + respect);
            sim.events.push({ type: 'sidejob_complete', x: drivenCar.x, z: drivenCar.z, intensity: 1 });
            sim.toastText =
              place === 1
                ? `STREET RACE WON! +₸ ${prize.toLocaleString()} · +${respect} Respect!`
                : `Finished ${place === 2 ? '2nd' : '3rd'} · +₸ ${prize.toLocaleString()}`;
            sim.toastTimer = 4.2;
            sim.sideJob = null;
            sim.vehicles = sim.vehicles.filter((v) => v.aiRole !== 'racer');
          } else {
            const nextCp = TARAZ_STREET_RACE_CHECKPOINTS[sim.sideJob.completedCount];
            sim.sideJob.targetX = nextCp.x;
            sim.sideJob.targetZ = nextCp.z;
            sim.sideJob.targetLabel = nextCp.label;
            sim.events.push({ type: 'checkpoint', x: drivenCar.x, z: drivenCar.z, intensity: 1 });
            sim.toastText = `Checkpoint ${sim.sideJob.completedCount}/${TARAZ_STREET_RACE_CHECKPOINTS.length}: ${nextCp.label}`;
            sim.toastTimer = 2.6;
          }
        } else if (sim.sideJob.stage === 'pickup') {
          const dropDest = pickNextSideJobTarget(drivenCar.x, drivenCar.z);
          sim.sideJob.stage = 'dropoff';
          sim.sideJob.targetX = dropDest.x;
          sim.sideJob.targetZ = dropDest.z;
          sim.sideJob.targetLabel = dropDest.label;
          sim.sideJob.timeRemaining += 220;
          sim.events.push({ type: 'checkpoint', x: drivenCar.x, z: drivenCar.z, intensity: 1 });
          sim.toastText =
            sim.sideJob.kind === 'taxi'
              ? `Passenger aboard! Drive to ${dropDest.label}`
              : `Patient stabilized! Rush to ${dropDest.label}`;
          sim.toastTimer = 3.5;
        } else {
          sim.sideJob.completedCount += 1;
          sim.sideJobsCompleted += 1;
          const pay = 10000 + sim.sideJob.completedCount * 2500;
          sim.cashKzt += pay;
          sim.score += pay;
          sim.stats.respect = Math.min(100, sim.stats.respect + 4);
          sim.events.push({ type: 'sidejob_complete', x: drivenCar.x, z: drivenCar.z, intensity: 1 });
          const nextDest = pickNextSideJobTarget(drivenCar.x, drivenCar.z);
          sim.sideJob.stage = sim.sideJob.kind === 'vigilante' ? 'chase' : 'pickup';
          sim.sideJob.targetX = nextDest.x;
          sim.sideJob.targetZ = nextDest.z;
          sim.sideJob.targetLabel = nextDest.label;
          sim.sideJob.timeRemaining = Math.min(360, sim.sideJob.timeRemaining + 220);
          sim.toastText = `${sim.sideJob.kind.toUpperCase()} CLEAR! +₸ ${pay.toLocaleString()} · Next: ${nextDest.label}`;
          sim.toastTimer = 3.8;
        }
      }
    }
  }

  if (sim.wantedLevel > 0) {
    const caught = stepPursuit(sim, dt, drivenCar, createVehicle, (amount) =>
      applyDamageToPlayer(sim, amount)
    );
    if (sim.player.hp <= 0 || (drivenCar && drivenCar.hp <= 0)) {
      triggerTarazRespawn(sim, 'wasted');
      return;
    }
    if (caught) {
      triggerTarazRespawn(sim, 'busted');
      return;
    }
  }

  // Mission start beacon check (when no mission active) or active mission progression
  if (!sim.activeMission) {
    for (const m of TARAZ_MISSIONS) {
      const dist = Math.hypot(sim.player.x - m.startX, sim.player.z - m.startZ);
      if (sim.beaconLock === m.id) {
        if (dist < 9) continue;
        sim.beaconLock = null;
      }
      if (sim.completedMissionIds.includes(m.id)) continue;
      if (!sim.sideJob && dist < 6.0 && Math.hypot(sim.player.vx, sim.player.vz) < 12) {
        startMission(sim, m.id);
        break;
      }
    }
  } else {
    const mDef = TARAZ_MISSIONS.find((m) => m.id === sim.activeMission?.missionId);
    if (mDef) {
      sim.activeMission.timeRemaining = Math.max(0, sim.activeMission.timeRemaining - dt);
      if (sim.activeMission.timeRemaining <= 0) {
        sim.events.push({
          type: 'mission_fail',
          x: sim.player.x,
          z: sim.player.z,
          intensity: 1,
        });
        abandonMission(sim);
        sim.toastText = `MISSION FAILED: ${mDef.title} — Time expired!`;
        sim.toastTimer = 4;
      } else if (mDef.type === 'interceptor') {
        const target = sim.vehicles.find((v) => v.id === sim.activeMission?.targetVehicleId);
        if (
          !target ||
          target.hp <= 0 ||
          sim.activeMission.targetHits >= sim.activeMission.targetHitsRequired
        ) {
          completeActiveMission(sim, mDef);
        }
      } else {
        const cp = mDef.checkpoints[sim.activeMission.checkpointIndex];
        if (cp) {
          const dist = Math.hypot(sim.player.x - cp.x, sim.player.z - cp.z);
          if (dist < cp.radius) {
            sim.activeMission.collectedCount += 1;
            sim.activeMission.checkpointIndex += 1;
            sim.events.push({ type: 'checkpoint', x: cp.x, z: cp.z, intensity: 1 });
            if (sim.activeMission.checkpointIndex >= mDef.checkpoints.length) {
              completeActiveMission(sim, mDef);
            } else {
              const nextCp = mDef.checkpoints[sim.activeMission.checkpointIndex];
              sim.toastText = `Checkpoint cleared! Next: ${nextCp.label}`;
              sim.toastTimer = 3;
            }
          }
        }
      }
    }
  }
}

/**
 * Everything on foot: jumping, sitting, talking, walking and fighting. Returns the keys that are
 * left for the weapons: none while he is busy, and the trigger when F was pressed with a gun out.
 */
function stepOnFoot(
  sim: WorldSimState,
  input: InputState,
  dt: number,
  punchWithF: boolean,
  trainAt: ReturnType<typeof trainDistance>
): InputState {
  // On-foot movement + Jump [Space] + Sit [Ctrl] + Interact [E] + Hit [F / Q / Click]
  const feet = footingOf(sim.player);
  feet.landed += dt;
  if (sim.player.greetTimer > 0) {
    sim.player.greetTimer = Math.max(0, sim.player.greetTimer - dt);
  }

  // Down on the ground, or busy with a car door: no other keys count.
  const down = sim.player.tumble;
  if (down) {
    down.age += dt;
    down.left -= dt;
    if (down.left <= 0) sim.player.tumble = undefined;
  }
  const busy =
    !down &&
    stepBoarding(
      sim,
      input,
      dt,
      (car) => takeSeat(sim, car),
      (car, side) => chaseOut(sim, car, side)
    );
  if (sim.player.inVehicleId) return input;
  if (down || busy)
    input = { ...input, forward: false, backward: false, left: false, right: false, sprint: false, sitJustPressed: false, jumpJustPressed: false, talkJustPressed: false, hitJustPressed: false, heavyJustPressed: false, fire: false, aim: false, precise: false, guard: false, focus: false };

  if (input.sitJustPressed && !inWater(sim.player) && !sim.street.flight.jetpack && sim.player.isGrounded) {
    if (sim.player.isSitting) {
      standUp(sim.player);
      sim.toastText = 'Nurislam stood up.';
      sim.toastTimer = 1.6;
    } else if (sim.player.resting) sim.player.resting = undefined;
    else startResting(sim, input);
  }

  // Behind the guard the jump key steps out of the way.
  const evade =
    !!input.jumpJustPressed &&
    !!input.guard &&
    sim.player.isGrounded &&
    !sim.player.isSitting &&
    !sim.player.isSprinting &&
    !inWater(sim.player) &&
    !sim.street.flight.jetpack &&
    !feet.windup;
  if (evade) startDodge(sim, input);
  if (
    input.jumpJustPressed &&
    !evade &&
    sim.player.isGrounded &&
    !inWater(sim.player) &&
    !sim.street.flight.jetpack
  ) {
    standUp(sim.player);
    // The knees bend first. At a run that takes hardly any time.
    if (!feet.windup) feet.windup = Math.hypot(sim.player.vx, sim.player.vz) > 3 ? 0.05 : 0.1;
  }
  if (feet.windup > 0) {
    feet.windup -= dt;
    if (feet.windup <= 0 || !sim.player.isGrounded) {
      if (sim.player.isGrounded) {
        sim.player.vy = 7.4 + (sim.stats.stamina / 100) * 1.4;
        sim.player.isGrounded = false;
      }
      feet.windup = 0;
    }
  }

  if (
    input.talkJustPressed &&
    !inWater(sim.player) &&
    !interactStreet(sim, () => saveSafehouseProgress(sim))
  ) {
    const outcome = interactWithNearestNpcOrVenue(sim.player, sim.npcs, sim.cashKzt);
    const squadCount = sim.npcs.filter((n) => n.recruited).length;
    if (outcome.cashDelta !== 0) {
      sim.cashKzt = Math.max(0, sim.cashKzt + outcome.cashDelta);
    }
    if (outcome.toastText?.includes('Gym workout complete')) {
      sim.stats.stamina = Math.min(100, sim.stats.stamina + 12);
      sim.stats.muscle = Math.min(100, sim.stats.muscle + 10);
      sim.street.fat = Math.max(0, sim.street.fat - 12);
      sim.stats.respect = Math.min(100, sim.stats.respect + 4);
      sim.player.maxHp = 100 + Math.round(sim.stats.stamina * 0.5);
      sim.player.hp = sim.player.maxHp;
      sim.toastText = `Gym Workout! Stamina ${sim.stats.stamina}% · Muscle ${sim.stats.muscle}%`;
      sim.toastTimer = 4.0;
    } else if (outcome.toastText?.includes('Safehouse saved')) {
      sim.player.hp = sim.player.maxHp;
      sim.player.armor = sim.player.maxArmor;
      sim.timeOfDayHours = (sim.timeOfDayHours + 6) % 24;
      standDown(sim);
      saveSafehouseProgress(sim);
      sim.toastText = outcome.toastText;
      sim.toastTimer = 4.2;
    } else {
      if (outcome.hpRestore >= 30 && outcome.cashDelta < 0)
        sim.street.fat = Math.min(100, sim.street.fat + 6);
      if (outcome.hpRestore > 0) {
        sim.player.hp = Math.min(sim.player.maxHp, sim.player.hp + outcome.hpRestore);
      }
      if (outcome.toastText) {
        sim.toastText =
          squadCount > 0 && outcome.scoreBonus > 0
            ? `${outcome.toastText} (+${squadCount * 250} Squad Bonus!)`
            : outcome.toastText;
        sim.toastTimer = 4.0;
      }
    }
    if (outcome.scoreBonus > 0) {
      sim.score += outcome.scoreBonus + squadCount * 250;
      if (squadCount > 0) {
        sim.stats.respect = Math.min(100, sim.stats.respect + 3);
      }
    }
    if (outcome.dialogue) {
      sim.activeDialogue = outcome.dialogue;
    }
  }

  const moveFwd = (input.forward ? 1 : 0) - (input.backward ? 1 : 0);
  const turnDir = (input.right ? 1 : 0) - (input.left ? 1 : 0);

  if (moveFwd !== 0 && sim.player.isSitting) standUp(sim.player);
  const { resting } = sim.player,
    toBench = !busy && !down && stepResting(sim, input, dt);

  if (toBench) {
    cancelMelee(sim.combat);
    sim.player.isSprinting = false;
    if (sim.player.resting) keepOut(sim, trainAt, resting?.bench.id);
  } else if (busy) {
    // The way to the car door is found in boarding.ts. Walls count all the same.
    cancelMelee(sim.combat);
    sim.player.isSprinting = false;
    keepOut(sim, trainAt);
  } else if (sim.player.isSitting) {
    cancelMelee(sim.combat);
    sim.player.vx = 0;
    sim.player.vz = 0;
    sim.player.isSprinting = false;
    sim.player.hp = Math.min(sim.player.maxHp, sim.player.hp + dt * 2.5);
  } else {
    // Normal third-person controls stay live through windup, impact and recovery.
    // While aiming with the mouse, A and D step sideways.
    const p = sim.player,
      turning = steer(feet, input.precise || sim.combat.dodge ? 0 : turnDir, dt);
    p.yaw = normalizeAngle(p.yaw - turning);
    p.isSprinting = Boolean(input.sprint && moveFwd !== 0);
    // With a gun out, Punch and F pull the trigger instead.
    const gun = armed(sim.street.arms) || sim.street.arms.held === 'spray';
    if (feet.windup > 0) cancelMelee(sim.combat);
    else
      stepMelee(sim, gun ? { ...input, hitJustPressed: false } : input, dt, punchWithF && !gun, (heat) =>
        addWantedHeat(sim, heat)
      );
    if (gun && punchWithF) input = { ...input, hitJustPressed: true };
    const sprintBonus = (sim.stats.muscle / 100) * 3.4 - (Math.max(0, sim.street.fat - 10) / 90) * 2.6;
    const wet = inWater(p);
    const walkSpeed = wet
      ? input.sprint
        ? 4.65
        : 2.75
      : p.isSprinting
        ? 10.5 + sprintBonus
        : sim.combat.guard
          ? 3.8
          : // A kick needs one foot on the ground.
            sim.combat.swing && KICKING.has(sim.combat.swing.kind)
            ? 2.4
            : sim.street.arms.aiming
            ? 3.9
            : input.walk
              ? PACE.walk
              : moveFwd < 0 && !input.precise
                ? PACE.back
                : PACE.jog;
    const air = airSpeed(sim, !!input.sprint);
    const burst = moveFwd > 0 && !air ? lungeSpeed(sim, walkSpeed, dt) : walkSpeed;
    const speed = air ?? Math.min(burst, walkSpeed + 9) * recovery(feet);
    // A canopy always glides forward. W dives, S brakes.
    const drive = sim.street.flight.canopy ? 1 + moveFwd * 0.45 : moveFwd;
    const strafe = input.precise ? turnDir : 0;
    const long = Math.max(1, Math.hypot(drive, strafe)),
      s = Math.sin(p.yaw),
      c = Math.cos(p.yaw);
    accelerate(
      p,
      ((s * drive - c * strafe) * speed) / long,
      ((c * drive + s * strafe) * speed) / long,
      air !== null ? 'glide' : wet ? 'water' : !p.isGrounded ? 'air' : burst > walkSpeed ? 'burst' : 'ground',
      dt
    );
    // Momentum never carries a fighter through the person in front.
    if (burst < walkSpeed) {
      const ahead = p.vx * s + p.vz * c;
      if (ahead > burst) {
        p.vx -= s * (ahead - burst);
        p.vz -= c * (ahead - burst);
      }
    }
    const step = dodgeSpeed(sim);
    if (step) Object.assign(p, step);
    p.carHitCooldown = Math.max(0, (p.carHitCooldown ?? 0) - dt);
    const slide = Math.exp(-(p.isGrounded ? (down ? 2.3 : 7) : 1.6) * dt);
    p.shoveX = (p.shoveX ?? 0) * slide;
    p.shoveZ = (p.shoveZ ?? 0) * slide;
    const nextX = clamp(p.x + (p.vx + p.shoveX) * dt, WORLD_PLAY_BOUNDS.minX, WORLD_PLAY_BOUNDS.maxX),
      nextZ = clamp(p.z + (p.vz + p.shoveZ) * dt, WORLD_PLAY_BOUNDS.minZ, WORLD_PLAY_BOUNDS.maxZ);
    // The high end of a stunt ramp is a wall. Its low end is a slope.
    if (rampAt(nextX, nextZ) > p.y + STEP_UP && rampAt(p.x, p.z) <= p.y + STEP_UP) p.vx = p.vz = 0;
    else {
      p.x = nextX;
      p.z = nextZ;
    }
    if (sim.player.isGrounded) {
      sim.player.walkCycle += Math.hypot(sim.player.vx, sim.player.vz) * dt * 1.6;
    }

    keepOut(sim, trainAt);
  }

  stepHeight(sim, input, dt, (amount) => applyDamageToPlayer(sim, amount));
  return input;
}

/** Trains, cars and walls are solid for somebody on foot. */
function keepOut(sim: WorldSimState, trainAt: ReturnType<typeof trainDistance>, except?: string) {
  separateExpress(sim.player, 0.54, trainAt);
  // Every vehicle is solid on foot. Moving ones hurt and throw Nurislam clear.
  stepRoadContact(sim);
  for (const box of collisionIndex(sim.aabbs).at(sim.player.x, sim.player.z)) {
    if (box.id === except || standsOn(box, sim.player.y)) continue;
    const res = resolveCircleAABBCollision(
      sim.player.x,
      sim.player.z,
      sim.player.vx,
      sim.player.vz,
      0.55,
      box
    );
    // A wall takes the speed that runs into it, so the feet do not keep running on the spot.
    const dx = res.x - sim.player.x,
      dz = res.z - sim.player.z,
      d = Math.hypot(dx, dz);
    if (d > 1e-6) {
      const into = (sim.player.vx * dx + sim.player.vz * dz) / d;
      if (into < 0) {
        sim.player.vx -= (dx / d) * into;
        sim.player.vz -= (dz / d) * into;
      }
    }
    sim.player.x = res.x;
    sim.player.z = res.z;
  }
}

/** The driver of a car in traffic leaves by the other door and runs. */
function chaseOut(sim: WorldSimState, car: VehicleState, side: 1 | -1) {
  if (VEHICLE_SPECS[car.specId].twoWheels || car.specId === 'city_bus') return;
  const { stand } = cabOf(car.specId),
    at = onCar(car, -side * (stand.x + 0.1), stand.z);
  if (!clearReach(sim, car, at, 0.25, car.id) || isPointInTalasRiver(at.x, at.z, 0.6)) return;
  // The same car always has the same driver. The number is far beyond those of the passers-by.
  let id = 0;
  for (const c of car.id) id = (id * 31 + c.charCodeAt(0)) % 99991;
  id += 1e6;
  if (sim.npcs.some((n) => n.routeId === id)) return;
  const n = resident(id, at, car.yaw - (side * Math.PI) / 2, [at]);
  n.name = 'Driver';
  n.emerging = { car: car.id, left: 0.45 };
  n.reaction = fright(n, 9);
  sim.npcs.push(n);
}
/** Friends get out by their own doors. */
function letOut(sim: WorldSimState, car: VehicleState) {
  const places = placesOf(car.specId),
    riders = sim.npcs.filter((n) => n.inPlayerVehicle && n.recruited);
  riders.forEach((n, i) => {
    n.inPlayerVehicle = false;
    const place = places[i % Math.max(1, places.length)],
      out = VEHICLE_SPECS[car.specId].width / 2 + 0.55;
    const spot = [place?.side ?? -1, -(place?.side ?? -1)]
      .map((s) => onCar(car, s * out, (place?.z ?? 0) - 0.1))
      .find((q) => clearReach(sim, car, q, 0.2, car.id));
    if (!spot) return;
    Object.assign(n, { x: spot.x, z: spot.z, yaw: car.yaw, emerging: { car: car.id, left: 0.45 + i * 0.12 } });
  });
}

/** Behind the wheel. Taking somebody else's car is noticed. */
function takeSeat(sim: WorldSimState, car: VehicleState) {
  if (car.aiRole === 'police' || (car.specId === 'patrol_cruiser' && car.aiRole === 'traffic'))
    addWantedHeat(sim, 36);
  else if (car.aiRole === 'traffic') addWantedHeat(sim, 18);
  car.patrol = undefined;
  car.occupiedByPlayer = true;
  car.aiRole = 'none';
  const p = sim.player;
  p.inVehicleId = car.id;
  p.y = 0;
  p.vy = 0;
  p.isGrounded = true;
  p.isSitting = false;
  p.sitBenchLabel = null;
  sim.toastText = `Entered ${vehicleSpec(car).name}`;
  sim.toastTimer = 2.2;
  sim.events.push({ type: 'enter_vehicle', x: car.x, z: car.z, intensity: 1 });
}
/** Step out on a free side, or fall out of a fast car. */
function leaveCar(sim: WorldSimState, car: VehicleState, input: InputState) {
  // Check the entire exit path. Checking only its endpoint let players
  // step straight through thin storefront walls when parking at the curb.
  const spec = vehicleSpec(car),
    { stand } = cabOf(spec.id),
    p = sim.player,
    bus = spec.id === 'city_bus',
    side = bus ? spec.width * 0.95 + 0.6 : spec.width / 2 + (spec.twoWheels ? 0.4 : 0.72),
    end = spec.length * 0.5 + 0.8;
  // The driver sits on the left. The doors of a bus open to the pavement.
  const exit = [
    ...(bus
      ? [
          [-side, spec.length * 0.5 - 0.92],
          [-side, 1.015],
        ]
      : [
          [side, stand.z],
          [-side, stand.z],
        ]),
    [-side, 0],
    [side, 0],
    [0, -end],
    [0, end],
  ]
    .map(([u, v]) => ({ ...onCar(car, u, v), u }))
    .find(
      (q) =>
        q.x >= WORLD_PLAY_BOUNDS.minX &&
        q.x <= WORLD_PLAY_BOUNDS.maxX &&
        q.z >= WORLD_PLAY_BOUNDS.minZ &&
        q.z <= WORLD_PLAY_BOUNDS.maxZ &&
        !isPointInTalasRiver(q.x, q.z, 0.55) &&
        clearReach(sim, car, q, 0.55, car.id)
    );
  if (!exit) {
    sim.toastText = 'No room to exit. Move the car a little.';
    sim.toastTimer = 1.6;
    return;
  }
  const speed = Math.hypot(car.vx, car.vz);
  car.occupiedByPlayer = false;
  car.throttle = 0;
  p.inVehicleId = null;
  p.x = exit.x;
  p.y = 0;
  p.z = exit.z;
  for (const box of collisionIndex(sim.aabbs).at(p.x, p.z)) {
    const res = resolveCircleAABBCollision(p.x, p.z, 0, 0, 0.42, box);
    p.x = res.x;
    p.z = res.z;
  }
  p.x = resolveRiverCollision(p.x, p.z, 0, 0, 0.5)?.x ?? p.x;
  p.yaw = car.yaw;
  p.vx = p.vy = p.vz = 0;
  p.isGrounded = true;
  p.isSitting = false;
  p.sitBenchLabel = null;
  if (speed > BAIL_SPEED && Math.abs(exit.u) > 0.1) {
    // The ground is not moving, he is.
    const out = Math.sign(exit.u) * 2.2;
    knockDown(sim, car.vx * 0.86 + Math.cos(car.yaw) * out, car.vz * 0.86 - Math.sin(car.yaw) * out, 0);
    p.tumble!.car = car.id;
    p.carHitCooldown = 0.7;
  } else if (Math.abs(exit.u) > 0.1) startLeaving(sim, car, exit.u > 0 ? 1 : -1, input);
  if (!p.tumble) letOut(sim, car);
  sim.events.push({ type: 'exit_vehicle', x: p.x, z: p.z, intensity: 1 });
}
/** Off his feet. The body keeps its speed and slides until it stops, then he gets up. */
export function knockDown(sim: WorldSimState, vx: number, vz: number, vy: number) {
  const p = sim.player,
    speed = Math.hypot(vx, vz);
  p.boarding = undefined;
  p.isSitting = false;
  p.sitBenchLabel = null;
  p.vx = p.vz = 0;
  p.shoveX = vx;
  p.shoveZ = vz;
  if (vy > 0) {
    p.vy = vy;
    p.isGrounded = false;
  }
  p.tumble = { age: 0, left: Math.min(2.7, 1.55 + speed * 0.055 + vy * 0.05) };
  cancelMelee(sim.combat);
}

/** Over the handlebars. */
function throwRider(sim: WorldSimState, bike: VehicleState) {
  const p = sim.player;
  bike.occupiedByPlayer = false;
  p.inVehicleId = null;
  p.x = bike.x - Math.cos(bike.yaw) * 0.9;
  p.z = bike.z + Math.sin(bike.yaw) * 0.9;
  p.y = 0.5;
  p.yaw = bike.yaw;
  knockDown(sim, Math.sin(bike.yaw) * -5, Math.cos(bike.yaw) * -5, 5);
  applyDamageToPlayer(sim, 16);
  sim.events.push({ type: 'player_hit', x: p.x, z: p.z, intensity: 10 });
  sim.toastText = 'Wipeout!';
  sim.toastTimer = 1.8;
}
function stepRoadContact(sim: WorldSimState) {
  const p = sim.player;
  for (const v of sim.vehicles) {
    if (Math.abs(v.x - p.x) > 7 || Math.abs(v.z - p.z) > 7 || v.y > 1.7) continue;
    const spec = vehicleSpec(v);
    if (p.y > spec.height) continue;
    const w = spec.width / 2,
      l = spec.length / 2;
    const contact = resolveCircleAABBCollision(p.x, p.z, 0, 0, 0.4, {
      minX: v.x - w,
      maxX: v.x + w,
      minZ: v.z - l,
      maxZ: v.z + l,
      height: spec.height,
      id: v.id,
      kind: 'wall',
      yaw: v.yaw,
    });
    const dx = contact.x - p.x,
      dz = contact.z - p.z;
    if (!dx && !dz) continue;
    p.x = contact.x;
    p.z = contact.z;
    const d = Math.hypot(dx, dz) || 1;
    const closing = (v.vx * dx + v.vz * dz) / d;
    if (closing < 3.4 || (p.carHitCooldown ?? 0) > 0) continue;
    p.carHitCooldown = 1.1;
    applyDamageToPlayer(sim, Math.min(75, Math.round((closing - 2) * 3.2)));
    const throwSpeed = Math.min(13, 3.5 + closing * 0.62),
      up = Math.min(5.4, 2.2 + closing * 0.2);
    p.boarding = undefined;
    // A bump makes him stumble, a real hit takes him off his feet.
    if (closing > 7.5) knockDown(sim, (dx / d) * throwSpeed, (dz / d) * throwSpeed, up);
    else {
      p.shoveX = (dx / d) * throwSpeed;
      p.shoveZ = (dz / d) * throwSpeed;
      p.vy = up;
      p.isGrounded = false;
    }
    cancelMelee(sim.combat);
    sim.combat.hurt = 0.4;
    sim.cameraTrauma = Math.min(1, sim.cameraTrauma + 0.55);
    sim.events.push({ type: 'player_hit', x: p.x, z: p.z, intensity: closing });
  }
}

function completeActiveMission(sim: WorldSimState, mDef: (typeof TARAZ_MISSIONS)[number]): void {
  const timeBonus = Math.round(sim.activeMission!.timeRemaining * 250);
  const totalReward = mDef.rewardKzt + timeBonus;
  sim.cashKzt += totalReward;
  sim.score += totalReward;
  sim.stats.respect = Math.min(100, sim.stats.respect + 15);
  const firstTime = !sim.completedMissionIds.includes(mDef.id);
  if (firstTime) sim.completedMissionIds.push(mDef.id);
  sim.beaconLock = mDef.id;
  sim.vehicles = sim.vehicles.filter((v) => v.aiRole !== 'target');
  sim.activeMission = null;
  sim.events.push({ type: 'mission_complete', x: sim.player.x, z: sim.player.z, intensity: 1 });

  if (firstTime && sim.completedMissionIds.length >= TARAZ_MISSIONS.length) {
    sim.phase = 'gameover';
    sim.outcome = 'victory';
    sim.toastText = `ALL TARAZ MISSIONS COMPLETE! +${totalReward.toLocaleString()} ₸`;
    sim.toastTimer = 5;
  } else {
    sim.toastText = `MISSION COMPLETE: ${mDef.title} (+${totalReward.toLocaleString()} ₸)`;
    sim.toastTimer = 4.5;
  }
}

function placeName(p: { x: number; z: number }) {
  const room = currentRoom(p);
  if (room) return room.name;
  const street = getStreetNameAt(p.x, p.z);
  return street === 'Taraz' || street === 'Aulie-Ata East Bank' ? (placeAt(p.x, p.z) ?? street) : street;
}
export function buildHudSnapshot(sim: WorldSimState): HudSnapshot {
  const car = getPlayerVehicle(sim);
  const speedMs = Math.hypot(sim.player.vx, sim.player.vz);
  const speedKmh = Math.round(speedMs * 3.6);

  let gear = 'N';
  if (car) {
    const fx = Math.sin(car.yaw);
    const fz = Math.cos(car.yaw);
    const fwd = car.vx * fx + car.vz * fz;
    if (fwd < -0.6) gear = 'R';
    else gear = String(gearAt(speedKmh));
  }

  let nearbyVehiclePrompt: string | null = null;
  if (!car) {
    const v = accessibleCar(sim);
    if (v) nearbyVehiclePrompt = `[F] Enter ${vehicleSpec(v).name}`;
  }

  let nearbyMissionPrompt: string | null = null;
  let activeMissionView: HudSnapshot['activeMission'] = null;

  if (sim.activeMission) {
    const mDef = TARAZ_MISSIONS.find((m) => m.id === sim.activeMission?.missionId);
    if (mDef) {
      if (mDef.type === 'interceptor') {
        const target = sim.vehicles.find((v) => v.id === sim.activeMission?.targetVehicleId);
        activeMissionView = {
          title: mDef.title,
          objectiveText: `Ram Rogue Coupe (${sim.activeMission.targetHits}/${sim.activeMission.targetHitsRequired} hits)`,
          timeRemaining: sim.activeMission.timeRemaining,
          checkpointX: target?.x ?? mDef.startX,
          checkpointZ: target?.z ?? mDef.startZ,
          progressLabel: `${sim.activeMission.targetHits}/${sim.activeMission.targetHitsRequired}`,
        };
      } else {
        const cp = mDef.checkpoints[sim.activeMission.checkpointIndex];
        activeMissionView = {
          title: mDef.title,
          objectiveText: cp ? `Drive to ${cp.label}` : 'Completing...',
          timeRemaining: sim.activeMission.timeRemaining,
          checkpointX: cp?.x ?? sim.player.x,
          checkpointZ: cp?.z ?? sim.player.z,
          progressLabel: `${sim.activeMission.collectedCount}/${sim.activeMission.totalCount}`,
        };
      }
    }
  } else {
    for (const m of TARAZ_MISSIONS) {
      if (sim.completedMissionIds.includes(m.id)) continue;
      const d = Math.hypot(m.startX - sim.player.x, m.startZ - sim.player.z);
      if (d < 16) {
        nearbyMissionPrompt = `Mission Beacon: ${m.title}`;
        break;
      }
    }
  }

  const { lat, lng } = worldToLatLng(sim.player.x, sim.player.z);
  const nearRaceStart = Boolean(
    car &&
    Math.hypot(car.x - TARAZ_STREET_RACE_START.x, car.z - TARAZ_STREET_RACE_START.z) <=
      TARAZ_STREET_RACE_START.radius
  );
  const sideJobKind =
    car?.specId === 'taraz_taxi'
      ? 'Taxi Fare'
      : car?.specId === 'taraz_ambulance'
        ? 'Paramedic Rescue'
        : car?.specId === 'patrol_cruiser'
          ? 'Vigilante Patrol'
          : nearRaceStart
            ? 'Taraz Street Race'
            : null;
  const squadNames = sim.npcs.filter((n) => n.recruited).map((n) => n.name);

  return {
    street: streetHud(sim),
    phase: sim.phase,
    outcome: sim.outcome,
    cashKzt: sim.cashKzt,
    score: sim.score,
    missionsCompleted: sim.completedMissionIds.length,
    totalMissions: TARAZ_MISSIONS.length,
    police: policeHud(sim),
    wantedLevel: sim.wantedLevel,
    wantedHeat: Math.round(sim.wantedHeat),
    speedKmh,
    gear,
    isDrifting: car ? car.isDrifting : false,
    isBoosting: Boolean(car?.boosting),
    nitroPct: car ? Math.round(car.nitro) : 0,
    swimming: inWater(sim.player),
    inVehicle: Boolean(car),
    vehicleName: car ? vehicleSpec(car).name : 'Nurislam · On Foot',
    vehicleHp: car ? Math.round(car.hp) : 0,
    vehicleMaxHp: car ? car.maxHp : 100,
    playerHp: Math.round(sim.player.hp),
    playerMaxHp: sim.player.maxHp,
    playerArmor: Math.round(sim.player.armor),
    playerMaxArmor: sim.player.maxArmor,
    stats: { ...sim.stats },
    stuntsLanded: sim.stuntsLanded,
    sideJobsCompleted: sim.sideJobsCompleted,
    timeOfDayHours: sim.timeOfDayHours,
    timeOfDayLabel: formatGameClock(sim.timeOfDayHours),
    radioStationName: sim.radioStationName,
    radioBannerTimer: sim.radioBannerTimer,
    nearbyVehiclePrompt,
    nearbyMissionPrompt,
    nearbyInteractPrompt: car ? null : getNearbyInteractPrompt(sim.player.x, sim.player.z, sim.npcs),
    nearbySquadPrompt: car ? null : getNearbySquadPrompt(sim.player.x, sim.player.z, sim.npcs),
    canToggleSideJob: Boolean(sideJobKind || sim.sideJob),
    sideJobTogglePrompt: sim.sideJob
      ? `[T] End ${sim.sideJob.kind.toUpperCase()}`
      : sideJobKind
        ? `[T] Start ${sideJobKind}`
        : null,
    sideJob: sim.sideJob ? { ...sim.sideJob } : null,
    squadNames,
    collectiblesFound: sim.collectedIds.length,
    totalCollectibles: TARAZ_COLLECTIBLES.length,
    respawnBanner: sim.respawnBanner ? { ...sim.respawnBanner } : null,
    stuntBanner: sim.stuntBanner ? { ...sim.stuntBanner } : null,
    isSitting: !car && sim.player.isSitting,
    isJumping: !car && (!sim.player.isGrounded || sim.player.y > 0.05),
    combat: combatHud(sim),
    isPunching: !car && !!sim.combat.swing,
    streetName: placeName(sim.player),
    playerX: sim.player.x,
    playerZ: sim.player.z,
    playerYaw: sim.player.yaw,
    playerLat: lat,
    playerLng: lng,
    activeMission: activeMissionView,
    customWaypoint: sim.customWaypoint,
    radarVehicles: sim.vehicles
      .filter((v) => !v.occupiedByPlayer && v.hp > 0)
      .map((v) => ({
        x: v.x,
        z: v.z,
        isBus: v.specId === 'city_bus',
        checkpoint: v.patrol?.block,
        passive: v.specId === 'patrol_cruiser' && v.aiRole === 'traffic',
        role: v.aiRole === 'none' ? 'traffic' : v.aiRole,
      })),
    radarMissions: TARAZ_MISSIONS.map((m) => ({
      id: m.id,
      title: m.title,
      x: m.startX,
      z: m.startZ,
      completed: sim.completedMissionIds.includes(m.id),
    })),
    radarNpcs: sim.npcs
      .filter((n) => !n.inPlayerVehicle && !n.isDead)
      .map((n) => ({
        id: n.id,
        name: n.name,
        x: n.x,
        z: n.z,
        isOfficer: !!n.officer,
        isFriend: n.role === 'friend',
        recruited: n.recruited,
      })),
    activeDialogue: sim.activeDialogue,
    toastText: sim.toastText,
  };
}
