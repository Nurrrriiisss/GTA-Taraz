import { MathUtils, Vector3, type PerspectiveCamera } from 'three';
import { currentRoom } from '../interiors';
import { collisionIndex } from '../spatial';
import { inWater } from '../talas';
import type { WorldSimState } from '../vehiclePhysics';
import { Spring, Turning } from './settle';

// The camera behind Nurislam. Everything it does runs on springs without overshoot: it lets him
// turn first and swings round after him, falls back a little when he runs, slides in front of walls
// and eases out again. It is the same at any frame rate.

const smooth = MathUtils.smoothstep,
  lerp = MathUtils.lerp;
export interface View {
  dt: number;
  /** The wide view of the C key. */
  wide: boolean;
  /** The mouse turns the camera at this moment. */
  dragging: boolean;
  /** Sights up on foot: camera over the right shoulder. Direction of the barrel upwards, radians. */
  sights: number | null;
  /** Beat of the steps, how much of it is a sprint, and the dip of a landing in metres. */
  beat: number;
  sprint: number;
  dip: number;
  /** Distance to the first wall along a direction, or Infinity. */
  wall: (from: Vector3, direction: Vector3, length: number) => number;
}
const _from = new Vector3(),
  _way = new Vector3(),
  _eye = new Vector3(),
  _aim = new Vector3();

export class ChaseCamera {
  readonly pos = new Vector3();
  readonly target = new Vector3();
  /** Turned by hand, against the direction behind the player: sideways and up. */
  orbitYaw = 0;
  orbitPitch = 0;
  /** Too close to show the player. */
  inside = false;
  private idleTime = 0;
  private heading = new Turning(0, 0.1);
  private x = new Spring(0, 0.04);
  private z = new Spring(0, 0.04);
  private lift = new Spring(0, 0.06);
  private distance = new Spring(4.85, 0.16);
  private pitch = new Spring(0.245, 0.14);
  private base = new Spring(1.1, 0.14);
  private ahead = new Spring(3, 0.12);
  private look = new Spring(1.55, 0.12);
  private free = new Spring(1, 0.1);
  private zoom = new Spring(55, 0.11);
  private sight = new Spring(0, 0.045);
  private bob = new Spring(0, 0.12);
  private clock = 0;
  private roll = 0;
  private fresh = true;

  /** Start behind the player without a flight from the old place. */
  snap() {
    this.fresh = true;
  }
  /** The mouse or a finger has moved the camera. */
  touched() {
    this.idleTime = 0;
  }

  update(sim: WorldSimState, v: View) {
    const p = sim.player,
      { dt } = v,
      b = p.boarding,
      car = sim.vehicles.find((c) => c.id === (p.inVehicleId ?? (b && b.act === 'enter' && b.stage !== 'go' ? b.car : null))),
      bus = car?.specId === 'city_bus',
      swim = inWater(p),
      fly = sim.street.flight.jetpack || sim.street.flight.canopy,
      speed = Math.hypot(p.vx, p.vz),
      run = car ? 0 : smooth(speed, 1, 6),
      fast = car ? 0 : smooth(speed, 6.4, 11);
    if (car && speed > 4.5 && !v.dragging) {
      this.idleTime += dt;
      if (this.idleTime > 2.2) {
        const back = Math.exp(-2.2 * dt);
        this.orbitYaw *= back;
        this.orbitPitch *= back;
      }
    } else this.idleTime += dt;
    // Far away all of a sudden: a respawn or a loaded game.
    const x = car?.x ?? p.x,
      z = car?.z ?? p.z;
    if (Math.hypot(x - this.x.x, z - this.z.x) > 28) this.fresh = true;
    const all = (s: Spring, goal: number, half?: number) => (this.fresh ? s.set(goal) : s.to(goal, dt, half));

    // While he walks round a car to its door the camera waits.
    const heading = b?.stage === 'go' ? this.heading.x : (car?.yaw ?? p.yaw);
    if (v.sights !== null) this.heading.set(heading);
    else all(this.heading, heading, car ? 0.085 : p.tumble ? 0.5 : b ? 0.24 : 0.105 - 0.025 * fast);
    const yaw = this.heading.x + this.orbitYaw,
      fx = Math.sin(yaw),
      fz = Math.cos(yaw);
    // Somebody getting in is followed into the car, not cut to it.
    const join = b && b.stage !== 'go' ? 0.16 : car ? 0.03 : 0.036;
    const ax = all(this.x, x, join),
      az = all(this.z, z, join);
    const high = p.y,
      lift = all(this.lift, car ? car.y * 0.65 : high < 2.5 ? high * 0.55 : high - 1.1, high > 2.5 ? 0.03 : 0.07);
    const room = !car && currentRoom(p);
    const distance = all(
      this.distance,
      bus
        ? v.wide
          ? 20
          : 15
        : v.wide
          ? car
            ? 14
            : 7.5
          : swim
            ? 4.45
            : car
              ? 9.25 + Math.min(5, speed * 0.13)
              : fly
                ? 7.6
                : 4.85 + 0.2 * run + 0.75 * fast - (room ? 0.5 : 0),
      car ? 0.2 : 0.17
    );
    const pitch = MathUtils.clamp(
        all(this.pitch, v.wide ? 0.46 : swim ? 0.173 : car ? 0.31 : 0.245 - 0.03 * fast) + this.orbitPitch,
        0.08,
        1.05
      ),
      base = all(this.base, bus ? 2.5 : 1.1);
    const flat = distance * Math.cos(pitch),
      eyes = lerp(1.4, 2.55, smooth(base, 1.1, 2.5));
    // The arm starts at his head and must not pass through anything.
    _from.set(ax, eyes + lift, az);
    this.pos.set(ax - fx * flat, distance * Math.sin(pitch) + base + lift, az - fz * flat);
    _way.subVectors(this.pos, _from);
    const length = _way.length();
    _way.divideScalar(length || 1);
    const margin = car ? 0.8 : 0.32,
      least = car ? 2.6 : 0.16,
      hit = Math.min(v.wall(_from, _way, length), this.whiskers(sim, length));
    const open = hit < length ? Math.max(least, hit - margin) / length : 1;
    all(this.free, open, open < this.free.x ? 0.018 : 0.17);
    this.pos.copy(_from).addScaledVector(_way, length * Math.min(1, this.free.x));
    this.inside = !car && length * this.free.x < 0.93;

    const ahead = all(this.ahead, Math.abs(this.orbitYaw) > 0.15 ? 1.2 : car ? 7 : 3),
      look = all(this.look, swim ? 0.29 : bus ? 2.42 : car ? 1.9 : 1.55);
    this.target.set(ax + fx * ahead, look + lift, az + fz * ahead);

    // A hint of the steps while he sprints, and of the knees when he lands.
    const step = this.bob.to(v.sprint * fast * (p.isGrounded ? 1 : 0), dt),
      beat = v.beat * Math.PI * 2;
    const up = 0.015 * step * Math.cos(beat * 2) + v.dip * 0.3,
      aside = 0.012 * step * Math.sin(beat);
    this.pos.y += up;
    this.pos.x += fz * aside;
    this.pos.z -= fx * aside;
    this.target.y += up * 0.6;
    this.roll = 0.0026 * step * Math.sin(beat);

    // Sights up: over the right shoulder, the crosshair dead ahead.
    const sight = all(this.sight, v.sights !== null ? 1 : 0);
    if (sight > 0.001) {
      if (v.sights !== null) this.aimed = v.sights;
      const c = Math.cos(this.aimed),
        s = Math.sin(this.aimed),
        dx = Math.sin(p.yaw),
        dz = Math.cos(p.yaw);
      _eye.set(p.x - dz * 0.62, p.y + 1.72, p.z + dx * 0.62);
      _aim.set(_eye.x + dx * c * 30, _eye.y + s * 30, _eye.z + dz * c * 30);
      _eye.set(_eye.x - dx * c * 2.5, _eye.y - s * 2.5, _eye.z - dz * c * 2.5);
      const back = v.wall(_from, _way.subVectors(_eye, _from).normalize(), _eye.distanceTo(_from));
      if (back < _eye.distanceTo(_from)) _eye.copy(_from).addScaledVector(_way, Math.max(0.2, back - 0.2));
      this.pos.lerp(_eye, sight);
      // The far point is reached by angle, so the picture turns evenly.
      this.target.sub(this.pos).setLength(30).add(this.pos).lerp(_aim, sight);
    }
    all(this.zoom, v.sights !== null ? 44 : car ? 56 + Math.min(14, speed * 0.36) : 55 + 3.5 * fast);
    this.clock += dt;
    this.fresh = false;
  }
  private aimed = 0;

