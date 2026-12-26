// Screen-space camera and artwork use the same 1254 × 627 design frame.
// All movements are functions of the simulation clock, never of the frame count.
import { drawSouthbound } from './southbound';
import { type Brush, W, H, clamp, ease, glow, oval, shape, stroke, gradient, coaches } from './reelArt';
import { TABLE, TRAIN_REVEAL } from '../game/introTiming';
import backdrop from './astana.webp?inline';

const art = new Image();
art.src = backdrop;
function panorama(c: Brush, campus: boolean) {
  if (art.naturalWidth)
    c.drawImage(
      art,
      0,
      campus ? art.naturalHeight / 2 + 1 : 0,
      art.naturalWidth,
      art.naturalHeight / 2 - 1,
      0,
      0,
      W,
      H
    );
}
function sky(c: Brush, t: number) {
  c.save();
  const z = 1.015 + 0.019 * t;
  c.translate(630 - 6 * t, 295);
  c.scale(z, z);
  c.translate(-630, -295);
  panorama(c, false);
  c.save();
  c.scale(1, 0.22);
  for (let i = 0; i < 16; i++) {
    const x = ((i * 397 + t * (i % 2 ? 14 : 7)) % 1500) - 120;
    glow(c, x, 110 + 126 * (i % 5), 78 + ((i * 61) % 140), '#fff0d833');
  }
  c.restore();
  const x = 623 + t * 8,
    y = 234 - t * 5;
  glow(c, x, y, 90 + 14 * Math.sin(t * 2), '#ffcf85b0');
  c.save();
  c.translate(x, y);
  c.scale(1, 0.025);
  glow(c, 0, 0, 205, '#ffdc8ebf');
  c.restore();
  // Distant flock, each with a slightly different phase and wing span.
  for (let i = 0; i < 7; i++) {
    const bx = 279 + 33 * t + 21 * i,
      by = 190 - 6 * t + 10 * Math.sin(i * 1.3);
    const wing = Math.sin(6 * t + i) * 3;
    stroke(c, '#2e3549ac', 1.6, bx - 5, by - wing, bx, by, bx + 5, by - wing);
  }
  c.restore();
}

