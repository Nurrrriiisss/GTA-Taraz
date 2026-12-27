import { fromCar } from './bodywork';
import { vehicleSpec } from './response';
import { currentRoom } from './interiors';
import { cycleStyle } from './combat';
import { animateExpress } from './train';
import { INTRO_LENGTH, ARRIVAL_START, TRAIN_STOP, FOLLOW_SHOT } from './introTiming';

import { Radio } from './radio';
import { songUrl } from './soundtrack';
import { temporarySongs, temporaryUrl } from './temporarySongs';
import { landmarkNight } from './masonry';
import { armed, trace, WEAPONS } from './arsenal';
import { buy, closeMenu, CLOTHES } from './market';
import { enterCheat } from './street';
import { StreetFx } from './streetFx';
import type { Beat } from './contest';
import { recycleTraffic } from './traffic';
import { headlightPool } from './headlights';
import { inWater, talasWake } from './talas';
import { inCity, streetAccess } from './navigation';
import { buildCity } from './cityScene';
import * as THREE from 'three';
import { beacon, glows, Puffs } from './render/effects';
import { fuse, sleepWhenHidden } from './render/fuse';
import { Governor } from './render/governor';
import { Meadow } from './render/greenery';
import { FrameMeter } from './render/meter';
import {
  loadChoice,
  lowerLevel,
  resolveLevel,
  saveChoice,
  TIERS,
  type Choice,
  type Level,
} from './render/quality';
import { Stage } from './render/stage';
import { Arrival } from './motion/arrival';
import { ChaseCamera } from './motion/camera';
import { Cast, face } from './motion/cast';
import { doorAt } from './motion/driving';
import { PlayerMotion, WHEEL_TURNS } from './motion/player';
import { dressBones } from './motion/skin';
import { Crowd } from './crowd';
import { TarazAudioEngine } from './audio';
import {
  buildNpcCharacterMesh,
  buildPlayerCharacterMesh,
  buildCabin,
  buildVehicleMesh,
  clearGlass,
  shapeBody,
  type CharacterVisualRig,
  type VehicleVisualRig,
} from './models';
import {
  VEHICLE_SPECS,
  SAFEHOUSE_POS,
  TALAS_RIVER_BRIDGES,
  TALAS_RIVER_HALF_WIDTH,
  TALAS_RIVER_POINTS,
  TARAZ_BENCHES,
  TARAZ_BUILDINGS,
  CITY_GUIDE,
  TARAZ_COLLECTIBLES,
  TARAZ_COURTYARDS,
  TARAZ_MISSIONS,
  TARAZ_PAYNSPRAYS,
  TARAZ_PICKUPS,
  TARAZ_RAILWAY_PATH,
  TARAZ_ROADS,
  roadsByCell,
  TARAZ_STATION_YAW,
  stationPoint,
  TARAZ_STREETLIGHTS,
  TARAZ_STREET_RACE_START,
  TARAZ_STUNT_RAMPS,
  TARAZ_TREES,
  TARAZ_URBAN_PROPS,
  ABAI_ROUNDABOUT,
} from './tarazMapData';
import { createProceduralTextures, type ProceduralTextureSet } from './textures';
import { stepNpcs } from './tarazNpcs';
import type { GamePhase, HudSnapshot, InputState, VehicleState } from './types';
import {
  abandonMission,
  buildHudSnapshot,
  createInitialSimState,
  createVehicle,
  hasSavedProgress,
  finishIntro,
  getPlayerVehicle,
  loadSafehouseProgress,
  saveSafehouseProgress,
  startMission,
  stepIntroCutscene,
  stepSimulation,
  type WorldSimState,
} from './vehiclePhysics';

interface ParticleSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  scale: number;
  hot: boolean;
  seed: number;
  color: THREE.Color;
}

const MAX_PARTICLES = 180;
/** The cover shot keeps the car sharp and lets the station melt away. */
const TITLE_LENS = { focus: 10.4, blur: 0.55 };
const TRAIN_REST_X = -4;
const TRAIN_REST_Z = 549;

function distPointToSegment2D(
  px: number,
  pz: number,
  x1: number,
  z1: number,
  x2: number,
  z2: number
): number {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const len2 = dx * dx + dz * dz;
  if (len2 < 1e-5) return Math.hypot(px - x1, pz - z1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (pz - z1) * dz) / len2));
  return Math.hypot(px - (x1 + t * dx), pz - (z1 + t * dz));
}

// Module-scope scratch math helpers (zero GC inside render loop)
const _vecA = new THREE.Vector3();
const _raycaster = new THREE.Raycaster();
const _tmpColor = new THREE.Color();

export class TarazWorldEngine {
  private container: HTMLElement;
  private onHudUpdate: (snap: HudSnapshot) => void;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;
  private textures: ProceduralTextureSet;
  private audio = new TarazAudioEngine();
  private choice: Choice = loadChoice();
  private level: Level;
  private gpu = '';
  private stage: Stage;
  private meadow: Meadow;
  private meter = new FrameMeter();
  private governor = new Governor(() => this.choice === 'auto' && lowerLevel(this.level) !== null);
  /** The level before the last step down, in case it has to be undone. */
  private before: Level | null = null;

  private sim: WorldSimState;
  private vehicleRigs: Record<string, VehicleVisualRig> = {};
  /** Bodies of everybody in the streets, and the body of Nurislam. */
  private cast: Cast;
  private nurislam = new PlayerMotion();
  private arrival: Arrival;
  private playerRig: CharacterVisualRig;
  private fx!: StreetFx;
  private worn = '0,0,0';
  /** Rebuild Nurislam's model after a visit to the clothes shop. */
  private dress(): void {
    const o = this.sim.street.market.outfit,
      key = [o.jacket, o.cap, o.pants].join();
    if (key === this.worn) return;
    this.worn = key;
    const old = this.playerRig;
    // The default look keeps the model's own colours.
    this.playerRig = this.prepare(
      buildPlayerCharacterMesh(this.textures, true, {
      ...(o.jacket ? { jacketColor: CLOTHES.jacket[o.jacket][2] } : {}),
      ...(o.cap ? { capColor: CLOTHES.cap[o.cap][2] } : {}),
      ...(o.pants ? { pantsColor: CLOTHES.pants[o.pants][2] } : {}),
      })
    );
    this.playerRig.root.visible = old.root.visible;
    this.nurislam.actor.apply(this.playerRig);
    this.fx.attach(this.playerRig);
    this.scene.remove(old.root);
    this.scene.add(this.playerRig.root);
    old.root.traverse((o3) => {
      if (o3 instanceof THREE.SkinnedMesh) o3.skeleton.dispose();
      if (o3 instanceof THREE.Mesh) o3.geometry.dispose();
    });
  }
  private trainGroup!: THREE.Group;
  private crowd!: Crowd;
  private windTimeUniform = { value: 0 };
  /** Seconds covered by the current frame. */
  private frameTime = 1 / 60;

  private missionStartBeacons: Record<string, THREE.Group> = {};
  private collectibleMeshes: Record<string, THREE.Group> = {};
  private pickupMeshes: Record<string, THREE.Group> = {};
  private safehouseMarker!: THREE.Group;
  private streetRaceMarker!: THREE.Group;
  private activeCheckpointRing: THREE.Group;
  private customWaypointRing: THREE.Group;
  private sideJobBeacon: THREE.Group;
  private blocks: THREE.InstancedMesh[] = [];
  private wake = talasWake();
  private focus = new THREE.Vector3();
  /** Resolves with the first finished picture. */
  readonly ready: Promise<void>;
  /** Weather belongs to the open world, not to the film or the title screen. */
  private storm() {
    return this.sim.phase === 'title' || this.sim.phase === 'intro' ? 0 : this.sim.street.weather.amount;
  }
  private drawScene() {
    if (this.sim.phase === 'intro' || this.sim.phase === 'title') {
      for (const group of [this.missionStartBeacons, this.collectibleMeshes, this.pickupMeshes])
        for (const marker of Object.values(group)) marker.visible = false;
      this.safehouseMarker.visible =
        this.streetRaceMarker.visible =
        this.activeCheckpointRing.visible =
        this.customWaypointRing.visible =
        this.sideJobBeacon.visible =
          false;
    } else this.safehouseMarker.visible = true;
    this.wake.update(this.sim.player, this.sim.elapsedTime);
    animateExpress(this.trainGroup, this.sim);
    this.headlights.update(this.sim, this.camera.position, this.stage.night.value);
    this.crowd?.update(
      this.camera.position,
      this.sim.phase === 'intro' ? this.sim.introElapsed : this.sim.elapsedTime,
      this.sim.player,
      this.sim.vehicles,
      this.sim.npcs,
      this.cast?.near,
      this.cast?.beatOf
    );
    const tier = TIERS[this.level],
      { player, phase } = this.sim,
      car = phase === 'playing' ? getPlayerVehicle(this.sim) : null;
    this.camera.updateMatrixWorld();
    this.meadow.update(this.camera, tier.grass, this.camera.position.y > 26);
    // The sharp shadows belong a little ahead of the player, where the eye is.
    const e = this.camera.matrixWorld.elements,
      flat = Math.hypot(e[8], e[10]) || 1,
      ahead = tier.shadowReach * 0.36;
    if (phase === 'playing' || phase === 'paused') this.focus.set(player.x, 0, player.z);
    else this.focus.set(this.camera.position.x, 0, this.camera.position.z);
    this.focus.x -= (e[8] / flat) * ahead;
    this.focus.z -= (e[10] / flat) * ahead;
    const speed = car ? Math.hypot(player.vx, player.vz) : 0;
    this.stage.draw({
      camera: this.camera,
      focus: this.focus,
      indoors: phase === 'playing' && !!currentRoom(player),
      speed: Math.max(0, Math.min(0.75, (speed - 15) / 32)),
      still: this.camera.position.distanceTo(_vecA.set(player.x, 1, player.z)) + 2.5,
      film: phase === 'title' ? TITLE_LENS : phase === 'intro' ? this.arrivalLens : null,
    });
    this.meter.count(this.stage.calls, this.stage.triangles, this.level);
  }

