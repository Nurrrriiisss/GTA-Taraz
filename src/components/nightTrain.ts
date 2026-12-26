import { type Brush, W, H, box, ease, rand, shape, stroke, oval, gradient, glow, lettering } from './reelArt';
import { ridge } from './railLandscapes';

// Overhead shot of the compartment table. Keep the conversation within
// the centre of the frame even when the sides of the ticket are cropped.
export function message(c: Brush, t: number, n: number) {
  c.save();
  const scale = 1 + 0.081 * ease(t / 5.4) - 0.06 * n;
  c.translate(627 + 45 * (1 - n) * (1 - ease(t / 3)), 300 + 1.3 * Math.sin(t * 14));
  c.scale(scale, scale);
  c.rotate(-0.09 + 0.022 * t);
  c.translate(-627, -300);
  box(c, gradient(c, 0, H, '#1e1930', '#914938', '#562c39', '#291c32'), -270, -100, 1840, 854);
  for (let i = 0; i < 120; i++) {
    const y = rand(i) * 800 - 77,
      x = rand(i + 473) * 1700 - 200;
    stroke(
      c,
      i % 2 ? '#34172644' : '#ffae7730',
      1 + rand(i) * 2,
      x - 337,
      y,
      x + 80,
      y + rand(i) * 4,
      x + 242,
      y - 1
    );
  }
  for (let i = 0; i < 5; i++) stroke(c, '#200f28aa', 3, -200, i * 159 + 32, 1500, i * 159 + 32);
  c.save();
  c.translate(378, 320);
  c.rotate(-0.19);
  box(c, '#0e0b20aa', -198, -115, 466, 275, 10);
  box(c, '#f4d392', -210, -129, 466, 275, 9);
  box(c, '#185269', -210, -129, 466, 49, 6);
  lettering(c, 'QAZAQSTAN     ✦     RAIL', 'bold 21px monospace', -73, -96, '#ffffd6');
  lettering(c, 'АСТАНА  →  ТАРАЗ', 'bold 27px Oswald, sans-serif', -64, -30, '#183553');
  stroke(c, '#956a56', 2, -188, -12, 155, -12);
  lettering(c, 'COACH     SEATS', 'bold 19px monospace', -84, 16, '#70423b');
  lettering(c, '02      15 · 16', 'bold 25px monospace', -60, 49, '#183553');
  for (let i = 0; i < 75; i++) box(c, '#352b3b', -189 + i * 3, 74, 1 + rand(i) * 2, 39);
  c.restore();
  // Tea, steam, and window reflections.
  c.save();
  c.translate(980, 263);
  oval(c, 26, 38, 133, 127, '#180f29a6');
  for (const [r, f] of [
    [130, '#603735'],
    [126, '#ffe7b2'],
    [115, '#cb966d'],
    [108, '#efd4a5'],
  ] as const)
    oval(c, 0, 0, r, r, f);
  stroke(c, '#ffdea0', 17, 64, 20, 111, 40, 112, 56, 86, 70, 58, 54);
  for (const [r, f] of [
    [90, '#89564b'],
    [85, '#fff4c9'],
    [78, '#be8245'],
    [73, '#6d271c'],
    [67, '#38141e'],
  ] as const)
    oval(c, 0, 0, r, r, f);
  c.rotate(0.04 * Math.sin(t * 14));
  shape(c, '#ffcd8070', -52, -29, -29, -54, 18, -54, -21, -27);
  for (let j = 0; j < 3; j++) {
    c.beginPath();
    for (let i = 0; i < 53; i++) c.lineTo(j * 16 - 25 + Math.sin(i * 0.17 - 2 * t + j) * i * 0.33, 7 - 3 * i);
    c.strokeStyle = gradient(c, 0, -157, '#ffe09831', '#fff4da50', 'transparent');
    c.lineWidth = 5;
    c.stroke();
  }
  c.restore();
  c.save();
  const ring = t - 0.7;
  c.translate(633 + (ring > 0 && ring < 0.44 ? 3 * Math.sin(t * 78) : 0), 302);
  c.rotate(0.14 - 0.09 * ease(t / 3.4));
  box(c, '#120f22b3', -122, -213, 284, 471, 38);
  box(c, gradient(c, -240, 220, '#eee6ce', '#34294a', '#827370'), -141, -238, 282, 476, 36);
  box(c, '#090e20', -138, -235, 276, 470, 33);
  const awake = ease(ring / 0.19);
  c.globalAlpha = awake;
  box(c, gradient(c, -223, 220, '#112039', '#2c3958', '#112639'), -129, -225, 258, 450, 27);
  box(c, '#060e21', -42, -221, 84, 16, 8);
  oval(c, 0, -155, 29, 29, '#eaa956');
  lettering(c, 'D', 'bold 33px Arial', 0, -143, '#1f2737');
  lettering(c, 'DAMIR', 'bold 22px Oswald, sans-serif', 0, -93, '#ffe3a5');
  const chat = (s: string, x: number, y: number, at: number, reply = false) => {
    const u = ease((t - at) / 0.24);
    c.globalAlpha = u;
    y += 12 * (1 - u);
    box(c, reply ? '#ffc56c' : '#475473', x - 102, y - 28, 204, 49, 15);
    lettering(c, s, 'bold 19px Arial', x, y + 3, reply ? '#20233a' : '#fffbef');
  };
  chat('Which coach?', -15, -32, 0.72);
  chat('02. You coming?', 15, 40, 2.03, true);
  chat('I’m at Platform 1.', -15, 112, 3.36);
  box(c, '#fff7e0', -42, 201, 84, 4, 2);
  c.globalAlpha = 1;
  c.restore();
  const glint = ((t * 730) % 2190) - 480;
  shape(c, '#ffb75e19', glint - 300, -100, glint - 76, -100, glint - 293, 750, glint - 517, 750);
  glow(c, 927, 18, 380, '#ff825749');
  c.restore();
}

