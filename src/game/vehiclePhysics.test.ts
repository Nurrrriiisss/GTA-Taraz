import { ARRIVAL_START, INTRO_LENGTH } from './introTiming';
import { collisionIndex } from './spatial';
import { roadsByCell } from './tarazMapData';
import * as THREE from 'three';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addWantedHeat,
  applyDamageToPlayer,
  buildHudSnapshot,
  createInitialSimState,
  finishIntro,
  getPlayerVehicle,
  startMission,
  stepIntroCutscene,
  stepSimulation,
  stepVehicleKinematics,
  toggleSideJob,
  triggerHydraulics,
} from './vehiclePhysics';
import {
  buildCollisionAABBs,
  doAABBsOverlap,
  doesAABBOverlapRoad,
  doesBoxOverlapRoad,
  getTalasRiverCenterX,
  isPointInTalasRiver,
  latLngToWorld,
  SIDEJOB_DESTINATIONS,
  TALAS_RIVER_BRIDGES,
  TARAZ_BENCHES,
  TARAZ_BUILDINGS,
  TARAZ_COLLECTIBLES,
  TARAZ_COURTYARDS,
  LOCAL_PLACES,
  TARAZ_MISSIONS,
  TARAZ_PAYNSPRAYS,
  TARAZ_PICKUPS,
  TARAZ_ROADS,
  TARAZ_STREET_RACE_CHECKPOINTS,
  TARAZ_STREET_RACE_START,
  TARAZ_STREETLIGHTS,
  TARAZ_STUNT_RAMPS,
  TARAZ_TREES,
  TARAZ_URBAN_PROPS,
  TARAZ_VENUES,
  TRAFFIC_LOOP_WAYPOINTS,
  VEHICLE_SPECS,
  worldToLatLng,
} from './tarazMapData';
import {
  buildInstancedParkBenches,
  buildInstancedUrbanProps,
  buildVehicleMesh,
  buildPlayerCharacterMesh,
  buildNpcCharacterMesh,
  createArchitecturalBoxGeometry,
  NPC_APPEARANCES,
} from './models';
import { fromCar } from './bodywork';
import { getIn, getOut } from './testkit';
import type { InputState } from './types';

const IDLE_INPUT: InputState = {
  forward: false,
  backward: false,
  left: false,
  right: false,
  handbrake: false,
  sprint: false,
  interactJustPressed: false,
};

test('Taraz GPS coordinate projection round-trips accurately', () => {
  for (const lm of LOCAL_PLACES) {
    const { lat, lng } = worldToLatLng(lm.x, lm.z);
    const back = latLngToWorld(lat, lng);
    assert.ok(Math.abs(back.x - lm.x) < 0.01, `X mismatch for ${lm.name}`);
    assert.ok(Math.abs(back.z - lm.z) < 0.01, `Z mismatch for ${lm.name}`);
  }
});

test('Vehicle accelerates forward down Baluan Sholak Ave and survives idle frames', () => {
  const sim = createInitialSimState('playing');
  const startCar = getPlayerVehicle(sim)!;
  const startX = startCar.x;
  const startZ = startCar.z;

  // Survive 2 seconds with zero input
  for (let i = 0; i < 60; i++) {
    stepSimulation(sim, IDLE_INPUT, 1 / 30);
  }
  assert.equal(sim.phase, 'playing');
  assert.ok(Math.abs(startCar.x - startX) < 0.05 && Math.abs(startCar.z - startZ) < 0.05);

  // Accelerate along Baluan Sholak Ave ENE
  const driveInput: InputState = { ...IDLE_INPUT, forward: true };
  for (let i = 0; i < 90; i++) {
    stepSimulation(sim, driveInput, 1 / 30);
  }
  const speed = Math.hypot(startCar.vx, startCar.vz);
  const travel = Math.hypot(startCar.x - startX, startCar.z - startZ);
  assert.ok(speed > 18, `Expected speed > 18 m/s, got ${speed}`);
  assert.ok(travel > 20 && startCar.x > startX + 18, 'Car should advance along Baluan Sholak Avenue');
});

test('Handbrake steering induces controllable drift lateral slip', () => {
  const sim = createInitialSimState('playing');
  const car = getPlayerVehicle(sim)!;
  car.vx = 24;
  car.vz = 0;

  for (let i = 0; i < 18; i++) {
    stepVehicleKinematics(car, 0.4, 1, true, 1 / 60);
  }
  assert.equal(car.isDrifting, true, 'Car should enter drift state under handbrake turn');
  assert.ok(car.driftIntensity > 0.1, 'Drift intensity should be positive');
});

test('Building AABB collision prevents tunneling and preserves playable bounds', () => {
  const sim = createInitialSimState('playing');
  const car = getPlayerVehicle(sim)!;
  const gymWall = sim.aabbs.find((b) => b.id === 'training_room')!;

  // Drive car directly into the gym facade
  car.x = gymWall.minX - 1.2;
  car.z = (gymWall.minZ + gymWall.maxZ) * 0.5;
  car.yaw = Math.PI / 2;
  car.vx = 25;
  car.vz = 0;

  for (let i = 0; i < 15; i++) {
    stepSimulation(sim, { ...IDLE_INPUT, forward: true }, 1 / 60);
  }
  assert.ok(car.x <= gymWall.minX, 'Car must not tunnel inside building AABB');
  assert.ok(car.hp < car.maxHp, 'High-speed wall impact should reduce vehicle HP');
});

test('Exiting and entering nearby vehicle toggles on-foot mode', () => {
  const sim = createInitialSimState('playing');
  assert.ok(getPlayerVehicle(sim) !== null);

  // Exit car. He is on foot at once, and has his hands free about a second later.
  const car = getPlayerVehicle(sim)!;
  assert.ok(getOut(sim) < 1.5);
  assert.equal(getPlayerVehicle(sim), null);
  // The driver's door is on the left.
  assert.ok(fromCar(car, sim.player).x > VEHICLE_SPECS[car.specId].width / 2);

  // Walk forward a short step, then re-enter car
  stepSimulation(sim, { ...IDLE_INPUT, forward: true }, 0.1);
  assert.ok(getIn(sim) < 2.5);
  assert.equal(getPlayerVehicle(sim), car);
});

test('Mission checkpoints complete mission, award KZT, and advance to victory', () => {
  const sim = createInitialSimState('playing');
  const m1 = TARAZ_MISSIONS[0];
  assert.equal(startMission(sim, m1.id), true);

  const car = getPlayerVehicle(sim)!;
  for (const cp of m1.checkpoints) {
    car.x = cp.x;
    car.z = cp.z;
    stepSimulation(sim, IDLE_INPUT, 1 / 60);
  }

  assert.equal(sim.activeMission, null);
  assert.ok(sim.completedMissionIds.includes(m1.id));
  assert.ok(sim.cashKzt > 25000 + m1.rewardKzt);

  // Complete remaining missions to reach Victory
  for (const m of TARAZ_MISSIONS.slice(1)) {
    startMission(sim, m.id);
    if (m.type === 'interceptor') {
      const target = sim.vehicles.find((v) => v.aiRole === 'target')!;
      target.hp = 0;
      stepSimulation(sim, IDLE_INPUT, 1 / 60);
    } else {
      for (const cp of m.checkpoints) {
        car.x = cp.x;
        car.z = cp.z;
        stepSimulation(sim, IDLE_INPUT, 1 / 60);
      }
    }
  }
  assert.equal(sim.phase, 'gameover');
  assert.equal(sim.outcome, 'victory');
});

