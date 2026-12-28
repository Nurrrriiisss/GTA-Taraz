import * as T from 'three';
import { cabOf, panesOf, pipesOf, profiles, sillOf, type Cab, type Pipe } from './bodywork';
import { anatomyOf, PANE, PANE_BACK, paneAt, PART } from './damage/anatomy';
import { Sculpt, type P } from './sculpt';
import type { VehicleHandlingSpec } from './types';
export { wheelRadius } from './bodywork';
import type { ProceduralTextureSet } from './textures';

export interface VehicleVisualRig {
  root: T.Group;
  bodyGroup: T.Group;
  paintMaterial: T.MeshPhysicalMaterial;
  tailLightMaterial: T.MeshStandardMaterial;
  headlightMaterial: T.MeshStandardMaterial;
  flashMaterials: T.MeshStandardMaterial[];
  frontLeftPivot: T.Group;
  frontRightPivot: T.Group;
  wheels: T.Group[];
  sirenBar?: { red: T.Mesh; blue: T.Mesh };
  glass?: T.MeshStandardMaterial;
  /** Right and left front door. */
  doors: Door[];
  /** Seats, dashboard and steering wheel. Built the first time somebody looks inside. */
  cabin?: { root: T.Group; wheel: T.Group };
  /** How far the right and the left door are open now. */
  doorState?: [number, number];
}
export interface Door {
  /** -1 on the right side of the vehicle, 1 on the left. */
  side: -1 | 1;
  /** 0 shut, 1 wide open. */
  open: (amount: number) => void;
  /** Moves with the door. The outer handle lies at `grip`, seen from here. */
  leaf: T.Group;
  grip: T.Vector3;
}

/** How a model is built that many vehicles are drawn from at once, see cars/kit.ts. */
export interface KitPlan {
  /** 0 everything, 1 seen from 45 metres on, 2 from 130 metres on. */
  detail: 0 | 1 | 2;
  /** Paints a sign on the common sheet and tells where it is: left, bottom, right, top from 0 to 1. */
  sign: (label: string, w: number, h: number, bg: string, fg: string) => readonly [number, number, number, number];
}
const white = 0xffffff,
  black = 0x101622,
  rubber = 0x1c2129,
  iron = 0x3a4757,
  chrome = 0xbacdd3,
  steel = 0x677c8b;
const solid = (metal = 0.18) =>
  new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.44, metalness: metal, side: T.DoubleSide });
const TAU = Math.PI * 2;

// A continuous tread with rounded shoulders, recessed hub, machined lip and individual spokes.
function wheel(r: number, side: number, sports: boolean, heavy: boolean, detail = 0) {
  const shape = new Sculpt(),
    depth = heavy ? 0.158 : 0.124;
  const lip = sports ? 0.714 : heavy ? 0.52 : 0.622;
  const full = [
    [-depth, 0.35, black],
    [-depth, 0.87, black],
    [-depth * 0.76, 1, rubber],
    [depth * 0.72, 1, 0x242a33],
    [depth, 0.9, 0x131821],
    [depth * 1.04, lip, 0x1a2029],
    [depth * 1.04, lip - 0.068, chrome],
    [depth * 0.77, lip - 0.107, steel],
    [depth * 0.75, 0, black],
  ];
  // Far away the spokes melt into one grey disc.
  const profile =
    detail === 0
      ? full
      : detail === 1
        ? [full[1], full[2], full[3], full[4], [depth * 1.04, lip, chrome], [depth * 0.86, lip - 0.09, 0x4a555f], [depth * 0.9, 0, black]]
        : [[-depth, 0.97, rubber], [depth, 0.97, 0x131821], [depth, lip, 0x4f5a64], [depth, 0, black]];
  const n = detail === 0 ? 18 : detail === 1 ? 12 : 8;
  const v = (i: number, j: number): P => [
    side * profile[j][0],
    Math.cos((i * TAU) / n) * r * profile[j][1],
    Math.sin((i * TAU) / n) * r * profile[j][1],
  ];
  for (let i = 0; i < n; i++)
    for (let j = 0; j < profile.length - 1; j++) {
      if (j === profile.length - 2) shape.tri(black, v(i, j), v(i + 1, j), v(i, j + 1));
      else shape.quad(profile[j][2], v(i, j), v(i + 1, j), v(i + 1, j + 1), v(i, j + 1));
    }
  if (detail) return shape.geometry();
  const spokes = heavy ? 6 : 5;
  for (let i = 0; i < spokes; i++) {
    const t = (i * TAU) / spokes;
    shape.box(
      sports ? 0x8798a6 : chrome,
      side * depth * 0.95,
      Math.cos(t) * r * lip * 0.49,
      Math.sin(t) * r * lip * 0.49,
      0.024,
      r * lip * 0.95,
      r * (heavy ? 0.218 : 0.141),
      t + 0.09
    );
  }
  for (let i = 0; i < 10; i++) {
    const hub = (j: number): P => [
      side * depth * 1.12,
      Math.cos((j * TAU) / 10) * r * 0.182,
      Math.sin((j * TAU) / 10) * r * 0.182,
    ];
    shape.tri(heavy ? steel : iron, [side * depth * 1.16, 0, 0], hub(i), hub(i + 1));
  }
  return shape.geometry();
}

/** The end of an exhaust: a chrome tube, dark inside. */
function tailpipe(b: Sculpt, { x, y, z, r }: Pipe, long: number) {
  const n = 7,
    at = (k: number, radius: number, dz: number): P => [x + Math.cos((k * TAU) / n) * radius, y + Math.sin((k * TAU) / n) * radius, z + dz];
  for (let i = 0; i < n; i++) {
    b.quad(chrome, at(i, r, long), at(i + 1, r, long), at(i + 1, r, 0), at(i, r, 0));
    b.tri(0x0b0b0d, [x, y, z + 0.02], at(i, r, 0), at(i + 1, r, 0));
  }
}

/** Writes a sign into a rectangle of a canvas. */
export function paintSign(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, label: string, bg: string, fg: string) {
  ctx.fillStyle = bg;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 ' + Math.floor(h * 0.81) + 'px Arial,sans-serif';
  ctx.fillText(label, x + w / 2, y + h * 0.54, w * 0.95);
}
function signTexture(label: string, w: number, h: number, bg: string, fg: string) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = Math.round((512 * h) / w);
  paintSign(canvas.getContext('2d')!, 0, 0, 512, canvas.height, label, bg, fg);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}
