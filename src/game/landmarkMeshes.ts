import * as T from 'three';
import { GROUNDS, LANDMARKS, type Site } from './landmarks';
import { archShape, Mason, portalShape } from './masonry';

// Hand-built models of the real places. Shapes and colours were studied from
// photographs; every wall, sign and ornament here is drawn from scratch.

/** White ram's-horn scrolls on dark glass, the screen inside MART's great arch. */
function ornament(repeatX: number, repeatY: number, back = '#33414b', line = '#fffaf0') {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 256;
  const c = cv.getContext('2d')!;
  c.fillStyle = back;
  c.fillRect(0, 0, 256, 256);
  c.strokeStyle = line;
  c.lineWidth = 11;
  c.lineCap = 'round';
  for (const sx of [-1, 1])
    for (const sy of [-1, 1]) {
      c.save();
      c.translate(128, 128);
      c.scale(sx, sy);
      c.beginPath();
      c.moveTo(0, 122);
      c.bezierCurveTo(14, 84, 26, 58, 58, 52);
      c.bezierCurveTo(98, 46, 110, 92, 80, 98);
      c.bezierCurveTo(60, 100, 56, 80, 70, 76);
      c.stroke();
      c.beginPath();
      c.moveTo(122, 0);
      c.bezierCurveTo(92, 10, 60, 8, 44, 24);
      c.bezierCurveTo(30, 40, 48, 50, 52, 36);
      c.stroke();
      c.restore();
    }
  c.save();
  c.translate(128, 128);
  c.rotate(Math.PI / 4);
  c.strokeRect(-17, -17, 34, 34);
  c.restore();
  const map = new T.CanvasTexture(cv);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.repeat.set(repeatX, repeatY);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return new T.MeshBasicMaterial({ map, toneMapped: false });
}

function mart(k: Mason) {
  const cream = 0xe4d6bb,
    grey = 0x7c8286,
    base = 0x5b544d,
    brown = 0x5c3e2e,
    stud = 0x795543,
    glass = 0x2c4354;
  const front = 18.8,
    px = -18;
  // Cream wings. The middle bay is the walk-in atrium, so it only gets a skin and a roof.
  k.box(27.8, 0, 0, 49.4, 12, 37.6, cream);
  k.box(-45.8, 0, 0, 13.4, 12, 37.6, cream);
  k.box(px, 11.2, 0, 42.4, 0.8, 37.6, cream);
  k.box(px, 0, -18.95, 42.4, 12, 0.3, cream);
  for (const s of [-1, 1]) k.box(px + s * 14.7, 0, front + 0.12, 13.2, 12, 0.34, cream);
  k.box(0, 11.7, 0, 105.4, 1.1, 38.2, grey);
  k.box(0, 0, front + 0.3, 20.2, 1.1, 0.4, base);
  k.box(28, 0, front + 0.2, 49, 1.1, 0.5, base);
  k.box(-45.8, 0, front + 0.2, 13.4, 1.1, 0.5, base);
  // Arched windows with ornament screens, alternating with glazed bays.
  const screen = ornament(1.4, 2.6);
  for (let i = 0; i < 7; i++) {
    const x = 8 + i * 7;
    if (i % 2) {
      k.box(x, 1.4, front + 0.1, 5.6, 3.1, 0.3, glass, 'pane');
      k.box(x, 4.7, front + 0.16, 6.1, 0.2, 0.5, grey);
      k.box(x, 5.6, front + 0.1, 5.6, 4.6, 0.16, 0xd4c3a4);
    } else {
      k.slab(portalShape(5.4, 9.6, 3.9, 8.8), x, 1.1, front + 0.05, 0.34, brown);
      k.plane(screen, x, 5.1, front + 0.12, 3.9, 7.6);
      k.slab(archCorners(3.9, 8.8), x, 1.1, front + 0.13, 0.1, brown);
    }
  }
  for (const x of [-49, -42.5]) k.box(x, 1.4, front + 0.1, 5.2, 3.1, 0.3, glass, 'pane');
  for (const s of [-1, 1]) k.box(px + s * 14, 1.4, front + 0.24, 6.6, 3.1, 0.3, glass, 'pane');
  // Sides and rear: service doors and a row of vents, so no wall is blank.
  for (let i = 0; i < 9; i++) k.box(-46 + i * 11.4, 0, -19.12, 3.2, 3.2, 0.14, 0x737a7d);
  for (const s of [-1, 1])
    for (let i = 0; i < 4; i++) k.box(s * 52.56, 6.2, -13 + i * 8.6, 0.14, 2.6, 5.2, 0xd4c3a4);
  for (let i = 0; i < 6; i++) k.box(-38 + i * 15, 12.8, -4 + (i % 2) * 8, 4.2, 1.7, 3.2, 0x9aa1a5);
  // The portal tower.
  const face = front + 1.95;
  k.slab(portalShape(20.6, 22.6, 12.4, 17.6, 9.6), px, 0, front, 1.95, brown);
  for (const s of [-1, 1]) k.box(px + s * 8.25, 0, front - 0.9, 4, 22.6, 1.8, brown);
  k.box(px, 17.6, front - 0.9, 20.6, 5, 1.8, brown);
  k.box(px, 22.6, front + 0.1, 21.2, 0.5, 4.2, 0x4a3125);
  for (let gx = -9; gx <= 9; gx++)
    for (let gy = 0; gy < 21; gy++) {
      const x = gx * 1.08,
        y = 1 + gy;
      const inArch =
        Math.abs(x) < 7 &&
        (y < 10.6 || Math.abs(x) < 7.1 * Math.sqrt(Math.max(0, 1 - ((y - 10.2) / 8.6) ** 1.7)));
      if (inArch || (y > 18.4 && y < 21.4 && x > 0.6)) continue;
      k.box(px + x, y - 0.27, face + 0.05, 0.54, 0.54, 0.14, stud);
    }
  // Ivory lining, screen above the doors, glass either side.
  const lining = portalShape(13.2, 18.2, 11.6, 17.1, 9.4);
  k.slab(clip(lining, 13.2), px, 0, face - 0.18, 0.4, 0xf0e4c8);
  // Glass starts above the open doors.
  k.box(px, 4.4, front + 0.02, 12, 13, 0.05, 0x2a3942, 'glass');
  k.plane(ornament(4, 4.1), px, 10.7, front + 0.62, 11.8, 12);
  k.slab(archCorners(12.4, 17.6, 9.6), px, 0, front + 0.64, 0.16, brown);
  k.box(px, 4.3, front + 0.75, 11.8, 0.5, 0.5, 0xf0e4c8);
  for (const s of [-1, 1]) {
    k.box(px + s * 4.1, 0.1, front + 0.4, 3.9, 4.2, 0.2, glass, 'pane');
    k.box(px + s * 4.1, 0.1, front + 0.55, 0.12, 4.2, 0.12, 0xe9e4da);
  }
  k.letters('MART', px + 5.2, 20.2, face + 0.24, 2.3, '#e61f52');
  // Shop boards on the grey fascia.
  const shops = ['ATLAS', 'NOMAD', 'STEP', 'QALA', 'JIBEK', 'PIXEL', 'VOLT'];
  shops.forEach((name, i) => k.letters(name, 8 + i * 7, 12.22, 19.16, 0.72, i % 2 ? '#ffd9df' : '#ffffff'));
  // Clock tower on the forecourt.
  k.box(-44, 0, 27, 2.2, 14.4, 2.2, 0xf4efe4);
  for (let i = 0; i < 5; i++) k.box(-44, 1.6 + i * 2.1, 27, 2.34, 0.16, 2.34, 0xc9c2b2);
  k.box(-44, 11.2, 27, 2.7, 2.7, 2.7, 0x3d4850);
  k.box(-44, 14.4, 27, 2.9, 0.4, 2.9, 0x3d4850);
  for (let i = 0; i < 4; i++)
    k.at(-44, 12.55, 27, (i * Math.PI) / 2, () => {
      k.add(
        new T.CylinderGeometry(1.1, 1.1, 0.1, 24).rotateX(Math.PI / 2).translate(0, 0, 1.4),
        0xfff8e6,
        'pane'
      );
      k.box(0, 0, 1.47, 0.1, 0.8, 0.05, 0x20262b);
      k.box(0.25, -0.05, 1.47, 0.55, 0.1, 0.05, 0x20262b);
    });
}
/** Fills the two corners above a pointed arch, to crop a square screen to its curve. */
function archCorners(w: number, h: number, spring = h * 0.58) {
  const s = new T.Shape();
  const top = h + 0.3;
  s.moveTo(-w / 2 - 0.3, spring);
  s.lineTo(-w / 2, spring);
  s.quadraticCurveTo(-w / 2, spring + (h - spring) * 0.74, 0, h);
  s.quadraticCurveTo(w / 2, spring + (h - spring) * 0.74, w / 2, spring);
  s.lineTo(w / 2 + 0.3, spring);
  s.lineTo(w / 2 + 0.3, top);
  s.lineTo(-w / 2 - 0.3, top);
  s.closePath();
  return s;
}
// The lining is a band, not a slab: keep the arch and trim the outer rectangle to a second arch.
function clip(inner: T.Shape, w: number) {
  const s = archShape(w, 18.1, 9.9);
  const hole = new T.Path();
  hole.setFromPoints(archShape(11.7, 17, 9.4).getPoints(14).reverse());
  s.holes.push(hole);
  return inner ? s : inner;
}