test('5-Star Wanted escalates and wrecked vehicle triggers Silk Road Wasted respawn', () => {
  const sim = createInitialSimState('playing');
  addWantedHeat(sim, 45);
  assert.equal(sim.wantedLevel, 2);

  addWantedHeat(sim, 55);
  assert.equal(sim.wantedLevel, 5);
  for (let i = 0; i < 140; i++) {
    stepSimulation(sim, IDLE_INPUT, 0.05);
  }
  const policeCount = sim.vehicles.filter((v) => v.aiRole === 'police').length;
  assert.equal(policeCount, 3, 'Wanted level 4-5 should deploy 3 police cruisers');

  const car = getPlayerVehicle(sim)!;
  car.hp = 0;
  stepSimulation(sim, IDLE_INPUT, 1 / 60);
  assert.equal(sim.phase, 'playing', 'Silk Road respawn keeps gameplay flowing');
  assert.equal(sim.wantedLevel, 0, 'Wasted respawn clears Wanted stars');
  assert.equal(sim.respawnBanner?.kind, 'wasted');
  assert.equal(getPlayerVehicle(sim), null);

  const snap = buildHudSnapshot(sim);
  assert.equal(snap.respawnBanner?.kind, 'wasted');
});

test('The train stages both friends on the platform before the player takes control', () => {
  const sim = createInitialSimState('intro');
  assert.equal(sim.phase, 'intro');
  assert.equal(stepIntroCutscene(sim, ARRIVAL_START + 1.21), false);
  assert.equal(sim.player.inVehicleId, null);

  const dimash = sim.npcs.find((n) => n.id === 'npc_dimash')!;
  const damir = sim.npcs.find((n) => n.id === 'npc_damir')!;
  assert.ok(
    Math.hypot(dimash.x - sim.player.x, dimash.z - sim.player.z) < 3.0,
    'Dimash must arrive beside Nurislam'
  );
  assert.ok(damir.greetPauseTimer > 0, 'Damir must perform welcome wave animation during arrival');

  // Finish or complete remaining intro
  finishIntro(sim);
  assert.equal(sim.phase, 'playing');
  const snap = buildHudSnapshot(sim);
  assert.equal(snap.nearbyVehiclePrompt, null);
  assert.ok(Math.hypot(sim.player.x - dimash.x, sim.player.z - dimash.z) < 3);
  assert.equal(getPlayerVehicle(sim), null);
});

test('Taraz city buildings never overlap roads, river, or each other', () => {
  const boxes = buildCollisionAABBs();
  const ids = new Set(boxes.map((b) => b.id));
  for (const b of TARAZ_BUILDINGS) {
    assert.ok(ids.has(b.id));
    assert.equal(isPointInTalasRiver(b.x, b.z), false, b.id);
  }
  // Rotated building-to-road and pairwise SAT checks run in the map integrity test below.
  assert.ok(
    TARAZ_BUILDINGS.length >= 45,
    `Expected dense real Taraz blocks >= 45 buildings, got ${TARAZ_BUILDINGS.length}`
  );
});

test('Bekzat, Dimash & Damir at Railway, and citizens walk freely without overlaps', () => {
  const sim = createInitialSimState('playing');
  const bekzat = sim.npcs.find((n) => n.name === 'Bekzat');
  const dimash = sim.npcs.find((n) => n.name === 'Dimash');
  const damir = sim.npcs.find((n) => n.name === 'Damir');
  assert.ok(bekzat && bekzat.role === 'friend', 'Bekzat must be present as student friend');
  assert.ok(dimash && dimash.role === 'friend', 'Dimash must be present as student friend');
  assert.ok(damir && damir.role === 'friend', 'Damir must be present as friend');
  assert.ok(dimash.z >= 500, 'Dimash should be at the arrival area');
  assert.ok(damir.z >= 500, 'Damir should be at the arrival area');
  assert.ok(sim.npcs.length >= 8, 'City should have at least eight named walkers before streaming crowds');

  // Verify every NPC patrol endpoint is clear of all building/landmark OBBs & Talas River
  for (const npc of sim.npcs) {
    for (const wp of npc.waypoints) {
      assert.equal(isPointInTalasRiver(wp.x, wp.z), false, `NPC ${npc.id} waypoint is in Talas River`);
      for (const box of sim.aabbs) {
        const yaw = box.yaw ?? 0;
        const cx = (box.minX + box.maxX) * 0.5;
        const cz = (box.minZ + box.maxZ) * 0.5;
        const hx = (box.maxX - box.minX) * 0.5 + 0.3;
        const hz = (box.maxZ - box.minZ) * 0.5 + 0.3;
        const dx = wp.x - cx;
        const dz = wp.z - cz;
        const cos = yaw !== 0 ? Math.cos(yaw) : 1;
        const sin = yaw !== 0 ? Math.sin(yaw) : 0;
        const lx = yaw !== 0 ? dx * cos - dz * sin : dx;
        const lz = yaw !== 0 ? dx * sin + dz * cos : dz;
        const inside = Math.abs(lx) <= hx && Math.abs(lz) <= hz;
        assert.equal(inside, false, `NPC ${npc.id} waypoint overlaps AABB ${box.id}`);
      }
    }
  }

  // Advance simulation briefly and verify NPCs walk & swing limbs
  const bekzatStartZ = bekzat.z;
  for (let i = 0; i < 45; i++) {
    stepSimulation(sim, IDLE_INPUT, 1 / 30);
  }
  assert.notEqual(bekzat.z, bekzatStartZ, 'Bekzat should walk along the pavement');
  assert.ok(bekzat.walkCycle > 0, 'NPC walkCycle should advance as they walk');
});

test('Friends greet & interact while street citizens walk without interaction triggers', () => {
  const sim = createInitialSimState('playing');
  const bekzat = sim.npcs.find((n) => n.name === 'Bekzat')!;
  const dimash = sim.npcs.find((n) => n.name === 'Dimash')!;
  const damir = sim.npcs.find((n) => n.name === 'Damir')!;
  const citizen = sim.npcs.find((n) => n.role === 'citizen')!;
  const car = getPlayerVehicle(sim)!;

  // Crossing near a street citizen must NOT trigger dialogue or [E] talk prompt
  car.x = citizen.x - 2.0;
  car.z = citizen.z;
  car.vx = 0;
  car.vz = 0;
  stepSimulation(sim, IDLE_INPUT, 1 / 30);
  assert.equal(sim.activeDialogue, null, 'Street citizens must not auto-trigger dialogue');

  // Exit car beside citizen: no citizen [E] prompt
  getOut(sim);
  sim.player.x = citizen.x;
  sim.player.z = citizen.z + 1.5;
  let snap = buildHudSnapshot(sim);
  assert.equal(
    snap.nearbyInteractPrompt?.includes(citizen.name) ?? false,
    false,
    'Street citizens must not expose [E] talk prompt'
  );

  // Move beside Damir -> greets as friend
  sim.player.x = damir.x - 2.5;
  sim.player.z = damir.z;
  stepSimulation(sim, IDLE_INPUT, 1 / 30);
  snap = buildHudSnapshot(sim);
  assert.equal(snap.activeDialogue?.speakerName, 'Damir');
  assert.equal(snap.activeDialogue?.isFriend, true);

  // Move beside Dimash -> greets as friend
  sim.player.x = dimash.x - 2.5;
  sim.player.z = dimash.z;
  stepSimulation(sim, IDLE_INPUT, 1 / 30);
  snap = buildHudSnapshot(sim);
  assert.equal(snap.activeDialogue?.speakerName, 'Dimash');
  assert.equal(snap.activeDialogue?.isFriend, true);

  // Move beside Bekzat -> greets as friend
  sim.player.x = bekzat.x - 2.5;
  sim.player.z = bekzat.z;
  stepSimulation(sim, IDLE_INPUT, 1 / 30);
  snap = buildHudSnapshot(sim);
  assert.equal(snap.activeDialogue?.speakerName, 'Bekzat');
  assert.equal(snap.activeDialogue?.isFriend, true);
});

