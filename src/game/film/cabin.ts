import * as T from 'three';
import { enamel, Forge } from '../forge';
import { ease } from './lot';

// Compartment 4 of coach 02. The window looks along +z, the train drives towards -x.
// The floor is at y 0 and the middle of the window at x 0.
const WOOD = 0x8d5a34,
  PALE = 0xe2d3b4,
  CLOTH = 0x1f4a66,
  ALU = 0xb9c0c4;
/** Height of the table, and the edge of it that is closest to the door. */
export const TABLE_TOP = 0.752;

/** Folded curtain between two heights. Folds run along x. */
function curtain(x0: number, x1: number, y0: number, y1: number, z: number, gather: number) {
  const g = new T.PlaneGeometry(1, 1, 30, 10),
    p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) + 0.5,
      v = p.getY(i) + 0.5,
      // Tied back below the middle of the window.
      tie = 1 - gather * Math.exp(-(((v - 0.36) / 0.2) ** 2)),
      x = x0 + (x1 - x0) * u * tie;
    p.setXYZ(i, x, y0 + (y1 - y0) * v, z + Math.sin(u * 34) * 0.016 * tie + Math.sin(u * 13 + v * 3) * 0.008);
  }
  g.computeVertexNormals();
  return g;
}
function shell() {
  const f = new Forge();
  // The outer wall leaves the window open.
  const wall = (x: number, y: number, w: number, h: number, hex: number) => f.ink(hex, 0.45).box(x, y, 1.56, w, h, 0.08);
  wall(0, 0.41, 2.1, 0.86, WOOD);
  wall(0, 2.08, 2.1, 0.62, PALE);
  for (const s of [-1, 1]) wall(s * 0.86, 1.3, 0.4, 0.94, PALE);
  // Rubber and aluminium around the glass.
  for (const [r, w, hex, metal] of [
    [0.012, 0.05, 0x15181b, 0],
    [0.032, 0.026, ALU, 0.8],
  ] as const) {
    const z = 1.525 - r;
    for (const y of [0.845, 1.765]) f.ink(hex, 0.4, metal).slab(0, y, z, 1.4, w, 0.05, 0.012);
    for (const x of [-0.675, 0.675]) f.slab(x, 1.305, z, w, 0.96, 0.05, 0.012);
  }
  f.ink(ALU, 0.35, 0.8).slab(0, 1.56, 1.5, 1.3, 0.03, 0.04, 0.01);
  // Side walls, ceiling and floor.
  for (const s of [-1, 1]) {
    f.ink(WOOD, 0.4).box(s * 1.06, 0.6, 0.45, 0.05, 1.3, 2.2);
    f.ink(PALE, 0.55).box(s * 1.06, 1.8, 0.45, 0.05, 1.2, 2.2);
    f.ink(0xc7a35a, 0.35, 0.6).box(s * 1.03, 1.24, 0.45, 0.012, 0.03, 2.2);
    // Lower bunk with its cushion, and the upper one.
    f.ink(0x5b3a22, 0.6).slab(s * 0.76, 0.19, 0.45, 0.56, 0.38, 2.1, 0.02);
    f.ink(CLOTH, 0.92).slab(s * 0.75, 0.42, 0.45, 0.6, 0.12, 2.1, 0.05, 0, 0, 0, 3);
    f.slab(s * 0.985, 0.76, 0.45, 0.11, 0.5, 2.04, 0.05, 0, 0, s * 0.1, 3);
    for (let k = 0; k < 4; k++) f.ink(0x17384e, 0.95).box(s * 0.925, 0.76, -0.3 + k * 0.5, 0.012, 0.44, 0.014);
    f.ink(0x6a4427, 0.5).slab(s * 0.79, 1.72, 0.42, 0.5, 0.05, 2.0, 0.02);
    f.ink(0xe8e4da, 0.95).slab(s * 0.79, 1.785, 0.42, 0.48, 0.09, 1.96, 0.04);
    // Reading lamp.
    f.ink(0xc7a35a, 0.3, 0.8).rod([s * 1.03, 1.42, 1.32], [s * 0.93, 1.44, 1.32], 0.012);
    f.ink(0xffd9a2, 0.5, 0, 1.7).drum(s * 0.9, 1.44, 1.32, 0.036, 0.085, 'y', 16, 0.056);
    // Curtains.
    f.ink(0xcaa25c, 0.95);
    const cloth = curtain(s * 0.9, s * 0.5, 0.8, 1.9, 1.43, 0.42);
    f.add(cloth);
    f.ink(0x8c2f24, 0.9).slab(s * 0.83, 1.19, 1.43, 0.2, 0.035, 0.07, 0.012);
  }
  f.ink(0xb98b45, 0.3, 0.8).rod([-1.02, 1.91, 1.43], [1.02, 1.91, 1.43], 0.012);
  f.ink(0xefe9dc, 0.6).box(0, 2.42, 0.45, 2.2, 0.06, 2.3);
  f.ink(0x4a2f22, 0.9).box(0, -0.03, 0.45, 2.2, 0.06, 2.3);
  f.ink(0x7f2c22, 0.95).box(0, 0.006, 0.35, 0.6, 0.012, 1.9);
  // Both backpacks are up on the bunks.
  for (const [s, hex] of [
    [-1, 0x22395a],
    [1, 0x7c2d12],
  ] as const) {
    f.ink(hex, 0.9).slab(s * 0.8, 1.98, 0.9, 0.3, 0.32, 0.44, 0.1, 0, 0.2 * s, 0, 3);
    f.ink(0xd6a45a, 0.7).slab(s * 0.66, 1.94, 0.9, 0.05, 0.16, 0.26, 0.02);
  }
  // The folding table.
  f.ink(0xb98a57, 0.28).slab(0, TABLE_TOP - 0.018, 1.2, 0.64, 0.036, 0.6, 0.014, 0, 0, 0, 3);
  f.ink(ALU, 0.3, 0.8).slab(0, TABLE_TOP - 0.02, 0.9, 0.62, 0.02, 0.012, 0.005);
  f.ink(ALU, 0.35, 0.7).rod([0, 0, 1.4], [0, 0.72, 1.4], 0.025);
  return f;
}
/** Paint a picture once and use it as a texture. */
export function printed(w: number, h: number, paint: (c: CanvasRenderingContext2D) => void) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  paint(cv.getContext('2d')!);
  const map = new T.CanvasTexture(cv);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}
