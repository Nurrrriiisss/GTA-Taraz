import * as T from 'three';
import type { Tier } from './quality';

// Soft sun shadows in three rings.
//   Near   a sharp map around the player, drawn every frame with everything that casts.
//          Its edges widen with the distance to the caster, like real penumbrae.
//   Far    a wide map with houses, trees and poles only. It is redrawn when the sun or the
//          player has moved far enough, so most frames pay nothing for it.
//   Plan   beyond both, the ground is shaded from the painted heights of the city.

export const SHADOW_GLSL = /* glsl */ `
#if defined( USE_SHADOWMAP ) && defined( SHADOWMAP_TYPE_PCF )
#define TAPS 14
uniform sampler2D uShadowHz;uniform vec4 uShadowInfo;uniform sampler2DShadow uFarShadow;uniform mat4 uFarMatrix;uniform mat4 uNearMatrix;
float tzPlanLight(vec3 w,float far){
  float flat_=max(.001,length(uSun.xz)),rise=max(.05,uSun.y/flat_),lit=1.;
  vec2 dir=uSun.xz/flat_;float lod=clamp(log2(far/420.),0.,3.);
  for(int i=1;i<=7;i++){
    float d=2.+float(i*i)*1.9;
    float top=textureLod(uPlan,(w.xz+dir*d-uLandRect.xy)*uLandRect.zw,lod).r*40.;
    lit=min(lit,1.-smoothstep(.2,2.6,top-(w.y+d*rise)));
  }
  return lit;
}
float tzFarLight(vec3 w,vec3 n){
  vec3 f=(uFarMatrix*vec4(w+n*.4,1.)).xyz;
  vec2 e=abs(f.xy-.5);float edge=uShadowInfo.w<.5||f.z>=1.?1.:max(e.x,e.y),rest=1.;
  // Walking over the plan of the city is dear. Only what the wide map does not cover needs it.
  #ifdef TZ_FAR
    if(edge>.44)rest=tzPlanLight(w,length(w-cameraPosition));
  #endif
  if(edge>=.5)return rest;
  float t=1./2048.;
  float lit=tzDepth(uFarShadow,vec3(f.xy+vec2(-.5,-1.2)*t,f.z))+tzDepth(uFarShadow,vec3(f.xy+vec2(1.2,-.5)*t,f.z))
    +tzDepth(uFarShadow,vec3(f.xy+vec2(.5,1.2)*t,f.z))+tzDepth(uFarShadow,vec3(f.xy+vec2(-1.2,.5)*t,f.z));
  return mix(lit*.25,rest,smoothstep(.44,.5,edge));
}
float getShadow(sampler2DShadow map,vec2 size,float intensity,float bias,float radius,vec4 coord){
  float sunny=dot(tzN,uSun);
  bool needed=true;
  #if !defined( TZ_SSS ) && !defined( TZ_SKIN )
    // Faces turned away from the light are dark already.
    needed=sunny>-.12;
  #endif
  vec3 c=coord.xyz/coord.w;
  vec2 e=abs(c.xy-.5);
  float blend=smoothstep(.43,.495,max(e.x,e.y)),lit=1.;
  if(needed&&blend<1.&&c.z<1.){
    if(uShadowInfo.x<.5)lit=getShadowPlain(map,size,1.,bias,radius,coord);
    else{
      c.z+=bias;
      // How depth changes across the lit surface, so a wide filter does not shade the surface itself.
      vec3 across=vec3(uNearMatrix[0][0],uNearMatrix[1][0],uNearMatrix[2][0])*uShadowInfo.z;
      vec3 along=vec3(uNearMatrix[0][1],uNearMatrix[1][1],uNearMatrix[2][1])*uShadowInfo.z;
      vec2 tilt=clamp(vec2(dot(tzN,across),dot(tzN,along))/max(.1,abs(sunny)),-8.,8.)*uShadowInfo.z/uShadowInfo.y;
      float spin=tzIgn(gl_FragCoord.xy)*6.2831853,metre=1./uShadowInfo.z;
      float slack=.12/uShadowInfo.y+(abs(tilt.x)+abs(tilt.y))*12.5/size.x;
      // Blocks of the nearest and furthest depth tell full light and full shade apart at once.
      float sum=0.,count=0.;bool deep=true;
      for(int i=0;i<5;i++){
        float a=spin+float(i)*1.5708,r=i==0?0.:metre*(i<3?1.1:.65);
        vec2 o=vec2(cos(a),sin(a))*r;
        vec2 h=textureLod(uShadowHz,c.xy+o,0.).rg;
        float here=c.z+dot(o,tilt)-slack;
        if(h.x<here){sum+=h.x;count+=1.;}
        if(h.y>=here)deep=false;
      }
      if(deep)lit=0.;
      else if(count>.5){
        float gap=(c.z-sum/count)*uShadowInfo.y;
        float wide=clamp(gap*.05,.03,.9)*metre;
        lit=0.;
        for(int i=0;i<TAPS;i++){
          vec2 o=vogelDiskSample(i,TAPS,spin)*wide;
          lit+=tzDepth(map,vec3(c.xy+o,c.z+dot(o,tilt)));
        }
        lit/=float(TAPS);
      }
    }
  }
  if(needed&&blend>0.)lit=mix(lit,tzFarLight(tzW,tzN),blend);
  // Pixels are shaded in blocks of four, each with its own pattern of samples. Averaging the
  // block through its derivatives is free and hides the pattern.
  vec2 half_=mod(floor(gl_FragCoord.xy),2.)-.5;
  lit-=dFdx(lit)*half_.x;lit-=dFdy(lit)*half_.y;
  return mix(1.,clamp(lit,0.,1.)*tzCloudLight(tzW),intensity);
}
#endif
`;

