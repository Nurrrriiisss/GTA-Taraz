import { MathUtils, Quaternion, Vector3 } from 'three';
import { GAITS, plain, type Style } from './gaits';
import type { CharacterVisualRig } from '../people';
import { reach } from './ik';
import { Glide, halfLife, Settle, Spring, Swivel, Turning } from './settle';
import { blend, C, draw, LIMBS, M, rollOver, row, type Row } from './sheet';
import { ANKLE, ARM, at, BALL, FOOT, FORE, FOREARM, Frame, HAND, HEEL, LEG, OUT, Pose, REST, SHANK, SHIN, SIDES, type Side, THIGH, TOE, UPPER, UPPER_ARM } from './skeleton';
import { EASY, Stride, type Body, type Ground, type Stance } from './stride';

const RAD = MathUtils.DEG2RAD,
  clamp = MathUtils.clamp,
  smooth = MathUtils.smoothstep;

/** Seconds an action needs to take over from another one. */
export const BLENDS: Record<string, number> = {
  'idle>walk': 0.2,
  'walk>run': 0.15,
  'run>sprint': 0.12,
  'sprint>stop': 0.3,
  'run>stop': 0.24,
  'walk>stop': 0.2,
  'air>land': 0.15,
  'land>move': 0.2,
};

const STOPS = ['walk>stop', 'run>stop', 'sprint>stop'];

/** What the game knows about a figure in one frame. */
export interface Motion {
  x: number;
  /** Height of the feet when they are not on the ground. */
  y: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  grounded: boolean;
}

/** The body of one figure: footwork, weight, balance and gaze. Actions draw their poses into it. */
export class Actor {
  /** The pose that is wanted, before old poses have faded out. */
  readonly row: Row = row();
  readonly pose = new Pose();
  readonly frame = new Frame();
  readonly stride = new Stride();
  readonly settle = new Settle();
  readonly body: Body = { x: 0, z: 0, yaw: 0, spin: 0, vx: 0, vz: 0, ax: 0, az: 0 };
  /** Height of the figure in the world, and the tilt of the vehicle it sits in. */
  y = 0;
  readonly tilt = { x: 0, z: 0 };
  style: Style = plain;
  stance: Stance = EASY;
  scale = 1;
  ground: Ground = () => 0;
  /** The ground as far as a foot gets there. What is higher than a step is a wall, not a place to stand. */
  private reachable: Ground = (x, z) => {
    const h = this.ground(x, z),
      { level } = this.stride;
    return h > level + 0.42 && h > level + 0.42 + 0.35 * Math.hypot(x - this.body.x, z - this.body.z) ? level : h;
  };
  /** 0 standing, 1 on the move. */
  go = 0;
  /** Lean from speeding up, braking and turning, degrees. */
  readonly pitch = new Spring(0, 0.07);
  readonly lean = new Spring(0, 0.075);
  readonly crouch = new Spring(0, 0.06);
  readonly gazeYaw = new Turning(0, 0.1);
  readonly gazePitch = new Spring(0, 0.1);
  private sink = new Spring(0, 0.02);
  private feet = [new Glide(), new Glide()];
  private soles = [new Swivel(), new Swivel()];
  private toes = [new Spring(0, 0.012), new Spring(0, 0.012)];
  /** Front of each thigh in the last picture, and what is left of its turn after a change. */
  private knees = SIDES.map(() => ({ front: new Vector3(0, 0, 1), rest: new Spring(), wait: 0 }));
  private spinning = new Spring(0, 0.04);
  private known = false;
  private walkRow = row();
  private gaitRow = row();

  /** Take over a new place without any memory of the old one. */
  cut() {
    this.known = false;
    this.keys.clear();
    this.fresh.length = 0;
    this.settle.cut();
    for (const f of this.feet) f.cut();
    for (const f of this.soles) f.cut();
    for (const k of this.knees) k.wait = k.rest.set(0);
    this.go = this.haste = 0;
    for (const s of [this.pitch, this.lean, this.crouch, this.sink, this.spinning]) s.set(0);
  }

