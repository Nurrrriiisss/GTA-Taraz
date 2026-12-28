import * as T from 'three';
import { WEATHER, type WeatherKind } from '../weather';
import { air, airUniforms, BLACK, BULBS, installAtmosphere, OPEN } from './atmosphere';
import { Baker, Recipes } from './bake';
import { Districts, Scenery } from './districts';
import { bakeLand, landTexture, planTexture } from './land';
import { Mirror } from './mirror';
import { blankLook, lookAt } from './palette';
import { Post, type Lens, type Overlay } from './post';
import type { Tier } from './quality';
import { Glimpse } from './glimpse';
import { WATER_LEVEL } from './river';
import { LIGHTS, STATIC, SunShadows } from './shadows';
import { CloudShade, SilkSky, SkyProbe } from './sky';
import { createSurfaces, type Surfaces } from './surfaces';

/** Everything about one frame that the game decides. */
export interface Shot {
  camera: T.PerspectiveCamera;
  /** Where the sharp shadows are needed. */
  focus: T.Vector3;
  /** Inside a building with polished floors. */
  indoors?: boolean;
  /** Smear of a fast camera, and the distance up to which things move along with it. */
  speed?: number;
  still?: number;
  film?: Lens | null;
}

/**
 * Lights, sky, shadows, reflections and the lens. The game moves things in the scene,
 * sets the hour and the weather, and calls draw().
 */
/** Metres up to which the river mirrors the city. */
const MIRROR_REACH = 460;

export class Stage {
  readonly look = blankLook();
  readonly night = { value: 0 };
  readonly sunDir = new T.Vector3(0.5, 0.7, 0.38).normalize();
  readonly districts = new Districts();
  readonly scenery: Scenery;
  readonly surfaces: Surfaces;
  readonly post: Post;
  readonly sky: SilkSky;
  /** Hidden in reflections: grass, sparks and other things too small to matter there. */
  readonly unmirrored: T.Object3D[] = [];
  readonly river: T.Mesh[] = [];
  /** Fire, smoke and sparks, if there are any. */
  overlay: (Overlay & { mirrored: boolean; seenInMirror: (on: boolean) => void }) | null = null;
  /** Haze between the eye and a particle: thickness and colour. */
  readonly between = { uFogInfo: { value: new T.Vector3() }, uFogColor: { value: new T.Color() } };
  private moonDir = new T.Vector3(0.4, 0.6, -0.5).normalize();
  /** Direction of whichever of the two lights the city now. */
  private keyDir = new T.Vector3(0, 1, 0);
  private haze = new T.Color(0xc9d7df);
  private sun = new T.DirectionalLight(0xffcd86, 2.3);
  private rim = new T.DirectionalLight(0xb8d4ff, 0.45);
  private hemi = new T.HemisphereLight(0xdbeafe, 0x857862, 0.82);
  private probe: SkyProbe;
  private baker: Baker;
  private recipes = new Recipes();
  private shadows: SunShadows;
  private clouds: CloudShade;
  private mirror: Mirror;
  private storm = 0;
  private weather: WeatherKind = 'clear';
  private hours = 12;
  /** Strength of the cloud shadows. */
  private shade = 0;
  private time = 0;
  private frustum = new T.Frustum();
  private view = new T.Matrix4();