  /** Walls beside the arm. The picture is wider than a line. */
  private whiskers(sim: WorldSimState, length: number) {
    let nearest = Infinity;
    const boxes = collisionIndex(sim.aabbs);
    for (const side of [-0.28, 0.28]) {
      const x0 = _from.x + _way.z * side,
        z0 = _from.z - _way.x * side,
        dx = _way.x * length,
        dz = _way.z * length;
      for (const b of boxes.range(x0 + dx / 2, z0 + dz / 2, length / 2)) {
        if (b.kind === 'water') continue;
        const w = (b.maxX - b.minX) / 2,
          d = (b.maxZ - b.minZ) / 2;
        // Poles and trunks may pass through the picture.
        if (w < 0.8 && d < 0.8) continue;
        const c = Math.cos(b.yaw ?? 0),
          s = Math.sin(b.yaw ?? 0),
          px = x0 - b.minX - w,
          pz = z0 - b.minZ - d,
          u = px * c - pz * s,
          q = px * s + pz * c,
          du = dx * c - dz * s,
          dq = dx * s + dz * c;
        let near = 0,
          far = 1;
        for (const [a, e, r] of [
          [u, du, w],
          [q, dq, d],
        ]) {
          if (Math.abs(e) < 1e-6) {
            if (Math.abs(a) > r) far = -1;
            continue;
          }
          const t0 = (-r - a) / e,
            t1 = (r - a) / e;
          near = Math.max(near, Math.min(t0, t1));
          far = Math.min(far, Math.max(t0, t1));
        }
        // Not when the arm starts inside, and not when it passes over the top.
        if (near >= far || near <= 0) continue;
        if (_from.y + _way.y * length * near > b.height) continue;
        nearest = Math.min(nearest, near * length);
      }
    }
    return nearest;
  }

  /** Put the picture on a camera. A blow or a crash shakes it for a moment, smoothly. */
  apply(camera: PerspectiveCamera, trauma: number) {
    if (Math.abs(camera.fov - this.zoom.x) > 0.02) {
      camera.fov = this.zoom.x;
      camera.updateProjectionMatrix();
    }
    camera.position.copy(this.pos);
    camera.lookAt(this.target);
    const t = this.clock,
      k = trauma > 0.01 ? trauma * trauma * 0.016 : 0;
    camera.rotation.z += this.roll;
    if (!k) return;
    camera.rotation.x += k * (0.6 * Math.sin(t * 71) + 0.4 * Math.sin(t * 113 + 1));
    camera.rotation.y += k * (0.6 * Math.sin(t * 63 + 2) + 0.4 * Math.sin(t * 101));
    camera.rotation.z += k * (0.7 * Math.sin(t * 57 + 4) + 0.5 * Math.sin(t * 91 + 3));
  }
}