/** Stands for all signs of a model that is built for the common sheet. */
export const SIGN = new T.MeshBasicMaterial();
// Printed enamel plates, bus destination displays and service liveries use local canvases.
function lettering(
  parent: T.Group,
  label: string,
  w: number,
  h: number,
  x: number,
  y: number,
  z: number,
  yaw: number,
  bg: string,
  fg: string,
  /** Where the door begins, and what the part on the door hangs on. */
  seam?: [z: number, door: T.Object3D],
  kit?: KitPlan,
  part = 0
) {
  const place = kit?.sign(label, w, h, bg, fg);
  if (!place && typeof document === 'undefined') return;
  const paint = place ? SIGN : new T.MeshBasicMaterial({ map: signTexture(label, w, h, bg, fg), toneMapped: false });
  /** The part of the sign between two places along the vehicle. */
  const piece = (to: T.Object3D, z0: number, z1: number) => {
    const g = new T.PlaneGeometry(seam ? z1 - z0 : w, h);
    if (seam) {
      // On the left side the text starts at the front, on the right side at the back.
      const uv = g.attributes.uv,
        at = (q: number) => (x > 0 ? (z + w / 2 - q) / w : (q - z + w / 2) / w),
        [a, b] = x > 0 ? [at(z1), at(z0)] : [at(z0), at(z1)];
      for (let i = 0; i < uv.count; i++) uv.setX(i, a + (b - a) * uv.getX(i));
    }
    if (place) {
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, place[0] + (place[2] - place[0]) * uv.getX(i), place[1] + (place[3] - place[1]) * uv.getY(i));
    }
    const m = new T.Mesh(g, paint);
    m.name = label;
    m.userData.part = to.userData.part ?? part;
    m.position.set(x, y, seam ? (z0 + z1) / 2 : z).sub(to.position);
    m.rotation.y = yaw;
    to.add(m);
  };
  if (!seam) return piece(parent, 0, 0);
  piece(parent, z - w / 2, seam[0]);
  piece(seam[1], seam[0], z + w / 2);
}