  /** Follow the figure through the world. Call once per frame, before poses are drawn. */
  follow(m: Motion, dt: number) {
    const b = this.body,
      jump = Math.hypot(m.x - b.x, m.z - b.z) > 1.4 + 30 * dt;
    if (!this.known || jump) {
      if (jump) this.cut();
      Object.assign(b, { x: m.x, z: m.z, yaw: m.yaw, vx: m.vx, vz: m.vz, ax: 0, az: 0, spin: 0 });
      this.stride.reset(b, this.stance, this.ground);
      this.y = m.grounded ? this.stride.level : m.y;
      this.known = true;
      return;
    }
    const turn = MathUtils.euclideanModulo(m.yaw - b.yaw + Math.PI, Math.PI * 2) - Math.PI,
      k = 1 - Math.exp(-28 * dt);
    b.ax += ((m.vx - b.vx) / dt - b.ax) * k;
    b.az += ((m.vz - b.vz) / dt - b.az) * k;
    b.spin = this.spinning.to(clamp(turn / dt, -14, 14), dt);
    Object.assign(b, { x: m.x, z: m.z, yaw: m.yaw, vx: m.vx, vz: m.vz });
  }

  /** Give the figure another origin without moving what is seen. The next change of action hides the rest. */
  place(x: number, y: number, z: number, yaw: number) {
    const b = this.body;
    _q.setFromAxisAngle(Y, -yaw);
    _r.setFromAxisAngle(Y, b.yaw).premultiply(_q);
    const turn = _r.clone(),
      back = _q.clone(),
      old = new Vector3(b.x - x, this.y - y, b.z - z).applyQuaternion(back).divideScalar(this.scale);
    this.settle.rebase(turn, (hips) => hips.add(REST[0]).applyQuaternion(turn).add(old).sub(REST[0]));
    for (const f of this.feet) f.carry(turn, old);
    for (const f of this.soles) f.carry(turn);
    for (const k of this.knees) k.front.applyQuaternion(turn);
    for (const j of this.frame.pos) j.applyQuaternion(turn).add(old);
    for (const q of this.frame.rot) q.premultiply(turn);
    Object.assign(b, { x, z, yaw });
    this.y = y;
  }

  /** Speed over the ground. */
  get speed() {
    return Math.hypot(this.body.vx, this.body.vz);
  }

  /** Where the elbows pointed in the last picture, seen from the chest. */
  private elbows = [new Vector3(0, 0, -1), new Vector3(0, 0, -1)];
  private haste = 0;
  private since = 0;
  /** Walk, jog, sprint or stand: footwork, the beat of the gait, and the pose for it over `idle`. */
  locomotion(idle: Row, dt: number) {
    const b = this.body,
      speed = this.speed / this.scale,
      { stride } = this,
      mix = stride.mix;
    // Gaits trade places over a fixed time, however fast the speed changes.
    const run = smooth(speed, 2.2, 3.5),
      fast = smooth(speed, 7.3, 9.4);
    const toward = (i: number, goal: number, seconds: number) => {
      const d = dt / seconds;
      mix[i] += clamp(goal - mix[i], -d, d);
    };
    toward(2, fast, BLENDS['run>sprint']);
    toward(0, 1 - run, BLENDS['walk>run']);
    mix[1] = Math.max(0, 1 - mix[0] - mix[2]);
    const sum = mix[0] + mix[1] + mix[2];
    for (let i = 0; i < 3; i++) mix[i] /= sum;
    const { sense } = stride;
    stride.update(dt, b, this.stance, this.reachable, this.style, this.scale);
    // From forwards to backwards the feet take another path through the air.
    if (stride.moving && sense !== stride.sense) this.fresh.push({ seconds: 0.18, mask: NOTHING, feet: true });
    // The fastest gait of the last moments decides how long a stop takes.
    const gait = mix[2] > 0.5 ? 2 : mix[1] > 0.5 ? 1 : 0;
    if (gait >= this.haste || !this.go) {
      this.haste = gait;
      this.since = 0;
    } else if (stride.moving && (this.since += dt) > 0.8) this.haste = gait;
    this.go = clamp(this.go + (stride.moving ? dt / BLENDS['idle>walk'] : -dt / BLENDS[STOPS[this.haste]]), 0, 1);
    this.row.set(idle);
    const go = this.go * this.go * (3 - 2 * this.go);
    if (go > 0) {
      let first = true;
      GAITS.forEach((g, i) => {
        if (mix[i] < 0.001) return;
        if (first) {
          this.gaitRow.set(idle);
          g.body(stride.phase, this.gaitRow, Math.min(1, stride.size), this.style);
          first = false;
          this.walkRow.fill(0);
          for (let c = 0; c < this.walkRow.length; c++) this.walkRow[c] = this.gaitRow[c] * mix[i];
        } else {
          g.body(stride.phase, this.gaitRow, Math.min(1, stride.size), this.style);
          for (let c = 0; c < this.walkRow.length; c++) this.walkRow[c] += this.gaitRow[c] * mix[i];
        }
      });
      blend(this.row, this.walkRow, go);
    }
    this.balance(dt);
    stride.write(this.row);
    this.sloped = true;
  }
  /** The feet follow the ground in this frame, so their soles lie on its slopes. */
  private sloped = false;
  /** Slope below the figure, seen from the body: rise to the left and ahead, metres per metre. */
  readonly slope = { left: 0, ahead: 0 };

