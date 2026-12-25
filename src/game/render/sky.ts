import * as T from 'three';
import { PANORAMA, paintRange } from './mountains';
import type { Look } from './palette';

// The sky of the Talas valley: layered cloud, a sun or moon, stars and the snowy Alatau in the south.
// It is drawn behind solid geometry, and once more into a small cube map for reflections.
function cloudNoise() {
  const n = 256,
    data = new Uint8Array(n * n);
  let seed = 4711;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const sum = new Float32Array(n * n);
  let weight = 0;
  for (let cells = 6, amp = 1; cells <= 96; cells *= 2, amp *= 0.52) {
    const grid = Float32Array.from({ length: cells * cells }, rnd);
    weight += amp;
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const u = (x / n) * cells,
          v = (y / n) * cells,
          i = Math.floor(u),
          j = Math.floor(v);
        const s = (u - i) ** 2 * (3 - 2 * (u - i)),
          t = (v - j) ** 2 * (3 - 2 * (v - j));
        const at = (a: number, b: number) => grid[(b % cells) * cells + (a % cells)];
        const top = at(i, j) + (at(i + 1, j) - at(i, j)) * s,
          low = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * s;
        sum[y * n + x] += amp * (top + (low - top) * t);
      }
  }
  for (let i = 0; i < data.length; i++) data[i] = Math.min(255, (sum[i] / weight) * 255);
  const map = new T.DataTexture(data, n, n, T.RedFormat);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.magFilter = T.LinearFilter;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

export class SilkSky extends T.Mesh<T.SphereGeometry, T.ShaderMaterial> {
  private maps: T.DataTexture[];
  constructor() {
    const clouds = cloudNoise(),
      range = paintRange();
    super(
      new T.SphereGeometry(2100, 32, 20),
      new T.ShaderMaterial({
        uniforms: {
          clouds: { value: clouds },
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
        defines: { TOP: PANORAMA.top.toFixed(3) },
        side: T.BackSide,
        depthWrite: false,
        fog: false,
        vertexShader: `varying vec3 ray;
        void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
        fragmentShader: `uniform sampler2D clouds,range,crest;uniform vec3 zenith,haze,tint,sun,moon;
        uniform float night,glow,cover,time,disc;varying vec3 ray;
        float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
        float n(vec2 p){return texture2D(clouds,p).r;}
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
            // Two decks at different heights drift at different speeds.
            vec2 q=p.xz/(p.y+.16);
            vec2 wind=vec2(time*.0011,time*.0005);
            float shape=n(q*.055+wind)*.66+n(q*.19-wind*1.6)*.25+n(q*.61+wind*2.)*.09;
            float mass=smoothstep(.53,.7,shape+cover*.3);
            float inner=smoothstep(.53,.84,shape);
            float ahead=n((q-sun.xz*.55)*.055+wind)*.66+n((q-sun.xz*.55)*.19-wind*1.6)*.25+.045;
            float lit=clamp(.62+(shape-ahead)*3.4,0.,1.);
            float veil=smoothstep(.5,.78,n(vec2(q.x*.03,q.y*.11)+wind*.5))*.32;
            vec3 dark=mix(zenith*.55+haze*.3,vec3(.02,.028,.06),night);
            vec3 bright=mix(tint*.62+haze*.42,vec3(.09,.12,.22),night);
            vec3 body=mix(dark,bright,lit*(1.-inner*.35))+tint*pow(towards,9.)*(1.-inner)*.5*day;
            float fade=smoothstep(.02,.17,p.y);
            sky=mix(sky,bright,veil*fade*(1.-cover));
            sky=mix(sky,body,mass*fade*.94);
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
    this.maps = [clouds, range.view, range.crest];
    this.frustumCulled = false;
    // Behind opaque geometry, so the depth test skips every covered pixel.
    this.renderOrder = 100;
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

/** Reflections come from the real sky and are refreshed when the light has visibly moved. */
export class SkyProbe {
  private pmrem: T.PMREMGenerator;
  private scene = new T.Scene();
  private target: T.WebGLRenderTarget | null = null;
  private last = '';
  private ground: T.Mesh<T.CircleGeometry, T.MeshBasicMaterial>;
  constructor(
    renderer: T.WebGLRenderer,
    private sky: SilkSky
  ) {
    this.pmrem = new T.PMREMGenerator(renderer);
    this.ground = new T.Mesh(
      new T.CircleGeometry(1900, 20).rotateX(-Math.PI / 2),
      new T.MeshBasicMaterial({ fog: false })
    );
    this.ground.position.y = -30;
  }
  update(key: string, look: Look): T.Texture | null {
    if (key === this.last) return null;
    this.last = key;
    const home = this.sky.parent,
      at = this.sky.position.clone();
    this.sky.position.set(0, 0, 0);
    this.ground.material.color.setRGB(...look.ground).multiplyScalar(0.3 + 0.5 * (1 - look.night));
    this.scene.add(this.sky, this.ground);
    // The key light already draws the highlight of the sun. Its disc would only sparkle here.
    this.sky.material.uniforms.disc.value = 0;
    const next = this.pmrem.fromScene(this.scene, 0.03, 1, 5000, { size: 128 });
    this.sky.material.uniforms.disc.value = 1;
    home?.add(this.sky);
    this.sky.position.copy(at);
    this.sky.updateMatrixWorld();
    this.target?.dispose();
    this.target = next;
    return next.texture;
  }
  dispose() {
    this.target?.dispose();
    this.pmrem.dispose();
    this.ground.geometry.dispose();
    this.ground.material.dispose();
  }
}
