import * as T from 'three';
import { Sculpt, type P } from './sculpt';
import type { VehicleHandlingSpec, VehicleArchetypeId } from './types';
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
}

// Profile stations are fractions of half the body length, with +Z forward.
// Rear glass foot, rear roof, front roof, windscreen foot, belt, axle offset, wheel radius.
type Profile = [number, number, number, number, number, number, number];
const profiles: Record<VehicleArchetypeId, Profile> = {
  silk_sedan: [-0.76, -0.42, 0.15, 0.52, 0.925, 0.614, 0.349],
  taraz_taxi: [-0.81, -0.48, 0.19, 0.54, 0.955, 0.632, 0.335],
  steppe_suv: [-0.94, -0.86, 0.31, 0.61, 1.135, 0.639, 0.425],
  tolebi_gt: [-0.81, -0.34, 0.074, 0.45, 0.845, 0.635, 0.36],
  patrol_cruiser: [-0.71, -0.45, 0.19, 0.535, 0.97, 0.623, 0.36],
  hatch_sport: [-0.92, -0.77, 0.18, 0.59, 0.912, 0.633, 0.34],
  steppe_pickup: [-0.22, -0.16, 0.28, 0.586, 1.154, 0.64, 0.422],
  marshrutka_van: [-0.97, -0.934, 0.529, 0.807, 1.081, 0.646, 0.362],
  bazaar_delivery: [0.16, 0.19, 0.55, 0.84, 1.093, 0.63, 0.372],
  silk_racer: [-0.68, -0.335, 0.047, 0.552, 0.799, 0.666, 0.342],
  taraz_ambulance: [-0.975, -0.955, 0.47, 0.804, 1.142, 0.621, 0.37],
  city_bus: [-0.984, -0.975, 0.931, 0.988, 1.045, 0.597, 0.46],
  // Two-wheelers only use the last pair: axle offset and wheel radius.
  steppe_bike: [0, 0, 0, 0, 0, 0.66, 0.32],
  city_bmx: [0, 0, 0, 0, 0, 0.66, 0.265],
};
export const wheelRadius = (id: VehicleArchetypeId) => profiles[id][6];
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
function wheel(r: number, side: number, sports: boolean, heavy: boolean) {
  const shape = new Sculpt(),
    depth = heavy ? 0.158 : 0.124;
  const lip = sports ? 0.714 : heavy ? 0.52 : 0.622;
  const profile = [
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
  const n = 18;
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
  fg: string
) {
  if (typeof document === 'undefined') return;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = Math.round((512 * h) / w);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, canvas.height);
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 ' + Math.floor(canvas.height * 0.81) + 'px Arial,sans-serif';
  ctx.fillText(label, 256, canvas.height * 0.54, 486);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 4;
  const m = new T.Mesh(
    new T.PlaneGeometry(w, h),
    new T.MeshBasicMaterial({ map: texture, toneMapped: false })
  );
  m.name = label;
  m.position.set(x, y, z);
  m.rotation.y = yaw;
  parent.add(m);
}