  /** Weight: lean into the start, against the stop and into the turn, and twist over standing feet. */
  private balance(dt: number) {
    const b = this.body,
      r = this.row,
      s = Math.sin(b.yaw),
      c = Math.cos(b.yaw),
      push = b.ax * s + b.az * c,
      aside = b.ax * c - b.az * s,
      ahead = b.vx * s + b.vz * c;
    const pitch = this.pitch.to(clamp(push * 0.5, -11, 13), dt),
      lean = this.lean.to(clamp(aside * 0.4 + (Math.abs(ahead) > 1 ? ahead * b.spin * 0.12 : 0), -15, 15), dt),
      crouch = this.crouch.to(push * ahead < 0 ? Math.min(0.06, Math.abs(push) * 0.0024) : 0, dt);
    r[C.hipsPitch] += pitch * 0.62;
    r[C.spinePitch] += pitch * 0.25;
    r[C.chestPitch] += pitch * 0.13;
    r[C.z] += pitch * RAD * 0.3;
    r[C.y] -= crouch;
    r[C.neckPitch] -= pitch * 0.3;
    r[C.headPitch] -= pitch * 0.35;
    r[C.hipsLean] += lean * 0.7;
    r[C.spineLean] += lean * 0.2;
    r[C.chestLean] += lean * 0.1;
    r[C.x] += lean * RAD * 0.34;
    r[C.neckLean] -= lean * 0.3;
    r[C.headLean] -= lean * 0.35;
    // Arms open for balance while braking.
    const open = Math.max(0, -pitch * Math.sign(ahead || 1));
    for (const side of SIDES) {
      const o = LIMBS[side];
      r[o + M.armOut] += open * 1.3;
      r[o + M.armFlex] += open * 0.9;
    }
    // Into the hill on the way up, back on the way down.
    const [a, d] = this.stride.feet,
      gx = (a.slope.x + d.slope.x) / 2,
      gz = (a.slope.z + d.slope.z) / 2,
      k = 1 - Math.exp(-9 * dt);
    this.slope.left += (gx * c - gz * s - this.slope.left) * k;
    this.slope.ahead += (gx * s + gz * c - this.slope.ahead) * k;
    r[C.hipsPitch] += this.slope.ahead * 16;
    r[C.spinePitch] += this.slope.ahead * 7;
    r[C.headPitch] -= this.slope.ahead * 12;
    // Hips point where the feet go. The chest stays with the eyes.
    const { feet, lead, moving, sense } = this.stride;
    if (sense < 0) {
      // Backwards: upright, with short arms.
      r[C.hipsPitch] -= 7 * this.go;
      r[C.spinePitch] -= 3 * this.go;
    }
    let hips = lead / RAD;
    if (!moving) {
      let mean = 0;
      for (const side of SIDES) mean += (feet[side].out.yaw / RAD - OUT[side] * this.stance[side][2]) / 2;
      hips += clamp(mean, -60, 60) * 0.5;
    }
    r[C.hipsYaw] += hips;
    r[C.spineYaw] -= hips * 0.45;
    r[C.chestYaw] -= hips * 0.55;
  }