test('Nurislam can jump, sit on Taraz benches, and interact with friends and venues', () => {
  const sim = createInitialSimState('playing');
  // Exit car onto the arrival area
  getOut(sim);
  assert.equal(getPlayerVehicle(sim), null);

  // 1. Jump with [Space]
  stepSimulation(sim, { ...IDLE_INPUT, jumpJustPressed: true }, 1 / 30);
  // The knees bend for a tenth of a second before he takes off.
  assert.equal(sim.player.isGrounded, true);
  for (let i = 0; i < 4; i++) stepSimulation(sim, IDLE_INPUT, 1 / 30);
  assert.equal(sim.player.isGrounded, false);
  for (let i = 0; i < 6; i++) {
    stepSimulation(sim, IDLE_INPUT, 1 / 30);
  }
  assert.ok(sim.player.y > 0.5, 'Nurislam should rise into the air while jumping');
  for (let i = 0; i < 30; i++) {
    stepSimulation(sim, IDLE_INPUT, 1 / 30);
  }
  assert.equal(sim.player.y, 0);
  assert.equal(sim.player.isGrounded, true);

  // 2. Sit on a street bench and stand up when walking
  const bench = TARAZ_BENCHES.find((b) => b.id === 'bench_vokzal_w')!;
  sim.player.x = bench.x + 1.0;
  sim.player.z = bench.z;
  stepSimulation(sim, { ...IDLE_INPUT, sitJustPressed: true }, 1 / 30);
  // He steps up to it and turns round first, without a jump.
  assert.equal(sim.player.isSitting, false);
  for (let i = 0; i < 60 && !sim.player.isSitting; i++) {
    const { x, z } = sim.player;
    stepSimulation(sim, IDLE_INPUT, 1 / 30);
    if (!sim.player.isSitting) assert.ok(Math.hypot(sim.player.x - x, sim.player.z - z) < 0.2);
  }
  assert.equal(sim.player.isSitting, true);
  assert.equal(sim.player.sitBenchLabel, bench.label);
  assert.equal(sim.player.x, bench.x);

  // Moving forward stands Nurislam up automatically
  stepSimulation(sim, { ...IDLE_INPUT, forward: true }, 1 / 30);
  assert.equal(sim.player.isSitting, false);

  // 3. Interact [E] with student friend Bekzat
  const bekzat = sim.npcs.find((n) => n.name === 'Bekzat')!;
  sim.player.x = bekzat.x - 2.0;
  sim.player.z = bekzat.z;
  const scoreBefore = sim.score;
  stepSimulation(sim, { ...IDLE_INPUT, talkJustPressed: true }, 1 / 30);
  assert.ok(sim.player.greetTimer > 0.5, 'Nurislam should wave during interaction');
  assert.equal(sim.activeDialogue?.speakerName, 'Bekzat');
  assert.ok(sim.score >= scoreBefore + 150);

  // 4. Interact [E] at the gym to train & upgrade stamina/muscle/maxHp
  const gym = TARAZ_VENUES.find((v) => v.id === 'venue_gym')!;
  sim.player.x = gym.x;
  sim.player.z = gym.z;
  sim.player.hp = 60;
  const cashBefore = sim.cashKzt;
  const staminaBefore = sim.stats.stamina;
  const muscleBefore = sim.stats.muscle;
  stepSimulation(sim, { ...IDLE_INPUT, talkJustPressed: true }, 1 / 30);
  assert.ok(sim.stats.stamina > staminaBefore, 'Gym workout should boost stamina');
  assert.ok(sim.stats.muscle > muscleBefore, 'Gym workout should boost muscle');
  assert.equal(sim.player.hp, sim.player.maxHp);
  assert.equal(sim.cashKzt, cashBefore - 500);
  assert.ok(sim.toastText?.includes('Gym Workout'));
});

test('All 12 vehicle archetypes meet the triangle budget and populate Taraz', () => {
  const specs = Object.values(VEHICLE_SPECS).filter((s) => !s.twoWheels);
  assert.equal(specs.length, 12);
  for (const spec of specs) {
    const n = triangles(buildVehicleMesh(spec, emptyTextures, false).root);
    assert.ok(n >= 1500 && n <= 3000, spec.id + ' ' + n);
  }

  const sim = createInitialSimState('playing');
  const presentSpecs = new Set(sim.vehicles.map((v) => v.specId));
  for (const required of [
    'city_bus',
    'silk_sedan',
    'taraz_taxi',
    'steppe_suv',
    'tolebi_gt',
    'hatch_sport',
    'steppe_pickup',
    'marshrutka_van',
    'bazaar_delivery',
    'silk_racer',
    'taraz_ambulance',
  ] as const) {
    assert.ok(presentSpecs.has(required), `Expected ${required} vehicle in Taraz world`);
  }
});

test('Hitting an NPC with a vehicle launches them airborne, grants Wanted stars, and recovers cleanly', () => {
  const sim = createInitialSimState('playing');
  const car = getPlayerVehicle(sim)!;
  const targetNpc = sim.npcs.find((n) => n.role === 'citizen')!;

  // Drive straight into the pedestrian at speed
  car.x = targetNpc.x - 2.2;
  car.z = targetNpc.z;
  car.yaw = Math.PI / 2;
  car.vx = 18;
  car.vz = 0;

  assert.equal(sim.wantedLevel, 0);
  stepSimulation(sim, { ...IDLE_INPUT, forward: true }, 1 / 30);

  assert.ok(targetNpc.y > 0.2, 'Hit pedestrian must launch airborne (y > 0.2)');
  assert.ok(targetNpc.vy > 4.0, 'Hit pedestrian must receive upward launch velocity');
  assert.ok(targetNpc.knockdownTimer > 2.5, 'Hit pedestrian must enter knockdown state');
  assert.ok(sim.wantedLevel >= 1, 'Hitting pedestrian must immediately award Wanted Star(s)');
  assert.ok(
    sim.events.some((e) => e.type === 'pedestrian_hit'),
    'Must emit pedestrian_hit event'
  );

  // Advance simulation ~4 seconds so pedestrian lands, tumbles, and stands back up
  for (let i = 0; i < 140; i++) {
    stepSimulation(sim, IDLE_INPUT, 1 / 30);
  }
  assert.equal(targetNpc.y, 0, 'Pedestrian should return to ground after landing');
  assert.equal(targetNpc.knockdownTimer, 0, 'Pedestrian should recover cleanly after knockdown');
  assert.equal(targetNpc.rotX, 0, 'Recovered pedestrian should stand upright');
});