/** Curled ram horns, the ornament of felt carpets. */
function horns(c: CanvasRenderingContext2D, x: number, y: number, s: number, color: string) {
  c.save();
  c.translate(x, y);
  c.scale(s, s);
  c.strokeStyle = color;
  c.lineWidth = 0.16;
  c.lineCap = 'round';
  for (const k of [-1, 1]) {
    c.beginPath();
    c.moveTo(0, 0.8);
    c.lineTo(0, 0);
    c.bezierCurveTo(0, -0.6, k * 0.8, -0.7, k * 0.8, -0.1);
    c.bezierCurveTo(k * 0.8, 0.35, k * 0.3, 0.3, k * 0.36, -0.05);
    c.stroke();
  }
  c.restore();
}
const napkin = () =>
  printed(512, 512, (c) => {
    c.fillStyle = '#8e2a20';
    c.fillRect(0, 0, 512, 512);
    c.fillStyle = '#e8d5a8';
    c.fillRect(22, 22, 468, 468);
    c.fillStyle = '#1d5560';
    c.fillRect(38, 38, 436, 436);
    c.fillStyle = '#e8d5a8';
    c.fillRect(96, 96, 320, 320);
    for (let i = 0; i < 6; i++)
      for (const [x, y, a] of [
        [76 + i * 72, 68, 0],
        [76 + i * 72, 444, Math.PI],
        [68, 76 + i * 72, -Math.PI / 2],
        [444, 76 + i * 72, Math.PI / 2],
      ]) {
        c.save();
        c.translate(x, y);
        c.rotate(a);
        horns(c, 0, 0, 22, '#f0c66a');
        c.restore();
      }
    for (let i = 0; i < 4; i++) {
      c.save();
      c.translate(256, 256);
      c.rotate((i * Math.PI) / 2);
      horns(c, 0, -84, 58, '#8e2a20');
      c.restore();
    }
    // Threads.
    for (let i = 0; i < 512; i += 3) {
      c.fillStyle = i % 2 ? '#00000014' : '#ffffff10';
      c.fillRect(0, i, 512, 1);
      c.fillRect(i, 0, 1, 512);
    }
  });
