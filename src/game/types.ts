import type { Stay } from './gatherings';
export type GamePhase = 'title' | 'intro' | 'playing' | 'paused' | 'gameover';

export type GameOutcome = 'none' | 'victory' | 'wrecked' | 'busted';

export type VehicleArchetypeId =
  | 'silk_sedan'
  | 'taraz_taxi'
  | 'steppe_suv'
  | 'tolebi_gt'
  | 'patrol_cruiser'
  | 'hatch_sport'
  | 'steppe_pickup'
  | 'marshrutka_van'
  | 'bazaar_delivery'
  | 'silk_racer'
  | 'city_bus'
  | 'taraz_ambulance'
  | 'steppe_bike'
  | 'city_bmx';

export interface VehicleHandlingSpec {
  id: VehicleArchetypeId;
  name: string;
  kazakhTag: string;
  primaryColor: number;
  accentColor: number;
  length: number;
  width: number;
  height: number;
  mass: number;
  maxSpeed: number; // m/s (1 m/s = 3.6 km/h)
  reverseSpeed: number;
  accelForce: number;
  brakeForce: number;
  turnRate: number; // rad/s peak
  grip: number; // lateral damping (higher = grippier)
  driftGrip: number; // lateral damping under handbrake/slip
  maxHp: number;
  isTaxi?: boolean;
  isPolice?: boolean;
  twoWheels?: boolean;
}

export interface VehicleState {
  division?: import('./response').Division;
  patrol?: import('./police').Patrol;
  id: string;
  specId: VehicleArchetypeId;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number; // radians; 0 = +Z, Math.PI/2 = +X
  angularVel: number;
  steerAngle: number;
  wheelSpin: number;
  rollAngle: number;
  pitchAngle: number;
  hp: number;
  maxHp: number;
  nitro: number; // 0..100
  customColor: number | null;
  airTime: number;
  hydraulicBounce: number;
  isDrifting: boolean;
  driftIntensity: number; // 0..1
  braking: boolean;
  throttle: number; // -1..1
  occupiedByPlayer: boolean;
  aiRole: 'none' | 'traffic' | 'police' | 'target' | 'racer';
  aiWaypointIdx: number;
  aiSpeedTarget: number;
  flashTimer: number;
  /** True only while nitro is really burning. */
  boosting?: boolean;
  ambient?: import('./traffic').AmbientRoute;
  driver?: import('./traffic').Driver;
  /** Seconds until a burning engine explodes. */
  burn?: number;
  wreck?: { age: number; role: 'none' | 'traffic' };
  /** Parked and untouched: the physics leaves it out until something happens to it. */
  rest?: boolean;
  /** What the driver does now, and the seconds since he last thought about it. */
  drive?: { throttle: number; steer: number; handbrake: boolean };
  lag?: number;
  /** Dents, broken parts and hurt machinery. A sound vehicle has none. See damage/. */
  damage?: import('./damage/state').Damage;
  tune?: import('./market').Tune;
  /** Wet or icy road under the player's car, 1 = dry. */
  gripScale?: number;
  /** Set when a street racer crosses the finish line. */
  raceDone?: boolean;
}

export interface PlayerFootState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  hp: number;
  maxHp: number;
  armor: number;
  maxArmor: number;
  walkCycle: number;
  isGrounded: boolean;
  isSitting: boolean;
  isSprinting?: boolean;
  sitBenchLabel: string | null;
  greetTimer: number;
  inVehicleId: string | null;
  /** Velocity left over from being hit by a car. */
  shoveX?: number;
  shoveZ?: number;
  carHitCooldown?: number;
  /** Weight of the body: run-up, take-off and landing. See footing.ts. */
  footing?: import('./footing').Footing;
  /** On the way into or out of a vehicle. */
  /** On the way to a bench. */
  resting?: import('./resting').Resting;
  boarding?: import('./boarding').Boarding;
  /** Knocked over: seconds since, and seconds until he is back on his feet. */
  tumble?: { age: number; left: number; car?: string };
}

export type NpcRole = 'friend' | 'citizen';

export type NpcAppearanceId =
  | 'officer'
  | 'crew_talas'
  | 'crew_cobra'
  | 'crew_wolf'
  | 'bekzat'
  | 'dimash'
  | 'damir'
  | 'citizen_amber'
  | 'citizen_teal'
  | 'citizen_burgundy'
  | 'citizen_slate'
  | 'citizen_sand'
  | 'citizen_navy';