function dostyk(k: Mason) {
  const R = 18.9,
    top = 15.2,
    eye = 4.6;
  const cream = 0xece1c4,
    gold = 0xe0cd9f,
    white = 0xfbfaf4;
  const N = 8,
    half = Math.PI / N;
  // Rim: down at the eight points, lifted into a parabola between them.
  // The point above the entrance stays open, held up by the entrance shell.
  const rim = (i: number, t: number) => {
    const a = (i * 2 + 1 + t) * half;
    let y = 0.25 + 7.6 * (1 - t * t);
    if ((i === 0 && t < 0) || (i === N - 1 && t > 0)) y = Math.max(y, 5.4);
    const r = R * (0.83 + 0.17 * t * t);
    return new T.Vector3(r * Math.sin(a), y, r * Math.cos(a));
  };
  const shell = (i: number, t: number, s: number) => {
    const e = rim(i, t),
      a = (i * 2 + 1 + t) * half;
    const r = Math.hypot(e.x, e.z) * (1 - s) + eye * s;
    const rise = Math.sin((s * Math.PI) / 2);
    const y = e.y + (top - e.y) * Math.pow(rise, 0.86) + 0.75 * (1 - t * t) * Math.sin(Math.PI * s);
    return new T.Vector3(r * Math.sin(a), y, r * Math.cos(a));
  };
  const steps = 16,
    rows = 9;
  for (let i = 0; i < N; i++) {
    for (let v = 0; v < rows; v++) {
      const pts: number[] = [];
      for (let u = 0; u < steps; u++) {
        const [a, b, c, d] = [
          shell(i, (2 * u) / steps - 1, v / rows),
          shell(i, (2 * (u + 1)) / steps - 1, v / rows),
          shell(i, (2 * (u + 1)) / steps - 1, (v + 1) / rows),
          shell(i, (2 * u) / steps - 1, (v + 1) / rows),
        ];
        for (const p of [a, b, c, a, c, d]) pts.push(p.x, p.y, p.z);
      }
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(pts, 3));
      g.computeVertexNormals();
      k.add(g, v % 2 ? cream : gold, 'gloss');
    }
    const edge = new T.CatmullRomCurve3(Array.from({ length: 13 }, (_, u) => rim(i, u / 6 - 1)));
    k.add(new T.TubeGeometry(edge, 24, 0.42, 7), white);
    const rib = new T.CatmullRomCurve3(Array.from({ length: 9 }, (_, v) => shell(i, 1, v / 8)));
    k.add(new T.TubeGeometry(rib, 14, 0.3, 6), white);
    if (i < N - 1) {
      const a = (i + 1) * 2 * half;
      k.at(18.6 * Math.sin(a), 0, 18.6 * Math.cos(a), a, () => k.box(0, 0, 0, 1.5, 1.1, 1.5, 0xc9c4b8));
    }
  }
  // Green glass crown.
  k.tube(0, top - 0.2, 0, eye + 0.1, eye + 0.1, 0.5, white, 'stone', 32);
  k.lathe(
    0,
    top + 0.2,
    0,
    [
      [eye, 0],
      [eye * 0.7, 1.5],
      [0, 2.7],
    ],
    0x2f9a86,
    'glass',
    8
  );
  // Dark curtain wall around the hall, open at the doors.
  for (let side = 0; side < 4; side++)
    k.at(0, 0, 0, (side * Math.PI) / 2, () => {
      const wall = (x: number, w: number) => {
        k.box(x, 0, 11.1, w, 6.9, 0.16, 0x1d3140, 'glass');
        k.box(x, 1.2, 11.16, w, 1.9, 0.12, 0x31495a, 'pane');
        for (let i = 0; i <= Math.round(w / 1.8); i++)
          k.box(x - w / 2 + i * (w / Math.round(w / 1.8)), 0, 11.24, 0.1, 6.9, 0.14, 0xb9c4c9);
        for (const y of [3.4, 5.6]) k.box(x, y, 11.24, w, 0.1, 0.14, 0xb9c4c9);
      };
      if (side) return wall(0, 22.4);
      wall(-6.7, 9);
      wall(6.7, 9);
      k.box(0, 4.2, 11.1, 4.6, 2.7, 0.16, 0x1d3140, 'glass');
    });
  k.box(0, 6.95, 0, 22.6, 0.3, 22.6, 0xd9d4c8);
  // The separate curved shell over the entrance.
  for (const s of [-1, 1]) k.box(s * 3.7, 0, 18.9, 0.8, 4.4, 1.5, white);
  const hood = archShape(9.2, 7.9, 3);
  const mouth = new T.Path();
  mouth.setFromPoints(archShape(6.6, 5.4, 2.6).getPoints(14).reverse());
  hood.holes.push(mouth);
  k.slab(hood, 0, 0, 17.4, 2.2, white);
  k.letters('ДОСТЫҚ ҮЙІ', 0, 5.98, 19.68, 0.52, '#1f6a5f');
  // Lawn wedges and pale paving.
  k.add(new T.CircleGeometry(20.4, 48).rotateX(-Math.PI / 2).translate(0, 0.012, 0), 0xb9b2a5);
  for (let i = 0; i < N; i++) {
    if (i === 0 || i === N - 1) continue;
    k.add(
      new T.RingGeometry(12.6, 17.2, 10, 1, (i * 2 + 1) * half - 0.25 - Math.PI / 2, 0.5)
        .rotateX(-Math.PI / 2)
        .translate(0, 0.022, 0),
      0x5d9249
    );
  }
}

