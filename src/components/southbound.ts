import { TABLE, NIGHT, TUNNEL, SUNRISE, STEPPE, SNAPSHOT, AERIAL, OUTSKIRTS } from '../game/introTiming';
import {
  type Brush,
  W,
  H,
  box,
  ease,
  rand,
  shape,
  stroke,
  oval,
  gradient,
  glow,
  lettering,
  flock,
} from './reelArt';
import { dawn, viaduct, herd, ridge } from './railLandscapes';
import { message, night, tunnel } from './nightTrain';

// Over the friends' shoulders. The viewfinder holds the live scene until
// the snare, then the captured landscape stays still inside the phone.
function photo(c: Brush, t: number, n: number) {
  const shutter = 4.4,
    rise = ease((t - 1.28) / 1.55);
  const landscape = (u: number) => {
    dawn(c, u, 305, 'lake');
    box(c, gradient(c, 338, 481, '#959cc3', '#ffd4a1', '#5297aa'), 0, 338, W, 180);
    for (let i = 0; i < 86; i++) {
      const y = 339 + rand(i) * 96,
        x = (i * 83 + u * 8) % W;
      stroke(c, '#ffedc880', 1.6, x, y, x + 13 + rand(i) * 58, y);
    }
    ridge(c, u * 49, 428, 10, '#9d634c', 5);
    flock(c, u, 605, 184, 0.68);
    for (let i = 0; i < 3; i++) {
      const x = ((i * 626 + u * 421) % 1878) - 333;
      stroke(c, '#331f36', 7, x, 457, x, 367);
      stroke(c, '#331f36', 3, x - 26, 387, x + 26, 385);
    }
    stroke(c, '#41223c', 2, 0, 389, W, 386);
    glow(c, 742, 318, 169, '#ffbb6e80');
  };
  landscape(t);
  box(c, gradient(c, 451, 567, '#c88058', '#663644', '#1b192c'), 0, 451, W, 200);
  box(c, '#291e33', 0, 0, W, 79);
  stroke(c, '#ffce84', 6, 0, 79, W, 79);
  for (const s of [-1, 1]) {
    c.save();
    c.translate(627 + s * (357 - 154 * n + 13 * rise), 274 + Math.sin(3 * t + s) * 4);
    c.scale(-s * (1 - 0.42 * n), 1 - 0.23 * n);
    c.rotate(0.05 * s + 0.027 * Math.sin(t * 2 + s));
    const coat = s < 0 ? '#86442c' : '#0e4c53';
    shape(
      c,
      gradient(c, 90, 304, coat, '#101628'),
      -320,
      356,
      -295,
      199,
      -134,
      104,
      35,
      100,
      132,
      186,
      190,
      415
    );
    stroke(c, '#efa368', 4, 35, 100, 132, 186, 190, 415);
    shape(c, '#481e2a', -101, 5, 12, 7, 23, 96, -10, 137, -107, 114);
    oval(c, -32, -19, 108, 128, '#5c2c32');
    shape(c, '#7c3a32', 39, -105, 78, -43, 75, -26, 103, 12, 83, 16, 71, 61, 53, 77, 3, 55);
    stroke(c, '#ffc076', 4, 76, -35, 76, -24, 103, 12, 83, 16, 69, 65, 53, 77);
    shape(c, '#24172b', 61, -34, 81, -26, 65, -25);
    oval(c, -47, -68, 126, 115, '#131524');
    shape(
      c,
      '#111422',
      -146,
      -85,
      -148,
      32,
      -126,
      78,
      -106,
      55,
      -92,
      69,
      -72,
      35,
      -44,
      30,
      -17,
      -18,
      1,
      -28,
      12,
      -8,
      16,
      -38,
      37,
      -71,
      64,
      -51,
      63,
      -73,
      86,
      -61,
      71,
      -124,
      15,
      -170,
      -53,
      -188
    );
    stroke(c, '#ffae69', 3, -51, -188, 15, -170, 71, -124, 86, -61, 63, -73);
    oval(c, -5, -3, 17, 25, '#703633');
    stroke(c, '#c06a44', 2, -15, -9, -8, -19, 0, -15, 5, -2);
    shape(c, coat, -185, 100, -96, 65, 27, 100, 81, 156, -39, 131, -116, 166);
    stroke(c, '#e39558', 3, -165, 96, -96, 65, 27, 100, 81, 156);
    stroke(c, '#16182a', 21, 16, 156, 29, 247, 33, 392);
    c.restore();
  }
  if (rise > 0) {
    const scale = 1 - 0.19 * n,
      w = 188 * scale,
      h = 107 * scale;
    const x = 625 + 25 * (1 - rise) + Math.sin(t * 3) * 2,
      y = 292 + 500 * (1 - rise) + Math.cos(t * 4) * 2;
    c.save();
    c.translate(x, y);
    stroke(c, '#0c313c', 73, 350, 398, w + 17, 99);
    stroke(c, '#aa5738', 48, w + 17, 94, w + 22, 10);
    box(c, '#191629', -w - 20, -h - 17, 2 * w + 40, 2 * h + 34, 19);
    stroke(c, '#ffd087', 2, -w - 8, -h - 17, w + 7, -h - 17);
    c.save();
    c.beginPath();
    c.roundRect(-w, -h, 2 * w, 2 * h, 8);
    c.clip();
    const zoom = scale * (0.42 + 0.14 * ease(t - 2.6));
    c.scale(zoom, zoom);
    c.translate(-645, -268);
    landscape(Math.min(shutter, t));
    c.restore();
    for (const a of [-1, 1])
      for (const b of [-1, 1]) {
        stroke(
          c,
          '#fffff4',
          2,
          a * (w - 39),
          b * (h - 15),
          a * (w - 14),
          b * (h - 15),
          a * (w - 14),
          b * (h - 40)
        );
        stroke(c, '#ffda6d', 2, a * 11, b * 26, a * 26, b * 26, a * 26, b * 11);
      }
    oval(c, w - 38, 0, 17, 17, '#fffffe');
    oval(c, w - 38, 0, 14, 14, '#494053');
    oval(c, w - 38, 0, 12, 12, '#fff3ed');
    c.lineCap = 'round';
    const press = ease((t - 4.13) / 0.27) * (1 - ease((t - shutter) / 0.18));
    stroke(c, '#743432', 27, w + 20, 63, w + 2, 32, w - 16 - press * 21, 18 - 18 * press);
    stroke(c, '#d68152', 16, w + 12, 47, w - 16 - press * 21, 16 - 18 * press);
    c.restore();
    box(
      c,
      'rgba(255,244,211,' + 0.82 * ease((t - shutter + 0.05) / 0.05) * (1 - ease((t - shutter) / 0.35)) + ')',
      0,
      0,
      W,
      H
    );
  }
}

