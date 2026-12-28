import * as T from 'three';
import { SHEET } from './atlas';
import fire from './fire.webp?inline';
import light from './light.webp?inline';

// The simulated films come as two small grey pictures. The graphics card puts them together once:
// cover, heat and the light from the side in one texture that every effect shares, and the marks in
// another. See scripts/effects/ for how they are made.
const PLAIN = 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}';

const load = async (src: string) => {
  const image = new Image();
  image.src = src;
  await image.decode();
  const map = new T.Texture(image);
  map.colorSpace = T.NoColorSpace;
  map.generateMipmaps = false;
  map.minFilter = map.magFilter = T.LinearFilter;
  map.flipY = false;
  map.needsUpdate = true;
  return map;
};

// Upper half cover, lower half heat. The side light is half as large, in one row above the marks.
const FILMS = `uniform sampler2D a,b;
void main(){
  vec2 half_=vec2(v.x*.5,v.y*.5);
  gl_FragColor=vec4(texture2D(a,vec2(v.x,v.y*.5)).r,texture2D(a,vec2(v.x,v.y*.5+.5)).r,texture2D(b,half_).r,texture2D(b,half_+vec2(.5,0.)).r);
}`,
  MARKS = `uniform sampler2D b;void main(){vec2 p=vec2(v.x*.4,.5+v.y*.5);gl_FragColor=vec4(texture2D(b,p).r,texture2D(b,p+vec2(.4,0.)).r,0.,1.);}`;

export class Sheets {
  /** R cover, G heat, B light from the right, A light from above. Row 0 is the top. */
  readonly films = { value: null as T.Texture | null };
  /** R light the surface keeps, halved, G light that is added. */
  readonly marks = { value: null as T.Texture | null };
  private kept: T.WebGLRenderTarget[] = [];
  private sources: [T.Texture, T.Texture] | null = null;
  private scale = 1;
  private a = { value: null as T.Texture | null };
  private b = { value: null as T.Texture | null };
  private quads: [T.Mesh, T.Mesh];
  private camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  constructor(private renderer: T.WebGLRenderer) {
    renderer.domElement.addEventListener('webglcontextrestored', this.again);
    this.quads = [this.quad(FILMS), this.quad(MARKS)];
    // The compilers work while the pictures are being unpacked.
    const target = new T.WebGLRenderTarget(4, 4),
      back = renderer.getRenderTarget();
    renderer.setRenderTarget(target);
    for (const q of this.quads) renderer.compile(q, this.camera);
    renderer.setRenderTarget(back);
    target.dispose();
  }
  /** Unpack the pictures. Until then nothing is drawn. */
  async load(scale: number) {
    this.scale = scale;
    this.sources = await Promise.all([load(fire), load(light)]);
    this.pack();
  }
  get ready() {
    return !!this.films.value;
  }
  setScale(scale: number) {
    if (scale === this.scale) return;
    this.scale = scale;
    this.pack();
  }
  private again = () => {
    for (const s of this.sources ?? []) s.needsUpdate = true;
    this.pack();
  };
  private pack() {
    if (!this.sources) return;
    this.free();
    [this.a.value, this.b.value] = this.sources;
    this.films.value = this.paint(this.quads[0], SHEET.width * this.scale, SHEET.height * this.scale);
    const side = 1024 * Math.max(0.5, this.scale);
    this.marks.value = this.paint(this.quads[1], side, side, 8);
    // The pictures stay in the memory of the browser, not on the graphics card.
    for (const s of this.sources) s.dispose();
  }
  private quad(fragment: string) {
    const q = new T.Mesh(
      new T.PlaneGeometry(2, 2),
      new T.ShaderMaterial({
        uniforms: { a: this.a, b: this.b },
        vertexShader: PLAIN,
        fragmentShader: 'varying vec2 v;' + fragment,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
        // The fourth channel is a number like the others, not a cover.
        blending: T.NoBlending,
      })
    );
    q.frustumCulled = false;
    return q;
  }
  private paint(quad: T.Mesh, width: number, height: number, anisotropy = 1) {
    const most = this.renderer.capabilities.maxTextureSize,
      shrink = Math.min(1, most / Math.max(width, height)),
      back = this.renderer.getRenderTarget();
    const target = new T.WebGLRenderTarget(Math.round(width * shrink), Math.round(height * shrink), {
      depthBuffer: false,
      generateMipmaps: true,
      minFilter: T.LinearMipmapLinearFilter,
      magFilter: T.LinearFilter,
      anisotropy,
    });
    this.renderer.setRenderTarget(target);
    this.renderer.render(quad, this.camera);
    this.renderer.setRenderTarget(back);
    this.kept.push(target);
    return target.texture;
  }
  private free() {
    for (const t of this.kept) t.dispose();
    this.kept.length = 0;
  }
  dispose() {
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.again);
    this.free();
    for (const s of this.sources ?? []) s.dispose();
    for (const q of this.quads) {
      q.geometry.dispose();
      (q.material as T.Material).dispose();
    }
  }
}