const TAN = 0xc49a6c,
  DARK_TAN = 0xa67c50,
  TURQ = 0x2aa7a0;
/** The tall flat portal with a deep pointed niche shared by the old mausoleums. */
function karakhan(k: Mason) {
  const w = 9.4;
  k.box(0, 0, -0.7, w, 7, 8, TAN, 'brick');
  k.slab(portalShape(w, 9, 4.6, 6.9), 0, 0, 3.1, 1.6, TAN, 'brick');
  k.box(0, 9, 3.9, w + 0.3, 0.35, 1.9, DARK_TAN, 'brick');
  k.slab(archShape(4.5, 6.8), 0, 0, 3.3, 0.12, 0xe0bf92, 'brick');
  k.box(0, 0, 3.46, 1.5, 2.5, 0.16, 0x9c2c20);
  k.slab(archShape(1.5, 1), 0, 2.6, 3.42, 0.08, 0x3b2a20);
  k.box(0, 4.1, 3.46, 1.9, 0.9, 0.1, TURQ);
  // Recessed panels stepping up either side.
  for (const s of [-1, 1])
    for (let i = 0; i < 3; i++) {
      k.box(s * 3.55, 0.9 + i * 2.6, 4.72, 1.2, 1.9, 0.08, DARK_TAN, 'brick');
      k.box(s * 3.55, 1.15 + i * 2.6, 4.78, 0.7, 1.4, 0.06, TAN, 'brick');
    }
  for (const s of [-1, 1]) {
    k.tube(s * 4.2, 6.9, -4, 0.62, 0.55, 2.2, TAN, 'brick');
    k.dome(s * 4.2, 9.1, -4, 0.68, 0.85, DARK_TAN, 0, 'brick');
    k.at(s * 4.7, 0, -0.7, (s * Math.PI) / 2, () => {
      k.slab(archShape(3.2, 4.8), 0, 0.3, -0.02, 0.1, DARK_TAN, 'brick');
      k.slab(archShape(1, 2), 0, 1.6, 0.06, 0.08, 0x2d241d);
    });
  }
  k.dome(0, 7, -0.7, 3.1, 1.5, 0xb58b5e, 0, 'brick');
  k.crescent(0, 8.4, -0.7, 1);
}
function dauitbek(k: Mason) {
  k.box(0, 0, -0.5, 6.4, 4.4, 5.6, TAN, 'brick');
  k.slab(portalShape(6.6, 6, 3, 4.6), 0, 0, 2.1, 1.2, TAN, 'brick');
  k.slab(archShape(2.9, 4.5), 0, 0, 2.3, 0.12, 0xe0bf92, 'brick');
  k.box(0, 0, 2.46, 1.2, 2.2, 0.14, 0x5a3a24);
  k.box(0, 6, 2.7, 6.8, 0.3, 1.5, DARK_TAN, 'brick');
  k.tube(0, 4.4, -0.7, 2.4, 2.3, 0.9, DARK_TAN, 'brick', 8);
  k.dome(0, 5.3, -0.7, 2.35, 2.3, TAN, 0, 'brick');
  k.crescent(0, 7.5, -0.7, 0.8);
}

function stadium(k: Mason) {
  const yellow = 0xeec31f,
    red = 0xc92a34,
    blue = 0x2742a0,
    aisle = 0x4fb0c8,
    wall = 0xd8c391;
  // Tiered stand facing the pitch along local -Z.
  const stand = (
    x: number,
    z: number,
    len: number,
    depth: number,
    rows: number,
    yaw: number,
    seats: number[]
  ) =>
    k.at(x, 0, z, yaw, () => {
      const bay = len / seats.length;
      for (let r = 0; r < rows; r++) {
        const d = depth / rows,
          h = 1 + r * 0.72;
        k.box(0, 0, -depth / 2 + (r + 0.5) * d, len, h, d, 0x9d9b94);
        seats.forEach((c, i) => {
          k.box(-len / 2 + (i + 0.5) * bay, h, -depth / 2 + (r + 0.62) * d, bay - 0.9, 0.42, d * 0.5, c);
          k.box(-len / 2 + i * bay, h, -depth / 2 + (r + 0.5) * d, 0.7, 0.05, d, aisle);
        });
      }
      k.box(0, 0, depth / 2, len, 1 + rows * 0.72 + 0.7, 0.3, wall);
      k.box(0, 0, -depth / 2 - 0.1, len, 1.1, 0.12, 0xb9c2c6);
    });
  const west = [yellow, yellow, yellow, red, blue, blue, red, yellow, yellow, yellow];
  stand(-29.6, 0, 74, 7, 7, -Math.PI / 2, west);
  stand(29.6, 0, 74, 7, 5, Math.PI / 2, [yellow, red, red, blue, blue, blue, red, red, yellow]);
  stand(0, -48.6, 38, 6.6, 5, Math.PI, [red, red, blue, red, red]);
  stand(-12.3, 48.6, 13.4, 6.6, 5, 0, [red, yellow]);
  stand(12.3, 48.6, 13.4, 6.6, 5, 0, [yellow, red]);
  stand(24.3, 42.9, 16, 6.4, 5, 0.742, [yellow, yellow]);
  stand(-24.3, 42.9, 16, 6.4, 5, -0.742, [yellow, yellow]);
  stand(24.3, -42.9, 16, 6.4, 5, Math.PI - 0.742, [blue, yellow]);
  stand(-24.3, -42.9, 16, 6.4, 5, Math.PI + 0.742, [yellow, blue]);
  // West roof in three stepped sections over the commentary box.
  k.at(-29.6, 0, 0, -Math.PI / 2, () => {
    k.box(0, 5.2, 1.8, 14, 3.4, 3, wall);
    for (const x of [-5, -2.6, 2.6, 5]) k.box(x, 6.2, 0.26, 1.7, 1.3, 0.12, 0x2e3a42, 'pane');
    k.box(0, 5.2, 0.24, 2.4, 2.4, 0.12, 0x6d4a34);
    for (const [x, w, y] of [
      [-23.5, 25, 9],
      [0, 22, 9.9],
      [23.5, 25, 9],
    ]) {
      k.add(new T.BoxGeometry(w, 0.3, 9.4).rotateX(0.09).translate(x, y, -0.6), 0xaeb6b5);
      k.box(x, y - 0.5, -5.2, w, 1.5, 0.2, 0xe8ebe6);
      for (const o of [-1, 1]) k.box(x + o * (w / 2 - 1), 0, 3.3, 0.4, y, 0.4, 0x9aa3a6);
    }
  });
  // Red track, grey ends, green pitch and its markings.
  const field = (w: number, l: number, cut: number, y: number, c: number) => {
    const s = new T.Shape();
    const [a, b] = [w / 2, l / 2];
    s.moveTo(-a, -b + cut);
    s.quadraticCurveTo(-a, -b, 0, -b);
    s.quadraticCurveTo(a, -b, a, -b + cut);
    s.lineTo(a, b - cut);
    s.quadraticCurveTo(a, b, 0, b);
    s.quadraticCurveTo(-a, b, -a, b - cut);
    k.add(new T.ShapeGeometry(s, 14).rotateX(-Math.PI / 2).translate(0, y, 0), c);
  };
  field(51.6, 90, 22, 0.012, 0x9c4238);
  field(41, 78, 19, 0.02, 0x8a7a70);
  k.add(new T.PlaneGeometry(35.6, 56).rotateX(-Math.PI / 2).translate(0, 0.028, 0), 0x4f8f35);
  for (let i = 0; i < 8; i += 2)
    k.add(new T.PlaneGeometry(35.6, 7).rotateX(-Math.PI / 2).translate(0, 0.033, -24.5 + i * 7), 0x5a9b3d);
  const line = (x: number, z: number, w: number, d: number) =>
    k.add(new T.PlaneGeometry(w, d).rotateX(-Math.PI / 2).translate(x, 0.042, z), 0xf4f6ef);
  for (const s of [-1, 1]) {
    line(s * 17, 0, 0.16, 52.5);
    line(0, s * 26.2, 34, 0.16);
    line(0, s * 18, 20, 0.14);
    for (const q of [-1, 1]) line(q * 10, s * 22.1, 0.14, 8.2);
    // Goals
    for (const q of [-1, 1]) k.tube(q * 1.85, 0, s * 26.2, 0.07, 0.07, 2.4, 0xffffff, 'stone', 6);
    k.box(0, 2.4, s * 26.2, 3.8, 0.12, 0.12, 0xffffff);
  }
  line(0, 0, 34, 0.16);
  k.add(new T.RingGeometry(4.5, 4.66, 40).rotateX(-Math.PI / 2).translate(0, 0.042, 0), 0xf4f6ef);
  // The four floodlight masts seen from all over the centre.
  for (const x of [-35, 35])
    for (const z of [-41, 41])
      k.at(x, 0, z, Math.atan2(-x, -z), () => {
        k.tube(0, 0, 0, 0.5, 0.26, 22, 0xa9b2b6, 'gloss', 8);
        k.box(0, 20.6, 0.25, 3.6, 3.6, 0.3, 0x67737a);
        for (let i = 0; i < 20; i++)
          k.box(
            -1.35 + (i % 5) * 0.68,
            20.9 + Math.floor(i / 5) * 0.82,
            0.46,
            0.5,
            0.56,
            0.16,
            0xfff7dc,
            'pane'
          );
      });
  // South gate.
  for (const s of [-1, 1]) k.box(s * 5, 0, 51.4, 1, 6.2, 1, wall);
  k.box(0, 6.2, 51.4, 12, 1.9, 1.1, 0x23479a);
  k.letters('ОРТАЛЫҚ СТАДИОН', 0, 7.15, 52, 0.95, '#ffffff');
}