  /** Focus of the last shots. It opens up as the player takes over. */
  private arrivalLens: { focus: number; blur: number } | null = null;
  /** The station has been drawn once behind the animated intro. */
  private stationReady = false;

  /** The player's choice, and the tier it leads to on this GPU. */
  public graphics(): { choice: Choice; level: Level } {
    return { choice: this.choice, level: this.level };
  }
  public setGraphics(choice: Choice): void {
    this.choice = choice;
    saveChoice(choice);
    this.governor.reset();
    this.applyLevel(resolveLevel(choice, this.gpu, this.isSoftwareGl, matchMedia('(pointer: coarse)').matches));
    // The game sleeps behind the menu. Show the new look there at once.
    if (this.sleeping) this.drawScene();
  }
  private applyLevel(level: Level): void {
    this.level = level;
    this.renderer.setPixelRatio(this.pixelRatio());
    this.stage.post.setScale(this.governor.scale);
    this.stage.setTier(TIERS[level]);
  }

  public readonly radio = new Radio(
    (label, changedTrack) => {
      if (!this.sim) return;
      this.sim.radioStationName = label;
      if (changedTrack && this.sim.phase === 'playing') this.sim.radioBannerTimer = 3.6;
      this.onHudUpdate(buildHudSnapshot(this.sim));
    },
    (id) => temporaryUrl(id) ?? songUrl(id),
    temporarySongs
  );

  public introTime = () => this.sim.introElapsed;
  private musicLevel = 1;
  private updateMusic() {
    const s = this.sim;
    const audible = !document.hidden && !this.mapOpen && !this.audio.isMuted();
    this.audio.departure(audible && s.phase === 'intro', s.introElapsed);
    const playing = s.phase === 'playing';
    // Reading the map is no reason to cut the song.
    const heard = !document.hidden && !this.audio.isMuted();
    this.radio.sync(heard, playing && !!s.player.inVehicleId, s.phase === 'paused', playing);
    // Sirens, dialogue and headphones on the street sit above the music.
    const goal = (s.player.inVehicleId || !playing ? 1 : 0.72) * (playing && s.activeDialogue ? 0.6 : 1);
    this.musicLevel = playing ? this.musicLevel + (goal - this.musicLevel) * 0.07 : goal;
    this.radio.mix(this.musicLevel);
    s.radioStationName = this.radio.label;
  }
  private mapOpen = false;
  public setMapOpen(open: boolean) {
    if (open === this.mapOpen) return;
    this.mapOpen = open;
    this.wakeRenderer();
    this.updateMusic();
    this.heldKeys.clear();
    this.releaseGun();
    this.hitQueued = false;
    this.heavyQueued = false;
    this.isOrbitDragging = false;
    this.pointerDownOnCanvas = false;
    if (open) {
      this.readInputState();
      this.audio.silenceLoops();
    }
    this.lastTimeMs = performance.now();
  }

  private raycastObstacles: THREE.Object3D[] = [];
  private cameraSolids: { mesh: THREE.Object3D; bounds: THREE.Box3 }[] = [];
  private cameraCandidates: THREE.Object3D[] = [];
  private cameraHits: THREE.Intersection[] = [];

  private puffs = new Puffs(MAX_PARTICLES);
  private particles: ParticleSlot[] = [];
  private particleCursor = 0;

  private heldKeys = new Set<string>();
  private interactQueued = false;
  private jumpQueued = false;
  private sitQueued = false;
  private talkQueued = false;
  private squadQueued = false;
  private sideJobQueued = false;
  private hydraulicsQueued = false;
  private hitQueued = false;
  private heavyQueued = false;
  private focusButton = false;
  private fireHeld = false;
  private aimHeld = false;
  private aimPitch = 0;
  private slotQueued: number | undefined;
  private stepQueued = 0;
  private beatQueued: Beat | undefined;
  private releaseGun(): void {
    this.focusButton = this.fireHeld = this.aimHeld = false;
    this.buttons = 0;
    this.slotQueued = this.beatQueued = undefined;
    this.stepQueued = 0;
    this.aimPitch = 0;
    if (document.pointerLockElement) document.exitPointerLock();
  }
  private handleWheel = (e: WheelEvent): void => {
    if (this.mapOpen || this.sim.phase !== 'playing' || this.sim.street.market.menu || !e.deltaY) return;
    this.stepQueued = e.deltaY > 0 ? 1 : -1;
  };
  private blockMenu = (event: MouseEvent) => event.preventDefault();
  private frameId = 0;
  private lastTimeMs = 0;
  private hudThrottleAccum = 0;
  private disposed = false;
  private sleeping = false;
  private wakeRenderer() {
    if (
      this.disposed ||
      !this.sleeping ||
      document.hidden ||
      this.mapOpen ||
      this.sim.phase === 'paused' ||
      this.sim.phase === 'gameover'
    )
      return;
    this.sleeping = false;
    this.lastTimeMs = performance.now();
    this.frameId = requestAnimationFrame(this.tick);
  }

  // Smoothed chase camera & LMB free-look orbit state
  private chase = new ChaseCamera();
  private camPos = this.chase.pos;
  private camTarget = this.chase.target;
  private wideView = false;
  private isOrbitDragging = false;
  private pointerDownOnCanvas = false;
  private orbitPointer = -1;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private pointerDownX = 0;
  private pointerDownY = 0;

  constructor(container: HTMLElement, initialPhase: GamePhase, onHudUpdate: (snap: HudSnapshot) => void) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;