const ticket = () =>
  printed(768, 400, (c) => {
    c.fillStyle = '#f3e6c6';
    c.fillRect(0, 0, 768, 400);
    c.fillStyle = '#0f4a7c';
    c.fillRect(0, 0, 768, 78);
    c.fillStyle = '#fff7e2';
    c.font = '900 34px Arial, sans-serif';
    c.fillText('ҚАЗАҚСТАН ТЕМІР ЖОЛЫ', 30, 52);
    c.textAlign = 'right';
    c.fillText('№ 0186', 738, 52);
    c.textAlign = 'left';
    c.fillStyle = '#1b2838';
    c.font = '900 62px Arial, sans-serif';
    c.fillText('АСТАНА → ТАРАЗ', 30, 158);
    c.fillStyle = '#7a5a40';
    c.font = '700 23px Arial, sans-serif';
    for (const [text, x] of [
      ['ВАГОН / COACH', 30],
      ['ОРЫН / SEATS', 262],
      ['УАҚЫТ / DEP.', 500],
    ] as const)
      c.fillText(text, x, 212);
    c.fillStyle = '#1b2838';
    c.font = '900 54px Arial, sans-serif';
    c.fillText('02', 30, 268);
    c.fillText('15 · 16', 262, 268);
    c.fillText('18:50', 500, 268);
    for (let i = 0, x = 30; x < 560; i++) {
      const w = 2 + ((i * 7919) % 5);
      if (i % 2) c.fillRect(x, 304, w, 62);
      x += w + 1;
    }
    horns(c, 672, 334, 34, '#c4532d');
    c.strokeStyle = '#7a5a4088';
    c.setLineDash([9, 7]);
    c.beginPath();
    c.moveTo(600, 90);
    c.lineTo(600, 400);
    c.stroke();
  });

