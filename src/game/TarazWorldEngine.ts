import { fromCar } from './bodywork';
import { type Division } from './response';
import { currentRoom } from './interiors';
import { clearReach, cycleStyle, residentOutfits } from './combat';
import { collisionIndex } from './spatial';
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
import { sortShadows } from './render/depth';
import { beacon } from './render/effects';
import { sleepWhenHidden } from './render/fuse';
import { Governor } from './render/governor';
import { Meadow } from './render/greenery';
import { estimate, GpuClock, Overlay, type Reading } from './render/overlay';
import { compose, crowdsOf, Limiter, loadSettings, parse, saveSettings, show, type Item, type Settings } from './render/settings';
import {
  loadChoice,
  lossAt,
  lowerLevel,
  rememberLoss,
  resolveLevel,
  safeLevel,
  saveChoice,
  TIERS,
  type Choice,
  type Level,
  type Tier,
} from './render/quality';
import { Solids } from './render/solids';
import { platform } from './render/atmosphere';
import { cardName, cardOf, isBuiltIn, isDirect3D, isSoftware, type CardState } from './render/card';
import { Stage } from './render/stage';
import { Arrival } from './motion/arrival';
import { ChaseCamera } from './motion/camera';
import { Cast, face } from './motion/cast';
import { doorAt } from './motion/driving';
import { PlayerMotion, WHEEL_TURNS } from './motion/player';
import { FleetView, type CarScene } from './cars/fleetView';
import { Chores } from './chores';
import { Benchmark, showReport } from './bench';
import { rehearsal } from './rehearsal';
import { dressBones } from './motion/skin';
import { Crowd } from './crowd';
import { TarazAudioEngine } from './audio';
import { VfxManager } from './vfx/manager';
import type { Muzzle } from './vfx/guns';
import {
  buildNpcCharacterMesh,
  buildPlayerCharacterMesh,
  shapeBody,
  type CharacterVisualRig,
} from './models';
import {
  CITY_GUIDE,
  TARAZ_COLLECTIBLES,
  TARAZ_MISSIONS,
  TARAZ_STATION_YAW,
  stationPoint,
} from './tarazMapData';
import { createProceduralTextures, type ProceduralTextureSet } from './textures';
import { stepNpcs } from './tarazNpcs';
import type { GamePhase, HudSnapshot, InputState, NpcState, VehicleState } from './types';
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
  advance,
  type WorldSimState,
} from './vehiclePhysics';

/** The cover shot keeps the car sharp and lets the station melt away. */
const TITLE_LENS = { focus: 10.4, blur: 0.55 };
const TRAIN_REST_X = -4;
const TRAIN_REST_Z = 549;

// Module-scope scratch math helpers (zero GC inside render loop)
const _vecA = new THREE.Vector3();
const _way = new THREE.Vector3();

