import type { Division } from './response';
import * as THREE from 'three';
import { ANKLE, at, boneGroups, OFFSET, REST, type Side } from './motion/skeleton';
import type { Cloth } from './motion/skin';
import { Sculpt, tint, type P, type Ring } from './sculpt';
import { paintTexture, type ProceduralTextureSet } from './textures';
import type { NpcAppearanceId } from './types';
export type FaceMood = 'happy' | 'cheerful' | 'calm';

export interface CharacterVisualRig {
  service?: { gun: THREE.Group; flash: THREE.Mesh; trace: THREE.Mesh };
  /** Colour of the bare skin. */
  skin: number;
  root: THREE.Group;
  /** One group per joint, in the order of BONES in motion/skeleton.ts. */
  bones: THREE.Group[];
  /** What the skin follows. The trunk has its own groups, so it can be broader than its bones. */
  flesh: THREE.Group[];
  faceMat: THREE.MeshBasicMaterial;
  baseMood: FaceMood;
  emotionSprite: THREE.Sprite;
  nameSprite?: THREE.Sprite;
  shadowDisc: THREE.Mesh;
}

interface CharacterAppearanceSpec {
  division?: Division;
  jacketColor: number;
  shirtAccentColor?: number;
  pantsColor: number;
  shoeColor?: number;
  hairColor: number;
  skinColor: number;
  backpackColor?: number;
  hairStyle?: 'short' | 'cap' | 'parted' | 'bun' | 'bob';
  mood: FaceMood;
  hasCap?: boolean;
  capColor?: number;
  hasGlasses?: boolean;
  hasAk47OnBack?: boolean;
  badgeText?: string;
  badgeAccent?: string;
}

function makeNpcNameSprite(label: string, accentHex: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 64);

  ctx.fillStyle = 'rgba(13, 17, 23, 0.88)';
  ctx.beginPath();
  ctx.roundRect(10, 10, 236, 44, 10);
  ctx.fill();

  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = accentHex;
  ctx.fillRect(16, 16, 6, 32);

  ctx.font = 'bold 21px "Space Grotesk", "Inter", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f8fafc';
  ctx.fillText(label, 132, 33);

  const tex = paintTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: true,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(2.5, 0.62, 1);
  sprite.position.set(0, 2.34, 0);
  return sprite;
}

export const NPC_APPEARANCES: Record<NpcAppearanceId, CharacterAppearanceSpec> = {
  bekzat: {
    jacketColor: 0x1d4ed8,
    shirtAccentColor: 0xf8fafc,
    pantsColor: 0x1e293b,
    shoeColor: 0xf1f5f9,
    hairColor: 0x111827,
    skinColor: 0xd9a782,
    backpackColor: 0x3f6212,
    hairStyle: 'short',
    mood: 'cheerful',
    hasGlasses: true,
    badgeText: 'BEKZAT · FRIEND',
    badgeAccent: '#38bdf8',
  },
  dimash: {
    jacketColor: 0x0f766e,
    shirtAccentColor: 0xfef3c7,
    pantsColor: 0x786852,
    shoeColor: 0x334155,
    hairColor: 0x1f2937,
    skinColor: 0x8d5524,
    backpackColor: 0x7c2d12,
    hairStyle: 'parted',
    mood: 'happy',
    hasAk47OnBack: true,
    badgeText: 'DIMASH · FRIEND',
    badgeAccent: '#34d399',
  },
  damir: {
    jacketColor: 0xd97706,
    shirtAccentColor: 0xfef3c7,
    pantsColor: 0x1e293b,
    shoeColor: 0xf8fafc,
    hairColor: 0x18181b,
    skinColor: 0xdda883,
    backpackColor: 0x1e3a8a,
    hairStyle: 'short',
    mood: 'cheerful',
    badgeText: 'DAMIR · FRIEND',
    badgeAccent: '#fbbf24',
  },
  citizen_amber: {
    jacketColor: 0xb45309,
    shirtAccentColor: 0xfef3c7,
    pantsColor: 0x293241,
    hairColor: 0x1e1b18,
    skinColor: 0xd9a782,
    hairStyle: 'short',
    mood: 'happy',
  },
  citizen_teal: {
    jacketColor: 0x0e7490,
    shirtAccentColor: 0xf1f5f9,
    pantsColor: 0x1f2937,
    hairColor: 0x2a1d17,
    skinColor: 0xe2b796,
    hairStyle: 'bob',
    mood: 'cheerful',
  },
  officer: {
    jacketColor: 0x153869,
    shirtAccentColor: 0x71cde4,
    pantsColor: 0x162138,
    hairColor: 0x12203e,
    skinColor: 0xc89a73,
    hairStyle: 'cap',
    mood: 'calm',
  },
  crew_talas: {
    jacketColor: 0x2f8f4a,
    shirtAccentColor: 0xf1efe2,
    pantsColor: 0x23272f,
    hairColor: 0x1b1a1c,
    skinColor: 0xd7a47d,
    capColor: 0x1f6c36,
    hairStyle: 'cap',
    mood: 'calm',
  },
  crew_cobra: {
    jacketColor: 0x7a3fae,
    shirtAccentColor: 0x1d1a26,
    pantsColor: 0x201d2a,
    hairColor: 0x17151a,
    skinColor: 0xcf9a74,
    capColor: 0x4e2378,
    hairStyle: 'cap',
    mood: 'calm',
  },
  crew_wolf: {
    jacketColor: 0xd09a22,
    shirtAccentColor: 0x26221a,
    pantsColor: 0x2b2a2c,
    hairColor: 0x1c1a18,
    skinColor: 0xdba987,
    capColor: 0x8a6313,
    hairStyle: 'cap',
    mood: 'calm',
  },
  citizen_burgundy: {
    jacketColor: 0x881337,
    shirtAccentColor: 0xfde68a,
    pantsColor: 0x1e293b,
    hairColor: 0x1c1917,
    skinColor: 0xdba987,
    hairStyle: 'bun',
    mood: 'happy',
  },
  citizen_slate: {
    jacketColor: 0x475569,
    shirtAccentColor: 0xe2e8f0,
    pantsColor: 0x1e293b,
    hairColor: 0x9ca3af,
    skinColor: 0xd49f7b,
    hairStyle: 'parted',
    mood: 'calm',
  },
  citizen_sand: {
    jacketColor: 0xc2a878,
    shirtAccentColor: 0xffffff,
    pantsColor: 0x334155,
    hairColor: 0x292524,
    skinColor: 0xdcb08e,
    hairStyle: 'bob',
    mood: 'cheerful',
  },
  citizen_navy: {
    jacketColor: 0x1e3a8a,
    shirtAccentColor: 0xbae6fd,
    pantsColor: 0x374151,
    hairColor: 0x18181b,
    skinColor: 0xd6a17c,
    hairStyle: 'short',
    mood: 'happy',
  },
};