/** The chat with Damir. Bubbles pop up as the seconds pass. */
export const CHAT: [at: number, text: string, mine: boolean][] = [
  [0.62, 'Which coach?', false],
  [1.97, '02. You coming?', true],
  [3.32, 'I’m at Platform 1.', false],
];
class Phone {
  readonly root = new T.Group();
  private cv = document.createElement('canvas');
  private map: T.CanvasTexture;
  private shown = '';
  readonly screen: T.MeshBasicMaterial;
  constructor() {
    this.cv.width = 400;
    this.cv.height = 860;
    this.map = new T.CanvasTexture(this.cv);
    this.map.colorSpace = T.SRGBColorSpace;
    this.map.anisotropy = 8;
    const f = new Forge();
    // Lies on its back: the screen looks up, the top of the picture points to -z.
    f.ink(0x9aa2a8, 0.25, 0.9).slab(0, 0.0045, 0, 0.078, 0.009, 0.162, 0.0044, 0, 0, 0, 3);
    f.ink(0x07080a, 0.12).slab(0, 0.0086, 0, 0.0752, 0.0016, 0.1592, 0.0008);
    f.ink(0x20242a, 0.3, 0.6).slab(-0.022, -0.0004, -0.055, 0.026, 0.002, 0.042, 0.001);
    f.ink(0x9aa2a8, 0.3, 0.9).slab(0.0395, 0.0045, -0.03, 0.0012, 0.003, 0.018, 0.0005);
    this.screen = new T.MeshBasicMaterial({ map: this.map, toneMapped: false });
    const glass = new T.Mesh(new T.PlaneGeometry(0.0716, 0.1556).rotateX(-Math.PI / 2).translate(0, 0.00952, 0), this.screen);
    this.root.add(f.mesh('Phone'), glass);
    this.show(-1);
  }
  show(t: number) {
    // The last bubble slides in over a few frames. Otherwise the picture stands still.
    const state = CHAT.map(([at]) => Math.round(ease(t, at, at + 0.18) * 6)).join();
    if (state === this.shown) return;
    this.shown = state;
    const c = this.cv.getContext('2d')!,
      font = (px: number, weight = 700) => (c.font = `${weight} ${px}px Arial, sans-serif`);
    const g = c.createLinearGradient(0, 0, 0, 860);
    g.addColorStop(0, '#10243c');
    g.addColorStop(1, '#0a1524');
    c.fillStyle = g;
    c.fillRect(0, 0, 400, 860);
    for (let i = 0; i < 24; i++) horns(c, 40 + (i % 4) * 106, 180 + Math.floor(i / 4) * 118, 26, '#17324c');
    c.fillStyle = '#0c1c30';
    c.fillRect(0, 0, 400, 142);
    c.fillStyle = '#e9b355';
    c.beginPath();
    c.arc(62, 92, 32, 0, 7);
    c.fill();
    c.fillStyle = '#13243a';
    font(36, 900);
    c.textAlign = 'center';
    c.fillText('D', 62, 105);
    c.textAlign = 'left';
    c.fillStyle = '#fff3d8';
    font(32, 900);
    c.fillText('Damir', 112, 90);
    c.fillStyle = '#6fd6a4';
    font(21);
    c.fillText('online', 112, 118);
    c.fillStyle = '#c9d6e2';
    font(20);
    c.fillText('19:07', 22, 34);
    c.fillRect(342, 20, 34, 16);
    let y = 214;
    CHAT.forEach(([at, text, mine]) => {
      const k = ease(t, at, at + 0.18);
      if (k <= 0) return;
      font(30);
      const w = c.measureText(text).width + 46,
        x = mine ? 380 - w : 20;
      c.globalAlpha = k;
      c.fillStyle = mine ? '#f0b04a' : '#2b4966';
      c.beginPath();
      c.roundRect(x, y + (1 - k) * 26, w, 70, 24);
      c.fill();
      c.fillStyle = mine ? '#1c2230' : '#fbf5e6';
      c.fillText(text, x + 23, y + 45 + (1 - k) * 26);
      c.globalAlpha = 1;
      y += 102;
    });
    c.fillStyle = '#1b3148';
    c.beginPath();
    c.roundRect(20, 768, 360, 60, 30);
    c.fill();
    c.fillStyle = '#7f93a8';
    font(24);
    c.fillText('Message', 48, 806);
    this.map.needsUpdate = true;
  }
}
/** Steam: soft noise that rises and thins out. Always faces the camera. */
function steam() {
  const m = new T.ShaderMaterial({
    uniforms: { ink: { value: new T.Color(1, 1, 1) }, time: { value: 0 }, uNoise: { value: null } },
    transparent: true,
    depthWrite: false,
    vertexShader: `varying vec2 v;void main(){v=uv;
      vec4 at=modelViewMatrix*vec4(0.,0.,0.,1.);vec3 up=normalize(viewMatrix[1].xyz);vec3 side=vec3(1.,0.,0.);
      at.xyz+=side*position.x*.075+up*(position.y+.5)*.19;gl_Position=projectionMatrix*at;}`,
    fragmentShader: `varying vec2 v;uniform vec3 ink;uniform float time;uniform sampler2D uNoise;
      void main(){
        float bend=(texture2D(uNoise,vec2(v.y*.02-time*.011,.3)).r-.5)*.5*v.y;
        float x=(v.x-.5+bend)*2.;
        float wisp=texture2D(uNoise,vec2(x*.022+.1,v.y*.045-time*.03)).r;
        float a=smoothstep(.46,.72,wisp)*(1.-smoothstep(.2,1.,abs(x)*(1.4-v.y*.5)))*smoothstep(0.,.12,v.y)*(1.-smoothstep(.45,1.,v.y));
        gl_FragColor=vec4(ink,a*.55);
      }`,
  });
  const mesh = new T.Mesh(new T.PlaneGeometry(1, 1), m);
  mesh.renderOrder = 120;
  mesh.name = 'Steam';
  return mesh;
}
/** Everything on the table: tea in a silver holder, the ticket, the phone and a bowl of baursaks. */
function supper(root: T.Group, noise: { value: T.Texture }) {
  const top = TABLE_TOP;
  const cloth = new T.Mesh(
    new T.PlaneGeometry(0.44, 0.44).rotateX(-Math.PI / 2).rotateY(0.12).translate(0.02, top + 0.0012, 1.17),
    new T.MeshStandardMaterial({ map: napkin(), roughness: 0.95 })
  );
  const paper = new T.PlaneGeometry(0.178, 0.093, 10, 1).rotateX(-Math.PI / 2),
    p = paper.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, 0.002 + 0.011 * Math.max(0, p.getX(i) / 0.089) ** 2);
  paper.computeVertexNormals();
  const slip = new T.Mesh(paper, new T.MeshStandardMaterial({ map: ticket(), roughness: 0.8, side: T.DoubleSide }));
  slip.position.set(-0.13, top + 0.001, 1.09);
  slip.rotation.y = Math.PI - 0.34;
  slip.castShadow = true;
  for (const m of [cloth, slip]) m.receiveShadow = true;
  const f = new Forge(),
    x = 0.14,
    z = 1.2;
  // Podstakannik, the tea-glass holder of every sleeping car from Moscow to Almaty.
  f.ink(0xc9cfd2, 0.22, 0.95).lathe(x, top, z, [
    [0, 0.001],
    [0.036, 0.001],
    [0.037, 0.005],
    [0.031, 0.009],
    [0.0335, 0.014],
    [0.0345, 0.062],
    [0.0365, 0.066],
    [0.0355, 0.069],
    [0.0335, 0.068],
  ], 40);
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    f.ink(0xe3e7e8, 0.18, 0.95).limb(
      [0, 1, 2, 3, 4].map((k) => {
        const s = a + (k % 2 ? 0.16 : 0);
        return [x + Math.cos(s) * 0.0352, top + 0.018 + k * 0.01, z + Math.sin(s) * 0.0352, 0.0011] as [number, number, number, number];
      }),
      5
    );
  }
  f.ink(0xc9cfd2, 0.2, 0.95).limb(
    [
      [x + 0.034, top + 0.058, z, 0.0028, 0.005],
      [x + 0.053, top + 0.06, z, 0.0028, 0.005],
      [x + 0.063, top + 0.046, z, 0.0028, 0.005],
      [x + 0.058, top + 0.028, z, 0.0028, 0.005],
      [x + 0.034, top + 0.02, z, 0.0028, 0.005],
    ],
    8
  );
  // Tea, darker towards the bottom, with a slice of lemon and a spoon.
  f.ink(0x8a2f06, 0.08, 0, 0.22).drum(x, top + 0.052, z, 0.03, 0.082, 'y', 32);
  f.ink(0xe8a83a, 0.12, 0, 0.12).drum(x, top + 0.0935, z, 0.0302, 0.002, 'y', 32);
  f.ink(0xf2d24a, 0.5, 0, 0.15).drum(x - 0.007, top + 0.0955, z + 0.004, 0.017, 0.0035, 'y', 24, 0.0165);
  f.ink(0xfff3b8, 0.5).drum(x - 0.007, top + 0.0975, z + 0.004, 0.0142, 0.0006, 'y', 24);
  f.ink(0xe3e7e8, 0.15, 0.95).rod([x + 0.012, top + 0.04, z - 0.01], [x + 0.03, top + 0.138, z - 0.028], 0.0014, 0.0019, 8);
  // Baursaks in a painted bowl.
  const bx = 0.2,
    bz = 1.4;
  f.ink(0xf4efe4, 0.25).lathe(bx, top, bz, [
    [0.028, 0.001],
    [0.03, 0.007],
    [0.055, 0.026],
    [0.072, 0.047],
    [0.07, 0.048],
    [0.05, 0.024],
    [0, 0.016],
  ], 32);
  f.ink(0x1d6f9a, 0.3).lathe(bx, top, bz, [
    [0.0612, 0.032],
    [0.0698, 0.0435],
  ], 32);
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4,
      r = i < 6 ? 0.036 : 0.014;
    f.ink([0xc98a3c, 0xb8752b, 0xd69a48][i % 3], 0.6).ball(
      bx + Math.cos(a) * r,
      top + (i < 6 ? 0.044 : 0.066),
      bz + Math.sin(a) * r,
      0.021,
      0.017,
      0.019,
      14
    );
  }
  // Sugar in its paper sleeve.
  f.ink(0xf5f2ea, 0.8).slab(0.06, top + 0.006, 1.31, 0.05, 0.011, 0.026, 0.002, 0, 0.5);
  f.ink(0x1c5a94, 0.7).slab(0.06, top + 0.0062, 1.31, 0.02, 0.0114, 0.0262, 0.002, 0, 0.5);
  const cup = new T.Mesh(
    new T.CylinderGeometry(0.0326, 0.0308, 0.108, 40, 1, true).translate(x, top + 0.062, z),
    new T.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.16, roughness: 0.03, metalness: 0.2, side: T.DoubleSide, depthWrite: false })
  );
  cup.renderOrder = 115;
  const wisp = steam();
  wisp.position.set(x, top + 0.092, z);
  wisp.material.uniforms.uNoise = noise;
  const mesh = f.mesh('Supper');
  root.add(cloth, slip, mesh, cup, wisp);
  return wisp;
}

