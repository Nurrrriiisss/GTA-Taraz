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
  flock,
  coaches,
} from './reelArt';

// Snow line, scree and shadow faces share one profile. Near slopes move
// faster than the peaks, so the valley stays fixed in the distance.
type View = 'valley' | 'lake' | 'plain' | 'city';
function summits(c: Brush, drift: number, y: number, view: View) {
  const dusk = view === 'city';
  const off = { valley: 0, lake: -174, plain: 137, city: -71 }[view];
  const scale = { valley: 1, lake: 1.17, plain: 0.54, city: 0.84 }[view];
  const peaks = [
    [-200, 89],
    [8, 132],
    [123, 75],
    [310, 145],
    [488, 56],
    [592, 91],
    [735, 64],
    [917, 167],
    [1107, 121],
    [1260, 74],
    [1500, 176],
  ];
  const base = dusk ? '#68466a' : '#78759f',
    snow = dusk ? '#ffa984' : '#fff0d1';
  for (let i = 0; i < peaks.length; i++) {
    const x = peaks[i][0] + drift + off,
      h = peaks[i][1] * scale,
      top = y - h;
    const f = (k: number) =>
      top +
      Math.abs(k) * h * 0.87 +
      Math.abs(k) * 13 * Math.sin(k * 28 + i) +
      7 * rand(k * 39) +
      8 * Math.sin(k * 19 + i);
    const point = (k: number) => [x + 214 * k, f(k)];
    const line: number[] = [];
    for (let j = -32; j <= 32; j++) line.push(...point(j / 32));
    shape(
      c,
      gradient(c, top, y, base, dusk ? '#e3887f' : '#efb0a4'),
      ...line,
      x + 215,
      y + 12,
      x - 215,
      y + 12
    );
    const light = i % 2 ? 1 : -1;
    for (let j = -18; j < 18; j++) {
      const k = j / 32,
        depth = rand(i * 28 + j);
      const a = point(k),
        b = point(k + 0.034);
      const shade = j * light > 0 ? '#503c7138' : '#ffc59350';
      const dx = x + k * 363 + 56 * depth - 24;
      const ledge = a[1] + 0.48 * (y - a[1]);
      shape(c, shade, ...a, ...b, dx + depth * 21, ledge, dx + k * 51, y + 4, dx - depth * 41, ledge + 19);
      shape(c, shade, ...b, dx + depth * 21, ledge, dx - 15, ledge + 11);
      if (h > 80 && Math.abs(k) < 0.42)
        shape(
          c,
          j * light > 0 ? '#ead7ddaa' : snow,
          ...a,
          ...b,
          a[0] + k * 67 - 9 * depth,
          a[1] + (1 - Math.abs(k) * 2) * (12 + depth * 45)
        );
    }
  }
}
export function ridge(c: Brush, t: number, y: number, amp: number, fill: string, phase: number) {
  c.beginPath();
  c.moveTo(-3, H);
  for (let x = -3; x < W + 6; x += 5) {
    const dx = x - t + phase * 260;
    c.lineTo(
      x,
      y +
        amp *
          (Math.sin(dx * 0.011) +
            0.42 * Math.sin(dx * 0.027) +
            0.17 * Math.sin(dx * 0.06) +
            0.065 * Math.sin(dx * 0.134))
    );
  }
  c.lineTo(W + 6, H);
  c.fillStyle = fill;
  c.fill();
}

export function dawn(c: Brush, t: number, y: number, view: View = 'valley') {
  const dusk = view === 'city';
  box(
    c,
    gradient(
      c,
      0,
      y,
      ...(dusk
        ? ['#765975', '#e68777', '#ffc47c', '#ffd99a']
        : view === 'lake'
          ? ['#235087', '#729bb2', '#ffb281', '#ffe4b8']
          : view === 'plain'
            ? ['#6b4066', '#dd7664', '#ffb456', '#fff2af']
            : ['#302c66', '#a55582', '#ff9475', '#ffdf9b'])
    ),
    0,
    0,
    W,
    H
  );
  const sx = { valley: 775, plain: 435, lake: 853, city: 583 }[view] + t * 4,
    sy = y - (dusk ? 112 : 73) - 3 * t;
  glow(c, sx, sy, 265, '#ffbe5fe6');
  oval(c, sx, sy, 42, 42, '#fff8c8');
  for (let i = 0; i < 36; i++) {
    const x = ((rand(i) * 1660 + t * (3 + (i % 8))) % 1660) - 250,
      h = 41 + rand(i - 25) * (y - 95);
    const w = 271 * rand(32 + i) + 42;
    shape(
      c,
      '#ffe5ce35',
      x,
      h,
      x + w * 0.3,
      h - 3,
      x + w * 0.4,
      h - 6,
      x + w * 0.6,
      h - 6,
      x + w * 0.67,
      h - 3,
      x + w,
      h - 2,
      x + w * 0.56,
      h + 3
    );
  }
  summits(c, t * 4, y, view);
  ridge(c, t * 9, y - 22, 17, dusk ? '#9f5267' : '#965c82', 2);
  ridge(c, t * 20, y + 14, 23, dusk ? '#743e5a' : '#583c63', 4);
  glow(c, sx, sy + 8, 180, '#ffbc5ea0');
}