// Aerial tracking shot. Coaches use the tangent of the same winding line
// as the rails. The whole landscape turns beneath the tracking camera.
function flyover(c: Brush, t: number) {
  const u = ease(t / 5.39),
    lead = 394 - t * 204;
  const curve = (x: number) => 133 * Math.sin(x * 0.0029) + 24 * Math.sin(x * 0.006);
  c.save();
  c.translate(660 - 107 * u, 313);
  c.rotate(-0.72 + u * 1.1);
  c.scale(1.36 - u * 0.6, 1.36 - u * 0.6);
  c.translate(-lead, -curve(lead));
  box(c, '#b8894d', -2300, -1550, 4300, 3100);
  const field = ['#c28e42', '#718045', '#af6c36', '#d6a04a', '#979448', '#ebac57'];
  for (let i = -8; i <= 5; i++)
    for (let j = -3; j < 3; j++) {
      const x = i * 285,
        y = j * 410,
        seed = i * 20 + j;
      box(c, field[Math.floor(rand(seed) * 6)], x, y, 280, 404);
      for (let k = 0; k < 20; k++) stroke(c, '#3f3d3027', 4, x + 9 + k * 14, y, x + 9 + k * 14, y + 403);
    }
  // Parallel road and moving vehicles.
  c.beginPath();
  for (let x = -2310; x <= 1850; x += 20) c.lineTo(x, curve(x) + 216);
  c.lineWidth = 62;
  c.strokeStyle = '#e5ac65';
  c.stroke();
  c.lineWidth = 52;
  c.strokeStyle = '#59474a';
  c.stroke();
  c.setLineDash([16, 11]);
  c.strokeStyle = '#ffe5a3';
  c.lineWidth = 2;
  c.stroke();
  c.setLineDash([]);
  for (let i = 0; i < 9; i++) {
    const s = i % 2 ? 1 : -1,
      x = i * 351 - 1560 + s * t * 132;
    c.save();
    c.translate(x, curve(x) + 216 + s * 11);
    c.rotate(Math.atan((curve(x + 8) - curve(x - 8)) / 16) + (s < 0 ? Math.PI : 0));
    box(c, '#28203890', -17, 0, 35, 15, 4);
    box(c, i % 3 === 0 ? '#b5392d' : '#ffebc8', -16, -7, 33, 14, 4);
    box(c, '#28364a', -12, -6, 21, 12, 3);
    box(c, '#cd9e68', -8, -6, 10, 12);
    c.restore();
  }
  for (let j = 0; j < 171; j++) {
    const x = j * 23 - 2210,
      y = curve(x) + (j % 3 ? -74 - rand(j) * 63 : 282 + rand(j) * 79),
      r = 8 + rand(j + 33) * 14;
    shape(c, '#24142e61', x - r, y, x - 53, y + 58, x - 30, y + 63, x + r, y);
    oval(c, x, y, r, r, '#46462f');
    oval(c, x + 3, y - 3, r * 0.82, r * 0.78, '#6d7737');
    oval(c, x + 7, y - 8, r * 0.56, r * 0.5, '#b5a34b');
  }
  c.beginPath();
  for (let x = -2200; x <= 1920; x += 13) c.lineTo(x, curve(x));
  c.lineWidth = 70;
  c.strokeStyle = '#8b6651';
  c.stroke();
  c.lineWidth = 53;
  c.strokeStyle = '#614b4d';
  c.stroke();
  c.setLineDash([3, 7]);
  c.lineWidth = 42;
  c.strokeStyle = '#493744';
  c.stroke();
  c.setLineDash([]);
  for (const side of [-1, 1]) {
    c.beginPath();
    for (let x = -2200; x <= 1920; x += 13) c.lineTo(x, curve(x) + side * 12);
    c.lineWidth = 3;
    c.strokeStyle = '#ffc897';
    c.stroke();
  }
  for (let j = 8; j >= 0; j--) {
    const x = lead + 149 * j,
      y = curve(x);
    c.save();
    c.translate(x, y);
    c.rotate(Math.atan((curve(x + 72) - curve(x - 72)) / 144));
    shape(c, '#28172f99', -71, -10, -101, 34, 42, 34, 74, 6, 62, -11);
    box(c, '#181932', -84, -8, 170, 16);
    box(c, '#153a64', -72, -19, 144, 38, j === 0 ? 9 : 4);
    box(c, j === 0 ? '#2a6783' : '#d8cab5', -69, -16, 138, 32, 5);
    box(c, '#ffdf95', -63, -18, 130, 3);
    if (j === 0) {
      box(c, '#142243', -57, -14, 11, 28, 4);
      box(c, '#ffc665', -61, -12, 4, 24);
      for (let k = 0; k < 3; k++) oval(c, -25 + k * 29, 0, 11, 11, '#1e3552');
      glow(c, -73, 0, 26, '#ffa750bd');
    } else {
      for (let k = 0; k < 3; k++) box(c, '#8a7974', -51 + k * 44, -10, 18, 20, 2);
      box(c, '#fff2db', -48, -10, 15, 16);
    }
    c.restore();
  }
  c.restore();
  glow(c, 1080 - u * 182, 27, 421, '#ffb94759');
}