function moodToFaceTexture(mood: FaceMood, textures: ProceduralTextureSet): THREE.CanvasTexture {
  if (mood === 'cheerful') return textures.faceCheerfulMap;
  if (mood === 'calm') return textures.faceCalmMap;
  return textures.faceHappyMap;
}

type Identity = NpcAppearanceId | 'nurislam';
const student: CharacterAppearanceSpec = {
  jacketColor: 0xc75927,
  shirtAccentColor: 0xffe3ae,
  pantsColor: 0x27384e,
  hairColor: 0x241d1b,
  skinColor: 0xdda37a,
  backpackColor: 0x22395a,
  shoeColor: 0xf2eada,
  hairStyle: 'cap',
  hasCap: true,
  mood: 'cheerful',
};
const ink = 0x162031,
  cream = 0xf5ead8,
  gold = 0xffba4a,
  navy = 0x172e50;

function moodSprite() {
  const emotionCanvas = document.createElement('canvas');
  emotionCanvas.width = 96;
  emotionCanvas.height = 96;
  const ectx = emotionCanvas.getContext('2d')!;
  ectx.fillStyle = 'rgba(15, 23, 42, 0.9)';
  ectx.beginPath();
  ectx.arc(48, 44, 34, 0, Math.PI * 2);
  ectx.fill();
  ectx.strokeStyle = '#fbbf24';
  ectx.lineWidth = 4;
  ectx.stroke();
  ectx.fillStyle = '#fef08a';
  ectx.font = 'bold 42px sans-serif';
  ectx.textAlign = 'center';
  ectx.textBaseline = 'middle';
  ectx.fillText('★', 48, 46);
  const emotionTex = new THREE.CanvasTexture(emotionCanvas);
  emotionTex.colorSpace = THREE.SRGBColorSpace;

  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: emotionTex, transparent: true }));
  sprite.scale.set(0.42, 0.42, 1);
  sprite.position.y = 2.86;
  sprite.visible = false;
  return sprite;
}