  /** Turn head, neck and a little of the chest towards a direction, seen from the body. Radians. */
  gaze(yaw: number, pitch: number, dt: number, weight = 1) {
    const y = (this.gazeYaw.to(clamp(yaw, -1.25, 1.25) * weight, dt) / RAD) * 1,
      p = this.gazePitch.to(clamp(pitch, -0.6, 0.7) * weight, dt) / RAD,
      r = this.row;
    r[C.chestYaw] += y * 0.14;
    r[C.neckYaw] += y * 0.32;
    r[C.headYaw] += y * 0.54;
    r[C.neckPitch] += p * 0.35;
    r[C.headPitch] += p * 0.6;
  }

  private keys = new Map<string, string>();
  private fresh: { seconds: number; mask?: readonly boolean[]; feet: boolean }[] = [];
  /**
   * Announce what a layer shows in this frame. When that is something new, the old picture of its
   * bones fades into it. Without a mask the layer is the whole body. Returns whether it changed.
   */
  layer(id: string, key: string, seconds: number, mask?: readonly boolean[]) {
    const old = this.keys.get(id);
    if (old === key) return false;
    this.keys.set(id, key);
    if (old !== undefined || key) this.fresh.push({ seconds, mask, feet: !mask });
    return true;
  }
  private fadeChanges() {
    for (const { seconds, mask, feet } of this.fresh) {
      this.settle.change(this.pose, seconds, mask);
      if (!feet) continue;
      for (const side of SIDES) {
        const o = LIMBS[side];
        this.feet[side].change(
          _a.set(OUT[side] * this.row[o + M.footOut], this.row[o + M.footUp], this.row[o + M.footFwd]),
          seconds
        );
        this.soles[side].change(seconds * 0.7);
        this.knees[side].wait = seconds;
      }
    }
    this.fresh.length = 0;
  }

  /** The feet get back under control of the footwork, from wherever the last pose left them. */
  regain() {
    const spots = SIDES.map((side) => {
      const p = this.frame.pos[FOOT[side]],
        q = this.frame.rot[FOOT[side]];
      const k = this.scale,
        yaw = pointsTo(q);
      _a.set(0, 0, 1).applyQuaternion(q);
      _b.set(0, 1, 0).applyQuaternion(q);
      const pitch = clamp(Math.atan2(-_a.y, Math.max(0.2, _b.y)) / RAD, -20, 58);
      return { x: p.x * k, z: p.z * k, yaw: clamp(yaw, -0.9, 0.9), up: Math.max(0, p.y - ANKLE) * k, pitch };
    });
    this.stride.regain(this.body, spots, this.ground);
  }

  /** Put the finished pose on a model. */
  apply(rig: CharacterVisualRig) {
    const { root, bones, shadowDisc } = rig,
      b = this.body;
    root.position.set(b.x, this.y, b.z);
    root.rotation.set(this.tilt.x, b.yaw, this.tilt.z, 'YXZ');
    bones[0].position.copy(REST[0]).add(this.pose.hips);
    for (let i = 0; i < bones.length; i++) bones[i].quaternion.copy(this.pose.q[i]);
    // The dark spot under the figure stays on the ground and follows the hips.
    const low = this.ground(b.x, b.z);
    shadowDisc.position.set(this.pose.hips.x, (low - this.y) / this.scale + 0.02, this.pose.hips.z);
    shadowDisc.scale.setScalar(1 + Math.min(1.2, Math.max(0, this.y - low) * 0.25));
    const { left, ahead } = this.slope,
      steep = this.y - low < 0.4 && Math.abs(left) + Math.abs(ahead) > 0.01;
    // The disc is drawn flat on the ground: its own axes are turned by a right angle.
    shadowDisc.rotation.set(-Math.PI / 2 - (steep ? Math.atan(ahead) : 0), steep ? Math.atan(-left) : 0, 0);
  }

