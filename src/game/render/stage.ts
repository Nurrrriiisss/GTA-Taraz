import * as T from 'three';
import { WEATHER, type WeatherKind } from '../weather';
import { air, airUniforms, BLACK, installAtmosphere, OPEN } from './atmosphere';
import { Baker } from './bake';
import { Districts, Scenery } from './districts';
import { bakeLand, landTexture, planTexture } from './land';
import { Mirror } from './mirror';
import { blankLook, lookAt } from './palette';
import { Post, type Lens } from './post';
import type { Tier } from './quality';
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
  dark?: number;
  /** Multiplies the haze, for shots from the air. */
  clarity?: number;
  /** Extra mist in the air, in multiples of a clear day. */
  mist?: number;
  /** Exposure in multiples of the hour, as an eye gets used to a room. */
  gain?: number;
  /** Half the side of the sharp shadow map in metres, and its height. Close-ups need a small one. */
  reach?: number;
  lift?: number;
  /** Water on the film set, in place of the Talas. */
  water?: T.Mesh[];
}

/**
 * Lights, sky, shadows, reflections and the lens. The game moves things in the scene,
 * sets the hour and the weather, and calls draw().
 */
export class Stage {
  readonly look = blankLook();
  readonly night = { value: 0 };
  readonly sunDir = new T.Vector3(0.5, 0.7, 0.38).normalize();
  readonly districts = new Districts();
  readonly scenery: Scenery;
  readonly surfaces: Surfaces;
  readonly smokeLight = new T.Color(1, 1, 1);
  readonly post: Post;
  readonly sky: SilkSky;
  /** Hidden in reflections: grass, sparks and other things too small to matter there. */
  readonly unmirrored: T.Object3D[] = [];
  readonly river: T.Mesh[] = [];
  private moonDir = new T.Vector3(0.4, 0.6, -0.5).normalize();
  /** Direction of whichever of the two lights the city now. */
  private keyDir = new T.Vector3(0, 1, 0);
  private haze = new T.Color(0xc9d7df);
  private sun = new T.DirectionalLight(0xffcd86, 2.3);
  private rim = new T.DirectionalLight(0xb8d4ff, 0.45);
  private hemi = new T.HemisphereLight(0xdbeafe, 0x857862, 0.82);
  private probe: SkyProbe;
  private baker: Baker;
  private shadows: SunShadows;
  private clouds: CloudShade;
  private mirror: Mirror;
  /** Film shots may turn the sun: bearing in degrees, or null for the path of the day. */
  sunTurn: number | null = null;
  /** Height of the key light in degrees for a film shot, or null for the hour of the day. */
  sunLift: number | null = null;
  /** Height of the snowy range in the south. The steppe around Astana has none. */
  alps = 1;
  private storm = 0;
  private weather: WeatherKind = 'clear';
  private hours = 12;
  /** Strength of the cloud shadows. */
  private shade = 0;
  private time = 0;
  private frustum = new T.Frustum();
  private view = new T.Matrix4();
  private reset = () => this.rebake();