const FULL = 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}';
/**
 * Bits of the layer mask. STATIC marks houses, trees and poles. Every light sits on both:
 * if a pass saw other lights than the picture does, three.js would check all materials again.
 */
export const LIGHTS = 30,
  STATIC = 3,
  /** Copies that only throw shadows around the player, see stock.ts. No other camera sees them. */
  CASTER = 4;
const BLOCK = 8;
const _turn = new T.Matrix4(),
  _axis = new T.Vector3(),
  _origin = new T.Vector3();

export class SunShadows {
  /** Everything the shaders need, filled in by update(). */
  readonly info = new T.Vector4(0, 410, 96, 0);
  readonly nearMatrix = { value: new T.Matrix4() };
  readonly farMatrix = new T.Matrix4();
  readonly farMap: T.WebGLRenderTarget;
  hz: T.Texture | null = null;
  /** Work of the last update. */
  calls = 0;
  triangles = 0;
  private farCamera = new T.OrthographicCamera(-1, 1, 1, -1, 10, 1500);
  private farAt = new T.Vector3(1e9, 0, 0);
  private farDir = new T.Vector3();
  private farReach = 0;
  private lightsOnly = new T.OrthographicCamera();
  private tiny = new T.WebGLRenderTarget(1, 1, { depthBuffer: false });
  private blocks: T.WebGLRenderTarget | null = null;
  private spread: T.WebGLRenderTarget | null = null;
  private quad = new T.Mesh(new T.PlaneGeometry(2, 2));
  private stage = new T.Scene();
  private flat = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private raw: WebGLSampler | null = null;
  private reduce: T.ShaderMaterial;
  private widen: T.ShaderMaterial;
  private silhouette = new T.MeshBasicMaterial({ colorWrite: false, side: T.DoubleSide });
  private tier: Tier;