function theatre(k: Mason) {
  const grey = 0xc9ccca,
    front = 13.45;
  k.box(0, 0, -1.6, 35.3, 10.4, 23.7, 0xbfc2bf);
  k.box(0, 10.4, -5.4, 20, 7.4, 13, 0xe3b9b3);
  k.box(0, 17.8, -5.4, 20.6, 0.5, 13.6, 0xcfa39d);
  // Pale frame around one great blue window.
  k.box(-16.4, 0, 11.8, 2.5, 13, 3.3, grey);
  k.box(16.4, 0, 11.8, 2.5, 13, 3.3, grey);
  k.box(0, 10.6, 11.8, 35.3, 2.4, 3.3, grey);
  k.box(0, 0, 10.6, 30.4, 10.6, 0.4, 0x2e6f9c, 'glass');
  k.box(0, 4.6, 10.84, 30.4, 5.4, 0.1, 0x3b7fae, 'pane');
  for (let i = 0; i <= 14; i++) k.box(-15.2 + i * 2.17, 0, 11, 0.16, 10.6, 0.3, 0xdfe6e8);
  for (let i = 1; i < 6; i++) k.box(0, i * 1.9, 11, 30.4, 0.14, 0.28, 0xdfe6e8);
  for (let i = -2; i <= 2; i++) k.box(i * 2.5, 0.05, 11.24, 2, 3, 0.16, 0x16344a, 'glass');
  k.box(0, 3.6, 12, 14.5, 0.35, 3, grey);
  for (let i = 0; i < 3; i++) k.box(0, 0, front + 0.6 - i * 0.6, 32, 0.12 + i * 0.12, 0.6, 0xb8b3a9);
  k.letters('ТЕАТР', 4.6, 11.8, front + 0.08, 1.9, '#ffcb1f');
  // Comedy and tragedy
  for (const [x, up] of [
    [-6.4, 1],
    [-4.4, -1],
  ]) {
    k.add(
      new T.CylinderGeometry(0.98, 0.74, 0.18, 22).rotateX(Math.PI / 2).translate(x, 11.8, front + 0.1),
      0xffcb1f
    );
    for (const s of [-1, 1]) k.box(x + s * 0.34, 11.98, front + 0.22, 0.32, 0.15, 0.05, 0x4b4335);
    k.add(
      new T.TorusGeometry(0.4, 0.075, 6, 12, Math.PI)
        .rotateZ(up > 0 ? Math.PI : 0)
        .translate(x, up > 0 ? 11.66 : 11.2, front + 0.22),
      0x4b4335
    );
  }
  for (const s of [-1, 1])
    for (let i = 0; i < 6; i++) k.box(s * 17.7, 2.5, -11.6 + i * 3.8, 0.12, 5.2, 1.3, 0x35526a, 'pane');
}