test('Trees, streetlights, and benches act as solid colliders (no ghost pass-through)', () => {
  const sim = createInitialSimState('playing');
  const car = getPlayerVehicle(sim)!;

  // 1. Test driving into a Taraz Poplar Tree
  const [treeX, treeZ] = TARAZ_TREES[0];
  car.x = treeX - 2.4;
  car.z = treeZ;
  car.yaw = Math.PI / 2;
  car.vx = 20;
  car.vz = 0;
  const hpBeforeTree = car.hp;
  for (let i = 0; i < 20; i++) {
    stepSimulation(sim, { ...IDLE_INPUT, forward: true }, 1 / 60);
  }
  assert.ok(car.x < treeX - 0.5, `Car should stop/bounce before tree (${car.x} vs ${treeX})`);
  assert.ok(car.hp < hpBeforeTree, 'High-speed tree impact should reduce vehicle HP');

  // 2. Test driving into a Tole Bi Streetlight Pole
  const [lampX, lampZ] = TARAZ_STREETLIGHTS[0];
  car.x = lampX - 2.2;
  car.z = lampZ;
  car.yaw = Math.PI / 2;
  car.vx = 18;
  car.vz = 0;
  for (let i = 0; i < 20; i++) {
    stepSimulation(sim, { ...IDLE_INPUT, forward: true }, 1 / 60);
  }
  assert.ok(car.x < lampX - 0.2, `Car should not ghost through streetlight (${car.x} vs ${lampX})`);

  // 3. Test bench AABB exists and blocks driving straight through
  const bench = TARAZ_BENCHES[0];
  assert.ok(
    sim.aabbs.some((b) => b.id === bench.id),
    'Benches must have solid AABBs'
  );
});

test('Silk Road Pack: Nitro, Tulpar Garage, Stunt Ramps, Coins, Squad [G], Taxi [T], Clock', () => {
  const sim = createInitialSimState('playing');
  const car = getPlayerVehicle(sim)!;

  // 1. Nitro Boost accelerates faster & consumes nitro
  const carNormal = createInitialSimState('playing');
  const cNorm = getPlayerVehicle(carNormal)!;
  for (let i = 0; i < 40; i++) {
    stepSimulation(carNormal, { ...IDLE_INPUT, forward: true }, 1 / 30);
    stepSimulation(sim, { ...IDLE_INPUT, forward: true, sprint: true }, 1 / 30);
  }
  assert.ok(car.nitro < 100, 'Nitro boost should consume nitro fuel');
  assert.ok(
    Math.hypot(car.vx, car.vz) > Math.hypot(cNorm.vx, cNorm.vz),
    'Nitro boost should out-accelerate standard throttle'
  );

  // 2. Tulpar Garage repairs car, sets custom paint, refills nitro, and clears Wanted
  const pns = TARAZ_PAYNSPRAYS[0];
  addWantedHeat(sim, 60);
  car.hp = 40;
  car.nitro = 20;
  car.x = pns.x;
  car.z = pns.z;
  car.vx = 0;
  car.vz = 0;
  stepSimulation(sim, IDLE_INPUT, 1 / 30);
  assert.equal(car.hp, car.maxHp, 'Tulpar Garage should repair chassis to 100%');
  assert.equal(car.nitro, 100, 'Tulpar Garage should refill nitro');
  assert.ok(car.customColor !== null, 'Tulpar Garage should apply new custom paint color');
  assert.equal(sim.wantedLevel, 0, 'Tulpar Garage should clear Wanted Stars');

  // 3. Stunt Ramp launches car airborne and awards INSANE STUNT BONUS on landing
  const ramp = TARAZ_STUNT_RAMPS[0];
  car.x = ramp.x;
  car.z = ramp.z;
  car.yaw = ramp.yaw;
  car.vx = Math.sin(ramp.yaw) * 28;
  car.vz = Math.cos(ramp.yaw) * 28;
  let maxAirY = 0;
  const cashBeforeStunt = sim.cashKzt;
  for (let i = 0; i < 90; i++) {
    stepSimulation(sim, { ...IDLE_INPUT, forward: true }, 1 / 30);
    if (car.y > maxAirY) maxAirY = car.y;
  }
  assert.ok(maxAirY > 1.2, `Expected car to launch off stunt ramp (maxAirY=${maxAirY})`);
  assert.ok(sim.cashKzt > cashBeforeStunt, 'Landing stunt jump must award bonus cash');

  // 4. 24h Day-Night Clock advance
  const clockBefore = sim.timeOfDayHours;
  stepSimulation(sim, IDLE_INPUT, 1 / 30);
  assert.ok(sim.timeOfDayHours > clockBefore, 'Game clock must advance during simulation');

  // 5. Silk Road Coin Collectible
  const coin = TARAZ_COLLECTIBLES[0];
  const cashBeforeCoin = sim.cashKzt;
  car.x = coin.x;
  car.z = coin.z;
  car.vx = 0;
  car.vz = 0;
  sim.hitstopTimer = 0;
  stepSimulation(sim, IDLE_INPUT, 1 / 30);
  assert.ok(sim.collectedIds.includes(coin.id));
  assert.ok(sim.cashKzt >= cashBeforeCoin + 5000);

  // 6. Squad [G] recruitment & riding together
  getOut(sim); // exit car
  const dimash = sim.npcs.find((n) => n.name === 'Dimash')!;
  sim.player.x = dimash.x - 1.5;
  sim.player.z = dimash.z;
  stepSimulation(sim, { ...IDLE_INPUT, squadJustPressed: true }, 1 / 30);
  assert.equal(dimash.recruited, true, 'Dimash should join squad on [G]');
  // Re-enter nearby taxi -> Dimash rides inside player vehicle
  const taxi = sim.vehicles.find((v) => v.specId === 'taraz_taxi')!;
  sim.player.x = taxi.x + 1.5;
  sim.player.z = taxi.z;
  getIn(sim);
  stepSimulation(sim, IDLE_INPUT, 1 / 30);
  assert.equal(dimash.inPlayerVehicle, true, 'Recruited squadmate rides inside player car');

  // 7. Taxi Side-Job [T] pickup -> dropoff loop
  assert.equal(toggleSideJob(sim), true, 'Driving taxi allows starting Taxi Fare side-job');
  assert.equal(sim.sideJob?.kind, 'taxi');
  assert.equal(sim.sideJob?.stage, 'pickup');
  taxi.x = sim.sideJob!.targetX;
  taxi.z = sim.sideJob!.targetZ;
  stepSimulation(sim, IDLE_INPUT, 1 / 30);
  assert.equal(sim.sideJob?.stage, 'dropoff');
  const cashBeforeFare = sim.cashKzt;
  taxi.x = sim.sideJob!.targetX;
  taxi.z = sim.sideJob!.targetZ;
  stepSimulation(sim, IDLE_INPUT, 1 / 30);
  assert.equal(sim.sideJob?.completedCount, 1);
  assert.ok(sim.cashKzt > cashBeforeFare);
});