    // 1. Software-WebGL probe
    this.isSoftwareGl = (() => {
      try {
        const probeCanvas = document.createElement('canvas');
        const gl = probeCanvas.getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = (this.gpu = String(gl.getParameter(param)));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    this.level = resolveLevel(
      this.choice,
      this.gpu,
      this.isSoftwareGl,
      matchMedia('(pointer: coarse)').matches
    );

    // 2. Renderer setup
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    this.renderer = new THREE.WebGLRenderer({
      // Edges are smoothed in the scene buffer of render/post.ts.
      antialias: false,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    // The film curve is part of the last pass, after bloom.
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.setPixelRatio(this.pixelRatio());
    this.renderer.setSize(width, height, false);
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    // Asking for the log of every shader makes the browser wait for each compiler in turn.
    this.renderer.debug.checkShaderErrors = import.meta.env.DEV;
    this.renderer.domElement.style.imageRendering = 'auto';
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    // 3. Lights, sky, shadows, reflections and the lens: render/stage.ts
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(58, width / height, 0.18, 3800);
    this.stage = new Stage(this.renderer, this.scene, TIERS[this.level], this.isSoftwareGl);
    this.meadow = new Meadow(TIERS.high.grass);
    this.scene.add(this.meadow.mesh);
    this.stage.unmirrored.push(this.meadow.mesh, this.puffs.mesh);

    // 4. The city
    const maxAniso = this.isSoftwareGl ? 1 : Math.min(4, this.renderer.capabilities.getMaxAnisotropy());
    this.textures = createProceduralTextures(maxAniso);
    const city = buildCity(this.stage, this.textures);
    this.trainGroup = city.train;
    this.trainGroup.position.set(TRAIN_REST_X, 0, TRAIN_REST_Z);
    this.trainGroup.rotation.y = TARAZ_STATION_YAW;
    this.collectibleMeshes = city.collectibles;
    this.pickupMeshes = city.pickups;
    this.safehouseMarker = city.safehouse;
    this.streetRaceMarker = city.race;
    this.scene.add(this.wake.root);

    // Precompute world bounds once. Exact ray tests are reserved for meshes along the chase arm.
    for (const root of [...city.obstacles, ...city.blocks]) {
      root.traverse((mesh) => {
        if (mesh instanceof THREE.Mesh)
          this.cameraSolids.push({ mesh, bounds: new THREE.Box3().setFromObject(mesh) });
      });
    }

    // 6. Initialize Pure Sim State & Dynamic Actors
    this.sim = createInitialSimState(initialPhase);
    document.body.dataset.state = initialPhase;

    this.headlights = headlightPool(!this.isSoftwareGl);
    this.playerRig = this.prepare(buildPlayerCharacterMesh(this.textures, true));
    this.playerRig.root.visible = false;
    this.scene.add(this.playerRig.root);
    this.fx = new StreetFx(this.scene, (...a) => this.spawnParticle(...a));
    this.fx.attach(this.playerRig);

    if (initialPhase === 'playing' && !this.sim.player.inVehicleId) {
      this.playerRig.root.visible = true;
    }
    this.scene.add(this.headlights.root);
    if (this.headlights.spot) this.scene.add(this.headlights.spot, this.headlights.spot.target);
    this.crowd = new Crowd(this.sim.aabbs);
    this.scene.add(this.crowd);
    this.cast = new Cast(
      this.scene,
      this.textures,
      (n) => this.prepare(buildNpcCharacterMesh(n.appearance, this.textures, true, n.officer?.division)),
      (id) => this.crowd.beatOf(id)
    );
    this.arrival = new Arrival(this.nurislam.actor);
    this.syncVehicleRigs();
    this.syncPeople(1 / 60);

    // 7. Mission Beacons & Waypoint Rings
    for (const m of TARAZ_MISSIONS) {
      const beacon = this.createBeaconGroup(0xf59e0b, 14);
      beacon.position.set(m.startX, 0, m.startZ);
      this.scene.add(beacon);
      this.missionStartBeacons[m.id] = beacon;
    }

    this.activeCheckpointRing = this.createBeaconGroup(0x22d3ee, 22);
    this.activeCheckpointRing.visible = false;
    this.scene.add(this.activeCheckpointRing);

    this.customWaypointRing = this.createBeaconGroup(0xa855f7, 20);
    this.customWaypointRing.visible = false;
    this.scene.add(this.customWaypointRing);

    this.sideJobBeacon = this.createBeaconGroup(0x10b981, 22);
    this.sideJobBeacon.visible = false;
    this.scene.add(this.sideJobBeacon);

    // 8. Pooled Particle System (Zero GC)
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: -50,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1,
        scale: 0,
        hot: false,
        seed: Math.random(),
        color: new THREE.Color(0xffffff),
      });
    }
    this.scene.add(this.puffs.mesh);

    this.stage.settleLights();

    // Bind window & mouse orbit listeners
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    this.renderer.domElement.addEventListener('wheel', this.handleWheel, { passive: true });
    window.addEventListener('pointermove', this.handleMouseMove);
    window.addEventListener('pointerup', this.handleMouseUp);
    window.addEventListener('pointercancel', this.handleMouseUp);
    this.renderer.domElement.style.touchAction = 'none';
    this.renderer.domElement.addEventListener('pointerdown', this.handleMouseDown);
    this.renderer.domElement.addEventListener('contextmenu', this.blockMenu);
    document.addEventListener('visibilitychange', this.handleVisibility);
    window.addEventListener('pagehide', this.handlePageHide);
    window.addEventListener('beforeunload', this.handleUnload);
    void this.radio.loadOwn();

    if (initialPhase === 'title') {
      // Frame the car at the roadside.
      this.coverCamera(0);
      this.syncVehicleRigs();
    } else if (initialPhase === 'intro') {
      this.camera.position.set(-54, 10, 488);
      this.camera.lookAt(TRAIN_REST_X, 4, TRAIN_REST_Z);
    } else {
      const car = getPlayerVehicle(this.sim);
      if (car) {
        const fx = Math.sin(car.yaw);
        const fz = Math.cos(car.yaw);
        this.camPos.set(car.x - fx * 11, 5.4, car.z - fz * 11);
        this.camTarget.set(car.x + fx * 6, 1.5, car.z + fz * 6);
      } else {
        this.camPos.set(this.sim.player.x, 4.2, this.sim.player.z - 8);
        this.camTarget.set(this.sim.player.x, 1.4, this.sim.player.z + 4);
      }
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camTarget);
    }

    this.updateDayNightLighting(this.sim.phase === 'title' ? 16.6 : this.sim.timeOfDayHours);
    this.onHudUpdate(buildHudSnapshot(this.sim));
    // One car with a clear view into the cabin, so that its shaders are ready before he opens a door.
    const spec = VEHICLE_SPECS.silk_sedan,
      model = buildVehicleMesh(spec, this.textures, true);
    fuse(model.root);
    sleepWhenHidden(model.root);
    model.cabin = buildCabin(spec);
    model.bodyGroup.add(model.cabin.root);
    clearGlass(model.glass!, true);
    model.root.visible = false;
    this.scene.add(model.root);
    this.spareCars.push(model);
    // Compilers work in the background while the loading screen stays up.
    this.ready = this.stage.warm(this.camera).then(() => {
      if (this.disposed) return;
      this.drawScene();
      this.lastTimeMs = performance.now();
      this.scheduleNextFrame();
      if (initialPhase === 'title') this.audio.prepare();
    });
  }

  private createBeaconGroup(hexColor: number, beamHeight: number): THREE.Group {
    return beacon(hexColor, beamHeight, this.windTimeUniform);
  }

  /** Merge the joints of a new figure into few draw calls and give it its place in the light. */
  private prepare(rig: CharacterVisualRig): CharacterVisualRig {
    dressBones(rig);
    sleepWhenHidden(rig.root);
    return rig;
  }
  // Dispatched units use recyclable meshes. Keep them attached but hidden
  // so the normal scene teardown also releases their GPU resources.
  private spareCars: VehicleVisualRig[] = [];
  private headlights!: ReturnType<typeof headlightPool>;
  /** Doors swing for Nurislam and for officers who step out. His own car can be seen into. */
  private syncDoors(rig: VehicleVisualRig, v: VehicleState, dt: number): void {
    const p = this.sim.player,
      b = p.boarding?.car === v.id && p.boarding.stage !== 'go' ? p.boarding : undefined,
      mine = p.inVehicleId === v.id,
      state = (rig.doorState ??= [0, 0]);
    let open = false;
    for (const d of rig.doors) {
      const i = d.side < 0 ? 0 : 1;
      let goal = 0,
        now = state[i];
      if (b && b.side === d.side) now = doorAt(v, b);
      else {
        for (const n of this.sim.npcs)
          if (
            ((n.officer?.home === v.id && n.officer.emerging > 0) || n.emerging?.car === v.id) &&
            Math.sign(fromCar(v, n).x) === d.side
          )
            goal = 1;
        // Thrown open by somebody who jumps out, it falls shut again.
        if (p.tumble?.car === v.id && p.tumble.age < 0.35 && d.side > 0) goal = 0.8;
        now += THREE.MathUtils.clamp(goal - now, -dt * 2.9, dt * 8);
      }
      if (mine && d.side === (v.specId === 'city_bus' ? -1 : 1)) this.nurislam.doorOpen = now;
      state[i] = now;
      open ||= now > 0.004;
      d.open(now);
    }
    const inside = mine || !!b;
    if (rig.glass) clearGlass(rig.glass, inside && v.hp > 0);
    if ((inside || open) && !rig.cabin && rig.glass) {
      rig.cabin = buildCabin(vehicleSpec(v));
      rig.bodyGroup.add(rig.cabin.root);
    }
    if (!rig.cabin) return;
    rig.cabin.root.visible = inside || open;
    if (inside) rig.cabin.wheel.rotation.z = v.steerAngle * WHEEL_TURNS;
  }
  private syncVehicleRigs(dt = this.frameTime): void {
    const night = this.stage.night.value;
    const aliveIds = new Set(this.sim.vehicles.map((v) => v.id));

    // Remove stale rigs
    for (const id of Object.keys(this.vehicleRigs)) {
      if (!aliveIds.has(id)) {
        const old = this.vehicleRigs[id];
        old.root.visible = false;
        this.spareCars.push(old);
        delete this.vehicleRigs[id];
      }
    }

    // Create missing rigs, update transforms
    for (const v of this.sim.vehicles) {
      let rig = this.vehicleRigs[v.id];
      if (!rig) {
        const spec = vehicleSpec(v);
        const slot = this.spareCars.findIndex((r) => r.root.name === spec.name);
        if (slot < 0) {
          rig = buildVehicleMesh(spec, this.textures, true);
          fuse(rig.root);
          sleepWhenHidden(rig.root);
          this.scene.add(rig.root);
        } else rig = this.spareCars.splice(slot, 1)[0];
        this.vehicleRigs[v.id] = rig;
      }

      rig.root.visible =
        v.id === this.sim.player.inVehicleId ||
        (v.x - this.camera.position.x) ** 2 + (v.z - this.camera.position.z) ** 2 < 310 ** 2;
      if (!rig.root.visible) continue;
      rig.root.position.set(v.x, v.y, v.z);
      rig.root.rotation.y = v.yaw;
      rig.bodyGroup.rotation.z = v.rollAngle;
      rig.bodyGroup.rotation.x = v.pitchAngle;
      rig.frontLeftPivot.rotation.y = -v.steerAngle;
      rig.frontRightPivot.rotation.y = -v.steerAngle;

      for (const w of rig.wheels) {
        w.rotation.x = v.wheelSpin;
      }
      this.syncDoors(rig, v, dt);

      // Brake tail lights, Tulpar Garage custom paint & impact hit flash
      rig.tailLightMaterial.emissiveIntensity = v.braking ? 7 : 0.7 + 2.2 * night;
      const driven = v.occupiedByPlayer || v.aiRole !== 'none';
      rig.headlightMaterial.emissiveIntensity = 0.66 + (driven ? 9 * night : 0);
      const mats = rig.flashMaterials.length > 0 ? rig.flashMaterials : [rig.paintMaterial];
      for (const mat of mats) {
        if (mat === rig.paintMaterial) {
          mat.color.setHex(v.wreck ? 0x17171a : (v.customColor ?? vehicleSpec(v).primaryColor));
        }

        if (v.flashTimer > 0) {
          mat.emissive.setHex(0xffffff);
          mat.emissiveIntensity = 0.7;
        } else {
          mat.emissive.setHex(0x000000);
          mat.emissiveIntensity = 0;
        }
      }

      if (rig.sirenBar) {
        const live = v.aiRole === 'police' || v.specId === 'taraz_ambulance';
        const flash = Math.sin(this.sim.elapsedTime * 16) > 0;
        (rig.sirenBar.red.material as THREE.MeshStandardMaterial).emissiveIntensity = live
          ? flash
            ? 9
            : 0.3
          : 0;
        (rig.sirenBar.blue.material as THREE.MeshStandardMaterial).emissiveIntensity = live
          ? flash
            ? 0.3
            : 9
          : 0;
      }
    }
  }

