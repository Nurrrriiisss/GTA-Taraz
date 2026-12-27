import * as T from 'three';

// Planar reflection. The scene is drawn once more from below the water or the wet street,
// and the surface then reads that picture at its own place on the screen.
const _right = new T.Vector3(),
  _up = new T.Vector3(),
  _back = new T.Vector3(),
  _at = new T.Vector3(),
  _plane = new T.Plane(),
  _clip = new T.Vector4(),
  _corner = new T.Vector4();
const flip = (v: T.Vector3) => v.set(v.x, -v.y, v.z);

export class Mirror {
  private target: T.WebGLRenderTarget | null = null;
  private camera = new T.PerspectiveCamera();
  constructor(
    private renderer: T.WebGLRenderer,
    private type: T.TextureDataType
  ) {
    this.camera.matrixAutoUpdate = false;
    this.camera.matrixWorldAutoUpdate = false;
  }
  setSize(width: number, height: number) {
    const w = Math.max(1, Math.round(width)),
      h = Math.max(1, Math.round(height));
    if (this.target?.width === w && this.target.height === h) return;
    this.target?.dispose();
    this.target = new T.WebGLRenderTarget(w, h, {
      type: this.type,
      format: this.type === T.UnsignedInt101111Type ? T.RGBFormat : T.RGBAFormat,
      // Rough water and damp asphalt read the smaller copies.
      generateMipmaps: true,
      minFilter: T.LinearMipmapLinearFilter,
      magFilter: T.LinearFilter,
    });
  }
  get picture() {
    return this.target?.texture ?? null;
  }
  free() {
    this.target?.dispose();
    this.target = null;
  }
  /** Returns the picture seen in a level surface at `height`, with fire and smoke if they are given. */
  render(
    scene: T.Scene,
    eye: T.PerspectiveCamera,
    height: number,
    fx?: { scene: T.Scene; seenInMirror: (on: boolean) => void } | null
  ): T.Texture | null {
    if (!this.target) return null;
    const c = this.camera;
    eye.matrixWorld.extractBasis(_right, _up, _back);
    _at.setFromMatrixPosition(eye.matrixWorld);
    // A mirrored camera is left-handed. Turning its right side around makes it a proper one,
    // which leaves the picture flipped left to right. tzMirror() reads it that way.
    c.matrixWorld.makeBasis(flip(_right).negate(), flip(_up), flip(_back));
    c.matrixWorld.setPosition(_at.x, 2 * height - _at.y, _at.z);
    c.matrixWorldInverse.copy(c.matrixWorld).invert();
    c.near = eye.near;
    c.far = eye.far;
    c.projectionMatrix.copy(eye.projectionMatrix);
    // Tilt the near plane onto the surface, so nothing below it can appear.
    _plane.normal.set(0, 1, 0);
    _plane.constant = -height;
    _plane.applyMatrix4(c.matrixWorldInverse);
    _clip.set(_plane.normal.x, _plane.normal.y, _plane.normal.z, _plane.constant);
    const e = c.projectionMatrix.elements;
    _corner.set((Math.sign(_clip.x) + e[8]) / e[0], (Math.sign(_clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
    _clip.multiplyScalar(2 / _clip.dot(_corner));
    e[2] = _clip.x;
    e[6] = _clip.y;
    e[10] = _clip.z + 1 - 0.003;
    e[14] = _clip.w;
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    const keep = this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(this.target);
    this.renderer.render(scene, c);
    if (fx) {
      const auto = this.renderer.autoClear;
      this.renderer.autoClear = false;
      fx.seenInMirror(true);
      this.renderer.render(fx.scene, c);
      fx.seenInMirror(false);
      this.renderer.autoClear = auto;
    }
    this.renderer.setRenderTarget(keep);
    return this.target.texture;
  }
}
