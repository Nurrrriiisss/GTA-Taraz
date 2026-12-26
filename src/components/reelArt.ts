export type Brush = CanvasRenderingContext2D;
export const W = 1254,
  H = 627;
export const clamp = (v: number) => Math.max(0, Math.min(1, v));
export function ease(v: number) {
  v = clamp(v);
  return v * v * (3 - 2 * v);
}

export function oval(c: Brush, x: number, y: number, rx: number, ry: number, color: string) {
  c.fillStyle = color;
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  c.fill();
}
export function shape(c: Brush, color: string | CanvasGradient, ...points: number[]) {
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(points[0], points[1]);
  for (let i = 2; i < points.length; i += 2) c.lineTo(points[i], points[i + 1]);
  c.closePath();
  c.fill();
}
export function stroke(c: Brush, color: string, w: number, ...points: number[]) {
  c.strokeStyle = color;
  c.lineWidth = w;
  c.beginPath();
  c.moveTo(points[0], points[1]);
  for (let i = 2; i < points.length; i += 2) c.lineTo(points[i], points[i + 1]);
  c.stroke();
}
export function glow(c: Brush, x: number, y: number, r: number, color: string) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, 'transparent');
  c.save();
  c.globalCompositeOperation = 'lighter';
  c.fillStyle = g;
  c.fillRect(x - r, y - r, 2 * r, 2 * r);
  c.restore();
}
export function gradient(c: Brush, from: number, to: number, ...colors: string[]) {
  const g = c.createLinearGradient(0, from, 0, to);
  colors.forEach((s, i) => g.addColorStop(i / (colors.length - 1), s));
  return g;
}

export function coaches(c: Brush, t: number, count = 5) {
  for (let i = 0; i < count; i++) {
    c.save();
    c.translate(i * 336, 0);
    c.fillStyle = '#141525';
    c.fillRect(28, -23, 326, 13);
    for (const x of [54, 80, 243, 269]) {
      oval(c, x, -11, 12, 12, '#12101f');
      oval(c, x, -11, 7, 7, '#615566');
      const a = t * 48 + x;
      stroke(
        c,
        '#2a2839',
        3,
        x - 6 * Math.cos(a),
        -11 - 6 * Math.sin(a),
        x + 6 * Math.cos(a),
        -11 + 6 * Math.sin(a)
      );
    }
    if (i === 0) {
      shape(
        c,
        gradient(c, -90, -12, '#5f9aba', '#185077', '#0c213e'),
        0,
        -17,
        1,
        -54,
        31,
        -92,
        309,
        -92,
        326,
        -78,
        326,
        -15,
        23,
        -15
      );
      shape(c, '#111b33', 10, -56, 34, -86, 83, -86, 82, -56);
      shape(c, '#f6ae6a', 19, -59, 38, -83, 48, -83, 35, -59);
      shape(c, '#ffb94e', 4, -43, 76, -43, 92, -35, 325, -35, 325, -29, 84, -29, 70, -37, 4, -37);
      c.fillStyle = '#20283b';
      c.fillRect(110, -99, 155, 7);
      for (let j = 0; j < 6; j++) stroke(c, '#152840', 3, 143, -78 + j * 5, 276, -78 + j * 5);
      stroke(c, '#252339', 3, 151, -99, 114, -118, 172, -131);
      stroke(c, '#151426', 4, 150, -131, 191, -131);
      stroke(c, '#ffdfa1', 2, 32, -92, 304, -92);
      stroke(c, '#fff4c7', 8, 5, -49, 17, -49);
      shape(
        c,
        gradient(c, -64, -21, '#fff7c127', '#ffdf9720', '#ffef9601'),
        5,
        -52,
        -294,
        -76,
        -301,
        -14,
        5,
        -45
      );
      glow(c, 8, -49, 57, '#ffaf5785');
      c.font = 'bold 11px monospace';
      c.textAlign = 'center';
      c.fillStyle = '#ffe9c8';
      c.fillText('QAZAQSTAN', 112, -54);
    } else {
      c.fillStyle = gradient(
        c,
        -91,
        -14,
        '#476e90',
        '#24466e',
        '#efc495',
        '#ffc684',
        '#bec2bd',
        '#23517c',
        '#123250'
      );
      c.fillRect(0, -91, 325, 76);
      c.fillStyle = '#13243f';
      c.fillRect(0, -79, 325, 39);
      for (let j = 0; j < 10; j++) {
        const x = 13 + j * 31;
        c.fillStyle = j % 4 === 0 ? '#765256' : '#ffc778';
        c.fillRect(x, -73, 22, 22);
        c.fillStyle = '#e4905e';
        c.fillRect(x, -73, 5, 22);
        oval(c, x + 14, -56, 4, 5, '#483146');
        c.fillStyle = '#463047';
        c.fillRect(x + 8, -53, 13, 3);
      }
      stroke(c, '#ffb63c', 4, 0, -35, 325, -35);
      stroke(c, '#ada2a0', 4, 0, -91, 324, -91);
    }
    c.restore();
  }
}

// Stable variations for scenery, so scrubbing and frame-rate changes never flicker.
export const rand = (i: number) => {
  const s = Math.sin(173.4 * i + 19.18) * 92837.639;
  return s - Math.floor(s);
};
export function box(
  c: Brush,
  color: string | CanvasGradient,
  x: number,
  y: number,
  w: number,
  h: number,
  r = 0
) {
  c.fillStyle = color;
  if (!r) return c.fillRect(x, y, w, h);
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fill();
}
export function lettering(c: Brush, text: string, font: string, x: number, y: number, color: string) {
  c.textAlign = 'center';
  c.font = font;
  c.fillStyle = color;
  c.fillText(text, x, y);
}
export function flock(c: Brush, t: number, x: number, y: number, size = 1) {
  for (let i = 0; i < 10; i++) {
    const bx = x + 48 * i * size - t * (52 + i * 0.6) * size,
      by = y + size * (Math.abs(5 - i) * 12 + Math.sin(i * 2.7) * 18 - 10 * t);
    const wing = (3 + 6 * Math.sin(t * 5 + i * 8)) * size,
      w = (10 + 5 * rand(i)) * size;
    c.beginPath();
    c.moveTo(bx - w, by - wing);
    c.quadraticCurveTo(bx - w * 0.25, by - 5 * size, bx, by);
    c.quadraticCurveTo(bx + w * 0.25, by - 5 * size, bx + w, by - wing);
    c.strokeStyle = '#292039';
    c.lineWidth = size * 2.4;
    c.stroke();
  }
}