function outskirts(c: Brush, t: number, n: number) {
  dawn(c, t, 302, 'city');
  for (let band = 0; band < 3; band++) {
    const w = 33 + band * 14,
      y = 356 + band * 41;
    box(c, ['#bb6462', '#784464', '#421f42'][band], 0, y - 4, W, H - y + 4);
    for (let i = 0; i < 48; i++) {
      const x = ((w * i + (15 + band * 25) * t) % (48 * w)) - 145,
        h = 23 + rand(i * 33 + band) * 62;
      if (x > W || x < -w) continue;
      box(c, ['#c37469', '#935269', '#673959'][band], x, y - h, w, h);
      box(c, '#ffc7789c', x + w * 0.72, y - h, w * 0.28, h);
      box(c, '#603759', x - 1, y - h - 2, w + 2, 4);
      for (let k = 0; k < 4; k++)
        for (let j = 0; j < Math.floor(h / 15); j++) {
          box(
            c,
            rand(i + j * k) > 0.75 ? '#ffc678' : '#49274385',
            x + k * w * 0.21 + 4,
            y - h + 9 + 13 * j,
            w * 0.109,
            6
          );
        }
    }
  }
  flock(c, t, 621, 121, 0.81);
  for (let i = 0; i < 23; i++) {
    const x = ((i * 89 + t * 118) % 2047) - 100,
      y = 488 - 33 * rand(i + 21);
    stroke(c, '#321e35', 6, x, y - 72, x, y + 16);
    oval(c, x, y - 93, 15, 62, '#302139');
    oval(c, x - 4, y - 93, 10, 54, '#4d2c42');
  }
  box(c, gradient(c, 470, H, '#8e4851', '#2c1b37', '#161529'), 0, 468, W, 190);
  for (let i = 0; i < 39; i++) {
    const x = ((t * 516 + i * 319) % 1450) - 140,
      y = 485 + rand(i) * 113;
    stroke(c, '#ffac6646', 2, x, y, x + 39 + rand(i + 24) * 82, y);
  }
  // Push into the town sign as the train runs alongside it.
  const u = ease(t / 5.4);
  c.save();
  c.translate(627 + (t - 2.63) * (66 - n * 41), 329 + 8 * u);
  const scale = (0.72 + 0.45 * u) * (1 - 0.31 * n);
  c.scale(scale, scale);
  for (const side of [-1, 1]) {
    box(c, '#1d1830', side * 181 - 8, 32, 16, 204);
    box(c, '#ef9867', side * 181 - 8, 32, 3, 204);
  }
  box(c, '#2a1e37', -254, -77, 508, 168, 9);
  box(c, '#ffda8b', -253, -82, 506, 161, 8);
  box(c, gradient(c, -75, 75, '#1b4c69', '#122341'), -248, -77, 496, 151, 6);
  lettering(c, 'Т А Р А З', '700 77px Oswald, sans-serif', 0, 6, '#fff6d6');
  lettering(c, 'T A R A Z    •    Q A Z A Q S T A N', 'bold 16px monospace', 0, 47, '#ffce76');
  glow(c, -187, -59, 130, '#ff9d4d59');
  c.restore();
  glow(c, 536, 172, 228, '#ffbd7166');
  const pillar = (t - 5.43) * 4400;
  if (t > 5.12) box(c, '#101426', pillar, 0, W, H);
}

export function drawSouthbound(c: Brush, t: number, n: number) {
  if (t < NIGHT) message(c, t - TABLE, n);
  else if (t < TUNNEL) night(c, t - NIGHT);
  else if (t < SUNRISE) tunnel(c, t - TUNNEL);
  else if (t < STEPPE) viaduct(c, t - SUNRISE, n);
  else if (t < SNAPSHOT) herd(c, t - STEPPE, n);
  else if (t < AERIAL) photo(c, t - SNAPSHOT, n);
  else if (t < OUTSKIRTS) flyover(c, t - AERIAL);
  else outskirts(c, t - OUTSKIRTS, n);
}