export function buildVehicleMesh(
  spec: VehicleHandlingSpec,
  textures: ProceduralTextureSet,
  castShadows: boolean,
  kit?: KitPlan
): VehicleVisualRig {
  if (spec.twoWheels) return buildTwoWheeler(spec, castShadows, kit);
  const detail = kit?.detail ?? 0,
    marked = !!kit,
    ownParts = new Set(anatomyOf(spec.id).parts.map((p) => p.id));
  const root = new T.Group(),
    bodyGroup = new T.Group();
  root.name = spec.name;
  bodyGroup.name = 'Suspended body';
  root.add(bodyGroup);
  const id = spec.id,
    W = spec.width / 2,
    L = spec.length / 2,
    H = spec.height;
  const bus = id === 'city_bus',
    van = id === 'marshrutka_van',
    medical = id === 'taraz_ambulance',
    cargo = id === 'bazaar_delivery';
  const police = !!spec.isPolice,
    taxi = !!spec.isTaxi,
    suv = id === 'steppe_suv',
    truck = id === 'steppe_pickup',
    hatch = id === 'hatch_sport';
  const racer = id === 'silk_racer',
    gt = id === 'tolebi_gt',
    sports = racer || gt,
    tall = van || medical || bus || cargo;
  const [rear, roofBack, roofFront, front, B, axle, R] = profiles[id];
  const rearZ = L * rear,
    frontZ = L * front,
    topRear = L * roofBack,
    topFront = L * roofFront,
    ax = L * axle;
  const sill = sillOf(id),
    cab = cabOf(id),
    { back, hinge } = cab.door;
  /** Outer skin, fittings and window of the front doors, right and left. */
  const leaves = [-1, 1].map(() => ({ paint: new Sculpt(), trim: new Sculpt(), glass: new Sculpt() }));
  const leafOf = (s: number) => leaves[s < 0 ? 0 : 1];
  const paint = new Sculpt(),
    trim = new Sculpt(),
    glass = new Sculpt(),
    light = new Sculpt(),
    tails = new Sculpt();
  leaves.forEach((leaf, i) => Object.values(leaf).forEach((b) => (b.part = i ? PART.doorL : PART.doorR)));
  if (detail) for (const b of [paint, trim, light, tails, ...leaves.flatMap((l) => Object.values(l))]) b.least = detail === 1 ? 0.045 : 0.115;
  /** What is added in here can come off the vehicle as one piece. */
  const asPart = (part: number, add: () => void) => {
    if (!ownParts.has(part)) return add();
    for (const b of [paint, trim, light, tails]) b.part = part;
    add();
    for (const b of [paint, trim, light, tails]) b.part = 0;
  };
  // The doors turn around their front edge.
  const roots = [-1, 1].map((s) => {
    const g = new T.Group();
    g.name = s < 0 ? 'Door right' : 'Door left';
    g.userData.part = s < 0 ? PART.doorR : PART.doorL;
    g.position.set(s * (W - 0.02), 0, hinge);
    return g;
  });
  const leafRoot = (s: number) => roots[s < 0 ? 0 : 1];
  const paintMaterial = new T.MeshPhysicalMaterial({
    color: spec.primaryColor,
    vertexColors: true,
    metalness: 0.34,
    roughness: 0.285,
    clearcoat: 0.48,
    clearcoatRoughness: 0.12,
    side: T.DoubleSide,
  });
  // Dust on the sills, uneven polish and a rim of sky light: render/atmosphere.ts
  paintMaterial.defines = { ...paintMaterial.defines, TZ_CAR: '1.', TZ_RIM: '.55' };
  const tailLightMaterial = new T.MeshStandardMaterial({
    color: 0xd31e1a,
    emissive: 0xff1910,
    vertexColors: true,
    side: T.DoubleSide,
  });
  const headlightMaterial = new T.MeshStandardMaterial({
    color: 0xe5faff,
    emissive: 0xb7eaff,
    emissiveIntensity: 0.66,
    side: T.DoubleSide,
  });
  const shadow = new T.Mesh(
    new T.PlaneGeometry(spec.width * 1.48, spec.length * 1.27).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({
      map: textures.contactShadowMap,
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
      color: 0x20191b,
    })
  );
  shadow.name = 'Contact';
  shadow.position.y = 0.026;
  root.add(shadow);
  // The painted body follows the arches instead of intersecting the tires.
  const arch = R + 0.061;
  const stations = [-L, -L + 0.14, L - 0.14, L, 0],
    arcs = [8, 6, 4][detail];
  for (const a of [-ax, ax])
    for (let i = 0; i <= arcs; i++) stations.push(a - arch * Math.cos((i * Math.PI) / arcs));
  // Seams of the doors, and the opening under the glass through which the cabin is seen.
  const deck = [rearZ + 0.05, frontZ - 0.05];
  stations.push(...deck);
  if (!bus) stations.push(back, hinge);
  stations.sort((a, b) => a - b);
  function profile(z: number) {
    const end = Math.max(0, (Math.abs(z) - L + 0.14) / 0.14),
      w = W * (1 - 0.083 * end);
    const lip = Math.abs(Math.abs(z) - ax);
    const bottom = lip <= arch + 0.0001 ? R + Math.sqrt(Math.max(0, arch * arch - lip * lip)) : sill;
    const level =
      B - end * (tall ? 0.025 : 0.072) - (z > frontZ && !tall ? (0.045 * (z - frontZ)) / (L - frontZ) : 0);
    return { w, bottom, level };
  }
  // Duplicate the arch end points vertically to get a clean sill on both sides.
  for (const side of [-1, 1]) {
    const cuts = stations.flatMap((z) => {
      const { w, bottom, level } = profile(z);
      const pt = { z, w, bottom, level };
      if (Math.abs(Math.abs(Math.abs(z) - ax) - arch) > 0.0001) return [pt];
      const foot = { ...pt, bottom: sill };
      return z - Math.sign(z) * ax < 0 ? [foot, pt] : [pt, foot];
    });
    const row = ({ w, bottom, level, z }: (typeof cuts)[number]): P[] => [
      [side * w * 0.996, bottom, z],
      [side * w, level - 0.062, z],
      [side * w * 0.933, level, z],
      [0, level + 0.017, z],
    ];
    for (let i = 1; i < cuts.length; i++) {
      const a = row(cuts[i - 1]),
        b = row(cuts[i]);
      const from = a[0][2] + 1e-4,
        to = b[0][2] - 1e-4,
        door = !bus && from >= back && to <= hinge;
      for (let k = 0; k < 3; k++) {
        if (a[0][2] === b[0][2]) continue;
        if (k === 2 && from >= deck[0] && to <= deck[1]) continue;
        const skin = door && k < 2 ? leafOf(side).paint : paint;
        // The lids in front of the windscreen and behind the rear window.
        if (k === 2 && from >= deck[1] && to < L - 0.13 && ownParts.has(PART.hood)) paint.part = PART.hood;
        if (k === 2 && to <= deck[0] && from > -L + 0.13 && ownParts.has(PART.trunk)) paint.part = PART.trunk;
        skin.quad(k === 0 ? 0xcdd3dc : white, a[k], b[k], b[k + 1], a[k + 1], k === 0 ? 1.37 : 1);
        paint.part = 0;
      }
    }
    for (const a of [-ax, ax])
      for (let i = 0; i < arcs; i++) {
        const pt = (j: number, rad: number, x: number): P => [
          side * x,
          R + rad * Math.sin((j * Math.PI) / arcs),
          a - rad * Math.cos((j * Math.PI) / arcs),
        ];
        trim.quad(
          black,
          pt(i, arch, W - 0.245),
          pt(i + 1, arch, W - 0.245),
          pt(i + 1, arch, W),
          pt(i, arch, W)
        );
        const edge = arch + (suv || truck ? 0.053 : 0.022);
        if (detail > 1) continue;
        trim.quad(
          suv || truck ? rubber : iron,
          pt(i, arch, W + 0.006),
          pt(i + 1, arch, W + 0.006),
          pt(i + 1, edge, W + 0.008),
          pt(i, edge, W + 0.008)
        );
      }
    const span = 2 * (ax - arch);
    trim.box(black, side * W, sill + 0.032, 0, 0.043, 0.068, span);
    if (truck || suv) trim.box(steel, side * (W + 0.045), sill - 0.026, 0, 0.15, 0.052, span);
  }
  trim.box(black, 0, sill + 0.03, 0, W * 1.49, 0.062, 2 * L - 0.15);
  /** A strip along the side of the body. The piece on the door goes with the door. */
  const strip = (color: number, s: number, x: number, y: number, z0: number, z1: number, w: number, h: number) => {
    const piece = (to: Sculpt, a: number, b: number) => {
      if (b - a > 0.01) to.box(color, s * x, y, (a + b) / 2, w, h, b - a);
    };
    if (bus) return piece(trim, z0, z1);
    piece(trim, z0, Math.min(z1, back));
    piece(leafOf(s).trim, Math.max(z0, back), Math.min(z1, hinge));
    piece(trim, Math.max(z0, hinge), z1);
  };
  for (const s of [-1, 1]) {
    const z = s * L,
      y = profile(z).level;
    paint.quad(
      white,
      [-W * 0.921, sill, z],
      [W * 0.921, sill, z],
      [W * 0.921, y, z],
      [-W * 0.921, y, z],
      1.1
    );
    asPart(s < 0 ? PART.bumperR : PART.bumperF, () => {
      trim.box(rubber, 0, sill + 0.064, z, 1.875 * W, 0.132, 0.052);
      trim.box(steel, 0, sill + 0.12, z + s * 0.031, W * 1.81, 0.027, 0.029);
    });
    const reg = String(Object.keys(profiles).indexOf(id) + 1).padStart(2, '0');
    lettering(
      bodyGroup,
      'KZ  ' + (bus ? '008 BUS' : '3' + reg + ' TR') + '  08',
      0.49,
      0.103,
      0,
      sill + 0.224,
      z + s * 0.057,
      s < 0 ? Math.PI : 0,
      '#e5eef1',
      '#152132',
      undefined,
      kit,
      s < 0 ? PART.bumperR : PART.bumperF
    );
  }
  // Cabin glass is raked in two axes. The visible pillars meet the roof and the belt.
  const top = H - (bus ? 0.18 : tall ? 0.114 : 0.084),
    base = B + 0.028,
    baseX = 0.935 * W,
    topX = W * (tall ? 0.877 : suv || truck ? 0.815 : 0.754);
  const pane = (s: number, u: number, v: number, offset = 0): P => {
    const z0 = rearZ + (frontZ - rearZ) * u,
      z1 = topRear + (topFront - topRear) * u;
    return [s * (baseX + (topX - baseX) * v + offset), base + (top - base) * v, z0 + (z1 - z0) * v];
  };
  const panes = panesOf(id),
    margin = 0.034 / (frontZ - rearZ),
    // Coupes get a quarter window behind the door.
    split = (back - rearZ) / (frontZ - rearZ),
    windows: [from: number, to: number][] = sports
      ? [
          [margin, split - margin * 0.6],
          [split + margin * 0.6, 1 - margin],
        ]
      : Array.from({ length: panes }, (_, j) => [j / panes + margin, (j + 1) / panes - margin]);
  const last = windows.length - 1,
    /** The part of the window line that belongs to the front door. */
    doorFrom = sports ? split : last / panes,
    doorTo = tall ? 0.972 : 0.957;
  for (const s of [-1, 1]) {
    const leaf = bus ? { paint, trim, glass } : leafOf(s);
    const panel = (
      mesh: Sculpt,
      c: number,
      u0: number,
      u1: number,
      v0: number,
      v1: number,
      x = 0,
      gain = 1
    ) => mesh.quad(c, pane(s, u0, v0, x), pane(s, u1, v0, x), pane(s, u1, v1, x), pane(s, u0, v1, x), gain);
    // Rubber around the panes, the window frame of the door apart from the rest.
    const frame = (mesh: Sculpt, u0: number, u1: number, list: typeof windows) => {
      panel(mesh, rubber, u0, u1, -0.024, 0.022);
      panel(mesh, rubber, u0, u1, 0.96, 1.035);
      let from = u0;
      for (const [a, b] of list) {
        panel(mesh, rubber, from, a, 0.022, 0.96);
        from = b;
      }
      panel(mesh, rubber, from, u1, 0.022, 0.96);
    };
    if (bus) frame(trim, 0, 1, windows);
    else {
      frame(trim, 0, doorFrom, windows.slice(0, last));
      frame(leaf.trim, doorFrom, doorTo, [[windows[last][0], Math.min(windows[last][1], doorTo - 0.004)]]);
      panel(trim, rubber, doorTo, 1, -0.024, 1.035);
    }
    windows.forEach(([a, end], j) => {
      const front = !bus && j === last,
        b = front ? Math.min(end, doorTo - 0.004) : end,
        on = front ? leaf : { trim, glass };
      on.glass.pane = paneAt(s, j);
      if (medical && j < 2) {
        panel(paint, white, a, b, 0, 1, 0.004);
        return;
      }
      panel(on.glass, 0x152633, a, b, 0.022, 0.96, 0.006, 3.6);
      if (detail < 2) panel(on.glass, 0x395971, a, b, 0.72, 0.79, 0.009, 1.25);
      if (sports && !front) return;
      if (!bus && (!suv || j > 0) && (!van || j === 1 || j === 3)) {
        const z = T.MathUtils.clamp(rearZ + (frontZ - rearZ) * (a + 0.07), -ax + arch + 0.12, ax - arch - 0.12);
        on.trim.box(iron, s * (W + 0.009), B - 0.14, front ? Math.max(z, back + 0.14) : z, 0.033, 0.04, 0.168);
        if ((j > 0 && j < 3) || sports) {
          const seam = sports ? back : rearZ + ((frontZ - rearZ) * j) / panes;
          if (Math.abs(seam) < ax - arch)
            trim.box(iron, s * (W + 0.005), (B + sill) / 2, seam, 0.012, B - sill - 0.045, 0.012);
        }
      }
    });
    if (bus) panel(trim, chrome, 0, 1, -0.038, -0.002, 0.01);
    else {
      panel(trim, chrome, 0, doorFrom, -0.038, -0.002, 0.01);
      panel(leaf.trim, chrome, doorFrom, doorTo, -0.038, -0.002, 0.01);
      panel(trim, chrome, doorTo, 1, -0.038, -0.002, 0.01);
    }
    panel(paint, white, 0, tall ? 0.024 : 0.077, 0, 1, 0.014);
    panel(paint, white, tall ? 0.975 : 0.962, 1, 0, 1, 0.016);
    const mirrorY = bus ? 2.06 : B + 0.132;
    asPart(s < 0 ? PART.mirrorR : PART.mirrorL, () => {
      trim.box(black, s * (W + 0.018), mirrorY - 0.05, frontZ - 0.14, 0.24, 0.05, 0.078);
      trim.box(iron, s * (W + 0.135), mirrorY, frontZ - 0.12, 0.185, bus ? 0.36 : 0.116, 0.128);
      trim.box(chrome, s * (W + 0.135), mirrorY, frontZ - 0.19, 0.155, bus ? 0.314 : 0.086, 0.017);
    });
    if (!bus && !detail) {
      // Inside of the door with its edge, and the frame it closes against.
      const x = s * W,
        inner = s * (W - 0.075),
        lip = B - 0.045;
      leaf.trim.quad(0x2a2f38, [inner, sill + 0.02, hinge - 0.02], [inner, sill + 0.02, back + 0.01], [inner, lip, back + 0.01], [inner, lip, hinge - 0.02]);
      leaf.trim.quad(black, [x, sill + 0.02, back + 0.004], [inner, sill + 0.02, back + 0.01], [inner, lip, back + 0.01], [x, B - 0.07, back + 0.004]);
      leaf.trim.quad(black, [inner, lip, hinge - 0.02], [inner, lip, back + 0.01], [x * 0.95, B - 0.02, back + 0.01], [x * 0.95, B - 0.02, hinge - 0.02]);
      leaf.trim.box(0x171a21, s * (W - 0.1), B - 0.27, (back + hinge) / 2, 0.06, 0.05, (hinge - back) * 0.55);
      trim.quad(black, [x * 0.985, sill, back], [s * (W - 0.2), sill, back], [s * (W - 0.2), B - 0.02, back], [x * 0.985, B - 0.06, back]);
      trim.quad(black, [x * 0.985, sill, hinge], [s * (W - 0.2), sill, hinge], [s * (W - 0.2), B - 0.02, hinge], [x * 0.985, B - 0.06, hinge]);
    }
  }
  for (const s of [-1, 1]) {
    const u = s < 0 ? 0 : 1;
    glass.pane = s < 0 ? PANE_BACK : PANE;
    glass.quad(0x172531, pane(-1, u, 0), pane(1, u, 0), pane(1, u, 1), pane(-1, u, 1), 4.25);
    const corner = (side: number, k: number): P => {
      const p = pane(side, u, k);
      p[2] += 0.009 * s;
      return p;
    };
    if (detail < 2) glass.quad(0x52778e, corner(-1, 0.78), corner(1, 0.78), corner(1, 0.855), corner(-1, 0.855), 0.86);
    for (const side of [-1, 1]) {
      const a = corner(side, 0),
        b = corner(side, 1);
      const inset = (p: P): P => [p[0] - side * 0.059, p[1], p[2]];
      paint.quad(white, a, b, inset(b), inset(a));
    }
    trim.box(black, 0, base - 0.01, s < 0 ? rearZ : frontZ, 1.882 * W, 0.052, 0.059);
  }
  const mid = (topFront + topRear) / 2,
    roofLen = topFront - topRear;
  // Rolled roof edge and a shallow crown, continuous with the pillars.
  paint.loft(
    white,
    [
      [top - 0.016, topX + 0.022, roofLen * 0.5 + 0.019, mid, 0, 0.77],
      [top + 0.03, topX + 0.025, roofLen * 0.5 + 0.027, mid],
      [top + 0.068, topX - 0.023, roofLen * 0.5 - 0.009, mid],
      [top + 0.079, topX * 0.89, roofLen * 0.46, mid],
    ],
    detail === 0 ? 16 : 8,
    0.14
  );
  if (!bus) {
    for (const side of [-1, 1]) {
      // Each wiper follows the rake of this particular windscreen.
      const blade = (k: number): P => {
        const p = pane(side, 1, k);
        return [p[0] * 0.47, p[1] + 0.009, p[2] + 0.015];
      };
      const a = blade(0.072),
        b = blade(0.097);
      const w = W * 0.31;
      trim.quad(
        black,
        [a[0] - w, a[1], a[2]],
        [a[0] + w, a[1], a[2]],
        [b[0] + w, b[1], b[2]],
        [b[0] - w, b[1], b[2]]
      );
      if (!tall && detail < 2) asPart(PART.hood, () => {
        const start = frontZ + 0.051,
          end = L - 0.15;
        const ridge = (z: number, k: number): P => [
          side * W * k,
          profile(z).level + 0.017 * (1 - k / 0.933) + 0.006,
          z,
        ];
        paint.quad(
          0xc2c9cd,
          ridge(start, 0.65),
          ridge(end, 0.538),
          ridge(end, 0.58),
          ridge(start, 0.728),
          1.27
        );
        if (racer)
          trim.quad(
            spec.accentColor,
            ridge(start, 0.054),
            ridge(end, 0.055),
            ridge(end, 0.256),
            ridge(start, 0.257)
          );
        if (sports) {
          for (let i = 0; i < 3; i++) {
            const z = start + (end - start) * (0.19 + 0.091 * i);
            trim.quad(
              iron,
              ridge(z, 0.342),
              ridge(z + 0.038, 0.343),
              ridge(z + 0.038, 0.522),
              ridge(z, 0.523)
            );
          }
        }
      });
      if (!sports && !tall && !taxi && !police) {
        strip(suv || truck ? iron : chrome, side, W + 0.003, sill + 0.143, arch - ax + 0.01, ax - arch - 0.01, 0.022, 0.045);
      }
    }
  }
  // Fascias, brake units, rear diffuser, headlight signatures.
  const frontH = profile(L).level,
    backH = profile(-L).level;
  const y = frontH - 0.14,
    yRear = backH - 0.142;
  trim.box(black, 0, y, L + 0.01, W * (sports ? 0.63 : 0.875), 0.184, 0.038);
  for (const k of [-1, 0, 1])
    trim.box(sports ? iron : steel, 0, y + k * 0.05, L + 0.035, W * (sports ? 0.56 : 0.823), 0.014, 0.021);
  asPart(PART.bumperF, () => trim.box(rubber, 0, sill + 0.214, L + 0.01, W * 1.46, 0.156, 0.04));
  asPart(PART.bumperR, () => trim.box(black, 0, sill + 0.223, -L - 0.01, W * 0.62, 0.159, 0.04));
  if (racer || police || hatch) tails.box(white, 0, yRear, -L - 0.037, W * 1.68, 0.034, 0.027);
  for (const s of [-1, 1]) {
    trim.box(black, s * W * 0.685, y, L + 0.013, W * 0.475, 0.185, 0.045);
    if (gt || suv) {
      for (const u of [0.575, 0.784]) {
        const lens = new T.Mesh(
          new T.CylinderGeometry(0.076, 0.076, 0.054, 10).rotateX(Math.PI / 2),
          headlightMaterial
        );
        lens.position.set(s * W * u, y, L + 0.041);
        lens.userData.part = s < 0 ? PART.lampFR : PART.lampFL;
        bodyGroup.add(lens);
      }
    }
    asPart(s < 0 ? PART.lampFR : PART.lampFL, () => {
      if (!gt && !suv) {
        light.box(white, s * W * 0.688, y + 0.028, L + 0.044, W * 0.394, sports ? 0.038 : 0.067, 0.031);
        light.box(white, s * W * 0.83, y - 0.016, L + 0.045, 0.036, 0.107, 0.033);
      }
      trim.box(0xffa332, s * W * 0.891, y, L + 0.04, 0.045, 0.098, 0.04);
    });
    trim.box(black, s * W * 0.682, yRear, -L - 0.013, W * 0.46, 0.178, 0.042);
    asPart(s < 0 ? PART.lampRR : PART.lampRL, () => {
      tails.box(white, s * W * 0.68, yRear + 0.018, -L - 0.043, W * 0.391, 0.068, 0.032);
      tails.box(white, s * W * 0.82, yRear - 0.021, -L - 0.045, 0.051, 0.112, 0.034);
      trim.box(chrome, s * W * 0.6, yRear - 0.048, -L - 0.046, W * 0.21, 0.024, 0.02);
    });
    if (sports) {
      trim.box(black, s * W * 0.653, sill + 0.206, L + 0.028, 0.29, 0.158, 0.042);
      trim.box(spec.accentColor, s * W * 0.647, sill + 0.01, L + 0.049, 0.43, 0.021, 0.063);
    }
  }
  if (detail < 2) for (const p of pipesOf(id)) tailpipe(trim, p, sports || bus ? 0.16 : 0.13);
  // Model-specific silhouettes, fittings and hand-painted livery geometry.
  if (suv || van)
    for (const s of [-1, 1]) {
      trim.box(iron, s * topX * 0.89, top + 0.15, mid, 0.057, 0.06, roofLen * 0.87);
      for (const t of [-1, 1])
        trim.box(black, s * topX * 0.89, top + 0.096, mid + t * roofLen * 0.36, 0.078, 0.124, 0.135);
    }
  if (truck) {
    trim.box(black, 0, B + 0.042, -0.56 * L, W * 1.69, 0.045, L * 0.679);
    for (const s of [-1, 1]) paint.box(white, s * W * 0.878, B + 0.085, -0.575 * L, 0.152, 0.17, L * 0.736);
    for (let j = -4; j <= 4; j++) trim.box(iron, j * 0.16, B + 0.072, -0.568 * L, 0.053, 0.022, L * 0.651);
    paint.box(white, 0, B + 0.07, -0.935 * L, W * 1.85, 0.14, 0.116);
  }
  if (cargo) {
    const d = L + rearZ - 0.085;
    paint.box(white, 0, (H + B) / 2, (-L + rearZ) / 2 - 0.036, W * 1.96, H - B, d);
    for (const s of [-1, 1]) {
      trim.box(spec.accentColor, s * W * 0.982, H - 0.118, -L + d / 2, 0.025, 0.13, d);
      trim.box(steel, s * 0.438, 1.59, -L - 0.021, 0.032, 1.051, 0.038);
      lettering(
        bodyGroup,
        'TARAZ   EXPRESS',
        2.27,
        0.34,
        s * W * 0.995,
        1.61,
        -1.15,
        (s * Math.PI) / 2,
        '#122f45',
        '#f9cf71',
        undefined,
        kit
      );
    }
    trim.box(black, 0, 1.607, -L - 0.015, 0.025, 1.21, 0.019);
  }
  if (taxi || police || medical) {
    for (const s of [-1, 1]) {
      if (taxi) {
        for (let j = 0; j < 12; j++) {
          const z = (j - 5.5) * 0.141;
          strip(black, s, W + 0.012, B - 0.231 + (j % 2) * 0.092, z - 0.07, z + 0.07, 0.02, 0.091);
        }
      } else {
        strip(spec.accentColor, s, W + 0.011, B - 0.124, 0.145 - ax, ax - 0.145, 0.019, 0.102);
        if (police)
          lettering(
            bodyGroup,
            van || suv ? spec.kazakhTag + '   /   102' : 'POLISIA',
            1.47,
            0.294,
            s * (W + 0.027),
            0.608,
            0,
            (s * Math.PI) / 2,
            '#f1f6f9',
            '#183f76',
            [back, leafRoot(s)],
            kit
          );
        else {
          const x = s * (baseX - 0.027);
          for (const [h, d] of [
            [0.49, 0.15],
            [0.15, 0.49],
          ])
            trim.box(0xd6243a, x, 1.6, -0.66, 0.078, h, d);
        }
      }
    }
    if (taxi) {
      asPart(PART.sign, () => trim.box(0xffd154, 0, H + 0.086, mid, 0.577, 0.171, 0.265));
      for (const s of [-1, 1])
        lettering(
          bodyGroup,
          'TAXI',
          0.45,
          0.145,
          0,
          H + 0.09,
          mid + s * 0.136,
          s > 0 ? 0 : Math.PI,
          '#ffcb4e',
          '#111628',
          undefined,
          kit,
          PART.sign
        );
    }
  }
  const busDoor = [new Sculpt(), new Sculpt()];
  let sirenBar: VehicleVisualRig['sirenBar'];
  if (police || medical) {
    const barZ = medical ? topFront - 0.26 : mid;
    asPart(PART.sign, () => trim.box(iron, 0, H + 0.04, barZ, 1.19, 0.084, 0.239));
    const lamp = (x: number, c: number) => {
      const lamp = new T.Mesh(
        new T.BoxGeometry(0.532, 0.114, 0.22),
        new T.MeshStandardMaterial({ color: c, emissive: c })
      );
      lamp.position.set(x, H + 0.134, barZ);
      lamp.userData.part = ownParts.has(PART.sign) ? PART.sign : 0;
      bodyGroup.add(lamp);
      return lamp;
    };
    sirenBar = { red: lamp(-0.277, 0xff182d), blue: lamp(0.277, 0x0871ff) };
  }
  if (hatch || racer || gt) {
    const z = hatch ? topRear - 0.048 : -L + 0.19,
      height = hatch ? H + 0.037 : B + (racer ? 0.237 : 0.089);
    asPart(PART.spoiler, () => {
      for (const s of [-1, 1])
        trim.box(
          iron,
          s * 0.512,
          (height + (hatch ? top : B)) / 2,
          z,
          0.047,
          height - (hatch ? top : B),
          0.122
        );
      trim.box(black, 0, height, z, W * 1.699, 0.055, 0.231);
      if (racer) for (const s of [-1, 1]) trim.box(black, s * 0.72, height, z, 0.041, 0.153, 0.26);
    });
    if (racer)
      for (const s of [-1, 1]) {
        trim.box(spec.accentColor, s * 0.146, H + 0.002, mid, 0.197, 0.012, roofLen - 0.05);
        trim.box(black, s * W, sill + 0.16, -0.709, 0.042, 0.19, 0.48);
      }
  }
  if (police && (van || suv)) {
    // Reinforced grille, slotted rear windows, roof lights and unit numbers.
    trim.box(iron, 0, sill + 0.28, L + 0.09, 1.56, 0.095, 0.09);
    for (const s of [-1, 1]) {
      trim.box(iron, s * 0.492, sill + 0.44, L + 0.09, 0.064, 0.53, 0.079);
      if (van) {
        trim.box(iron, s * (baseX + 0.017), B + 0.42, -0.985, 0.06, 0.63, 2.12);
        for (let i = 0; i < 3; i++)
          trim.box(black, s * (baseX + 0.054), B + 0.49, -1.68 + i * 0.696, 0.023, 0.155, 0.471);
      }
      for (let i = 0; i < 3; i++)
        light.box(white, s * (0.097 + i * 0.19), H + 0.091, topFront - 0.13, 0.133, 0.083, 0.14);
    }
    lettering(bodyGroup, spec.kazakhTag, 1.04, 0.192, 0, B - 0.42, -L - 0.042, Math.PI, '#132134', '#ffdb88', undefined, kit);
  }
  if ((van && !police) || bus) {
    const title = bus ? '08   ТАРАЗ   •   ВОКЗАЛ' : '24   ТАРАЗ';
    if (bus) {
      trim.box(iron, 0, H - 0.047, -0.83, 1.51, 0.224, 2.22);
      for (let j = 0; j < 9; j++) trim.box(black, 0, H + 0.067, -1.61 + j * 0.182, 1.25, 0.019, 0.084);
      for (const s of [-1, 1]) {
        trim.box(0xffbc37, s * (W + 0.011), B - 0.076, 0, 0.025, 0.091, 2 * L - 0.34);
        // Fleet ribbon, passenger windows and lower utility panels.
        for (let j = -1; j <= 1; j++) trim.box(iron, s * (W + 0.012), 0.56, j * 1.15, 0.018, 0.37, 1.067);
        lettering(
          bodyGroup,
          'TARAZ    /    08',
          1.95,
          0.312,
          s * (W + 0.036),
          0.586,
          -0.72,
          (s * Math.PI) / 2,
          '#0b4251',
          '#f8ecbf',
          undefined,
          kit
        );
      }
      for (const z of [L - 0.92, 1.015])
        for (const k of [-1, 1]) {
          const x = -W - 0.044,
            // The two halves of the front door slide apart.
            to = z > 2 ? busDoor[k < 0 ? 0 : 1] : trim;
          to.box(black, x, 1.455, z + k * 0.292, 0.072, 2.343, 0.58);
          to.box(0x264351, x - 0.041, 1.565, z + k * 0.292, 0.024, 1.961, 0.482);
          to.box(0xfcbb44, x - 0.061, 0.37, z + k * 0.292, 0.024, 0.056, 0.512);
        }
      trim.box(black, 0, top - 0.211, L - 0.085, 2.236, 0.419, 0.133);
      lettering(bodyGroup, title, 2.141, 0.348, 0, top - 0.211, L + 0.001, 0, '#101c24', '#ffc643', undefined, kit);
      lettering(bodyGroup, '08', 0.634, 0.34, 0, top - 0.29, -L - 0.012, Math.PI, '#101c24', '#ffc643', undefined, kit);
      for (const s of [-1, 1]) {
        trim.box(black, s * 0.543, 1.381, L, 0.036, 0.658, 0.04, 0, 0, -0.66);
        light.box(white, s * 0.944, top - 0.083, L - 0.054, 0.139, 0.058, 0.066);
      }
    } else lettering(bodyGroup, title, 0.96, 0.162, 0, base + 0.168, frontZ - 0.029, 0, '#16344f', '#fff6b9', undefined, kit);
  }
  paint.mount(bodyGroup, paintMaterial, 'Bodywork', castShadows, marked);
  // Trim and wheels share a material, so the engine can draw them together.
  const fittings = solid(0.24);
  trim.mount(bodyGroup, fittings, 'Trim and fittings', castShadows, marked);
  const glazing = glassMaterial();
  glass.mount(bodyGroup, glazing, 'Glazing', false, marked);
  const doors: Door[] = [];
  if (bus) {
    const halves = busDoor.map((b, i) => {
      const g = new T.Group();
      g.name = 'Door half ' + (i + 1);
      g.userData.half = i;
      bodyGroup.add(g);
      b.mount(g, fittings, 'Door half', castShadows);
      return g;
    });
    doors.push({
      side: -1,
      leaf: halves[0],
      grip: new T.Vector3(-W - 0.09, 1.25, L - 0.95),
      open: (k) => halves.forEach((g, i) => g.position.set(-0.07 * Math.min(1, k * 4), 0, (i ? 1 : -1) * 0.53 * k)),
    });
  } else
    for (const s of [-1, 1] as const) {
      const root = leafRoot(s),
        { paint, trim, glass } = leafOf(s);
      bodyGroup.add(root);
      for (const m of [
        paint.mount(root, paintMaterial, 'Door skin', castShadows, marked),
        trim.mount(root, fittings, 'Door fittings', castShadows, marked),
        glass.mount(root, glazing, 'Door window', false, marked),
      ])
        m.position.copy(root.position).negate();
      doors.push({
        side: s,
        leaf: root,
        grip: new T.Vector3(s * (W + 0.03), B - 0.14, Math.max(back + 0.16, back)).sub(root.position),
        open: (k) => (root.rotation.y = -s * k * 1.12),
      });
    }
  light.mount(bodyGroup, headlightMaterial, 'LED units', false, marked);
  tails.mount(bodyGroup, tailLightMaterial, 'Brake lights', false, marked);
  const wheels: T.Group[] = [],
    pivots: T.Group[] = [];
  for (const s of [1, -1]) {
    const geo = wheel(R, s, sports, bus || truck || suv, detail);
    for (const z of [ax, -ax]) {
      const pivot = new T.Group(),
        spin = new T.Group(),
        tire = new T.Mesh(geo, fittings);
      tire.castShadow = castShadows;
      pivot.position.set(s * (W - (bus || truck || suv ? 0.13 : 0.105)), R, z);
      pivot.name = z > 0 ? 'Steering knuckle' : 'Rear axle';
      const tag = (z > 0 ? 'Front' : 'Rear') + (s > 0 ? '.L' : '.R');
      pivot.name += ' ' + tag;
      spin.name = 'Wheel ' + tag;
      spin.add(tire);
      pivot.add(spin);
      root.add(pivot);
      if (z > 0) pivots.push(pivot);
      wheels.push(spin);
    }
  }
  return {
    root,
    bodyGroup,
    paintMaterial,
    tailLightMaterial,
    headlightMaterial,
    flashMaterials: [paintMaterial],
    frontLeftPivot: pivots[0],
    frontRightPivot: pivots[1],
    wheels,
    sirenBar,
    glass: glazing,
    doors,
  };
}