function stars(c: Brush, t: number) {
  box(c, gradient(c, 0, 411, '#080f2c', '#202958', '#50518a', '#ef8381'), 0, 0, W, H);
  for (let i = 0; i < 244; i++) {
    c.globalAlpha = (0.62 + 0.29 * Math.sin(t * 3 + i)) * (1 - 0.55 * rand(i + 42));
    const r = rand(i * 29) * 1.72 + 0.3;
    box(c, '#fff9ec', rand(i) * W, rand(i + 42) * 271, r, r);
  }
  c.globalAlpha = 1;
  glow(c, 704, 167, 170, '#8fc9ff77');
  oval(c, 704, 167, 36, 36, '#edfff5');
  oval(c, 714, 157, 33, 33, '#445184');
  const u = ease((t - 1.34) / 0.92);
  if (u > 0 && u < 1) {
    c.globalAlpha = Math.sin(u * Math.PI);
    const x = 705 - u * 218,
      y = 65 + u * 87;
    shape(c, '#fffae7', x, y, x + 89, y - 36, x + 3, y + 2);
    glow(c, x, y, 16, '#fffff4');
    c.globalAlpha = 1;
  }
  ridge(c, 4 * t, 299, 31, '#373663', 0.4);
  ridge(c, 11 * t, 324, 24, '#252951', 3);
}

function turbine(c: Brush, x: number, y: number, s: number, t: number) {
  c.save();
  c.translate(x, y);
  c.scale(s, s);
  shape(c, '#101e3a', -6, 180, -2, 0, 2, 0, 6, 180);
  stroke(c, '#ffbfaf', 1.2, 2, 0, 6, 180);
  c.rotate(0.86 * t);
  for (let j = 0; j < 3; j++) {
    shape(c, '#161935', -2, 0, -6, -22, 1, -83, 3, -22, 2, 0);
    stroke(c, '#94a3d6', 1, -6, -22, 1, -83);
    c.rotate((Math.PI * 2) / 3);
  }
  oval(c, 0, 0, 6, 6, '#101b36');
  c.restore();
}

export function night(c: Brush, t: number) {
  stars(c, t);
  for (let i = 0; i < 9; i++)
    turbine(c, ((i * 210 + t * 50 + 144) % 1890) - 240, 286 + 18 * Math.cos(i), 0.54, t + i);
  for (let i = 0; i < 55; i++) {
    const x = ((i * 87 + t * 71) % 1320) - 65,
      y = 352 - 17 * rand(i);
    box(c, '#151932', x, y, 33, 64);
    for (let j = 0; j < 3; j++) if (rand(j + 3 * i) > 0.41) box(c, '#ffb774', x + 7 * j, y + 6, 4, 3);
    if (i % 3 === 0) glow(c, x + 7, y + 6, 16, '#ff803c74');
  }
  for (let i = 0; i < 4; i++) turbine(c, i * 370 - 334 + t * 129, 218 + (i % 2) * 24, 1.19, t + i * 0.7);
  ridge(c, t * 174, 385, 10, '#10142c', 5);
  for (let i = 0; i < 22; i++) {
    const x = ((i * 163 + t * 427) % 1500) - 145;
    stroke(c, i % 4 ? '#4e3751' : '#e48958', 3, x, 404 + i * 6, x + 27 + i * 3, 404 + i * 6);
  }
  for (let i = 0; i < 2; i++) {
    const x = ((t * 685 + i * 942) % 1884) - 310;
    stroke(c, '#090e21', 18, x, 92, x, 477);
    stroke(c, '#11152b', 6, x - 83, 119, x + 80, 119);
    box(c, '#ffc174', x - 11, 243, 22, 8);
  }
  // The breeze moves sheer curtains independently of the carriage frame.
  const sw = 3 * Math.sin(t * 2.3);
  shape(c, '#b5bcfa12', 204, 30, 466, 30, 710, 510, 459, 510);
  shape(c, '#eef6ff0d', 665, 30, 723, 30, 953, 510, 892, 510);
  for (const side of [-1, 1]) {
    c.save();
    c.translate(627, 0);
    c.scale(side, 1);
    shape(
      c,
      gradient(c, 0, 550, '#1d1837', '#4d2447', '#221433'),
      366 + sw,
      0,
      688,
      0,
      685,
      560,
      416,
      533,
      461 + sw,
      351
    );
    for (let j = 0; j < 7; j++)
      stroke(c, '#130e2677', 13, 370 + j * 35, 0, 463 + 12 * j + sw, 348, 414 + j * 21, 539);
    stroke(c, '#c98059', 4, 366 + sw, 0, 461 + sw, 351, 416, 533);
    stroke(c, '#a25e41', 24, 459, 338, 610, 370);
    c.restore();
  }
  box(c, '#0c1126', 0, 0, W, 63);
  box(c, '#936452', 0, 63, W, 5);
  box(c, gradient(c, 485, 605, '#885057', '#311e37', '#110e22'), 0, 485, W, 160);
  stroke(c, '#e59973', 3, 0, 485, W, 485);
  for (let i = 0; i < 9; i++) box(c, '#ffddaf1c', i * 155, 44, 139, 4, 2);
  glow(c, 239, 33, 224, '#ffa76449');
}