  constructor(
    private renderer: T.WebGLRenderer,
    readonly scene: T.Scene,
    private tier: Tier,
    private soft: boolean
  ) {
    installAtmosphere();
    bakeLand();
    this.scenery = new Scenery(scene, (t) => renderer.initTexture(t));
    this.baker = this.bake();
    this.surfaces = createSurfaces(this.baker.maps);
    scene.background = new T.Color();
    scene.fog = new T.FogExp2(0xf1d2ac, 0.001);
    this.sky = new SilkSky();
    this.sun.shadow.bias = -0.0003;
    this.sun.shadow.normalBias = 0.04;
    this.sun.shadow.radius = 1.7;
    scene.add(this.sky, this.hemi, this.sun, this.sun.target, this.rim, this.rim.target, this.districts.root);
    this.probe = new SkyProbe(renderer, this.sky);
    this.probe.start();
    this.post = new Post(renderer, tier);
    this.post.start();
    this.shadows = new SunShadows(renderer, this.sun, tier);
    this.clouds = new CloudShade(renderer);
    this.simplify();
    this.mirror = new Mirror(renderer, this.post.colour(false).type as T.TextureDataType);
    const u = airUniforms;
    u.uShadowInfo.value = this.shadows.info;
    u.uNearMatrix.value = this.shadows.nearMatrix.value;
    u.uFarMatrix.value = this.shadows.farMatrix;
    this.link();
  }
  private get detailSize() {
    return this.soft && this.tier.detailMap <= 256 ? 128 : this.tier.detailMap;
  }
  private bake() {
    const baker = new Baker(this.renderer, this.detailSize, this.soft ? 2 : 8, this.recipes);
    airUniforms.uNoise.value = baker.maps.noise;
    airUniforms.tzBrick.value = baker.maps.brick;
    airUniforms.tzPlaster.value = baker.maps.plaster;
    return baker;
  }
  /** The graphics card was lost and is back. What was painted on it has to be painted again, for the given tier. */
  renew(tier: Tier) {
    this.tier = tier;
    this.baker = this.bake().finish();
    this.surfaces.use(this.baker.maps);
    bakeLand();
    this.shadows.renew();
    this.water?.renew();
    this.probe.forget();
    this.clouds.forget();
    this.post.cut();
    this.setTier(tier);
  }
  /** Leave out what slow graphics can do without. */
  private simplify() {
    this.surfaces.lite(!this.tier.bloom);
    this.sky.detail(this.tier.wide ? 4 : this.tier.bloom ? 3 : 2);
  }
  private link() {
    airUniforms.uFarShadow.value = this.tier.farShadow ? this.shadows.farMap.depthTexture! : OPEN;
    airUniforms.uShadowHz.value = this.shadows.hz ?? BLACK;
    if (!this.tier.mirror) this.mirror.free();
  }
  /** All lights share the same layers, see shadows.ts. Call after the last one was added. */
  settleLights() {
    this.water = new Glimpse(this.renderer, this.river, MIRROR_REACH, () => this.camera);
    this.scene.add(this.water.mesh);
    this.scene.traverse((o) => {
      if (!(o instanceof T.Light)) return;
      o.layers.enable(LIGHTS);
      o.layers.enable(STATIC);
    });
  }
  setTier(tier: Tier) {
    const size = this.detailSize;
    this.tier = tier;
    if (this.detailSize !== size) {
      this.baker.dispose();
      this.baker = this.bake().finish();
      this.surfaces.use(this.baker.maps);
    }
    this.dress(tier);
    this.shadows.setTier(tier);
    this.post.setTier(tier);
    this.link();
  }
  /** Everything in a tier that decides about shaders. */
  private dress(tier: Tier) {
    this.tier = tier;
    this.shadows.cast(tier);
    this.post.dress(tier);
    this.simplify();
    this.scene.traverse((o) => {
      const m = (o as T.Mesh).material;
      for (const one of Array.isArray(m) ? m : m ? [m] : []) one.needsUpdate = true;
    });
  }
  /**
   * Compiles the shaders of another tier while the game goes on with this one. Resolves when setTier() will not stall
   * any more: three.js keeps every program that a material has ever had. On Windows a tier takes seconds to compile.
   */
  prepare(tier: Tier, camera: T.Camera): Promise<void> {
    const now = this.tier;
    this.dress(tier);
    this.probe.start();
    this.compile(camera);
    this.dress(now);
    return this.settled();
  }
  /** Compile the shaders of everything in the scene. Resolves when drawing will not stall. */
  warm(camera: T.Camera) {
    this.baker.finish();
    // Reflections first: a material with a sky to reflect is another program than one without.
    this.reflectSky();
    this.compile(camera);
    return this.settled();
  }
  private compile(camera: T.Camera) {
    // What only throws shadows is never drawn with its own material.
    const { root } = this.districts,
      hidden = root.children.filter((o) => (o.layers.mask & 1) === 0);
    root.remove(...hidden);
    this.post.compile(this.scene, camera, this.overlay ?? undefined);
    if (hidden.length) root.add(...hidden);
  }
  /** Things that replace others take over their shaders. Call it before the others are disposed of. */
  adopt(things: T.Object3D) {
    if (this.camera) this.post.compileFor(things, this.scene, this.camera, this.overlay ?? undefined);
  }
  /** Resolves when no compiler is at work any more. */
  private settled(): Promise<void> {
    const programs = [...(this.renderer.info.programs ?? [])] as unknown as { isReady(): boolean }[];
    return new Promise((done) => {
      const look = () => {
        if (programs.every((p) => p.isReady())) done();
        else setTimeout(look, 15);
      };
      look();
    });
  }
  private reflectSky() {
    this.scene.environment = this.probe.update(this.hours, this.storm, this.look);
  }
  /** The wide shadow map belongs to another place. Call after a jump. */
  jumped() {
    this.shadows.invalidate();
    this.clouds.forget();
    this.water?.forget();
    this.post.cut();
  }
  /** Set the hour, the weather and the clock that drives wind, water and clouds. */
  setTime(hours: number, storm: number, weather: WeatherKind, sheltered: boolean, time: number) {
    const look = lookAt(hours, this.look),
      w = WEATHER[weather],
      day = 1 - look.night;
    this.hours = hours;
    this.storm = storm;
    this.weather = weather;
    this.time = time;
    // Azimuth is staged: the sun crosses on the side that lights the station front and the avenues.
    const turn = T.MathUtils.degToRad(135 + ((hours - 6) / 24) * 180);
    this.sunDir.setFromSphericalCoords(1, T.MathUtils.degToRad(90 - look.sun), turn);
    this.moonDir.setFromSphericalCoords(1, T.MathUtils.degToRad(50), turn + 1.1);
    // Sun and moon change over while the key light is dark.
    const sunUp = look.sun > -4.01 && look.night < 0.805;
    this.keyDir.setFromSphericalCoords(
      1,
      T.MathUtils.degToRad(sunUp ? 90 - Math.max(8, look.sun) : 50),
      sunUp ? turn : turn + 1.1
    );
    const dim = 1 - (1 - w.dim) * storm;
    this.haze.setRGB(...look.horizon);
    this.sun.color.setRGB(...look.key);
    this.sun.intensity = look.power * (1 - storm * 0.55) * dim * dim;
    this.hemi.color.setRGB(...look.sky);
    this.hemi.groundColor.setRGB(...look.ground);
    this.hemi.intensity = look.fill * (dim + 0.3 * storm);
    this.scene.environmentIntensity = look.env * (1 - 0.35 * storm);
    // A cool light from behind keeps people and cars readable against the ground.
    this.rim.color.setRGB(...look.sky);
    this.rim.intensity = 0.22 + 0.26 * day;
    if (storm > 0) this.haze.lerp(_c.setHex(w.tint).multiplyScalar(0.05 + day * 0.72), storm * 0.85);
    (this.scene.background as T.Color).copy(this.haze);
    this.scene.fog!.color.copy(this.haze);
    this.night.value = look.night;
    air.set(
      look.night,
      weather === 'rain' && !sheltered ? storm : 0,
      weather === 'snow' && !sheltered ? storm : 0,
      time
    );
    const u = airUniforms;
    u.uSun.value.copy(this.keyDir);
    u.uSunColor.value.copy(this.sun.color).multiplyScalar(this.sun.intensity);
    u.uSkyColor.value.copy(this.hemi.color).multiplyScalar(this.hemi.intensity);
    this.sky.update(look, this.haze, this.sunDir, this.moonDir, storm, time);
    // Moonlight is too faint to tell cloud shadows apart.
    this.shade = 0.62 * (1 - storm) * day;
  }
  /** Lamps under the ceiling of the hall we are in. The rest of the list is free for fire. */
  private ceiling = 0;
  /**
   * Light of fire, blasts and shots. `write` fills the lists of lamps from the given place on and
   * returns how many are lit then.
   */
  shine(write: (at: T.Vector4[], color: T.Color[], from: number) => number) {
    const u = airUniforms;
    u.uBulbs.value = Math.min(BULBS, write(u.uBulb.value, u.uBulbColor.value, this.ceiling));
  }
  /** Inside a hall the open sky is shut out, and two ceiling lamps follow the visitor. */
  indoors(
    room: { x: number; z: number; w: number; d: number; h: number; yaw: number } | undefined,
    at: { x: number; z: number }
  ) {
    const u = airUniforms,
      [a, b] = u.uShelter.value,
      lamps = u.uBulb.value;
    if (!room) {
      if (a.w < 1) a.w = 1;
      u.uBulbs.value = this.ceiling = 0;
      return;
    }
    a.set(room.x, room.h / 2, room.z, 0.85);
    b.set(room.w / 2 + 0.1, room.h / 2 + 0.3, room.d / 2 + 0.1, room.yaw);
    const c = Math.cos(room.yaw),
      s = Math.sin(room.yaw);
    [-1, 1].forEach((side, i) => {
      const out = side * room.w * 0.24;
      lamps[i].set(at.x + c * out, room.h - 0.9, at.z - s * out, 17);
      u.uBulbColor.value[i].setRGB(30, 25, 19);
    });
    u.uBulbs.value = this.ceiling = 2;
  }
  /** Light level for things that are painted without lighting, such as faces. */
  get brightness() {
    return Math.min(1, 0.16 + this.sun.intensity * 0.16 + this.hemi.intensity * 0.5);
  }
  draw(shot: Shot) {
    const { camera, focus } = shot,
      tier = this.tier,
      u = airUniforms,
      storm = this.storm;
    camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(
      this.view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    );
    // Weather closes the view well before the city ends.
    const clear = 1.72 / tier.horizon;
    (this.scene.fog as T.FogExp2).density = T.MathUtils.lerp(clear, 0.0029 * WEATHER[this.weather].fog, storm);
    this.sky.position.copy(camera.position);
    this.sky.updateMatrixWorld();
    // From inside a hall only the street before the door can be seen.
    const seen = shot.indoors ? { ...tier, range: 90, horizon: 240, detail: 40, leaves: 30 } : tier;
    this.districts.update(camera.position, this.frustum, seen, this.night.value > 0.01);
    this.scenery.update(camera.position, this.frustum, seen, Math.max(0, Math.min(0.1, this.time - this.drawn)));
    this.drawn = this.time;
    this.reflectSky();
    this.clouds.update(camera.position, storm, this.shade);
    this.scene.updateMatrixWorld();
    // From here on nothing moves. The passes below share the matrices.
    this.scene.matrixWorldAutoUpdate = false;
    this.shadows.aim(focus.x, focus.z, this.keyDir);
    this.rim.position.set(focus.x - this.keyDir.x * 95, 70, focus.z - this.keyDir.z * 95);
    this.rim.target.position.set(focus.x, 0, focus.z);
    this.rim.updateMatrixWorld();
    this.rim.target.updateMatrixWorld();
    this.calls = this.triangles = 0;
    if (tier.shadow) this.districts.casters(this.sun.target.position, this.keyDir, tier.shadowReach);
    this.shadows.update(this.scene, focus, this.keyDir, this.districts.show);
    this.tally(this.shadows);
    this.reflect(shot);
    const near = this.sun.shadow.map?.depthTexture ?? null,
      mist = T.MathUtils.lerp(this.look.mist, MIST[this.weather], storm) * (shot.indoors ? 0.4 : 1);
    this.between.uFogInfo.value.set((this.scene.fog as T.FogExp2).density, mist * 0.75, 0);
    this.between.uFogColor.value.copy(this.haze);
    this.post.render({
      scene: this.scene,
      camera,
      look: this.look,
      sun: this.sunDir,
      cover: storm,
      time: this.time,
      mist,
      thinning: 0.03 - 0.012 * storm,
      shadow: tier.shadow ? near : null,
      speed: shot.speed ?? 0,
      still: shot.still ?? 0,
      film: shot.film,
      // An eye gets used to a room.
      gain: shot.indoors ? 1.3 : 1,
      overlay: shot.film ? null : this.overlay,
    });
    u.uMirrorInfo.value.z = u.uMirrorInfo.value.w = 0;
    this.scene.matrixWorldAutoUpdate = true;
    this.tally(this.post);
  }
  /** Draw calls and triangles of the last frame, shadows and reflections included. */
  calls = 0;
  triangles = 0;
  private tally(work: { calls: number; triangles: number }) {
    this.calls += work.calls;
    this.triangles += work.triangles;
  }
  /** Draw the mirrored city when water, a wet street or a polished floor will show it. */
  /** Whether any of the river can be seen past the houses. */
  private water: Glimpse | null = null;
  private camera: T.Camera | null = null;
  /** Moment of the last picture by the clock of the wind. */
  private drawn = 0;
  private mirrored = false;
  private reflect(shot: Shot) {
    const { tier } = this,
      info = airUniforms.uMirrorInfo.value,
      eye = shot.camera.position;
    if (!tier.mirror) return;
    let level: number | null = null,
      close = false;
    this.camera = shot.camera;
    if (!shot.indoors)
      for (const m of this.river) {
        const s = m.geometry.boundingSphere!,
          away = s.center.distanceTo(eye) - s.radius;
        if (away > MIRROR_REACH || !this.frustum.intersectsSphere(s)) continue;
        level = WATER_LEVEL;
        close ||= away < 25;
      }
    // Behind houses nobody misses the mirror. The last picture stays, in case the water comes out.
    this.water?.step(level !== null && !close);
    if (level !== null && !close && this.mirrored && this.water?.hidden) level = null;
    const wet = tier.wetMirror && air.y > 0.03 && eye.y < 40;
    // The floors of the halls lie a little above the street.
    if (level === null && (wet || (shot.indoors && tier.wetMirror))) level = shot.indoors ? 0.084 : 0;
    if (level === null || eye.y < level + 0.05) return;
    const { width, height } = this.post.resolution;
    this.mirror.setSize(width * tier.mirror, height * tier.mirror);
    // The surfaces must not read the picture that is being painted.
    airUniforms.uMirror.value = BLACK;
    info.z = info.w = 0;
    const hidden = [...this.unmirrored, ...this.river, ...(this.water ? [this.water.mesh] : [])].filter((o) => o.visible);
    for (const o of hidden) o.visible = false;
    const fx = this.overlay?.mirrored && this.overlay.shown ? this.overlay : null,
      picture = this.mirror.render(this.scene, shot.camera, level, fx);
    for (const o of hidden) o.visible = true;
    airUniforms.uMirror.value = picture ?? BLACK;
    this.mirrored = true;
    info.z = wet ? 1 : 0;
    info.w = shot.indoors ? 1 : 0;
    this.tally(this.renderer.info.render);
  }
  /** Pictures that belong to no material of the scene, for the count of memory. */
  *pictures(): Generator<{ texture: T.Texture; samples: number }> {
    yield* this.post.pictures();
    yield* this.shadows.pictures();
    if (this.mirror.picture) yield { texture: this.mirror.picture, samples: 1 };
    for (const u of Object.values(airUniforms)) if (u.value instanceof T.Texture) yield { texture: u.value, samples: 1 };
    for (const t of Object.values(this.baker.maps)) if (t instanceof T.Texture) yield { texture: t, samples: 1 };
    if (this.scene.environment) yield { texture: this.scene.environment, samples: 1 };
  }
  dispose() {
    this.baker.dispose();
    this.recipes.dispose();
    this.surfaces.dispose();
    this.sky.dispose();
    this.probe.dispose();
    this.shadows.dispose();
    this.clouds.dispose();
    this.mirror.free();
    this.water?.dispose();
    this.post.dispose();
    this.districts.dispose();
    landTexture.dispose();
    planTexture.dispose();
  }
}
const _c = new T.Color();
/** Light scattered per metre in full weather. */
const MIST: Record<WeatherKind, number> = {
  clear: 0.0006,
  rain: 0.0022,
  snow: 0.0026,
  fog: 0.0085,
  dust: 0.0075,
};