// Fit the expression map to the actual jaw and cheek rings. Using the same
// meridians as the skin keeps the eyes and mouth attached during head turns.
function expressionSurface(rings: Ring[]) {
  const p: number[] = [],
    uv: number[] = [],
    indices: number[] = [];
  const n = 6;
  for (let j = 0; j < rings.length; j++) {
    const [y, w, d, z = 0] = rings[j];
    for (let i = 0; i <= n; i++) {
      const a = ((i - n / 2) * Math.PI) / 8;
      p.push((w + 0.0023) * Math.sin(a), y, z + (d + 0.0023) * Math.cos(a));
      uv.push(i / n, (y + 0.151) / 0.281);
      const k = j * (n + 1) + i;
      if (i < n && j < rings.length - 1) indices.push(k, k + 1, k + n + 2, k, k + n + 2, k + n + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}
function hairAndFace(
  spec: CharacterAppearanceSpec,
  id: Identity,
  head: Sculpt,
  faceMat: THREE.MeshBasicMaterial
) {
  const skin = spec.skinColor,
    hair = spec.hairColor;
  const officer = id === 'officer',
    cap = spec.hairStyle === 'cap',
    bob = spec.hairStyle === 'bob',
    parted = spec.hairStyle === 'parted',
    bun = spec.hairStyle === 'bun';
  const jaw = officer ? 0.102 : bob || bun ? 0.075 : 0.089;
  const rings: Ring[] = [
    [-0.148, 0.048, 0.056, 0.064, 0, 0.83],
    [-0.121, jaw, 0.091, 0.032],
    [-0.075, 0.112, 0.113, 0.012],
    [-0.032, 0.125, 0.124, 0.001],
    [0.012, 0.127, 0.127, 0],
    [0.061, 0.126, 0.125, -0.001],
    [0.112, 0.108, 0.104, -0.005],
    [0.137, 0.069, 0.07, -0.006],
  ];
  head.loft(skin, rings, 16);
  head.loft(
    tint(skin, 0.98),
    [
      [-0.061, 0.012, 0.011, 0.126],
      [-0.05, 0.021, 0.023, 0.129],
      [-0.028, 0.014, 0.019, 0.126],
      [0.016, 0.01, 0.007, 0.12],
    ],
    7
  );
  for (const s of [-1, 1]) {
    head.oval(skin, s * 0.124, -0.024, -0.009, 0.022, 0.042, 0.027, 6);
    head.oval(tint(skin, 0.63), s * 0.136, -0.023, -0.003, 0.009, 0.023, 0.013, 5);
  }
  if (id === 'citizen_slate' || officer) {
    head.loft(
      tint(hair, officer ? 1.45 : 0.7),
      [
        [-0.098, 0.067, 0.007, 0.122],
        [-0.085, 0.048, 0.012, 0.13],
        [-0.072, 0.01, 0.009, 0.134],
      ],
      8
    );
  }
  const face = new THREE.Mesh(expressionSurface(rings), faceMat);
  face.name = 'Expression';
  // Shaped nape, temple locks and a layered crown give each silhouette its own profile.
  head.loft(
    hair,
    [
      [bob ? -0.223 : -0.104, bob ? 0.158 : 0.091, bob ? 0.103 : 0.053, -0.065, 0, 0.7],
      [-0.041, bob ? 0.156 : 0.123, 0.088, -0.061],
      [0.061, 0.137, 0.109, -0.038],
      [0.12, 0.113, 0.093, -0.026],
    ],
    12
  );
  head.loft(
    hair,
    [
      [0.051, 0.132, 0.141, -0.004],
      [0.105, 0.138, 0.134, -0.009],
      [0.149, 0.109, 0.117, -0.006],
      [0.179, 0.054, 0.071, -0.01],
    ],
    12
  );
  if (officer && (spec.division === 'tactical' || spec.division === 'guard')) {
    const c = spec.division === 'guard' ? 0x41563a : 0x182b44;
    head.loft(
      c,
      [
        [0.044, 0.162, 0.163],
        [0.109, 0.158, 0.162],
        [0.191, 0.124, 0.123],
        [0.214, 0.075, 0.078],
      ],
      12,
      0.81
    );
    head.box(ink, 0, 0.05, 0.15, 0.245, 0.026, 0.068);
    head.box(gold, 0, 0.11, 0.166, 0.044, 0.044, 0.009, 0, 0, 0.785);
    for (const side of [-1, 1]) head.box(c, side * 0.135, 0.018, -0.043, 0.055, 0.146, 0.148);
  } else if (cap) {
    const c = officer ? 0x122843 : (spec.capColor ?? navy);
    head.loft(
      c,
      [
        [0.073, 0.146, 0.153, -0.005],
        [0.115, 0.148, 0.152, -0.005],
        [0.163, officer ? 0.161 : 0.128, 0.131, -0.006],
        [0.199, officer ? 0.146 : 0.075, 0.086, -0.015],
      ],
      14,
      0.86
    );
    head.loft(
      ink,
      [
        [0.06, 0.144, 0.161, 0.065],
        [0.075, 0.146, 0.163, 0.065],
      ],
      12,
      0.78
    );
    head.loft(
      officer ? gold : 0x9c4425,
      [
        [0.078, 0.15, 0.155, -0.004],
        [0.088, 0.15, 0.155, -0.004],
      ],
      14,
      0.86
    );
    head.box(officer ? gold : cream, 0, 0.127, 0.146, 0.047, 0.045, 0.009, 0, 0, Math.PI * 0.25);
    if (!officer) head.box(0xdc6a34, 0, 0.127, 0.152, 0.021, 0.021, 0.007, 0, 0, Math.PI * 0.25);
  } else {
    const sign = id === 'dimash' || id === 'citizen_teal' ? 1 : -1;
    for (let i = -2; i <= 2; i++) {
      const x = i * 0.043;
      const drop = (parted ? 0.045 : 0.025) + 0.007 * Math.cos(4 * i + sign);
      head.loft(
        i % 2 ? hair : tint(hair, 1.38),
        [
          [0.071 - drop, 0.012, 0.012, 0.138 - Math.abs(x) * 0.34, x + sign * 0.02],
          [0.083, 0.043, 0.034, 0.108 - Math.abs(x) * 0.27, x],
          [0.134, 0.044, 0.045, 0.081 - Math.abs(x) * 0.24, x - sign * 0.014],
          [0.165, 0.019, 0.024, 0.046, x - sign * 0.022],
        ],
        6
      );
    }
    if (bun) head.oval(hair, 0, 0.092, -0.155, 0.095, 0.091, 0.096, 8);
    if (bob)
      for (const s of [-1, 1])
        head.loft(
          hair,
          [
            [-0.202, 0.032, 0.041, 0.026, s * 0.126],
            [-0.052, 0.035, 0.086, 0.019, s * 0.119],
            [0.086, 0.037, 0.069, 0.013, s * 0.103],
          ],
          8
        );
  }
  if (spec.hasGlasses) {
    for (const s of [-1, 1]) {
      const x = s * 0.054;
      for (const a of [-1, 1]) {
        head.box(ink, x, 0.005 + a * 0.029, 0.141, 0.089, 0.007, 0.008);
        head.box(ink, x + a * 0.044, 0.005, 0.141, 0.006, 0.06, 0.007);
      }
      head.box(ink, s * 0.112, 0.022, 0.069, 0.008, 0.01, 0.149, 0, -s * 0.18);
    }
    head.box(ink, 0, 0.017, 0.141, 0.018, 0.008, 0.009);
  }
  return face;
}

function outfit(id: Identity, spec: CharacterAppearanceSpec, b: Sculpt, bag: Sculpt) {
  const jacket = spec.jacketColor,
    accent = spec.shirtAccentColor ?? cream;
  const police = id === 'officer',
    hero = id === 'nurislam',
    sport = hero || id === 'damir' || id === 'citizen_navy';
  const long = id === 'citizen_sand' || id === 'citizen_burgundy';
  const hood = id === 'bekzat' || id === 'citizen_teal' || id === 'citizen_amber';
  const low = long ? 0.695 : 0.869;
  b.loft(
    spec.pantsColor,
    [
      [0.78, 0.171, 0.129],
      [0.854, long ? 0.192 : 0.203, long ? 0.127 : 0.135],
      [0.948, 0.169, 0.118],
    ],
    10,
    0.79
  );
  const shell: Ring[] = [
    [low, long ? 0.238 : 0.186, long ? 0.141 : 0.128, 0, 0, 0.72],
    [low + 0.056, long ? 0.227 : 0.207, long ? 0.157 : 0.147, 0, 0, 0.87],
    // A long coat hangs clear of the hips.
    ...(long ? [[0.86, 0.223, 0.157, 0, 0, 0.95] as Ring] : []),
    [1.027, 0.19, 0.138],
    [1.121, 0.192, 0.125],
    [1.274, 0.218, 0.145, 0, 0, 1.09],
    [1.371, 0.234, 0.133],
    [1.428, 0.191, 0.109],
    [1.454, 0.099, 0.094],
  ];
  b.loft(jacket, shell, 12, 0.73);
  /** How far the cloth stands out in front, at a height and a distance from the middle. */
  const front = (y: number, x = 0) => {
    let i = 1;
    while (i < shell.length - 1 && shell[i][0] < y) i++;
    const [y0, w0, d0] = shell[i - 1],
      [y1, w1, d1] = shell[i],
      t = Math.min(1, Math.max(0, (y - y0) / (y1 - y0))),
      w = w0 + (w1 - w0) * t;
    return (d0 + (d1 - d0) * t) * (1 - Math.min(1, Math.abs(x) / w) ** 2.74) ** 0.365;
  };
  /** A narrow strip along a line on the front that follows the cloth. Its hidden back is left out. */
  const strip = (c: number, x0: number, y0: number, x1: number, y1: number, wide: number, thick: number, lift = 0) => {
    const n = Math.max(2, Math.round(Math.hypot(x1 - x0, y1 - y0) / 0.075)),
      turn = Math.atan2(x0 - x1, y1 - y0),
      u = (Math.cos(turn) * wide) / 2,
      v = (Math.sin(turn) * wide) / 2;
    /** Corner at the start of piece `i`: side of the strip, and in front or on the cloth. */
    const corner = (i: number, side: number, out: number): P => {
      const x = x0 + ((x1 - x0) * i) / n,
        y = y0 + ((y1 - y0) * i) / n;
      return [x + u * side, y + v * side, front(y, x) + lift + (out ? thick : -0.004)];
    };
    for (let i = 0; i < n; i++) {
      b.quad(c, corner(i, -1, 1), corner(i, 1, 1), corner(i + 1, 1, 1), corner(i + 1, -1, 1));
      if (thick < 0.008) continue;
      b.quad(c, corner(i, 1, 1), corner(i, 1, 0), corner(i + 1, 1, 0), corner(i + 1, 1, 1));
      b.quad(c, corner(i, -1, 0), corner(i, -1, 1), corner(i + 1, -1, 1), corner(i + 1, -1, 0));
    }
  };
  b.loft(
    spec.skinColor,
    [
      [1.394, 0.083, 0.084, 0, 0, 0.7],
      [1.515, 0.076, 0.071, 0],
      [1.597, 0.08, 0.079, 0],
    ],
    10
  );
  b.loft(
    hood ? jacket : accent,
    [
      [1.402, 0.121, 0.117],
      [1.454, 0.115, 0.107],
      [1.475, 0.088, 0.092],
    ],
    10
  );
  b.loft(
    tint(jacket, 0.5),
    [
      [low - 0.005, long ? 0.24 : 0.19, long ? 0.145 : 0.132],
      [low + 0.038, long ? 0.236 : 0.205, long ? 0.157 : 0.146],
    ],
    12,
    0.73
  );
  if (hood) {
    b.oval(tint(jacket, 0.77), 0, 1.368, -0.101, 0.198, 0.128, 0.12, 10);
    for (const s of [-1, 1]) strip(cream, 0.04 * s, 1.22, 0.056 * s, 1.416, 0.01, 0.009, 0.002);
    b.loft(
      tint(jacket, 0.79),
      [
        [0.967, 0.132, 0.027, 0.135],
        [1.083, 0.11, 0.024, 0.13],
      ],
      8,
      0.52
    );
  } else if (police) {
    b.loft(
      ink,
      [
        [0.974, 0.214, 0.146],
        [1.21, 0.236, 0.163],
        [1.374, 0.226, 0.148],
      ],
      12,
      0.53
    );
    b.loft(
      0x629eb5,
      [
        [1.187, 0.24, 0.165],
        [1.219, 0.24, 0.166],
      ],
      12,
      0.53
    );
    b.loft(
      blackBelt,
      [
        [0.921, 0.21, 0.161],
        [0.991, 0.215, 0.16],
      ],
      10,
      0.57
    );
    b.box(gold, -0.099, 1.283, 0.163, 0.051, 0.063, 0.009, 0, 0, 0.13);
    b.box(0x9bc9d9, 0.111, 1.27, 0.161, 0.101, 0.026, 0.009);
    for (const s of [-1, 1]) {
      b.box(0x283344, s * 0.176, 0.952, 0.113, 0.091, 0.131, 0.091);
      b.box(gold, s * 0.178, 1.414, 0, 0.079, 0.017, 0.115, 0, 0, -s * 0.32);
    }
    b.box(0x2a374a, 0.122, 1.343, 0.155, 0.059, 0.092, 0.035);
    b.box(ink, 0.14, 1.429, 0.15, 0.006, 0.085, 0.009);
  } else {
    const panel = long || id === 'dimash';
    if (panel) {
      // What is worn below shows between the lapels.
      const levels = [1.424, 1.35, 1.27, 1.19, 1.105],
        half = (y: number) => (0.112 * (y - 1.105)) / 0.319;
      for (let i = 1; i < levels.length; i++) {
        const [t, u] = [levels[i - 1], levels[i]],
          p = (x: number, y: number): P => [x, y, front(y, x) + 0.004];
        b.quad(accent, p(half(t), t), p(-half(t), t), p(-half(u), u), p(half(u), u));
      }
      for (const s of [-1, 1]) strip(tint(jacket, 0.59), s * 0.022, 1.14, s * 0.114, 1.422, 0.044, 0.02);
    }
    // The zip bends with the jacket.
    strip(tint(jacket, 0.41), 0, 0.888, 0, 1.394, 0.02, 0.013);
    strip(0xdfceb9, 0, 0.898, 0, 1.388, 0.005, 0.006, 0.008);
    for (const s of [-1, 1]) {
      b.box(tint(jacket, 0.51), s * 0.126, 1.023, 0.132, 0.023, 0.131, 0.018, 0, 0, -s * 0.44);
      if (sport) b.box(accent, s * 0.123, 1.33, 0.136, 0.115, 0.022, 0.024, 0, 0, -s * 0.19);
      if (long) b.box(0xf4cd71, 0.018, 1.067 + 0.051 * s, front(1.067 + 0.051 * s) + 0.01, 0.017, 0.017, 0.008);
    }
  }
  if (spec.backpackColor !== undefined) {
    const pack = spec.backpackColor;
    for (const s of [-1, 1]) {
      b.box(pack, s * 0.151, 1.264, 0.119, 0.048, 0.355, 0.038, 0.042, 0, -s * 0.117);
      b.box(tint(pack, 1.5), s * 0.171, 1.394, 0, 0.054, 0.068, 0.242);
      b.box(0xaab6b6, s * 0.149, 1.201, 0.14, 0.052, 0.033, 0.018);
    }
    bag.loft(
      pack,
      [
        [0.917, 0.114, 0.059, -0.204, 0, 0.55],
        [0.951, 0.166, 0.093, -0.203],
        [1.196, 0.177, 0.106, -0.214],
        [1.337, 0.161, 0.101, -0.204],
        [1.401, 0.104, 0.064, -0.194, 0, 1.35],
      ],
      12,
      0.68
    );
    bag.loft(
      tint(pack, 0.53),
      [
        [0.947, 0.115, 0.032, -0.295],
        [0.979, 0.146, 0.047, -0.295],
        [1.113, 0.143, 0.046, -0.295],
        [1.148, 0.119, 0.034, -0.295],
      ],
      10,
      0.65
    );
    bag.box(accent, 0, 1.106, -0.343, 0.224, 0.012, 0.006);
    bag.box(0x999da3, 0.08, 1.085, -0.35, 0.014, 0.054, 0.009);
    bag.box(hero ? 0xe68444 : accent, 0, 1.258, -0.318, 0.084, 0.073, 0.014, 0, 0, 0.785);
    for (const s of [-1, 1]) bag.box(pack, 0.012 * s, 1.257, -0.328, 0.008, 0.042, 0.007);
    if (spec.hasAk47OnBack) {
      // Preserve the existing non-interactive slung prop on Dimash's rig.
      const part = (c: number, u: number, v: number, w: number, h: number, a = 0) =>
        bag.box(c, u * 0.778 - v * 0.628, 1.22 + u * 0.628 + v * 0.778, -0.376, w, h, 0.047, 0, 0, 0.68 + a);
      part(ink, 0, 0, 0.69, 0.059);
      part(0x6e3822, -0.285, -0.014, 0.204, 0.084);
      part(0x975437, 0.17, 0.014, 0.16, 0.07);
      part(ink, 0.351, 0.014, 0.212, 0.025);
      part(ink, 0.052, -0.079, 0.066, 0.132, 0.26);
    }
  }
}
const blackBelt = 0x101721;
function buildHuman(
  id: Identity,
  textures: ProceduralTextureSet,
  shadows: boolean,
  division?: Division,
  worn: Partial<CharacterAppearanceSpec> = {}
): CharacterVisualRig {
  const normal = id === 'nurislam' ? { ...student, ...worn } : NPC_APPEARANCES[id];
  const spec: CharacterAppearanceSpec =
    id === 'officer' && division && division !== 'patrol'
      ? {
          ...normal,
          division,
          jacketColor: division === 'guard' ? 0x566646 : division === 'interceptor' ? 0x22252e : 0x1a253e,
          pantsColor: division === 'guard' ? 0x3c4731 : 0x171d28,
        }
      : normal;
  const root = new THREE.Group(),
    bones = boneGroups();
  root.name = id;
  root.add(bones[0]);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.83, side: THREE.DoubleSide });
  // Fresnel rim light, scattering under the skin and folds in the cloth: render/atmosphere.ts
  mat.defines = { ...mat.defines, TZ_SKIN: 1, TZ_RIM: '1.' };
  // The trunk can be broader or stouter than its bones without pulling the arms along.
  const flesh = bones.map((bone, i) => {
    if (i > at.chest) return bone;
    const g = new THREE.Group();
    g.name = bone.name + ' flesh';
    bone.add(g);
    return g;
  });
  /** Hang a piece of clothing on a bone. `y` and `z` say where its own origin lies in the rest pose. */
  const wear = (b: Sculpt, bone: number, cloth: Cloth, side: Side, name: string, x = 0, y = 0, z = 0) => {
    const mesh = b.mount(flesh[bone], mat, name, shadows);
    mesh.position.set(x, y, z).sub(REST[bone]);
    mesh.userData.part = { cloth, side };
  };
  const faceMat = new THREE.MeshBasicMaterial({
    map: moodToFaceTexture(spec.mood, textures),
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const portrait = new Sculpt();
  const face = hairAndFace(spec, id, portrait, faceMat);
  wear(portrait, at.head, 'head', 0, 'Portrait', 0, 1.626, 0.017);
  face.position.set(0, 1.626, 0.017).sub(REST[at.head]);
  bones[at.head].add(face);
  const torso = new Sculpt(),
    bag = new Sculpt();
  outfit(id, spec, torso, bag);
  const long = id === 'citizen_sand' || id === 'citizen_burgundy';
  wear(torso, at.chest, long ? 'coat' : 'torso', 0, 'Outerwear');
  if (spec.backpackColor !== undefined) wear(bag, at.chest, 'pack', 0, 'Backpack');
  const police = id === 'officer';
  if (police) {
    const label = makeNpcNameSprite(
      division === 'guard'
        ? 'QORGAN'
        : division === 'tactical'
          ? 'ARLAN'
          : division === 'interceptor'
            ? 'SUNKAR'
            : 'POLISIA',
      '#b6e6ff'
    );
    // A surface decal follows the vest when the officer turns.
    const stamp = new THREE.Mesh(
      new THREE.PlaneGeometry(0.32, 0.093),
      new THREE.MeshBasicMaterial({ map: label.material.map, transparent: true, depthWrite: false })
    );
    stamp.position.set(0, 1.288, -0.17).sub(REST[at.chest]);
    stamp.rotation.y = Math.PI;
    flesh[at.chest].add(stamp);
    label.material.dispose();
  }
  const accent = spec.shirtAccentColor ?? cream;
  function arm(side: Side) {
    const s = side ? 1 : -1,
      root = side ? at.armL : at.armR,
      { x, y } = REST[root];
    const sleeve = new Sculpt(),
      lower = new Sculpt(),
      hand = new Sculpt(),
      fabric = spec.jacketColor;
    const varsity = id === 'damir' || id === 'citizen_navy',
      rolled = id === 'dimash' || id === 'citizen_amber';
    const cloth = varsity ? accent : fabric;
    sleeve.loft(
      cloth,
      [
        [-0.281, 0.07, 0.073],
        [-0.257, 0.073, 0.076],
        [-0.229, 0.075, 0.079],
        [-0.143, 0.081, 0.088],
        [-0.031, 0.091, 0.099],
        [0.038, 0.079, 0.086],
        [0.07, 0.046, 0.048],
      ],
      10
    );
    if (police || id === 'nurislam' || varsity) {
      sleeve.loft(
        police ? 0x66bedb : varsity ? fabric : accent,
        [
          [-0.126, 0.086, 0.092],
          [-0.094, 0.089, 0.096],
        ],
        10
      );
      sleeve.box(police ? gold : navy, s * 0.089, -0.057, 0, 0.012, 0.055, 0.057, 0, 0, -s * 0.16);
    }
    lower.loft(
      rolled ? spec.skinColor : cloth,
      [
        [-0.239, 0.048, 0.054],
        [-0.19, 0.06, 0.061],
        [-0.082, 0.074, 0.074],
        [-0.036, 0.074, 0.077],
        [-0.01, 0.071, 0.077],
        [0.029, 0.06, 0.063],
      ],
      10
    );
    lower.loft(
      tint(fabric, 0.63),
      rolled
        ? [
            [-0.046, 0.081, 0.082],
            [0.013, 0.079, 0.084],
          ]
        : [
            [-0.238, 0.057, 0.058],
            [-0.19, 0.065, 0.069],
          ],
      9
    );
    if (side === 0 && spec.backpackColor) lower.box(ink, -0.056, -0.217, 0.003, 0.016, 0.051, 0.054);
    // A palm, four fingers in one block that can close to a fist, and the thumb in front.
    const palm = police ? ink : spec.skinColor;
    hand.loft(
      palm,
      [
        [-0.078, 0.029, 0.052, 0.008],
        [-0.062, 0.034, 0.057, 0.008],
        [-0.03, 0.037, 0.055, 0.005],
        [0.006, 0.037, 0.044],
      ],
      9,
      0.74
    );
    hand.loft(
      tint(palm, 0.97),
      [
        [-0.142, 0.014, 0.034, 0.006],
        [-0.127, 0.021, 0.045, 0.007],
        [-0.096, 0.026, 0.05, 0.008],
        [-0.068, 0.029, 0.052, 0.008],
      ],
      8,
      0.7
    );
    hand.loft(
      palm,
      [
        [-0.096, 0.011, 0.012, 0.073, -s * 0.016],
        [-0.078, 0.017, 0.018, 0.069, -s * 0.014],
        [-0.042, 0.02, 0.022, 0.055, -s * 0.008],
        [-0.012, 0.014, 0.017, 0.034, 0],
      ],
      6
    );
    wear(sleeve, root, 'arm', side, 'Sleeve', x, y);
    wear(lower, root + 1, 'arm', side, 'Forearm', x, REST[root + 1].y);
    wear(hand, root + 2, 'hand', side, 'Hand', x, REST[root + 2].y);
  }
  function leg(side: Side) {
    const s = side ? 1 : -1,
      root = side ? at.legL : at.legR,
      { x, y } = REST[root];
    const thigh = new Sculpt(),
      shin = new Sculpt(),
      boot = new Sculpt(),
      c = spec.pantsColor,
      shoe = spec.shoeColor ?? (police ? ink : 0x48362c);
    thigh.loft(
      c,
      [
        [-0.422, 0.074, 0.083],
        [-0.375, 0.084, 0.093, 0.007],
        [-0.34, 0.084, 0.091, 0.004],
        [-0.305, 0.083, 0.089],
        [-0.172, 0.096, 0.106],
        [0.004, 0.109, 0.121],
        [0.066, 0.093, 0.109],
      ],
      10,
      0.88
    );
    if (id === 'dimash' || police || id === 'nurislam') {
      thigh.box(tint(c, 0.77), s * 0.097, -0.188, 0.007, 0.034, 0.162, 0.141);
      thigh.box(tint(c, 1.45), s * 0.119, -0.129, 0.007, 0.013, 0.042, 0.146);
    }
    shin.loft(
      c,
      [
        [-0.354, 0.072, 0.079],
        [-0.306, 0.079, 0.082, 0.005],
        [-0.254, 0.071, 0.076],
        [-0.149, 0.082, 0.093, -0.013],
        [-0.06, 0.079, 0.085],
        [-0.02, 0.079, 0.086],
        [0.027, 0.078, 0.085],
      ],
      10,
      0.85
    );
    shin.loft(
      tint(c, 1.37),
      [
        [-0.354, 0.074, 0.087],
        [-0.325, 0.081, 0.089],
      ],
      9
    );
    // The shoe is drawn from the ankle joint, so the foot can roll from heel to toe.
    const from = ANKLE;
    boot.loft(
      shoe,
      [
        [0.027 - from, 0.088, 0.149, 0.054],
        [0.07 - from, 0.086, 0.142, 0.047],
        [0.099 - from, 0.076, 0.117, 0.026],
        [0.157 - from, 0.069, 0.072, -0.008],
      ],
      12,
      0.71
    );
    boot.loft(
      police ? 0x111821 : 0xe2dccd,
      [
        [-from, 0.084, 0.143, 0.057],
        [0.011 - from, 0.09, 0.152, 0.055],
        [0.036 - from, 0.09, 0.153, 0.056],
      ],
      12,
      0.67
    );
    boot.box(police ? 0x76869c : spec.jacketColor, s * 0.083, 0.065 - from, 0.048, 0.01, 0.026, 0.116, -0.23);
    for (let j = 0; j < 3; j++)
      boot.box(ink, 0, 0.128 - from - j * 0.014, 0.068 + j * 0.025, 0.084, 0.008, 0.014);
    wear(thigh, root, 'leg', side, 'Trousers', x, y);
    wear(shin, root + 1, 'leg', side, 'Shin', x, REST[root + 1].y);
    wear(boot, root + 2, 'shoe', side, 'Shoe', x, REST[root + 2].y);
  }
  for (const side of [0, 1] as const) {
    arm(side);
    leg(side);
  }
  const shadowDisc = new THREE.Mesh(
    new THREE.PlaneGeometry(1.23, 0.85).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      color: 0x251d29,
      map: textures.contactShadowMap,
      transparent: true,
      opacity: 0.66,
      depthWrite: false,
    })
  );
  shadowDisc.name = 'Contact';
  shadowDisc.position.y = 0.02;
  const emotionSprite = moodSprite();
  let nameSprite: THREE.Sprite | undefined;
  if (spec.badgeText) {
    nameSprite = makeNpcNameSprite(spec.badgeText, spec.badgeAccent ?? '#ffffff');
    root.add(nameSprite);
  }
  root.add(shadowDisc, emotionSprite);
  return {
    root,
    bones,
    flesh,
    skin: spec.skinColor,
    faceMat,
    baseMood: spec.mood,
    emotionSprite,
    nameSprite,
    shadowDisc,
  };
}
/** Muscle shows in the shoulders, food around the waist. Both 0 to 100. */
export function shapeBody(rig: CharacterVisualRig, muscle: number, fat: number) {
  const broad = 1 + muscle * 0.0011,
    stout = Math.max(0, fat - 10),
    w = broad + stout * 0.0024,
    d = 1 + stout * 0.0044;
  for (const [i, k] of [
    [at.hips, 0.5],
    [at.spine, 1],
    [at.chest, 0.8],
  ])
    rig.flesh[i].scale.set(1 + (w - 1) * k, 1, 1 + (d - 1) * k);
  for (const side of [0, 1] as const) {
    const i = side ? at.armL : at.armR;
    rig.bones[i].position.x = OFFSET[i].x + (side ? 1 : -1) * (w - 1) * 0.12;
  }
}
export function buildPlayerCharacterMesh(
  textures: ProceduralTextureSet,
  castShadows: boolean,
  worn?: { jacketColor?: number; capColor?: number; pantsColor?: number }
) {
  return buildHuman('nurislam', textures, castShadows, undefined, worn);
}
export function buildNpcCharacterMesh(
  appearance: NpcAppearanceId,
  textures: ProceduralTextureSet,
  castShadows: boolean,
  division?: Division
) {
  const rig = buildHuman(appearance, textures, castShadows, division);
  if (appearance === 'officer' || appearance.startsWith('crew_')) {
    const box = (
      parent: THREE.Object3D,
      w: number,
      h: number,
      d: number,
      x: number,
      y: number,
      z: number,
      color: number
    ) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color }));
      m.position.set(x, y, z);
      parent.add(m);
    };
    const gun = new THREE.Group();
    gun.position.set(0, -0.04, 0.015);
    box(gun, 0.071, 0.23, 0.085, 0, -0.055, 0.071, 0x242535);
    box(gun, 0.066, 0.092, 0.127, 0, 0.012, -0.013, 0x12111f);
    rig.bones[at.handR].add(gun);
    const flash = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.145),
      new THREE.MeshBasicMaterial({ color: 0xffdc63, toneMapped: false })
    );
    flash.position.set(0, -0.243, 0.068);
    gun.add(flash);
    const trace = new THREE.Mesh(
      new THREE.BoxGeometry(0.026, 0.026, 1).translate(0, 0, 0.5),
      new THREE.MeshBasicMaterial({ color: 0xffeb8b, transparent: true, opacity: 0.85, toneMapped: false })
    );
    trace.position.set(-0.124, 1.37, 0.8);
    rig.root.add(trace);
    gun.visible = flash.visible = trace.visible = false;
    rig.service = { gun, flash, trace };
  }
  return rig;
}
