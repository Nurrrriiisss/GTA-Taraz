import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Asks the graphics card whether any pixel of something is in the picture. A copy of it without
// colour is drawn after everything else, once in some frames, and the answer is read when it is
// there. Nobody ever waits for it. Used where a whole pass can be saved when the answer is no.

/** Frames between two questions, and without a sight of it after which it counts as hidden. */
const EVERY = 5,
  PATIENCE = 16;
export class Glimpse {
  readonly mesh: T.Mesh;
  private query: WebGLQuery | null = null;
  private waiting = false;
  private open = false;
  private since = 0;
  private frame = 0;
  private gl: WebGL2RenderingContext;
  /** `reach` is the distance in metres up to which it matters. `camera` tells whose picture counts. */
  constructor(renderer: T.WebGLRenderer, parts: T.Mesh[], reach: number, camera: () => T.Camera | null) {
    const gl = (this.gl = renderer.getContext() as WebGL2RenderingContext),
      bare = parts.map((m) => {
        const g = new T.BufferGeometry();
        g.setAttribute('position', m.geometry.attributes.position);
        g.setIndex(m.geometry.index);
        return g;
      });
    this.mesh = new T.Mesh(
      mergeGeometries(bare)!,
      new T.ShaderMaterial({
        uniforms: { reach: { value: reach } },
        vertexShader: 'varying vec3 w;void main(){w=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}',
        fragmentShader: 'varying vec3 w;uniform float reach;void main(){if(distance(w,cameraPosition)>reach)discard;gl_FragColor=vec4(0.);}',
        colorWrite: false,
        depthWrite: false,
        // It lies exactly in the surface that it stands for.
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -4,
      })
    );
    this.mesh.name = 'Glimpse';
    this.mesh.frustumCulled = this.mesh.visible = false;
    this.mesh.renderOrder = 98;
    this.mesh.onBeforeRender = (_r, _s, c) => {
      if (this.waiting || c !== camera()) return;
      this.query ??= gl.createQuery();
      if (!this.query) return;
      gl.beginQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE, this.query);
      this.open = true;
    };
    this.mesh.onAfterRender = () => {
      if (!this.open) return;
      gl.endQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE);
      this.open = false;
      this.waiting = true;
    };
  }
  /** Once in a frame, before anything is drawn. `asked` is false when the answer does not matter. */
  step(asked: boolean) {
    const { gl, query } = this;
    if (this.waiting && query && gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) {
      if (gl.getQueryParameter(query, gl.QUERY_RESULT)) this.since = 0;
      this.waiting = false;
    }
    this.since++;
    this.mesh.visible = asked && !this.waiting && ++this.frame % EVERY === 0;
  }
  /** Nothing of it has been seen for a while. */
  get hidden() {
    return this.since > PATIENCE;
  }
  /** After a jump to another place nothing is known. */
  forget() {
    this.since = 0;
  }
  /** The graphics card was lost, and the question with it. */
  renew() {
    this.query = null;
    this.waiting = this.open = false;
    this.since = 0;
  }
  dispose() {
    if (this.query) this.gl.deleteQuery(this.query);
    this.mesh.geometry.dispose();
    (this.mesh.material as T.Material).dispose();
  }
}