// Articulated side view. The planted foot stays low until toe-off, the
// opposite arm leads each step and the rucksack follows the shoulder.
function walker(c: Brush, t: number, friend: boolean) {
  const u = clamp((t - (friend ? 0.12 : 0)) / 3.65);
  const stride = 2 * Math.PI * (u * 4.45 + (friend ? 0.45 : 0));
  const x = (friend ? 663 : 617) - u * (friend ? 154 : 199);
  const y = 434 + u * (friend ? 98 : 114);
  const size = 0.61 + 0.54 * u;
  const fabric = friend ? '#13525b' : '#884627';
  const light = friend ? '#67a1b1' : '#e2aa6a';
  c.save();
  c.translate(x, y);
  c.scale(size, size);
  c.lineCap = 'round';
  c.lineJoin = 'round';
  shape(c, '#16233854', -13, 0, 13, 0, 167, 43, 122, 43);
  oval(c, 0, 0, 24, 4, '#12202f80');
  const bob = 2.1 * Math.sin(stride) ** 2;
  for (const side of [-1, 1]) {
    const swing = Math.sin(stride) * side;
    const lift = Math.max(0, Math.cos(stride) * side);
    const foot = -swing * 20,
      knee = foot * 0.48 - lift * 10;
    stroke(c, side < 0 ? '#101523' : '#1c2736', 12, 0, -52 + bob, knee, -29 + lift * 4, foot, -6 - lift * 9);
    stroke(c, '#101622', 6, foot, -5 - lift * 9, foot - 9, -4 - lift * 9);
    stroke(c, '#f1dbbb', 2, foot + 2, -1 - lift * 9, foot - 11, -1 - lift * 9);
  }
  c.translate(0, bob);
  stroke(c, '#182135', 12, 0, -83, -4, -67, -14 - 12 * Math.sin(stride), -53);
  shape(c, fabric, -14, -88, -4, -94, 10, -89, 14, -51, 0, -46, -14, -49);
  stroke(c, light, 2, -14, -85, -14, -57);
  stroke(c, '#844a3a', 10, -5, -99, -4, -89);
  oval(c, -7, -103, 9.5, 12, friend ? '#90562b' : '#c58662');
  shape(c, '#f2b986', -15, -106, -19, -100, -15, -99);
  oval(c, -6, -109, 11, 9, '#141c29');
  shape(c, '#151c2b', -16, -114, 5, -111, 4, -98, -1, -97, -4, -105, -18, -106);

  stroke(c, light, 1.6, -16, -111, -13, -116, -6, -118);
  oval(c, 14, -72, 12, 20, '#131a28');
  shape(c, '#283441', 12, -89, 22, -84, 26, -58, 11, -56);
  stroke(c, '#d6945c', 1.6, 16, -77, 23, -78);
  stroke(c, '#080f1b', 4, 13, -86, -4, -90, -7, -69, 9, -65);
  const arm = 14 * Math.sin(stride);
  stroke(c, fabric, 10, 1, -84, 4 + arm * 0.6, -67, -3 + arm, -52);
  stroke(c, '#c98963', 6, -3 + arm, -51, -5 + arm, -47);
  c.restore();
}
function campus(c: Brush, t: number, narrow: number) {
  c.save();
  const z = 1 + (0.09 + 0.04 * t) * (1 - narrow) + narrow * 0.02 * t;
  c.translate(619 + 38 * t, 308 - 24 * t);
  c.scale(z, z);
  c.translate(-627, -310);
  panorama(c, true);
  glow(c, 1092, 239, 150, Math.sin(t * 4) > 0 ? '#52fcff26' : '#52fcff20');
  walker(c, t, true);
  walker(c, t, false);

  c.restore();
}
// A close-up from outside coach 02. The same coats and backpacks reappear in Taraz.
function windowShot(c: Brush, t: number) {
  c.save();
  c.translate(627 - t * 32, 328);
  const size = 1.045 - 0.09 * t;
  c.scale(size, size);
  c.translate(-627, -305);
  c.fillStyle = gradient(c, 0, H, '#142e50', '#1076a4', '#dbd4cb', '#7c8298', '#0d3860');
  c.fillRect(-180, -100, 1640, 850);
  for (const y of [56, 70, 84, 504, 519, 535]) stroke(c, '#0d2b4766', 4, -90, y, 1490, y);
  stroke(c, '#efae51', 18, -50, 550, 1490, 550);
  for (const x of [20, 627, 1234]) {
    c.save();
    c.translate(x, 294);
    for (const [w, h, r, fill] of [
      [538, 348, 43, '#1c2a3e'],
      [522, 332, 36, '#adb1bb'],
      [511, 321, 32, '#101827'],
    ] as const) {
      c.beginPath();
      c.roundRect(-w / 2, -h / 2, w, h, r);
      c.fillStyle = fill;
      c.fill();
    }
    c.beginPath();
    c.roundRect(-238, -145, 476, 288, 24);
    c.clip();
    c.fillStyle = gradient(c, -140, 145, '#54303c', '#ed9358', '#ffd188', '#39263c');
    c.fillRect(-260, -150, 520, 300);
    for (let i = 0; i < 11; i++) {
      const dx = ((i * 73 + t * 155) % 743) - 371;
      c.fillStyle = '#4d334651';
      c.fillRect(dx, 1 - 9 * (i % 5), 64, 170);
    }
    stroke(c, '#fff5bc', 8, -196, -125, 196, -125);
    stroke(c, '#623d48', 8, -230, -51, 230, -51);
    for (const side of [-1, 1]) {
      c.save();
      c.scale(side, 1);
      shape(c, '#30283c', 147, -154, 251, -152, 254, 157, 186, 159, 209, 25);
      stroke(c, '#c17e5c', 4, 172, -154, 215, 31, 196, 143);
      if (x === 627) {
        c.translate(109, 0);
        c.rotate(0.035 * Math.sin(4 * t + side));
        const coat = side < 0 ? '#9f482b' : '#13525b';
        shape(c, '#171b2c', -61, 149, -57, 68, -32, 41, 21, 29, 66, 51, 94, 154);
        shape(c, coat, -48, 151, -46, 73, -5, 32, 34, 32, 64, 51, 77, 150);
        stroke(c, '#f4b56d', 4, -45, 93, -40, 65, -8, 40);
        stroke(c, '#362538', 29, 1, 10, 4, 43);
        oval(c, 0, -3, 35, 46, '#402534');
        shape(c, '#844234', -33, -19, -20, 17, -19, 32, -31, 31, -38, 12, -46, 10, -35, -9);
        shape(
          c,
          '#14192b',
          -39,
          -29,
          -24,
          -50,
          10,
          -56,
          36,
          -34,
          39,
          -5,
          27,
          21,
          14,
          26,
          8,
          3,
          -3,
          -4,
          -9,
          -21,
          -21,
          -14,
          -27,
          -25,
          -40,
          -18
        );
        stroke(c, '#f6b16d', 2, -39, -32, -24, -50, 6, -56);
        stroke(c, '#f5ad71', 3, -36, -8, -45, 9, -38, 10);
        stroke(c, '#161a29', 12, 18, 49, 38, 85, 42, 149);
      }
      c.restore();
    }
    for (let i = 0; i < 3; i++) {
      const x = -640 + i * 305 + t * 465;
      shape(c, '#ffefd928', x, -160, x + 66, -160, x + 230, 160, x + 164, 160);
    }
    c.fillStyle = gradient(c, -150, 150, '#6188c437', '#28263c00', '#080f239e');
    c.fillRect(-240, -153, 480, 310);
    c.restore();
  }
  c.fillStyle = '#11233c';
  c.fillRect(442, 47, 370, 52);
  c.font = 'bold 25px monospace';
  c.textAlign = 'center';
  c.fillStyle = '#ffce82';
  c.fillText('02   АСТАНА  →  ТАРАЗ', 627, 82);
  glow(c, 430 + t * 175, 258, 198, '#ff9a4e47');
  c.restore();
}