// Long lens across the water. The reflection is cut into animated ripples.
export function viaduct(c: Brush, t: number, n: number) {
  const k = ease(t / 5.4);
  c.save();
  c.translate(627, 305);
  c.scale(1.13 - 0.13 * k, 1.13 - 0.13 * k);
  c.translate(-627, -305);
  dawn(c, t, 332);
  const water = 448;
  box(c, gradient(c, water, H, '#ef9f8b', '#95547d', '#3e3058'), 0, water, W, H - water);
  for (let i = 0; i < 218; i++) {
    const y = water + rand(i) * 162;
    const x = i < 80 ? 777 + 4 * t + (rand(i + 31) - 0.5) * (y - water + 40) * 1.8 : W * rand(751 + i);
    stroke(
      c,
      i < 80 ? '#ffedb3b0' : '#ffcb994a',
      1.6,
      x + 5 * Math.sin(t * 3 + i),
      y,
      x + 12 + rand(i + 22) * 36,
      y
    );
  }
  const shift = t * 16;
  for (let i = -2; i < 10; i++) {
    const x = i * 165 + shift;
    shape(c, '#30213f', x - 12, 394, x + 12, 394, x + 20, 457, x - 19, 457);
    shape(c, '#e17e65', x + 11, 395, x + 14, 399, x + 21, 457, x + 16, 457);
    for (let j = 0; j < 17; j++) {
      const u = x + 6 * Math.sin(j * 7 + t * 5);
      stroke(c, '#36213c84', 3, u - 20, 460 + j * 4, u + 19, 460 + j * 4);
    }
    stroke(c, '#231b34', 6, x, 411, x + 41, 385, x + 83, 411, x + 124, 385, x + 165, 411);
    stroke(c, '#231b34', 4, x, 411, x + 166, 411);
    stroke(c, '#221d39', 3, x, 384, x, 310, x - 18, 323, x + 4, 323);
  }
  box(c, '#16152e', 0, 382, W, 8);
  stroke(c, '#fdb875', 2, 0, 383, W, 383);
  stroke(c, '#332646', 1, 0, 317, W, 317);
  c.save();
  const front = 819 - 171 * t + n * (54 * t - 93);
  c.translate(front, 382);
  c.scale(0.49, 0.49);
  coaches(c, t, 9);
  c.restore();
  flock(c, t, 462, 208, 0.78);
  for (let j = 0; j < 2; j++) {
    const sign = j ? 1 : -1,
      dx = sign * 63 * t;
    shape(
      c,
      '#1c1833',
      627 + sign * 780,
      250,
      627 + sign * 482 + dx,
      390,
      627 + sign * 240 + dx,
      500,
      627 + sign * 90 + dx,
      630,
      627 + sign * 780,
      630
    );
  }
  c.restore();
  // Expose the frame from white as we leave the tunnel.
  box(c, 'rgba(255,229,174,' + 0.89 * (1 - ease(t / 0.51)) + ')', 0, 0, W, H);
}

