import { vehicleSpec } from './response';
import { buildInterior } from './interiorMeshes';
import { INTERIORS, currentRoom } from './interiors';
import { MELEE, cycleStyle, counterPose, flinch, type Swing } from './combat';
import { animateExpress } from './train';
import { INTRO_LENGTH, ARRIVAL_START, TRAIN_STOP, STEP_OUT, FOLLOW_SHOT } from './introTiming';
import { buildStation } from './station';

import { Radio } from './radio';
import { songUrl } from './soundtrack';
import { temporarySongs, temporaryUrl } from './temporarySongs';
import { buildGrounds, buildLandmarks } from './landmarkMeshes';
import { landmarkNight } from './masonry';
import { armed, trace, WEAPONS } from './arsenal';
import { buy, closeMenu, CLOTHES } from './market';
import { enterCheat } from './street';
import { StreetFx } from './streetFx';
import { WEATHER } from './weather';
import type { Beat } from './contest';
import { recycleTraffic } from './traffic';
import { headlightPool } from './headlights';
import { inWater, talasWake } from './talas';
import { lotShadows, lampLight, shadeTrees, leafTexture } from './districtLight';
import { inCity, junctionDegree, streetAccess } from './navigation';
import { partitionInstances, residentialBlocks } from './cityMeshes';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { storefront } from './architecture';
import { BUSINESSES } from './places';
import { Crowd } from './crowd';
import { AmberSky } from './sky';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { TarazAudioEngine } from './audio';
import {
  buildCityPickupMesh,
  buildInstancedParkBenches,
  buildInstancedUrbanProps,
  buildKazakhstanTrain,
  buildMergedTarazBuildings,
  buildNpcCharacterMesh,
  buildPayNSprayBay,
  buildPlayerCharacterMesh,
  buildSafehouseMarker,
  buildSilkTokenMesh,
  buildStreetRaceMarker,
  buildStuntRampMesh,
  buildVehicleMesh,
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
  color: THREE.Color;
}