// Dusk on the steppe. Trace the mountains at different depths and move the
// ballast, wheels and foreground catenary relative to the tracking camera.
function express(c: Brush, t: number, narrow: number) {
  c.fillStyle = gradient(c, 0, H, '#191c47', '#8f486b', '#fc8460', '#ffcb75', '#763e53', '#251b36');
  c.fillRect(0, 0, W, H);
  const sun = 836 - 80 * narrow + 6 * t;
  glow(c, sun, 276, 250, '#ffae5bb0');
  oval(c, sun, 276, 57, 57, '#fff2b6');
  for (let i = 0; i < 16; i++) {
    const x = ((i * 197 + 9 * t) % 1540) - 180,
      y = 130 + ((i * 71) % 171);
    shape(c, '#ffbc963b', x, y, x + 94, y - 10, x + 128, y - 7, x + 198, y, x + 125, y + 3);
  }
  for (let j = 0; j < 4; j++) {
    c.beginPath();
    c.moveTo(-6, 492);
    for (let x = -6; x < W + 12; x += 6) {
      const m = x - t * (6 + 12 * j) + j * 187;
      const y =
        300 +
        35 * j +
        Math.sin(m * 0.008) * 31 +
        Math.sin(m * 0.018) * 19 +
        Math.sin(m * 0.044) * 7 +
        Math.sin(m * 0.193) * 2;
      c.lineTo(x, y);
    }
    c.lineTo(W + 12, 492);
    c.fillStyle = ['#c66264', '#894561', '#50324c', '#2e223e'][j];
    c.fill();
  }
  c.fillStyle = gradient(c, 400, H, '#2b1f35', '#100e21');
  c.fillRect(0, 457, W, H - 457);
  for (let i = 0; i < 98; i++) {
    const x = ((i * 167 + 78 * t) % 1320) - 35,
      y = 389 + ((i * 29) % 50);
    c.fillStyle = '#2a213a';
    c.fillRect(x, y, 25, 68);
    if (i % 3) stroke(c, '#ffc87b', 2, x + 2, y + 6, x + 7, y + 6);
  }
  for (let i = 0; i < 80; i++) {
    const x = ((i * 19 + t * 620) % 1500) - 120;
    shape(c, '#614052', x, 466, x + 11, 466, x + 40, 481, x + 26, 481);
  }
  stroke(c, '#140e21', 12, 0, 465, W, 465);
  stroke(c, '#dd9868', 3, 0, 460, W, 460);
  for (let i = 0; i < 8; i++) {
    const x = ((i * 208 + t * 477) % 1664) - 260;
    stroke(c, '#0c0e1c', 14, x, 482, x + 177, 566, x + 211, 482);
    stroke(c, '#a05d51', 2, x, 485, x + 177, 569);
  }
  c.save();
  const k = ease(t / 5.45);
  const start = 462 - 328 * k + 236 * narrow * k;
  c.translate(start, 460 + Math.sin(t * 18) * 0.7);
  const z = 1.29 - 0.38 * k - 0.13 * narrow;
  c.scale(z, z);
  coaches(c, t);
  c.restore();
  // Power poles pass in the foreground in the opposite direction to the consist.
  for (let i = 0; i < 3; i++) {
    const x = ((i * 770 + 760 * t + 460) % 2310) - 470;
    stroke(c, '#19182c', 10, x, 225, x, 514);
    stroke(c, '#19182c', 6, x, 236, x - 109, 296, x + 16, 296);
  }
  stroke(c, '#292039', 1.7, 0, 298, W, 298);
  for (let i = 0; i < 110; i++) {
    const x = ((i * 31 + t * 973) % 1450) - 145;
    stroke(c, '#0b0e1c', 9, x, 494 + (i % 11) * 7, x + 122, 496 + (i % 11) * 7);
  }
  glow(c, sun, 305, 179, '#ff955438');
}
export function drawRailJourney(c: Brush, t: number, width: number, height: number) {
  c.save();
  c.fillStyle = gradient(c, 0, height, '#060915', '#24314a', '#14152a', '#060915');
  c.fillRect(0, 0, width, height);
  // Use a protected central crop for narrow screens and letterbox ultrawide views.
  const frameWidth = Math.min(width, 2.4 * height);
  const frameHeight = Math.min(height, frameWidth / 0.78);
  const scale = Math.max(frameWidth / W, frameHeight / H);
  const narrow = ease((1.8 - width / height) / 1.02);
  c.translate(width / 2, height / 2);
  c.beginPath();
  c.rect(-frameWidth / 2, -frameHeight / 2, frameWidth, frameHeight);
  c.clip();
  c.scale(scale, scale);
  c.translate(-W / 2, -H / 2);
  if (t < 3.2) {
    c.save();
    c.translate(-115 * narrow, 0);
    sky(c, t);
    c.restore();
  }
  if (t >= 2.78 && t < 6.72) {
    c.globalAlpha = ease((t - 2.78) / 0.42);
    campus(c, Math.max(0, t - 3), narrow);
  }
  if (t >= 6.72 && t < TRAIN_REVEAL) windowShot(c, t - 6.72);
  if (t >= TABLE) drawSouthbound(c, t, narrow);
  else if (t >= TRAIN_REVEAL) express(c, t - TRAIN_REVEAL, narrow);
  c.globalAlpha = 1;
  c.fillStyle = gradient(c, 0, H, '#070a1e55', 'transparent', 'transparent', '#05071882');
  c.fillRect(0, 0, W, H);
  // A passing carriage pillar wipes from the courtyard to the passenger window.
  if (t > 6.49 && t < 6.98) {
    const x = (t - 6.72) * 5900;
    c.fillStyle = '#0b1222';
    c.fillRect(x, 0, W, H);
  }
  c.restore();
}