/** Enough of an officer to sew the uniform. */
const officer = (division: Division) => ({ appearance: 'officer' as const, officer: { division } as NpcState['officer'] });
const LEVEL_NAMES: Record<Level, string> = { low: 'LOW', medium: 'MEDIUM', high: 'HIGH', ultra: 'ULTRA' },
  SHUT = [0, 0] as const,
  /** Half the height of the normal picture, one metre away. */
  VIEW_WIDTH = Math.tan(THREE.MathUtils.degToRad(58 / 2));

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
  /** Single items of the graphics menu that differ from the preset. */
  private settings: Settings = loadSettings();
  private tier: Tier = compose('high', this.settings);
  private overlay!: Overlay;
  private limiter = new Limiter();
  /** Milliseconds that the processor works on a frame, smoothed. */
  private cpu = 0;
  private governor = new Governor(
    () => this.choice === 'auto' && lowerLevel(this.level) !== null,
    () => this.settings.dynamic !== false
  );
  /** The level before the last step down, in case it has to be undone. */
  private before: Level | null = null;

  private sim: WorldSimState;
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
    const { tier } = this,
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
  }

  /** Focus of the last shots. It opens up as the player takes over. */
  private arrivalLens: { focus: number; blur: number } | null = null;
  /** The station has been drawn once behind the animated intro. */
  private stationReady = false;

  /** The player's choice, and the tier it leads to on this GPU. */
  public graphics(): { choice: Choice; level: Level } {
    return { choice: this.choice, level: this.heading ?? this.level };
  }
  public setGraphics(choice: Choice): void {
    this.choice = choice;
    saveChoice(choice);
    this.governor.reset();
    // Whoever chooses anew may try again what was too much before.
    rememberLoss(null);
    this.moveTo(this.levelFor(choice));
  }
  private levelFor(choice: Choice): Level {
    return safeLevel(resolveLevel(choice, this.gpu, this.isSoftwareGl, matchMedia('(pointer: coarse)').matches), lossAt());
  }
  /** The level that is being prepared, while the game still draws with the old one. */
  private heading: Level | null = null;
  private moves = 0;
  /** Change the level without a stop: its shaders are compiled before anything else changes. */
  private moveTo(level: Level): void {
    const move = ++this.moves;
    this.heading = level;
    void this.stage.prepare(compose(level, this.settings), this.camera).then(() => {
      if (move !== this.moves || this.disposed || this.lost) return;
      this.applyLevel(level);
      // The game sleeps behind the menu. Show the new look there at once.
      if (this.sleeping) this.drawScene();
    });
  }
  private applyLevel(level: Level): void {
    this.moves++;
    this.heading = null;
    this.level = level;
    const tier = (this.tier = compose(level, this.settings));
    this.renderer.setPixelRatio(this.pixelRatio());
    this.stage.post.setScale(this.share);
    this.stage.setTier(tier);
    this.fleet.setQuality(tier.cars);
    this.vfx.setLevel(this.settings.particles ?? level, tier.sheet);
    this.crowd.share = crowdsOf(level, this.settings).people;
  }
  /** The card that draws the game, and whether it is the weak one inside the processor. */
  public card(): { name: string; builtIn: boolean; windows: boolean } {
    return { name: cardName(this.gpu), builtIn: isBuiltIn(this.gpu), windows: isDirect3D(this.gpu) };
  }
  /** Told when the card is lost, back, or gone for good. */
  public onCard: (state: CardState) => void = () => {};
  /** The browser has lost the graphics card: its driver started anew, or the laptop changed to its other card. */
  private lost = false;
  private patience = 0;
  private cardLost = (): void => {
    if (this.lost || this.disposed) return;
    this.lost = true;
    rememberLoss(this.level);
    // The page may have to be loaded again. What was reached must not go with it.
    this.handlePageHide();
    this.dropKeys();
    this.audio.silenceLoops();
    this.updateMusic();
    this.patience = window.setTimeout(() => this.onCard('gone'), 6000);
    this.onCard('lost');
  };
  /** Paints everything again that was on the card, one level lower than before. */
  private cardBack = (): void => {
    if (this.disposed) return;
    clearTimeout(this.patience);
    // It happened behind the loading screen, where nothing can be picked up again.
    if (!this.frameId) return this.onCard('gone');
    this.overlay.gpu.renew();
    this.governor.reset();
    const level = this.levelFor(this.choice);
    this.stage.renew(compose(level, this.settings));
    this.applyLevel(level);
    void this.stage.warm(this.camera).then(() => {
      if (this.disposed) return;
      this.lost = false;
      if (this.bench) this.endBenchmark(true);
      this.stage.jumped();
      if (this.sleeping) this.drawScene();
      this.wakeRenderer();
      this.updateMusic();
      this.onCard('back');
    });
  };
  /** Share of the full resolution: what the player wants, and what the governor leaves of it. */
  private get share() {
    return (this.settings.resolution ?? 1) * (this.settings.dynamic === false ? 1 : this.governor.scale);
  }
  /** One line of the fine print, as the menu writes it. Empty means "as in the preset". */
  public setting(id: Item): string {
    return show(id, this.settings);
  }
  public setSetting(id: Item, value: string): void {
    const next = { ...this.settings };
    if (value === '') delete next[id];
    else Object.assign(next, { [id]: parse(id, value) });
    this.settings = next;
    saveSettings(next);
    this.governor.reset();
    this.moveTo(this.heading ?? this.level);
  }
  /** For the panel behind F3. All of it is counted at the moment of asking. */
  private reading(): Reading {
    const { sim, stage, fleet, vfx, tier } = this,
      { width, height } = stage.post.resolution;
    let meshes = 0;
    this.scene.traverseVisible((o) => {
      if (o instanceof THREE.Mesh && !(o instanceof THREE.InstancedMesh && !o.count)) meshes++;
    });
    const awake = sim.vehicles.filter((v) => !v.rest).length + sim.loose.filter((o) => !o.asleep).length + sim.npcs.filter((n) => n.y > 0.01 || n.knockdownTimer > 0).length + 1,
      { puffs, sparks, scrap } = vfx.stats;
    return {
      cpu: this.cpu,
      calls: stage.calls,
      triangles: stage.triangles,
      meshes,
      chunks: [stage.districts.count.near, stage.districts.list.length, stage.districts.count.shown],
      people: [sim.npcs.length, this.crowd.shown],
      cars: [fleet.count.shown, sim.vehicles.length, fleet.count.fine + fleet.count.plain],
      bodies: [awake + scrap, sim.vehicles.length + sim.loose.length + sim.npcs.length + scrap + 1],
      particles: puffs + sparks,
      graphics: estimate([this.scene, ...vfx.roots], stage.pictures()),
      resolution: [width, height, this.share],
      preset: LEVEL_NAMES[this.level] + (this.choice === 'auto' ? ', automatic' : '') + (Object.keys(this.settings).length ? ', changed by hand' : '') + (tier.shadow ? '' : ', no shadows'),
    };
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
    const audible = !document.hidden && !this.lost && !this.mapOpen && !this.audio.isMuted();
    this.audio.departure(audible && s.phase === 'intro', s.introElapsed);
    const playing = s.phase === 'playing';
    // Reading the map is no reason to cut the song.
    const heard = !document.hidden && !this.lost && !this.audio.isMuted();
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

  private readonly solids = new Solids();

  /** Fire, smoke, sparks, marks, debris, light and shaking. */
  private vfx!: VfxManager;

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
      this.lost ||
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

    // 1. The renderer, and the card it draws with. A laptop may have two, and only this context knows its own.
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    this.renderer = new THREE.WebGLRenderer({
      // Edges are smoothed in the scene buffer of render/post.ts.
      antialias: false,
      powerPreference: 'high-performance',
    });
    this.renderer.domElement.addEventListener('webglcontextlost', this.cardLost);
    this.gpu = cardOf(this.renderer.getContext());
    this.isSoftwareGl = isSoftware(this.gpu);
    platform.direct3d = isDirect3D(this.gpu);
    this.level = this.levelFor(this.choice);

    // 2. How it draws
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
    this.tier = compose(this.level, this.settings);
    this.stage = new Stage(this.renderer, this.scene, this.tier, this.isSoftwareGl);
    this.stage.post.setScale(this.share);
    this.overlay = new Overlay(new GpuClock(this.renderer), () => this.reading());
    this.meadow = new Meadow(TIERS.ultra.grass);
    this.scene.add(this.meadow.mesh);
    this.stage.unmirrored.push(this.meadow.mesh);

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

    // Walls that the camera must not pass, and where bullets leave their marks.
    for (const root of [...city.obstacles, ...city.blocks])
      root.traverse((mesh) => {
        if (mesh instanceof THREE.Mesh) this.solids.add(mesh);
      });
    this.chores.add(this.solids.prepare(), () => {});

    // 6. Initialize Pure Sim State & Dynamic Actors
    this.sim = createInitialSimState(initialPhase);
    document.body.dataset.state = initialPhase;

    this.headlights = headlightPool(!this.isSoftwareGl);
    this.playerRig = this.prepare(buildPlayerCharacterMesh(this.textures, true));
    this.playerRig.root.visible = false;
    this.scene.add(this.playerRig.root);
    this.fx = new StreetFx(this.scene);
    this.vfx = new VfxManager(this.stage, this.renderer, this.scene, this.level, {
      ear: this.audio,
      muzzle: () => this.fx.muzzle(),
      muzzleOf: (id) => this.gunOf(id),
      surface: (from, to) => this.surfaceAt(from, to),
    });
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
    this.fleet = new FleetView(this.textures.contactShadowMap, this.tier.cars, this.chores, WHEEL_TURNS);
    this.fleet.wrecked = (id) => !!this.sim.vehicles.find((v) => v.id === id)?.wreck;
    // Everybody who may come round a corner: passers-by, officers of every unit and the three crews.
    this.chores.add(
      this.cast.rehearse([
        ...residentOutfits.map((appearance): [{ appearance: NpcState['appearance'] }, number] => [{ appearance }, 4]),
        [officer('patrol'), 2],
        [officer('tactical'), 2],
        [officer('interceptor'), 1],
        [officer('guard'), 1],
        ...(['crew_talas', 'crew_cobra', 'crew_wolf'] as const).map((appearance): [{ appearance: NpcState['appearance'] }, number] => [{ appearance }, 1]),
      ]),
      () => {}
    );
    this.scene.add(this.fleet.root);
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

    this.stage.settleLights();
    sortShadows(this.scene);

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
    // The presets decide about the crowd and the sheets of the effects, too.
    this.crowd.share = crowdsOf(this.level, this.settings).people;
    this.vfx.setLevel(this.settings.particles ?? this.level, this.tier.sheet);
    // After the listeners of three.js and of the effects, which bring back their own things.
    this.renderer.domElement.addEventListener('webglcontextrestored', this.cardBack);
    // Compilers work in the background while the loading screen stays up.
    this.ready = Promise.all([this.stage.warm(this.camera), this.vfx.load().catch(() => {})]).then(() => {
      if (this.disposed) return;
      this.rehearse();
      this.drawScene();
      this.lastTimeMs = performance.now();
      this.scheduleNextFrame();
      if (initialPhase === 'title') this.audio.prepare();
    });
  }

  /** A crash, some shots and a blast that nobody sees or hears, see rehearsal.ts. */
  private rehearse(): void {
    const { vfx, camera } = this,
      way = camera.getWorldDirection(_vecA),
      ahead = 13 / Math.max(0.3, Math.hypot(way.x, way.z)),
      x = camera.position.x + way.x * ahead,
      z = camera.position.z + way.z * ahead,
      crashed: VehicleState[] = [];
    vfx.deaf = true;
    for (const world of rehearsal(x, z)) {
      vfx.step(world, 1 / 60);
      vfx.show(camera);
      if (!crashed.length) crashed.push(world.vehicles[0]);
    }
    // Nurislam and an armed officer stand beside it, for the shaders of figures and of their shadows.
    for (const _ of this.cast.rehearse([[officer('patrol'), 1]]));
    const extras = [this.playerRig, this.cast.understudy!].map((rig) => ({ rig, at: rig.root.position.clone(), seen: rig.root.visible }));
    for (const { rig } of extras) {
      rig.root.position.set(x, 0, z);
      rig.root.visible = true;
      if (rig.service) rig.service.gun.visible = true;
    }
    this.drawScene();
    for (const { rig, at, seen } of extras) {
      rig.root.position.copy(at);
      rig.root.visible = seen;
      if (rig.service) rig.service.gun.visible = false;
    }
    vfx.clear();
    vfx.sim = this.sim;
    vfx.deaf = false;
    this.fleet.prepare(crashed[0]);
  }
  /** Small things are left out where they would be less than two pixels high. */
  private within(o: THREE.Object3D, reach: number) {
    const { x, z } = this.camera.position;
    return (o.position.x - x) ** 2 + (o.position.z - z) ** 2 < (reach / this.carScene.zoom) ** 2;
  }
  private createBeaconGroup(hexColor: number, beamHeight: number): THREE.Group {
    return beacon(hexColor, beamHeight, this.windTimeUniform);
  }

  /** Merge the joints of a new figure into few draw calls and give it its place in the light. */
  private prepare(rig: CharacterVisualRig): CharacterVisualRig {
    dressBones(rig);
    sleepWhenHidden(rig.root);
    sortShadows(rig.root);
    return rig;
  }
  private headlights!: ReturnType<typeof headlightPool>;
  private fleet!: FleetView;
  /** Work that can wait: a little of it is done in every frame. */
  private readonly chores = new Chores();
  /** How far the right and the left door of a car are open now. Only cars with a door in use are listed. */
  private readonly doors = new Map<string, [right: number, left: number]>();
  /** Doors swing for Nurislam and for officers who step out. */
  private syncDoors(dt: number): void {
    const p = this.sim.player,
      b = p.boarding && p.boarding.stage !== 'go' ? p.boarding : undefined,
      busy = this.busyDoors;
    busy.clear();
    if (b) busy.add(b.car);
    if (p.inVehicleId) busy.add(p.inVehicleId);
    if (p.tumble?.car) busy.add(p.tumble.car);
    for (const n of this.sim.npcs) {
      if (n.emerging) busy.add(n.emerging.car);
      if (n.officer?.home && n.officer.emerging > 0) busy.add(n.officer.home);
    }
    for (const id of this.doors.keys()) busy.add(id);
    for (const id of busy) {
      const v = this.sim.vehicles.find((q) => q.id === id);
      if (!v) {
        this.doors.delete(id);
        continue;
      }
      const state = this.doors.get(id) ?? [0, 0],
        own = b?.car === id ? b : undefined,
        bus = v.specId === 'city_bus';
      for (const side of [-1, 1] as const) {
        if (bus && side > 0) continue;
        const i = side < 0 ? 0 : 1;
        let goal = 0,
          now = state[i];
        if (own && own.side === side) now = doorAt(v, own);
        else {
          for (const n of this.sim.npcs)
            if (((n.officer?.home === id && n.officer.emerging > 0) || n.emerging?.car === id) && Math.sign(fromCar(v, n).x) === side) goal = 1;
          // Thrown open by somebody who jumps out, it falls shut again.
          if (p.tumble?.car === id && p.tumble.age < 0.35 && side > 0) goal = 0.8;
          now += THREE.MathUtils.clamp(goal - now, -dt * 2.9, dt * 8);
        }
        if (p.inVehicleId === id && side === (bus ? -1 : 1)) this.nurislam.doorOpen = now;
        state[i] = now;
      }
      if (state[0] > 0.002 || state[1] > 0.002) this.doors.set(id, state);
      else this.doors.delete(id);
    }
  }
  private readonly busyDoors = new Set<string>();
  private readonly carScene: CarScene = {
    eye: new THREE.Vector3(),
    zoom: 1,
    dt: 0,
    night: 0,
    doors: (v) => this.doors.get(v.id) ?? SHUT,
    spin: (id) => this.vfx.traffic.spinOf(id),
    tremor: (id) => this.vfx.traffic.tremor(id),
    inside: null,
  };
  private syncVehicleRigs(dt = this.frameTime): void {
    this.syncDoors(dt);
    const { player } = this.sim,
      c = this.carScene;
    c.eye.copy(this.camera.position);
    c.zoom = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) / VIEW_WIDTH;
    c.dt = dt;
    c.night = this.stage.night.value;
    // One can see into the car he sits in or is climbing into.
    c.inside = player.inVehicleId ?? (player.boarding && player.boarding.stage !== 'go' ? player.boarding.car : null);
    this.fleet.sync(this.sim, c);
  }

  private syncPeople(dt: number): void {
    this.cast.listen(this.sim, dt);
    this.cast.update(this.sim, this.camera.position, dt, this.stage.brightness, this.tier.people);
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

  private pixelRatio(): number {
    return this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, this.tier.pixelRatio);
  }
  /** Hold 60 frames a second: fewer pixels first, a lower tier next. See render/governor.ts. */
  private keepPace(frame: number): void {
    // While it is measured the picture must not change.
    // While another level is being compiled, the frames say nothing about either of the two.
    if (this.isSoftwareGl || this.bench || this.heading) return;
    // A limit set by hand is not slowness.
    this.governor.goal = Math.min(60, this.settings.fps || 60);
    const order = this.governor.frame(frame);
    if (order === 'scale') this.stage.post.setScale(this.share);
    else if (order === 'lower') {
      this.before = this.level;
      this.moveTo(lowerLevel(this.level) ?? this.level);
    } else if (order === 'raise' && this.before) this.moveTo(this.before);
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
    if (e.code === 'F3') {
      // Browsers would open their search.
      e.preventDefault();
      if (!e.repeat) this.overlay.toggle();
      return;
    }
    this.audio.unlock();
    this.radio.gesture();
    if (this.bench || this.mapOpen || this.sim.phase !== 'playing' || this.sim.street.market.menu) return;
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
  /** The crosshair shows how far a shot may stray, and opens for a moment with every shot. */
  private openSights(): void {
    if (!this.sim.street.arms.aiming) return;
    const high = this.renderer.domElement.clientHeight,
      gap = 4 + 0.8 * this.vfx.guns.gap(this.sim, high / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2))));
    if (Math.abs(gap - this.sightsGap) < 0.4) return;
    this.sightsGap = gap;
    this.container.parentElement?.style.setProperty('--sights', gap.toFixed(1) + 'px');
  }
  private sightsGap = 6;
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

  // ---- The measuring drive, see bench.ts
  private bench: Benchmark | null = null;
  private line: HTMLElement | null = null;
  /** Plays nine scenes and shows what they cost on this computer. The progress is saved before. */
  public startBenchmark(): void {
    if (this.progressed) saveSafehouseProgress(this.sim);
    if (this.heading) this.applyLevel(this.heading);
    this.restartGame(true);
    // From here on nothing may be written over it.
    this.progressed = false;
    this.governor.reset();
    this.stage.post.setScale(this.settings.resolution ?? 1);
    const { width, height } = this.stage.post.resolution,
      about = `${this.gpu || 'видеокарта не названа'} · ${width} × ${height} · ${LEVEL_NAMES[this.level]}${Object.keys(this.settings).length ? ', изменено вручную' : ''}`,
      engine = this;
    this.bench = new Benchmark(
      {
        get sim() {
          return engine.sim;
        },
        keys: (...codes) => {
          this.heldKeys.clear();
          for (const c of codes) this.heldKeys.add(c);
        },
        aim: (on, fire) => {
          this.aimHeld = on;
          this.fireHeld = fire;
        },
        look: (turn) => (this.chase.orbitYaw = turn),
        cut: () => {
          this.snapCamera();
          this.stage.jumped();
          this.vfx.clear();
        },
      },
      this.overlay.gpu,
      () => {
        const rows = this.bench?.rows ?? [];
        this.endBenchmark(true);
        showReport(rows, about);
      }
    );
  }
  private endBenchmark(leave: boolean): void {
    if (!this.bench) return;
    if (!this.bench.over) this.bench.stop();
    this.bench = null;
    this.line?.remove();
    this.line = null;
    if (leave) this.restartGame(false);
  }
  private caption(): void {
    if (!this.bench) return;
    if (!this.line) {
      this.line = Object.assign(document.createElement('output'), { className: 'perf-line' });
      document.body.append(this.line);
    }
    if (this.line.textContent !== this.bench.title) this.line.textContent = this.bench.title;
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
    if (this.bench) return;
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
  /** Move the ears along with the camera and find out how the place around them answers. */
  private hear(dt: number): void {
    const { field } = this.audio,
      { eye, fires } = this.vfx;
    if (!field) return;
    field.limit = this.vfx.preset.voices;
    this.wallsIn -= dt;
    if (this.wallsIn <= 0) {
      this.wallsIn = 0.4;
      let houses = 0;
      for (const b of collisionIndex(this.sim.aabbs).range(eye.at.x, eye.at.z, 32))
        if (b.height > 5 && b.maxX - b.minX > 5 && b.maxZ - b.minZ > 5) houses++;
      this.walls = Math.min(1, houses / 5);
      field.hidden = (x, z, tx, tz) => !clearReach(this.sim, { x, z }, { x: tx, z: tz }, 0);
    }
    field.listen(eye.at.x, eye.at.y, eye.at.z, eye.ahead.x, eye.ahead.y, eye.ahead.z, this.walls, !!currentRoom(this.sim.player));
    const f = fires.nearest;
    field.fire(f.x, f.y, f.z, f.level);
    const { grind, hiss } = this.vfx.crashes;
    field.hold('grind', grind.x, grind.y, grind.z, grind.level * 0.75, grind.pitch, { near: 6, far: 70 });
    field.hold('steam', hiss.x, hiss.y, hiss.z, hiss.level * 0.28, hiss.pitch, { near: 3, far: 32 });
  }
  private walls = 1;
  private wallsIn = 0;
  /** The pistol of an officer or of somebody from a crew, as it is drawn now. */
  private gunOf(id: string): Muzzle | null {
    const gun = this.cast.rigOf(id)?.service?.gun;
    if (!gun?.visible) return null;
    gun.updateWorldMatrix(true, false);
    const at = _vecA.set(0, -0.2, 0.07).applyMatrix4(gun.matrixWorld),
      way = _way.set(0, -1, 0).transformDirection(gun.matrixWorld);
    return { x: at.x, y: at.y, z: at.z, dx: way.x, dy: way.y, dz: way.z };
  }
  /** The visible surface near the place where the simulation says that a bullet ended. */
  private surfaceAt(from: { x: number; y: number; z: number }, to: { x: number; y: number; z: number }) {
    const way = _way.set(to.x - from.x, to.y - from.y, to.z - from.z),
      d = way.length();
    if (d < 0.3) return null;
    way.divideScalar(d);
    const start = Math.max(0, d - 1.4);
    const eye = _vecA.set(from.x, from.y, from.z).addScaledVector(way, start),
      far = this.solids.cast(eye, way, d - start + 1.1);
    if (far === Infinity) return null;
    const n = this.solids.normal;
    if (n.dot(way) > 0) n.negate();
    eye.addScaledVector(way, far);
    return { x: eye.x, y: eye.y, z: eye.z, nx: n.x, ny: n.y, nz: n.z };
  }
  /** How far the camera can go back before something solid is in the way. */
  private wallAlong = (from: THREE.Vector3, way: THREE.Vector3, length: number): number => this.solids.cast(from, way, length);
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
    this.vfx.clear();
  }

  public skipIntro(): void {
    if (this.sim.phase !== 'intro') return;
    finishIntro(this.sim);
    this.arrive();
  }

  public setPhase(nextPhase: GamePhase): void {
    // A pause calls the measuring drive off.
    if (this.bench && nextPhase !== 'playing') return this.endBenchmark(true);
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
    if (this.lost || this.mapOpen || document.hidden || this.sim.phase === 'paused' || this.sim.phase === 'gameover') {
      this.sleeping = true;
      return;
    }
    const now = performance.now();
    if (this.settings.fps && this.limiter.skip(now, this.settings.fps)) {
      this.frameId = requestAnimationFrame(this.tick);
      return;
    }
    const rawDt = (now - this.lastTimeMs) / 1000;
    this.overlay.frame(rawDt);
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
        // A good time to get ready what the game will need.
        if (this.chores.waiting) this.chores.step(5);
        this.frameId = requestAnimationFrame(this.tick);
        return;
      }
    } else {
      const prevPhase = this.sim.phase;
      this.bench?.step(dt);
      const input = this.readInputState();
      if (this.sim.phase === 'playing') {
        this.crowd.activate(this.sim);
        recycleTraffic(this.sim, createVehicle, this.isSoftwareGl ? 8 : crowdsOf(this.level, this.settings).cars);
      }
      advance(this.sim, input, dt);

      if (this.sim.phase !== prevPhase) {
        document.body.dataset.state = this.sim.phase;
        this.audio.silenceLoops();
        // The loop sleeps on the results screen, so settle sound and input here.
        this.heldKeys.clear();
        this.updateMusic();
      }

      // Process discrete sim events for audio & particles
      for (const ev of this.sim.events) {
        // What can be seen of all this is made by the effects, further down.
        if (ev.type === 'gunshot' || ev.type === 'ricochet' || ev.type === 'explosion' || ev.type === 'patrol_shot') continue;
        if (ev.type === 'dry_fire') {
          this.audio.play('click', ev.x, this.sim.player.y + 1.3, ev.z);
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
        } else if (ev.type === 'checkpoint') {
          this.audio.playChime('checkpoint');
        } else if (ev.type === 'mission_complete') {
          this.audio.playChime('mission_complete');
          this.autosave();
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
        } else if (ev.type === 'collectible' || ev.type === 'respray') {
          this.audio.playChime(ev.type);
          if (ev.type === 'collectible') this.autosave();
        } else if (ev.type === 'busted' || ev.type === 'wasted') {
          this.audio.playChime(ev.type);
          this.sim.cameraTrauma = 0.85;
        } else if (ev.type === 'pickup') {
          this.audio.playChime(ev.type);
        } else if (ev.type === 'hydraulics') {
          this.audio.playChime('hydraulics');
        } else if (ev.type === 'melee_swing') {
          this.audio.playPunchSwoosh();
        } else if (ev.type === 'pedestrian_dead' && !ev.melee) {
          this.audio.playImpact(18);
        }
      }

      const car = getPlayerVehicle(this.sim);
      this.updateMusic();
      this.audio.updateContinuous(
        this.sim.phase === 'playing',
        Boolean(car) && car!.specId !== 'city_bmx' && !this.sim.street.market.menu,
        this.vfx.traffic.mine,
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
        // The ring on the ground and the arrow are only made out nearby. The beam shows the way.
        const close = this.within(beacon, 340);
        beacon.children[0].visible = beacon.children[2].visible = close;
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
        mesh.visible = this.within(mesh, 190) && !this.sim.collectedIds.includes(coin.id);
        if (mesh.visible) {
          mesh.children[0].rotation.y += dt * 2.5;
          mesh.children[1].rotation.y -= dt * 3.2;
        }
      }

      // Spinning Silk Road Pickups, Safehouse Save Icon & Street Race Gate
      for (let i = 0; i < this.sim.pickups.length; i++) {
        const pState = this.sim.pickups[i];
        const mesh = this.pickupMeshes[pState.id];
        if (!mesh) continue;
        mesh.visible = pState.cooldown <= 0 && this.within(mesh, 230);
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
      this.vfx.step(this.sim, dt, rawDt);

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
      this.vfx.shake.apply(this.camera, this.vfx.now, dt, aiming ? 0.6 : 1);
      this.openSights();
      this.vfx.show(this.camera);
      this.hear(dt);

      // Throttled HUD snapshot (~10Hz)
      this.hudThrottleAccum += dt;
      if (this.hudThrottleAccum >= 0.095 || this.sim.phase !== prevPhase) {
        this.hudThrottleAccum = 0;
        this.onHudUpdate(buildHudSnapshot(this.sim));
      }
    }

    const { gpu } = this.overlay;
    if (this.bench) gpu.poll();
    if (this.overlay.open || this.bench) gpu.begin();
    this.drawScene();
    gpu.end();
    const cpu = performance.now() - now;
    this.cpu += (cpu - this.cpu) * 0.1;
    if (this.bench) {
      this.bench.note(rawDt * 1000, cpu, this.stage.calls, this.stage.triangles);
      this.caption();
    }
    if (this.chores.waiting) this.chores.step(this.sim.phase === 'playing' ? 1.5 : 6);
    this.scheduleNextFrame();
  };

  public dispose(): void {
    this.disposed = true;
    clearTimeout(this.patience);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.cardLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.cardBack);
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
    this.fleet.dispose();
    this.chores.clear();
    this.vfx.dispose();
    this.audio.dispose();
    this.textures.dispose();
    this.stage.dispose();
    this.endBenchmark(false);
    this.overlay.dispose();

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