const MAX_PARTICLES = 180;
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
const _vecB = new THREE.Vector3();
const _vecC = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _scaleVec = new THREE.Vector3();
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
  private envRT: THREE.WebGLRenderTarget;

  private sim: WorldSimState;
  private vehicleRigs: Record<string, VehicleVisualRig> = {};
  // At most six street walkers need articulated faces and fingers at once.
  // Retired rigs stay hidden in the scene for reuse and normal scene disposal.
  private nearWalkers = new Set<number>();
  private spareWalkers: CharacterVisualRig[] = [];
  private npcRigs: Record<string, CharacterVisualRig> = {};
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
    this.playerRig = buildPlayerCharacterMesh(this.textures, !this.isSoftwareGl, {
      ...(o.jacket ? { jacketColor: CLOTHES.jacket[o.jacket][2] } : {}),
      ...(o.cap ? { capColor: CLOTHES.cap[o.cap][2] } : {}),
      ...(o.pants ? { pantsColor: CLOTHES.pants[o.pants][2] } : {}),
    });
    this.playerRig.root.visible = old.root.visible;
    this.playerRig.root.position.copy(old.root.position);
    this.playerRig.root.rotation.copy(old.root.rotation);
    this.fx.attach(this.playerRig);
    this.scene.remove(old.root);
    this.scene.add(this.playerRig.root);
    old.root.traverse((o3) => {
      if (o3 instanceof THREE.Mesh) o3.geometry.dispose();
    });
  }
  private trainGroup!: THREE.Group;
  private sunLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private sky: AmberSky;
  private crowd!: Crowd;
  private sunDir = new THREE.Vector3(0.5, 0.7, 0.38).normalize();
  private windTimeUniform = { value: 0 };
  private streetlightBulbMat!: THREE.MeshStandardMaterial;
  private skyColor = new THREE.Color(0xc9d7df);

  private missionStartBeacons: Record<string, THREE.Group> = {};
  private collectibleMeshes: Record<string, THREE.Group> = {};
  private pickupMeshes: Record<string, THREE.Group> = {};
  private safehouseMarker!: THREE.Group;
  private streetRaceMarker!: THREE.Group;
  private activeCheckpointRing: THREE.Group;
  private customWaypointRing: THREE.Group;
  private sideJobBeacon: THREE.Group;
  private blocks: THREE.InstancedMesh[] = [];
  private districtMeshes: THREE.InstancedMesh[] = [];
  private night = { value: 0 };
  private glows: THREE.InstancedMesh[] = [];
  private wake = talasWake();
  private scenery: { object: THREE.Object3D; sphere: THREE.Sphere }[] = [];
  private viewFrustum = new THREE.Frustum();
  private viewMatrix = new THREE.Matrix4();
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
    this.wake.update(this.playerRig, this.sim.player, this.sim.elapsedTime);
    animateExpress(this.trainGroup, this.sim);
    this.headlights.update(this.sim, this.camera.position, this.night.value);
    const heightFactor =
      this.sim.phase === 'intro' ? Math.min(1, Math.max(0, (this.camera.position.y - 8) / 52)) : 0;
    if (this.scene.fog instanceof THREE.FogExp2)
      this.scene.fog.density =
        THREE.MathUtils.lerp(0.00324, 0.00125, heightFactor) *
        (1 + (WEATHER[this.sim.street.weather.kind].fog - 1) * this.storm());

    // Skip entire blocks beyond the fog horizon. Also cull trees and lamps,
    // whose thousands of small details dominate software WebGL draw time.
    this.sky.update(this.camera, this.sunDir, this.skyColor);
    this.crowd?.update(
      this.camera.position,
      this.sim.phase === 'intro' ? this.sim.introElapsed : this.sim.elapsedTime,
      this.sim.player,
      this.sim.vehicles,
      this.sim.npcs,
      this.nearWalkers
    );
    this.camera.updateMatrixWorld();
    this.viewFrustum.setFromProjectionMatrix(
      this.viewMatrix.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse)
    );
    const limit = 530 + heightFactor * 800;
    const visible = (s: THREE.Sphere) => {
      const dist2 = s.center.distanceToSquared(this.camera.position);
      return (
        dist2 < (limit + s.radius) ** 2 &&
        (dist2 < (105 + s.radius) ** 2 || this.viewFrustum.intersectsSphere(s))
      );
    };
    for (const { object, sphere } of this.scenery) object.visible = visible(sphere);
    for (const chunk of this.districtMeshes) {
      const sphere = chunk.boundingSphere!;
      // The ground shadow shader fades out completely at 520m.
      chunk.visible =
        visible(sphere) &&
        (!chunk.userData.shadow ||
          sphere.center.distanceToSquared(this.camera.position) < (sphere.radius + 640) ** 2);
    }
    for (const chunk of this.glows) chunk.visible = this.night.value > 0.01 && visible(chunk.boundingSphere!);
    this.renderer.render(this.scene, this.camera);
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

  private particleMesh: THREE.InstancedMesh;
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
  private camPos = new THREE.Vector3(-124, 9, 4);
  private camTarget = new THREE.Vector3(-90, 2, 4);
  private ridingBus = false;
  private camOrbitYaw = 0;
  private camOrbitPitch = 0;
  private wideView = false;
  private isOrbitDragging = false;
  private pointerDownOnCanvas = false;
  private orbitPointer = -1;
  private orbitIdleTimer = 0;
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
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    // 2. Renderer setup
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.83;
    this.renderer.setPixelRatio(this.pixelRatio());
    this.renderer.setSize(width, height, false);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.domElement.style.imageRendering = 'auto';
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    // 3. Scene, Procedural Sky Dome, Horizon Fog & Studio RoomEnvironment
    this.scene = new THREE.Scene();
    const skyColor = new THREE.Color(0xf1d2ac);
    this.scene.background = skyColor;
    this.scene.fog = new THREE.FogExp2(0xf1d2ac, this.isSoftwareGl ? 0.00465 : 0.00345);

    this.sky = new AmberSky();
    this.scene.add(this.sky);

    this.camera = new THREE.PerspectiveCamera(58, width / height, 0.18, 3800);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.47;
    pmrem.dispose();

    // 4. Lighting Rig (Warm Kazakh Sun + Cool Sky Hemisphere + Subtle Silhouette Rim Light)
    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x857862, 0.82);
    this.hemiLight = hemi;
    this.scene.add(hemi);

    this.sunLight = new THREE.DirectionalLight(0xffcd86, 2.3);
    this.sunLight.position.set(120, 155, 85);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(this.isSoftwareGl ? 1024 : 2048, this.isSoftwareGl ? 1024 : 2048);
    const d = 72;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 360;
    this.sunLight.shadow.bias = -0.00045;
    this.sunLight.shadow.normalBias = 0.025;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.rimLight = new THREE.DirectionalLight(0xb8d4ff, 0.45);
    this.rimLight.position.set(-95, 70, -110);
    this.scene.add(this.rimLight);

    // 5. Procedural Textures & City Geometry
    const maxAniso = this.isSoftwareGl ? 1 : Math.min(4, this.renderer.capabilities.getMaxAnisotropy());
    this.textures = createProceduralTextures(maxAniso);

    const startOfCity = this.scene.children.length;
    this.buildTarazCityEnvironment();
    // Cache world transforms and bounds of static scenery. Keep animation rigs live.
    const live = new Set<THREE.Object3D>([
      this.trainGroup,
      this.wake.root,
      ...Object.values(this.collectibleMeshes),
      ...Object.values(this.pickupMeshes),
      this.safehouseMarker,
      this.streetRaceMarker,
    ]);
    const chunks = new Set<THREE.Object3D>([...this.districtMeshes, ...this.glows]);
    for (const object of this.scene.children.slice(startOfCity)) {
      if (live.has(object)) continue;
      object.updateMatrixWorld(true);
      object.traverse((child) => {
        child.matrixAutoUpdate = false;
        child.matrixWorldAutoUpdate = false;
      });
      if (chunks.has(object)) continue;
      const sphere = new THREE.Box3().setFromObject(object).getBoundingSphere(new THREE.Sphere());
      if (!sphere.isEmpty() && sphere.radius < 850) this.scenery.push({ object, sphere });
    }

    // Precompute world bounds once. Exact ray tests are reserved for meshes along the chase arm.
    for (const root of [...this.raycastObstacles, ...this.blocks]) {
      root.traverse((mesh) => {
        if (mesh instanceof THREE.Mesh)
          this.cameraSolids.push({ mesh, bounds: new THREE.Box3().setFromObject(mesh) });
      });
    }

    // 6. Initialize Pure Sim State & Dynamic Actors
    this.sim = createInitialSimState(initialPhase);
    document.body.dataset.state = initialPhase;

    this.headlights = headlightPool(!this.isSoftwareGl);
    this.playerRig = buildPlayerCharacterMesh(this.textures, !this.isSoftwareGl);
    this.playerRig.root.visible = false;
    this.scene.add(this.playerRig.root);
    this.fx = new StreetFx(this.scene, (...a) => this.spawnParticle(...a));
    this.fx.attach(this.playerRig);

    if (initialPhase === 'playing' && !this.sim.player.inVehicleId) {
      const { x, z, yaw } = this.sim.player;
      this.playerRig.root.visible = true;
      this.playerRig.root.position.set(x, 0, z);
      this.playerRig.root.rotation.y = yaw;
    }
    this.scene.add(this.headlights.root);
    if (this.headlights.spot) this.scene.add(this.headlights.spot, this.headlights.spot.target);
    this.crowd = new Crowd(this.sim.aabbs);
    this.scene.add(this.crowd);
    this.syncVehicleRigs();
    this.syncNpcRigs();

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
    const partGeo = new THREE.DodecahedronGeometry(0.35, 0);
    const partMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.78,
    });
    this.particleMesh = new THREE.InstancedMesh(partGeo, partMat, MAX_PARTICLES);
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particleMesh.frustumCulled = false;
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
        color: new THREE.Color(0xffffff),
      });
      _mat4.makeTranslation(0, -50, 0);
      this.particleMesh.setMatrixAt(i, _mat4);
      this.particleMesh.setColorAt(i, _tmpColor.setHex(0xffffff));
    }
    this.scene.add(this.particleMesh);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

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
    this.drawScene();
    this.lastTimeMs = performance.now();
    this.scheduleNextFrame();
  }

  private createBeaconGroup(hexColor: number, beamHeight: number): THREE.Group {
    const g = new THREE.Group();
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(2.6, 3.3, 28),
      new THREE.MeshBasicMaterial({
        color: hexColor,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.88,
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.08;

    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(1.1, 1.9, beamHeight, 14, 1, true),
      new THREE.MeshBasicMaterial({
        color: hexColor,
        transparent: true,
        opacity: 0.22,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    beam.position.y = beamHeight / 2;

    const diamond = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.95, 0),
      new THREE.MeshStandardMaterial({
        color: hexColor,
        emissive: hexColor,
        emissiveIntensity: 0.9,
        roughness: 0.2,
      })
    );
    diamond.position.y = 3.2;

    g.add(ring, beam, diamond);
    return g;
  }

  private buildTarazCityEnvironment(): void {
    const castShadows = !this.isSoftwareGl;

    // 1. Extended Kazakh Steppe Terrain (2600m x 2600m so no empty void)
    const steppeGeo = new THREE.PlaneGeometry(9000, 9000);
    steppeGeo.rotateX(-Math.PI / 2);
    const steppeMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.textures.steppeGroundMap,
      roughness: 0.95,
    });
    const steppeGround = new THREE.Mesh(steppeGeo, steppeMat);
    steppeGround.position.y = -0.18;
    steppeGround.receiveShadow = castShadows;
    this.scene.add(steppeGround);

    // 2. Sculpted Snow-Capped Kirgiz Alatau Mountain Ridge Ring
    const peakGeo = new THREE.ConeGeometry(118, 165, 10, 5);
    const posAttr = peakGeo.attributes.position;
    const peakColors = new Float32Array(posAttr.count * 3);
    const cRock = new THREE.Color(0x5b6a77);
    const cMid = new THREE.Color(0x7c8e99);
    const cSnow = new THREE.Color(0xf1f5f9);
    for (let i = 0; i < posAttr.count; i++) {
      let vx = posAttr.getX(i);
      const vy = posAttr.getY(i);
      let vz = posAttr.getZ(i);
      const hRatio = (vy + 82.5) / 165;
      if (hRatio > 0.04 && hRatio < 0.96) {
        const crag = 1 + 0.18 * Math.sin(vx * 0.09 + vz * 0.07) + 0.1 * Math.cos(vy * 0.11 + vx * 0.05);
        vx *= crag;
        vz *= crag;
        posAttr.setXYZ(i, vx, vy, vz);
      }
      if (hRatio > 0.64) {
        _tmpColor.copy(cMid).lerp(cSnow, Math.min(1, (hRatio - 0.64) / 0.16));
      } else {
        _tmpColor.copy(cRock).lerp(cMid, hRatio / 0.64);
      }
      peakColors[i * 3] = _tmpColor.r;
      peakColors[i * 3 + 1] = _tmpColor.g;
      peakColors[i * 3 + 2] = _tmpColor.b;
    }
    peakGeo.setAttribute('color', new THREE.BufferAttribute(peakColors, 3));
    peakGeo.computeVertexNormals();

    const mountainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.9,
      flatShading: true,
    });
    const peaks = new THREE.InstancedMesh(peakGeo, mountainMat, 36);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 36; i++) {
      const ang = (i / 36) * Math.PI * 2;
      const dist = 3780 + (i % 3) * 90;
      dummy.position.set(Math.cos(ang) * dist, 48, Math.sin(ang) * dist);
      dummy.rotation.y = ang + i * 0.45;
      dummy.scale.set(1.3 + (i % 3) * 0.4, 0.85 + (i % 4) * 0.35, 1.2);
      dummy.updateMatrix();
      peaks.setMatrixAt(i, dummy.matrix);
    }
    peaks.computeBoundingSphere();
    this.scene.add(peaks);

    // 3. Urban Concrete Sidewalk District Slabs carved around diagonal Talas River channel
    const citySidewalkTex = this.textures.sidewalkMap.clone();
    citySidewalkTex.needsUpdate = true;
    citySidewalkTex.repeat.set(0.085, 0.085); // ShapeGeometry UVs are in world meters
    const slabMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: citySidewalkTex,
      roughness: 0.88,
      side: THREE.DoubleSide,
    });

    const westBankShape = new THREE.Shape();
    westBankShape.moveTo(-2060, 2700);
    for (const rp of TALAS_RIVER_POINTS) {
      westBankShape.lineTo(rp.x - TALAS_RIVER_HALF_WIDTH, -rp.z);
    }
    westBankShape.lineTo(-2060, -1010);
    westBankShape.closePath();
    const westSlabGeo = new THREE.ShapeGeometry(westBankShape);
    westSlabGeo.rotateX(-Math.PI / 2);
    const westSlab = new THREE.Mesh(westSlabGeo, slabMat);
    westSlab.position.y = -0.06;
    westSlab.receiveShadow = castShadows;
    this.scene.add(westSlab);

    const eastBankShape = new THREE.Shape();
    eastBankShape.moveTo(TALAS_RIVER_POINTS[0].x + TALAS_RIVER_HALF_WIDTH, -TALAS_RIVER_POINTS[0].z);
    eastBankShape.lineTo(3400, 2700);
    eastBankShape.lineTo(3400, -1010);
    for (let i = TALAS_RIVER_POINTS.length - 1; i >= 0; i--) {
      const rp = TALAS_RIVER_POINTS[i];
      eastBankShape.lineTo(rp.x + TALAS_RIVER_HALF_WIDTH, -rp.z);
    }
    eastBankShape.closePath();
    const eastSlabGeo = new THREE.ShapeGeometry(eastBankShape);
    eastSlabGeo.rotateX(-Math.PI / 2);
    const eastSlab = new THREE.Mesh(eastSlabGeo, slabMat);
    eastSlab.position.y = -0.06;
    eastSlab.receiveShadow = castShadows;
    this.scene.add(eastSlab);

    // 4. Talas River Water Channel & Diagonal Stone Embankments
    const waterGeo = new THREE.PlaneGeometry(2100, 3710);
    waterGeo.rotateX(-Math.PI / 2);
    const waterMat = new THREE.MeshStandardMaterial({
      color: 0xdff6fa,
      map: this.textures.waterRippleMap,
      bumpMap: this.textures.waterBump,
      bumpScale: 0.14,
      roughness: 0.44,
      metalness: 0.14,
      envMapIntensity: 0.41,
    });
    const waterMesh = new THREE.Mesh(waterGeo, waterMat);
    waterMesh.position.set(2240, -0.14, -845);
    this.scene.add(waterMesh);

    const bankMat = new THREE.MeshStandardMaterial({ color: 0x8f8575, roughness: 0.9 });
    const bridgeClearZSpans: Array<[number, number]> = [
      ...TALAS_RIVER_BRIDGES.map((br) => {
        const zMid = (br.z1 + br.z2) * 0.5;
        const pad = br.width * 0.68 + Math.abs(br.z2 - br.z1) / 2 + 3;
        return [zMid - pad, zMid + pad] as [number, number];
      }),
      [-405, -375], // TurkSib Railway River Bridge clearance
    ];

    for (let i = 0; i < TALAS_RIVER_POINTS.length - 1; i++) {
      const a = TALAS_RIVER_POINTS[i];
      const b = TALAS_RIVER_POINTS[i + 1];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const len = Math.hypot(dx, dz);
      const yaw = Math.atan2(dx, dz);

      let openIntervals: Array<[number, number]> = [[0, 1]];
      for (const [gzMin, gzMax] of bridgeClearZSpans) {
        const tA = Math.max(0, Math.min(1, (gzMin - a.z) / Math.max(0.001, dz)));
        const tB = Math.max(0, Math.min(1, (gzMax - a.z) / Math.max(0.001, dz)));
        const next: Array<[number, number]> = [];
        for (const [s, e] of openIntervals) {
          if (tB <= s || tA >= e) {
            next.push([s, e]);
          } else {
            if (tA > s) next.push([s, tA]);
            if (tB < e) next.push([tB, e]);
          }
        }
        openIntervals = next;
      }

      for (const [t0, t1] of openIntervals) {
        const subLen = len * (t1 - t0);
        if (subLen < 2) continue;
        const tm = (t0 + t1) * 0.5;
        const mx = a.x + dx * tm;
        const mz = a.z + dz * tm;
        const bankGeo = new THREE.BoxGeometry(2.4, 0.55, subLen + 1.5);
        for (const side of [-1, 1]) {
          const bank = new THREE.Mesh(bankGeo, bankMat);
          bank.position.set(mx + side * (TALAS_RIVER_HALF_WIDTH + 1.0), 0.04, mz);
          bank.rotation.y = yaw;
          this.scene.add(bank);
        }
      }
    }

    // 4B. Diagonal TurkSib Railway Corridor (Taraz-Lugovaya SW -> NE past Southside & Baluan Sholak)
    const ballastMat = new THREE.MeshStandardMaterial({ color: 0x6b645c, roughness: 0.95 });
    const railMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      metalness: 0.85,
      roughness: 0.25,
    });
    const sleeperGeo = new THREE.BoxGeometry(3.2, 0.12, 0.42);
    const sleeperMat = new THREE.MeshStandardMaterial({ color: 0x453528, roughness: 0.95 });
    const sleeperPlacements: Array<{ x: number; z: number; yaw: number }> = [];

    for (let i = 0; i < TARAZ_RAILWAY_PATH.length - 1; i++) {
      const a = TARAZ_RAILWAY_PATH[i];
      const b = TARAZ_RAILWAY_PATH[i + 1];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const len = Math.hypot(dx, dz);
      const yaw = Math.atan2(dx, dz);
      const segGroup = new THREE.Group();
      segGroup.position.set((a.x + b.x) * 0.5, 0, (a.z + b.z) * 0.5);
      segGroup.rotation.y = yaw;

      const ballast = new THREE.Mesh(new THREE.BoxGeometry(9.9, 0.28, len + 2), ballastMat);
      // The auxiliary track lies beyond the train, away from the platform.
      ballast.position.set(-2.85, 0.02, 0);
      segGroup.add(ballast);

      const railGeo = new THREE.BoxGeometry(0.16, 0.14, len + 2);
      for (const rx of [-1.1, 1.1, -4.4, -6.6]) {
        const rail = new THREE.Mesh(railGeo, railMat);
        rail.position.set(rx, 0.24, 0);
        segGroup.add(rail);
      }
      this.scene.add(segGroup);

      const count = Math.max(2, Math.floor(len / 3.8));
      for (let s = 0; s < count; s++) {
        const t = (s + 0.5) / count;
        sleeperPlacements.push({
          x: a.x + dx * t,
          z: a.z + dz * t,
          yaw,
        });
      }
    }

    const sleepers = new THREE.InstancedMesh(sleeperGeo, sleeperMat, sleeperPlacements.length);
    sleeperPlacements.forEach((sp, idx) => {
      dummy.position.set(sp.x, 0.16, sp.z);
      dummy.rotation.set(0, sp.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      sleepers.setMatrixAt(idx, dummy.matrix);
    });
    sleepers.computeBoundingSphere();
    this.districtMeshes.push(...partitionInstances(sleepers));

    // Railway Bridge Deck across Talas River around East Baluan Sholak corridor
    const railBridgeYaw = Math.atan2(63, 4);
    const railBridge = new THREE.Mesh(
      new THREE.BoxGeometry(14.5, 1.1, 76),
      new THREE.MeshStandardMaterial({ color: 0x5c6773, roughness: 0.75, metalness: 0.3 })
    );
    railBridge.position.set(
      1318.5 + Math.cos(railBridgeYaw) * 2.2,
      -0.45,
      -388 - Math.sin(railBridgeYaw) * 2.2
    );
    railBridge.rotation.y = railBridgeYaw;
    this.scene.add(railBridge);

    // 5. Real Diagonal Taraz Road Network (Pooled 6-Tier Materials & Merged Geometries)
    // Roads are pulled toward the camera with a polygon offset. Paint needs a larger one,
    // or every marking disappears under the asphalt at driving height.
    const paint = {
      roughness: 0.8,
      polygonOffset: true,
      polygonOffsetFactor: -5,
      polygonOffsetUnits: -5,
    };
    const laneDashMat = new THREE.MeshStandardMaterial({ color: 0xf6d56f, ...paint });
    const bridgeDeckMat = new THREE.MeshStandardMaterial({ color: 0xa69c8b, roughness: 0.85 });
    const junctionAsphaltMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.textures.asphaltMap,
      bumpMap: this.textures.asphaltBump,
      bumpScale: 0.035,
      roughnessMap: this.textures.asphaltRoughness,
      roughness: 0.84,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });

    const roadTierGeos = new Map<string, THREE.BufferGeometry[]>();
    const paving = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0xb2a084, map: this.textures.sidewalkMap, roughness: 0.93 }),
      TARAZ_ROADS.length
    );
    const pavement = paving.material as THREE.MeshStandardMaterial;
    pavement.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace(
        '#include <uv_vertex>',
        `
        #include <uv_vertex>
        vMapUv=uv*vec2(length(instanceMatrix[0].xyz),length(instanceMatrix[2].xyz))*.173;
      `
      );
    };
    let paved = 0;
    const caps = new Map<string, { x: number; z: number; radius: number }>();
    const dashPlacements: Array<{ x: number; z: number; yaw: number }> = [];

    TARAZ_ROADS.forEach((road, rIdx) => {
      const dx = road.x2 - road.x1;
      const dz = road.z2 - road.z1;
      const len = Math.hypot(dx, dz);
      const cx = (road.x1 + road.x2) * 0.5;
      const cz = (road.z1 + road.z2) * 0.5;
      const yaw = Math.atan2(dx, dz);
      const layerTier = rIdx % 6;
      if (!road.isBridge) {
        dummy.rotation.set(0, yaw, 0);
        dummy.position.set(cx, -0.013, cz);
        dummy.scale.set(road.width + 5.1, 1, len + 1.6);
        dummy.updateMatrix();
        paving.setMatrixAt(paved++, dummy.matrix);
      }

      const roadGeo = new THREE.PlaneGeometry(road.width, len);
      const uRepeat = 1;
      const vRepeat = Math.max(1, len / 18);
      const uv = roadGeo.attributes.uv;
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, uv.getX(i) * uRepeat, uv.getY(i) * vRepeat);
      }
      uv.needsUpdate = true;

      roadGeo.rotateX(-Math.PI / 2);
      roadGeo.rotateY(yaw);
      roadGeo.translate(cx, 0.01 + layerTier * 0.0012, cz);
      const cell = Math.floor(cx / 360) + ',' + Math.floor(cz / 360);
      if (!roadTierGeos.has(cell)) roadTierGeos.set(cell, []);
      roadTierGeos.get(cell)!.push(roadGeo);

      // Clean circular asphalt caps at road joints so diagonal angles miter seamlessly
      for (const pt of [
        { x: road.x1, z: road.z1 },
        { x: road.x2, z: road.z2 },
      ]) {
        const key = pt.x + ',' + pt.z;
        const radius = road.width / 2;
        if ((caps.get(key)?.radius ?? 0) < radius) caps.set(key, { ...pt, radius });
      }

      // Broken centre line. Avenues arrive as many short pieces, so measure from real
      // crossings only: a joint between two pieces of one street keeps its markings.
      const startsAtCrossing = junctionDegree(road.x1, road.z1) !== 2,
        endsAtCrossing = junctionDegree(road.x2, road.z2) !== 2;
      const dashCount = road.width >= 8 ? Math.max(1, Math.round(len / 10)) : 0;
      for (let i = 0; i < dashCount; i++) {
        const t = (i + 0.5) / dashCount;
        const along = t * len;
        if ((startsAtCrossing && along < 9) || (endsAtCrossing && len - along < 9)) continue;
        const px = road.x1 + dx * t;
        const pz = road.z1 + dz * t;
        if (Math.hypot(px - ABAI_ROUNDABOUT.x, pz - ABAI_ROUNDABOUT.z) < ABAI_ROUNDABOUT.outerRadius + 4) {
          continue;
        }
        const crossed = roadsByCell.at(px, pz).some((other) => {
          if (other.id === road.id) return false;
          const joined =
            (other.x1 === road.x1 && other.z1 === road.z1) ||
            (other.x2 === road.x1 && other.z2 === road.z1) ||
            (other.x1 === road.x2 && other.z1 === road.z2) ||
            (other.x2 === road.x2 && other.z2 === road.z2);
          const gap = distPointToSegment2D(px, pz, other.x1, other.z1, other.x2, other.z2);
          return gap < (joined ? 1.2 : other.width * 0.55);
        });
        if (!crossed) dashPlacements.push({ x: px, z: pz, yaw });
      }
    });

    const capGeo = new THREE.CircleGeometry(1, 12);
    capGeo.rotateX(-Math.PI / 2);
    const capMesh = new THREE.InstancedMesh(capGeo, junctionAsphaltMat, caps.size);
    let capIndex = 0;
    for (const { x, z, radius } of caps.values()) {
      dummy.position.set(x, 0.009, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(radius, 1, radius);
      dummy.updateMatrix();
      capMesh.setMatrixAt(capIndex++, dummy.matrix);
    }
    capMesh.receiveShadow = castShadows;
    this.districtMeshes.push(...partitionInstances(capMesh));

    paving.count = paved;
    paving.receiveShadow = castShadows;
    this.districtMeshes.push(...partitionInstances(paving));
    const roadMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.textures.asphaltMap,
      bumpMap: this.textures.asphaltBump,
      bumpScale: 0.035,
      roughnessMap: this.textures.asphaltRoughness,
      roughness: 0.88,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    roadTierGeos.forEach((tierGeos) => {
      const merged = mergeGeometries(tierGeos, false);
      tierGeos.forEach((g) => g.dispose());
      if (!merged) return;
      const roadMesh = new THREE.Mesh(merged, roadMat);
      roadMesh.receiveShadow = castShadows;
      this.scene.add(roadMesh);
    });

    if (dashPlacements.length > 0) {
      const dashGeo = new THREE.PlaneGeometry(0.22, 4.2);
      dashGeo.rotateX(-Math.PI / 2);
      const dashes = new THREE.InstancedMesh(dashGeo, laneDashMat, dashPlacements.length);
      dashPlacements.forEach((pt, idx) => {
        dummy.position.set(pt.x, 0.025, pt.z);
        dummy.rotation.set(0, pt.yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        dashes.setMatrixAt(idx, dummy.matrix);
      });
      dashes.computeBoundingSphere();
      this.districtMeshes.push(...partitionInstances(dashes));
    }

    // Diagonal Stone River Bridges & Parapets over Talas River
    for (const br of TALAS_RIVER_BRIDGES) {
      const dx = br.x2 - br.x1;
      const dz = br.z2 - br.z1;
      const len = Math.hypot(dx, dz);
      const yaw = Math.atan2(dx, dz);
      const bGroup = new THREE.Group();
      bGroup.position.set((br.x1 + br.x2) * 0.5, 0, (br.z1 + br.z2) * 0.5);
      bGroup.rotation.y = yaw;

      const underDeck = new THREE.Mesh(new THREE.BoxGeometry(br.width + 2.4, 0.9, len), bridgeDeckMat);
      underDeck.position.set(0, -0.46, 0);
      bGroup.add(underDeck);

      const halfW = br.width * 0.5 + 0.8;
      const parapetGeo = new THREE.BoxGeometry(0.9, 1.15, len);
      const pL = new THREE.Mesh(parapetGeo, bridgeDeckMat);
      pL.position.set(-halfW, 0.55, 0);
      const pR = new THREE.Mesh(parapetGeo, bridgeDeckMat);
      pR.position.set(halfW, 0.55, 0);
      bGroup.add(pL, pR);
      this.scene.add(bGroup);
    }

    // 5B. Abai / Kosheney Roundabout Ring & Central Landscaped Monument Island
    const rbt = ABAI_ROUNDABOUT;
    const rbtGeo = new THREE.RingGeometry(rbt.innerRadius - 0.5, rbt.outerRadius + 1.5, 48);
    const rbtPos = rbtGeo.attributes.position;
    const rbtUv = rbtGeo.attributes.uv;
    for (let i = 0; i < rbtUv.count; i++) {
      rbtUv.setXY(i, rbtPos.getX(i) / 10, rbtPos.getY(i) / 10);
    }
    rbtUv.needsUpdate = true;
    const rbtAsphalt = new THREE.Mesh(
      rbtGeo,
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: this.textures.asphaltMap,
        bumpMap: this.textures.asphaltBump,
        bumpScale: 0.035,
        roughnessMap: this.textures.asphaltRoughness,
        roughness: 0.86,
        polygonOffset: true,
        polygonOffsetFactor: -8,
        polygonOffsetUnits: -8,
      })
    );
    rbtAsphalt.rotation.x = -Math.PI / 2;
    rbtAsphalt.position.set(rbt.x, 0.02, rbt.z);
    rbtAsphalt.receiveShadow = castShadows;
    this.scene.add(rbtAsphalt);

    const rbtLaneRing = new THREE.Mesh(
      new THREE.RingGeometry(
        (rbt.innerRadius + rbt.outerRadius) * 0.5 - 0.18,
        (rbt.innerRadius + rbt.outerRadius) * 0.5 + 0.18,
        36
      ),
      laneDashMat
    );
    rbtLaneRing.rotation.x = -Math.PI / 2;
    rbtLaneRing.position.set(rbt.x, 0.026, rbt.z);
    this.scene.add(rbtLaneRing);

    const rbtCurb = new THREE.Mesh(
      new THREE.CylinderGeometry(rbt.innerRadius, rbt.innerRadius + 0.45, 0.42, 32),
      bridgeDeckMat
    );
    rbtCurb.position.set(rbt.x, 0.21, rbt.z);
    const parkMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.textures.parkGrassMap,
      bumpMap: this.textures.grassBump,
      bumpScale: 0.035,
      roughness: 0.92,
    });
    const rbtLawn = new THREE.Mesh(new THREE.CircleGeometry(rbt.innerRadius - 0.45, 32), parkMat);
    rbtLawn.rotation.x = -Math.PI / 2;
    rbtLawn.position.set(rbt.x, 0.43, rbt.z);
    const rbtPlinth = new THREE.Mesh(
      new THREE.CylinderGeometry(2.6, 3.2, 1.4, 8),
      new THREE.MeshStandardMaterial({ color: 0xe5d7be, roughness: 0.65 })
    );
    rbtPlinth.position.set(rbt.x, 1.1, rbt.z);
    const rbtSpire = new THREE.Mesh(
      new THREE.ConeGeometry(1.1, 4.4, 8),
      new THREE.MeshStandardMaterial({ color: 0x0e86a4, roughness: 0.3, metalness: 0.35 })
    );
    rbtSpire.position.set(rbt.x, 4.0, rbt.z);
    this.scene.add(rbtCurb, rbtLawn, rbtPlinth, rbtSpire);

    // 6. Parks & Landscaped Urban Courtyards across Taraz
    for (const [cx, cz, cw, cd] of TARAZ_COURTYARDS) {
      const lawn = new THREE.Mesh(new THREE.PlaneGeometry(cw, cd), parkMat);
      lawn.rotation.x = -Math.PI / 2;
      lawn.position.set(cx, -0.02, cz);
      lawn.receiveShadow = castShadows;
      this.scene.add(lawn);
    }

    this.scene.add(...buildGrounds(parkMat, castShadows));

    // Pedestrian zebra crosswalks at key Tole Bi / Abai Avenue crossings
    const crossMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, ...paint });
    const crossGeo = new THREE.PlaneGeometry(2.6, 0.67);
    crossGeo.rotateX(-Math.PI / 2);
    const crosswalkCenters = TARAZ_ROADS.filter(
      (r) =>
        r.width >= 10 &&
        !r.isBridge &&
        Math.hypot(r.x2 - r.x1, r.z2 - r.z1) > 55 &&
        roadsByCell
          .at(r.x2, r.z2)
          .filter(
            (other) => (other.x1 === r.x2 && other.z1 === r.z2) || (other.x2 === r.x2 && other.z2 === r.z2)
          ).length >= 3
    ).map((r) => ({ x: r.x2, z: r.z2, roadYaw: Math.atan2(r.x2 - r.x1, r.z2 - r.z1) }));
    const stripesPerCrosswalk = 5;
    const crossInst = new THREE.InstancedMesh(
      crossGeo,
      crossMat,
      crosswalkCenters.length * stripesPerCrosswalk
    );
    let cIdx = 0;
    for (const cw of crosswalkCenters) {
      const fx = Math.sin(cw.roadYaw);
      const fz = Math.cos(cw.roadYaw);
      const rx = Math.cos(cw.roadYaw);
      const rz = -Math.sin(cw.roadYaw);
      const cx = cw.x - fx * 14;
      const cz = cw.z - fz * 14;
      for (let s = 0; s < stripesPerCrosswalk; s++) {
        const latOffset = (s - (stripesPerCrosswalk - 1) * 0.5) * 2.1;
        dummy.position.set(cx + rx * latOffset, 0.028, cz + rz * latOffset);
        dummy.rotation.set(0, cw.roadYaw + Math.PI * 0.5, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        crossInst.setMatrixAt(cIdx++, dummy.matrix);
      }
    }
    crossInst.computeBoundingSphere();
    this.districtMeshes.push(...partitionInstances(crossInst));

    // 7. Dense Taraz City Buildings (Merged Per-Material Batches for High FPS)
    const openLots = new Set(INTERIORS.map((r) => r.id));
    for (const room of INTERIORS) {
      const group = buildInterior(room);
      this.scene.add(group);
      this.raycastObstacles.push(group);
    }
    const buildingsGroup = buildMergedTarazBuildings(
      TARAZ_BUILDINGS.filter((b) => !openLots.has(b.id) && !b.id.startsWith('osm_')),
      this.textures,
      castShadows
    );
    this.blocks = residentialBlocks(
      TARAZ_BUILDINGS.filter((b) => !openLots.has(b.id) && b.id.startsWith('osm_')),
      this.textures,
      castShadows,
      this.night
    );
    for (const shop of BUSINESSES) {
      if (openLots.has(shop.lot)) continue;
      const facade = storefront(shop.w, shop.name, shop.kind);
      facade.rotation.y = shop.yaw;
      facade.position.set(shop.x, 0, shop.z);
      this.scene.add(facade);
    }
    this.scene.add(...this.blocks);
    this.scene.add(buildingsGroup);
    this.raycastObstacles.push(buildingsGroup);

    for (const landmark of buildLandmarks(castShadows)) {
      this.scene.add(landmark);
      this.raycastObstacles.push(landmark);
    }
    const terminal = buildStation();
    this.scene.add(terminal);
    this.raycastObstacles.push(terminal);
    this.trainGroup = buildKazakhstanTrain(this.textures, castShadows);
    this.trainGroup.position.set(TRAIN_REST_X, 0, TRAIN_REST_Z);
    this.trainGroup.rotation.y = TARAZ_STATION_YAW;
    this.scene.add(this.trainGroup, this.wake.root);

    this.scene.add(buildInstancedParkBenches(TARAZ_BENCHES, castShadows));
    this.scene.add(buildInstancedUrbanProps(TARAZ_URBAN_PROPS, castShadows));

    // 9. Realistic Sculpted Multi-Cluster Steppe & Poplar Trees with Subtle GPU Wind Sway
    const trunkGeo = new THREE.CylinderGeometry(0.22, 0.36, 3.3, 8);
    trunkGeo.translate(0, 1.65, 0);
    const trunkMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.textures.barkMap,
      roughness: 0.92,
    });
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, TARAZ_TREES.length);
    trunks.castShadow = castShadows;

    const blobPositions: Array<[number, number, number, number]> = [
      [0, 4.4, 0, 1.75],
      [-0.85, 4.0, 0.65, 1.25],
      [0.88, 4.15, -0.55, 1.3],
      [0.15, 5.75, 0.2, 1.38],
      [-0.25, 6.75, -0.15, 0.95],
    ];
    const crownBlobs = blobPositions.map(([bx, by, bz, r]) => {
      const g = new THREE.IcosahedronGeometry(r, 0);
      g.translate(bx, by, bz);
      return g;
    });
    const crownGeo = mergeGeometries(crownBlobs, false) ?? new THREE.IcosahedronGeometry(1.75, 1);
    crownBlobs.forEach((g) => g.dispose());

    const foliage = crownGeo.attributes.position,
      shading = new Float32Array(foliage.count * 3);
    for (let i = 0; i < foliage.count; i++) {
      const y = foliage.getY(i),
        x = foliage.getX(i),
        z = foliage.getZ(i);
      const factor = 0.94 + 0.08 * Math.cos(x * 24 + z * 7 + y * 14);
      foliage.setXYZ(i, x * factor, y, z * factor);
      const sun = Math.min(1.28, 0.42 + (y - 2.7) * 0.2);
      shading.set([sun * 1.06, sun, sun * 0.91], i * 3);
    }
    crownGeo.setAttribute('color', new THREE.BufferAttribute(shading, 3));
    const crownMat = new THREE.MeshStandardMaterial({
      map: leafTexture(),
      vertexColors: true,
      color: 0xffffff,
      roughness: 0.86,
      flatShading: true,
    });
    crownMat.onBeforeCompile = (shader) => {
      shader.uniforms.uWindTime = this.windTimeUniform;
      shader.vertexShader = 'uniform float uWindTime;\n' + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float swayFactor = max(0.0, (position.y - 3.0) * 0.045);
        #ifdef USE_INSTANCING
          float phase = instanceMatrix[3][0] * 0.14 + instanceMatrix[3][2] * 0.14;
        #else
          float phase = 0.0;
        #endif
        transformed.x += sin(uWindTime * 1.45 + phase + position.y * 0.4) * swayFactor;
        transformed.z += cos(uWindTime * 1.15 + phase) * swayFactor * 0.6;`
      );
    };
    const crowns = new THREE.InstancedMesh(crownGeo, crownMat, TARAZ_TREES.length);
    crowns.castShadow = castShadows;
    crowns.receiveShadow = castShadows;

    TARAZ_TREES.forEach(([tx, tz], idx) => {
      const s = 0.88 + ((idx * 37) % 30) * 0.01;
      dummy.position.set(tx, 0, tz);
      dummy.rotation.set(0, idx * 0.85, 0);
      const wide = idx % 5 === 1 ? 0.66 : 1 + (idx % 4) * 0.155;
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      trunks.setMatrixAt(idx, dummy.matrix);
      dummy.scale.set(s * wide, s * (idx % 5 === 1 ? 1.56 : 1.08), s * wide);
      dummy.updateMatrix();
      crowns.setMatrixAt(idx, dummy.matrix);
      _tmpColor.setHex([0x94a44b, 0x87aa68, 0xcbbb57, 0x73a263, 0xb2bc58, 0x87a856, 0x729354][idx % 7]);
      crowns.setColorAt(idx, _tmpColor);
    });
    trunks.computeBoundingSphere();
    crowns.computeBoundingSphere();
    this.districtMeshes.push(...partitionInstances(trunks), ...partitionInstances(crowns));

    // 10. Instanced Streetlights along Tole Bi Ave (shared with solid AABBs)
    const poleGeo = new THREE.CylinderGeometry(0.11, 0.16, 6.6, 6);
    poleGeo.translate(0, 3.3, 0);
    const poleMat = new THREE.MeshStandardMaterial({
      color: 0x2c343d,
      metalness: 0.65,
      roughness: 0.4,
    });
    const poles = new THREE.InstancedMesh(poleGeo, poleMat, TARAZ_STREETLIGHTS.length);

    const armGeo = new THREE.BoxGeometry(0.14, 0.14, 2.2);
    const arms = new THREE.InstancedMesh(armGeo, poleMat, TARAZ_STREETLIGHTS.length);

    const bulbGeo = new THREE.BoxGeometry(0.55, 0.16, 0.34);
    const bulbMat = new THREE.MeshStandardMaterial({
      color: 0xfff5d6,
      emissive: 0xffdf8e,
      emissiveIntensity: 1.0,
    });
    const bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, TARAZ_STREETLIGHTS.length);
    TARAZ_STREETLIGHTS.forEach(([lx, lz, yaw], idx) => {
      const ix = Math.sin(yaw);
      const iz = Math.cos(yaw);
      dummy.position.set(lx, 0, lz);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      poles.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(lx + ix * 1.05, 6.5, lz + iz * 1.05);
      dummy.updateMatrix();
      arms.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(lx + ix * 1.95, 6.38, lz + iz * 1.95);
      dummy.updateMatrix();
      bulbs.setMatrixAt(idx, dummy.matrix);
    });
    poles.computeBoundingSphere();
    arms.computeBoundingSphere();
    bulbs.computeBoundingSphere();
    this.streetlightBulbMat = bulbMat;
    this.districtMeshes.push(
      ...partitionInstances(poles),
      ...partitionInstances(arms),
      ...partitionInstances(bulbs)
    );
    this.glows = lampLight(this.night);
    this.scene.add(...this.glows);
    const contact = lotShadows(TARAZ_BUILDINGS);
    for (const chunk of contact) chunk.userData.shadow = true;
    this.districtMeshes.push(...shadeTrees(this.textures.contactShadowMap), ...contact);
    this.scene.add(...this.districtMeshes);
    this.districtMeshes.push(...this.blocks);

    // 11. Taraz Tulpar Garage Auto Service Bays
    for (const pns of TARAZ_PAYNSPRAYS) {
      const bay = buildPayNSprayBay(castShadows);
      bay.position.set(pns.x, 0, pns.z);
      this.scene.add(bay);
    }

    // 12. Taraz Stunt Ramps
    for (const ramp of TARAZ_STUNT_RAMPS) {
      const rampMesh = buildStuntRampMesh(ramp, castShadows);
      this.scene.add(rampMesh);
    }

    // 13. Hidden Silk Road Coins
    for (const coin of TARAZ_COLLECTIBLES) {
      const coinMesh = buildSilkTokenMesh();
      coinMesh.scale.setScalar(0.59);
      coinMesh.position.set(coin.x, 0, coin.z);
      this.scene.add(coinMesh);
      this.collectibleMeshes[coin.id] = coinMesh;
    }

    // 14. Silk Road City Pickups (Bribe Stars, Body Armor, Medkits), Safehouse & Street Race Gate
    for (const p of TARAZ_PICKUPS) {
      const pm = buildCityPickupMesh(p.kind);
      pm.scale.setScalar(0.58);
      pm.position.set(p.x, 0, p.z);
      this.scene.add(pm);
      this.pickupMeshes[p.id] = pm;
    }
    this.safehouseMarker = buildSafehouseMarker();
    this.safehouseMarker.position.set(SAFEHOUSE_POS.x, 0, SAFEHOUSE_POS.z);
    this.scene.add(this.safehouseMarker);

    this.streetRaceMarker = buildStreetRaceMarker();
    this.streetRaceMarker.position.set(TARAZ_STREET_RACE_START.x, 0, TARAZ_STREET_RACE_START.z);
    this.scene.add(this.streetRaceMarker);
  }

  // Dispatched units use recyclable meshes. Keep them attached but hidden
  // so the normal scene teardown also releases their GPU resources.
  private spareCars: VehicleVisualRig[] = [];
  private headlights!: ReturnType<typeof headlightPool>;
  private syncVehicleRigs(): void {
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
        rig =
          slot < 0
            ? buildVehicleMesh(spec, this.textures, !this.isSoftwareGl)
            : this.spareCars.splice(slot, 1)[0];
        this.vehicleRigs[v.id] = rig;
        if (slot < 0) this.scene.add(rig.root);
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

      // Brake tail lights, Tulpar Garage custom paint & impact hit flash
      rig.tailLightMaterial.emissiveIntensity = v.braking ? 2.4 : 0.55 + 0.7 * this.night.value;
      const driven = v.occupiedByPlayer || v.aiRole !== 'none';
      rig.headlightMaterial.emissiveIntensity = 0.66 + (driven ? 2.6 * this.night.value : 0);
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
            ? 3.2
            : 0.3
          : 0;
        (rig.sirenBar.blue.material as THREE.MeshStandardMaterial).emissiveIntensity = live
          ? flash
            ? 0.3
            : 3.2
          : 0;
      }
    }
  }

  private applyCharacterMoodAndHead(
    rig: CharacterVisualRig,
    isExcited: boolean,
    isWalking: boolean,
    elapsed: number
  ): void {
    const baseTex =
      rig.baseMood === 'cheerful'
        ? this.textures.faceCheerfulMap
        : rig.baseMood === 'calm'
          ? this.textures.faceCalmMap
          : this.textures.faceHappyMap;
    const targetTex = isExcited ? this.textures.faceExcitedMap : baseTex;
    if (rig.faceMat.map !== targetTex) {
      rig.faceMat.map = targetTex;
      rig.faceMat.needsUpdate = true;
    }

    rig.emotionSprite.visible = this.sim.phase === 'playing' && isExcited;
    if (isExcited) {
      rig.emotionSprite.position.set(0, 2.94 + Math.sin(elapsed * 7) * 0.06, 0);
      rig.headGroup.rotation.x = Math.sin(elapsed * 8) * 0.1;
      rig.headGroup.rotation.z = Math.sin(elapsed * 5) * 0.08;
    } else if (isWalking) {
      rig.headGroup.rotation.x = 0.04;
      rig.headGroup.rotation.z = Math.sin(elapsed * 4) * 0.03;
    } else {
      rig.headGroup.rotation.x = 0;
      rig.headGroup.rotation.z = 0;
    }
  }

  // The original torso group is rooted at the feet. Keep the hips attached during a combat lean.
  private pivotAtWaist(rig: CharacterVisualRig) {
    const body = rig.upperBody;
    _vecC.set(0, 0.85, 0).applyQuaternion(body.quaternion);
    body.position.set(-_vecC.x, body.position.y + 0.85 - _vecC.y, -_vecC.z);
  }

  private applyArticulatedGait(
    rig: CharacterVisualRig,
    walkCycle: number,
    isMoving: boolean,
    isSprinting: boolean,
    isCelebrating: boolean,
    elapsed: number
  ): void {
    rig.leftLeg.position.y = 0.84;
    rig.rightLeg.position.y = 0.84;
    rig.leftLeg.rotation.z = 0;
    rig.rightLeg.rotation.z = 0;

    if (isCelebrating) {
      // Enthusiastic friend welcome animation: joyful bounce hop + raised dual-arm wave + elbow flex
      const hop = Math.abs(Math.sin(elapsed * 8.5)) * 0.16;
      const wave = Math.sin(elapsed * 14) * 0.34;
      rig.root.position.y = hop;
      rig.shadowDisc.position.y = 0.02 - hop;
      rig.upperBody.position.y = 0;
      rig.upperBody.rotation.set(0.04, Math.sin(elapsed * 5.2) * 0.1, 0);
      rig.leftLeg.rotation.x = -0.14;
      rig.rightLeg.rotation.x = -0.14;
      rig.leftShin.rotation.x = 0.24;
      rig.rightShin.rotation.x = 0.24;
      rig.leftArm.rotation.x = -2.32;
      rig.leftArm.rotation.z = -0.32 - wave;
      rig.leftForearm.rotation.x = -0.62 + wave * 0.8;
      rig.rightArm.rotation.x = -2.32;
      rig.rightArm.rotation.z = 0.32 + wave;
      rig.rightForearm.rotation.x = -0.62 - wave * 0.8;
      return;
    }

    rig.shadowDisc.position.y = 0.02;

    if (isMoving) {
      const legAmp = isSprinting ? 0.88 : 0.56;
      const armAmp = isSprinting ? 0.98 : 0.62;
      const legSwing = Math.sin(walkCycle) * legAmp;
      const bounce = Math.abs(Math.cos(walkCycle)) * (isSprinting ? 0.095 : 0.045);

      rig.upperBody.position.y = bounce;
      rig.upperBody.rotation.set(
        isSprinting ? 0.22 : 0.06,
        Math.sin(walkCycle) * (isSprinting ? 0.13 : 0.06),
        0
      );

      rig.leftLeg.rotation.x = legSwing;
      rig.rightLeg.rotation.x = -legSwing;
      // Knees only bend naturally backward (positive rotation.x)
      rig.leftShin.rotation.x = Math.max(
        0.08,
        (isSprinting ? 0.92 : 0.48) * Math.max(0, Math.sin(walkCycle + 0.55))
      );
      rig.rightShin.rotation.x = Math.max(
        0.08,
        (isSprinting ? 0.92 : 0.48) * Math.max(0, -Math.sin(walkCycle + 0.55))
      );

      rig.leftArm.rotation.x = -Math.sin(walkCycle) * armAmp;
      rig.rightArm.rotation.x = Math.sin(walkCycle) * armAmp;
      rig.leftArm.rotation.z = -0.06;
      rig.rightArm.rotation.z = 0.06;

      // Elbows fold naturally forward (negative rotation.x)
      const elbowBase = isSprinting ? -1.12 : -0.34;
      rig.leftForearm.rotation.x =
        elbowBase - Math.max(0, -Math.sin(walkCycle)) * (isSprinting ? 0.35 : 0.22);
      rig.rightForearm.rotation.x =
        elbowBase - Math.max(0, Math.sin(walkCycle)) * (isSprinting ? 0.35 : 0.22);
    } else {
      // Relaxed breathing idle stance
      rig.upperBody.position.y = Math.sin(elapsed * 2.2) * 0.012;
      rig.upperBody.rotation.set(0, 0, 0);
      rig.leftLeg.rotation.x = 0;
      rig.rightLeg.rotation.x = 0;
      rig.leftShin.rotation.x = 0;
      rig.rightShin.rotation.x = 0;
      rig.leftArm.rotation.x = 0;
      rig.rightArm.rotation.x = 0;
      rig.leftArm.rotation.z = -0.05;
      rig.rightArm.rotation.z = 0.05;
      rig.leftForearm.rotation.x = -0.14;
      rig.rightForearm.rotation.x = -0.14;
    }
  }

  // Overlay strikes on the current gait. Blend back into walking as the hand retracts.
  private poseStrike(rig: CharacterVisualRig, swing: Swing) {
    const { kind, elapsed } = swing;
    const { contact, duration } = MELEE[kind];
    const prep = Math.min(1, elapsed / contact);
    const recovery = THREE.MathUtils.smoothstep(elapsed, contact, duration);
    const weight = THREE.MathUtils.smoothstep(prep, 0, 0.47) * (1 - recovery);
    const load = Math.sin(prep * Math.PI) * (1 - recovery);
    const reach = THREE.MathUtils.smoothstep(prep, 0.26, 1) * (1 - recovery);
    const blend = THREE.MathUtils.lerp;
    if (kind === 'kick' || kind === 'round' || kind === 'low' || kind === 'knee') {
      const sweep = kind === 'round' || kind === 'low';
      const knee = kind === 'knee';
      // Raise the thigh, then open the knee at contact. The support leg keeps its gait.
      rig.upperBody.rotation.x -= (knee ? 0.07 : 0.27) * reach;
      rig.upperBody.rotation.y -= (sweep ? 0.83 : 0.22) * reach;
      rig.upperBody.rotation.z += sweep ? 0.24 * reach : 0;
      rig.rightLeg.rotation.z = sweep ? 0.94 * load - 0.4 * reach : 0;
      rig.rightLeg.rotation.x = blend(
        rig.rightLeg.rotation.x,
        kind === 'low' ? -1.22 : knee ? -2.04 : -1.65,
        weight
      );
      rig.rightShin.rotation.x =
        blend(rig.rightShin.rotation.x, knee ? 1.86 : 0.18, weight) +
        (knee ? 0.32 : 1.17) * load +
        0.46 * Math.sin(recovery * Math.PI);
      rig.leftLeg.rotation.x = blend(rig.leftLeg.rotation.x, -0.16, reach);
      rig.leftShin.rotation.x = blend(rig.leftShin.rotation.x, 0.23, reach);
      rig.rightArm.rotation.x += 0.61 * weight;
      rig.leftArm.rotation.x -= 0.9 * weight;
      rig.leftForearm.rotation.x -= 0.86 * weight;
      return;
    }
    const left = kind === 'jab' || kind === 'hook' || kind === 'lead' || kind === 'palm',
      hook = kind === 'hook' || kind === 'overhand',
      shove = kind === 'shove';
    const hand = left ? rig.leftArm : rig.rightArm,
      elbow = left ? rig.leftForearm : rig.rightForearm;
    const other = left ? rig.rightArm : rig.leftArm,
      otherElbow = left ? rig.rightForearm : rig.leftForearm;
    const sign = left ? 1 : -1;
    rig.upperBody.rotation.y +=
      sign * ((hook ? 0.86 : left ? 0.33 : 0.48) * reach - (hook ? 0.43 : 0.16) * load);
    rig.upperBody.rotation.x += (shove ? 0.34 : 0.16) * reach;
    hand.rotation.x = blend(hand.rotation.x, -0.84, weight) - 0.78 * reach + 0.38 * load;
    if (kind === 'body') {
      rig.upperBody.rotation.x += 0.24 * reach;
      hand.rotation.x += 0.12 * reach;
    } else if (kind === 'overhand') {
      hand.rotation.x -= 0.64 * load + 0.2 * reach;
    } else if (kind === 'palm') {
      hand.rotation.x -= 0.16 * reach;
    }
    hand.rotation.z = sign * (hook ? -0.83 * load + 0.42 * reach : 0.15 * reach);
    elbow.rotation.x = blend(elbow.rotation.x, -1.32, weight) + (hook ? 0.58 : 1.22) * reach;
    other.rotation.x = blend(other.rotation.x, shove ? 0.56 : -0.89, weight);
    otherElbow.rotation.x = blend(otherElbow.rotation.x, -1.37, weight);
  }

  private syncNpcRigs(): void {
    this.nearWalkers.clear();
    const p = this.sim.player;
    const nearby = this.sim.npcs
      .filter((n) => n.routeId !== undefined && !n.inPlayerVehicle)
      .map((n) => ({ id: n.routeId!, d: (n.x - p.x) ** 2 + (n.z - p.z) ** 2 }))
      .filter((n) => n.d < 10 * 10)
      .sort((a, b) => a.d - b.d);
    for (const n of nearby.slice(0, 6)) this.nearWalkers.add(n.id);
    const aliveIds = new Set(
      this.sim.npcs.filter((n) => n.routeId === undefined || this.nearWalkers.has(n.routeId)).map((n) => n.id)
    );
    for (const id of Object.keys(this.npcRigs)) {
      if (!aliveIds.has(id)) {
        const rig = this.npcRigs[id];
        if (id.startsWith('walker_') || id.startsWith('unit_') || id.startsWith('crew_')) {
          rig.root.visible = false;
          this.spareWalkers.push(rig);
        } else this.scene.remove(rig.root);
        delete this.npcRigs[id];
      }
    }

    for (const npc of this.sim.npcs) {
      if (!aliveIds.has(npc.id)) continue;
      let rig = this.npcRigs[npc.id];
      if (!rig) {
        const key = npc.officer ? 'officer:' + npc.officer.division : npc.appearance;
        const slot =
          npc.routeId === undefined && !npc.officer && !npc.gang
            ? -1
            : this.spareWalkers.findIndex((r) => r.root.name === key);
        rig =
          slot < 0
            ? buildNpcCharacterMesh(npc.appearance, this.textures, !this.isSoftwareGl, npc.officer?.division)
            : this.spareWalkers.splice(slot, 1)[0];
        rig.root.name = key;
        if (npc.routeId !== undefined) rig.root.scale.setScalar(0.91 + (npc.routeId % 7) * 0.024);
        this.npcRigs[npc.id] = rig;
        if (slot < 0) this.scene.add(rig.root);
      }

      const far = (npc.x - this.camera.position.x) ** 2 + (npc.z - this.camera.position.z) ** 2 > 130 ** 2;
      rig.root.visible = !npc.inPlayerVehicle && !far;
      if (npc.inPlayerVehicle || far) {
        continue;
      }

      if (rig.service && npc.gang) {
        const drawn = !npc.isDead && npc.knockdownTimer <= 0 && (npc.gang.hostile || npc.gang.war);
        rig.service.gun.visible = drawn;
        rig.service.flash.visible = drawn && npc.gang.flash > 0;
        rig.service.trace.visible = false;
      } else if (rig.service) {
        const active =
          !!npc.officer &&
          !npc.isDead &&
          npc.knockdownTimer <= 0 &&
          this.sim.wantedLevel >= 2 &&
          !npc.officer.grabbing &&
          !npc.officer.emerging;
        rig.service.gun.visible = active;
        rig.service.flash.visible = active && !!npc.officer?.flash;
        rig.service.trace.visible = rig.service.flash.visible;
      }
      if (rig.nameSprite) {
        // Limit the projected width when a friend is close to the camera.
        const distance = this.camera.position.distanceTo(rig.root.position);
        const width = Math.min(2.5, distance * 0.27);
        rig.nameSprite.scale.set(width, width * 0.248, 1);
        rig.nameSprite.visible =
          this.sim.phase === 'playing' &&
          distance > 2.25 &&
          !npc.isDead &&
          npc.knockdownTimer <= 0 &&
          npc.y <= 0.1;
      }

      rig.upperBody.position.set(0, 0, 0);
      rig.root.rotation.order = 'YXZ';
      rig.root.rotation.y = npc.yaw;
      rig.root.rotation.x = npc.rotX;
      rig.root.rotation.z = npc.rotZ;

      // Move the pivot only as the body settles against the pavement.
      const floor = npc.impact?.down ? 0.19 * Math.abs(Math.sin(npc.rotX)) : 0.17;
      if (npc.isDead) {
        const restingOnGround = npc.y <= 0.05;
        rig.root.position.set(npc.x, restingOnGround ? floor : npc.y, npc.z);
        rig.shadowDisc.visible = false;
        rig.upperBody.position.y = 0;
        rig.upperBody.rotation.set(0, 0, 0);
        rig.leftLeg.position.y = 0.84;
        rig.rightLeg.position.y = 0.84;
        rig.leftLeg.rotation.set(0.14, 0, -0.18);
        rig.rightLeg.rotation.set(-0.12, 0, 0.22);
        rig.leftShin.rotation.x = 0.18;
        rig.rightShin.rotation.x = 0.25;
        rig.leftArm.rotation.set(-0.35, 0, -0.82);
        rig.rightArm.rotation.set(0.25, 0, 0.88);
        rig.leftForearm.rotation.x = -0.18;
        rig.rightForearm.rotation.x = -0.22;
        if (rig.faceMat.map !== this.textures.faceCalmMap) {
          rig.faceMat.map = this.textures.faceCalmMap;
          rig.faceMat.needsUpdate = true;
        }
        rig.emotionSprite.visible = false;
        rig.headGroup.rotation.set(0.12, 0, 0.14);
        continue;
      }

      rig.root.position.set(npc.x, npc.y <= 0.05 && npc.knockdownTimer > 0 ? floor : npc.y, npc.z);

      if (npc.knockdownTimer > 0 || npc.y > 0.05) {
        rig.shadowDisc.visible = false;
        rig.upperBody.position.y = 0;
        rig.upperBody.rotation.set(0, 0, 0);
        rig.leftLeg.position.y = 0.84;
        rig.rightLeg.position.y = 0.84;
        const flail = npc.y > 0.15 ? Math.sin(this.sim.elapsedTime * 18) * 0.45 : 0;
        rig.leftLeg.rotation.set(0.35 + flail, 0, 0);
        rig.rightLeg.rotation.set(-0.35 - flail, 0, 0);
        rig.leftShin.rotation.x = 0.32;
        rig.rightShin.rotation.x = 0.48;
        rig.leftArm.rotation.x = -1.35 + flail;
        rig.rightArm.rotation.x = -1.05 - flail;
        if (npc.impact?.down) {
          const rise = Math.sin(-2 * npc.rotX);
          // Arms settle alongside the torso, then brace against the ground on recovery.
          rig.leftArm.rotation.x = -0.09 - 0.49 * rise;
          rig.rightArm.rotation.x = -0.03 - 0.32 * rise;
          rig.leftLeg.rotation.x = -0.26 - 0.68 * rise;
          rig.rightLeg.rotation.x = -0.12 - 0.52 * rise;
          rig.leftShin.rotation.x = 0.7 + 0.41 * rise;
          rig.rightShin.rotation.x = 0.24 + 0.58 * rise;
          rig.upperBody.rotation.x = 0.38 * rise;
          this.pivotAtWaist(rig);
        }
        rig.leftArm.rotation.z = -0.55;
        rig.rightArm.rotation.z = 0.55;
        rig.leftForearm.rotation.x = -0.25;
        rig.rightForearm.rotation.x = -0.25;
        this.applyCharacterMoodAndHead(rig, false, false, this.sim.elapsedTime);
        continue;
      }

      rig.shadowDisc.visible = true;
      const isFriend = npc.role === 'friend';
      const isExcited = isFriend && npc.greetPauseTimer > 0;
      const isWalking = npc.impact
        ? false
        : npc.reaction
          ? npc.reaction.moving
          : npc.gang
            ? npc.gang.running
            : npc.officer
              ? npc.officer.running
              : npc.pauseTimer <= 0 && !isExcited;
      const isSquadSprint = npc.recruited && !!npc.hurrying;
      this.applyArticulatedGait(
        rig,
        npc.walkCycle,
        isWalking,
        isSquadSprint || !!npc.officer || !!npc.gang?.running || !!npc.reaction?.fleeing,
        isExcited,
        this.sim.elapsedTime
      );
      if (npc.gang && (npc.gang.aim > 0 || npc.gang.flash > 0)) {
        rig.leftArm.rotation.set(-1.48 - npc.gang.flash, 0, 0.18);
        rig.leftForearm.rotation.x = -0.08;
        rig.rightArm.rotation.set(-1.2, 0, -0.48);
        rig.rightForearm.rotation.x = -0.6;
        this.pivotAtWaist(rig);
      }
      if (npc.officer && rig.service) {
        const o = npc.officer,
          kit = rig.service;
        if (o.stun > 0) rig.upperBody.rotation.x = -0.23;
        else if (o.emerging) {
          rig.upperBody.rotation.x = (0.45 * o.emerging) / 0.45;
          rig.leftArm.rotation.z = -0.86;
        } else if (o.grabbing) {
          rig.upperBody.rotation.x = 0.24;
          rig.leftArm.rotation.set(-1.27, 0, -0.12);
          rig.rightArm.rotation.set(-1.38, 0, 0.14);
          rig.leftForearm.rotation.x = rig.rightForearm.rotation.x = -0.33;
        } else if (o.aim || o.flash) {
          rig.leftArm.rotation.set(-1.45 - o.flash, 0, 0.24);
          rig.leftForearm.rotation.x = -0.12;
          rig.rightArm.rotation.set(-1.12, 0, -0.46);
          rig.rightForearm.rotation.x = -0.65;
          rig.upperBody.rotation.set(0.05, 0, 0);
          kit.trace.scale.z = Math.max(0.1, Math.hypot(o.shot.x - npc.x, o.shot.z - npc.z) - 0.8);
          kit.trace.rotation.x = 0.34 / kit.trace.scale.z;
        } else if (kit.gun.visible) {
          rig.leftArm.rotation.x = -0.42;
          rig.leftForearm.rotation.x = -0.57;
        } else if (!o.running) {
          rig.leftArm.rotation.x = rig.rightArm.rotation.x = -1.25;
          rig.leftForearm.rotation.x = rig.rightForearm.rotation.x = -0.3;
        }
        this.pivotAtWaist(rig);
      }
      if (npc.impact || (npc.reaction && !npc.reaction.fleeing)) {
        const r = npc.reaction,
          recoil = flinch(npc);
        const { extension, pull } = r ? counterPose(r) : { extension: 0, pull: 0 };
        const side = r?.side ?? 1;
        rig.upperBody.rotation.x = 0.08 - 0.44 * recoil + 0.12 * extension;
        rig.upperBody.rotation.y = side * (0.37 * pull - 0.52 * extension + 0.23 * recoil);
        rig.leftArm.rotation.x = rig.rightArm.rotation.x = -0.78;
        rig.leftForearm.rotation.x = rig.rightForearm.rotation.x = -1.48;
        const hand = side === 1 ? rig.rightArm : rig.leftArm;
        hand.rotation.x += 0.45 * pull - 0.84 * extension;
        (side === 1 ? rig.rightForearm : rig.leftForearm).rotation.x += 1.34 * extension;
        this.pivotAtWaist(rig);
      }
      this.applyCharacterMoodAndHead(rig, isExcited, isWalking, this.sim.elapsedTime);
    }
  }

  /** Seat Nurislam on a bike and lean him with it. */
  private poseRider(v: VehicleState): void {
    const rig = this.playerRig,
      motor = v.specId === 'steppe_bike';
    rig.root.visible = true;
    rig.shadowDisc.visible = false;
    rig.root.rotation.order = 'YXZ';
    rig.root.rotation.set(v.pitchAngle, v.yaw, v.rollAngle);
    _vecA.set(0, motor ? 0.04 : -0.1, motor ? -0.36 : -0.24).applyEuler(rig.root.rotation);
    rig.root.position.set(v.x + _vecA.x, v.y + _vecA.y, v.z + _vecA.z);
    rig.upperBody.position.set(0, 0, 0);
    rig.upperBody.rotation.set(motor ? 0.5 : 0.36, 0, 0);
    this.pivotAtWaist(rig);
    const pedal = motor ? 0 : Math.sin(v.wheelSpin * 0.45) * 0.42;
    rig.leftLeg.position.y = rig.rightLeg.position.y = 0.84;
    rig.leftLeg.rotation.set(-1.18 + pedal, 0, 0.13);
    rig.rightLeg.rotation.set(-1.18 - pedal, 0, -0.13);
    rig.leftShin.rotation.x = 1.42 - pedal;
    rig.rightShin.rotation.x = 1.42 + pedal;
    rig.leftArm.rotation.set(motor ? -1.42 : -1.25, 0, 0.12);
    rig.rightArm.rotation.set(motor ? -1.42 : -1.25, 0, -0.12);
    rig.leftForearm.rotation.x = rig.rightForearm.rotation.x = -0.28;
    rig.headGroup.rotation.set(motor ? -0.34 : -0.22, 0, 0);
    const a = this.sim.street.arms;
    if (a.ready > 0 || a.aiming) {
      const turn = this.camOrbitYaw;
      rig.leftArm.rotation.set(-1.75, turn, 0.1);
      rig.leftForearm.rotation.x = -0.05;
    }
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
  }

  private updateParticles(dt: number): void {
    let anyDirty = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      anyDirty = true;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        _mat4.makeTranslation(0, -50, 0);
        this.particleMesh.setMatrixAt(i, _mat4);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const ratio = p.life / p.maxLife;
      const s = p.scale * (0.4 + ratio * 0.9);
      _vecA.set(p.x, p.y, p.z);
      _scaleVec.set(s, s, s);
      _quat.identity();
      _mat4.compose(_vecA, _quat, _scaleVec);
      this.particleMesh.setMatrixAt(i, _mat4);
      this.particleMesh.setColorAt(i, p.color);
    }
    if (anyDirty) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      if (this.particleMesh.instanceColor) {
        this.particleMesh.instanceColor.needsUpdate = true;
      }
    }
  }

  // Sharp on high-density screens, and lowered in steps if the frame rate cannot hold.
  private sharpness = 1;
  private slowFor = 0;
  private pixelRatio(): number {
    if (this.isSoftwareGl) return 1;
    return Math.max(0.6, Math.min(window.devicePixelRatio || 1, 1.75) * this.sharpness);
  }
  private frames = 0;
  private lastPace = 0;
  private settled = false;
  private balanceResolution(frame: number): void {
    if (this.isSoftwareGl || this.settled || frame > 0.5) return;
    // Below roughly 38 frames a second for two seconds in a row.
    if (frame < 0.026) {
      this.slowFor = Math.max(0, this.slowFor - frame * 2);
      if (!this.slowFor) this.frames = 0;
      return;
    }
    this.slowFor += frame;
    this.frames++;
    if (this.slowFor < 2) return;
    const pace = this.slowFor / this.frames;
    this.slowFor = this.frames = 0;
    if (this.lastPace && pace > this.lastPace * 0.93) {
      // Fewer pixels did not help, so the limit is elsewhere. Give the sharpness back.
      this.sharpness /= 0.82;
      this.settled = true;
    } else if (this.pixelRatio() <= 0.75) return;
    else {
      this.lastPace = pace;
      this.sharpness *= 0.82;
    }
    this.renderer.setPixelRatio(this.pixelRatio());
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
    // Ctrl sits down, so Ctrl+S, Ctrl+D and friends must not open browser dialogs.
    if (e.ctrlKey && /^Key[A-Z]$/.test(code)) e.preventDefault();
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
        this.camOrbitYaw = this.camOrbitPitch = 0;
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
          this.sim.player.yaw += this.camOrbitYaw;
          this.camOrbitYaw = this.camOrbitPitch = 0;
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
    this.orbitIdleTimer = 0;
  }

  private handleMouseMove = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse' && this.buttons && e.buttons !== this.buttons) this.syncButtons(e);
    if (this.aimHeld) {
      const locked = document.pointerLockElement === this.renderer.domElement;
      const mx = locked ? e.movementX : e.clientX - this.lastPointerX,
        my = locked ? e.movementY : e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      if (getPlayerVehicle(this.sim)) this.camOrbitYaw -= mx * 0.0038;
      else this.sim.player.yaw -= mx * 0.0032;
      this.aimPitch = Math.max(-0.7, Math.min(0.85, this.aimPitch - my * 0.0026));
      this.orbitIdleTimer = 0;
      return;
    }
    if (!this.isOrbitDragging || e.pointerId !== this.orbitPointer) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.camOrbitYaw -= dx * 0.0065;
    this.camOrbitPitch = Math.max(-0.24, Math.min(0.68, this.camOrbitPitch + dy * 0.005));
    this.orbitIdleTimer = 0;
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
      viewYaw: this.sim.player.yaw + this.camOrbitYaw,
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
      this.syncNpcRigs();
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
    this.camOrbitYaw = 0;
    this.camOrbitPitch = 0;
    this.syncVehicleRigs();
    this.syncNpcRigs();
    this.onHudUpdate(buildHudSnapshot(this.sim));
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
    this.syncNpcRigs();
    this.onHudUpdate(buildHudSnapshot(this.sim));
    return true;
  }
  /** After the last contract: keep the city, the money and the cars. */
  public keepRoaming(): void {
    if (this.sim.phase !== 'gameover') return;
    this.sim.outcome = 'none';
    this.setPhase('playing');
  }
  private snapCamera(): void {
    const car = getPlayerVehicle(this.sim);
    const { x, z, yaw } = car ?? this.sim.player;
    const fx = Math.sin(yaw),
      fz = Math.cos(yaw),
      back = car ? 11 : 4.8;
    this.camPos.set(x - fx * back, car ? 5.4 : 2.4, z - fz * back);
    this.camTarget.set(x + fx * 4, 1.5, z + fz * 4);
  }
  private clearParticles(): void {
    _mat4.makeTranslation(0, -50, 0);
    this.particles.forEach((p, i) => {
      p.active = false;
      this.particleMesh.setMatrixAt(i, _mat4);
    });
    this.particleMesh.instanceMatrix.needsUpdate = true;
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
    this.camOrbitYaw = 0;
    this.camOrbitPitch = 0;
    this.syncVehicleRigs();
    this.syncNpcRigs();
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
    this.syncNpcRigs();
    const dimash = this.npcRigs.npc_dimash;
    const smooth = THREE.MathUtils.smoothstep;
    const place = (out: THREE.Vector3, along: number, height: number, across: number) => {
      const p = stationPoint(along, across);
      out.set(p.x, height, p.z);
    };
    const walking = t < INTRO_LENGTH;
    // Start just inside the door. Step down to the platform, then split into two lanes.
    const exit = (rig: CharacterVisualRig, friend: boolean) => {
      const age = t - STEP_OUT - (friend ? 0.57 : 0);
      rig.root.visible = age >= 0;
      if (age < 0) return;
      const u = Math.min(1, age / (INTRO_LENGTH - STEP_OUT - (friend ? 0.57 : 0)));
      const lane = (friend ? 1.16 : -0.86) * smooth(u, 0.05, 0.73);
      const dist = 1.62 + (friend ? 6.03 : 6.48) * (1 - (1 - u) ** 1.33);
      const y = 0.86 - 0.42 * smooth(age, 0, 0.17) - 0.44 * smooth(age, 0.17, 0.43);
      place(rig.root.position, lane, y, -dist);
      rig.root.rotation.y = TARAZ_STATION_YAW - Math.PI - (friend ? 1 : -1) * 0.31 * Math.sin(u * Math.PI);
      this.applyArticulatedGait(rig, (dist - 1.62) * 2.85, walking, false, false, t);
      // Keep feet planted on the last frame as the camera yields to the player.
      const gait = 1 - smooth(t, INTRO_LENGTH - 0.39, INTRO_LENGTH);
      for (const limb of [rig.leftArm, rig.rightArm, rig.leftLeg, rig.rightLeg, rig.leftShin, rig.rightShin])
        limb.rotation.x *= gait;
      rig.upperBody.position.y *= gait;
      rig.shadowDisc.position.y = 0.056 - y;
      rig.upperBody.rotation.x += 0.14 * (1 - smooth(age, 0, 0.62));
      if (rig.nameSprite) rig.nameSprite.visible = false;
    };
    if (walking) {
      exit(this.playerRig, false);
      if (dimash) exit(dimash, true);
    } else {
      this.playerRig.root.visible = true;
      this.playerRig.root.position.set(this.sim.player.x, 0, this.sim.player.z);
      this.playerRig.root.rotation.y = this.sim.player.yaw;
      this.applyArticulatedGait(this.playerRig, 0, false, false, false, 0);
    }
    if (t < TRAIN_STOP) {
      // The westbound locomotive crosses the square below a descending crane.
      const k = (t - ARRIVAL_START) / (TRAIN_STOP - ARRIVAL_START);
      place(this.camPos, -31 + 22 * k, 20 - 9 * k, 35 - 12 * k);
      place(this.camTarget, 3 - 7 * k, 4.6, -9);
      this.camera.fov = 52 + 6 * k;
    } else if (t < FOLLOW_SHOT) {
      const k = (t - TRAIN_STOP) / (FOLLOW_SHOT - TRAIN_STOP);
      place(this.camPos, -4.7 + k * 2.85, 1.42 + 0.32 * k, -8.55 - 1.9 * k);
      place(this.camTarget, 0, 1.75 - 0.72 * k, -1.73 - 4.22 * k);
      this.camera.fov = 44 + 7 * k;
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
    this.updateMusic();
    document.body.dataset.state = 'playing';
    this.camOrbitYaw = this.camOrbitPitch = 0;
    this.isOrbitDragging = false;
    this.arrivalCamera(INTRO_LENGTH);
    this.onHudUpdate(buildHudSnapshot(this.sim));
  }

  private updateDayNightLighting(hours: number): void {
    // 6..18 = daytime, 18..20 = Taraz sunset, 20..5 = night, 5..6 = dawn
    const sunAngle = ((hours - 6) / 24) * Math.PI * 2;
    const daylight = Math.max(0, Math.min(1, Math.sin(sunAngle) * 1.35 + 0.25));
    const sunsetFactor =
      hours >= 17 && hours <= 20.5
        ? Math.sin(((hours - 17) / 3.5) * Math.PI)
        : hours >= 5 && hours <= 7.5
          ? Math.sin(((hours - 5) / 2.5) * Math.PI) * 0.8
          : 0;

    // Sky & Fog blend: Night (0x0c1626) -> Sunset (0xfd8654) -> Day (0xf1d2ac)
    this.skyColor.setHex(0x354c76).lerp(_tmpColor.setHex(0xfbdfb0), daylight);
    if (sunsetFactor > 0.05) {
      this.skyColor.lerp(_tmpColor.setHex(0xfd8654), sunsetFactor * 0.73);
    }
    this.scene.background = this.skyColor;
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.copy(this.skyColor);
    }

    // Update procedural atmospheric Sky dome solar arc
    const elevationDeg = THREE.MathUtils.lerp(-5, 42, daylight);
    const phi = THREE.MathUtils.degToRad(90 - elevationDeg);
    const theta = THREE.MathUtils.degToRad(135 + ((hours - 6) / 24) * 180);
    this.sunDir.setFromSphericalCoords(1, phi, theta);
    this.night.value = 1 - THREE.MathUtils.smoothstep(daylight, 0.04, 0.49);
    landmarkNight(this.night.value);
    this.sky.day.value = daylight;
    this.sky.dusk.value = sunsetFactor;
    this.scene.environmentIntensity = 0.071 + daylight * 0.33 + sunsetFactor * 0.11;
    this.sunLight.intensity = 0.28 + daylight * 2.04 + sunsetFactor * 1.07;
    this.sunLight.color.setHex(0x8fa8d6).lerp(_tmpColor.setHex(0xffcd86), daylight);
    if (sunsetFactor > 0.05) {
      this.sunLight.color.lerp(_tmpColor.setHex(0xff782d), sunsetFactor * 0.7);
    }
    this.hemiLight.color.setHex(0x879ed9).lerp(_tmpColor.setHex(0xffefd7), daylight);
    this.hemiLight.intensity = 0.51 + daylight * 0.74 + sunsetFactor * 0.34;
    this.rimLight.intensity = 0.15 + daylight * 0.31;
    const storm = this.storm();
    if (storm > 0) {
      const w = WEATHER[this.sim.street.weather.kind],
        dim = 1 - (1 - w.dim) * storm;
      this.sunLight.intensity *= dim * dim;
      this.hemiLight.intensity *= dim + 0.12 * storm;
      _tmpColor.setHex(w.tint).multiplyScalar(0.1 + daylight * 0.78);
      this.skyColor.lerp(_tmpColor, storm * 0.85);
      (this.scene.background as THREE.Color).copy(this.skyColor);
      this.scene.fog?.color.copy(this.skyColor);
    }
    this.sky.cover.value = storm;
    if (this.streetlightBulbMat) {
      this.streetlightBulbMat.emissiveIntensity = daylight < 0.45 ? 2.6 : 0.75;
    }
  }

  private tick = (): void => {
    if (this.disposed) return;
    if (this.mapOpen || document.hidden || this.sim.phase === 'paused' || this.sim.phase === 'gameover') {
      this.sleeping = true;
      return;
    }
    const now = performance.now();
    const rawDt = (now - this.lastTimeMs) / 1000;
    this.lastTimeMs = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
    if (this.sim.phase === 'playing') this.balanceResolution(rawDt);

    // Animate Talas River specular flow + tree canopy GPU wind sway
    this.textures.waterRippleMap.offset.y = (this.textures.waterRippleMap.offset.y + dt * 0.14) % 1;
    this.textures.waterBump.offset.y = (this.textures.waterBump.offset.y + dt * 0.21) % 1;
    this.textures.waterBump.offset.x = (this.textures.waterBump.offset.x + dt * 0.03) % 1;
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
      this.syncNpcRigs();
    } else if (this.sim.phase === 'intro') {
      const introFinished = stepIntroCutscene(this.sim, rawDt);
      if (introFinished) this.arrive();
      else if (this.sim.introElapsed >= ARRIVAL_START) this.arrivalCamera(this.sim.introElapsed);
      else {
        // No hidden WebGL redraws underneath the opaque 2D sequence.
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
      this.syncVehicleRigs();
      this.syncNpcRigs();

      // Player on-foot rig visibility & pose animation (Walk, Sprint, Jump, Sit, Wave)
      this.dress();
      const body = this.playerRig.upperBody;
      // Muscle shows in the shoulders, food around the waist.
      const build = 1 + this.sim.stats.muscle * 0.0011;
      body.scale.set(
        build + Math.max(0, this.sim.street.fat - 10) * 0.0024,
        1,
        1 + Math.max(0, this.sim.street.fat - 10) * 0.0044
      );
      if (car && VEHICLE_SPECS[car.specId].twoWheels) this.poseRider(car);
      else if (car) {
        this.playerRig.root.visible = false;
      } else {
        this.playerRig.root.visible = true;
        this.playerRig.root.rotation.set(0, 0, 0);
        this.playerRig.root.rotation.y = this.sim.player.yaw + this.sim.combat.assistYaw;
        this.playerRig.upperBody.position.set(0, 0, 0);

        if (this.sim.player.isSitting) {
          const onBench = Boolean(this.sim.player.sitBenchLabel?.includes('Bench'));
          this.playerRig.root.position.set(this.sim.player.x, 0, this.sim.player.z);
          this.playerRig.shadowDisc.position.y = 0.02;
          this.playerRig.upperBody.position.y = onBench ? -0.24 : -0.66;
          this.playerRig.upperBody.rotation.set(0, 0, 0);
          this.playerRig.leftLeg.position.y = onBench ? 0.56 : 0.16;
          this.playerRig.rightLeg.position.y = onBench ? 0.56 : 0.16;
          this.playerRig.leftLeg.rotation.x = -Math.PI * 0.48;
          this.playerRig.rightLeg.rotation.x = -Math.PI * 0.48;
          this.playerRig.leftShin.rotation.x = Math.PI * 0.46;
          this.playerRig.rightShin.rotation.x = Math.PI * 0.46;
          this.playerRig.leftArm.rotation.x = -0.35;
          this.playerRig.rightArm.rotation.x = -0.35;
          this.playerRig.leftArm.rotation.z = -0.05;
          this.playerRig.rightArm.rotation.z = 0.05;
          this.playerRig.leftForearm.rotation.x = -0.45;
          this.playerRig.rightForearm.rotation.x = -0.45;
        } else if (!this.sim.player.isGrounded || this.sim.player.y > 0.05) {
          this.playerRig.root.position.set(this.sim.player.x, this.sim.player.y, this.sim.player.z);
          this.playerRig.shadowDisc.position.y = 0.02 - this.sim.player.y;
          this.playerRig.upperBody.position.y = 0;
          this.playerRig.upperBody.rotation.set(0.08, 0, 0);
          this.playerRig.leftLeg.position.y = 0.84;
          this.playerRig.rightLeg.position.y = 0.84;
          this.playerRig.leftLeg.rotation.x = -0.45;
          this.playerRig.rightLeg.rotation.x = 0.28;
          this.playerRig.leftShin.rotation.x = 0.72;
          this.playerRig.rightShin.rotation.x = 0.35;
          this.playerRig.leftArm.rotation.x = -0.82;
          this.playerRig.rightArm.rotation.x = -0.82;
          this.playerRig.leftArm.rotation.z = -0.18;
          this.playerRig.rightArm.rotation.z = 0.18;
          this.playerRig.leftForearm.rotation.x = -0.65;
          this.playerRig.rightForearm.rotation.x = -0.65;
        } else {
          this.playerRig.root.position.set(this.sim.player.x, 0, this.sim.player.z);
          this.applyArticulatedGait(
            this.playerRig,
            this.sim.player.walkCycle,
            pSpeed > 0.3,
            Boolean(this.sim.player.isSprinting),
            false,
            this.sim.elapsedTime
          );
        }

        this.playerRig.shadowDisc.visible = this.sim.player.y < 3;
        if (currentRoom(this.sim.player)) this.playerRig.shadowDisc.position.y += 0.106;
        const { swing, guard, recoil } = this.sim.combat;
        // Keep hands up briefly between combo taps, blending into the normal gait.
        const ready = THREE.MathUtils.smoothstep(this.sim.combat.window, 0, 0.28);
        if (ready && !guard) {
          const boxing = this.sim.combat.style === 1;
          const blend = THREE.MathUtils.lerp;
          this.playerRig.leftArm.rotation.x = blend(this.playerRig.leftArm.rotation.x, -0.77, ready);
          this.playerRig.rightArm.rotation.x = blend(this.playerRig.rightArm.rotation.x, -0.64, ready);
          for (const arm of [this.playerRig.leftForearm, this.playerRig.rightForearm])
            arm.rotation.x = blend(arm.rotation.x, boxing ? -1.78 : -1.39, ready);
          this.playerRig.upperBody.rotation.y += 0.18 * ready;
        }
        if (swing) {
          this.poseStrike(this.playerRig, swing);
        } else if (guard) {
          this.playerRig.upperBody.rotation.x = 0.21;
          this.playerRig.leftArm.rotation.x = this.playerRig.rightArm.rotation.x = -1.05;
          this.playerRig.leftForearm.rotation.x = this.playerRig.rightForearm.rotation.x = -1.77;
        } else if (this.sim.player.greetTimer > 0 && !this.sim.player.isSitting) {
          this.playerRig.rightArm.rotation.x = -2.22;
          this.playerRig.rightArm.rotation.z = 0.34 + Math.sin(this.sim.elapsedTime * 16) * 0.26;
          this.playerRig.rightForearm.rotation.x = -0.58 - Math.sin(this.sim.elapsedTime * 16) * 0.22;
        }
        if (!swing && !guard && !this.sim.player.isSitting) {
          this.fx.pose(this.sim, this.playerRig);
          if (this.sim.street.flight.canopy) {
            for (const arm of [this.playerRig.leftArm, this.playerRig.rightArm]) arm.rotation.x = -2.75;
            this.playerRig.leftForearm.rotation.x = this.playerRig.rightForearm.rotation.x = -0.2;
          }
        }
        if (swing || guard || recoil) {
          this.playerRig.upperBody.rotation.x -= 0.24 * recoil;
          this.playerRig.upperBody.rotation.z += 0.08 * recoil;
          this.pivotAtWaist(this.playerRig);
        }
        const playerExcited = this.sim.player.greetTimer > 0 || Boolean(this.sim.activeDialogue);
        this.applyCharacterMoodAndHead(
          this.playerRig,
          playerExcited,
          pSpeed > 0.3 && !this.sim.player.isSitting,
          this.sim.elapsedTime
        );
        this.playerRig.emotionSprite.visible = false;
      }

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

      // Damped Third-Person Chase Camera + LMB Drag Orbit + Speed FOV + Wall Pull-In + Trauma Shake
      if (!this.isOrbitDragging) {
        this.orbitIdleTimer += dt;
        if (this.orbitIdleTimer > 2.2 && car && pSpeed > 4.5) {
          const recenterAlpha = 1 - Math.exp(-2.2 * dt);
          this.camOrbitYaw += (0 - this.camOrbitYaw) * recenterAlpha;
          this.camOrbitPitch += (0 - this.camOrbitPitch) * recenterAlpha;
        }
      }

      // Combat never reframes the camera or changes the player's orbit.
      // On boarding, cut directly to the long chase arm so the camera
      // never interpolates through the side windows or roof of a bus.
      const bus = car?.specId === 'city_bus';
      const boarding = bus && !this.ridingBus;
      this.ridingBus = bus;
      if (boarding) this.camOrbitYaw = this.camOrbitPitch = 0;
      const viewYaw = this.sim.player.yaw + this.camOrbitYaw;
      const vfx = Math.sin(viewYaw);
      const vfz = Math.cos(viewYaw);
      const swim = inWater(this.sim.player);
      const baseDist = bus
        ? this.wideView
          ? 20
          : 15
        : this.wideView
          ? car
            ? 14
            : 7.5
          : swim
            ? 4.45
            : car
              ? 9.25 + Math.min(4.2, pSpeed * 0.1)
              : this.sim.street.flight.jetpack || this.sim.street.flight.canopy
                ? 7.6
                : 4.85;
      const basePitch = this.wideView ? 0.46 : swim ? 0.173 : car ? 0.31 : 0.245;
      const pitch = Math.max(0.08, Math.min(1.05, basePitch + this.camOrbitPitch));
      const horizDist = baseDist * Math.cos(pitch);
      const camH = baseDist * Math.sin(pitch) + (bus ? 2.5 : 1.1);

      const high = this.sim.player.y;
      const playerLift = car ? car.y * 0.65 : high < 2.5 ? high * 0.55 : high - 1.1;
      _vecA.set(this.sim.player.x, (bus ? 2.55 : 1.4) + playerLift, this.sim.player.z); // anchor
      _vecB.set(this.sim.player.x - vfx * horizDist, camH + playerLift, this.sim.player.z - vfz * horizDist);

      // Sights up: over the right shoulder, the crosshair dead ahead.
      const sighting = this.aimHeld && !car && this.sim.street.arms.aiming;
      if (sighting) {
        const eye = this.shoulder(this.sim.player.yaw),
          flat = Math.cos(this.aimPitch);
        _vecA.set(eye.x, eye.y, eye.z);
        _vecB.set(
          eye.x - Math.sin(this.sim.player.yaw) * flat * 2.5,
          eye.y - Math.sin(this.aimPitch) * 2.5,
          eye.z - Math.cos(this.sim.player.yaw) * flat * 2.5
        );
      }
      // Sweep the smoothed chase arm. Clipping the goal before interpolation let the
      // camera cut through a doorway on a tight turn, especially in wide view.
      const fast = this.sim.street.flight.jetpack || !this.sim.player.isGrounded;
      const posAlpha = 1 - Math.exp(-(sighting ? 24 : this.isOrbitDragging || fast ? 14 : 7.5) * dt);
      const jumped = this.camPos.distanceToSquared(_vecA) >= 30 * 30;
      if (!boarding && !jumped) _vecB.lerp(this.camPos, 1 - posAlpha);
      _vecC.subVectors(_vecB, _vecA);
      const desiredLen = _vecC.length();
      if (desiredLen > 0.1) {
        _vecC.divideScalar(desiredLen);
        _raycaster.set(_vecA, _vecC);
        _raycaster.far = desiredLen;
        this.cameraCandidates.length = 0;
        for (const { mesh, bounds } of this.cameraSolids) {
          if (bounds.distanceToPoint(_vecA) < desiredLen && _raycaster.ray.intersectsBox(bounds))
            this.cameraCandidates.push(mesh);
        }
        const hits = this.cameraHits;
        hits.length = 0;
        _raycaster.intersectObjects(this.cameraCandidates, false, hits);
        if (hits.length > 0 && hits[0].distance < desiredLen) {
          const pull = Math.max(car ? 2.6 : 0.16, hits[0].distance - (car ? 0.8 : 0.32));
          _vecB.copy(_vecA).addScaledVector(_vecC, pull);
        }
      }

      this.camPos.copy(_vecB);
      if (!car && this.camPos.distanceToSquared(_vecA) < 0.86) this.playerRig.root.visible = false;

      const lookAhead = Math.abs(this.camOrbitYaw) > 0.15 ? 1.2 : car ? 7.0 : 3.0;
      _vecA.set(
        this.sim.player.x + vfx * lookAhead,
        (swim ? 0.29 : bus ? 2.42 : car ? 1.9 : 1.55) + playerLift,
        this.sim.player.z + vfz * lookAhead
      );
      if (sighting) {
        const eye = this.shoulder(this.sim.player.yaw),
          flat = Math.cos(this.aimPitch);
        _vecA.set(
          eye.x + Math.sin(this.sim.player.yaw) * flat * 30,
          eye.y + Math.sin(this.aimPitch) * 30,
          eye.z + Math.cos(this.sim.player.yaw) * flat * 30
        );
      }
      const lookAlpha = sighting ? 1 : 1 - Math.exp(-(this.isOrbitDragging ? 16 : 10.0) * dt);
      // After a respawn, look at the new place at once instead of sweeping across the city.
      this.camTarget.lerp(_vecA, boarding || jumped ? 1 : lookAlpha);

      const targetFov = sighting ? 44 : car ? 56 + Math.min(14, pSpeed * 0.36) : 55;
      if (Math.abs(this.camera.fov - targetFov) > 0.05) {
        this.camera.fov += (targetFov - this.camera.fov) * (1 - Math.exp(-6 * dt));
        this.camera.updateProjectionMatrix();
      }

      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camTarget);

      // Decaying trauma * trauma shake
      if (this.sim.cameraTrauma > 0.01) {
        const shake = this.sim.cameraTrauma * this.sim.cameraTrauma;
        _euler.set(
          (Math.random() - 0.5) * 0.045 * shake,
          (Math.random() - 0.5) * 0.045 * shake,
          (Math.random() - 0.5) * 0.06 * shake
        );
        this.camera.rotation.x += _euler.x;
        this.camera.rotation.y += _euler.y;
        this.camera.rotation.z += _euler.z;
      }

      // Move sun shadow frustum snapped to shadow-map texel grid (prevents edge shimmer)
      const texelSize = (72 * 2) / (this.isSoftwareGl ? 1024 : 2048);
      const snapX = Math.round(this.sim.player.x / texelSize) * texelSize;
      const snapZ = Math.round(this.sim.player.z / texelSize) * texelSize;
      this.sunLight.position.set(
        snapX + this.sunDir.x * 165,
        Math.max(48, this.sunDir.y * 195),
        snapZ + this.sunDir.z * 165
      );
      this.sunLight.target.position.set(snapX, 0, snapZ);
      this.rimLight.position.set(snapX - 95, 70, snapZ - 110);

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
    this.sky.dispose();
    this.envRT.dispose();

    this.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh instanceof THREE.InstancedMesh) mesh.dispose();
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