/** Row of tall windows between flat columns, on a wall facing +Z. */
function bays(k: Mason, x0: number, n: number, step: number, z: number, white: number) {
  for (let i = 0; i < n; i++) {
    const x = x0 + i * step;
    for (const [y, h] of [
      [1, 2.3],
      [4.5, 2.3],
      [8, 2.2],
    ]) {
      k.box(x, y, z, 1.35, h, 0.12, 0x2d4353, 'pane');
      k.box(x, y - 0.2, z + 0.06, 1.75, 0.18, 0.24, white);
      k.box(x, y + h, z + 0.05, 1.7, 0.16, 0.18, white);
      k.box(x, y, z + 0.08, 0.09, h, 0.05, white);
    }
  }
  for (let i = 0; i <= n; i++) {
    const x = x0 + (i - 0.5) * step;
    k.box(x, 3.9, z + 0.02, 0.5, 6.9, 0.26, white);
    k.box(x, 10.5, z + 0.05, 0.86, 0.5, 0.42, white);
    k.box(x, 3.6, z + 0.05, 0.8, 0.3, 0.36, white);
  }
}
function akimat(k: Mason) {
  const peach = 0xe8c39c,
    white = 0xfaf4e8,
    stone = 0xbfa98d;
  k.box(0, 0, 0, 62, 11.2, 10, peach);
  k.box(0, 0, 0.02, 62.3, 0.8, 10.3, stone);
  k.box(0, 3.3, 0, 62.3, 0.3, 10.3, white);
  k.box(0, 11.1, 0, 62.8, 0.7, 10.8, white);
  k.add(hip(62.4, 10.4, 1.7).translate(0, 11.8, 0), 0x7e5349);
  bays(k, -28.4, 8, 2.55, 5.03, white);
  bays(k, 10.55, 8, 2.55, 5.03, white);
  k.at(0, 0, 0, Math.PI, () => bays(k, -29.4, 24, 2.55, 5.03, white));
  // Five-bay centre with arched top windows, pediment and flagpole.
  k.box(0, 0, 5.4, 18.4, 12.4, 3, peach);
  k.box(0, 0, 5.5, 18.6, 0.8, 3.1, stone);
  const front = 6.92;
  for (let i = -2; i <= 2; i++) {
    const x = i * 3.4;
    k.window(x, 8, front, 1.6, 3, white, 0x2d4353);
    k.box(x, 4.7, front, 1.6, 2.3, 0.12, 0x2d4353, 'pane');
    k.box(x, 7, front, 2, 0.2, 0.3, white);
    if (Math.abs(i) < 2) {
      k.box(x, 0.3, front, 1.9, 3, 0.18, 0x6f3f24);
      k.box(x, 0.3, front + 0.05, 0.08, 3, 0.2, 0x3e2214);
    } else k.box(x, 1.2, front, 1.6, 2, 0.12, 0x2d4353, 'pane');
  }
  for (let i = -3; i < 3; i++) {
    const x = (i + 0.5) * 3.4;
    k.tube(x, 3.9, front + 0.3, 0.34, 0.29, 7.4, white, 'stone', 12);
    k.box(x, 11.2, front + 0.3, 0.95, 0.6, 0.8, white);
    k.box(x, 3.5, front + 0.3, 0.9, 0.4, 0.8, white);
  }
  k.box(0, 11.8, 5.6, 19.2, 0.7, 3.9, white);
  const gable = new T.Shape([new T.Vector2(-9.7, 0), new T.Vector2(9.7, 0), new T.Vector2(0, 3.3)]);
  k.slab(gable, 0, 12.5, 4, 3.3, white);
  const inner = new T.Shape([new T.Vector2(-7.6, 0), new T.Vector2(7.6, 0), new T.Vector2(0, 2.6)]);
  k.slab(inner, 0, 12.8, 7.3, 0.05, peach);
  k.add(
    new T.CylinderGeometry(0.85, 0.85, 0.12, 24).rotateX(Math.PI / 2).translate(0, 13.75, 7.42),
    0x1e9dbd,
    'gloss'
  );
  k.add(new T.TorusGeometry(0.85, 0.12, 6, 24).translate(0, 13.75, 7.44), 0xe0b13f, 'gloss');
  k.box(0, 15, 4.6, 1.5, 1.6, 1.5, white);
  k.lathe(
    0,
    16.6,
    4.6,
    [
      [1.1, 0],
      [0.5, 1],
      [0.08, 2.6],
    ],
    0x7e5349,
    'stone',
    8
  );
  k.tube(0, 19, 4.6, 0.06, 0.05, 4.6, 0xdadfe0, 'gloss', 6);
  k.box(1.35, 21.9, 4.6, 2.6, 1.5, 0.05, 0x00abc2);
  k.add(
    new T.CylinderGeometry(0.36, 0.36, 0.09, 16).rotateX(Math.PI / 2).translate(1.35, 22.65, 4.6),
    0xffd23c
  );
  for (let i = 0; i < 3; i++) k.box(0, 0, 8.6 - i * 0.5, 14, 0.1 + i * 0.1, 0.5, 0xc4bcae);
}
function hip(w: number, d: number, h: number) {
  const g = new T.BoxGeometry(w, h, d).translate(0, h / 2, 0).toNonIndexed(),
    p = g.attributes.position;
  for (let i = 0; i < p.count; i++)
    if (p.getY(i) > h / 2) p.setXYZ(i, p.getX(i) * (1 - (d * 0.8) / w), h, p.getZ(i) * 0.08);
  g.computeVertexNormals();
  return g;
}

function rider(k: Mason) {
  const granite = 0x7d4338,
    bronze = 0x4a4136;
  k.box(0, 0, 0, 9.8, 0.24, 9.2, 0xb9aea0);
  k.box(0, 0.24, 0, 8, 0.24, 7.6, 0xa89c8d);
  k.box(0, 0.48, 0, 5.4, 1, 6.2, granite);
  k.box(0, 1.4, 0, 3.4, 6.1, 4.8, granite);
  k.box(0, 7.5, 0, 4, 0.5, 5.4, 0x613027);
  k.box(0, 3.3, 2.44, 2.5, 1.7, 0.1, 0xd2b06a, 'gloss');
  k.letters('БӘЙДІБЕК БАТЫР', 0, 4.15, 2.52, 0.24, '#3b2620');
  const y = 8;
  const blob = (x: number, by: number, z: number, a: number, b: number, c: number, tilt = 0) =>
    k.add(
      new T.SphereGeometry(1, 14, 10)
        .scale(a, b, c)
        .rotateX(tilt)
        .translate(x, y + by, z),
      bronze,
      'gloss'
    );
  const limb = (a: [number, number, number], b: [number, number, number], r0: number, r1: number) => {
    const p = new T.Vector3(...a),
      q = new T.Vector3(...b),
      dir = q.clone().sub(p);
    k.add(
      new T.CylinderGeometry(r1, r0, dir.length(), 9)
        .applyQuaternion(
          new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), dir.clone().normalize())
        )
        .translate((p.x + q.x) / 2, y + (p.y + q.y) / 2, (p.z + q.z) / 2),
      bronze,
      'gloss'
    );
  };
  // Horse at a walk, near foreleg raised.
  blob(0, 2.05, -0.1, 0.62, 0.72, 1.55);
  blob(0, 2.15, 1.05, 0.56, 0.72, 0.62);
  limb([0, 2.25, 1.15], [0, 3.5, 2.05], 0.46, 0.24);
  blob(0, 3.48, 2.42, 0.2, 0.23, 0.62, 0.72);
  for (let i = 0; i < 5; i++) blob(0, 2.75 + i * 0.22, 1.12 + i * 0.17, 0.07, 0.24, 0.16, -0.6);
  for (const s of [-1, 1]) limb([s * 0.12, 3.8, 2.1], [s * 0.15, 4.12, 2.06], 0.08, 0.02);
  limb([0.34, 1.7, 1.1], [0.34, 1.35, 1.95], 0.23, 0.14);
  limb([0.34, 1.35, 1.95], [0.34, 0.7, 1.75], 0.14, 0.11);
  limb([-0.34, 1.7, 1.05], [-0.34, 0, 1.15], 0.23, 0.12);
  for (const s of [-1, 1]) {
    limb([s * 0.36, 1.9, -1.2], [s * 0.38, 0.95, -1.55 + s * 0.2], 0.33, 0.16);
    limb([s * 0.38, 0.95, -1.55 + s * 0.2], [s * 0.38, 0, -1.35 + s * 0.35], 0.16, 0.12);
  }
  limb([0, 2.4, -1.55], [0, 0.95, -2.05], 0.19, 0.07);
  // Rider with helmet, cloak and lance.
  limb([0, 2.6, 0], [0, 4, 0.05], 0.46, 0.4);
  blob(0, 4.42, 0.08, 0.27, 0.34, 0.29);
  k.lathe(
    0,
    y + 4.5,
    0.08,
    [
      [0.35, 0],
      [0.31, 0.2],
      [0, 0.72],
    ],
    bronze,
    'gloss',
    12
  );
  for (const s of [-1, 1]) {
    limb([s * 0.4, 2.7, 0.2], [s * 0.72, 1.75, 0.65], 0.24, 0.17);
    limb([s * 0.72, 1.75, 0.65], [s * 0.7, 1, 0.4], 0.17, 0.12);
  }
  limb([0.42, 3.8, 0], [0.8, 3.1, 0.7], 0.17, 0.12);
  limb([-0.42, 3.8, 0], [-0.5, 3, 0.95], 0.17, 0.12);
  limb([0.82, 1.2, 0.6], [0.82, 6, 0.85], 0.05, 0.03);
  k.add(new T.BoxGeometry(0.95, 1.7, 0.14).rotateX(0.42).translate(0, y + 3.1, -0.62), bronze, 'gloss');
}