/** Dark panes that hide the cabin. When somebody is inside they are made clear, see TarazWorldEngine. */
const glassMaterial = () =>
  new T.MeshStandardMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    roughness: 0.07,
    metalness: 0.15,
    envMapIntensity: 1.15,
  });
/** Look into the car, or not. */
export function clearGlass(m: T.MeshStandardMaterial, clear: boolean) {
  if (m.transparent === clear) return;
  m.transparent = clear;
  m.opacity = clear ? 0.4 : 1;
  m.depthWrite = !clear;
  m.needsUpdate = true;
}

/** Seats, dashboard, lining and steering wheel for the cars that can be seen into. */
export function buildCabin(spec: VehicleHandlingSpec): NonNullable<VehicleVisualRig['cabin']> {
  const { id } = spec,
    { seat, door }: Cab = cabOf(id),
    W = spec.width / 2,
    L = spec.length / 2,
    [rear, , , front, B] = profiles[id],
    bus = id === 'city_bus',
    rearZ = L * rear + 0.06,
    frontZ = L * front - 0.05,
    b = new Sculpt(),
    cloth = 0x3b3f49,
    seam = 0x2a2d35,
    dark = 0x181b21;
  const lean = (seat.recline * Math.PI) / 180;
  const chair = (x: number, y: number, z: number, w: number, tilt: number) => {
    b.box(cloth, x, y - 0.17, z + 0.13, w, 0.13, 0.5, -0.12);
    b.box(seam, x, y - 0.16, z + 0.13, w * 0.52, 0.14, 0.5, -0.12);
    const up = (k: number, off: number): [number, number] => [y - 0.12 + Math.cos(tilt) * k + Math.sin(tilt) * off, z - 0.13 - Math.sin(tilt) * k + Math.cos(tilt) * -off];
    const [y0, z0] = up(0.33, 0.02),
      [y1, z1] = up(0.72, 0.03);
    b.box(cloth, x, y0, z0, w, 0.62, 0.11, -tilt);
    b.box(seam, x, y0, z0 + 0.012, w * 0.5, 0.6, 0.11, -tilt);
    b.box(seam, x, y1, z1, w * 0.52, 0.15, 0.085, -tilt);
  };
  // Floor, lining and inner walls.
  b.box(dark, 0, seat.floor - 0.02, (rearZ + frontZ) / 2, W * 1.8, 0.03, frontZ - rearZ);
  b.quad(0x33363d, [-W * 0.7, door.top - 0.02, L * profiles[id][1]], [W * 0.7, door.top - 0.02, L * profiles[id][1]], [W * 0.7, door.top - 0.02, L * profiles[id][2]], [-W * 0.7, door.top - 0.02, L * profiles[id][2]]);
  for (const s of [-1, 1]) {
    const x = s * (W - 0.07);
    b.quad(seam, [x, seat.floor, rearZ], [x, seat.floor, bus ? frontZ : door.back], [x, B - 0.02, bus ? frontZ : door.back], [x, B - 0.02, rearZ]);
  }
  // Dashboard with a hood over the instruments.
  const face = seat.wheel.z + (bus ? 0.16 : 0.13);
  b.box(dark, 0, (B - 0.03 + seat.floor + 0.32) / 2, (face + frontZ) / 2 + 0.05, W * 1.8, B - 0.35 - seat.floor, frontZ - face + 0.1);
  b.box(0x23272f, seat.x, B - 0.01, face + 0.05, 0.42, 0.09, 0.2, 0.2);
  b.box(0x0f7f97, seat.x, B - 0.01, face - 0.052, 0.3, 0.05, 0.012, 0.2);
  b.box(seam, 0, seat.floor + 0.14, seat.z + 0.16, 0.2, 0.2, 0.86);
  chair(seat.x, seat.y, seat.z, 0.48, lean);
  if (bus) {
    for (let k = 0; k < 5; k++) for (const s of [-1, 1]) chair(s * 0.78, 1.36, 1.9 - k * 1.25, 0.72, 0.12);
    b.box(seam, seat.x, 1.7, seat.z - 0.45, 0.95, 1.3, 0.04);
  } else {
    chair(-seat.x, seat.y, seat.z, 0.48, lean);
    const bench = door.back - 0.62;
    if (rearZ < bench - 0.3) chair(0, seat.y + 0.01, bench, W * 1.45, 0.34);
  }
  const root = new T.Group(),
    material = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, side: T.DoubleSide });
  root.name = 'Cabin';
  b.mount(root, material, 'Seats and dashboard').receiveShadow = true;
  // The rim turns inside a column that leans towards the driver.
  const column = new T.Group(),
    wheel = new T.Group(),
    r = new Sculpt(),
    { x, y, z, r: radius, tilt } = seat.wheel;
  column.position.set(x, y, z);
  column.rotation.x = (tilt * Math.PI) / 180;
  const n = 18;
  for (let i = 0; i < n; i++) {
    const a = ((i + 0.5) * TAU) / n;
    r.box(0x14161b, Math.cos(a) * radius, Math.sin(a) * radius, 0, 0.026, (TAU * radius) / n + 0.008, 0.028, 0, 0, a);
  }
  for (const a of [0, Math.PI, -Math.PI / 2]) r.box(0x30353f, Math.cos(a) * radius * 0.5, Math.sin(a) * radius * 0.5, 0.004, radius, 0.034, 0.014, 0, 0, a);
  r.box(0x20242c, 0, 0, -0.004, 0.11, 0.09, 0.035);
  const shaft = new Sculpt();
  shaft.box(dark, 0, 0, 0.13, 0.05, 0.05, 0.24);
  shaft.mount(column, material, 'Column');
  r.mount(wheel, material, 'Steering wheel');
  column.add(wheel);
  root.add(column);
  return { root, wheel };
}