  /** A pose from the physics. While `floppy` it is shown instead of the row. */
  readonly limp = new Pose();
  floppy = false;
  /** Turn the row into joints: old poses fade, feet find the ground, hands take hold of things. */
  finish(dt: number, hands?: () => void) {
    const { row: r, pose, frame } = this;
    if (this.floppy) pose.copy(this.limp);
    else draw(r, pose, frame);
    this.fadeChanges();
    this.settle.apply(pose, dt);
    if (!this.floppy) this.plant(dt);
    this.sloped = false;
    frame.solve(pose);
    hands?.();
    if (this.settle.limit(pose, dt, FASTEST)) frame.solve(pose);
    _q.copy(frame.rot[at.chest]).invert();
    for (const side of SIDES) this.elbows[side].set(0, 0, -1).applyQuaternion(frame.rot[ARM[side]]).applyQuaternion(_q);
    this.settle.remember(pose, dt);
  }
  private plant(dt: number) {
    const { row: r, pose, frame, sink } = this;
    frame.solve(pose, 0, 1);
    let need = 0;
    const spots = SIDES.map((side) => {
      const o = LIMBS[side],
        on = r[o + M.plant],
        spot = _spots[side];
      spot.on = on;
      spot.at.set(OUT[side] * r[o + M.footOut], r[o + M.footUp], r[o + M.footFwd]);
      this.feet[side].apply(spot.at, dt);
      if (on < 0.02) return spot;
      const g = this.stride.feet[side].slope;
      spot.tilt = this.sloped && (g.x !== 0 || g.z !== 0);
      if (spot.tilt) {
        const c = Math.cos(this.body.yaw),
          s = Math.sin(this.body.yaw);
        spot.lie.setFromUnitVectors(Y, _a.set(g.z * s - g.x * c, 1, -g.x * s - g.z * c).normalize());
      }
      spot.yaw = OUT[side] * r[o + M.footTurn] * RAD;
      spot.pitch = r[o + M.footPitch];
      hipJoint(side, pose, frame, _hip);
      const { down: flat, flight } = this.stride.feet[side],
        // The hips come down for a long step before the foot lands.
        soon = flat ? 1 : this.sloped ? smooth(flight, 0.45, 1) : 0;
      // A leg that gets too short lifts its heel first. Then the hips have to come down.
      let d = ankleOf(spot, _ankle).distanceTo(_hip);
      const behind = (_ankle.x - _hip.x) * Math.sin(spot.yaw) + (_ankle.z - _hip.z) * Math.cos(spot.yaw) < 0;
      while (flat && behind && d > REACH && spot.pitch >= 0 && spot.pitch < 56) {
        spot.pitch += 3;
        d = ankleOf(spot, _ankle).distanceTo(_hip);
      }
      if (d > REACH && soon > 0) {
        const h = Math.hypot(_ankle.x - _hip.x, _ankle.z - _hip.z),
          v = _hip.y - _ankle.y;
        // A foot still high in front from the pose before does not pull the body down.
        const share = this.sloped ? 1 : 1 - smooth(h, 0.4, 0.6);
        need = Math.max(need, (v - Math.sqrt(Math.max(0.01, REACH * REACH - h * h))) * on * soon * share);
      }
      return spot;
    });
    pose.hips.y -= sink.to(Math.min(0.3, need), dt, need > sink.x ? 0.012 : 0.05);
    frame.solve(pose, 0, 1);
    for (const side of SIDES) {
      const s = spots[side];
      if (s.on < 0.02) {
        // The last place of a flying foot, in case it is planted next.
        frame.solve(pose, LEG[side], FOOT[side] + 1);
        const f = frame.pos[FOOT[side]];
        this.feet[side].last.set(f.x, f.y - 0.085, f.z);
        this.soles[side].keep(frame.rot[FOOT[side]]);
        this.knees[side].front.set(0, 0, 1).applyQuaternion(frame.rot[LEG[side]]);
        continue;
      }
      hipJoint(side, pose, frame, _hip);
      ankleOf(s, _ankle);
      _sole.setFromAxisAngle(Y, s.yaw).multiply(_r.setFromAxisAngle(X, s.pitch * RAD));
      if (s.tilt) _sole.premultiply(s.lie);
      const swivel = this.soles[side];
      swivel.apply(_sole, dt);
      if (swivel.live && !s.tilt) {
        // While a foot still turns flat, the lower end of the sole stands on the ground.
        const low = Math.min(_a.set(0, -ANKLE, HEEL).applyQuaternion(_sole).y, _a.set(0, -ANKLE, BALL).applyQuaternion(_sole).y);
        _ankle.y = Math.max(_ankle.y, s.at.y - low);
      }
      const knee = this.knees[side],
        open = s.yaw * 0.55 + r[LIMBS[side] + M.kneeOut] * OUT[side] * RAD + hipsYaw(frame) * 0.45;
      // The knee bends about an axis across the leg, so it has a direction for any leg.
      const long = _along.subVectors(_ankle, _hip).length();
      if (long < FOLDED) {
        // No heel comes closer to the hip than this.
        _along.y -= FOLDED - long;
        _ankle.copy(_hip).add(_along.setLength(FOLDED));
      }
      _along.normalize();
      _pole.copy(_along).cross(_axis.set(Math.cos(open), 0, -Math.sin(open))).normalize();
      if (knee.wait) {
        // How far is the thigh of the last picture turned against the new one?
        _b.copy(knee.front).addScaledVector(_along, -knee.front.dot(_along)).normalize();
        knee.rest.set(Math.atan2(_axis.crossVectors(_pole, _b).dot(_along), _pole.dot(_b)));
        knee.rest.half = halfLife(knee.wait);
        knee.wait = 0;
      }
      if (Math.abs(knee.rest.x) > 1e-3) _pole.applyAxisAngle(_along, knee.rest.to(0, dt));
      const bend = reach(_hip, _ankle, THIGH, SHANK, _pole, -1, _q);
      knee.front.set(0, 0, 1).applyQuaternion(_q);
      _q.premultiply(_r.copy(frame.rot[0]).invert());
      const leg = pose.q[LEG[side]],
        shin = pose.q[SHIN[side]],
        foot = pose.q[FOOT[side]];
      if (s.on < 1) {
        leg.slerp(_q, s.on);
        shin.slerp(_q.setFromAxisAngle(X, bend), s.on);
      } else {
        leg.copy(_q);
        shin.setFromAxisAngle(X, bend);
      }
      frame.solve(pose, LEG[side], SHIN[side] + 1);
      _q.copy(_sole).premultiply(_r.copy(frame.rot[SHIN[side]]).invert());
      if (s.on < 1) foot.slerp(_q, s.on);
      else foot.copy(_q);
      // Toes bend over the ball while they push off, and straighten in the air.
      const step = this.stride.feet[side],
        push = !this.sloped || step.down ? 1 : 1 - smooth(step.flight, 0, 0.4);
      _q.setFromAxisAngle(X, -this.toes[side].to(Math.max(0, s.pitch) * push, dt) * RAD);
      if (s.on < 1) pose.q[TOE[side]].slerp(_q, s.on);
      else pose.q[TOE[side]].copy(_q);
    }
  }