const BLUE = 0x2c4fae;
function minaret(k: Mason, x: number, z: number) {
  const white = 0xeef0f2,
    band = 0x6d87bd;
  k.tube(x, 0, z, 1.95, 1.8, 7.4, white, 'stone', 8);
  k.tube(x, 7.4, z, 2.2, 2.2, 0.7, band, 'stone', 8);
  k.tube(x, 8.1, z, 1.7, 1.45, 9.4, white, 'stone', 8);
  for (let i = 0; i < 8; i++)
    k.at(x, 9.4, z, (i * Math.PI) / 4 + Math.PI / 8, () => {
      const s = new T.Shape();
      s.moveTo(0, 0);
      s.lineTo(0.34, 0.9);
      s.lineTo(0.34, 2.9);
      s.lineTo(0.12, 3.4);
      s.lineTo(0.34, 3.9);
      s.lineTo(0.34, 5.9);
      s.lineTo(0, 6.8);
      s.lineTo(-0.34, 5.9);
      s.lineTo(-0.34, 3.9);
      s.lineTo(-0.12, 3.4);
      s.lineTo(-0.34, 2.9);
      s.lineTo(-0.34, 0.9);
      k.add(
        new T.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: false }).rotateX(-0.025).translate(0, 0, 1.53),
        BLUE
      );
    });
  k.tube(x, 17.5, z, 1.5, 2.1, 0.6, band, 'stone', 8);
  k.tube(x, 18.1, z, 2.1, 2.1, 0.25, white, 'stone', 8);
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    k.tube(x + 1.2 * Math.sin(a), 18.3, z + 1.2 * Math.cos(a), 0.16, 0.16, 2.8, white, 'stone', 6);
  }
  k.tube(x, 21.1, z, 1.45, 1.6, 0.8, white, 'stone', 16);
  k.dome(x, 21.9, z, 1.6, 2, BLUE, 14);
  k.crescent(x, 23.8, z, 1.1);
}
function hibatulla(k: Mason) {
  const white = 0xe9ebec,
    band = 0x6d87bd;
  k.box(0, 0, -1.4, 17.6, 7.6, 17, white);
  k.box(0, 7.3, -1.4, 18, 0.5, 17.4, band);
  for (const s of [-1, 1])
    k.at(s * 8.8, 0, -1.4, (s * Math.PI) / 2, () => {
      for (let i = -2; i <= 2; i++) k.window(i * 3.1, 1.4, 0, 1.3, 4.4, 0xd8dee6);
    });
  k.at(0, 0, -9.9, Math.PI, () => {
    for (let i = -2; i <= 2; i++) k.window(i * 3.2, 1.4, 0, 1.3, 4.4, 0xd8dee6);
  });
  // Great dome on a low drum.
  k.tube(0, 7.8, -2.6, 6.6, 6.5, 1.5, white, 'stone', 32);
  for (let i = 0; i < 12; i++)
    k.at(0, 8.1, -2.6, (i * Math.PI) / 6, () =>
      k.slab(archShape(0.7, 0.95), 0, 0, 6.5, 0.1, 0x2b4152, 'pane')
    );
  k.dome(0, 9.3, -2.6, 6.4, 5.4, BLUE, 28);
  k.crescent(0, 14.6, -2.6, 1.7);
  // Entrance block with a deep tiled niche.
  k.slab(portalShape(8.6, 10.6, 3.9, 6), 0, 0, 6.6, 3.1, white);
  k.box(0, 0, 7.05, 8.4, 10.5, 0.3, 0xcdd6e0);
  k.box(0, 10.6, 8.2, 9, 0.55, 3.5, band);
  k.slab(portalShape(5.5, 7.9, 3.9, 6), 0, 0, 9.7, 0.14, 0x8fb3c4);
  k.slab(portalShape(6.1, 8.3, 5.5, 7.95, 7.9), 0, 0, 9.68, 0.12, 0xc99a78);
  k.box(0, 7, 9.85, 4.9, 0.7, 0.08, 0x1d7f92);
  k.box(0, 0, 7.26, 1.5, 2.5, 0.12, 0x8a4a22);
  for (const s of [-1, 1]) k.box(s * 1.25, 0.6, 7.26, 0.7, 2, 0.1, 0x2b4152, 'pane');
  k.slab(archShape(3.2, 2.6, 1.2), 0, 3, 7.22, 0.08, 0x2b4152, 'pane');
  for (const s of [-1, 1]) {
    k.tube(s * 5.4, 0, 8.3, 1.35, 1.35, 9.8, white, 'stone', 16);
    k.tube(s * 5.4, 9.2, 8.3, 1.45, 1.45, 0.5, band, 'stone', 16);
    k.box(s * 5.4, 2, 9.66, 0.6, 5, 0.06, 0x2b4152, 'pane');
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      k.tube(s * 5.4 + 0.75 * Math.sin(a), 9.8, 8.3 + 0.75 * Math.cos(a), 0.1, 0.1, 1.4, white, 'stone', 5);
    }
    k.tube(s * 5.4, 11.2, 8.3, 0.95, 1, 0.3, white);
    k.dome(s * 5.4, 11.5, 8.3, 1, 1.25, BLUE, 12);
    k.crescent(s * 5.4, 12.7, 8.3, 0.6);
    minaret(k, s * 12.6, 8);
    k.box(s * 8.9, 0, 6, 5, 3.2, 1.6, white);
    k.box(s * 8.9, 3.1, 6, 5, 0.3, 1.9, band);
  }
  k.letters('Һибатулла Тарази мешіті', 0, 9.5, 9.76, 0.62, '#24409c');
  for (let i = 0; i < 4; i++) k.box(0, 0, 11.6 - i * 0.5, 5.6 - i * 0.2, 0.07 + i * 0.07, 0.5, 0xb5b2ac);
}

function brickMosque(k: Mason) {
  // Tan brick, flat cornice and one large ribbed turquoise dome.
  k.box(0, 0, 0, 12, 6.2, 12.6, TAN, 'brick');
  k.box(0, 6.2, 0, 12.6, 0.5, 13.2, DARK_TAN, 'brick');
  k.box(0, 0, 0, 12.2, 0.7, 12.8, 0x8d877d);
  k.tube(0, 6.7, 0, 4.3, 4.2, 1.9, TAN, 'brick', 24);
  for (let i = 0; i < 12; i++)
    k.at(0, 7, 0, (i * Math.PI) / 6, () => k.slab(archShape(0.8, 1.3), 0, 0, 4.2, 0.1, 0x263a45, 'pane'));
  k.tube(0, 8.6, 0, 4.5, 4.5, 0.3, 0xe5d6b7, 'stone', 32);
  k.dome(0, 8.9, 0, 4.4, 4.7, TURQ, 24);
  k.crescent(0, 13.5, 0, 1.5);
  for (let side = 1; side < 4; side++)
    k.at(0, 0, 0, (side * Math.PI) / 2, () => {
      for (const x of [-3.7, 0, 3.7]) k.window(x, 1.4, side === 2 ? 6.3 : 6, 1.3, 3.5, 0xe5d6b7);
    });
  k.slab(portalShape(5.4, 7.6, 2.8, 4.9), 0, 0, 6.1, 1, TAN, 'brick');
  k.box(0, 7.6, 6.6, 5.8, 0.3, 1.4, DARK_TAN, 'brick');
  k.slab(archShape(2.7, 4.8), 0, 0, 6.32, 0.08, 0xe0bf92, 'brick');
  k.box(0, 0, 6.44, 1.8, 2.8, 0.12, 0x6b3b1f);
  k.box(0, 5.6, 7.12, 3.6, 0.7, 0.08, TURQ);
  for (const s of [-1, 1]) k.window(s * 4.3, 1.4, 6.3, 1.2, 3.4, 0xe5d6b7);
}