export interface NpcState {
  /** Squad member running to keep up. */
  hurrying?: boolean;
  officer?: import('./police').Officer;
  gang?: import('./crew').Member;
  routeId?: number;
  impact?: import('./combat').Impact;
  reaction?: import('./combat').Reaction;
  /** Climbing out of a vehicle at this moment, with the seconds that are left. */
  emerging?: { car: string; left: number };
  /** Somebody who keeps to one place, alone or in conversation. */
  stay?: Stay;
  /** Seconds of walking left before a passer-by stops for a moment. */
  stroll?: number;
  id: string;
  name: string;
  role: NpcRole;
  roleLabel: string;
  appearance: NpcAppearanceId;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  rotX: number;
  rotZ: number;
  walkCycle: number;
  speed: number;
  waypoints: Array<{ x: number; z: number }>;
  waypointIdx: number;
  pauseTimer: number;
  greetPauseTimer: number;
  knockdownTimer: number;
  hp: number;
  maxHp: number;
  isDead: boolean;
  deathTimer: number;
  recruited: boolean;
  inPlayerVehicle: boolean;
  speakCooldown: number;
  lineIndex: number;
  lines: string[];
}

export interface PlayerStats {
  respect: number; // 0..100
  stamina: number; // 0..100
  muscle: number; // 0..100
}

export interface PayNSprayDef {
  id: string;
  name: string;
  x: number;
  z: number;
  radius: number;
}

export interface StuntRampDef {
  id: string;
  label: string;
  x: number;
  z: number;
  yaw: number;
  width: number;
  length: number;
  height: number;
}

export interface CollectibleDef {
  id: string;
  label: string;
  x: number;
  z: number;
}

export type CityPickupKind = 'bribe' | 'armor' | 'health';

export interface CityPickupDef {
  id: string;
  kind: CityPickupKind;
  label: string;
  x: number;
  z: number;
}

export interface CityPickupState {
  id: string;
  kind: CityPickupKind;
  cooldown: number;
}

export interface SideJobState {
  kind: 'taxi' | 'ambulance' | 'vigilante' | 'race';
  stage: 'pickup' | 'dropoff' | 'chase' | 'checkpoint';
  targetX: number;
  targetZ: number;
  targetLabel: string;
  completedCount: number;
  totalCheckpoints?: number;
  /** Live place in a street race, 1 = leading. */
  place?: number;
  timeRemaining: number;
}

export interface ActiveNpcDialogue {
  npcId: string;
  speakerName: string;
  roleLabel: string;
  isFriend: boolean;
  text: string;
  remainingSec: number;
}

export interface AABB {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  height: number;
  kind: 'building' | 'landmark' | 'wall' | 'water';
  label?: string;
  yaw?: number;
}

export interface RoundaboutDef {
  id: string;
  name: string;
  x: number;
  z: number;
  innerRadius: number;
  outerRadius: number;
}

export interface RiverBridgeDef {
  id: string;
  name: string;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  width: number;
}

export interface RoadSegment {
  id: string;
  name: string;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  width: number;
  lanes: number;
  isBridge?: boolean;
}

export interface TarazLandmark {
  id: string;
  name: string;
  kazakhName: string;
  district: string;
  description: string;
  x: number;
  z: number;
  lat: number;
  lng: number;
  radius: number;
}

export type MissionType = 'courier' | 'supply_run' | 'interceptor' | 'time_trial';

export interface MissionCheckpoint {
  id: string;
  label: string;
  x: number;
  z: number;
  radius: number;
}

export interface MissionDef {
  id: string;
  title: string;
  subtitle: string;
  district: string;
  type: MissionType;
  rewardKzt: number;
  timeLimitSec: number;
  startX: number;
  startZ: number;
  checkpoints: MissionCheckpoint[];
}

export interface ActiveMissionState {
  missionId: string;
  checkpointIndex: number;
  collectedCount: number;
  totalCount: number;
  timeRemaining: number;
  targetVehicleId: string | null;
  targetHits: number;
  targetHitsRequired: number;
}

export interface InputState {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  handbrake: boolean;
  descend?: boolean;
  sprint: boolean;
  /** Stroll instead of jogging. */
  walk?: boolean;
  interactJustPressed: boolean;
  jumpJustPressed?: boolean;
  sitJustPressed?: boolean;
  talkJustPressed?: boolean;
  squadJustPressed?: boolean;
  sideJobJustPressed?: boolean;
  hydraulicsJustPressed?: boolean;
  hitJustPressed?: boolean;
  heavyJustPressed?: boolean;
  focus?: boolean;
  guard?: boolean;
  /** Trigger held. */
  fire?: boolean;
  /** Sights up. */
  aim?: boolean;
  /** Mouse aiming: use aimYaw and aimPitch instead of locking on. */
  precise?: boolean;
  aimYaw?: number;
  aimPitch?: number;
  /** Direction the camera faces, for drive-by shooting. */
  viewYaw?: number;
  weaponSlot?: number;
  weaponStep?: number;
  beat?: import('./contest').Beat;
}