/** Motorbike and BMX. The rider is Nurislam's own model, posed by the engine. */
function buildTwoWheeler(spec: VehicleHandlingSpec, castShadows: boolean, kit?: KitPlan): VehicleVisualRig {
  const root = new T.Group(),
    bodyGroup = new T.Group();
  root.name = spec.name;
  bodyGroup.name = 'Leaning frame';
  root.add(bodyGroup);
  const motor = spec.id === 'steppe_bike';
  const [, , , , , axle, R] = profiles[spec.id];
  const az = (spec.length / 2) * axle;
  const paint = new Sculpt(),
    trim = new Sculpt(),
    light = new Sculpt(),
    tails = new Sculpt();
  if (motor) {
    paint.loft(
      white,
      [
        [0.62, 0.1, 0.2, 0.12],
        [0.78, 0.16, 0.31, 0.14],
        [0.92, 0.13, 0.24, 0.12],
        [0.96, 0.05, 0.1, 0.1],
      ],
      12
    );
    paint.box(white, 0, 0.83, -0.62, 0.17, 0.09, 0.42, 0.24);
    paint.box(white, 0, 0.9, 0.57, 0.24, 0.27, 0.16, -0.34);
    for (const s of [-1, 1]) paint.box(white, s * 0.13, 0.6, 0.3, 0.03, 0.34, 0.46, 0.12);
    trim.box(black, 0, 0.84, -0.33, 0.23, 0.08, 0.56);
    trim.box(iron, 0, 0.42, 0.02, 0.24, 0.32, 0.42);
    for (let i = 0; i < 4; i++) trim.box(steel, 0, 0.35 + i * 0.07, 0.03, 0.28, 0.018, 0.4);
    trim.box(chrome, 0.17, 0.36, -0.42, 0.09, 0.1, 0.62, 0.12);
    trim.box(black, 0, 0.42, -0.42, 0.07, 0.07, 0.62, 0.16);
    for (const p of pipesOf(spec.id)) tailpipe(trim, p, 0.05);
    for (const s of [-1, 1]) trim.box(chrome, s * 0.09, 0.66, 0.6, 0.04, 0.74, 0.04, -0.34);
    trim.box(black, 0, 1.02, 0.4, 0.66, 0.035, 0.035);
    for (const s of [-1, 1]) {
      trim.box(rubber, s * 0.29, 1.02, 0.37, 0.12, 0.05, 0.05);
      trim.box(chrome, s * 0.24, 1.17, 0.45, 0.1, 0.06, 0.02);
      trim.box(iron, s * 0.2, 0.33, -0.12, 0.16, 0.03, 0.05);
    }
    light.box(white, 0, 0.88, 0.67, 0.17, 0.12, 0.03, -0.34);
    tails.box(white, 0, 0.86, -0.84, 0.13, 0.05, 0.03);
  } else {
    const tube = (x0: number, y0: number, z0: number, y1: number, z1: number, w = 0.045) => {
      const len = Math.hypot(y1 - y0, z1 - z0);
      paint.box(white, x0, (y0 + y1) / 2, (z0 + z1) / 2, w, w, len, -Math.atan2(y1 - y0, z1 - z0));
    };
    tube(0, 0.62, -0.18, 0.66, 0.42);
    tube(0, 0.3, -0.06, 0.6, 0.42);
    tube(0, 0.3, -0.06, 0.64, -0.2);
    for (const s of [-1, 1]) {
      tube(s * 0.05, 0.28, -az, 0.3, -0.06, 0.03);
      tube(s * 0.05, 0.28, -az, 0.6, -0.2, 0.03);
      tube(s * 0.06, 0.27, az, 0.68, 0.43, 0.035);
      trim.box(black, s * 0.13, 0.3 - s * 0.1, -0.06 + s * 0.1, 0.12, 0.03, 0.09);
      trim.box(rubber, s * 0.25, 0.96, 0.36, 0.12, 0.045, 0.045);
    }
    trim.box(black, 0, 0.72, -0.22, 0.13, 0.05, 0.25);
    trim.box(chrome, 0, 0.95, 0.38, 0.54, 0.03, 0.03);
    trim.box(chrome, 0, 0.82, 0.41, 0.03, 0.26, 0.03);
    light.box(white, 0, 0.78, 0.47, 0.04, 0.04, 0.02);
    tails.box(white, 0, 0.62, -0.31, 0.05, 0.05, 0.02);
  }
  const paintMaterial = new T.MeshPhysicalMaterial({
    color: spec.primaryColor,
    vertexColors: true,
    metalness: 0.34,
    roughness: 0.285,
    clearcoat: 0.48,
    side: T.DoubleSide,
  });
  const tailLightMaterial = new T.MeshStandardMaterial({
    color: 0xaa1716,
    emissive: 0xff2a1c,
    emissiveIntensity: 0.55,
  });
  const headlightMaterial = new T.MeshStandardMaterial({
    color: 0xfff6dd,
    emissive: 0xffecc0,
    emissiveIntensity: 0.66,
  });
  paint.mount(bodyGroup, paintMaterial, 'Bodywork', castShadows);
  trim.mount(bodyGroup, solid(0.4), 'Trim and fittings', castShadows);
  light.mount(bodyGroup, headlightMaterial, 'LED units');
  tails.mount(bodyGroup, tailLightMaterial, 'Brake lights');
  const wheels: T.Group[] = [],
    pivots: T.Group[] = [];
  const detail = kit?.detail ?? 0;
  const tyre = new T.TorusGeometry(R - (motor ? 0.075 : 0.035), motor ? 0.075 : 0.035, [8, 5, 3][detail], [22, 14, 9][detail]).rotateY(
    Math.PI / 2
  );
  const spokes = new Sculpt();
  for (let i = 0; i < 5; i++) {
    const a = (i * Math.PI) / 5;
    spokes.box(chrome, 0, 0, 0, 0.025, (R - 0.08) * 2, motor ? 0.05 : 0.018, a);
  }
  const hub = spokes.geometry();
  for (const z of [az, -az]) {
    const pivot = new T.Group(),
      spin = new T.Group();
    pivot.position.set(0, R, z);
    spin.name = z > 0 ? 'Wheel Front' : 'Wheel Rear';
    const rubberMesh = new T.Mesh(tyre, new T.MeshStandardMaterial({ color: rubber, roughness: 0.9 }));
    rubberMesh.castShadow = castShadows;
    spin.add(rubberMesh, new T.Mesh(hub, solid(0.5)));
    pivot.add(spin);
    // Wheels lean with the frame.
    bodyGroup.add(pivot);
    wheels.push(spin);
    pivots.push(pivot);
  }
  return {
    root,
    bodyGroup,
    paintMaterial,
    tailLightMaterial,
    headlightMaterial,
    flashMaterials: [paintMaterial],
    frontLeftPivot: pivots[0],
    frontRightPivot: pivots[0],
    wheels,
    doors: [],
  };
}