function onion(k: Mason, x: number, y: number, z: number, r: number, c: number) {
  k.lathe(
    x,
    y,
    z,
    [
      [r * 0.62, 0],
      [r * 0.98, r * 0.45],
      [r, r * 0.95],
      [r * 0.72, r * 1.55],
      [r * 0.28, r * 2.1],
      [r * 0.1, r * 2.5],
      [0, r * 2.9],
    ],
    c,
    'gloss',
    24
  );
}
function cross(k: Mason, x: number, y: number, z: number, s: number) {
  k.box(x, y, z, 0.09 * s, 1.5 * s, 0.09 * s, 0xd8b04c, 'gloss');
  k.box(x, y + 0.95 * s, z, 0.75 * s, 0.09 * s, 0.08 * s, 0xd8b04c, 'gloss');
  k.box(x, y + 1.22 * s, z, 0.36 * s, 0.07 * s, 0.08 * s, 0xd8b04c, 'gloss');
  k.add(
    new T.BoxGeometry(0.44 * s, 0.07 * s, 0.08 * s).rotateZ(-0.35).translate(x, y + 0.42 * s, z),
    0xd8b04c,
    'gloss'
  );
}
function cathedral(k: Mason) {
  const brick = 0xb7aa9a,
    silver = 0xaab3b8,
    blue = 0x2e62a6,
    white = 0xeceae4;
  k.box(0, 0, -2.2, 11.6, 7.6, 13.4, brick, 'brick');
  k.box(0, 7.6, -2.2, 12, 0.4, 13.8, white);
  for (const s of [-1, 1])
    k.at(s * 5.8, 0, -2.2, (s * Math.PI) / 2, () => {
      for (const x of [-4.4, -1.5, 1.5, 4.4]) k.window(x, 1.6, 0, 1.1, 3.9, white);
    });
  k.at(0, 0, -8.9, Math.PI, () => {
    for (const x of [-3, 0, 3]) k.window(x, 1.6, 0, 1.1, 3.9, white);
  });
  k.dome(0, 8, -2.4, 5, 3.6, silver, 0);
  k.tube(0, 11.3, -2.4, 1.25, 1.2, 2.3, white, 'stone', 8);
  for (let i = 0; i < 8; i++)
    k.at(0, 11.6, -2.4, (i * Math.PI) / 4 + Math.PI / 8, () =>
      k.slab(archShape(0.42, 1.3), 0, 0, 1.13, 0.08, 0x28343d, 'pane')
    );
  k.tube(0, 13.6, -2.4, 1.45, 1.15, 0.35, blue, 'gloss', 8);
  onion(k, 0, 13.9, -2.4, 1.75, blue);
  for (let i = 0; i < 26; i++) {
    const a = i * 2.4,
      h = -0.55 + (i % 5) * 0.32,
      q = Math.sqrt(1 - h * h * 0.7);
    k.add(
      new T.OctahedronGeometry(0.1).translate(
        1.74 * q * Math.sin(a),
        15.45 + h * 1.3,
        -2.4 + 1.74 * q * Math.cos(a)
      ),
      0xf1c84f,
      'gloss'
    );
  }
  k.lathe(
    0,
    17.4,
    -2.4,
    [
      [0.42, 0],
      [0.18, 1.1],
    ],
    0xf1c84f,
    'gloss',
    10
  );
  cross(k, 0, 18.5, -2.4, 1.2);
  // Bell tower on the street side: open arches, scaled silver cap, small blue dome.
  const tower = 5.2;
  k.box(0, 0, 7.3, tower, 4.6, tower, brick, 'brick');
  k.at(0, 0, 7.3, 0, () => {
    for (let side = 0; side < 4; side++)
      k.at(0, 0, 0, (side * Math.PI) / 2, () => {
        k.slab(portalShape(tower, 4.3, 1.7, 3.3), 0, 4.6, tower / 2 - 0.6, 0.6, brick, 'brick');
        k.slab(portalShape(tower, 4.3, 1.7, 3.3), 0, 9.1, tower / 2 - 0.6, 0.6, brick, 'brick');
        for (const y of [4.8, 9.2]) k.slab(portalShape(2.2, 3.5, 1.68, 3.2), 0, y, tower / 2, 0.08, white);
      });
    for (const y of [4.5, 8.9, 13.3]) k.box(0, y, 0, tower + 0.4, 0.3, tower + 0.4, white);
    k.lathe(
      0,
      10,
      0,
      [
        [0.62, 0],
        [0.42, 0.35],
        [0.3, 0.8],
        [0.06, 1],
      ],
      0xb08a3e,
      'gloss',
      12
    );
    k.dome(0, 13.6, 0, 2.55, 3.1, silver, 0);
    k.tube(0, 16.5, 0, 0.62, 0.58, 1.3, white, 'stone', 8);
    onion(k, 0, 17.8, 0, 0.92, blue);
    cross(k, 0, 20.3, 0, 0.95);
  });
  k.box(0, 0, 9.95, 1.8, 2.9, 0.12, 0x5b351f);
  k.slab(archShape(1.8, 1.1), 0, 2.95, 9.95, 0.1, blue, 'gloss');
}

function tekturmas(k: Mason) {
  const w = 8.4,
    steel = 0x8e979c;
  k.box(0, 0, 0, w, 6.2, w, TAN, 'brick');
  for (let side = 0; side < 4; side++)
    k.at(0, 0, 0, (side * Math.PI) / 2, () => {
      k.slab(portalShape(4.2, 7, 2, 5), 0, 0, w / 2 - 0.02, 0.34, 0xd1a878, 'brick');
      k.slab(archShape(2, 5), 0, 0, w / 2, 0.08, side ? DARK_TAN : 0x3d2b20, 'brick');
      for (const s of [-1, 1]) k.box(s * 3.2, 1.8, w / 2, 0.8, 1.9, 0.1, 0x5d8c88);
      k.dome(3.5, 6.2, 3.5, 0.75, 0.9, steel, 0);
    });
  k.box(0, 0, w / 2 + 0.1, 1.5, 2.4, 0.1, 0x9b2822);
  k.tube(0, 6.2, 0, 3.9, 3.8, 1, TAN, 'brick', 8);
  k.tube(0, 7.2, 0, 4, 4, 0.25, steel, 'gloss', 32);
  k.dome(0, 7.4, 0, 3.9, 3.9, steel, 26);
  k.lathe(
    0,
    11.1,
    0,
    [
      [0.6, 0],
      [0.7, 0.3],
      [0.3, 0.7],
    ],
    steel,
    'gloss',
    12
  );
  k.crescent(0, 11.7, 0, 1.3);
  // Open lookout pavilion of pale brick.
  k.at(-11.2, 0, 9.1, 0, () => {
    const pale = 0xc7c0b1;
    for (let side = 0; side < 4; side++)
      k.at(0, 0, 0, (side * Math.PI) / 2, () => {
        k.slab(portalShape(5.9, 6.4, 2.9, 4.8), 0, 0, 1.45, 1.5, pale, 'brick');
        k.slab(archShape(1.3, 1.6), 0, 7, 2.3, 0.08, 0xa99f8d, 'brick');
      });
    k.box(0, 6.4, 0, 6.2, 0.35, 6.2, 0xa99f8d, 'brick');
    k.tube(0, 6.7, 0, 2.55, 2.5, 2.4, pale, 'brick', 8);
    k.tube(0, 9.1, 0, 2.3, 2.3, 0.9, pale, 'brick', 16);
    k.dome(0, 10, 0, 2.35, 2.3, 0x3a4147, 0);
    k.crescent(0, 12.2, 0, 1.1);
  });
  k.box(0, 0, -8, 20, 1.1, 0.7, 0x9c8a72, 'brick');
  k.box(10, 0, -1, 0.7, 1.1, 14.6, 0x9c8a72, 'brick');
}