export interface SimEvent {
  melee?: boolean;
  type:
    | 'collision_light'
    | 'collision_heavy'
    | 'checkpoint'
    | 'mission_complete'
    | 'mission_fail'
    | 'wanted_up'
    | 'patrol_shot'
    | 'enter_vehicle'
    | 'exit_vehicle'
    | 'target_hit'
    | 'pedestrian_hit'
    | 'pedestrian_dead'
    | 'melee_swing'
    | 'stunt_bonus'
    | 'collectible'
    | 'respray'
    | 'busted'
    | 'wasted'
    | 'sidejob_complete'
    | 'pickup'
    | 'hydraulics'
    | 'horn'
    | 'player_hit'
    | 'gunshot'
    | 'dry_fire'
    | 'ricochet'
    | 'explosion'
    | 'crash'
    | 'scrape'
    | 'part_loose'
    | 'part_off'
    | 'glass'
    | 'tyre'
    | 'war'
    | 'turf_won'
    | 'tag'
    | 'purchase';
  y?: number;
  x: number;
  z: number;
  intensity: number;
  /** Blasts: how large they look, 1 is a car, and the paint of the car that blew up. */
  size?: number;
  paint?: number;
  /** Crashes: depth of the dent in metres, 1 minor to 4 extreme, and the part or pane that broke. */
  depth?: number;
  grade?: 0 | 1 | 2 | 3 | 4;
  part?: number;
  /** Bullets: what was struck, which way its surface faces, and on which car it is. */
  surface?: import('./surfaces').Surface;
  nx?: number;
  ny?: number;
  nz?: number;
  car?: string;
}

export interface HudSnapshot {
  street: import('./street').StreetHud;
  swimming: boolean;
  phase: GamePhase;
  outcome: GameOutcome;
  cashKzt: number;
  score: number;
  missionsCompleted: number;
  totalMissions: number;
  police: ReturnType<typeof import('./police').policeHud>;
  wantedLevel: number; // 0..6
  wantedHeat: number; // 0..130
  speedKmh: number;
  gear: string;
  isDrifting: boolean;
  isBoosting: boolean;
  nitroPct: number;
  inVehicle: boolean;
  vehicleName: string;
  vehicleHp: number;
  vehicleMaxHp: number;
  playerHp: number;
  playerMaxHp: number;
  playerArmor: number;
  playerMaxArmor: number;
  stats: PlayerStats;
  stuntsLanded: number;
  sideJobsCompleted: number;
  timeOfDayHours: number;
  timeOfDayLabel: string;
  radioStationName: string;
  radioBannerTimer: number;
  nearbyVehiclePrompt: string | null;
  nearbyMissionPrompt: string | null;
  nearbyInteractPrompt: string | null;
  nearbySquadPrompt: string | null;
  canToggleSideJob: boolean;
  sideJobTogglePrompt: string | null;
  sideJob: SideJobState | null;
  squadNames: string[];
  collectiblesFound: number;
  totalCollectibles: number;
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
  isSitting: boolean;
  isJumping: boolean;
  isPunching: boolean;
  combat: ReturnType<typeof import('./combat').combatHud>;
  streetName: string;
  playerX: number;
  playerZ: number;
  playerYaw: number;
  playerLat: number;
  playerLng: number;
  activeMission: {
    title: string;
    objectiveText: string;
    timeRemaining: number;
    checkpointX: number;
    checkpointZ: number;
    progressLabel: string;
  } | null;
  customWaypoint: {
    label: string;
    x: number;
    z: number;
  } | null;
  radarVehicles: Array<{
    isBus?: boolean;
    checkpoint?: boolean;
    passive?: boolean;
    x: number;
    z: number;
    role: 'traffic' | 'police' | 'target' | 'racer';
  }>;
  radarMissions: Array<{
    id: string;
    title: string;
    x: number;
    z: number;
    completed: boolean;
  }>;
  radarNpcs: Array<{
    id: string;
    name: string;
    x: number;
    z: number;
    isOfficer: boolean;
    isFriend: boolean;
    recruited: boolean;
  }>;
  activeDialogue: ActiveNpcDialogue | null;
  toastText: string | null;
}