test('Silk Road Supplement Pack II: Hydraulics, Armor/Pickups, Safehouse & Street Race', () => {
  const sim = createInitialSimState('playing');
  const car = getPlayerVehicle(sim)!;

  // 1. Hydraulics Bounce [X]
  assert.equal(triggerHydraulics(sim), true, 'Hydraulics should bounce grounded player vehicle');
  assert.ok(car.vy > 2.0 && car.hydraulicBounce > 0.3, 'Hydraulics sets vertical pop velocity');

  // 2. Body Armor absorbs damage before Health
  sim.player.hp = 100;
  sim.player.armor = 50;
  applyDamageToPlayer(sim, 30);
  assert.equal(sim.player.armor, 20, 'Armor absorbs initial 30 damage');
  assert.equal(sim.player.hp, 100, 'HP stays intact while armor covers damage');
  applyDamageToPlayer(sim, 40);
  assert.equal(sim.player.armor, 0, 'Remaining armor depleted');
  assert.equal(sim.player.hp, 80, 'Overflow 20 damage reduces HP');

  // 3. City Pickups: Police Bribe (-25 heat), Body Armor (100), First Aid (maxHp)
  const bribe = TARAZ_PICKUPS.find((p) => p.kind === 'bribe')!;
  const armorPickup = TARAZ_PICKUPS.find((p) => p.kind === 'armor')!;
  const healthPickup = TARAZ_PICKUPS.find((p) => p.kind === 'health')!;
  addWantedHeat(sim, 40);
  const heatBeforeBribe = sim.wantedHeat;
  car.x = bribe.x;
  car.z = bribe.z;
  car.vx = 0;
  car.vz = 0;
  stepSimulation(sim, IDLE_INPUT, 1 / 30);
  assert.ok(sim.wantedHeat <= heatBeforeBribe - 25, 'Bribe star reduces wanted heat');

  sim.player.armor = 0;
  car.x = armorPickup.x;
  car.z = armorPickup.z;
  stepSimulation(sim, IDLE_INPUT, 1 / 30);
  assert.equal(sim.player.armor, 100, 'Body Armor pickup restores armor to 100');

  sim.player.hp = 45;
  car.x = healthPickup.x;
  car.z = healthPickup.z;
  stepSimulation(sim, IDLE_INPUT, 1 / 30);
  assert.equal(sim.player.hp, sim.player.maxHp, 'First Aid pickup restores full health');

  // 5. Student Safehouse [E] heals, advances clock +6h, and clears Wanted
  getOut(sim); // exit car
  const safehouse = TARAZ_VENUES.find((v) => v.id === 'venue_safehouse')!;
  sim.player.x = safehouse.x;
  sim.player.z = safehouse.z;
  sim.player.hp = 35;
  sim.player.armor = 10;
  addWantedHeat(sim, 45);
  const hourBeforeRest = sim.timeOfDayHours;
  stepSimulation(sim, { ...IDLE_INPUT, talkJustPressed: true }, 1 / 30);
  assert.equal(sim.player.hp, sim.player.maxHp);
  assert.equal(sim.player.armor, 100);
  assert.equal(sim.wantedLevel, 0);
  const expectedHour = (hourBeforeRest + 6) % 24;
  assert.ok(Math.abs(sim.timeOfDayHours - expectedHour) < 0.05, 'Safehouse rest advances time by 6 hours');

  // 6. Street Race [T] checkpoints & prize
  sim.player.x = car.x + 1.5;
  sim.player.z = car.z;
  getIn(sim); // re-enter car
  car.x = TARAZ_STREET_RACE_START.x;
  car.z = TARAZ_STREET_RACE_START.z;
  car.vx = 0;
  car.vz = 0;
  assert.equal(toggleSideJob(sim), true, 'Entering race gate and toggling Side-Job starts Street Race');
  assert.equal(sim.sideJob?.kind, 'race');
  assert.equal(sim.sideJob?.totalCheckpoints, TARAZ_STREET_RACE_CHECKPOINTS.length);
  assert.ok(
    sim.vehicles.some((v) => v.aiRole === 'racer'),
    'Street race spawns rival racers'
  );

  const cashBeforeRace = sim.cashKzt;
  for (let i = 0; i < TARAZ_STREET_RACE_CHECKPOINTS.length; i++) {
    const cp = TARAZ_STREET_RACE_CHECKPOINTS[i];
    car.x = cp.x;
    car.z = cp.z;
    stepSimulation(sim, IDLE_INPUT, 1 / 30);
  }
  assert.equal(sim.sideJob, null, 'Completing final checkpoint finishes Street Race');
  assert.ok(sim.cashKzt >= cashBeforeRace + 25000, 'Winning/finishing Street Race pays ₸ 25,000');
});

