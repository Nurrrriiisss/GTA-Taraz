import * as T from 'three';
import { DOOR_HALF, roomPlan, type Room } from './interiors';

// Local geometry is batched into two instance buffers per hall. The lit one uses
// a small ambient floor so indoor surfaces stay readable after sunset.
export function buildInterior(r: Room) {
  const root = new T.Group();
  root.name = r.name;
  root.position.set(r.x, 0, r.z);
  root.rotation.y = r.yaw;
  const W = r.w / 2,
    D = r.d / 2,
    H = r.h;
  const mall = r.kind === 'mall',
    hall = r.kind === 'hall',
    lab = r.kind === 'lyceum',
    coffee = r.kind === 'coffee',
    // The street side of these two belongs to landmarkMeshes.ts.
    shell = mall || hall;
  const ink = 0x162433,
    glass = 0x264761,
    cream = 0xfff4dc,
    brass = 0xdeaa54,
    oak = 0xa56942;
  const accent = mall ? 0xd54839 : hall ? 0x067e8a : lab ? 0x14559a : 0x174c42;
  const paper = coffee ? 0xe0b386 : lab ? 0xe7eff3 : 0xede5d9;
  const tile = coffee ? 0xaf7146 : hall ? 0xd2b482 : lab ? 0xa3bbc8 : 0xe4dfd9;
  const batches: { color: number; matrix: T.Matrix4 }[][] = [[], []];
  const dummy = new T.Object3D();
  function box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: number,
    light = false,
    roll = 0,
    yaw = 0
  ) {
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, yaw, roll);
    dummy.scale.set(w, h, d);
    dummy.updateMatrix();
    batches[+light].push({ color, matrix: dummy.matrix.clone() });
  }
  // Lettering faces the visitor. All words are drawn locally, without web fonts.
  function sign(
    text: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    bg: string,
    fg = '#fff4dd',
    yaw = 0
  ) {
    const cv = document.createElement('canvas');
    cv.width = 768;
    cv.height = Math.max(64, Math.round((768 * h) / w));
    const ctx = cv.getContext('2d')!;
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 ' + Math.floor(cv.height * 0.59) + 'px Arial, sans-serif';
    ctx.fillStyle = fg;
    ctx.fillText(text, 384, cv.height * 0.53, 700);
    const texture = new T.CanvasTexture(cv);
    texture.colorSpace = T.SRGBColorSpace;
    texture.anisotropy = 4;
    const panel = new T.Mesh(
      new T.PlaneGeometry(w, h),
      new T.MeshBasicMaterial({ map: texture, toneMapped: false })
    );
    panel.position.set(x, y, z);
    panel.rotation.y = yaw;
    root.add(panel);
  }
  const dark = '#112535',
    gold = '#ffcc74';
  // Floor inlays, central runner and recessed lighting.
  box(0, 0.035, 0, r.w, 0.09, r.d, tile);
  box(0, H, 0, r.w + 0.16, 0.36, r.d + 0.16, paper);
  for (let u = -Math.floor(W); u < W; u += 2)
    box(u, 0.084, 0, 0.019, 0.005, r.d, coffee ? 0x815434 : 0xb09f91);
  for (let v = -Math.floor(D); v < D; v += coffee ? 0.55 : 2)
    box(0, 0.084, v, r.w, 0.006, 0.019, coffee ? 0x805339 : 0xb09f91);
  if (hall) box(0, 0.092, 0, 3.9, 0.018, r.d, 0x922b31);
  for (const side of [-1, 1]) {
    box(side * 1.88, 0.106, 0, 0.085, 0.012, r.d, hall ? brass : accent);
    box(side * 2.6, H - 0.23, 0, 0.26, 0.1, r.d - 0.8, 0xfff4cf, true);
    box(side * (W - 1), H - 0.24, 0, 0.62, 0.14, r.d - 0.8, brass);
    // Breezeway, recessed windows and ribs on the street side.
    const span = W - DOOR_HALF - 0.6;
    const n = Math.max(2, Math.floor(span / 2.45));
    for (let i = 0; i < n; i++) {
      const x = side * (DOOR_HALF + 0.22 + ((i + 0.5) * span) / n);
      for (let level = 0; level < (coffee ? 1 : 2); level++) {
        const y = level === 0 ? 2.1 : H - 2;
        if (shell) continue;
        box(x, y, D + 0.025, span / n - 0.18, level === 0 ? 2.9 : 2.4, 0.11, glass);
        box(x, y + 0.35, D + 0.085, span / n - 0.18, 0.09, 0.06, 0x80b1c7);
        box(x, y - 0.7, D + 0.089, span / n - 0.18, 0.06, 0.06, 0x55829a);
      }
      box(x, H * 0.5, D - 0.47, 0.15, H - 0.3, 0.15, hall ? brass : accent);
      box(x, 2.2, D - 0.44, span / n - 0.2, 2.8, 0.06, glass);
    }
    for (let v = -D + 1.8; v < D - 1; v += 3.4) {
      box(side * (W - 0.48), H / 2, v, 0.21, H - 0.24, 0.21, coffee ? oak : accent);
      if (!shell) box(side * (W + 0.04), 3, v, 0.1, 3, 2.9, glass);
      if (!mall) {
        box(side * (W - 0.41), 2.7, v + 1.5, 0.07, 2.8, 2.48, hall ? 0x237c83 : glass);
        box(side * (W - 0.49), 4.25, v + 1.5, 0.1, 0.1, 2.5, 0xffd694, true);
      }
    }
  }
  for (let z = -D + 2; z < D; z += 3.85) {
    box(0, H - 0.32, z, r.w - 0.8, 0.16, 0.28, coffee ? oak : 0xb9b6ae);
    for (const side of [-1, 1]) box(side * W * 0.53, H - 0.425, z, W * 0.61, 0.08, 0.18, 0xfff8e0, true);
  }
  // Open threshold, lintel, exterior and interior wayfinding.
  box(0, (H + 4.15) / 2, D - 0.2, DOOR_HALF * 2 + 0.02, H - 4.15, 0.4, paper);
  box(0, 0.055, D + 1.42, 7.8, 0.11, 2.86, 0xa9a6a2);
  if (!shell) {
    box(0, 4.19, D + 0.8, 10.8, 0.28, 2.66, accent);
    box(0, 4.02, D + 1.91, 10.75, 0.065, 0.09, 0xffeaaf, true);
  }
  for (const s of [-1, 1]) {
    box(s * 2.21, 2.04, D, 0.22, 4.08, 0.87, ink);
    box(s * 2.15, 2.03, D + 0.46, 0.08, 4, 0.04, 0x77ffe0, true);
  }
  if (!shell) {
    box(0, 5.2, D + 0.15, Math.min(r.w, 16), 1.85, 0.55, ink);
    sign(r.name.toUpperCase(), 0, 5.22, D + 0.438, coffee ? 12.6 : 11, 1.7, dark, '#fff7df');
    box(0, H - 0.16, D + 0.14, r.w + 0.23, 0.28, 0.34, accent);
  }
  sign('ШЫҒУ    /    EXIT', 0, 4.59, D - 0.43, 3.8, 0.7, '#007454', '#ffffff', Math.PI);
  // A readable destination at the far end of the central aisle.
  const title = mall
    ? 'FRESH   /   JUICE'
    : hall
      ? 'ДОСТЫҚ   ҮЙІ'
      : lab
        ? 'IT   /   ROBOTICS'
        : 'DISCOVERY COFFEE';
  box(0, 3, -D + 0.5, r.w - 0.94, 5.5, 0.19, coffee ? oak : accent);
  for (let x = -W + 1.15; x < W - 0.7; x += 0.54)
    box(x, 3, -D + 0.63, 0.09, 5.3, 0.13, coffee ? 0x633f30 : hall ? brass : ink);
  sign(title, 0, 3.49, -D + 0.74, hall ? 11.8 : 9.2, 1.64, dark, hall || coffee ? gold : '#e1faff');
  for (const s of [-1, 1]) {
    box(s * 3.14, 0.115, 4 - D, 0.06, 0.02, 1.45, brass, true);
  }
  if (hall) {
    for (let i = -6; i <= 6; i++) {
      box(i * 1.5, 5.9, -D + 0.62, 0.8, 0.8, 0.19, brass, true, Math.PI / 4);
      box(i * 1.5, 5.9, -D + 0.74, 0.5, 0.5, 0.12, accent, true, Math.PI / 4);
    }
    for (const s of [-1, 1]) {
      for (let i = 0; i < 12; i++)
        box(s * (6.4 + i * 0.36), 3.15, -D + 1.03, 0.38, 5.15, 0.36, i % 2 ? 0x9f2839 : 0x711729);
      box(s * 5.5, 2.45, -D + 1.72, 0.08, 3.5, 0.08, brass);
      box(s * 5.06, 3.34, -D + 1.72, 0.88, 1.48, 0.07, 0x00acc8);
      box(s * 5.06, 3.42, -D + 1.77, 0.35, 0.35, 0.045, brass, true, Math.PI / 4);
    }
    for (const z of [-3.5, 4.5]) {
      box(0, H - 0.75, z, 0.085, 1.5, 0.085, brass);
      for (let j = 0; j < 16; j++) {
        const angle = (j * Math.PI) / 8;
        box(Math.cos(angle) * 1.85, H - 1.75, z + Math.sin(angle) * 1.85, 0.32, 0.6, 0.32, 0xffdf8e, true);
      }
    }
  }
  if (mall) {
    // The upper shopping galleries are visible from the walkable atrium.
    for (const s of [-1, 1]) {
      box(s * (W - 4.4), 4.55, 0, 8.8, 0.52, r.d - 0.84, paper);
      box(s * (W - 8.74), 4.54, 0, 0.18, 0.16, r.d - 0.8, 0xf9d584, true);
      box(s * (W - 8.6), 5.88, 0, 0.14, 0.1, r.d - 0.84, ink);
      for (let z = -D + 1; z < D - 1; z += 1.8) {
        box(s * (W - 8.6), 5.3, z, 0.08, 1.16, 0.08, 0xb9a790);
        box(s * (W - 0.44), 7.1, z, 0.14, 3.9, 1.66, glass);
        box(s * (W - 0.53), 7.85, z, 0.06, 0.09, 1.65, 0xffebba, true);
      }
    }
    box(0, 5.5, -D + 0.71, r.w - 1, 0.2, 0.33, cream);
    sign('M A R T', 0, 7.68, -D + 0.74, 9.8, 2.55, '#bc342d');
  }
  let shops = 0;
  for (const f of roomPlan(r)) {
    const { kind, x, z, w, d, h } = f,
      side = Math.sign(x);
    if (kind === 'front' || kind === 'back' || kind === 'wall') {
      box(x, h / 2, z, w, h, d, paper);
      continue;
    }
    // Contact shadows are confined to the fixture footprints.
    box(x, 0.098, z, w + 0.14, 0.02, d + 0.12, coffee ? 0x64452d : 0x73675a);
    if (kind === 'post') {
      box(x, 0.52, z, w, 1.04, d, ink);
      box(x, 0.9, z, w + 0.02, 0.09, d + 0.02, 0xffc051, true);
    } else if (kind === 'pot') {
      box(x, 0.45, z, w * 0.78, 0.78, w * 0.78, hall ? brass : cream);
      for (let j = -2; j <= 2; j++)
        box(
          x + j * 0.13,
          1.15,
          z + (j % 2) * 0.13,
          0.24,
          h * 0.7,
          0.3,
          j % 2 ? 0x427853 : 0x275d48,
          false,
          -j * 0.29
        );
    } else if (kind === 'shop') {
      const face = x - (side * w) / 2;
      const colors = [0x9a4136, 0xda995a, 0x327a7b, 0x31538b, 0x7c4168];
      const store = ['ATLAS', 'NOMAD', 'STEP', 'QALA', 'JIBEK', 'PIXEL', 'OPTIC', 'VOLT', 'DIGITAL', 'WAVE'][
        shops++
      ];
      box(x, h / 2, z, w, h, d, ink);
      box(face - side * 0.03, 1.8, z, 0.12, 2.92, d - 0.42, glass);
      for (let i = -2; i <= 2; i++) {
        box(face - side * 0.1, 1.38, z + i * 0.97, 0.14, 1.41, 0.67, colors[(i + shops + 3) % 5]);
        box(face - side * 0.2, 2.4, z + i * 0.97, 0.18, 0.1, 0.83, 0xffe8be, true);
      }
      sign(store, face - side * 0.08, 3.68, z, 4.4, 0.82, dark, '#fff4cf', (-side * Math.PI) / 2);
    } else if (kind === 'island' || kind === 'counter') {
      box(x, 0.6, z, w - 0.14, 1.03, d - 0.16, coffee ? oak : ink);
      box(x, 1.13, z, w, 0.14, d, cream);
      box(x, 0.96, z + d / 2, 0.96 * w, 0.065, 0.07, 0xffd689, true);
      if (lab) {
        for (const a of [-1, 1]) {
          box(a * 1.8, 1.55, z, 0.82, 0.57, 0.59, cream);
          box(a * 1.8, 1.88, z, 0.61, 0.31, 0.51, ink);
          for (const b of [-1, 1]) {
            box(a * 1.8 + b * 0.15, 1.9, z + 0.27, 0.13, 0.09, 0.05, 0x32faff, true);
            box(a * 1.8 + b * 0.43, 1.35, z, 0.18, 0.36, 0.44, 0x20202c);
          }
        }
      } else if (coffee) {
        box(1.5, 1.69, z, 1.6, 0.96, 0.81, 0x56656c);
        box(1.5, 1.62, z + 0.42, 1.33, 0.51, 0.04, ink);
        for (let i = 0; i < 5; i++) box(-2.4 + i * 0.45, 1.37, z, 0.28, 0.35, 0.28, cream);
      } else {
        for (let i = -2; i <= 2; i++)
          for (const k of [-1, 1])
            box(x + i * w * 0.16, 1.43, z + k * d * 0.23, 0.36, 0.46, 0.39, k < 0 ? 0xecb545 : accent);
      }
    } else if (kind === 'platform') {
      box(x, 0.42, z, w, 0.74, d, oak);
      box(0, 1.35, z, 1.35, 1.24, 0.7, accent);
      box(0, 1.98, z, 1.6, 0.13, 0.88, brass);
    } else if (kind === 'desk') {
      box(x, 0.92, z - 0.37, w, 0.14, 1.21, cream);
      for (const i of [-1, 1]) {
        const u = x + i * 1.15;
        box(u + i * 0.97, 0.51, z - 0.35, 0.11, 0.83, 1.13, ink);
        box(u, 1.17, z - 0.62, 0.13, 0.36, 0.13, ink);
        box(u, 1.48, z - 0.57, 1.24, 0.73, 0.11, ink);
        box(u, 1.48, z - 0.507, 1.12, 0.6, 0.025, 0x0a284b, true);
        for (let j = 0; j < 5; j++)
          box(
            u - 0.19 + (j % 2) * 0.1,
            1.68 - j * 0.1,
            z - 0.488,
            0.48 + (j % 3) * 0.1,
            0.031,
            0.01,
            j % 2 ? 0x78f1df : 0x4f9de0,
            true
          );
        box(u, 1.025, z - 0.05, 0.87, 0.04, 0.28, ink);
        box(u, 0.55, z + 0.57, 0.83, 0.16, 0.68, accent);
        box(u, 0.91, z + 0.88, 0.84, 0.79, 0.13, accent);
        box(u, 0.3, z + 0.58, 0.18, 0.5, 0.18, ink);
      }
    } else if (kind === 'row') {
      const seats = Math.floor((w - 1) / 2.16);
      for (let j = -seats; j <= seats; j++) {
        const u = x + j * 1.08;
        box(u, 0.37, z, 0.74, 0.56, 0.67, ink);
        box(u, 0.57, z, 0.99, 0.18, 0.87, 0xb13043);
        box(u, 0.88, z + 0.35, 0.99, 0.72, 0.16, 0x922336);
        box(u, 1.18, z + 0.44, 0.83, 0.027, 0.023, brass);
      }
    } else {
      box(x, 0.94, z, 1.95, 0.13, 1.42, oak);
      box(x, 0.5, z, 0.28, 0.86, 0.28, ink);
      box(x, 1.14, z, 0.25, 0.28, 0.25, cream);
      for (const i of [-1, 1]) {
        box(x, 0.44, z + i * 1.11, 1.31, 0.73, 0.75, accent);
        box(x, 0.87, z + i * 1.47, 1.32, 0.91, 0.18, accent);
      }
      box(x, 4.1, z, 0.04, 5.7, 0.04, ink);
      box(x, 2.84, z, 0.86, 0.36, 0.86, 0xffcd84, true);
    }
  }
  for (const [i, items] of batches.entries()) {
    const mat = i
      ? new T.MeshBasicMaterial({ toneMapped: false })
      : new T.MeshStandardMaterial({ emissive: 0x161923, roughness: 0.66 });
    // Stone and parquet are polished and mirror the hall.
    if (!i) mat.defines = { ...mat.defines, TZ_FLOOR: coffee ? '.5' : '.85' };
    const mesh = new T.InstancedMesh(new T.BoxGeometry(), mat, items.length);
    // Walls and roof keep the sun out.
    mesh.castShadow = mesh.receiveShadow = !i;
    items.forEach(({ color, matrix }, index) => {
      mesh.setMatrixAt(index, matrix);
      mesh.setColorAt(index, new T.Color(color));
    });
    mesh.computeBoundingSphere();
    root.add(mesh);
  }
  return root;
}
