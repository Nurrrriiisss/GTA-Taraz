// Everything the street layer adds to the picture: guns in hand, tracers, blasts,
// shop markers, graffiti, the jetpack, the parachute, rain, snow and dust.
import * as T from 'three';
import { currentRoom } from './interiors';
import { Sculpt } from './sculpt';
import { SPOTS, TAGS, type SpotKind } from './streetPlaces';
import type { WeaponId } from './arsenal';
import type { CharacterVisualRig } from './people';
import type { WorldSimState } from './vehiclePhysics';

type Spawn = (
  x: number,
  y: number,
  z: number,
  vx: number,
  vy: number,
  vz: number,
  scale: number,
  life: number,
  color: number
) => void;
const steel = 0x2b2f38,
  dark = 0x16181e,
  wood = 0x8a5128,
  olive = 0x55603a;

// In the hand, -Y points down the barrel and +Z is up.
function weaponMesh(id: WeaponId) {
  const b = new Sculpt();
  if (id === 'pistol') {
    b.box(steel, 0, -0.1, 0.075, 0.045, 0.25, 0.06);
    b.box(dark, 0, 0.0, 0.0, 0.04, 0.065, 0.13);
  } else if (id === 'smg') {
    b.box(steel, 0, -0.12, 0.08, 0.06, 0.36, 0.085);
    b.box(dark, 0, -0.35, 0.085, 0.03, 0.12, 0.03);
    b.box(dark, 0, 0.0, 0.0, 0.045, 0.06, 0.12);
    b.box(dark, 0, -0.13, -0.05, 0.035, 0.05, 0.2);
  } else if (id === 'shotgun') {
    b.box(steel, 0, -0.42, 0.09, 0.045, 0.72, 0.045);
    b.box(wood, 0, -0.38, 0.045, 0.055, 0.24, 0.05);
    b.box(steel, 0, -0.03, 0.075, 0.055, 0.22, 0.09);
    b.box(wood, 0, 0.22, 0.04, 0.05, 0.32, 0.1, -0.2);
  } else if (id === 'rifle') {
    b.box(steel, 0, -0.08, 0.08, 0.055, 0.38, 0.085);
    b.box(wood, 0, -0.34, 0.075, 0.06, 0.2, 0.07);
    b.box(dark, 0, -0.56, 0.09, 0.028, 0.3, 0.028);
    b.box(dark, 0, -0.68, 0.125, 0.018, 0.02, 0.06);
    b.box(wood, 0, 0.24, 0.05, 0.045, 0.3, 0.1, -0.16);
    b.box(dark, 0, -0.17, -0.03, 0.036, 0.09, 0.2, 0.34);
    b.box(wood, 0, 0.02, 0.0, 0.036, 0.05, 0.11);
  } else if (id === 'rocket') {
    b.loft(
      olive,
      [
        [-0.8, 0.055, 0.055, 0.17],
        [0.5, 0.055, 0.055, 0.17],
        [0.62, 0.09, 0.09, 0.17],
      ],
      10
    );
    b.loft(
      0x6d6a3a,
      [
        [-1.12, 0.01, 0.01, 0.17],
        [-0.95, 0.075, 0.075, 0.17],
        [-0.8, 0.045, 0.045, 0.17],
      ],
      10
    );
    b.box(dark, 0, 0.0, 0.03, 0.04, 0.06, 0.16);
  } else if (id === 'spray') {
    b.loft(
      0x37b556,
      [
        [-0.17, 0.035, 0.035, 0.03],
        [0.02, 0.038, 0.038, 0.03],
      ],
      10
    );
    b.loft(
      0xe8e6dd,
      [
        [-0.21, 0.016, 0.016, 0.03],
        [-0.17, 0.03, 0.03, 0.03],
      ],
      8
    );
  }
  const mesh = b.mount(
    new T.Group(),
    new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.35, side: T.DoubleSide }),
    id
  );
  return mesh;
}
const muzzle: Record<string, number> = {
  pistol: -0.26,
  smg: -0.45,
  shotgun: -0.82,
  rifle: -0.76,
  rocket: -0.9,
};

