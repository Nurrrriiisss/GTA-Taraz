import * as T from 'three';
import { paintSign } from '../fleet';

// Number plates, liveries and destination displays of all vehicles on one sheet, so that a sign needs
// neither a texture nor a draw call of its own.

const W = 1024,
  H = 1024,
  /** Free pixels around every sign, so that its neighbours do not shine through from far away. */
  GAP = 5;
export class SignSheet {
  private canvas: HTMLCanvasElement | null = null;
  private map: T.CanvasTexture | null = null;
  private places = new Map<string, readonly [number, number, number, number]>();
  private shelf = { x: GAP, y: GAP, high: 0 };

  get texture() {
    if (!this.map && typeof document !== 'undefined') {
      this.canvas = document.createElement('canvas');
      this.canvas.width = W;
      this.canvas.height = H;
      const map = (this.map = new T.CanvasTexture(this.canvas));
      map.colorSpace = T.SRGBColorSpace;
      map.anisotropy = 4;
    }
    return this.map;
  }
  /** Finds room for a sign and paints it. The same sign is painted only once. */
  place = (label: string, w: number, h: number, bg: string, fg: string): readonly [number, number, number, number] => {
    const key = [label, w, h, bg, fg].join('|'),
      known = this.places.get(key);
    if (known) return known;
    // About 230 pixels for a metre, and never less than a plate needs to be read.
    const wide = Math.round(Math.min(490, Math.max(250, w * 230))),
      high = Math.max(20, Math.round((wide * h) / w)),
      s = this.shelf;
    if (s.x + wide + GAP > W) {
      s.x = GAP;
      s.y += s.high + GAP * 2;
      s.high = 0;
    }
    if (s.y + high + GAP > H) throw new Error('No room left for the sign ' + label);
    const { x, y } = s;
    s.x += wide + GAP * 2;
    s.high = Math.max(s.high, high);
    const map = this.texture,
      ctx = this.canvas?.getContext('2d');
    if (map && ctx) {
      // The background runs on a little, for the smaller copies of the sheet.
      ctx.fillStyle = bg;
      ctx.fillRect(x - GAP, y - GAP, wide + GAP * 2, high + GAP * 2);
      paintSign(ctx, x, y, wide, high, label, bg, fg);
      map.needsUpdate = true;
    }
    const at = [x / W, 1 - (y + high) / H, (x + wide) / W, 1 - y / H] as const;
    this.places.set(key, at);
    return at;
  };
}
export const signSheet = new SignSheet();