export function tunnel(c: Brush, t: number) {
  const entry = ease((t - 1.67) / 0.55),
    exit = ease((t - 4.19) / 1.18);
  const x = 627 + Math.sin(t * 1.7) * 8,
    y = 284 + Math.sin(t * 27) * 0.9;
  stars(c, t + 0.9);
  box(c, gradient(c, 300, H, '#15162e', '#624052', '#291832'), 0, y, W, H - y);
  // A retaining wall grows around the vanishing point. All sleepers, hoops
  // and lamps use inverse depth from this same point.
  const portal = Math.min(1380, 70 / Math.max(0.015, 1 - t / 2));
  c.save();
  c.translate(x, y);
  const arch = (r: number, fill: string) => {
    c.beginPath();
    c.arc(0, 0, r, Math.PI, Math.PI * 2);
    c.lineTo(r, r * 0.7);
    c.lineTo(-r, r * 0.7);
    c.fillStyle = fill;
    c.fill();
  };
  shape(
    c,
    '#17162e',
    -1100,
    0,
    -1100,
    -portal * 0.6,
    -portal * 1.12,
    -portal * 1.28,
    portal * 1.12,
    -portal * 1.28,
    1100,
    -portal * 0.4,
    1100,
    0
  );
  arch(portal * 1.11, '#674556');
  arch(portal * 1.03, '#cf805d');
  arch(portal, '#070e21');
  const r = 1 + Math.pow(exit, 4) * 809;
  if (t > 3) arch(r, '#fff2bb');
  for (const side of [-1, 1]) {
    shape(c, '#0a1123', 0, 0, side * 689, 356, side * 327, 368);
    stroke(c, '#313554', 2, 0, 0, side * 145, -364);
  }
  for (let i = 65; i >= 0; i--) {
    const z = 1 - ((t * 14) % 1) + i,
      d = 577 / (z + 0.56);
    if (d < r) continue;
    const half = d * 1.16;
    stroke(c, '#171324', d * 0.091, -half, d, half, d);
    stroke(c, '#a46145', d * 0.017, -half, d - 1, half, d - 1);
  }
  for (const side of [-1, 1]) {
    shape(c, '#302d44', 0, 0, side * 239, 350, side * 285, 350);
    stroke(c, '#ffc983', 3, side * r * 0.65, r * 0.65, side * 262, 356);
    stroke(c, '#fcb65e83', 2, side * 0.99 * r, r * 0.46, side * 737, 344);
  }
  for (let i = 12; i >= 0; i--) {
    const d = 335 / (0.28 + i - ((t * 2.966) % 1) + 1);
    if (d < r || d > portal * 1.015) continue;
    c.beginPath();
    c.arc(0, 0, d, Math.PI, Math.PI * 2);
    c.strokeStyle = '#203053';
    c.lineWidth = 1 + d * 0.027;
    c.stroke();
    for (const side of [-1, 1]) {
      stroke(c, '#263453', d * 0.045, side * d, 0, side * d, d * 0.54);
      stroke(c, '#ffce71', d * 0.031, side * d * 0.86, -d * 0.32, side * d, -d * 0.38);
      glow(c, side * d * 0.91, -d * 0.35, d * 0.23, '#ff813fc4');
    }
    stroke(c, '#90dbff', d * 0.012, -d * 0.11, -d * 0.967, d * 0.11, -d * 0.967);
  }
  c.restore();
  glow(c, x, y, 181, 'rgba(67,135,246,' + entry * 0.44 + ')');
  glow(c, x, y, 75 + 630 * exit, 'rgba(255,191,107,' + Math.min(1, exit * 1.7) + ')');
  box(c, 'rgba(255,235,181,' + ease((t - 5.08) / 0.31) + ')', 0, 0, W, H);
}
