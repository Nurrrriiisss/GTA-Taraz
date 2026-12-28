import * as T from 'three';
import { airUniforms, CLOUDS } from './atmosphere';
import { PANORAMA, paintRange } from './mountains';
import type { Look } from './palette';

// The sky of the Talas valley: layered cloud, a sun or moon, stars and the snowy Alatau in the south.
// It is drawn behind solid geometry, and once more into a small cube map for reflections.
export class SilkSky extends T.Mesh<T.SphereGeometry, T.ShaderMaterial> {
  private maps: T.DataTexture[];
  constructor() {
    const range = paintRange();
    super(
      new T.SphereGeometry(2100, 32, 20),
      new T.ShaderMaterial({
        uniforms: {
          uNoise: airUniforms.uNoise,
          range: { value: range.view },
          crest: { value: range.crest },
          zenith: { value: new T.Color() },
          haze: { value: new T.Color() },
          tint: { value: new T.Color() },
          sun: { value: new T.Vector3(0, 1, 0) },
          moon: { value: new T.Vector3(0, 1, 0) },
          night: { value: 0 },
          glow: { value: 0 },
          cover: { value: 0 },
          time: { value: 0 },
          disc: { value: 1 },
        },
        // Looks towards the sun through the clouds, see setTier().
        defines: { TOP: PANORAMA.top.toFixed(3), DEPTHS: 4 },
        side: T.BackSide,
        depthWrite: false,
        fog: false,
        vertexShader: `varying vec3 ray;
        void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
        fragmentShader: `uniform sampler2D uNoise,range,crest;uniform vec3 zenith,haze,tint,sun,moon;
        uniform float night,glow,cover,time,disc;varying vec3 ray;
        float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
        ${CLOUDS}
        float n(vec2 p){return textureLod(uNoise,p,0.).a;}
        void main(){
          vec3 p=normalize(ray);
          float up=max(0.,p.y),towards=max(0.,dot(p,sun)),day=1.-night;
          vec3 sky=mix(haze,zenith,1.-exp(-up*4.6));
          sky=mix(sky,zenith*.72,smoothstep(.35,1.,up)*.6);
          // A low sun warms the whole side of the sky it stands in.
          sky+=tint*glow*(pow(towards,3.)*.13*exp(-up*2.4)+pow(towards,18.)*.38)*(1.-cover);
          sky+=tint*(pow(towards,90.)*.5+pow(towards,900.)*2.5)*day*(1.-cover);
          float clear=1.;
          if(p.y>.015){
            // The same clouds shade the ground, see tzCloudLight().
            vec2 q=p.xz/(p.y+.16),wind=vec2(time*.0011,time*.0005);
            float lod=clamp(log2(.2/p.y),0.,3.5),rise=cover*.3;
            float shape=tzCloudShape(uNoise,q,time,lod)+rise;
            float mass=smoothstep(CLOUD_LOW,CLOUD_HIGH,shape),fade=smoothstep(.02,.17,p.y);
            float veil=smoothstep(.5,.78,n(vec2(q.x*.03,q.y*.11)+wind*.5))*.3;
            vec3 bright=mix(tint*.6+haze*.4,vec3(.1,.13,.23),night);
            sky=mix(sky,bright,veil*fade*(1.-cover));
            if(mass>.003){
              // How much cloud lies between this spot and the sun decides how bright it is.
              vec2 to=sun.xz/(max(.1,sun.y)+.16)-q;to*=min(1.,1.3/max(.001,length(to)));
              float thick=0.;
              // The two large octaves carry the shade. The fine one only matters at the edge.
              for(int i=1;i<=DEPTHS;i++){
                vec2 s=q+to*float(i)*.8/float(DEPTHS);
                thick+=max(0.,textureLod(uNoise,s*.055+wind,lod+.5).a*.71+textureLod(uNoise,s*.19-wind*1.6,lod+.5).a*.29+rise-CLOUD_LOW);
              }
              thick*=4./float(DEPTHS);
              float lit=exp(-thick*4.6),edge=1.-smoothstep(CLOUD_LOW,CLOUD_HIGH+.1,shape);
              vec3 dark=mix(zenith*.42+haze*.36,vec3(.02,.028,.06),night);
              vec3 body=mix(dark,bright*1.12,lit*(.8+.2*edge));
              // Silver lining: thin edges in front of the sun let its light through.
              body+=tint*pow(towards,7.)*edge*lit*1.1*day;
              sky=mix(sky,body,mass*fade*.95);
            }
            clear=1.-mass*fade;
          }
          // Stars, a faint Milky Way and a moon with maria.
          if(night>.01){
            vec2 grid=vec2(atan(p.z,p.x)*110.,p.y*150.),cell=floor(grid),f=fract(grid)-.5;
            float pick=hash(cell),size=.05+.16*hash(cell+9.);
            float star=step(.965,pick)*(1.-smoothstep(size*.3,size,length(f-vec2(hash(cell+3.),hash(cell+5.))*.5+.25)));
            star*=.55+.45*sin(time*(1.+3.*hash(cell+1.))+pick*600.);
            float band=exp(-pow(dot(p,normalize(vec3(.5,.35,-.6)))*3.2,2.))*n(p.xz*.7+p.y);
            sky+=(vec3(.85,.9,1.)*star*1.7+vec3(.05,.055,.095)*band)*night*clear*smoothstep(.03,.3,p.y)*(1.-cover);
            float m=dot(p,moon);
            float disc=smoothstep(.99965,.99975,m);
            sky+=vec3(.75,.83,1.)*(disc*(1.7+n(p.xy*9.)*1.6)+pow(max(0.,m),220.)*.13)*night*clear*(1.-cover);
          }
          sky+=tint*smoothstep(.99955,.99975,towards)*28.*disc*day*clear*(1.-cover);
          // The snowy range fills the south (+Z). Everywhere else there are only foothills.
          if(p.y<TOP&&p.y>0.){
            vec2 at=vec2(atan(p.x,p.z)/6.2831853+.5,p.y/TOP);
            vec4 m=textureLod(range,at,0.);
            float top=textureLod(crest,vec2(at.x,.5),0.).r,aa=max(fwidth(p.y),.0004);
            float solid=(1.-smoothstep(top-aa,top+aa*.4,p.y))*(1.-cover);
            float far=clamp((m.a-.2)/.8,0.,1.);
            vec2 out2=normalize(p.xz);
            vec2 slope=(m.rg-.5)*4.;
            vec3 face=normalize(vec3(-slope.x,1.,slope.y));
            vec3 from=night>.8?moon:sun;
            vec3 local=vec3(dot(from.xz,vec2(out2.y,-out2.x)),max(from.y,.12),-dot(from.xz,out2));
            float light=smoothstep(-.15,.95,dot(face,normalize(local)));
            vec3 air=mix(haze,zenith,.3);
            vec3 bare=mix(vec3(.17,.15,.13),vec3(.2,.21,.14),1.-far);
            vec3 shaded=mix(zenith,haze,.45);
            vec3 rock=bare*(shaded*.75+tint*light*1.1*day+vec3(.05,.06,.1)*night);
            vec3 white=vec3(.9,.93,1.)*(shaded*.62+tint*light*(.72+.3*glow)*day+vec3(.07,.09,.16)*night*(.4+light));
            vec3 mount=mix(rock,white,m.b);
            float mist=1.-exp(-far*1.1-.32);
            mist=max(mist*.62,1.-smoothstep(.0,.05,p.y));
            sky=mix(sky,mix(mount,mix(haze,air,.35),mist),solid);
          }
          sky=mix(haze,sky,smoothstep(-.012,.02,p.y));
          sky=mix(sky,haze*(1.+.15*up),cover*.8);
          gl_FragColor=vec4(sky,1.);
          #include <colorspace_fragment>
        }`,
      })
    );
    this.maps = [range.view, range.crest];
    this.frustumCulled = false;
    // Behind opaque geometry, so the depth test skips every covered pixel.
    this.renderOrder = 100;
  }
  /** Fewer looks through the clouds for slow graphics. */
  detail(depths: number) {
    if (this.material.defines.DEPTHS === depths) return;
    this.material.defines.DEPTHS = depths;
    this.material.needsUpdate = true;
  }
  update(look: Look, haze: T.Color, sun: T.Vector3, moon: T.Vector3, cover: number, time: number) {
    const u = this.material.uniforms;
    u.zenith.value.setRGB(...look.zenith);
    u.haze.value.copy(haze);
    u.tint.value.setRGB(...look.key);
    u.sun.value.copy(sun);
    u.moon.value.copy(moon);
    u.night.value = look.night;
    u.glow.value = look.glow;
    u.cover.value = cover;
    u.time.value = time;
  }
  dispose() {
    this.maps.forEach((m) => m.dispose());
    this.geometry.dispose();
    this.material.dispose();
  }
}

/** The shade of the drifting clouds on the ground, painted into a small map now and then. */
export class CloudShade {
  private target = new T.WebGLRenderTarget(256, 256, {
    format: T.RedFormat,
    depthBuffer: false,
    minFilter: T.LinearFilter,
    magFilter: T.LinearFilter,
  });
  private quad = new T.Mesh(new T.PlaneGeometry(2, 2));
  private stage = new T.Scene();
  private flat = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private cloud = new T.Vector2();
  private pass: T.ShaderMaterial;
  private wait = 0;
  private side = 4096;
  constructor(private renderer: T.WebGLRenderer) {
    const u = airUniforms;
    this.pass = new T.ShaderMaterial({
      uniforms: { uNoise: u.uNoise, uSun: u.uSun, uAir: u.uAir, uCloudRect: u.uCloudRect, cloud: { value: this.cloud } },
      vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader: `varying vec2 v;uniform sampler2D uNoise;uniform vec3 uSun,uCloudRect;uniform vec4 uAir;uniform vec2 cloud;
        ${CLOUDS}
        void main(){
          vec2 q=(uCloudRect.xy+v/uCloudRect.z)/900.+uSun.xz/(max(.08,uSun.y)+.16);
          gl_FragColor=vec4(1.-cloud.y*smoothstep(CLOUD_LOW,CLOUD_HIGH,tzCloudShape(uNoise,q,uAir.w,0.)+cloud.x*.3),0.,0.,1.);
        }`,
      depthTest: false,
      depthWrite: false,
    });
    this.quad.material = this.pass;
    this.quad.frustumCulled = false;
    this.stage.add(this.quad);
    u.uCloudMap.value = this.target.texture;
  }
  /** Paint it again with the next frame, for example after a cut. */
  forget() {
    this.wait = 0;
  }
  update(at: T.Vector3, cover: number, strength: number) {
    if (this.wait-- > 0) return;
    this.wait = 7;
    const r = this.renderer,
      keep = r.getRenderTarget();
    this.cloud.set(cover, strength);
    airUniforms.uCloudRect.value.set(at.x - this.side / 2, at.z - this.side / 2, 1 / this.side);
    r.setRenderTarget(this.target);
    r.render(this.stage, this.flat);
    r.setRenderTarget(keep);
  }
  dispose() {
    this.target.dispose();
    this.pass.dispose();
    this.quad.geometry.dispose();
  }
}

/** What is used from the inside of T.PMREMGenerator, which makes the blurred copies for rough surfaces. */
interface Filter {
  _cubeSize: number;
  _allocateTarget(): T.WebGLCubeRenderTarget;
  _getSourceTarget(depth: boolean): T.WebGLCubeRenderTarget;
  _renderCube(target: T.WebGLCubeRenderTarget, lod: number, material: T.ShaderMaterial): void;
  _blur(target: T.WebGLCubeRenderTarget, sigma: number): void;
  _applyPMREM(target: T.WebGLCubeRenderTarget): void;
}
/** Edge of the cube in texels, and by how much it is blurred: more than a texel, so more would not show. */
const FACE = 128,
  BLUR = 0.03,
  SIDES = [0, 1, 2, 3, 4, 5];

/**
 * Reflections come from the real sky and follow the light. To paint them takes the graphics card as
 * long as a whole picture, so it is done in small steps, one side of a cube in every frame. Each goes
 * straight into the map in use: what is reflected changes as gently as the sky itself.
 */
export class SkyProbe {
  private pmrem: T.PMREMGenerator;
  private filter: Filter;
  private scene = new T.Scene();
  private box = new T.Mesh(new T.BoxGeometry(5, 5, 5));
  private map: T.WebGLCubeRenderTarget;
  private source: T.WebGLCubeRenderTarget;
  /** Six cameras for the sky, and six for the box on which the copies are made. */
  private eyes: T.CubeCamera;
  private lens: T.CubeCamera;
  private steps: (() => void)[] = [];
  private hours = NaN;
  private storm = 0;
  private key = '';
  private ground: T.Mesh<T.CircleGeometry, T.MeshBasicMaterial>;
  constructor(
    private renderer: T.WebGLRenderer,
    private sky: SilkSky
  ) {
    this.pmrem = new T.PMREMGenerator(renderer);
    this.filter = this.pmrem as unknown as Filter;
    this.filter._cubeSize = FACE;
    this.map = this.filter._allocateTarget();
    this.source = this.filter._getSourceTarget(true);
    this.eyes = new T.CubeCamera(1, 5000, this.source);
    this.lens = new T.CubeCamera(1, 10, this.source);
    for (const c of [this.eyes, this.lens]) {
      c.coordinateSystem = renderer.coordinateSystem;
      c.updateCoordinateSystem();
      c.updateMatrixWorld();
    }
    this.ground = new T.Mesh(
      new T.CircleGeometry(1900, 20).rotateX(-Math.PI / 2),
      new T.MeshBasicMaterial({ fog: false })
    );
    this.ground.position.y = -30;
    const twin = new T.Mesh(sky.geometry, sky.material);
    twin.frustumCulled = false;
    this.scene.background = new T.Color(0);
    this.scene.add(twin, this.ground);
  }
  /** Compile everything that is needed here, without waiting for the result. */
  start() {
    const r = this.renderer,
      materials = new Set<T.ShaderMaterial>();
    this.record((_target, _lod, material) => materials.add(material));
    r.setRenderTarget(this.source);
    r.compile(this.scene, this.eyes.children[0] as T.Camera);
    for (const m of materials) {
      this.box.material = m;
      r.compile(this.box, this.lens.children[0] as T.Camera);
    }
    r.setRenderTarget(null);
  }
  /** Paint the reflections again at the next chance, all at once. */
  forget() {
    this.hours = NaN;
  }
  /** Call in every frame. The texture is always the same. */
  update(hours: number, storm: number, look: Look): T.Texture {
    const key = `${Math.round(hours * 4)}/${Math.round(storm * 4)}`,
      // Another time of the day or another place: nobody has seen the light change.
      jump = !(Math.abs(((hours - this.hours + 36) % 24) - 12) < 0.7 && Math.abs(storm - this.storm) < 0.5);
    if (jump || (key !== this.key && !this.steps.length)) {
      this.key = key;
      this.hours = hours;
      this.storm = storm;
      this.plan(look);
    }
    if (jump) for (const step of this.steps.splice(0)) step();
    else this.steps.shift()?.();
    return this.map.texture;
  }
  /** Lets three.js go through its work, but only write it down. */
  private record(note: Filter['_renderCube']) {
    this.filter._renderCube = note;
    this.filter._blur(this.map, BLUR);
    this.filter._applyPMREM(this.map);
  }
  private plan(look: Look) {
    const { steps } = this;
    this.ground.material.color.setRGB(...look.ground).multiplyScalar(0.3 + 0.5 * (1 - look.night));
    steps.length = 0;
    for (const side of SIDES) steps.push(() => this.look(side));
    this.record((target, lod, material) => {
      const values = Object.entries(material.uniforms).map(([name, u]) => [name, u.value] as const),
        sides = SIDES.map((side) => () => {
          for (const [name, value] of values) material.uniforms[name].value = value;
          this.copy(target, lod, material, side);
        });
      // The smallest ones go together.
      if (target.width >> lod > 8) steps.push(...sides);
      else steps.push(() => sides.forEach((f) => f()));
    });
  }
  private look(side: number) {
    const r = this.renderer,
      { disc } = this.sky.material.uniforms,
      clear = r.autoClear;
    // The key light already draws the highlight of the sun. Its disc would only sparkle here.
    disc.value = 0;
    r.autoClear = true;
    this.draw(this.scene, this.eyes, this.source, 0, side, false);
    r.autoClear = clear;
    disc.value = 1;
  }
  private copy(target: T.WebGLCubeRenderTarget, lod: number, material: T.ShaderMaterial, side: number) {
    this.box.material = material;
    this.draw(this.box, this.lens, target, lod, side, side === 5);
  }
  private draw(what: T.Object3D, from: T.CubeCamera, target: T.WebGLCubeRenderTarget, lod: number, side: number, last: boolean) {
    const r = this.renderer,
      back = r.getRenderTarget(),
      map = target.texture,
      { generateMipmaps } = map,
      size = target.width >> lod;
    // The smaller copies of the source are made once, after its last side.
    map.generateMipmaps = generateMipmaps && last;
    target.viewport.set(0, 0, size, size);
    r.setRenderTarget(target, side, lod);
    r.render(what, from.children[side] as T.Camera);
    target.viewport.set(0, 0, target.width, target.height);
    map.generateMipmaps = generateMipmaps;
    r.setRenderTarget(back);
  }
  dispose() {
    this.map.dispose();
    this.pmrem.dispose();
    this.box.geometry.dispose();
    this.ground.geometry.dispose();
    this.ground.material.dispose();
  }
}