function abdykadyr(k: Mason) {
  k.box(0, 0, -1.6, 9.4, 4.8, 7.2, TAN, 'brick');
  k.box(0, 4.8, -1.6, 9.9, 0.4, 7.7, DARK_TAN, 'brick');
  k.tube(0, 5.2, -1.6, 2.5, 2.4, 0.9, TAN, 'brick', 12);
  k.dome(0, 6.1, -1.6, 2.5, 2.4, TURQ, 18);
  k.crescent(0, 8.4, -1.6, 0.9);
  for (const s of [-1, 1])
    k.at(s * 4.7, 0, -1.6, (s * Math.PI) / 2, () => {
      for (const x of [-2.2, 0, 2.2]) k.window(x, 1.2, 0, 0.9, 2.5, 0xe5d6b7);
    });
  k.slab(archShape(3, 4.4), 0, 0, 2, 0.1, 0xe0bf92, 'brick');
  k.box(0, 0, 2.14, 1.7, 2.6, 0.12, 0x6b3b1f);
  // The street gate: one big arch between two slender turrets.
  k.slab(portalShape(8, 6.6, 3.4, 5.2), 0, 0, 5.8, 1.5, TAN, 'brick');
  k.box(0, 6.6, 6.5, 8.4, 0.35, 1.9, DARK_TAN, 'brick');
  for (const s of [-1, 1]) {
    for (let i = 0; i < 2; i++) k.box(s * 2.9, 0.9 + i * 2.6, 7.32, 1.5, 2, 0.07, DARK_TAN, 'brick');
    k.tube(s * 4.2, 0, 6.6, 0.62, 0.5, 8, TAN, 'brick', 10);
    k.tube(s * 4.2, 8, 6.6, 0.7, 0.7, 0.25, DARK_TAN, 'brick', 10);
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      k.tube(
        s * 4.2 + 0.42 * Math.sin(a),
        8.2,
        6.6 + 0.42 * Math.cos(a),
        0.07,
        0.07,
        0.9,
        0xe5d6b7,
        'stone',
        5
      );
    }
    k.dome(s * 4.2, 9.1, 6.6, 0.62, 0.8, TURQ, 10);
    k.crescent(s * 4.2, 9.8, 6.6, 0.55);
    k.box(s * 1.75, 0, 5.9, 0.12, 3.2, 1.7, 0x6b3b1f);
  }
  k.tube(0, 6.9, 6.5, 0.8, 0.75, 0.9, TAN, 'brick', 8);
  k.dome(0, 7.8, 6.5, 0.85, 0.95, TURQ, 10);
  k.crescent(0, 8.7, 6.5, 0.6);
}

function koneTaraz(k: Mason) {
  const beige = 0xe0c99c,
    trim = 0xf2e4c4;
  // Two tall ribs crossing over the main path, with a low arch on each side.
  for (const turn of [Math.PI / 4, -Math.PI / 4])
    k.at(0, 0, 0, turn, () => {
      const rib = (inner: number, h: number, w: number, d: number, c: number) => {
        const s = archShape(inner + 2 * w, h + w, h * 0.42);
        const hole = new T.Path();
        hole.setFromPoints(
          archShape(inner, h, h * 0.42)
            .getPoints(16)
            .reverse()
        );
        s.holes.push(hole);
        k.slab(s, 0, 0, -d / 2, d, c);
      };
      rib(19.6, 13.4, 1.7, 1.7, beige);
      rib(20.8, 14, 0.5, 2, trim);
    });
  for (const [x, z] of [
    [-7.6, -7.6],
    [7.6, -7.6],
    [-7.6, 7.6],
    [7.6, 7.6],
  ]) {
    k.at(x, 0, z, Math.PI / 4, () => k.box(0, 0, 0, 2.6, 1, 2.6, 0xb79c70));
  }
  k.lathe(
    0,
    14.9,
    0,
    [
      [0.9, 0],
      [1.1, 0.4],
      [0.4, 1.2],
      [0, 1.9],
    ],
    0xc99b3e,
    'gloss',
    8
  );
  k.add(new T.CircleGeometry(10.6, 40).rotateX(-Math.PI / 2).translate(0, 0.014, 0), 0xcfc3ae);
  k.add(new T.RingGeometry(3.6, 4.1, 8).rotateX(-Math.PI / 2).translate(0, 0.024, 0), 0x9c6b3f);
  k.add(new T.RingGeometry(7.4, 7.8, 8).rotateX(-Math.PI / 2).translate(0, 0.024, 0), 0x9c6b3f);
}

const builders: Record<string, (k: Mason) => void> = {
  mart_center: mart,
  dostyk_house: dostyk,
  karakhan,
  dauitbek,
  stadium,
  drama_theatre: theatre,
  akimat,
  baidibek: rider,
  hibatulla,
  aulie_ata_mosque: brickMosque,
  cathedral,
  tekturmas,
  abdykadyr,
  kone_taraz: koneTaraz,
};
export function buildLandmark(site: Site, shadows = true) {
  const k = new Mason();
  builders[site.id](k);
  const root = k.finish(shadows);
  root.name = site.name;
  root.position.set(site.x, 0, site.z);
  root.rotation.y = site.yaw;
  return root;
}
export const buildLandmarks = (shadows: boolean) => LANDMARKS.map((s) => buildLandmark(s, shadows));

/** Lawns under the parks and stone paving on the main square. */
export function buildGrounds(grass: T.Material, shadows: boolean) {
  const paving = new T.MeshStandardMaterial({
    color: 0xaba59b,
    roughness: 0.94,
  });
  return GROUNDS.map((g) => {
    const shape = new T.Shape(g.edge.map(([x, z]) => new T.Vector2(x, -z)));
    const geometry = new T.ShapeGeometry(shape).rotateX(-Math.PI / 2);
    const uv = geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 60, uv.getY(i) / 60);
    const mesh = new T.Mesh(geometry, g.kind === 'park' ? grass : paving);
    mesh.position.y = -0.02;
    mesh.receiveShadow = shadows;
    mesh.name = g.name;
    return mesh;
  });
}