  /**
   * Bring a hand to a place, seen from the figure. The palm can be turned in the same space. With
   * less than the full weight the hand is on its way there from where the pose has it, in a
   * straight line, and the elbow goes along.
   */
  hold(side: Side, place: Vector3, weight: number, flare = 25, palm?: Quaternion) {
    if (weight <= 0) return;
    const { pose, frame } = this,
      arm = ARM[side],
      fore = FORE[side],
      hand = HAND[side],
      w = Math.min(1, weight),
      f = flare * RAD,
      shoulder = frame.pos[arm];
    _goal.lerpVectors(frame.pos[hand], place, w);
    _along.subVectors(_goal, shoulder).normalize();
    // Where the elbow should go, where the pose has it, and where it was one picture ago. The last
    // one decides when the arm reaches straight towards the elbow side.
    _axis.set(1, 0, 0).applyQuaternion(frame.rot[at.chest]);
    _pole.crossVectors(_axis, _along).applyAxisAngle(_along, -OUT[side] * f).multiplyScalar(w);
    this.square(_b.set(0, 0, -1).applyQuaternion(frame.rot[arm]), 1 - w);
    this.square(_b.copy(this.elbows[side]).applyQuaternion(frame.rot[at.chest]), 0.3);
    const bend = reach(shoulder, _goal, UPPER_ARM, FOREARM, _pole, 1, _q),
      now = pose.q[fore],
      twist = 2 * Math.atan2(now.y, now.w) * (1 - w);
    pose.q[arm].copy(_q).premultiply(_r.copy(frame.rot[arm - 1]).invert());
    now.setFromAxisAngle(X, -bend).multiply(_r.setFromAxisAngle(Y, twist));
    frame.solve(pose, arm, hand + 1);
    if (palm) {
      _q.copy(frame.rot[fore]).invert().multiply(palm);
      pose.q[hand].slerp(_q, w);
    }
    frame.solve(pose, hand, hand + 2);
  }
  /** Add the part of `_b` that is square to the arm to the direction of the elbow. */
  private square(v: Vector3, share: number) {
    v.addScaledVector(_along, -v.dot(_along));
    if (share > 0 && v.lengthSq() > 1e-3) _pole.addScaledVector(v.normalize(), share);
  }
}
/** Longest comfortable distance from hip joint to ankle, and the shortest. */
const REACH = 0.749,
  FOLDED = 0.3;