test('Map integrity: zero AABB overlaps, zero stunt ramps on roadways, and clear pickups/bays', () => {
  const aabbs = buildCollisionAABBs();

  const overlaps = (
    a: { minX: number; maxX: number; minZ: number; maxZ: number },
    b: { minX: number; maxX: number; minZ: number; maxZ: number },
    pad = 0
  ) => a.minX < b.maxX + pad && a.maxX > b.minX - pad && a.minZ < b.maxZ + pad && a.maxZ > b.minZ - pad;

  const grid = collisionIndex(aabbs);
  assert.equal(new Set(aabbs.map((b) => b.id)).size, aabbs.length);
  for (const a of aabbs) {
    const x = (a.minX + a.maxX) / 2,
      z = (a.minZ + a.maxZ) / 2;
    const radius = Math.hypot(x - a.minX, z - a.minZ) + 1;
    for (const b of grid.range(x, z, radius)) {
      if (b.id <= a.id) continue;
      // Wings of one landmark share walls, and MART's atrium sits inside its own shell.
      const part = (id: string) => (id.startsWith('mart') ? 'site_mart_center' : id.replace(/_\d+$/, ''));
      if (a.id.startsWith('site_') && part(a.id) === part(b.id)) continue;
      if (b.id.startsWith('site_') && part(a.id) === part(b.id)) continue;
      assert.equal(doAABBsOverlap(a, b, 0.05), false, `World OBB overlap: ${a.id} <-> ${b.id}`);
    }
    for (const r of roadsByCell.range(x, z, radius)) {
      assert.equal(doesAABBOverlapRoad(a, r), false, `OBB overlaps road: ${a.id} <-> ${r.id}`);
    }
  }

  for (const ramp of TARAZ_STUNT_RAMPS) {
    const alongX = Math.abs(Math.sin(ramp.yaw)) > 0.7;
    const hw = (alongX ? ramp.length : ramp.width) / 2 + 2;
    const hd = (alongX ? ramp.width : ramp.length) / 2 + 2;
    const rb = { minX: ramp.x - hw, maxX: ramp.x + hw, minZ: ramp.z - hd, maxZ: ramp.z + hd };
    for (const r of TARAZ_ROADS) {
      assert.equal(
        doesBoxOverlapRoad(rb.minX, rb.maxX, rb.minZ, rb.maxZ, r),
        false,
        `Stunt ramp ${ramp.id} must stay off road ${r.id}`
      );
    }
    for (const box of aabbs) {
      assert.equal(
        doAABBsOverlap({ ...box, ...rb, yaw: 0 }, box, 1.5),
        false,
        `Stunt ramp ${ramp.id} clears AABB ${box.id}`
      );
    }
    assert.equal(isPointInTalasRiver(ramp.x, ramp.z), false, `Stunt ramp ${ramp.id} clears river`);
  }

  for (const pns of TARAZ_PAYNSPRAYS) {
    const pb = { minX: pns.x - 4.7, maxX: pns.x + 4.7, minZ: pns.z - 4, maxZ: pns.z + 4 };
    for (const box of aabbs) {
      assert.equal(
        doAABBsOverlap({ ...box, ...pb, yaw: 0 }, box, 0.4),
        false,
        `PayNSpray ${pns.id} overlaps ${box.id}`
      );
    }
    for (const r of TARAZ_ROADS) {
      assert.equal(
        doesBoxOverlapRoad(pb.minX, pb.maxX, pb.minZ, pb.maxZ, r),
        false,
        `PayNSpray ${pns.id} overlaps road ${r.id}`
      );
    }
  }

  for (const coin of TARAZ_COLLECTIBLES) {
    const cb = { minX: coin.x - 1, maxX: coin.x + 1, minZ: coin.z - 1, maxZ: coin.z + 1 };
    for (const box of aabbs) {
      assert.equal(
        doAABBsOverlap({ ...box, ...cb, yaw: 0 }, box, 0.2),
        false,
        `Coin ${coin.id} overlaps ${box.id}`
      );
    }
  }

  for (const pickup of TARAZ_PICKUPS) {
    const pb = { minX: pickup.x - 1, maxX: pickup.x + 1, minZ: pickup.z - 1, maxZ: pickup.z + 1 };
    for (const box of aabbs) {
      assert.equal(
        doAABBsOverlap({ ...box, ...pb, yaw: 0 }, box, 0.2),
        false,
        `Pickup ${pickup.id} overlaps ${box.id}`
      );
    }
    for (const r of TARAZ_ROADS) {
      assert.equal(
        doesBoxOverlapRoad(pb.minX, pb.maxX, pb.minZ, pb.maxZ, r),
        false,
        `Pickup ${pickup.id} overlaps road ${r.id}`
      );
    }
  }

  const sim = createInitialSimState('playing');
  for (const v of sim.vehicles) {
    if (v.aiRole !== 'none') continue;
    const vb = { minX: v.x - 2.3, maxX: v.x + 2.3, minZ: v.z - 2.3, maxZ: v.z + 2.3 };
    for (const box of aabbs) {
      assert.equal(
        doAABBsOverlap({ ...box, ...vb, yaw: 0 }, box, 0.1),
        false,
        `Parked vehicle ${v.id} overlaps AABB ${box.id}`
      );
    }
    for (const ramp of TARAZ_STUNT_RAMPS) {
      const rb = { minX: ramp.x - 4, maxX: ramp.x + 4, minZ: ramp.z - 4, maxZ: ramp.z + 4 };
      assert.equal(overlaps(vb, rb, 0), false, `Parked vehicle ${v.id} overlaps ramp ${ramp.id}`);
    }
    assert.equal(isPointInTalasRiver(v.x, v.z), false, `Parked vehicle ${v.id} is in Talas River`);
  }
});

test('All bridge approaches are drivable', () => {
  assert.ok(TARAZ_ROADS.length > 5000 && TARAZ_BUILDINGS.length > 12000);
  assert.equal(TALAS_RIVER_BRIDGES.length, 3);
  for (const b of TALAS_RIVER_BRIDGES) {
    assert.ok((b.x1 - getTalasRiverCenterX(b.z1)) * (b.x2 - getTalasRiverCenterX(b.z2)) < 0);
    for (let i = 0; i <= 100; i++) {
      assert.equal(
        isPointInTalasRiver(b.x1 + ((b.x2 - b.x1) * i) / 100, b.z1 + ((b.z2 - b.z1) * i) / 100, 2),
        false
      );
    }
  }
});

test('Bekzat wears glasses while Dimash has brown skin, no glasses, and an AK-47 on his back', () => {
  assert.equal(NPC_APPEARANCES.bekzat.hasGlasses, true, 'Bekzat must wear glasses');
  assert.equal(NPC_APPEARANCES.dimash.skinColor, 0x8d5524, 'Dimash must have brown skin tone');
  assert.equal(Boolean(NPC_APPEARANCES.dimash.hasGlasses), false, 'Dimash must not wear glasses');
  assert.equal(NPC_APPEARANCES.dimash.hasAk47OnBack, true, 'Dimash must carry an AK-47 on his back');
});

test('On-foot hitting system punches nearby NPCs and vehicles, awards Muscle & Wanted heat', () => {
  const sim = createInitialSimState('playing');
  // Exit car onto the arrival area
  getOut(sim);
  assert.equal(getPlayerVehicle(sim), null);

  const npc = sim.npcs.find((n) => n.role === 'citizen')!;
  sim.player.x = npc.x;
  sim.player.z = npc.z - 1.5;
  sim.player.yaw = 0; // facing +Z directly toward NPC

  const muscleBefore = sim.stats.muscle;
  stepSimulation(sim, { ...IDLE_INPUT, hitJustPressed: true }, 1 / 30);

  assert.equal(sim.combat.swing?.kind, 'jab');
  assert.equal(buildHudSnapshot(sim).isPunching, true, 'HUD snapshot should report isPunching');
  assert.ok(
    sim.events.some((e) => e.type === 'melee_swing'),
    'Should emit melee_swing event'
  );
  for (let i = 0; i < 2; i++) stepSimulation(sim, IDLE_INPUT, 1 / 30);
  assert.ok(
    sim.events.some((e) => e.type === 'pedestrian_hit'),
    'Should emit pedestrian_hit event'
  );
  assert.ok(npc.hp < 100 && npc.impact && !npc.impact.down, 'A jab should stagger the NPC and start a combo');
  assert.equal(sim.stats.muscle, muscleBefore + 1, 'Landing melee hit should build Muscle');
  assert.ok(sim.wantedLevel >= 1, 'Punching a citizen should trigger Wanted star');

  // Wait out cooldown and punch a parked vehicle
  for (let i = 0; i < 20; i++) {
    stepSimulation(sim, IDLE_INPUT, 1 / 30);
  }
  const sedan = sim.vehicles.find((v) => v.id === 'player_sedan')!;
  const hpBefore = sedan.hp;
  sim.player.x = sedan.x;
  sim.player.z = sedan.z - 2.6;
  sim.player.yaw = 0;
  stepSimulation(sim, { ...IDLE_INPUT, hitJustPressed: true }, 1 / 30);
  for (let i = 0; i < 4; i++) stepSimulation(sim, IDLE_INPUT, 1 / 30);
  assert.ok(sedan.hp < hpBefore, 'Punching a nearby vehicle should damage its chassis HP');
  assert.ok(sedan.flashTimer > 0, 'Struck vehicle should briefly flash');
});