/** Badge drawn for each kind of place. */
function badge(kind: SpotKind, owned: boolean) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const c = cv.getContext('2d')!;
  const color: Record<SpotKind, string> = {
    guns: '#c8372d',
    clothes: '#2f7fd1',
    tuning: '#e08a1e',
    export: '#7a5bd0',
    contest: '#d13f9b',
    jetpack: '#1aa3a3',
    property: owned ? '#2f9e4f' : '#4c8f2f',
  };
  c.fillStyle = '#0b0e14';
  c.beginPath();
  c.roundRect(4, 4, 120, 120, 26);
  c.fill();
  c.fillStyle = color[kind];
  c.beginPath();
  c.roundRect(11, 11, 106, 106, 20);
  c.fill();
  c.fillStyle = c.strokeStyle = '#fffaf0';
  c.lineWidth = 9;
  c.lineCap = c.lineJoin = 'round';
  const path = (points: number[][], fill = true) => {
    c.beginPath();
    points.forEach(([x, y]) => c.lineTo(x, y));
    if (fill) {
      c.closePath();
      c.fill();
    } else c.stroke();
  };
  if (kind === 'guns') {
    path([
      [26, 44],
      [104, 44],
      [104, 62],
      [66, 62],
      [60, 74],
      [50, 74],
      [44, 96],
      [24, 96],
      [34, 62],
      [26, 62],
    ]);
  } else if (kind === 'clothes') {
    path([
      [46, 32],
      [64, 42],
      [82, 32],
      [106, 50],
      [94, 66],
      [86, 60],
      [86, 98],
      [42, 98],
      [42, 60],
      [34, 66],
      [22, 50],
    ]);
  } else if (kind === 'tuning') {
    path(
      [
        [34, 96],
        [72, 56],
      ],
      false
    );
    c.beginPath();
    c.arc(82, 46, 17, Math.PI * 0.05, Math.PI * 1.45);
    c.stroke();
  } else if (kind === 'export') {
    path([
      [22, 74],
      [106, 74],
      [94, 98],
      [34, 98],
    ]);
    path([
      [44, 66],
      [44, 48],
      [64, 48],
      [64, 66],
    ]);
    path([
      [68, 66],
      [68, 34],
      [88, 34],
      [88, 66],
    ]);
  } else if (kind === 'contest') {
    path(
      [
        [52, 90],
        [52, 36],
        [94, 28],
        [94, 80],
      ],
      false
    );
    for (const [x, y] of [
      [42, 90],
      [84, 80],
    ]) {
      c.beginPath();
      c.arc(x, y, 12, 0, 7);
      c.fill();
    }
  } else if (kind === 'jetpack') {
    path([
      [64, 22],
      [80, 48],
      [80, 84],
      [48, 84],
      [48, 48],
    ]);
    path([
      [46, 62],
      [30, 90],
      [46, 86],
    ]);
    path([
      [82, 62],
      [98, 90],
      [82, 86],
    ]);
  } else if (owned) {
    c.font = '900 84px Arial, sans-serif';
    c.textAlign = 'center';
    c.fillText('₸', 64, 94);
  } else {
    path([
      [64, 26],
      [104, 62],
      [92, 62],
      [92, 98],
      [36, 98],
      [36, 62],
      [24, 62],
    ]);
    c.fillStyle = color[kind];
    c.fillRect(55, 74, 18, 24);
  }
  const map = new T.CanvasTexture(cv);
  map.colorSpace = T.SRGBColorSpace;
  return new T.SpriteMaterial({ map, toneMapped: false });
}
function graffiti(text: string, fill: string, edge: string) {
  const cv = document.createElement('canvas');
  cv.width = 512;
  cv.height = 256;
  const c = cv.getContext('2d')!;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.lineJoin = 'round';
  c.font = 'italic 900 118px Impact, "Arial Black", sans-serif';
  c.translate(256, 122);
  c.rotate(-0.06);
  c.lineWidth = 34;
  c.strokeStyle = edge;
  c.strokeText(text, 0, 0, 440);
  c.lineWidth = 12;
  c.strokeStyle = '#fbf7ea';
  c.strokeText(text, 0, 0, 440);
  c.fillStyle = fill;
  c.fillText(text, 0, 0, 440);
  c.fillStyle = edge;
  for (let i = 0; i < 9; i++) c.fillRect(-190 + i * 46 + ((i * 17) % 13), 44, 6, 26 + ((i * 31) % 40));
  const map = new T.CanvasTexture(cv);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return new T.MeshStandardMaterial({
    map,
    transparent: true,
    depthWrite: false,
    roughness: 0.95,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
}

const AREA = new T.Vector3(46, 24, 46);
/** Particles that wrap around the camera, so a few thousand fill the sky. */
function weatherCloud(count: number, streak: number, fragment: string) {
  const lines = streak > 0,
    n = lines ? count * 2 : count;
  const base = new Float32Array(n * 3),
    tail = new Float32Array(n);
  let seed = 5;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < count; i++) {
    const p = [rnd() * AREA.x, rnd() * AREA.y, rnd() * AREA.z];
    for (let k = 0; k < (lines ? 2 : 1); k++) {
      const at = lines ? i * 2 + k : i;
      base.set(p, at * 3);
      tail[at] = lines ? k : rnd();
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(base, 3));
  g.setAttribute('tail', new T.BufferAttribute(tail, 1));
  const uniforms = {
    eye: { value: new T.Vector3() },
    drift: { value: new T.Vector3() },
    area: { value: AREA },
    streak: { value: streak },
    dir: { value: new T.Vector3(0, -1, 0) },
    size: { value: 1 },
    alpha: { value: 0 },
    color: { value: new T.Color(0xffffff) },
  };
  const material = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: `attribute float tail;uniform vec3 eye,drift,area,dir;uniform float streak,size;varying float fade;
      void main(){
        vec3 p=mod(position+drift-eye,area)-area*.5+eye;
        p-=dir*streak*tail;
        vec4 mv=viewMatrix*vec4(p,1.);
        fade=smoothstep(0.,2.5,-mv.z)*(1.-smoothstep(area.x*.36,area.x*.5,length(p.xz-eye.xz)))*step(.02,p.y);
        gl_PointSize=size*(.6+tail*.8)/max(.4,-mv.z);
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader: `uniform float alpha;uniform vec3 color;varying float fade;
      void main(){${fragment}}`,
  });
  const cloud = lines ? new T.LineSegments(g, material) : new T.Points(g, material);
  cloud.frustumCulled = false;
  cloud.visible = false;
  cloud.renderOrder = 120;
  return { cloud, uniforms };
}

export class StreetFx {
  private weapons = Object.fromEntries(
    (['pistol', 'smg', 'shotgun', 'rifle', 'rocket', 'spray'] as const).map((id) => [id, weaponMesh(id)])
  ) as Record<string, T.Mesh>;
  private hand = new T.Group();
  private flash = new T.Mesh(
    new T.OctahedronGeometry(0.16),
    new T.MeshBasicMaterial({ color: 0xffdf72, toneMapped: false })
  );
  private pack = new T.Group();
  private canopy = new T.Group();
  private tracers: T.Mesh[] = [];
  private blasts: T.Mesh[] = [];
  private rockets: T.Mesh[] = [];
  private lock: T.Mesh;
  private spots = new Map<string, T.Group>();
  private tags = new Map<string, { plane: T.Mesh; mine: boolean }>();
  private rival = [graffiti('COBRA', '#a24be0', '#23102f'), graffiti('WOLVES', '#f0b42a', '#2d1d05')];
  private ours = graffiti('TALAS', '#35c25e', '#08260f');
  private moneyBadge = badge('property', true);
  private rain = weatherCloud(1500, 0.75, 'gl_FragColor=vec4(color,alpha*fade*.68);');
  private snow = weatherCloud(
    1900,
    0,
    'float d=length(gl_PointCoord-.5);gl_FragColor=vec4(color,alpha*fade*(1.-smoothstep(.2,.5,d)));'
  );
  private smokeIn = 0;

  constructor(
    private scene: T.Scene,
    private spawn: Spawn
  ) {
    this.hand.add(...Object.values(this.weapons), this.flash);
    // Empty hands until update() knows what is held. The arrival never calls it.
    for (const o of this.hand.children) o.visible = false;
    this.hand.position.set(0, -0.275, 0.015);
    this.flash.visible = false;
    const trace = new T.BoxGeometry(0.03, 0.03, 1).translate(0, 0, 0.5),
      glow = new T.MeshBasicMaterial({
        color: 0xffe9a0,
        transparent: true,
        opacity: 0.85,
        toneMapped: false,
      });
    for (let i = 0; i < 24; i++) this.tracers.push(this.hidden(new T.Mesh(trace, glow)));
    const ball = new T.IcosahedronGeometry(1, 2);
    for (let i = 0; i < 5; i++)
      this.blasts.push(
        this.hidden(
          new T.Mesh(
            ball,
            // Bright in the middle, gone at the rim.
            new T.ShaderMaterial({
              transparent: true,
              depthWrite: false,
              uniforms: { tint: { value: new T.Color(0xffa132) }, alpha: { value: 1 } },
              vertexShader:
                'varying vec3 n,v;void main(){vec4 p=modelViewMatrix*vec4(position,1.);v=-p.xyz;n=normalMatrix*normal;gl_Position=projectionMatrix*p;}',
              fragmentShader:
                'uniform vec3 tint;uniform float alpha;varying vec3 n,v;void main(){float f=max(0.,dot(normalize(n),normalize(v)));gl_FragColor=vec4(mix(tint,vec3(1.,.96,.78),pow(f,5.)),alpha*pow(f,1.3));\n#include <colorspace_fragment>\n}',
            })
          )
        )
      );
    const shell = new T.CylinderGeometry(0.07, 0.07, 0.6, 8).rotateX(Math.PI / 2),
      shellMat = new T.MeshStandardMaterial({ color: 0x6d6a3a });
    for (let i = 0; i < 3; i++) this.rockets.push(this.hidden(new T.Mesh(shell, shellMat)));
    this.lock = this.hidden(
      new T.Mesh(
        new T.ConeGeometry(0.24, 0.42, 4).rotateX(Math.PI),
        new T.MeshBasicMaterial({ color: 0xff4a3a, toneMapped: false })
      )
    );
    this.buildPack();
    this.buildCanopy();
    this.buildSpots();
    this.buildTags();
    scene.add(this.rain.cloud, this.snow.cloud);
  }
  private hidden(mesh: T.Mesh) {
    mesh.visible = false;
    this.scene.add(mesh);
    return mesh;
  }
  private buildPack() {
    const b = new Sculpt();
    for (const s of [-1, 1]) {
      b.loft(
        0xc9d0d4,
        [
          [0.92, 0.045, 0.045, -0.36, s * 0.13],
          [0.98, 0.085, 0.085, -0.36, s * 0.13],
          [1.36, 0.085, 0.085, -0.36, s * 0.13],
          [1.46, 0.03, 0.03, -0.36, s * 0.13],
        ],
        12
      );
      b.loft(
        0x30343d,
        [
          [0.84, 0.085, 0.085, -0.36, s * 0.13],
          [0.93, 0.05, 0.05, -0.36, s * 0.13],
        ],
        12
      );
      b.box(0xe0a02e, s * 0.13, 1.18, -0.36, 0.176, 0.05, 0.176);
      b.box(0x23262e, s * 0.27, 1.02, -0.06, 0.04, 0.04, 0.5);
    }
    b.box(0x23262e, 0, 1.18, -0.3, 0.2, 0.3, 0.1);
    b.mount(
      this.pack,
      new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.5 }),
      'Jetpack',
      true
    );
    this.pack.visible = false;
  }
  private buildCanopy() {
    const cloth = new T.SphereGeometry(3.1, 20, 6, 0, Math.PI * 2, 0, Math.PI * 0.34);
    const p = cloth.attributes.position,
      colors = new Float32Array(p.count * 3),
      c = new T.Color();
    for (let i = 0; i < p.count; i++) {
      const band = Math.floor(((Math.atan2(p.getX(i), p.getZ(i)) + Math.PI) / (Math.PI * 2)) * 10) % 2;
      c.setHex(band ? 0x15a6c2 : 0xf3c63a).toArray(colors, i * 3);
    }
    cloth.setAttribute('color', new T.BufferAttribute(colors, 3));
    const top = new T.Mesh(
      cloth,
      new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, roughness: 0.8 })
    );
    top.position.y = 3.1;
    top.scale.set(1.25, 0.8, 0.8);
    top.castShadow = true;
    const cords: number[] = [];
    for (let i = 0; i < 10; i++) {
      const a = (i * Math.PI) / 5;
      cords.push(0, 1.45, 0, Math.sin(a) * 3.4, 4.25, Math.cos(a) * 2.15);
    }
    const g = new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(cords, 3));
    this.canopy.add(top, new T.LineSegments(g, new T.LineBasicMaterial({ color: 0xe8e6da })));
    this.canopy.visible = false;
    this.scene.add(this.canopy);
  }
  private buildSpots() {
    const ring = new T.RingGeometry(0.92, 1.12, 28).rotateX(-Math.PI / 2);
    for (const s of SPOTS) {
      const g = new T.Group();
      const mat = badge(s.kind, false);
      const icon = new T.Sprite(mat);
      icon.scale.setScalar(1.15);
      icon.position.y = 2.7;
      const floor = new T.Mesh(
        ring,
        new T.MeshBasicMaterial({ color: 0xfff1c4, transparent: true, opacity: 0.75, depthWrite: false })
      );
      floor.position.y = 0.05;
      floor.scale.setScalar(s.radius / 2.6);
      g.add(icon, floor);
      g.position.set(s.x, 0, s.z);
      g.userData.plain = mat;
      this.scene.add(g);
      this.spots.set(s.id, g);
    }
  }
  private buildTags() {
    const plane = new T.PlaneGeometry(3.8, 1.9);
    TAGS.forEach((t, i) => {
      const mesh = new T.Mesh(plane, this.rival[i % 2]);
      mesh.position.set(t.x, 1.75, t.z);
      mesh.rotation.y = t.yaw;
      this.scene.add(mesh);
      this.tags.set(t.id, { plane: mesh, mine: false });
    });
  }
  /** Call again whenever the player's model is rebuilt. */
  // The rig's names are mirrored: its left side is at -X, which is Nurislam's right hand.
  attach(rig: CharacterVisualRig) {
    rig.leftForearm.add(this.hand);
    rig.upperBody.add(this.pack);
  }
  /** Raise the arms into a shooting stance. */
  pose(sim: WorldSimState, rig: CharacterVisualRig) {
    const a = sim.street.arms,
      long = a.held === 'rifle' || a.held === 'shotgun' || a.held === 'smg' || a.held === 'rocket';
    if (a.held === 'fists') return;
    if (a.held === 'spray') {
      if (!sim.street.market.spraying) return;
      rig.leftArm.rotation.set(
        -1.5 + Math.sin(sim.elapsedTime * 7) * 0.35,
        0,
        -(-0.15 + Math.cos(sim.elapsedTime * 5) * 0.35)
      );
      rig.leftForearm.rotation.x = -0.15;
      return;
    }
    const up = a.aiming || a.ready > 0 || a.target !== null;
    if (a.reload > 0) {
      rig.leftArm.rotation.set(-0.95, 0, 0.2);
      rig.leftForearm.rotation.x = -0.75;
      rig.rightArm.rotation.set(-0.85 + Math.sin(sim.elapsedTime * 13) * 0.2, 0, -0.5);
      rig.rightForearm.rotation.x = -0.9;
    } else if (up) {
      const lift = a.pitch + a.recoil * 0.09;
      rig.upperBody.rotation.set(0.05, long ? -0.2 : -0.08, 0);
      rig.leftArm.rotation.set(-1.5 - lift, 0, long ? 0.28 : 0.12);
      rig.leftForearm.rotation.x = -0.06;
      rig.rightArm.rotation.set(-1.32 - lift, 0, long ? -0.62 : -0.5);
      rig.rightForearm.rotation.x = long ? -0.35 : -0.5;
    } else {
      rig.leftArm.rotation.x = long ? -0.62 : -0.35;
      rig.leftArm.rotation.z = 0.1;
      rig.leftForearm.rotation.x = long ? -0.95 : -0.55;
      if (long) {
        rig.rightArm.rotation.set(-0.72, 0, -0.55);
        rig.rightForearm.rotation.x = -0.75;
      }
    }
  }
  update(sim: WorldSimState, dt: number, camera: T.Camera, wind: number) {
    const a = sim.street.arms,
      p = sim.player,
      f = sim.street.flight;
    for (const [id, mesh] of Object.entries(this.weapons)) mesh.visible = a.held === id;
    this.flash.visible = a.flash > 0 && !p.inVehicleId;
    if (this.flash.visible) {
      this.flash.position.set(0, muzzle[a.held] ?? -0.3, 0.09);
      this.flash.rotation.y = a.flash * 90;
      this.flash.scale.setScalar(a.held === 'shotgun' ? 1.7 : 1);
    }
    this.pack.visible = f.jetpack && !p.inVehicleId;
    if (this.pack.visible && p.y > 0.2) {
      const s = Math.sin(p.yaw),
        c = Math.cos(p.yaw);
      for (const side of [-0.13, 0.13])
        this.spawn(
          p.x - s * 0.36 + c * side,
          p.y + 0.84,
          p.z - c * 0.36 - s * side,
          (Math.random() - 0.5) * 0.8,
          -7,
          (Math.random() - 0.5) * 0.8,
          0.24,
          0.2,
          Math.random() > 0.4 ? 0x5ac8ff : 0xffb545
        );
    }
    this.canopy.visible = f.canopy;
    if (f.canopy) {
      this.canopy.position.set(p.x, p.y, p.z);
      this.canopy.rotation.set(0.12, p.yaw, Math.sin(sim.elapsedTime * 1.7) * 0.07);
    }
    this.tracers.forEach((m, i) => {
      const t = a.tracers[a.tracers.length - 1 - i];
      m.visible = !!t;
      if (!t) return;
      m.position.set(t.x, t.y, t.z);
      m.lookAt(t.tx, t.ty, t.tz);
      m.scale.z = Math.max(0.1, Math.hypot(t.tx - t.x, t.ty - t.y, t.tz - t.z));
    });
    this.blasts.forEach((m, i) => {
      const b = a.blasts[a.blasts.length - 1 - i];
      m.visible = !!b;
      if (!b) return;
      const k = b.age / 0.75;
      m.position.set(b.x, b.y + k * 1.6, b.z);
      m.scale.setScalar(b.size * (0.2 + 0.55 * Math.sqrt(k)));
      const { alpha, tint } = (m.material as T.ShaderMaterial).uniforms;
      alpha.value = (1 - k) ** 1.2;
      tint.value.setHex(k < 0.18 ? 0xfff3c4 : k < 0.45 ? 0xffa132 : 0x9a4a22);
    });
    this.rockets.forEach((m, i) => {
      const r = a.rockets[i];
      m.visible = !!r;
      if (!r) return;
      m.position.set(r.x, r.y, r.z);
      m.lookAt(r.x + r.dx, r.y + r.dy, r.z + r.dz);
      this.spawn(r.x - r.dx, r.y, r.z - r.dz, -r.dx * 3, 0.5, -r.dz * 3, 0.5, 0.5, 0xcfc8bc);
    });
    const mark = a.target ? sim.npcs.find((n) => n.id === a.target) : undefined;
    this.lock.visible = !!mark && !mark.isDead;
    if (mark) {
      const life = mark.hp / mark.maxHp;
      this.lock.position.set(mark.x, mark.y + 2.45 + Math.sin(sim.elapsedTime * 8) * 0.05, mark.z);
      this.lock.rotation.y = sim.elapsedTime * 3;
      (this.lock.material as T.MeshBasicMaterial).color.setHSL(life * 0.33, 0.9, 0.5);
    }
    this.fires(sim, dt, camera);
    this.places(sim, camera);
    this.sky(sim, dt, camera, wind);
  }
  private fires(sim: WorldSimState, dt: number, camera: T.Camera) {
    this.smokeIn -= dt;
    if (this.smokeIn > 0) return;
    this.smokeIn = 0.045;
    for (const v of sim.vehicles) {
      const hurt = v.hp / v.maxHp;
      if ((v.burn === undefined && !v.wreck && hurt > 0.4) || (v.wreck && v.wreck.age > 14)) continue;
      if ((v.x - camera.position.x) ** 2 + (v.z - camera.position.z) ** 2 > 90 ** 2) continue;
      const s = Math.sin(v.yaw) * 1.4,
        c = Math.cos(v.yaw) * 1.4,
        j = () => (Math.random() - 0.5) * 0.9;
      const burning = v.burn !== undefined || !!v.wreck;
      if (burning)
        this.spawn(
          v.x + s + j(),
          v.y + 0.9,
          v.z + c + j(),
          j(),
          2.6 + Math.random() * 2,
          j(),
          0.95,
          0.45,
          Math.random() > 0.45 ? 0xff8a1f : 0xffc845
        );
      this.spawn(
        v.x + s + j(),
        v.y + 1.1,
        v.z + c + j(),
        j() + 0.6,
        2.4,
        j(),
        burning ? 1.5 : 0.7,
        1,
        burning ? 0x2a2a2c : 0x8c8c8c
      );
    }
  }
  private places(sim: WorldSimState, camera: T.Camera) {
    const m = sim.street.market;
    const roam = sim.phase === 'playing' || sim.phase === 'paused';
    for (const s of SPOTS) {
      const g = this.spots.get(s.id)!;
      const near = (s.x - camera.position.x) ** 2 + (s.z - camera.position.z) ** 2 < 150 ** 2;
      const mine = m.owned.includes(s.id);
      const due = !s.home && (m.till[s.id] ?? 0) >= 1;
      g.visible =
        roam && near && (!mine || s.home || due) && !(s.kind === 'jetpack' && sim.street.flight.jetpack);
      if (!g.visible) continue;
      const icon = g.children[0] as T.Sprite;
      icon.material = mine && !s.home ? this.moneyBadge : g.userData.plain;
      icon.position.y = 2.7 + Math.sin(sim.elapsedTime * 2.4 + s.x) * 0.12;
    }
    for (const t of TAGS) {
      const own = m.tags.includes(t.id),
        tag = this.tags.get(t.id)!;
      if (own !== tag.mine) {
        tag.mine = own;
        tag.plane.material = own ? this.ours : this.rival[TAGS.indexOf(t) % 2];
      }
    }
    if (m.spraying) {
      const t = TAGS.find((q) => q.id === m.spraying!.id)!,
        p = sim.player,
        w = (Math.random() - 0.5) * 2.6;
      this.spawn(
        p.x + Math.sin(p.yaw) * 0.7,
        1.4,
        p.z + Math.cos(p.yaw) * 0.7,
        (t.x + Math.cos(t.yaw) * w - p.x) * 3,
        (Math.random() - 0.3) * 2,
        (t.z - Math.sin(t.yaw) * w - p.z) * 3,
        0.3,
        0.32,
        0x45d06f
      );
    }
  }
  private sky(sim: WorldSimState, dt: number, camera: T.Camera, wind: number) {
    const w = sim.street.weather,
      indoors = !!currentRoom(sim.player) && sim.player.y < 6;
    const alpha = indoors || sim.phase === 'title' || sim.phase === 'intro' ? 0 : w.amount;
    const set = (
      cloud: typeof this.rain,
      on: boolean,
      v: [number, number, number],
      color: number,
      size: number
    ) => {
      cloud.cloud.visible = on && alpha > 0.01;
      if (!cloud.cloud.visible) return;
      const u = cloud.uniforms;
      u.eye.value.copy(camera.position);
      u.drift.value.x += v[0] * dt;
      u.drift.value.y += v[1] * dt;
      u.drift.value.z += v[2] * dt;
      u.dir.value.set(...v).normalize();
      u.alpha.value = alpha;
      u.color.value.setHex(color);
      u.size.value = size;
    };
    set(this.rain, w.kind === 'rain', [3, -26, 1.5], 0xb9cbdc, 1);
    const sway = Math.sin(wind * 0.7) * 1.2;
    if (w.kind === 'dust') set(this.snow, true, [17, -1.2, 7], 0xc79a62, 60);
    else set(this.snow, w.kind === 'snow', [1.4 + sway, -2.6, 0.7], 0xffffff, 46);
  }
}