  private syncPeople(dt: number): void {
    this.cast.listen(this.sim, dt);
    this.cast.update(this.sim, this.camera.position, dt, this.stage.brightness, TIERS[this.level].people);
  }
  /** Nurislam, wherever he is: on foot, in the water, in the air or behind a wheel. */
  private syncPlayer(dt: number): void {
    this.dress();
    const rig = this.playerRig,
      { sim } = this;
    rig.root.visible = true;
    shapeBody(rig, sim.stats.muscle, sim.street.fat);
    this.nurislam.update(sim, dt, this.chase.orbitYaw);
    this.nurislam.actor.apply(rig);
    rig.shadowDisc.visible = sim.player.y < 3 && !inWater(sim.player) && !this.nurislam.vehicle && !sim.player.tumble;
    face(rig, this.textures, sim.player.greetTimer > 0 || Boolean(sim.activeDialogue), this.stage.brightness);
    rig.emotionSprite.visible = false;
  }

  private spawnParticle(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    scale: number,
    maxLife: number,
    hexColor: number
  ): void {
    const slot = this.particles[this.particleCursor];
    this.particleCursor = (this.particleCursor + 1) % MAX_PARTICLES;
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.vx = vx;
    slot.vy = vy;
    slot.vz = vz;
    slot.scale = scale;
    slot.life = maxLife;
    slot.maxLife = maxLife;
    slot.color.setHex(hexColor);
    slot.hot = glows(hexColor);
    slot.seed = Math.random();
  }