test('Repeated hitting drains NPC health until they die, drop cash, and stay dead on the ground', () => {
  const sim = createInitialSimState('playing');
  getOut(sim);

  const npc = sim.npcs.find((n) => n.role === 'citizen')!;
  const initialCash = sim.cashKzt;
  assert.equal(npc.hp, 100);
  assert.equal(npc.isDead, false);

  // Wait through the nonlethal fall, then close distance for the next exchange.
  let sawDeadEvent = false;
  for (let hit = 0; hit < 6 && !npc.isDead; hit++) {
    for (let t = 0; t < 80 && (npc.knockdownTimer > 0 || sim.combat.swing); t++)
      stepSimulation(sim, IDLE_INPUT, 1 / 30);
    sim.player.x = npc.x;
    sim.player.z = npc.z - 1.25;
    sim.player.yaw = 0;
    for (let t = 0; t < 7; t++) {
      stepSimulation(sim, { ...IDLE_INPUT, hitJustPressed: t === 0 }, 1 / 30);
      if (sim.events.some((e) => e.type === 'pedestrian_dead')) sawDeadEvent = true;
    }
  }

  assert.equal(npc.isDead, true, 'NPC must die when HP reaches 0 from hitting');
  assert.equal(npc.hp, 0, 'Dead NPC HP must be 0');
  assert.equal(sawDeadEvent, true, 'Lethal punch must emit pedestrian_dead event');
  assert.ok(sim.cashKzt >= initialCash + 500, 'Eliminating an NPC should award cash drop');
  assert.ok(
    !buildHudSnapshot(sim).radarNpcs.some((r) => r.id === npc.id),
    'Dead NPC must disappear from radar minimap'
  );

  // Advance 5 seconds: dead NPC must settle flat and NOT stand back up
  for (let i = 0; i < 150; i++) {
    stepSimulation(sim, IDLE_INPUT, 1 / 30);
  }
  assert.equal(npc.isDead, true, 'Dead NPC must stay dead rather than recovering like knockdown');
  assert.equal(npc.y, 0, 'Dead NPC must rest on ground');
  assert.ok(
    Math.abs(npc.rotX + Math.PI / 2) < 0.02,
    'After a melee defeat the NPC must lie flat on their back'
  );

  // Verify dead friend cannot be interacted with or recruited
  const bekzat = sim.npcs.find((n) => n.id === 'npc_bekzat')!;
  bekzat.hp = 0;
  bekzat.isDead = true;
  bekzat.deathTimer = 20;
  sim.player.x = bekzat.x;
  sim.player.z = bekzat.z - 1.5;
  assert.ok(
    !buildHudSnapshot(sim).nearbyInteractPrompt?.includes('Bekzat'),
    'Dead friend cannot be talked to'
  );
  assert.equal(buildHudSnapshot(sim).nearbySquadPrompt, null, 'Dead friend cannot be recruited');
});

test('Architectural box UVs scale proportionally with world meters and benches batch cleanly', () => {
  const wide = createArchitecturalBoxGeometry(36, 12, 12, 12);
  const tall = createArchitecturalBoxGeometry(12, 36, 12, 12);

  const maxFrontUv = (geo: ReturnType<typeof createArchitecturalBoxGeometry>) => {
    const uv = geo.attributes.uv;
    const norm = geo.attributes.normal;
    let maxU = 0;
    let maxV = 0;
    for (let i = 0; i < uv.count; i++) {
      if (Math.abs(norm.getZ(i)) > 0.5) {
        maxU = Math.max(maxU, uv.getX(i));
        maxV = Math.max(maxV, uv.getY(i));
      }
    }
    return { maxU, maxV };
  };

  const wideUv = maxFrontUv(wide);
  const tallUv = maxFrontUv(tall);
  assert.ok(Math.abs(wideUv.maxU - 3) < 0.01 && Math.abs(wideUv.maxV - 1) < 0.01);
  assert.ok(Math.abs(tallUv.maxU - 1) < 0.01 && Math.abs(tallUv.maxV - 3) < 0.01);
  wide.dispose();
  tall.dispose();

  const benchGroup = buildInstancedParkBenches(TARAZ_BENCHES, false);
  assert.equal(benchGroup.children.length, 2, 'Benches should batch into 2 instanced meshes (wood + iron)');
  for (const child of benchGroup.children) {
    const inst = child as { count?: number; dispose?: () => void };
    assert.equal(inst.count, TARAZ_BENCHES.length);
  }
});

test('Friends (Damir, Dimash, Bekzat) are invincible to punches and vehicle impacts', () => {
  const sim = createInitialSimState('playing');
  const car = getPlayerVehicle(sim)!;
  const dimash = sim.npcs.find((n) => n.name === 'Dimash')!;
  const bekzat = sim.npcs.find((n) => n.name === 'Bekzat')!;
  const damir = sim.npcs.find((n) => n.name === 'Damir')!;

  // 1. High-speed vehicle impact on Dimash leaves him unharmed with 0 Wanted heat
  car.x = dimash.x - 2.0;
  car.z = dimash.z;
  car.yaw = Math.PI / 2;
  car.vx = 25;
  car.vz = 0;
  stepSimulation(sim, { ...IDLE_INPUT, forward: true }, 1 / 30);
  assert.equal(dimash.hp, dimash.maxHp, 'Friend HP must remain full after car impact');
  assert.equal(dimash.isDead, false, 'Friend must not die from car impact');
  assert.equal(dimash.knockdownTimer, 0, 'Friend must not enter knockdown');
  assert.equal(sim.wantedLevel, 0, 'Touching a friend must not raise Wanted stars');

  // 2. Exit vehicle and repeatedly punch Damir & Bekzat
  getOut(sim);
  for (const friend of [damir, bekzat]) {
    for (let hit = 0; hit < 5; hit++) {
      for (let t = 0; t < 16; t++) {
        stepSimulation(sim, IDLE_INPUT, 1 / 30);
      }
      sim.player.x = friend.x;
      sim.player.z = friend.z - 1.3;
      sim.player.yaw = 0;
      stepSimulation(sim, { ...IDLE_INPUT, hitJustPressed: true }, 1 / 30);
    }
    assert.equal(friend.hp, friend.maxHp, `${friend.name} must stay at full HP after punches`);
    assert.equal(friend.isDead, false, `${friend.name} must remain alive`);
    assert.equal(friend.knockdownTimer, 0, `${friend.name} must not get knocked down`);
  }
  assert.equal(sim.wantedLevel, 0, 'Punching friends must not trigger Wanted stars');
});

test('Urban street props cover all categories and batch into InstancedMeshes', () => {
  const kinds = new Set(TARAZ_URBAN_PROPS.map((p) => p.kind));
  for (const expected of ['bus_stop', 'kiosk', 'billboard', 'planter', 'bollard'] as const) {
    assert.ok(kinds.has(expected), `Missing urban prop category ${expected}`);
  }
  const propsGroup = buildInstancedUrbanProps(TARAZ_URBAN_PROPS, false);
  assert.ok(propsGroup.children.length >= 10, 'Urban props should batch cleanly into instanced meshes');
});

