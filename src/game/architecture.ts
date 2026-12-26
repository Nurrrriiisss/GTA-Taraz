import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { enamel } from './forge';

const cream = 0xffebc6,
  sand = 0xd4a36d,
  dark = 0x392d35,
  gold = 0xeeba57;
type Paint = (c: CanvasRenderingContext2D) => void;
function art(paint: Paint, aspect = 1) {
  const el = document.createElement('canvas');
  el.width = 512;
  el.height = Math.max(16, Math.round(el.width / aspect));
  const c = el.getContext('2d')!;
  c.scale(el.width / 256, el.height / 256);
  paint(c);
  const map = new T.CanvasTexture(el);
  map.colorSpace = T.SRGBColorSpace;
  map.magFilter = T.LinearFilter;
  map.minFilter = T.LinearMipmapLinearFilter;
  return map;
}
// Model in face-local coordinates with +Z facing the visitor. Bake the trim,
// stonework and their contact shading into a single draw per building.
class Masonry {
  group = new T.Group();
  parts: T.BufferGeometry[] = [];
  face = new T.Matrix4();
  /** `glow` lights the part up after dark. */
  part(g: T.BufferGeometry, x: number, y: number, z: number, tint: number, rz = 0, glow = 0) {
    if (g.index) g = g.toNonIndexed();
    g.rotateZ(rz).translate(x, y, z).applyMatrix4(this.face);
    const p = g.attributes.position,
      n = g.attributes.normal,
      c = new T.Color(tint),
      colors = [];
    for (let i = 0; i < p.count; i++) {
      const v =
        (0.72 + 0.22 * Math.max(0, n.getY(i)) + 0.09 * n.getX(i)) *
        (0.77 + Math.min(1, p.getY(i) / 3) * 0.23);
      colors.push(c.r * v, c.g * v, c.b * v);
    }
    g.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    g.setAttribute('finish', new T.Float32BufferAttribute(Array(p.count).fill([0.7, 0, -glow]).flat(), 3));
    g.deleteAttribute('uv');
    this.parts.push(g);
  }
  box(x: number, y: number, z: number, w: number, h: number, d: number, color: number, a = 0, glow = 0) {
    this.part(new T.BoxGeometry(w, h, d), x, y, z, color, a, glow);
  }
  panel(x: number, y: number, z: number, w: number, h: number, map: T.Texture, light = 0.2) {
    const m = new T.MeshLambertMaterial({
      map,
      emissiveMap: map,
      emissive: 0xffffff,
      emissiveIntensity: light,
      alphaTest: 0.44,
    });
    m.defines = { TZ_NEON: '2.6' };
    const mesh = new T.Mesh(new T.PlaneGeometry(w, h), m);
    mesh.position.set(x, y, z);
    mesh.applyMatrix4(this.face);
    this.group.add(mesh);
  }
  label(name: string, x: number, y: number, z: number, w: number, h: number, bg: string, fg = '#fff2bc') {
    this.panel(
      x,
      y,
      z,
      w,
      h,
      art((c) => {
        c.fillStyle = bg;
        c.fillRect(0, 0, 256, 256);
        c.fillStyle = fg;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.scale(1, w / h);
        c.font = '900 ' + (176 * h) / w + 'px Arial, sans-serif';
        c.fillText(name, 128, (137 * h) / w, 236);
      }, w / h),
      0.61
    );
  }
  shop(w: number, name: string, accent: number, bg: string, awning: boolean, h = 3.55) {
    this.box(0, h / 2, 0, w, h, 0.24, dark);
    const n = Math.max(3, Math.floor(w / 1.7) | 1);
    for (let i = 0; i < n; i++) {
      const x = ((i - (n - 1) / 2) * w) / n,
        ww = w / n - 0.115,
        door = i === (n - 1) / 2;
      // Warm light behind the panes after dark.
      this.box(x, 1.38, 0.155, ww, 2.58, 0.08, door ? 0x294355 : 0x6a6660, 0, door ? 0.5 : 1.5);
      this.box(x, 2.26, 0.208, ww, 0.14, 0.04, dark);
      if (door) {
        this.box(x + 0.35, 1.2, 0.25, 0.055, 0.5, 0.06, gold);
        continue;
      }
      this.box(x, 0.4, 0.21, ww, 0.54, 0.05, accent);
      this.box(x, 1.03, 0.21, ww, 0.065, 0.045, sand);
      for (let j = -1; j < 2; j++)
        this.box(
          x + j * ww * 0.26,
          1.21,
          0.22,
          ww * 0.21,
          j === 1 ? 0.45 : 0.28,
          0.04,
          [cream, accent, gold][j + 1],
          0,
          1.1
        );
      this.box(x, 2.5, 0.21, ww * 0.6, 0.065, 0.05, 0xffde83, 0, 7);
    }
    this.label(name, 0, h - 0.43, 0.26, w, 0.87, bg);
    if (awning)
      for (let i = 0; i < 13; i++) {
        const x = w * ((i + 0.5) / 13 - 0.5),
          color = i % 2 ? cream : accent;
        this.box(x, 2.69, 0.73, w / 13, 0.12, 1.34, color);
        this.box(x, 2.55, 1.36, w / 13, 0.24, 0.09, color);
      }
  }
  finish(shadows: boolean) {
    const mesh = new T.Mesh(mergeGeometries(this.parts, false)!, enamel());
    mesh.receiveShadow = true;
    mesh.castShadow = shadows;
    this.group.add(mesh);
    this.parts.forEach((g) => g.dispose());
    return this.group;
  }
}
export function storefront(width: number, name: string, kind: string) {
  const colors: Record<string, [number, string]> = {
    shop: [0xbb4833, '#932f29'],
    cafe: [0x267169, '#194b45'],
    restaurant: [0xa44a30, '#542937'],
    gym: [0x445bb8, '#23294d'],
  };
  const [color, bg] = colors[kind] ?? colors.shop;
  const m = new Masonry();
  m.shop(width, name, color, bg, kind === 'restaurant' || kind === 'cafe');
  return m.finish(false);
}
