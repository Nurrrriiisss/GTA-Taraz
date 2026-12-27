import { TARAZ_RAILWAY_PATH as rail } from './tarazMapData';
const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(n, b));
const segments = rail.slice(1).map((p, i) => {
  const a = rail[i],
    dx = p.x - a.x,
    dz = p.z - a.z;
  return { a, dx, dz, len: Math.hypot(dx, dz), yaw: Math.atan2(-dz, dx) };
});
export const routeLength = segments.reduce((total, seg) => total + seg.len, 0);
export const stationMetres = segments[0].len + segments[1].len;
export function railPoint(metres: number) {
  for (const [i, k] of segments.entries()) {
    if (metres <= k.len || i === segments.length - 1) {
      return { x: k.a.x + (k.dx * metres) / k.len, z: k.a.z + (k.dz * metres) / k.len, yaw: k.yaw };
    }
    metres -= k.len;
  }
  throw Error('Empty railway');
}
// Westbound service. Brake and accelerate over eight seconds on each side of a short stop.
// The return to the east end is outside the rendered area, beyond the city limits.
export function trainDistance(t: number) {
  const speed = 24,
    approach = 8,
    dwell = 5,
    extra = 1250;
  const departure = (stationMetres + extra) / speed + approach / 2;
  const period = (routeLength + 2 * extra) / speed + approach + dwell;
  const u = ((((t + period - departure) % period) + period) % period) - (period - departure);
  const elapsed = u < 0 ? Math.max(0, -u - dwell) : u;
  const dist =
    elapsed < approach ? (speed * elapsed * elapsed) / (2 * approach) : speed * (elapsed - approach / 2);
  return stationMetres + (u < 0 ? dist : -dist);
}
export function railDistance(x: number, z: number) {
  let d = Infinity;
  for (const { a, dx, dz, len } of segments) {
    const t = clamp(((x - a.x) * dx + (z - a.z) * dz) / (len * len), 0, 1);
    d = Math.min(d, Math.hypot(x - a.x - t * dx, z - a.z - t * dz));
  }
  return d;
}
// Keep nearby vehicles and the player clear of the passing consist. The carriages
// follow the line individually, so use their local tangents at bends.
/** The middle of the train is asked for by every wheel of every car, and is the same for all of them. */
const lately = { metres: NaN, at: { x: 0, z: 0, yaw: 0 } };
/** Where a wagon has pushed something aside. (nx, nz) points away from the train. */
export interface TrainTouch {
  /** Middle of the wagon and the way it stands. */
  x: number;
  z: number;
  yaw: number;
  nx: number;
  nz: number;
  speed: number;
  shift: number;
}
export function separateExpress(
  body: { x: number; z: number; y: number; vx: number; vz: number },
  radius: number,
  metres: number
): TrainTouch | null {
  if (body.y > 4.8) return null;
  if (metres !== lately.metres) {
    lately.metres = metres;
    lately.at = railPoint(metres);
  }
  const mid = lately.at;
  let touch: TrainTouch | null = null;
  if (Math.abs(mid.x - body.x) > 59 || Math.abs(mid.z - body.z) > 59 || Math.hypot(mid.x - body.x, mid.z - body.z) > 59) return null;
  for (const offset of [-36, -17.5, 2.1, 21.7, 41.3]) {
    const p = railPoint(metres + offset),
      c = Math.cos(p.yaw),
      s = Math.sin(p.yaw);
    const dx = body.x - p.x,
      dz = body.z - p.z;
    const along = dx * c - dz * s,
      across = dx * s + dz * c;
    if (Math.abs(along) > 9.86 + radius || Math.abs(across) > 1.81 + radius) continue;
    const shift = (across < 0 ? -1 : 1) * (1.81 + radius) - across;
    body.x += s * shift;
    body.z += c * shift;
    const approach = body.vx * s + body.vz * c;
    touch = { x: p.x, z: p.z, yaw: p.yaw, nx: s * Math.sign(shift), nz: c * Math.sign(shift), speed: Math.max(0, -approach * Math.sign(shift)), shift: Math.abs(shift) };
    if (approach * shift < 0) {
      body.vx -= s * approach;
      body.vz -= c * approach;
    }
  }
  return touch;
}