export function buildVehicleMesh(
  spec: VehicleHandlingSpec,
  textures: ProceduralTextureSet,
  castShadows: boolean
): VehicleVisualRig {
  if (spec.twoWheels) return buildTwoWheeler(spec, castShadows);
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
  const sill = bus ? 0.24 : sports ? 0.145 : truck || suv ? 0.29 : 0.197;
  const paint = new Sculpt(),
    trim = new Sculpt(),
    glass = new Sculpt(),
    light = new Sculpt(),
    tails = new Sculpt();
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
  const stations = [-L, -L + 0.14, L - 0.14, L, 0];
  for (const a of [-ax, ax])
    for (let i = 0; i <= 8; i++) stations.push(a - arch * Math.cos((i * Math.PI) / 8));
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
      for (let k = 0; k < 3; k++) {
        if (a[0][2] === b[0][2]) continue;
        paint.quad(k === 0 ? 0xcdd3dc : white, a[k], b[k], b[k + 1], a[k + 1], k === 0 ? 1.37 : 1);
      }
    }
    for (const a of [-ax, ax])
      for (let i = 0; i < 8; i++) {
        const pt = (j: number, rad: number, x: number): P => [
          side * x,
          R + rad * Math.sin((j * Math.PI) / 8),
          a - rad * Math.cos((j * Math.PI) / 8),
        ];
        trim.quad(
          black,
          pt(i, arch, W - 0.245),
          pt(i + 1, arch, W - 0.245),
          pt(i + 1, arch, W),
          pt(i, arch, W)
        );
        const edge = arch + (suv || truck ? 0.053 : 0.022);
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
  trim.box(black, 0, sill + 0.09, 0, W * 1.49, 0.182, 2 * L - 0.15);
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
    trim.box(rubber, 0, sill + 0.064, z, 1.875 * W, 0.132, 0.052);
    trim.box(steel, 0, sill + 0.12, z + s * 0.031, W * 1.81, 0.027, 0.029);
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
      '#152132'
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
  const panes = bus ? 8 : cargo || truck || sports ? 1 : van ? 4 : suv || medical ? 3 : 2;
  for (const s of [-1, 1]) {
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
    panel(trim, rubber, 0, 1, -0.024, 1.035);
    for (let j = 0; j < panes; j++) {
      const margin = 0.034 / (frontZ - rearZ),
        a = j / panes + margin,
        b = (j + 1) / panes - margin;
      if (medical && j < 2) {
        panel(paint, white, a, b, 0, 1, 0.004);
        continue;
      }
      panel(glass, 0x152633, a, b, 0.022, 0.96, 0.006, 3.6);
      panel(glass, 0x395971, a, b, 0.72, 0.79, 0.009, 1.25);
      if (!bus && (!suv || j > 0) && (!van || j === 1 || j === 3)) {
        trim.box(
          iron,
          s * (W + 0.009),
          B - 0.14,
          T.MathUtils.clamp(rearZ + (frontZ - rearZ) * (a + 0.07), -ax + arch + 0.12, ax - arch - 0.12),
          0.033,
          0.04,
          0.168
        );
        if (j > 0 && j < 3) {
          const z = rearZ + ((frontZ - rearZ) * j) / panes;
          if (Math.abs(z) < ax - arch)
            trim.box(iron, s * (W + 0.005), (B + sill) / 2, z, 0.012, B - sill - 0.045, 0.012);
        }
      }
    }
    panel(trim, chrome, 0, 1, -0.038, -0.002, 0.01);
    panel(paint, white, 0, tall ? 0.024 : 0.077, 0, 1, 0.014);
    panel(paint, white, tall ? 0.975 : 0.962, 1, 0, 1, 0.016);
    const mirrorY = bus ? 2.06 : B + 0.132;
    trim.box(black, s * (W + 0.018), mirrorY - 0.05, frontZ - 0.14, 0.24, 0.05, 0.078);
    trim.box(iron, s * (W + 0.135), mirrorY, frontZ - 0.12, 0.185, bus ? 0.36 : 0.116, 0.128);
    trim.box(chrome, s * (W + 0.135), mirrorY, frontZ - 0.19, 0.155, bus ? 0.314 : 0.086, 0.017);
  }
  for (const s of [-1, 1]) {
    const u = s < 0 ? 0 : 1;
    glass.quad(0x172531, pane(-1, u, 0), pane(1, u, 0), pane(1, u, 1), pane(-1, u, 1), 4.25);
    const corner = (side: number, k: number): P => {
      const p = pane(side, u, k);
      p[2] += 0.009 * s;
      return p;
    };
    glass.quad(0x52778e, corner(-1, 0.78), corner(1, 0.78), corner(1, 0.855), corner(-1, 0.855), 0.86);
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
    16,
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
      if (!tall) {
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
      }
      if (!sports && !tall && !taxi && !police) {
        trim.box(
          suv || truck ? iron : chrome,
          side * (W + 0.003),
          sill + 0.143,
          0,
          0.022,
          0.045,
          2 * (ax - arch) - 0.02
        );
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
  trim.box(rubber, 0, sill + 0.214, L + 0.01, W * 1.46, 0.156, 0.04);
  trim.box(black, 0, sill + 0.223, -L - 0.01, W * 0.62, 0.159, 0.04);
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
        bodyGroup.add(lens);
      }
    } else {
      light.box(white, s * W * 0.688, y + 0.028, L + 0.044, W * 0.394, sports ? 0.038 : 0.067, 0.031);
      light.box(white, s * W * 0.83, y - 0.016, L + 0.045, 0.036, 0.107, 0.033);
    }
    trim.box(0xffa332, s * W * 0.891, y, L + 0.04, 0.045, 0.098, 0.04);
    trim.box(black, s * W * 0.682, yRear, -L - 0.013, W * 0.46, 0.178, 0.042);
    tails.box(white, s * W * 0.68, yRear + 0.018, -L - 0.043, W * 0.391, 0.068, 0.032);
    tails.box(white, s * W * 0.82, yRear - 0.021, -L - 0.045, 0.051, 0.112, 0.034);
    trim.box(chrome, s * W * 0.6, yRear - 0.048, -L - 0.046, W * 0.21, 0.024, 0.02);
    if (sports || suv) trim.box(steel, s * 0.644, sill + 0.043, -L - 0.032, 0.16, 0.083, 0.078);
    if (sports) {
      trim.box(black, s * W * 0.653, sill + 0.206, L + 0.028, 0.29, 0.158, 0.042);
      trim.box(spec.accentColor, s * W * 0.647, sill + 0.01, L + 0.049, 0.43, 0.021, 0.063);
    }
  }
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
        '#f9cf71'
      );
    }
    trim.box(black, 0, 1.607, -L - 0.015, 0.025, 1.21, 0.019);
  }
  if (taxi || police || medical) {
    for (const s of [-1, 1]) {
      if (taxi) {
        for (let j = 0; j < 12; j++)
          trim.box(black, s * (W + 0.012), B - 0.231 + (j % 2) * 0.092, (j - 5.5) * 0.141, 0.02, 0.091, 0.14);
      } else {
        trim.box(spec.accentColor, s * (W + 0.011), B - 0.124, 0, 0.019, 0.102, 2 * ax - 0.29);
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
            '#183f76'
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
      trim.box(0xffd154, 0, H + 0.086, mid, 0.577, 0.171, 0.265);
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
          '#111628'
        );
    }
  }
  let sirenBar: VehicleVisualRig['sirenBar'];
  if (police || medical) {
    const barZ = medical ? topFront - 0.26 : mid;
    trim.box(iron, 0, H + 0.04, barZ, 1.19, 0.084, 0.239);
    const lamp = (x: number, c: number) => {
      const lamp = new T.Mesh(
        new T.BoxGeometry(0.532, 0.114, 0.22),
        new T.MeshStandardMaterial({ color: c, emissive: c })
      );
      lamp.position.set(x, H + 0.134, barZ);
      bodyGroup.add(lamp);
      return lamp;
    };
    sirenBar = { red: lamp(-0.277, 0xff182d), blue: lamp(0.277, 0x0871ff) };
  }
  if (hatch || racer || gt) {
    const z = hatch ? topRear - 0.048 : -L + 0.19,
      height = hatch ? H + 0.037 : B + (racer ? 0.237 : 0.089);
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
    if (racer)
      for (const s of [-1, 1]) {
        trim.box(spec.accentColor, s * 0.146, H + 0.002, mid, 0.197, 0.012, roofLen - 0.05);
        trim.box(black, s * 0.72, height, z, 0.041, 0.153, 0.26);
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
    lettering(bodyGroup, spec.kazakhTag, 1.04, 0.192, 0, B - 0.42, -L - 0.042, Math.PI, '#132134', '#ffdb88');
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
          '#f8ecbf'
        );
      }
      for (const z of [L - 0.92, 1.015]) {
        for (const k of [-1, 1]) {
          const x = -W - 0.044;
          trim.box(black, x, 1.455, z + k * 0.292, 0.072, 2.343, 0.58);
          trim.box(0x264351, x - 0.041, 1.565, z + k * 0.292, 0.024, 1.961, 0.482);
          trim.box(0xfcbb44, x - 0.061, 0.37, z + k * 0.292, 0.024, 0.056, 0.512);
        }
      }
      trim.box(black, 0, top - 0.211, L - 0.085, 2.236, 0.419, 0.133);
      lettering(bodyGroup, title, 2.141, 0.348, 0, top - 0.211, L + 0.001, 0, '#101c24', '#ffc643');
      lettering(bodyGroup, '08', 0.634, 0.34, 0, top - 0.29, -L - 0.012, Math.PI, '#101c24', '#ffc643');
      for (const s of [-1, 1]) {
        trim.box(black, s * 0.543, 1.381, L, 0.036, 0.658, 0.04, 0, 0, -0.66);
        light.box(white, s * 0.944, top - 0.083, L - 0.054, 0.139, 0.058, 0.066);
      }
    } else lettering(bodyGroup, title, 0.96, 0.162, 0, base + 0.168, frontZ - 0.029, 0, '#16344f', '#fff6b9');
  }
  paint.mount(bodyGroup, paintMaterial, 'Bodywork', castShadows);
  // Trim and wheels share a material, so the engine can draw them together.
  const fittings = solid(0.24);
  trim.mount(bodyGroup, fittings, 'Trim and fittings', castShadows);
  glass.mount(
    bodyGroup,
    new T.MeshStandardMaterial({
      vertexColors: true,
      side: T.DoubleSide,
      roughness: 0.07,
      metalness: 0.15,
      envMapIntensity: 1.15,
    }),
    'Glazing'
  );
  light.mount(bodyGroup, headlightMaterial, 'LED units');
  tails.mount(bodyGroup, tailLightMaterial, 'Brake lights');
  const wheels: T.Group[] = [],
    pivots: T.Group[] = [];
  for (const s of [1, -1]) {
    const geo = wheel(R, s, sports, bus || truck || suv);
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
  };
}

/** Motorbike and BMX. The rider is Nurislam's own model, posed by the engine. */
function buildTwoWheeler(spec: VehicleHandlingSpec, castShadows: boolean): VehicleVisualRig {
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
  const tyre = new T.TorusGeometry(R - (motor ? 0.075 : 0.035), motor ? 0.075 : 0.035, 8, 22).rotateY(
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
  };
}