  private updateParticles(dt: number): void {
    this.puffs.begin();
    for (const p of this.particles) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      // Smoke slows down, swells and thins out. Sparks fly on, fall and shrink.
      const age = 1 - p.life / p.maxLife,
        drag = Math.exp(-dt * (p.hot ? 1.2 : 3.2));
      p.vx *= drag;
      p.vz *= drag;
      p.vy = p.vy * drag + (p.hot ? -7 : 0.9) * dt;
      p.x += p.vx * dt;
      p.y = Math.max(0.04, p.y + p.vy * dt);
      p.z += p.vz * dt;
      const size = p.hot ? p.scale * 0.55 * (1 - age * 0.75) : p.scale * (0.42 + 1.25 * Math.sqrt(age));
      const fade = p.hot ? 1 - age * age : Math.min(1, age * 9) * (1 - age) ** 1.3;
      this.puffs.add(p.x, p.y, p.z, size, p.color, fade, p.hot, p.seed);
    }
    this.puffs.end(this.stage.smokeLight);
  }

  private pixelRatio(): number {
    return this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, TIERS[this.level].pixelRatio);
  }
  /** Hold 60 frames a second: fewer pixels first, a lower tier next. See render/governor.ts. */
  private keepPace(frame: number): void {
    if (this.isSoftwareGl) return;
    const order = this.governor.frame(frame);
    if (order === 'scale') this.stage.post.setScale(this.governor.scale);
    else if (order === 'lower') {
      this.before = this.level;
      this.applyLevel(lowerLevel(this.level) ?? this.level);
    } else if (order === 'raise' && this.before) this.applyLevel(this.before);
  }

  private handleResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(this.pixelRatio());
    this.renderer.setSize(w, h, false);
    // The loop sleeps under the map and pause menu. Redraw the resized buffer once.
    if (this.sleeping) this.drawScene();
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
      return;
    }
    this.audio.unlock();
    this.radio.gesture();
    if (this.mapOpen || this.sim.phase !== 'playing' || this.sim.street.market.menu) return;
    // macOS never reports the release of a key pressed together with Command.
    if (e.metaKey) return;
    const code = e.code;
    // Ctrl sits down, so Ctrl+S, Ctrl+D and friends must not open browser dialogs. Alt walks.
    if ((e.ctrlKey || e.altKey) && /^(Key[A-Z]|Arrow\w+)$/.test(code)) e.preventDefault();
    if (code === 'AltLeft' || code === 'AltRight') e.preventDefault();
    if (
      ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ControlLeft', 'ControlRight'].includes(
        code
      )
    ) {
      if (this.sim.phase === 'playing') e.preventDefault();
    }
    if (!e.repeat) {
      if (this.sim.street.contest) {
        const beats: Record<string, Beat> = {
          KeyW: 'up',
          ArrowUp: 'up',
          KeyS: 'down',
          ArrowDown: 'down',
          KeyA: 'left',
          ArrowLeft: 'left',
          KeyD: 'right',
          ArrowRight: 'right',
        };
        if (beats[code]) this.beatQueued = beats[code];
      }
      if (code === 'Tab') {
        e.preventDefault();
        this.stepQueued = e.shiftKey ? -1 : 1;
        return;
      }
      if (/^Digit[1-9]$/.test(code) && +code[5] <= WEAPONS.length) {
        this.slotQueued = +code[5] - 1;
        return;
      }
      if (code === 'KeyR') return this.radio.toggle();
      if (code === 'KeyJ') return this.radio.skip(1);
      if (code === 'KeyK') return this.radio.skip(-1);
      if (code === 'KeyY') return this.triggerPlayerAction('style');
      if (code === 'KeyC') {
        this.wideView = !this.wideView;
        this.chase.orbitYaw = this.chase.orbitPitch = 0;
        this.sim.toastText = this.wideView ? 'Wide camera' : 'Chase camera';
        this.sim.toastTimer = 1.4;
        return;
      }
      if (code === 'KeyF') this.interactQueued = true;
      else if (code === 'Space') this.jumpQueued = true;
      else if (code === 'KeyZ' || code === 'ControlLeft' || code === 'ControlRight') this.sitQueued = true;
      else if (code === 'KeyE') this.talkQueued = true;
      else if (code === 'KeyG') this.squadQueued = true;
      else if (code === 'KeyT') this.sideJobQueued = true;
      else if (code === 'KeyX') this.hydraulicsQueued = true;
      else if (code === 'KeyQ') this.hitQueued = true;
      else if (code === 'KeyH') this.heavyQueued = true;
    }
    this.heldKeys.add(code);
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    // Some browsers open their menu when Alt is let go.
    if (e.key === 'Alt' && this.sim.phase === 'playing') e.preventDefault();
    this.heldKeys.delete(e.code);
  };

  private buttons = 0;
  /** A second mouse button arrives as a move, not as a new press, so compare the whole set. */
  private syncButtons(e: PointerEvent): void {
    const before = this.buttons;
    this.buttons = e.buttons;
    for (const [bit, button] of [
      [2, 2],
      [1, 0],
    ])
      if (e.buttons & bit && !(before & bit)) this.pressButton(e, button);
      else if (!(e.buttons & bit) && before & bit) this.releaseButton(e, button);
  }
  private handleMouseDown = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse') this.syncButtons(e);
    else this.pressButton(e, e.button);
  };
  private pressButton(e: PointerEvent, button: number): void {
    this.audio.unlock();
    this.radio.gesture();
    if (this.mapOpen || this.sim.phase !== 'playing' || this.sim.street.market.menu) return;
    const gun = armed(this.sim.street.arms),
      onFoot = !getPlayerVehicle(this.sim);
    if (button === 2) {
      this.focusButton = true;
      if (gun && e.pointerType === 'mouse') {
        this.aimHeld = true;
        this.lastPointerX = e.clientX;
        this.lastPointerY = e.clientY;
        if (onFoot) {
          // Look where the camera was looking, then steer the sights with the mouse.
          this.sim.player.yaw += this.chase.orbitYaw;
          this.chase.orbitYaw = this.chase.orbitPitch = 0;
        }
        try {
          void Promise.resolve(this.renderer.domElement.requestPointerLock()).catch(() => {});
        } catch {
          // Aiming still works with a free cursor.
        }
      }
      return;
    }
    if (button !== 0 || this.isOrbitDragging) return;
    // With a gun out the left button is the trigger. In a car, hold the right button to lean out.
    if (
      e.pointerType === 'mouse' &&
      ((gun && (onFoot || this.aimHeld)) || (onFoot && this.sim.street.arms.held === 'spray'))
    ) {
      this.fireHeld = true;
      this.hitQueued = true;
      return;
    }
    this.isOrbitDragging = true;
    this.pointerDownOnCanvas = true;
    this.orbitPointer = e.pointerId;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.pointerDownX = e.clientX;
    this.pointerDownY = e.clientY;
    this.chase.touched();
  }

  private handleMouseMove = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse' && this.buttons && e.buttons !== this.buttons) this.syncButtons(e);
    if (this.aimHeld) {
      const locked = document.pointerLockElement === this.renderer.domElement;
      const mx = locked ? e.movementX : e.clientX - this.lastPointerX,
        my = locked ? e.movementY : e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      if (getPlayerVehicle(this.sim)) this.chase.orbitYaw -= mx * 0.0038;
      else this.sim.player.yaw -= mx * 0.0032;
      this.aimPitch = Math.max(-0.7, Math.min(0.85, this.aimPitch - my * 0.0026));
      this.chase.touched();
      return;
    }
    if (!this.isOrbitDragging || e.pointerId !== this.orbitPointer) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.chase.orbitYaw -= dx * 0.0065;
    this.chase.orbitPitch = Math.max(-0.24, Math.min(0.68, this.chase.orbitPitch + dy * 0.005));
    this.chase.touched();
  };

  private handleMouseUp = (e: PointerEvent): void => {
    if (e.type === 'pointercancel') {
      this.releaseGun();
      this.releaseButton(e, 0);
    } else if (e.pointerType === 'mouse') this.syncButtons(e);
    else this.releaseButton(e, e.button);
  };
  private releaseButton(e: PointerEvent, button: number): void {
    if (button === 2) {
      this.focusButton = this.aimHeld = false;
      this.aimPitch = 0;
      if (document.pointerLockElement) document.exitPointerLock();
    }
    if (button === 0 && this.fireHeld) {
      this.fireHeld = false;
      return;
    }
    if ((button === 0 || e.type === 'pointercancel') && e.pointerId === this.orbitPointer) {
      if (this.pointerDownOnCanvas && this.sim.phase === 'playing' && !getPlayerVehicle(this.sim)) {
        const dragDist = Math.hypot(e.clientX - this.pointerDownX, e.clientY - this.pointerDownY);
        // On a touch screen a tap only moves the camera. Punch has its own button.
        if (dragDist < 6 && e.pointerType === 'mouse') {
          this.audio.unlock();
          this.hitQueued = true;
        }
      }
      this.isOrbitDragging = false;
      this.pointerDownOnCanvas = false;
      this.orbitPointer = -1;
    }
  }
  /** On-screen controls hold the same keys as a keyboard. */
  public holdKey(code: string, down: boolean): void {
    if (!down) {
      this.heldKeys.delete(code);
      return;
    }
    this.audio.unlock();
    this.radio.gesture();
    if (this.mapOpen || this.sim.phase !== 'playing' || this.heldKeys.has(code)) return;
    if (code === 'Space') this.jumpQueued = true;
    else if (code === 'KeyF') this.interactQueued = true;
    else if (code === 'KeyQ') this.hitQueued = true;
    if (this.sim.street.contest) {
      const beat = ({ KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right' } as Record<string, Beat>)[code];
      if (beat) this.beatQueued = beat;
    }
    this.heldKeys.add(code);
  }

  private handleBlur = (): void => {
    this.heldKeys.clear();
    this.releaseGun();
    this.hitQueued = false;
    this.heavyQueued = false;
    this.isOrbitDragging = false;
    this.pointerDownOnCanvas = false;
  };

  private handleVisibility = (): void => {
    this.wakeRenderer();
    this.lastTimeMs = performance.now();
    this.updateMusic();
    if (document.hidden) {
      this.heldKeys.clear();
      this.releaseGun();
      this.hitQueued = false;
      this.heavyQueued = false;
      this.isOrbitDragging = false;
      this.pointerDownOnCanvas = false;
      this.audio.silenceLoops();
    }
  };

  private readInputState(): InputState {
    // An impact freezes the world for a few frames. Keep the presses for the next live one.
    const frozen = this.sim.phase === 'playing' && this.sim.hitstopTimer > 0;
    const forward = this.heldKeys.has('KeyW') || this.heldKeys.has('ArrowUp');
    const backward = this.heldKeys.has('KeyS') || this.heldKeys.has('ArrowDown');
    const left = this.heldKeys.has('KeyA') || this.heldKeys.has('ArrowLeft');
    const right = this.heldKeys.has('KeyD') || this.heldKeys.has('ArrowRight');
    const handbrake = this.heldKeys.has('Space');
    const sprint = this.heldKeys.has('ShiftLeft') || this.heldKeys.has('ShiftRight');
    const pressed = (queued: boolean) => queued && !frozen;
    const interactJustPressed = pressed(this.interactQueued);
    const jumpJustPressed = pressed(this.jumpQueued);
    const sitJustPressed = pressed(this.sitQueued);
    const talkJustPressed = pressed(this.talkQueued);
    const squadJustPressed = pressed(this.squadQueued);
    const sideJobJustPressed = pressed(this.sideJobQueued);
    const hydraulicsJustPressed = pressed(this.hydraulicsQueued);
    const hitJustPressed = pressed(this.hitQueued);
    const heavyJustPressed = pressed(this.heavyQueued);
    const slot = frozen ? undefined : this.slotQueued,
      step = frozen ? 0 : this.stepQueued,
      beat = this.beatQueued;
    if (!frozen) {
      this.slotQueued = this.beatQueued = undefined;
      this.stepQueued = 0;
      this.heavyQueued = false;
      this.interactQueued = false;
      this.jumpQueued = false;
      this.sitQueued = false;
      this.talkQueued = false;
      this.squadQueued = false;
      this.sideJobQueued = false;
      this.hydraulicsQueued = false;
      this.hitQueued = false;
    }
    return {
      forward,
      backward,
      left,
      right,
      handbrake,
      descend:
        this.heldKeys.has('KeyZ') || this.heldKeys.has('ControlLeft') || this.heldKeys.has('ControlRight'),
      sprint,
      walk: !sprint && (this.heldKeys.has('AltLeft') || this.heldKeys.has('AltRight')),
      interactJustPressed,
      jumpJustPressed,
      sitJustPressed,
      talkJustPressed,
      squadJustPressed,
      sideJobJustPressed,
      hydraulicsJustPressed,
      hitJustPressed,
      heavyJustPressed,
      guard: this.heldKeys.has('KeyB'),
      focus: this.focusButton || this.heldKeys.has('KeyL'),
      fire: this.fireHeld || this.heldKeys.has('KeyQ'),
      aim: this.aimHeld || this.heldKeys.has('KeyL'),
      weaponSlot: slot,
      weaponStep: step,
      beat,
      viewYaw: this.sim.player.yaw + this.chase.orbitYaw,
      ...this.sights(),
    };
  }

  /** Turn the crosshair in the middle of the screen into a direction from the gun. */
  private sights(): Partial<InputState> {
    const p = this.sim.player;
    if (!this.aimHeld || p.inVehicleId || !armed(this.sim.street.arms) || p.isSitting) return {};
    const eye = this.shoulder(p.yaw);
    const hit = trace(this.sim, eye, p.yaw, this.aimPitch, 90);
    const d = Math.max(5, hit.d);
    const tx = eye.x + Math.sin(p.yaw) * d,
      ty = eye.y + Math.tan(this.aimPitch) * d,
      tz = eye.z + Math.cos(p.yaw) * d;
    const dx = tx - p.x,
      dz = tz - p.z;
    return {
      precise: true,
      aimYaw: Math.atan2(dx, dz),
      aimPitch: Math.atan2(ty - p.y - 1.42, Math.hypot(dx, dz)),
    };
  }
  private shoulder(yaw: number) {
    const p = this.sim.player;
    return { x: p.x - Math.cos(yaw) * 0.62, y: p.y + 1.72, z: p.z + Math.sin(yaw) * 0.62 };
  }
  public buyItem(id: string): void {
    if (buy(this.sim, id)) {
      this.audio.playChime('collectible');
      this.dress();
      this.progressed = true;
    }
    this.onHudUpdate(buildHudSnapshot(this.sim));
  }
  public closeShop(): void {
    closeMenu(this.sim);
    this.heldKeys.clear();
    this.releaseGun();
    this.lastTimeMs = performance.now();
    this.onHudUpdate(buildHudSnapshot(this.sim));
  }
  public cheat(code: string): boolean {
    const ok = (this.sim.phase === 'playing' || this.sim.phase === 'paused') && enterCheat(this.sim, code);
    if (ok) this.audio.playChime('stunt_bonus');
    this.onHudUpdate(buildHudSnapshot(this.sim));
    return ok;
  }
  /** Letters typed into the console must not steer the car. */
  public dropKeys(): void {
    this.heldKeys.clear();
    this.releaseGun();
  }

  public triggerPlayerAction(
    action:
      | 'jump'
      | 'sit'
      | 'interact'
      | 'squad'
      | 'radio'
      | 'sidejob'
      | 'hydraulics'
      | 'hit'
      | 'style'
      | 'heavy'
      | 'weapon'
  ): void {
    this.audio.unlock();
    if (this.sim.phase !== 'playing') return;
    if (action === 'weapon') this.stepQueued = 1;
    else if (action === 'jump') this.jumpQueued = true;
    else if (action === 'sit') this.sitQueued = true;
    else if (action === 'interact') this.talkQueued = true;
    else if (action === 'squad') this.squadQueued = true;
    else if (action === 'radio') this.radio.toggle();
    else if (action === 'sidejob') this.sideJobQueued = true;
    else if (action === 'hydraulics') this.hydraulicsQueued = true;
    else if (action === 'hit') this.hitQueued = true;
    else if (action === 'heavy') this.heavyQueued = true;
    else if (action === 'style' && !this.mapOpen && !getPlayerVehicle(this.sim)) cycleStyle(this.sim);
  }

  public saveGame(): boolean {
    const ok = saveSafehouseProgress(this.sim);
    if (ok) {
      this.progressed = true;
      this.sim.toastText = 'Taraz Explorer progress saved!';
      this.sim.toastTimer = 3.0;
      this.audio.playChime('pickup');
      this.onHudUpdate(buildHudSnapshot(this.sim));
    }
    return ok;
  }

  public loadGame(): boolean {
    const ok = loadSafehouseProgress(this.sim, true);
    if (ok) {
      this.progressed = true;
      this.snapCamera();
      this.syncVehicleRigs();
      this.syncPeople(this.frameTime);
      this.audio.playChime('pickup');
      this.onHudUpdate(buildHudSnapshot(this.sim));
    }
    return ok;
  }

  public startIntro(): void {
    this.audio.unlock();
    this.clearParticles();
    this.progressed = false;
    this.sim = createInitialSimState('intro');
    this.lastTimeMs = performance.now();
    this.sim.timeOfDayHours = 17.58;
    this.updateMusic();
    document.body.dataset.state = 'intro';
    this.heldKeys.clear();
    this.releaseGun();
    this.hitQueued = false;
    this.heavyQueued = false;
    this.isOrbitDragging = false;
    this.chase.orbitYaw = 0;
    this.chase.orbitPitch = 0;
    this.syncVehicleRigs();
    this.syncPeople(this.frameTime);
    this.onHudUpdate(buildHudSnapshot(this.sim));
    this.stationReady = false;
  }

  // Progress is written after every milestone. A visit without one never touches the save.
  private progressed = false;
  private autosave(): void {
    if (this.sim.phase !== 'playing' && this.sim.phase !== 'paused' && this.sim.phase !== 'gameover') return;
    this.progressed = true;
    saveSafehouseProgress(this.sim);
  }
  private handlePageHide = (): void => {
    if (this.progressed && this.sim.phase !== 'title' && this.sim.phase !== 'intro')
      saveSafehouseProgress(this.sim);
  };
  // Ctrl+W closes the tab while walking. Ask first, but only when Ctrl is held.
  private handleUnload = (e: BeforeUnloadEvent): void => {
    if (this.sim.phase !== 'playing') return;
    if (this.heldKeys.has('ControlLeft') || this.heldKeys.has('ControlRight')) e.preventDefault();
  };
  public hasSave(): boolean {
    return hasSavedProgress();
  }
  /** Title screen: carry on from the last autosave without the arrival film. */
  public continueGame(): boolean {
    this.restartGame(true);
    if (!loadSafehouseProgress(this.sim, true)) {
      this.restartGame(false);
      return false;
    }
    this.progressed = true;
    this.sim.toastText = 'Welcome back, Nurislam';
    this.snapCamera();
    this.syncVehicleRigs();
    this.syncPeople(this.frameTime);
    this.onHudUpdate(buildHudSnapshot(this.sim));
    return true;
  }
  /** After the last contract: keep the city, the money and the cars. */
  public keepRoaming(): void {
    if (this.sim.phase !== 'gameover') return;
    this.sim.outcome = 'none';
    this.setPhase('playing');
  }
  /** How far the camera can go back before something solid is in the way. */
  private wallAlong = (from: THREE.Vector3, direction: THREE.Vector3, length: number): number => {
    _raycaster.set(from, direction);
    _raycaster.far = length;
    this.cameraCandidates.length = 0;
    for (const { mesh, bounds } of this.cameraSolids)
      if (bounds.distanceToPoint(from) < length && _raycaster.ray.intersectsBox(bounds)) this.cameraCandidates.push(mesh);
    const hits = this.cameraHits;
    hits.length = 0;
    _raycaster.intersectObjects(this.cameraCandidates, false, hits);
    return hits[0]?.distance ?? Infinity;
  };
  private snapCamera(): void {
    this.chase.snap();
    const car = getPlayerVehicle(this.sim);
    const { x, z, yaw } = car ?? this.sim.player;
    const fx = Math.sin(yaw),
      fz = Math.cos(yaw),
      back = car ? 11 : 4.8;
    this.camPos.set(x - fx * back, car ? 5.4 : 2.4, z - fz * back);
    this.camTarget.set(x + fx * 4, 1.5, z + fz * 4);
  }
  private clearParticles(): void {
    for (const p of this.particles) p.active = false;
    this.updateParticles(0);
  }

  public skipIntro(): void {
    if (this.sim.phase !== 'intro') return;
    finishIntro(this.sim);
    this.arrive();
  }

  public setPhase(nextPhase: GamePhase): void {
    this.audio.unlock();
    const resume = this.sim.phase === 'paused';
    this.sim.phase = nextPhase;
    this.wakeRenderer();
    this.lastTimeMs = performance.now();
    this.updateMusic();
    document.body.dataset.state = nextPhase;
    this.heldKeys.clear();
    this.releaseGun();
    this.hitQueued = false;
    this.heavyQueued = false;
    this.isOrbitDragging = false;
    if (nextPhase !== 'playing') {
      this.readInputState();
      this.audio.silenceLoops();
    } else if (!resume) this.snapCamera();
    this.onHudUpdate(buildHudSnapshot(this.sim));
  }

  public restartGame(startPlaying = true): void {
    this.audio.unlock();
    const targetPhase: GamePhase = startPlaying ? 'playing' : 'title';
    this.sim = createInitialSimState(targetPhase);
    this.wakeRenderer();
    this.updateMusic();
    this.wideView = false;
    this.playerRig.root.visible = false;
    document.body.dataset.state = targetPhase;
    this.heldKeys.clear();
    this.releaseGun();
    this.hitQueued = false;
    this.heavyQueued = false;
    this.isOrbitDragging = false;
    this.chase.orbitYaw = 0;
    this.chase.orbitPitch = 0;
    this.syncVehicleRigs();
    this.syncPeople(this.frameTime);
    this.trainGroup.position.set(TRAIN_REST_X, 0, TRAIN_REST_Z);
    this.clearParticles();
    this.progressed = false;
    if (startPlaying) this.snapCamera();
    this.onHudUpdate(buildHudSnapshot(this.sim));
  }

  public triggerMission(missionId: string): void {
    this.audio.unlock();
    if (startMission(this.sim, missionId)) {
      this.audio.playChime('checkpoint');
      this.syncVehicleRigs();
      this.onHudUpdate(buildHudSnapshot(this.sim));
    }
  }

  public cancelMission(): void {
    abandonMission(this.sim);
    this.syncVehicleRigs();
    this.onHudUpdate(buildHudSnapshot(this.sim));
  }

  public setCustomWaypoint(label: string, x: number, z: number): void {
    if (!inCity({ x, z })) return;
    // Keep the doorstep marker visible for the walk from the nearest street.
    const shop = CITY_GUIDE.some((b) => b.name === label && Math.hypot(b.x - x, b.z - z) < 0.01);
    this.sim.customWaypoint = {
      label,
      ...(shop ? { x, z } : streetAccess({ x, z }).point),
    };
    this.sim.toastText = `GPS Waypoint set: ${label}`;
    this.sim.toastTimer = 3;
    this.onHudUpdate(buildHudSnapshot(this.sim));
  }

  public clearCustomWaypoint(): void {
    this.sim.customWaypoint = null;
    this.sim.toastText = 'GPS waypoint cleared';
    this.sim.toastTimer = 2;
    this.onHudUpdate(buildHudSnapshot(this.sim));
  }

  public toggleMute(): boolean {
    const next = !this.audio.isMuted();
    this.audio.setMuted(next);
    this.updateMusic();
    return next;
  }

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 8);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private coverCamera(t: number) {
    this.camera.fov = 45;
    this.camera.updateProjectionMatrix();
    this.camera.position.set(-10.3 + Math.sin(t * 0.14) * 0.8, 1.45 + 0.2 * Math.cos(t * 0.19), 491.6);
    this.camera.lookAt(-15.3, 1.1, 500.5);
  }

  // Two trackside cuts, then a continuous move into the ordinary third-person camera.
  private arrivalCamera(t: number) {
    this.syncVehicleRigs();
    this.syncPeople(this.frameTime);
    const dimash = this.cast.rigOf('npc_dimash');
    const smooth = THREE.MathUtils.smoothstep;
    const place = (out: THREE.Vector3, along: number, height: number, across: number) => {
      const p = stationPoint(along, across);
      out.set(p.x, height, p.z);
    };
    // Both friends step down to the platform, then split into two lanes.
    this.arrival.update(t, this.playerRig, dimash, this.sim.player, this.stage.brightness, this.textures);
    if (t < TRAIN_STOP) {
      // The westbound locomotive crosses the square below a descending crane.
      const k = (t - ARRIVAL_START) / (TRAIN_STOP - ARRIVAL_START);
      place(this.camPos, -31 + 22 * k, 20 - 9 * k, 35 - 12 * k);
      place(this.camTarget, 3 - 7 * k, 4.6, -9);
      this.camera.fov = 52 + 6 * k;
      this.arrivalLens = null;
    } else if (t < FOLLOW_SHOT) {
      const k = (t - TRAIN_STOP) / (FOLLOW_SHOT - TRAIN_STOP);
      place(this.camPos, -4.7 + k * 2.85, 1.42 + 0.32 * k, -8.55 - 1.9 * k);
      place(this.camTarget, 0, 1.75 - 0.72 * k, -1.73 - 4.22 * k);
      this.camera.fov = 44 + 7 * k;
      this.arrivalLens = { focus: 6.6 - 1.6 * k, blur: 0.4 };
    } else {
      const k = smooth(t, FOLLOW_SHOT, INTRO_LENGTH);
      const { x, z, yaw } = this.sim.player,
        fx = Math.sin(yaw),
        fz = Math.cos(yaw);
      const d = 4.85 * Math.cos(0.245);
      place(this.camPos, 1.95, 2.68, -2.15);
      this.camPos.lerp(_vecA.set(x - fx * d, 1.1 + 4.85 * Math.sin(0.245), z - fz * d), k);
      place(this.camTarget, 0, 1.78, -10.4);
      this.camTarget.lerp(_vecA.set(x + fx * 3, 1.55, z + fz * 3), k);
      this.camera.fov = 66 - 11 * k;
      this.arrivalLens = k < 0.9 ? { focus: 6.5, blur: 0.3 * (1 - k / 0.9) } : null;
    }
    // Protect the two-shot in portrait orientation.
    if (this.camera.aspect < 1.12)
      this.camera.fov +=
        Math.min(31, (1.12 - this.camera.aspect) * 49) * (1 - smooth(t, FOLLOW_SHOT, INTRO_LENGTH));
    this.camera.updateProjectionMatrix();
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camTarget);
  }

  private arrive() {
    this.stage.jumped();
    this.updateMusic();
    document.body.dataset.state = 'playing';
    this.chase.orbitYaw = this.chase.orbitPitch = 0;
    this.isOrbitDragging = false;
    this.arrivalCamera(INTRO_LENGTH);
    this.onHudUpdate(buildHudSnapshot(this.sim));
  }

  private updateDayNightLighting(hours: number): void {
    const { street, phase, player } = this.sim,
      room = phase === 'playing' ? currentRoom(player) : undefined;
    this.stage.setTime(hours, this.storm(), street.weather.kind, !!room, this.windTimeUniform.value);
    this.stage.indoors(room, player);
    landmarkNight(this.stage.night.value);
  }

  private tick = (): void => {
    if (this.disposed) return;
    if (this.mapOpen || document.hidden || this.sim.phase === 'paused' || this.sim.phase === 'gameover') {
      this.sleeping = true;
      return;
    }
    const now = performance.now();
    const rawDt = (now - this.lastTimeMs) / 1000;
    this.meter.frame(rawDt);
    this.lastTimeMs = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
    this.frameTime = dt;
    if (this.sim.phase === 'playing') this.keepPace(rawDt);

    // One clock drives the river, the trees, the grass and the clouds.
    this.windTimeUniform.value += dt;
    this.updateDayNightLighting(this.sim.phase === 'title' ? 16.6 : this.sim.timeOfDayHours);

    if (this.sim.phase === 'title') {
      this.sim.elapsedTime += dt;
      this.coverCamera(this.sim.elapsedTime);
      this.trainGroup.position.set(TRAIN_REST_X, 0, TRAIN_REST_Z);

      // Slowly advance ambient traffic & pedestrians on title screen for living world motion
      for (const v of this.sim.vehicles) {
        if (v.aiRole === 'traffic') {
          v.wheelSpin += dt * 14;
        }
      }
      stepNpcs(this.sim.npcs, 0, -999, 0, false, dt, this.sim.aabbs, null, false);
      this.syncPeople(dt);
    } else if (this.sim.phase === 'intro') {
      const introFinished = stepIntroCutscene(this.sim, rawDt);
      if (introFinished) this.arrive();
      else if (this.sim.introElapsed >= ARRIVAL_START) {
        // Clouds and shadows of the hidden picture below are a minute old by now.
        if (this.stationReady) this.stage.jumped();
        this.stationReady = false;
        this.arrivalCamera(this.sim.introElapsed);
      } else {
        // No hidden WebGL redraws underneath the opaque 2D sequence, except for one: the station,
        // while the intro still fades in from black. That sends it to the graphics card, so the
        // change to 3D does not stutter.
        if (!this.stationReady && this.sim.introElapsed > 0.1) {
          this.stationReady = true;
          this.stage.jumped();
          this.arrivalCamera(ARRIVAL_START);
          this.drawScene();
        }
        this.frameId = requestAnimationFrame(this.tick);
        return;
      }
    } else {
      const prevPhase = this.sim.phase;
      const input = this.readInputState();
      if (this.sim.phase === 'playing') {
        this.crowd.activate(this.sim);
        recycleTraffic(this.sim, createVehicle, this.isSoftwareGl ? 8 : 18);
      }
      stepSimulation(this.sim, input, dt);

      if (this.sim.phase !== prevPhase) {
        document.body.dataset.state = this.sim.phase;
        this.audio.silenceLoops();
        // The loop sleeps on the results screen, so settle sound and input here.
        this.heldKeys.clear();
        this.updateMusic();
      }

      // Process discrete sim events for audio & particles
      for (const ev of this.sim.events) {
        if (ev.type === 'gunshot') {
          this.audio.playGunshot(ev.intensity);
          this.stage.flash(1, ev.x, 1.4, ev.z, 11, [26, 16, 7], 0.08);
          continue;
        }
        if (ev.type === 'ricochet') {
          for (let i = 0; i < 4; i++)
            this.spawnParticle(
              ev.x,
              ev.y ?? 1,
              ev.z,
              (Math.random() - 0.5) * 5,
              1 + Math.random() * 3,
              (Math.random() - 0.5) * 5,
              0.13,
              0.22,
              ev.intensity ? 0xffd9a0 : 0xe8d9b8
            );
          continue;
        }
        if (ev.type === 'explosion') {
          const away = Math.hypot(ev.x - this.sim.player.x, ev.z - this.sim.player.z);
          this.audio.playExplosion(Math.max(0.1, 1 - away / 160));
          this.stage.flash(0, ev.x, 2.6, ev.z, 42, [420, 190, 60], 0.75);
          for (let i = 0; i < 34; i++)
            this.spawnParticle(
              ev.x + (Math.random() - 0.5) * 2,
              0.8,
              ev.z + (Math.random() - 0.5) * 2,
              (Math.random() - 0.5) * 17,
              4 + Math.random() * 11,
              (Math.random() - 0.5) * 17,
              i % 3 ? 1.5 : 2.4,
              0.6 + Math.random() * 0.7,
              i % 3 === 0 ? 0x38383a : i % 2 ? 0xff9a2e : 0xffd34d
            );
          continue;
        }
        if (ev.type === 'dry_fire') {
          this.audio.playChime('door');
          continue;
        }
        if (ev.type === 'war' || ev.type === 'turf_won' || ev.type === 'tag') {
          this.audio.playChime(
            ev.type === 'turf_won' ? 'mission_complete' : ev.type === 'war' ? 'wanted' : 'collectible'
          );
          if (ev.type !== 'war') this.autosave();
          continue;
        }
        if (
          ev.type === 'collision_heavy' ||
          ev.type === 'collision_light' ||
          ev.type === 'target_hit' ||
          ev.type === 'pedestrian_hit'
        ) {
          this.audio.playImpact(ev.intensity);
          if (ev.melee) continue; // Keep collision sparks for traffic.
          const count = ev.type === 'collision_light' ? 6 : ev.type === 'pedestrian_hit' ? 9 : 16;
          for (let i = 0; i < count; i++) {
            this.spawnParticle(
              ev.x,
              0.9,
              ev.z,
              (Math.random() - 0.5) * 14,
              3 + Math.random() * 6,
              (Math.random() - 0.5) * 14,
              ev.type === 'pedestrian_hit' ? 0.12 : 0.85,
              ev.type === 'pedestrian_hit' ? 0.19 : 0.45 + Math.random() * 0.25,
              ev.type === 'target_hit' ? 0xf97316 : ev.type === 'pedestrian_hit' ? 0xffda87 : 0xfacc15
            );
          }
        } else if (ev.type === 'checkpoint') {
          this.audio.playChime('checkpoint');
          for (let i = 0; i < 14; i++) {
            this.spawnParticle(
              ev.x,
              1.2,
              ev.z,
              (Math.random() - 0.5) * 10,
              4 + Math.random() * 6,
              (Math.random() - 0.5) * 10,
              0.9,
              0.6,
              0x22d3ee
            );
          }
        } else if (ev.type === 'mission_complete') {
          this.audio.playChime('mission_complete');
          this.autosave();
          for (let i = 0; i < 24; i++) {
            this.spawnParticle(
              ev.x,
              1.6,
              ev.z,
              (Math.random() - 0.5) * 16,
              6 + Math.random() * 8,
              (Math.random() - 0.5) * 16,
              1.0,
              0.9,
              0xfbbf24
            );
          }
        } else if (ev.type === 'patrol_shot') {
          this.audio.playPatrolShot();
        } else if (ev.type === 'horn') {
          const far = Math.hypot(ev.x - this.sim.player.x, ev.z - this.sim.player.z);
          this.audio.playHorn(ev.intensity > 1, Math.max(0, 1 - far / 45));
        } else if (ev.type === 'player_hit') {
          this.audio.playImpact(ev.intensity + 6);
        } else if (ev.type === 'mission_fail') {
          this.audio.playChime('busted');
        } else if (ev.type === 'wanted_up') {
          this.audio.playChime('wanted');
        } else if (ev.type === 'enter_vehicle' || ev.type === 'exit_vehicle') {
          this.audio.playChime('door');
        } else if (ev.type === 'stunt_bonus' || ev.type === 'sidejob_complete') {
          this.audio.playChime('stunt_bonus');
          this.autosave();
          for (let i = 0; i < 18; i++) {
            this.spawnParticle(
              ev.x,
              1.4,
              ev.z,
              (Math.random() - 0.5) * 12,
              5 + Math.random() * 6,
              (Math.random() - 0.5) * 12,
              0.9,
              0.7,
              ev.type === 'stunt_bonus' ? 0x22d3ee : 0x34d399
            );
          }
        } else if (ev.type === 'collectible' || ev.type === 'respray') {
          this.audio.playChime(ev.type);
          if (ev.type === 'collectible') this.autosave();
          for (let i = 0; i < 16; i++) {
            this.spawnParticle(
              ev.x,
              1.3,
              ev.z,
              (Math.random() - 0.5) * 10,
              4 + Math.random() * 5,
              (Math.random() - 0.5) * 10,
              0.85,
              0.65,
              ev.type === 'collectible' ? 0xfbbf24 : 0x2dd4bf
            );
          }
        } else if (ev.type === 'busted' || ev.type === 'wasted') {
          this.audio.playChime(ev.type);
          this.sim.cameraTrauma = 0.85;
        } else if (ev.type === 'pickup') {
          this.audio.playChime(ev.type);
          for (let i = 0; i < 14; i++) {
            this.spawnParticle(
              ev.x,
              1.3,
              ev.z,
              (Math.random() - 0.5) * 10,
              4 + Math.random() * 5,
              (Math.random() - 0.5) * 10,
              0.85,
              0.6,
              0x38bdf8
            );
          }
        } else if (ev.type === 'hydraulics') {
          this.audio.playChime('hydraulics');
        } else if (ev.type === 'melee_swing') {
          this.audio.playPunchSwoosh();
        } else if (ev.type === 'pedestrian_dead' && !ev.melee) {
          this.audio.playImpact(18);
          for (let i = 0; i < 16; i++) {
            this.spawnParticle(
              ev.x,
              0.7,
              ev.z,
              (Math.random() - 0.5) * 8,
              2.5 + Math.random() * 5.5,
              (Math.random() - 0.5) * 8,
              0.1,
              0.28,
              i % 2 === 0 ? 0xefd38c : 0xe9b455
            );
          }
        }
      }

      // Continuous tire drift smoke, Nitro exhaust flames & audio update
      const car = getPlayerVehicle(this.sim);
      if (car && car.isDrifting && Math.random() < 0.65) {
        const bx = car.x - Math.sin(car.yaw) * 1.6;
        const bz = car.z - Math.cos(car.yaw) * 1.6;
        this.spawnParticle(
          bx + (Math.random() - 0.5) * 1.1,
          0.25 + car.y,
          bz + (Math.random() - 0.5) * 1.1,
          (Math.random() - 0.5) * 2.2,
          0.9 + Math.random() * 1.2,
          (Math.random() - 0.5) * 2.2,
          1.35,
          0.55,
          0xd8d4cc
        );
      }
      if (car && input.sprint && car.throttle > 0.1 && car.nitro > 0.5 && !input.handbrake) {
        const bx = car.x - Math.sin(car.yaw) * 2.25;
        const bz = car.z - Math.cos(car.yaw) * 2.25;
        this.spawnParticle(
          bx + (Math.random() - 0.5) * 0.45,
          0.42 + car.y,
          bz + (Math.random() - 0.5) * 0.45,
          -Math.sin(car.yaw) * 8 + (Math.random() - 0.5) * 1.4,
          0.35 + Math.random() * 0.5,
          -Math.cos(car.yaw) * 8 + (Math.random() - 0.5) * 1.4,
          0.72,
          0.24,
          Math.random() > 0.35 ? 0x38bdf8 : 0xfbbf24
        );
      }

      const pSpeed = Math.hypot(this.sim.player.vx, this.sim.player.vz);
      this.updateMusic();
      this.audio.updateContinuous(
        this.sim.phase === 'playing',
        Boolean(car) && car!.specId !== 'city_bmx' && !this.sim.street.market.menu,
        pSpeed,
        car ? car.throttle : 0,
        car ? car.driftIntensity : 0,
        this.sim.pursuit.hidden > 1.1 ? 0 : this.sim.wantedLevel,
        this.sim.elapsedTime
      );

      const w = this.sim.street.weather;
      this.audio.ambience(
        this.sim.phase === 'playing' &&
          w.kind !== 'clear' &&
          w.kind !== 'fog' &&
          !currentRoom(this.sim.player)
          ? w.amount * (w.kind === 'rain' ? 1 : w.kind === 'dust' ? 0.8 : 0.25)
          : 0,
        this.sim.phase === 'playing' && this.sim.street.flight.jetpack && this.sim.player.y > 0.2,
        w.kind === 'rain' ? 2600 : 520
      );
      this.syncVehicleRigs(dt);
      this.syncPeople(dt);
      this.syncPlayer(dt);

      // Mission beacons visibility & spin
      for (const m of TARAZ_MISSIONS) {
        const beacon = this.missionStartBeacons[m.id];
        if (!beacon) continue;
        const show = this.sim.activeMission === null && !this.sim.completedMissionIds.includes(m.id);
        beacon.visible = show;
        if (show) {
          beacon.children[2].rotation.y += dt * 2.2;
          beacon.children[2].position.y = 3.2 + Math.sin(this.sim.elapsedTime * 3) * 0.35;
        }
      }

      if (this.sim.activeMission) {
        const mDef = TARAZ_MISSIONS.find((m) => m.id === this.sim.activeMission?.missionId);
        if (mDef) {
          let cx = 0;
          let cz = 0;
          if (mDef.type === 'interceptor') {
            const target = this.sim.vehicles.find((v) => v.id === this.sim.activeMission?.targetVehicleId);
            cx = target?.x ?? 190;
            cz = target?.z ?? 0;
          } else {
            const cp = mDef.checkpoints[this.sim.activeMission.checkpointIndex];
            cx = cp?.x ?? 0;
            cz = cp?.z ?? 0;
          }
          this.activeCheckpointRing.visible = true;
          this.activeCheckpointRing.position.set(cx, 0, cz);
          this.activeCheckpointRing.children[2].rotation.y += dt * 3.2;
        }
      } else {
        this.activeCheckpointRing.visible = false;
      }

      if (this.sim.customWaypoint) {
        this.customWaypointRing.visible = true;
        this.customWaypointRing.position.set(this.sim.customWaypoint.x, 0.125, this.sim.customWaypoint.z);
        this.customWaypointRing.children[2].rotation.y += dt * 2.4;
      } else {
        this.customWaypointRing.visible = false;
      }

      // Side-Job destination beacon
      if (this.sim.sideJob) {
        this.sideJobBeacon.visible = true;
        this.sideJobBeacon.position.set(this.sim.sideJob.targetX, 0, this.sim.sideJob.targetZ);
        this.sideJobBeacon.children[2].rotation.y += dt * 3.0;
      } else {
        this.sideJobBeacon.visible = false;
      }

      // Spinning Silk Road Collectible Coins
      for (const coin of TARAZ_COLLECTIBLES) {
        const mesh = this.collectibleMeshes[coin.id];
        if (!mesh) continue;
        const collected = this.sim.collectedIds.includes(coin.id);
        mesh.visible = !collected;
        if (!collected) {
          mesh.children[0].rotation.y += dt * 2.5;
          mesh.children[1].rotation.y -= dt * 3.2;
        }
      }

      // Spinning Silk Road Pickups, Safehouse Save Icon & Street Race Gate
      for (let i = 0; i < this.sim.pickups.length; i++) {
        const pState = this.sim.pickups[i];
        const mesh = this.pickupMeshes[pState.id];
        if (!mesh) continue;
        mesh.visible = pState.cooldown <= 0;
        if (mesh.visible && mesh.children[1]) {
          mesh.children[1].rotation.y += dt * 2.2;
        }
      }
      if (this.safehouseMarker?.children[1]) {
        this.safehouseMarker.children[1].rotation.y += dt * 2.0;
      }
      if (this.streetRaceMarker) {
        this.streetRaceMarker.visible = this.sim.sideJob?.kind !== 'race';
      }

      this.fx.update(this.sim, dt, this.camera, this.windTimeUniform.value);
      this.updateParticles(dt);

      const body = this.nurislam.actor,
        aiming = this.aimHeld && !car && this.sim.street.arms.aiming;
      this.chase.update(this.sim, {
        dt,
        wide: this.wideView,
        dragging: this.isOrbitDragging,
        sights: aiming ? this.aimPitch : null,
        beat: body.stride.phase,
        sprint: body.go * body.stride.mix[2],
        dip: this.nurislam.sag,
        wall: this.wallAlong,
      });
      if (this.chase.inside) this.playerRig.root.visible = false;
      this.chase.apply(this.camera, this.sim.cameraTrauma);

      // Throttled HUD snapshot (~10Hz)
      this.hudThrottleAccum += dt;
      if (this.hudThrottleAccum >= 0.095 || this.sim.phase !== prevPhase) {
        this.hudThrottleAccum = 0;
        this.onHudUpdate(buildHudSnapshot(this.sim));
      }
    }

    this.drawScene();
    this.scheduleNextFrame();
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    this.renderer.domElement.removeEventListener('wheel', this.handleWheel);
    window.removeEventListener('pointermove', this.handleMouseMove);
    window.removeEventListener('pointerup', this.handleMouseUp);
    window.removeEventListener('pointercancel', this.handleMouseUp);
    this.renderer.domElement.removeEventListener('pointerdown', this.handleMouseDown);
    this.renderer.domElement.removeEventListener('contextmenu', this.blockMenu);
    document.removeEventListener('visibilitychange', this.handleVisibility);
    window.removeEventListener('pagehide', this.handlePageHide);
    window.removeEventListener('beforeunload', this.handleUnload);

    this.radio.dispose();
    this.audio.dispose();
    this.textures.dispose();
    this.stage.dispose();
    this.meter.dispose();

    this.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh instanceof THREE.InstancedMesh) mesh.dispose();
      if (mesh instanceof THREE.SkinnedMesh) mesh.skeleton.dispose();
      if (mesh.geometry) mesh.geometry.dispose();
      if (mesh.material) {
        if (Array.isArray(mesh.material)) {
          mesh.material.forEach((m) => m.dispose());
        } else {
          mesh.material.map?.dispose();
          mesh.material.dispose();
        }
      }
    });

    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