  constructor(
    private renderer: T.WebGLRenderer,
    private light: T.DirectionalLight,
    tier: Tier
  ) {
    // Any bit beyond the first makes three.js use this mask instead of the camera's.
    light.shadow.camera.layers.enable(STATIC);
    light.shadow.camera.layers.enable(CASTER);
    this.lightsOnly.layers.set(LIGHTS);
    this.farCamera.layers.set(STATIC);
    this.farMap = new T.WebGLRenderTarget(4, 4, { format: T.RedFormat, depthBuffer: true });
    // Two centimetres are fine enough for the shadow of a house, and take half the memory.
    const depth = new T.DepthTexture(4, 4, T.UnsignedShortType);
    depth.compareFunction = T.LessEqualCompare;
    depth.minFilter = depth.magFilter = T.LinearFilter;
    this.farMap.depthTexture = depth;
    const pass = (fragmentShader: string) =>
      new T.ShaderMaterial({
        uniforms: { map: { value: null } },
        vertexShader: FULL,
        fragmentShader: 'uniform sampler2D map;' + fragmentShader,
        depthTest: false,
        depthWrite: false,
      });
    this.reduce = pass(`void main(){
      ivec2 p=ivec2(gl_FragCoord.xy)*${BLOCK};float lo=1.,hi=0.;
      for(int y=0;y<${BLOCK};y++)for(int x=0;x<${BLOCK};x++){float d=texelFetch(map,p+ivec2(x,y),0).r;lo=min(lo,d);hi=max(hi,d);}
      gl_FragColor=vec4(lo,hi,0.,1.);}`);
    // One block further in each direction, so a single read covers its whole surroundings.
    this.widen = pass(`void main(){
      ivec2 p=ivec2(gl_FragCoord.xy),n=textureSize(map,0)-1;vec2 r=vec2(1.,0.);
      for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 d=texelFetch(map,clamp(p+ivec2(x,y),ivec2(0),n),0).rg;r=vec2(min(r.x,d.x),max(r.y,d.y));}
      gl_FragColor=vec4(r,0.,1.);}`);
    this.quad.frustumCulled = false;
    this.stage.add(this.quad);
    this.tier = tier;
    this.setTier(tier);
  }
  setTier(tier: Tier) {
    this.tier = tier;
    const { shadow } = this.light,
      d = tier.shadowReach || 40;
    this.cast(tier);
    this.renderer.shadowMap.autoUpdate = false;
    shadow.map?.dispose();
    shadow.map = null;
    shadow.mapSize.setScalar(tier.shadow || 512);
    shadow.camera.left = shadow.camera.bottom = -d;
    shadow.camera.right = shadow.camera.top = d;
    shadow.camera.near = 10;
    shadow.camera.far = 420;
    shadow.camera.updateProjectionMatrix();
    this.blocks?.dispose();
    this.spread?.dispose();
    this.blocks = this.spread = null;
    const soft = tier.soft && tier.shadow > 0 && this.renderer.extensions.has('EXT_color_buffer_float');
    if (soft) {
      const make = () =>
        new T.WebGLRenderTarget(tier.shadow / BLOCK, tier.shadow / BLOCK, {
          format: T.RGFormat,
          type: T.FloatType,
          minFilter: T.NearestFilter,
          magFilter: T.NearestFilter,
          depthBuffer: false,
        });
      this.blocks = make();
      this.spread = make();
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      if (!this.raw && (this.raw = gl.createSampler())) {
        // The same depth texture, read as plain numbers instead of being compared.
        gl.samplerParameteri(this.raw, gl.TEXTURE_COMPARE_MODE, gl.NONE);
        gl.samplerParameteri(this.raw, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.samplerParameteri(this.raw, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      }
    }
    this.hz = this.spread?.texture ?? null;
    this.info.set(soft ? 1 : 0, shadow.camera.far - shadow.camera.near, d * 2, 0);
    const size = tier.farShadow || 4;
    this.farMap.setSize(size, size);
    this.farAt.x = 1e9;
  }
  /** Point the light at a place, snapped to whole texels so edges do not crawl. */
  aim(x: number, z: number, dir: T.Vector3) {
    const texel = this.tier.shadow ? this.info.z / this.tier.shadow : 0.1;
    // Snap in the plane of the map. World axes would still slide under a turning sun.
    _turn.lookAt(dir, _origin, T.Object3D.DEFAULT_UP);
    const at = this.light.target.position.set(x, 0, z);
    for (const axis of [0, 1]) {
      _axis.setFromMatrixColumn(_turn, axis);
      const along = at.dot(_axis);
      at.addScaledVector(_axis, Math.round(along / texel) * texel - along);
    }
    this.light.position.copy(at).addScaledVector(dir, 200);
    this.light.updateMatrixWorld();
    this.light.target.updateMatrixWorld();
  }
  /** Whether there are shadows at all. Every material that is lit needs another shader without them. */
  cast(tier: Tier) {
    this.renderer.shadowMap.enabled = this.light.castShadow = tier.shadow > 0;
  }
  /** The graphics card was lost, and with it what three.js does not make again by itself. */
  renew() {
    this.raw = null;
  }
  /** Forget the wide map, for example after a jump across the city. */
  invalidate() {
    this.farAt.x = 1e9;
  }
  /**
   * Draw what is needed for this frame.
   * @param show makes the static casters within a radius visible and returns the undo.
   */
  update(scene: T.Scene, focus: T.Vector3, dir: T.Vector3, show: (at: T.Vector3, r: number) => () => void) {
    this.calls = this.triangles = 0;
    if (!this.tier.shadow) return;
    const r = this.renderer,
      keep = r.getRenderTarget();
    // This camera sees lights and nothing else, so the call fills the shadow map and stops.
    r.shadowMap.needsUpdate = true;
    r.setRenderTarget(this.tiny);
    r.render(scene, this.lightsOnly);
    this.count();
    this.nearMatrix.value.copy(this.light.shadow.matrix);
    const auto = scene.matrixWorldAutoUpdate;
    scene.matrixWorldAutoUpdate = false;
    if (this.tier.farShadow) this.drawFar(scene, focus, dir, show);
    scene.matrixWorldAutoUpdate = auto;
    if (this.blocks && this.spread && this.light.shadow.map) {
      const gl = r.getContext() as WebGL2RenderingContext;
      this.reduce.uniforms.map.value = this.light.shadow.map.depthTexture;
      this.quad.material = this.reduce;
      r.setRenderTarget(this.blocks);
      gl.bindSampler(0, this.raw);
      r.render(this.stage, this.flat);
      gl.bindSampler(0, null);
      this.widen.uniforms.map.value = this.blocks.texture;
      this.quad.material = this.widen;
      r.setRenderTarget(this.spread);
      r.render(this.stage, this.flat);
    }
    r.setRenderTarget(keep);
  }
  private count() {
    this.calls += this.renderer.info.render.calls;
    this.triangles += this.renderer.info.render.triangles;
  }
  private drawFar(
    scene: T.Scene,
    focus: T.Vector3,
    dir: T.Vector3,
    show: (at: T.Vector3, r: number) => () => void
  ) {
    const reach = this.tier.farReach;
    const still =
      Math.hypot(focus.x - this.farAt.x, focus.z - this.farAt.z) < reach * 0.14 &&
      dir.dot(this.farDir) > 0.99997 &&
      this.farReach === reach;
    if (still) return;
    const r = this.renderer,
      c = this.farCamera;
    this.farAt.set(focus.x, 0, focus.z);
    this.farDir.copy(dir);
    this.farReach = reach;
    c.left = c.bottom = -reach;
    c.right = c.top = reach;
    c.position.copy(this.farAt).addScaledVector(dir, 700);
    c.lookAt(this.farAt);
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
    const undo = show(this.farAt, reach * 1.45),
      background = scene.background,
      override = scene.overrideMaterial;
    scene.background = null;
    scene.overrideMaterial = this.silhouette;
    r.setRenderTarget(this.farMap);
    r.clear();
    r.render(scene, c);
    this.count();
    scene.overrideMaterial = override;
    scene.background = background;
    undo();
    // From the world straight to texture coordinates and depth.
    this.farMatrix
      .set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5 - 0.0004, 0, 0, 0, 1)
      .multiply(c.projectionMatrix)
      .multiply(c.matrixWorldInverse);
    this.info.w = 1;
  }
  *pictures(): Generator<{ texture: T.Texture; samples: number }> {
    for (const t of [this.light.shadow.map, this.farMap, this.blocks, this.spread]) {
      if (!t) continue;
      yield { texture: t.texture, samples: 1 };
      if (t.depthTexture) yield { texture: t.depthTexture, samples: 1 };
    }
  }
  dispose() {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (this.raw) gl.deleteSampler(this.raw);
    this.farMap.depthTexture?.dispose();
    for (const t of [this.farMap, this.tiny, this.blocks, this.spread]) t?.dispose();
    for (const m of [this.reduce, this.widen, this.silhouette]) m.dispose();
    this.quad.geometry.dispose();
  }
}
