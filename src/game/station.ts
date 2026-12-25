import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { finishMaterials } from './masonry';
import { stationPoint, TARAZ_STATION_YAW } from './tarazMapData';

// Plane text is generated locally so signs stay readable in the offline edition.
export function stationSign(text: string, color: string, background: string, w: number, h: number) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = Math.max(80, Math.round((1024 * h) / w));
  const ctx = canvas.getContext('2d')!;
  if (background) {
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, 1024, canvas.height);
  }
  ctx.font = '900 ' + Math.round(canvas.height * 0.69) + 'px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(text, 512, canvas.height * 0.54, 956);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return new T.Mesh(
    new T.PlaneGeometry(w, h),
    new T.MeshBasicMaterial({
      map,
      toneMapped: false,
      transparent: !background,
      alphaTest: background ? 0 : 0.4,
    })
  );
}
/** A low roof running back from the pediment. */
function roofPrism(w: number, d: number, h: number) {
  const g = new T.BoxGeometry(w, h, d).translate(0, h / 2, 0),
    p = g.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getY(i) > h / 2) p.setX(i, 0);
  g.computeVertexNormals();
  return g;
}

// Station coordinates are measured from the passenger door at the scheduled stop.
// Two solid wings flank a walkable central concourse. Batch the static masonry and lights.
export function buildStation() {
  const group = new T.Group();
  const o = stationPoint(0, 0);
  group.position.set(o.x, 0, o.z);
  group.rotation.y = TARAZ_STATION_YAW;
  const stone = 0xd8d1c1,
    trim = 0xf0ebdf,
    clay = 0xb0745a,
    brass = 0xd69a4d,
    blue = 0x17478c,
    glass = 0x274a60,
    plinth = 0x77726a,
    hallGlass = 0x1c2b38;
  const solid: T.BufferGeometry[] = [],
    lit: T.BufferGeometry[] = [],
    panes: T.BufferGeometry[] = [];
  function part(g: T.BufferGeometry, x: number, y: number, z: number, hex: number, light = false) {
    const color = new T.Color(hex),
      colors = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) color.toArray(colors, i);
    g.setAttribute('color', new T.BufferAttribute(colors, 3));
    (light ? lit : hex === glass || hex === hallGlass ? panes : solid).push(g.translate(x, y, z));
  }
  const box = (x: number, y: number, z: number, w: number, h: number, d: number, c: number, lit = false) =>
    part(new T.BoxGeometry(w, h, d), x, y, z, c, lit);
  // Flush platform, tactile edge, stone joints and brass wayfinding inlays.
  box(0, 0.006, -15.35, 96, 0.056, 26.5, 0xb5a79b);
  for (let i = -47; i <= 47; i += 2) box(i, 0.036, -15.35, 0.018, 0.006, 26.5, 0x766c6e);
  for (let k = 4; k < 29; k += 2) box(0, 0.036, -k, 96, 0.006, 0.016, 0x82777a);
  box(0, 0.043, -2.93, 96, 0.014, 0.23, 0xffc14d, true);
  for (let i = -47; i <= 47; i++) box(i, 0.044, -2.37, 0.67, 0.013, 0.12, 0xffefd2, true);
  // The station's real front: pale stone, a tall central hall with a row of
  // windows, and lower wings with terracotta panels.
  for (const side of [-1, 1]) {
    // Wing next to the passage carries the tall hall. The far end is lower.
    box(side * 11, 6.7, -20, 12, 13.4, 12, stone);
    box(side * 25.75, 4.2, -20, 17.5, 8.4, 11.6, stone);
    box(side * 25.75, 8.5, -20, 18, 0.5, 12.4, trim);
    box(side * 19.75, 0.45, -20, 29.6, 0.9, 12.18, plinth);
    box(side * 3.5, 0.046, -20, 0.09, 0.013, 17, brass);
    for (let i = 0; i < 5; i++) box(side * 4.98, 2.42, -15.6 - 2.2 * i, 0.11, 4.12, 1.96, glass);
    for (let i = 0; i < 7; i++) box(side * 4.5, 3.6, -14.34 - i * 1.9, 0.07, 0.14, 1.12, 0xffe6ad, true);
    for (const face of [-1, 1]) {
      const z = -20 + 6 * face,
        wing = -20 + 5.8 * face;
      // Lower wings: narrow windows between terracotta fields and ornament strips.
      for (let i = 0; i < 5; i++) {
        const x = side * (18.9 + 3.4 * i);
        box(x, 4.5, wing, 1.9, 6.4, 0.14, clay);
        for (const y of [2.6, 6.2]) {
          box(x, y, wing + face * 0.09, 1.05, 2.3, 0.1, glass);
          box(x, y - 1.24, wing + face * 0.14, 1.4, 0.14, 0.2, trim);
        }
        box(x + side * 1.7, 4.5, wing + face * 0.04, 0.6, 7, 0.24, trim);
        for (let q = 0; q < 6; q++)
          part(
            new T.BoxGeometry(0.28, 0.28, 0.06).rotateZ(Math.PI / 4),
            x + side * 1.7,
            1.9 + q * 1.05,
            wing + face * 0.18,
            clay
          );
      }
      // Ground floor of the hall.
      for (let i = 0; i < 4; i++) {
        const x = side * (6.5 + 3 * i);
        box(x, 2.3, z + face * 0.04, 2.3, 3.2, 0.14, glass);
        box(x, 3.98, z + face * 0.08, 2.5, 0.16, 0.24, trim);
      }
      if (side < 0) continue;
      // Thirteen tall windows between flat columns.
      for (let i = -6; i <= 6; i++) {
        box(i * 2.5, 8.9, z + face * 0.02, 1.5, 6, 0.16, hallGlass);
        for (const y of [7.4, 8.9, 10.4]) box(i * 2.5, y, z + face * 0.12, 1.5, 0.1, 0.07, 0x8b9aa2);
        box(i * 2.5, 8.9, z + face * 0.12, 0.09, 6, 0.07, 0x8b9aa2);
      }
      for (let i = -7; i <= 6; i++) box((i + 0.5) * 2.5, 8.9, z + face * 0.12, 0.72, 6.6, 0.42, trim);
      box(0, 12.6, z + face * 0.14, 34.4, 0.5, 0.7, trim);
      box(0, 13.35, z, 34.8, 0.7, 1.1, trim);
      // Canopy, pilasters and wayfinding.
      box(0, 5.02, z + face * 1.34, 34, 0.5, 3.54, 0xdcd8ce);
      box(0, 5.02, z + face * 3.13, 34.1, 0.62, 0.09, blue);
      box(0, 4.74, z + face * 3.13, 31.9, 0.09, 0.03, 0xffc674, true);
      for (let i = -6; i <= 6; i++) box(i * 2.5, 4.72, z + face * 1.62, 1.31, 0.09, 0.31, 0xffe4a3, true);
      for (const x of [-16.4, -11, -5.4, 5.4, 11, 16.4]) box(x, 2.4, z + face * 0.3, 0.55, 4.8, 0.7, trim);
      const lower = stationSign(
        face > 0 ? '1   •   ҚАЛАҒА ШЫҒУ    /    EXIT  ↑' : 'ТЕМІРЖОЛ ВОКЗАЛЫ   /   STATION',
        '#ffffff',
        '#17478c',
        8.1,
        0.84
      );
      lower.position.set(0, 4.05, z + face * 3.02);
      lower.rotation.y = face > 0 ? 0 : Math.PI;
      group.add(lower);
      // Shallow pediment with the station clock.
      const gable = new T.Shape([new T.Vector2(-17.6, 0), new T.Vector2(17.6, 0), new T.Vector2(0, 3)]);
      const wedge = new T.ExtrudeGeometry(gable, {
        depth: 0.7,
        bevelEnabled: false,
      });
      part(wedge, 0, 13.7, z - 0.35, stone);
      for (const [radius, offset, color] of [
        [1.18, 0.42, blue],
        [1.04, 0.5, 0xffffff],
      ])
        part(
          new T.CylinderGeometry(radius, radius, 0.12, 40).rotateX(Math.PI / 2),
          0,
          15,
          z + offset * face,
          color,
          color === 0xffffff
        );
      for (let i = 0; i < 12; i++) {
        const a = (i * Math.PI) / 6;
        part(
          new T.BoxGeometry(0.06, 0.16, 0.04).rotateZ(-a),
          Math.sin(a) * 0.86,
          15 + Math.cos(a) * 0.86,
          z + 0.58 * face,
          plinth
        );
      }
      part(
        new T.BoxGeometry(0.08, 0.82, 0.04).translate(0, 0.36, 0).rotateZ(2.76 * face),
        0,
        15,
        z + 0.6 * face,
        blue
      );
      part(
        new T.BoxGeometry(0.1, 0.56, 0.04).translate(0, 0.22, 0).rotateZ(-2.91 * face),
        0,
        15,
        z + 0.62 * face,
        blue
      );
      // Roof letters, read left to right from either side.
      for (const [text, at, width] of [
        ['TARAZ', -25.4, 9.4],
        ['VOKZALY', 25.4, 12.6],
      ] as const) {
        const sign = stationSign(text, '#2f6fd6', '', width, 2.3);
        sign.position.set(at * face, 9.95, z - face * 0.6);
        sign.rotation.y = lower.rotation.y;
        group.add(sign);
      }
    }
  }
  // Hall above the open passage, and its low roof.
  box(0, 9.3, -20, 10.2, 8.2, 12, stone);
  box(0, 5.12, -20, 10, 0.2, 12, trim);
  box(0, 13.9, -20, 34.4, 0.5, 12.6, 0x8c9294);
  part(roofPrism(34.4, 11.8, 2.9), 0, 13.7, -20, 0x7f878a);
  for (const z of [-15, -18, -21, -24]) box(0, 4.98, z, 6, 0.1, 0.24, 0xffdf9d, true);
  // Globe lamps on the square.
  for (const x of [-30, -15, 15, 30]) {
    part(new T.CylinderGeometry(0.09, 0.14, 4, 8), x, 2, -30.6, 0xe9ecec);
    for (const [ox, oy] of [
      [0, 4.35],
      [-0.6, 3.75],
      [0.6, 3.75],
    ])
      part(new T.SphereGeometry(0.29, 12, 8), x + ox, oy, -30.6, 0xfff6e0, true);
    box(x, 3.5, -30.6, 1.2, 0.07, 0.07, 0xe9ecec);
  }
  for (const [batch, material] of [
    [solid, new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 })],
    [lit, new T.MeshBasicMaterial({ vertexColors: true })],
    // Shared with the landmarks, so the halls light up with the rest of the city.
    [panes, finishMaterials().pane],
  ] as const) {
    const mesh = new T.Mesh(mergeGeometries(batch.map((g) => (g.index ? g.toNonIndexed() : g))), material);
    batch.forEach((g) => g.dispose());
    mesh.castShadow = batch !== lit;
    mesh.receiveShadow = batch !== lit;
    group.add(mesh);
  }
  return group;
}