export class Cabin {
  readonly root = new T.Group();
  readonly phone = new Phone();
  readonly steam: ReturnType<typeof steam>;
  /** What only the close-up of the table needs, and what only the wide shots need. */
  readonly table = new T.Group();
  constructor(noise: { value: T.Texture }) {
    const pane = new T.Mesh(
      new T.PlaneGeometry(1.32, 0.9).translate(0, 1.305, 1.53),
      new T.MeshStandardMaterial({ color: 0x9fb8c4, transparent: true, opacity: 0.07, roughness: 0.03, metalness: 0.4, side: T.DoubleSide, depthWrite: false })
    );
    pane.name = 'Window';
    pane.renderOrder = 118;
    this.steam = supper(this.table, noise);
    this.phone.root.position.set(-0.015, TABLE_TOP + 0.0014, 1.15);
    this.phone.root.rotation.y = Math.PI + 0.12;
    this.table.add(this.phone.root);
    this.root.add(shell().mesh('Compartment', true, enamel({}, T.DoubleSide)), pane, this.table);
  }
}
/** A phone held up to the window. Its screen shows whatever texture it is given. */
export function camera(view: T.Texture) {
  const f = new Forge();
  f.ink(0x9aa2a8, 0.25, 0.9).slab(0, 0, 0, 0.162, 0.078, 0.009, 0.0044, 0, 0, 0, 3);
  f.ink(0x07080a, 0.12).slab(0, 0, -0.0046, 0.159, 0.0752, 0.0014, 0.0006);
  const g = new T.Group(),
    map = view,
    glass = new T.Mesh(new T.PlaneGeometry(0.15, 0.0705).rotateY(Math.PI).translate(-0.002, 0, -0.0055), new T.MeshBasicMaterial({ map }));
  // The rest of the viewfinder: corners, focus frame and the shutter button.
  const lines = new Forge(),
    z = -0.0058;
  lines.ink(0xffffff, 0.5, 0, 1.2);
  for (const s of [-1, 1])
    for (const t of [-1, 1]) {
      lines.box(s * 0.052, t * 0.029, z, 0.011, 0.0009, 0.0002).box(s * 0.0575, t * 0.0245, z, 0.0009, 0.009, 0.0002);
      lines.ink(0xffc94a, 0.5, 0, 1.2).box(s * 0.0085, t * 0.0105, z, 0.004, 0.0008, 0.0002).box(s * 0.0105, t * 0.0085, z, 0.0008, 0.004, 0.0002);
      lines.ink(0xffffff, 0.5, 0, 1.2);
    }
  lines.drum(-0.066, 0, z, 0.0068, 0.0003, 'z', 24);
  g.add(f.mesh('Camera'), glass, lines.mesh('Viewfinder', false));
  return { root: g, glass };
}