test('Map bug-fix audit: bridges, planters/bollards/billboards, streetlights, courtyards, venues, and AI routes', () => {
  const aabbs = buildCollisionAABBs();
  const aabbIds = new Set(aabbs.map((b) => b.id));

  // 1. Every urban prop (including planters, bollards, billboards) has a solid collider
  for (const prop of TARAZ_URBAN_PROPS) {
    assert.ok(aabbIds.has(prop.id), `Missing collider for urban prop ${prop.id}`);
  }

  // 2. Every Talas River bridge aligns with its road segment (< 0.25m) and has both guardrail parapets
  const dSeg = (px: number, pz: number, x1: number, z1: number, x2: number, z2: number) => {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const l2 = dx * dx + dz * dz;
    if (l2 < 1e-6) return Math.hypot(px - x1, pz - z1);
    const t = Math.max(0, Math.min(1, ((px - x1) * dx + (pz - z1) * dz) / l2));
    return Math.hypot(px - (x1 + t * dx), pz - (z1 + t * dz));
  };

  for (const br of TALAS_RIVER_BRIDGES) {
    assert.ok(aabbIds.has(`${br.id}_parapet_left`), `Missing left parapet collider for ${br.id}`);
    assert.ok(aabbIds.has(`${br.id}_parapet_right`), `Missing right parapet collider for ${br.id}`);
    const road = TARAZ_ROADS.find((r) => r.id === br.id && r.isBridge)!;
    const mx = (br.x1 + br.x2) * 0.5;
    const mz = (br.z1 + br.z2) * 0.5;
    assert.ok(
      dSeg(mx, mz, road.x1, road.z1, road.x2, road.z2) < 0.25,
      `Bridge ${br.id} center must match ${road.id}`
    );
  }

  // 3. Courtyards stay off asphalt streets
  TARAZ_COURTYARDS.forEach(([cx, cz, cw, cd], idx) => {
    for (const r of TARAZ_ROADS) {
      assert.equal(
        doesBoxOverlapRoad(cx - cw / 2, cx + cw / 2, cz - cd / 2, cz + cd / 2, r),
        false,
        `Courtyard ${idx} overlaps road ${r.id}`
      );
    }
  });

  // 4. Every streetlight arm points inward toward its nearest roadway
  TARAZ_STREETLIGHTS.forEach(([lx, lz, yaw], idx) => {
    let bestRoad = TARAZ_ROADS[0];
    let bestDist = Infinity;
    for (const r of roadsByCell.at(lx, lz)) {
      const d = dSeg(lx, lz, r.x1, r.z1, r.x2, r.z2);
      if (d < bestDist) {
        bestDist = d;
        bestRoad = r;
      }
    }
    const tipX = lx + Math.sin(yaw) * 2.0;
    const tipZ = lz + Math.cos(yaw) * 2.0;
    const tipDist = dSeg(tipX, tipZ, bestRoad.x1, bestRoad.z1, bestRoad.x2, bestRoad.z2);
    assert.ok(
      tipDist < bestDist - 1.0,
      `Streetlight ${idx} arm must point toward ${bestRoad.id} (pole=${bestDist.toFixed(2)}, tip=${tipDist.toFixed(2)})`
    );
  });

  // 5. Venues & side-job destinations stay outside solid colliders and Talas River
  const pointHitsObb = (px: number, pz: number, box: (typeof aabbs)[number], pad = 0) => {
    const yaw = box.yaw ?? 0;
    const cx = (box.minX + box.maxX) * 0.5;
    const cz = (box.minZ + box.maxZ) * 0.5;
    const hx = (box.maxX - box.minX) * 0.5 + pad;
    const hz = (box.maxZ - box.minZ) * 0.5 + pad;
    const dx = px - cx;
    const dz = pz - cz;
    const cos = yaw !== 0 ? Math.cos(yaw) : 1;
    const sin = yaw !== 0 ? Math.sin(yaw) : 0;
    const lx = yaw !== 0 ? dx * cos - dz * sin : dx;
    const lz = yaw !== 0 ? dx * sin + dz * cos : dz;
    return Math.abs(lx) <= hx && Math.abs(lz) <= hz;
  };

  for (const venue of TARAZ_VENUES) {
    assert.equal(isPointInTalasRiver(venue.x, venue.z), false, `Venue ${venue.id} in river`);
    for (const box of aabbs) {
      assert.equal(pointHitsObb(venue.x, venue.z, box, 0.3), false, `Venue ${venue.id} inside ${box.id}`);
    }
  }
  for (const dest of SIDEJOB_DESTINATIONS) {
    assert.equal(isPointInTalasRiver(dest.x, dest.z), false, `Sidejob ${dest.label} in river`);
    for (const box of aabbs) {
      assert.equal(pointHitsObb(dest.x, dest.z, box, 0.4), false, `Sidejob ${dest.label} inside ${box.id}`);
    }
  }

  // 6. Traffic loop and street race segments never cut through buildings, roundabout monument, or river
  for (const [name, pts] of [
    ['TRAFFIC_LOOP_WAYPOINTS', TRAFFIC_LOOP_WAYPOINTS],
    ['TARAZ_STREET_RACE_CHECKPOINTS', TARAZ_STREET_RACE_CHECKPOINTS],
  ] as const) {
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const steps = Math.max(4, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 2));
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const x = a.x + (b.x - a.x) * t;
        const z = a.z + (b.z - a.z) * t;
        assert.equal(isPointInTalasRiver(x, z), false, `${name} seg ${i} crosses Talas River`);
        for (const box of collisionIndex(aabbs).at(x, z)) {
          assert.equal(
            pointHitsObb(x, z, box, 1.0),
            false,
            `${name} seg ${i}->${(i + 1) % pts.length} intersects ${box.id}`
          );
        }
      }
    }
  }
});

const emptyTextures = new Proxy({}, { get: () => null }) as Parameters<typeof buildVehicleMesh>[1];
function triangles(object: THREE.Object3D) {
  let n = 0;
  object.traverse((mesh) => {
    if (mesh instanceof THREE.Mesh)
      n += (mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count) / 3;
  });
  return n;
}
test('All player and pedestrian rigs meet the 2k–4k polygon budget', () => {
  const prev = globalThis.document;
  const ctx = new Proxy({}, { get: () => () => {} });
  globalThis.document = { createElement: () => ({ getContext: () => ctx }) } as unknown as Document;
  try {
    const counts = [
      triangles(buildPlayerCharacterMesh(emptyTextures, false).root),
      ...Object.keys(NPC_APPEARANCES).map((k) =>
        triangles(buildNpcCharacterMesh(k as keyof typeof NPC_APPEARANCES, emptyTextures, false).root)
      ),
    ];
    assert.ok(
      counts.every((n) => n >= 2000 && n <= 4000),
      counts.join(', ')
    );
  } finally {
    globalThis.document = prev;
  }
});

test('The rail arrival completes naturally under variable frame times and ends at the skip position', () => {
  const intro = createInitialSimState('intro'),
    skipped = createInitialSimState('intro');
  finishIntro(skipped);
  const frames = [0.033, 0.016, 0.1, 0.021, 0.009, 0.051];
  for (let i = 0; intro.introElapsed < INTRO_LENGTH - 0.05; i++) {
    const dt = Math.min(frames[i % frames.length], INTRO_LENGTH - 0.05 - intro.introElapsed);
    assert.equal(stepIntroCutscene(intro, dt), false);
  }
  assert.equal(stepIntroCutscene(intro, 0.06), true);
  assert.equal(intro.phase, 'playing');
  assert.equal(intro.player.x, skipped.player.x);
  assert.equal(intro.player.z, skipped.player.z);
  assert.equal(buildHudSnapshot(intro).nearbyVehiclePrompt, buildHudSnapshot(skipped).nearbyVehiclePrompt);
});