/** Joints of a punch reach this speed, radians per second. Nothing may be faster. */
const FASTEST = 72;
const NOTHING: boolean[] = UPPER.map(() => false);
const X = new Vector3(1, 0, 0),
  Y = new Vector3(0, 1, 0);
const _a = new Vector3(),
  _b = new Vector3(),
  _axis = new Vector3(),
  _along = new Vector3(),
  _goal = new Vector3(),
  _hip = new Vector3(),
  _ankle = new Vector3(),
  _pole = new Vector3(),
  _q = new Quaternion(),
  _r = new Quaternion(),
  _sole = new Quaternion(),
  _roll = { z: 0, y: 0 };
interface Spot {
  on: number;
  at: Vector3;
  yaw: number;
  pitch: number;
  /** The ground is not level here: turn of the sole. */
  tilt: boolean;
  lie: Quaternion;
}
const newSpot = (): Spot => ({ on: 0, at: new Vector3(), yaw: 0, pitch: 0, tilt: false, lie: new Quaternion() });
const _spots: [Spot, Spot] = [newSpot(), newSpot()];
function ankleOf(s: Spot, out: Vector3) {
  rollOver(s.pitch, _roll);
  if (s.tilt) return out.set(Math.sin(s.yaw) * _roll.z, _roll.y, Math.cos(s.yaw) * _roll.z).applyQuaternion(s.lie).add(s.at);
  return out.set(s.at.x + Math.sin(s.yaw) * _roll.z, s.at.y + _roll.y, s.at.z + Math.cos(s.yaw) * _roll.z);
}
function hipJoint(side: Side, pose: Pose, frame: Frame, out: Vector3) {
  frame.solve(pose, LEG[side], LEG[side] + 1);
  return out.copy(frame.pos[LEG[side]]);
}
/** Which way the front of a bone points, however far it is tipped forward or back. Radians. */
function pointsTo(q: Quaternion) {
  _a.set(0, 0, 1).applyQuaternion(q);
  _b.set(0, 1, 0).applyQuaternion(q);
  return Math.atan2(_b.y * _a.x - _a.y * _b.x, _b.y * _a.z - _a.y * _b.z);
}
function hipsYaw(frame: Frame) {
  _a.set(0, 0, 1).applyQuaternion(frame.rot[0]);
  return Math.atan2(_a.x, _a.z);
}