// A two-beat suspension phase and four independently planted hooves.
function horse(c: Brush, time: number, x: number, y: number, z: number, dark: string, rim: string) {
  const stride = time * 2 * Math.PI * 1.76;
  c.save();
  c.translate(x, y);
  c.scale(z, z);
  oval(c, 10, 3, 117, 7, '#311d3680');
  const rise = 5 * Math.sin(stride) - 4 * Math.cos(2 * stride);
  for (let i = 0; i < 12; i++) {
    const p = (rand(i) + time * 1.76) % 1;
    oval(
      c,
      53 + p * 160,
      -p * (12 + rand(i + 4) * 20),
      5 + p * 22,
      4 + p * 8,
      'rgba(255,196,130,' + (1 - p) * 0.16 + ')'
    );
  }
  c.lineCap = 'round';
  c.lineJoin = 'round';
  for (const rear of [true, false])
    for (const side of [-1, 1]) {
      const phase = stride + (rear ? 2.63 : 0) + side * 0.68,
        a = Math.sin(phase),
        flex = Math.max(0, -Math.cos(phase));
      const hip = rear ? 40 : -40,
        knee = hip + (rear ? -13 : 2) + a * 22 - flex * 9,
        toe = hip + a * 45;
      const footY = -3 - 31 * flex,
        joint = toe + (rear ? 10 : 19) * flex - 3;
      const coat = side === -1 ? '#311b32' : dark;
      stroke(c, coat, 17, hip, -62 + rise, knee, -35 + rise * 0.4 - flex * 13);
      stroke(c, coat, 8, knee, -35 + rise * 0.4 - flex * 13, joint, footY - 10, toe, footY);
      stroke(c, '#24172d', 6, toe, footY, toe - 6, footY - 1);
    }
  c.translate(0, rise);
  // Tail and mane stream behind the body.
  for (let i = 0; i < 5; i++) {
    const v = 4.7 * i + 6 * Math.sin(stride + i * 0.35);
    stroke(
      c,
      '#30182d',
      6 - i,
      46,
      -77,
      69,
      -80,
      94,
      -63 + v * 0.6,
      111,
      -64 + v,
      136,
      -63 + v + 6 * Math.sin(time * 19)
    );
  }
  oval(c, 0, -66, 57, 21, dark);
  oval(c, 41, -67, 24, 23, dark);
  oval(c, -40, -66, 21, 26, dark);
  c.save();
  c.translate(-40, -66);
  c.rotate(0.09 * Math.sin(stride + 0.6));
  shape(c, dark, -19, 4, -38, -30, -29, -56, -15, -51, 16, -15);
  shape(c, '#24152c', -35, -53, -19, -57, 10, -39, -7, -41, 18, -23, -1, -30, 10, -12, -18, -32);
  shape(
    c,
    dark,
    -23,
    -47,
    -40,
    -60,
    -49,
    -68,
    -47,
    -56,
    -58,
    -52,
    -75,
    -24,
    -70,
    -16,
    -59,
    -18,
    -45,
    -28,
    -30,
    -24
  );
  stroke(c, rim, 2.2, -69, -30, -57, -51, -47, -55, -49, -66);
  oval(c, -52, -43, 2, 1.4, '#ffdc90');
  c.restore();
  stroke(c, rim, 2, -29, -86, 4, -86, 35, -90, 51, -89, 65, -80);
  c.restore();
}

export function herd(c: Brush, t: number, n: number) {
  dawn(c, t, 319, 'plain');
  ridge(c, t * 42, 333, 11, '#b66055', 3);
  box(c, gradient(c, 354, H, '#faab5f', '#ce673f', '#703942', '#341f34'), 0, 354, W, H);
  flock(c, t, 570, 131, 0.75);
  for (let j = 0; j < 3; j++) {
    for (let i = 0; i < 77; i++) {
      const x = ((rand(300 + i) * 1430 + t * (165 + j * 173)) % 1430) - 142,
        y = 373 + j * 77 + rand(i) * 60;
      stroke(c, ['#8c443972', '#662f3d63', '#27172e73'][j], 1 + j, x, y, x + 12 + rand(i) * 49, y - 1);
    }
    if (j === 0) {
      horse(c, t + 0.2, 250 + 50 * n + 42 * t, 392, 0.71, '#773537', '#ffd887');
      horse(c, t + 0.32, 1130 - 61 * t - 90 * n, 405, 0.82, '#6b303e', '#fcab66');
    }
    if (j === 1) horse(c, t, 731 - 41 * t, 469, 1.37, '#391e32', '#ffb15e');
  }
  for (let i = 0; i < 140; i++) {
    const x = ((rand(i + 141) * 1500 + t * 846) % 1500) - 120,
      y = 527 + rand(i + 11) * 116;
    shape(c, '#2c1a36a6', x, y, x + 59, y - 20 - rand(i) * 52, x + 17, y + 4);
  }
  glow(c, 795, 280, 247, '#ffb14c63');
}
