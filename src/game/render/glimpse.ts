import type * as T from 'three';

// Asks the graphics card whether any pixel of something came into the picture. The answer arrives a
// frame or two later and nobody waits for it. Used where a whole pass can be saved when it is no.

/** Frames without a sight of it after which it counts as hidden. */
const PATIENCE = 12;
export class Glimpse {
  private spare: WebGLQuery[] = [];
  private asked: WebGLQuery[] = [];
  private open: WebGLQuery | null = null;
  private since = 0;
  private gl: WebGL2RenderingContext;
  constructor(renderer: T.WebGLRenderer) {
    this.gl = renderer.getContext() as WebGL2RenderingContext;
  }
  /** Watch these meshes in the pictures of this camera. They have to be drawn after what may hide them. */
  watch(meshes: T.Mesh[], camera: () => T.Camera | null) {
    for (const m of meshes) {
      m.onBeforeRender = (_r, _s, c) => {
        if (c === camera()) this.begin();
      };
      m.onAfterRender = () => this.end();
    }
  }
  private begin() {
    if (this.open || this.asked.length > 24) return;
    const q = this.spare.pop() ?? this.gl.createQuery();
    if (!q) return;
    this.gl.beginQuery(this.gl.ANY_SAMPLES_PASSED_CONSERVATIVE, q);
    this.open = q;
  }
  private end() {
    if (!this.open) return;
    this.gl.endQuery(this.gl.ANY_SAMPLES_PASSED_CONSERVATIVE);
    this.asked.push(this.open);
    this.open = null;
  }
  /** Once in a frame: take in the answers that are there. */
  poll() {
    const { gl } = this;
    this.since++;
    this.asked = this.asked.filter((q) => {
      if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) return true;
      if (gl.getQueryParameter(q, gl.QUERY_RESULT)) this.since = 0;
      this.spare.push(q);
      return false;
    });
  }
  /** Nothing of it has been seen for a while. */
  get hidden() {
    return this.since > PATIENCE;
  }
  /** After a jump to another place nothing is known. */
  forget() {
    this.since = 0;
  }
  dispose() {
    for (const q of [...this.spare, ...this.asked]) this.gl.deleteQuery(q);
    this.spare = [];
    this.asked = [];
  }
}