  constructor(
    private renderer: T.WebGLRenderer,
    readonly scene: T.Scene,
    private tier: Tier,
    private soft: boolean
  ) {
    installAtmosphere();
    bakeLand();
    this.scenery = new Scenery(scene);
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
    this.post = new Post(renderer, tier);
    this.shadows = new SunShadows(renderer, this.sun, tier);
    this.clouds = new CloudShade(renderer);
    this.simplify();
    this.mirror = new Mirror(renderer, this.post.colour(false).type as T.TextureDataType);
    const u = airUniforms;
    u.uShadowInfo.value = this.shadows.info;
    u.uNearMatrix.value = this.shadows.nearMatrix.value;
    u.uFarMatrix.value = this.shadows.farMatrix;
    this.link();
    renderer.domElement.addEventListener('webglcontextrestored', this.reset);
  }
  private get detailSize() {
    return this.soft && this.tier.detailMap <= 256 ? 128 : this.tier.detailMap;
  }
  private bake() {
    const baker = new Baker(this.renderer, this.detailSize, this.soft ? 2 : 8);
    airUniforms.uNoise.value = baker.maps.noise;
    airUniforms.tzBrick.value = baker.maps.brick;
    airUniforms.tzPlaster.value = baker.maps.plaster;
    return baker;
  }
  /** Painted textures live on the graphics card only. Paint them again after it was reset. */
  private rebake() {
    this.baker = this.bake();
    this.surfaces.use(this.baker.maps);
    landTexture.needsUpdate = planTexture.needsUpdate = true;
    this.shadows.setTier(this.tier);
    this.probe.forget();
    this.clouds.forget();
    this.link();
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
      this.baker = this.bake();
      this.surfaces.use(this.baker.maps);
    }
    this.shadows.setTier(tier);
    this.post.setTier(tier);
    this.simplify();
    this.link();
    this.scene.traverse((o) => {
      const m = (o as T.Mesh).material;
      for (const one of Array.isArray(m) ? m : m ? [m] : []) one.needsUpdate = true;
    });
  }
  /** Compile the shaders of everything in the scene. Resolves when drawing will not stall. */
  warm(camera: T.Camera) {
    // Reflections first: a material with a sky to reflect is another program than one without.
    this.reflectSky();
    return this.post.warm(this.scene, camera);
  }
  private reflectSky() {
    const key = [Math.round(this.hours * 4), Math.round(this.storm * 4), this.sunTurn, this.alps].join('/');
    const sky = this.probe.update(key, this.look);
    if (sky) this.scene.environment = sky;
  }
  /** The wide shadow map belongs to another place. Call after a jump. */
  jumped() {
    this.shadows.invalidate();
    this.clouds.forget();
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
    const turn = T.MathUtils.degToRad(this.sunTurn ?? 135 + ((hours - 6) / 24) * 180);
    this.sunDir.setFromSphericalCoords(1, T.MathUtils.degToRad(90 - look.sun), turn);
    this.moonDir.setFromSphericalCoords(1, T.MathUtils.degToRad(50), turn + 1.1);
    // Sun and moon change over while the key light is dark.
    const sunUp = look.sun > -4.01 && look.night < 0.805;
    this.keyDir.setFromSphericalCoords(
      1,
      T.MathUtils.degToRad(90 - (this.sunLift ?? (sunUp ? Math.max(8, look.sun) : 40))),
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
    this.smokeLight
      .copy(this.hemi.color)
      .multiplyScalar(this.hemi.intensity * 0.6)
      .add(_c.copy(this.sun.color).multiplyScalar(this.sun.intensity * 0.22));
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
    this.sky.material.uniforms.alps.value = this.alps;
    // Moonlight is too faint to tell cloud shadows apart.
    this.shade = 0.62 * (1 - storm) * day;
  }
  private flashes = [0, 1].map(() => ({ at: new T.Vector4(), color: new T.Color(), until: 0, life: 1 }));
  /** Something burns for a moment: slot 0 for explosions, slot 1 for the muzzle of a gun. */
  flash(slot: 0 | 1, x: number, y: number, z: number, reach: number, color: [number, number, number], seconds: number) {
    const f = this.flashes[slot];
    f.at.set(x, y, z, reach);
    f.color.setRGB(...color);
    f.life = seconds;
    f.until = performance.now() + seconds * 1000;
  }
  private burn() {
    const u = airUniforms;
    this.flashes.forEach((f, i) => {
      const left = (f.until - performance.now()) / 1000 / f.life;
      if (left <= 0) return;
      u.uBulb.value[i].copy(f.at);
      u.uBulbColor.value[i].copy(f.color).multiplyScalar(left * left);
    });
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
      lamps[0].w = lamps[1].w = 0;
      this.burn();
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
    this.burn();
  }
  /** Light level for things that are painted without lighting, such as faces. */
  get brightness() {
    return Math.min(1, 0.16 + this.sun.intensity * 0.16 + this.hemi.intensity * 0.5);
  }
  /** Send everything this camera sees to the graphics card, without showing it. */
  prime(camera: T.Camera) {
    this.scene.updateMatrixWorld();
    this.post.prime(this.scene, camera);
  }
  /** One plain picture for a screen inside the scene, such as the viewfinder of a phone. */
  picture(camera: T.Camera, target: T.WebGLRenderTarget) {
    const keep = this.renderer.getRenderTarget(),
      info = airUniforms.uMirrorInfo.value,
      texel = info.x;
    this.scene.updateMatrixWorld();
    // The mirror belongs to the main camera. Water falls back to the reflected sky.
    info.x = 1;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.scene, camera);
    this.renderer.setRenderTarget(keep);
    info.x = texel;
  }
  draw(shot: Shot) {
    const { camera, focus } = shot,
      r = this.renderer,
      tier = this.tier,
      u = airUniforms,
      storm = this.storm;
    camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(
      this.view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    );
    // Weather closes the view well before the city ends.
    const clear = (1.72 / tier.horizon) * (shot.clarity ?? 1);
    (this.scene.fog as T.FogExp2).density = T.MathUtils.lerp(clear, 0.0029 * WEATHER[this.weather].fog, storm);
    this.sky.position.copy(camera.position);
    this.sky.updateMatrixWorld();
    // From inside a hall only the street before the door can be seen.
    const seen = shot.indoors ? { ...tier, range: 90, horizon: 240, detail: 40, leaves: 30 } : tier;
    this.districts.update(camera.position, this.frustum, seen, this.night.value > 0.01);
    this.scenery.update(camera.position, this.frustum, seen);
    this.reflectSky();
    this.clouds.update(camera.position, storm, this.shade);
    this.scene.updateMatrixWorld();
    // From here on nothing moves. The passes below share the matrices.
    this.scene.matrixWorldAutoUpdate = false;
    this.shadows.setReach(shot.reach);
    this.shadows.aim(focus.x, focus.z, this.keyDir, shot.lift);
    this.rim.position.set(focus.x - this.keyDir.x * 95, 70, focus.z - this.keyDir.z * 95);
    this.rim.target.position.set(focus.x, 0, focus.z);
    this.rim.updateMatrixWorld();
    this.rim.target.updateMatrixWorld();
    this.calls = this.triangles = 0;
    this.shadows.update(this.scene, focus, this.keyDir, this.districts.show);
    this.tally(this.shadows);
    this.reflect(shot);
    const near = this.sun.shadow.map?.depthTexture ?? null;
    this.post.render({
      scene: this.scene,
      camera,
      look: this.look,
      sun: this.sunDir,
      cover: storm,
      time: this.time,
      mist: T.MathUtils.lerp(this.look.mist, MIST[this.weather], storm) * (shot.mist ?? (shot.indoors ? 0.4 : 1)),
      thinning: 0.03 - 0.012 * storm,
      shadow: tier.shadow ? near : null,
      speed: shot.speed ?? 0,
      still: shot.still ?? 0,
      film: shot.film,
      dark: shot.dark,
      gain: shot.gain ?? (shot.indoors ? 1.3 : 1),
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
  private reflect(shot: Shot) {
    const { tier } = this,
      info = airUniforms.uMirrorInfo.value,
      eye = shot.camera.position;
    if (!tier.mirror) return;
    let level: number | null = null;
    const water = shot.water ?? this.river;
    if (!shot.indoors)
      for (const m of water) {
        const s = _s.copy(m.geometry.boundingSphere!).applyMatrix4(m.matrixWorld);
        if (s.center.distanceTo(eye) - s.radius < 460 && this.frustum.intersectsSphere(s)) level = WATER_LEVEL;
      }
    const wet = tier.wetMirror && air.y > 0.03 && eye.y < 40;
    // The floors of the halls lie a little above the street.
    if (level === null && (wet || (shot.indoors && tier.wetMirror))) level = shot.indoors ? 0.084 : 0;
    if (level === null || eye.y < level + 0.05) return;
    const { width, height } = this.post.resolution;
    this.mirror.setSize(width * tier.mirror, height * tier.mirror);
    // The surfaces must not read the picture that is being painted.
    airUniforms.uMirror.value = BLACK;
    info.z = info.w = 0;
    const hidden = [...this.unmirrored, ...water].filter((o) => o.visible);
    for (const o of hidden) o.visible = false;
    const picture = this.mirror.render(this.scene, shot.camera, level);
    for (const o of hidden) o.visible = true;
    airUniforms.uMirror.value = picture ?? BLACK;
    info.z = wet ? 1 : 0;
    info.w = shot.indoors ? 1 : 0;
    this.tally(this.renderer.info.render);
  }
  dispose() {
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.reset);
    this.baker.dispose();
    this.surfaces.dispose();
    this.sky.dispose();
    this.probe.dispose();
    this.shadows.dispose();
    this.clouds.dispose();
    this.mirror.free();
    this.post.dispose();
    this.districts.dispose();
    landTexture.dispose();
    planTexture.dispose();
  }
}
const _c = new T.Color(),
  _s = new T.Sphere();
/** Light scattered per metre in full weather. */
const MIST: Record<WeatherKind, number> = {
  clear: 0.0006,
  rain: 0.0022,
  snow: 0.0026,
  fog: 0.0085,
  dust: 0.0075,
};
