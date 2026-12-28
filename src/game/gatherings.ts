// People who stand still: friends in conversation, and somebody waiting alone at the kerb.
// Like the walkers they need no memory. Where they are and who speaks follows from the clock.

export interface Chat {
  /** The middle of the circle. */
  x: number;
  z: number;
  seat: number;
  size: number;
  group: number;
}
export interface Stay {
  yaw: number;
  chat?: Chat;
}
type Spot = { x: number; z: number; stay: Stay };
/** A line along a pavement, as crowd.ts traces them. */
interface Line {
  x: number;
  z: number;
  dx: number;
  dz: number;
  len: number;
  id: number;
}

/** Small whole numbers from a seed. */
export function pick(a: number, b: number) {
  let n = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x1b873593, 0xcc9e2d51);
  n ^= n >>> 15;
  n = Math.imul(n, 0x2c1b3c6d);
  return (n ^ (n >>> 13)) >>> 0;
}
/** The word goes round every few seconds, in every group at its own time. */
export function speaks(c: Chat, time: number) {
  const pace = 3.1 + (c.group % 5) * 0.45;
  return pick(c.group, Math.floor(time / pace + c.group * 0.37)) % c.size === c.seat;
}

/**
 * Find places beside the pavements. `clear` tells whether somebody can stand at a point. The first
 * lines cross the station square, where most people meet.
 */
export function gather(lines: readonly Line[], busy: number, clear: (x: number, z: number) => boolean): Spot[] {
  const spots: Spot[] = [];
  for (const l of lines) {
    const n = pick(l.id, 3),
      group = l.id < busy || n % 7 === 0,
      alone = !group && n % 7 === 1;
    if ((!group && !alone) || l.len < 4) continue;
    const along = l.len * (0.25 + ((n >>> 5) % 50) / 100);
    // To one side of the way, so that others get past.
    for (const side of n & 16 ? [1, -1] : [-1, 1]) {
      const aside = side * (alone ? 0.95 : 1.42),
        x = l.x + l.dx * along - l.dz * aside,
        z = l.z + l.dz * along + l.dx * aside;
      if (!clear(x, z)) continue;
      if (alone) {
        // Looking at the street, more or less.
        const out = Math.atan2(l.dz * side, -l.dx * side);
        spots.push({ x, z, stay: { yaw: out + (((n >>> 9) % 100) / 100 - 0.5) * 1.6 } });
        break;
      }
      const size = (n >>> 11) % 5 < 3 ? 2 : 3,
        radius = size === 2 ? 0.5 : 0.62,
        turn = ((n >>> 14) % 628) / 100,
        seats = Array.from({ length: size }, (_, i) => {
          const a = turn + (i * Math.PI * 2) / size + (((n >>> (16 + i * 3)) % 7) - 3) * 0.05;
          return { x: x + Math.sin(a) * radius, z: z + Math.cos(a) * radius, yaw: a + Math.PI };
        });
      if (!seats.every((s) => clear(s.x, s.z))) continue;
      seats.forEach((s, seat) => spots.push({ x: s.x, z: s.z, stay: { yaw: s.yaw, chat: { x, z, seat, size, group: l.id } } }));
      break;
    }
  }
  return spots;
}
