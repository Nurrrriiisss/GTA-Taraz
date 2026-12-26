import * as T from 'three';
import { layTrack } from '../cityScene';
import { enamel, Forge, type V3 } from '../forge';
import { withAir } from '../render/atmosphere';
import { buildTrees } from '../render/greenery';
import { WATER_LEVEL } from '../render/river';
import type { Stage } from '../render/stage';
import { stationSign } from '../station';
import { copies, rand } from './lot';

// Astana on the left bank: the skyline across the Esil, the campus and the platform of Nurly Zhol.

/** Curtain walls: mullions every three metres, reflective glass, and offices that light up at dusk. */
function curtain() {
  const m = new T.MeshStandardMaterial({ roughness: 0.14, metalness: 0.75 });
  m.name = 'curtain wall';
  m.onBeforeCompile = (s) => {
    withAir(s);
    s.vertexShader = ('varying vec3 vMetre;varying vec3 vSide;varying float vTower;\n' + s.vertexShader).replace(
      '#include <uv_vertex>',
      `#include <uv_vertex>
      vMetre=position;vSide=normal;vTower=1.;
      #ifdef USE_INSTANCING
        vMetre*=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
        vTower=instanceMatrix[3].x*.37+instanceMatrix[3].z*.11;
      #endif`
    );
    s.fragmentShader = ('varying vec3 vMetre;varying vec3 vSide;varying float vTower;float tzBar=0.;vec3 tzOffice=vec3(0.);\n' + s.fragmentShader)
      .replace(
        '#include <map_fragment>',
        `{
          vec2 at=abs(vSide.x)>.5?vMetre.zy:vMetre.xy;
          vec2 size=vec2(3.,3.5),cell=floor(at/size),f=fract(at/size),aa=fwidth(at/size)+.001;
          float bar=max(1.-smoothstep(.05,.05+aa.x,f.x),1.-smoothstep(.2,.2+aa.y,f.y));
          tzBar=mix(bar,.24,smoothstep(.3,.9,max(aa.x,aa.y)));
          float flat_=step(.6,abs(vSide.y));tzBar=max(tzBar,flat_);
          float id=tzHash(cell+floor(vTower*7.)),floor_=tzHash(vec2(cell.y,floor(vTower*5.)));
          float on=step(.8-.24*floor_,id)*(.3+.7*tzHash(cell+3.3));
          tzOffice=mix(vec3(1.,.66,.34),vec3(.62,.8,1.),step(.78,id))*on*(1.-tzBar)*smoothstep(.12,.6,uAir.x)*1.35;
          vec3 glass=mix(vec3(.1,.17,.24),vec3(.2,.17,.15),step(.6,tzHash(vec2(floor(vTower*3.),1.))));
          diffuseColor.rgb=mix(glass,vec3(.46,.47,.49),tzBar*.8);
        }`
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(.12,.5,tzBar);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=mix(.85,.2,tzBar);')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=tzOffice;\n#include <emissivemap_fragment>');
  };
  m.customProgramCacheKey = () => 'taraz-curtain';
  return m;
}
/** The glass sphere of the Nur Alem pavilion. Light wanders over its lattice after sunset. */
function sphere() {
  const m = new T.MeshStandardMaterial({ roughness: 0.12, metalness: 0.9, color: 0x35506e });
  m.name = 'nur alem';
  m.onBeforeCompile = (s) => {
    withAir(s);
    s.vertexShader = ('varying vec3 vBall;\n' + s.vertexShader).replace('#include <uv_vertex>', '#include <uv_vertex>\nvBall=normalize(position);');
    s.fragmentShader = ('varying vec3 vBall;\n' + s.fragmentShader).replace(
      '#include <emissivemap_fragment>',
      `{
        // Triangles: three families of lines on the unrolled sphere.
        float turn=atan(vBall.x,vBall.z)*7.64,up=asin(clamp(vBall.y,-.99,.99))*11.;
        vec3 k=abs(fract(vec3(up,up*.5+turn,up*.5-turn))-.5);
        vec3 w=fwidth(vec3(up,up*.5+turn,up*.5-turn))*.8+.02;
        float line=0.;
        for(int i=0;i<3;i++)line=max(line,1.-smoothstep(.035,.035+min(w[i],.4),.5-k[i]));
        float wave=.5+.5*sin(vBall.y*5.-uAir.w*1.4+sin(turn*.4+uAir.w*.5)*1.6);
        vec3 show=mix(vec3(.05,.28,1.),vec3(.62,.12,.95),wave);
        show=mix(show,vec3(1.,.5,.16),smoothstep(.72,1.,wave)*.8);
        float dusk=smoothstep(.1,.55,uAir.x);
        totalEmissiveRadiance+=show*(line*1.5+.16)*dusk;
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.7),line*.5);
      }
      #include <emissivemap_fragment>`
    );
  };
  m.customProgramCacheKey = () => 'taraz-sphere';
  return m;
}
/** Birds in loose formation. They beat their wings in the vertex shader. */
export function flock(count: number, spread: number, size = 0.5) {
  const g = new T.BufferGeometry();
  g.setAttribute(
    'position',
    new T.Float32BufferAttribute(
      [0, 0, 0.3, 1, 0, 0, 0, 0, -0.25, 0, 0, 0.3, 0, 0, -0.25, -1, 0, 0, 1, 0, 0, 1.9, 0, -0.35, 0.35, 0, -0.2, -1, 0, 0, -0.35, 0, -0.2, -1.9, 0, -0.35],
      3
    )
  );
  const m = new T.MeshBasicMaterial({ color: 0x14161d, side: T.DoubleSide });
  m.name = 'birds';
  m.onBeforeCompile = (s) => {
    withAir(s);
    s.vertexShader = ('uniform vec4 uAir;\n' + s.vertexShader).replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      float beat=sin(uAir.w*8.+instanceMatrix[3].x*1.7+instanceMatrix[3].y);
      transformed.y+=abs(position.x)*(beat*.5+.12)-max(0.,abs(position.x)-1.)*beat*.35;`
    );
  };
  m.customProgramCacheKey = () => 'taraz-birds';
  const birds = copies(
    g,
    m,
    Array.from({ length: count }, (_, i) => {
      const row = Math.ceil(i / 2),
        side = i % 2 ? 1 : -1;
      return [
        side * row * spread * (0.8 + 0.3 * rand(i)),
        (rand(i + 40) - 0.5) * spread,
        row * spread * (0.7 + 0.4 * rand(i + 80)),
        (rand(i + 9) - 0.5) * 0.3,
        size * (0.85 + 0.3 * rand(i + 3)),
      ] as const;
    }),
    false
  );
  birds.frustumCulled = false;
  return birds;
}
/** Calm water, wide enough for a whole shot. */
export function lake(stage: Stage, w: number, d: number) {
  const g = new T.PlaneGeometry(w, d, 1, 1).rotateX(-Math.PI / 2).translate(0, WATER_LEVEL, 0),
    p = g.attributes.position,
    flow: number[] = [],
    along: number[] = [];
  for (let i = 0; i < p.count; i++) {
    // Twice the length of a direction marks open water: waves without a current.
    flow.push(0.42, p.getZ(i));
    along.push(0, 2);
  }
  g.setAttribute('flow', new T.Float32BufferAttribute(flow, 2));
  g.setAttribute('along', new T.Float32BufferAttribute(along, 2));
  g.computeBoundingSphere();
  const m = new T.Mesh(g, stage.surfaces.water);
  m.receiveShadow = true;
  return m;
}

export function skyline(stage: Stage, bark: T.Texture) {
  const root = new T.Group();
  const water = lake(stage, 1800, 240);
  water.position.z = 60;
  const land = new T.Mesh(new T.PlaneGeometry(5200, 3000).rotateX(-Math.PI / 2).translate(0, 0.3, -1560), stage.surfaces.plaza);
  land.receiveShadow = true;
  const bank = new T.Mesh(new T.BoxGeometry(1800, 2.6, 5).translate(0, -0.55, -60), stage.surfaces.bank);
  bank.castShadow = bank.receiveShadow = true;
  root.add(water, land, bank);

  const glass = curtain();
  const block = new T.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const towers: [x: number, z: number, w: number, h: number, d: number, yaw: number][] = [
    // Abu Dhabi Plaza and its shoulders.
    [22, -610, 46, 311, 42, 0.2],
    [-18, -590, 40, 150, 40, 0.2],
    [70, -596, 38, 118, 44, 0.2],
  ];
  for (let i = 0; i < 46; i++) {
    const x = (i - 22) * 33 + (rand(i) - 0.5) * 26,
      z = -430 - rand(i + 50) * 520;
    if (Math.abs(x - 120) < 62 && z > -560) continue;
    if (Math.abs(x + 95) < 26 && z > -470) continue;
    towers.push([x, z, 20 + rand(i + 7) * 18, 34 + rand(i + 90) ** 2 * 118, 18 + rand(i + 20) * 16, rand(i + 31) * 0.8]);
  }
  const boxes = new T.InstancedMesh(block, glass, towers.length),
    item = new T.Object3D();
  towers.forEach(([x, z, w, h, d, yaw], i) => {
    item.position.set(x, 0, z);
    item.rotation.set(0, yaw, 0);
    item.scale.set(w, h, d);
    item.updateMatrix();
    boxes.setMatrixAt(i, item.matrix);
  });
  boxes.computeBoundingSphere();
  root.add(boxes);
  // Northern Lights: three towers that sway like the aurora.
  for (const [x, z, h, phase] of [
    [246, -560, 180, 0],
    [290, -590, 156, 1.4],
    [332, -560, 128, 2.6],
  ]) {
    const g = new T.BoxGeometry(24, h, 20, 1, 24, 1).translate(0, h / 2, 0),
      p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + Math.sin((p.getY(i) / h) * 5.4 + phase) * 7);
    g.computeVertexNormals();
    const m = new T.Mesh(g, glass);
    m.position.set(x, 0, z);
    root.add(m);
  }
  const ball = new T.Mesh(new T.SphereGeometry(40, 72, 48), sphere());
  ball.position.set(128, 47, -330);
  root.add(ball);

  const f = new Forge();
  // The podium below the sphere.
  f.ink(0xd9dde2, 0.4, 0.1).lathe(128, 0, -330, [
    [54, 0],
    [54, 5],
    [46, 7],
    [30, 13],
    [22, 14],
  ], 48);
  f.ink(0x9ed8ff, 0.4, 0, -1.6).lathe(128, 0, -330, [
    [54.3, 2.4],
    [54.3, 3.4],
  ], 48);
  // Bayterek: a white trunk that opens into branches around a golden ball.
  const bx = -92,
    bz = -240;
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2,
      b = a + 0.9;
    f.ink(0xf2f4f6, 0.35, 0.15).limb(
      [
        [bx + Math.cos(a) * 9, 0, bz + Math.sin(a) * 9, 0.55],
        [bx + Math.cos(a + 0.45) * 3.6, 44, bz + Math.sin(a + 0.45) * 3.6, 0.42],
        [bx + Math.cos(b) * 5.2, 74, bz + Math.sin(b) * 5.2, 0.42],
        [bx + Math.cos(b + 0.12) * 11.4, 94, bz + Math.sin(b + 0.12) * 11.4, 0.4],
        [bx + Math.cos(b + 0.14) * 13.2, 103, bz + Math.sin(b + 0.14) * 13.2, 0.2],
      ],
      6
    );
  }
  f.ink(0xc6ced6, 0.3, 0.4).drum(bx, 42, bz, 2.6, 84, 'y', 16);
  f.ink(0xffb52e, 0.16, 0.95, -0.35).ball(bx, 96, bz, 10.4, 10.4, 10.4, 32);
  // Khan Shatyr: a leaning tent on a steel mast.
  const kx = -330,
    kz = -520,
    folds = 40;
  const tent = [0, 0.12, 0.28, 0.5, 0.75, 1].map((k): V3[] =>
    Array.from({ length: folds }, (_, i) => {
      const a = (i / folds) * Math.PI * 2,
        r = 100 * (1 - k) ** 1.6 + 2.5;
      return [kx + Math.cos(a) * r * (1 + 0.03 * (i % 2)) + 26 * k, 8 + 142 * k, kz + Math.sin(a) * r * 0.9];
    })
  );
  f.ink(0xffa05e, 0.45, 0, -0.55).loft(tent);
  f.ink(0xe8ecef, 0.4, 0.3).rod([kx + 26, 146, kz], [kx + 32, 172, kz], 1.4, 0.4);
  // Ak Orda with its blue and golden dome.
  f.ink(0xf3efe6, 0.5).box(-196, 14, -330, 92, 28, 40);
  for (let i = 0; i < 13; i++) f.ink(0xffd9a0, 0.4, 0, -1.2).box(-196 - 42 + i * 7, 13, -309.7, 3.2, 17, 0.6);
  f.ink(0xf3efe6, 0.5).drum(-196, 34, -330, 15, 12, 'y', 32);
  f.ink(0x1f74b8, 0.25, 0.4).ball(-196, 40, -330, 15, 17, 15, 28);
  f.ink(0xffc23c, 0.2, 0.9).rod([-196, 56, -330], [-196, 82, -330], 0.9, 0.15);
  // The pyramid of peace.
  f.ink(0x9aa7b4, 0.25, 0.5).lathe(372, 0, -300, [
    [44, 0],
    [22, 32],
  ], 4);
  f.ink(0x5ab4ff, 0.2, 0.2, -0.8).lathe(372, 0, -300, [
    [22, 32],
    [0.1, 62],
  ], 4);
  // Lamps along the embankment, one light for every reflection in the river.
  for (let i = 0; i < 46; i++) {
    const x = -340 + i * 15;
    f.ink(0x2a3037, 0.6).rod([x, 0.7, -61], [x, 5.6, -61], 0.09, 0.06, 6);
    f.ink(0xffdca8, 0.4, 0, -9).ball(x, 5.8, -61, 0.34, 0.34, 0.34, 8);
  }
  root.add(f.mesh('Landmarks of Astana', false));
  const spots = Array.from({ length: 70 }, (_, i) => [-330 + i * 9.6 + rand(i) * 5, -70 - rand(i + 5) * 14] as const);
  const { trunks, far } = buildTrees(spots, bark);
  root.add(...trunks, ...far);
  const birds = flock(17, 3.4, 0.9);
  birds.name = 'birds';
  root.add(birds);
  return { root, water, birds };
}

/** Rooms behind glass: real floors, walls and lamps, so the view changes as the camera moves. */
function glassHall(f: Forge, x: number, y: number, z: number, w: number, floors: number, deep: number) {
  const tall = 4.1;
  for (let i = 0; i <= floors; i++) f.ink(0xe6e8ea, 0.5).box(x, y + i * tall, z - deep / 2, w, 0.42, deep + 0.7);
  for (let i = 0; i < floors; i++) {
    const at = y + i * tall;
    f.ink(i % 2 ? 0xc9a77c : 0xb9c3c9, 0.8, 0, 0.32).box(x, at + tall / 2, z - deep, w, tall, 0.2);
    for (let k = 0; k < w / 4; k++) {
      const px = x - w / 2 + 2 + k * 4;
      f.ink(0xfff0d2, 0.5, 0, 3.4).box(px, at + tall - 0.3, z - deep * 0.45, 2.3, 0.06, 0.24);
      if (rand(k + i * 31) > 0.35) f.ink([0x7d4b2c, 0x33506a, 0x8a8f94][k % 3], 0.7, 0, 0.12).box(px, at + 0.72, z - deep * 0.6, 1.9, 1, 0.8);
      if (rand(k + i * 17) > 0.5)
        f.ink(0x2a2f38, 0.8)
          .limb(
            [
              [px + 0.6, at + 0.2, z - 1.6, 0.15, 0.11],
              [px + 0.6, at + 0.95, z - 1.6, 0.18, 0.13],
              [px + 0.6, at + 1.42, z - 1.6, 0.25, 0.14],
              [px + 0.6, at + 1.54, z - 1.6, 0.09, 0.08],
            ],
            8
          )
          .ink(0x8a5f45, 0.7)
          .ball(px + 0.6, at + 1.68, z - 1.6, 0.115, 0.145, 0.12, 8);
    }
  }
  for (let k = 0; k <= w / 2; k++) f.ink(0xd6dade, 0.35, 0.5).box(x - w / 2 + k * 2, y + (floors * tall) / 2, z + 0.12, 0.08, floors * tall, 0.2);
}
export function campus(stage: Stage, bark: T.Texture) {
  const root = new T.Group();
  const yard = new T.Mesh(new T.PlaneGeometry(260, 190).rotateX(-Math.PI / 2).translate(0, 0, 20), stage.surfaces.plaza);
  yard.receiveShadow = true;
  const f = new Forge();
  glassHall(f, 0, 0.2, -24, 64, 4, 9);
  f.ink(0xf1efe9, 0.6).box(0, 17.6, -29, 66, 1.4, 12);
  // White fins and the entrance.
  for (let i = -8; i <= 8; i++) if (Math.abs(i) > 1) f.ink(0xf4f2ec, 0.55).slab(i * 4, 8.6, -23.1, 0.36, 17, 1.5, 0.08);
  f.ink(0xf4f2ec, 0.55).slab(0, 4.9, -19.4, 13, 0.6, 8.4, 0.12);
  for (const x of [-5.9, 5.9]) f.slab(x, 2.4, -16, 0.5, 4.8, 0.5, 0.08);
  f.ink(0xfff0d2, 0.5, 0, 4).box(0, 4.57, -19.4, 11.5, 0.04, 0.2).box(0, 4.57, -17.4, 11.5, 0.04, 0.2);
  for (let i = 0; i < 4; i++) f.ink(0xcfc8bb, 0.8).box(0, 0.08 + i * 0.15, -20 - i * 0.4, 15 - i * 0.8, 0.16, 8);
  // Planters with low hedges, and lamps between them.
  for (const s of [-1, 1])
    for (let k = 0; k < 6; k++) {
      const z = -10 + k * 9;
      f.ink(0xbdb6a8, 0.7).slab(s * 9.5, 0.28, z, 2.2, 0.56, 6, 0.08);
      f.ink(0x4c6a33, 0.95).slab(s * 9.5, 0.68, z, 1.9, 0.5, 5.6, 0.2, 0, 0, 0, 3);
      f.ink(0x2a3037, 0.5, 0.4).rod([s * 7.4, 0, z + 4.4], [s * 7.4, 3.9, z + 4.4], 0.07, 0.05, 8);
      f.ink(0xffdfae, 0.4, 0, -7).ball(s * 7.4, 4.05, z + 4.4, 0.2, 0.2, 0.2, 12);
    }
  root.add(yard, f.mesh('Campus'));
  const sign = stationSign('QAIRU', '#ffffff', '', 13, 3.2);
  sign.material.color.setRGB(1.5, 2.6, 3);
  sign.position.set(0, 20.3, -23);
  root.add(sign);
  const pane = new T.Mesh(
    new T.PlaneGeometry(64, 16.6).translate(0, 8.5, -23.8),
    new T.MeshStandardMaterial({ color: 0x223344, transparent: true, opacity: 0.16, roughness: 0.04, metalness: 0.1 })
  );
  root.add(pane);
  const { trunks, near } = buildTrees(
    Array.from({ length: 14 }, (_, i) => [(i % 2 ? 1 : -1) * (14 + rand(i) * 9), -14 + Math.floor(i / 2) * 8 + rand(i + 4) * 3] as const),
    bark
  );
  root.add(...trunks, ...near);
  return root;
}
/** The platform of Astana Nurly Zhol. The train stands at z 0, the platform on its -z side. */
export function platform(stage: Stage) {
  const root = new T.Group();
  const { line, ties } = layTrack(
    [-190, -95, 0, 95, 190].map((x) => ({ x, z: 0 })),
    stage.surfaces
  );
  const ground = new T.Mesh(new T.PlaneGeometry(1600, 1600).rotateX(-Math.PI / 2).translate(0, -0.06, 0), stage.surfaces.ground);
  ground.receiveShadow = true;
  const slab = new T.Mesh(new T.BoxGeometry(300, 0.4, 14).translate(0, -0.15, -9.2), stage.surfaces.plaza);
  slab.receiveShadow = true;
  root.add(ground, slab, ...line, ties);
  const f = new Forge();
  f.ink(0xf2c64a, 0.7).box(0, 0.056, -2.9, 300, 0.012, 0.22);
  f.ink(0xe9e4d8, 0.7).box(0, 0.056, -2.35, 300, 0.012, 0.26);
  for (let i = -12; i <= 12; i++) {
    const x = i * 11;
    // Tree-like columns carry the canopy.
    f.ink(0xf0f2f4, 0.35, 0.2).rod([x, 0, -8.6], [x, 4.2, -8.6], 0.17, 0.14, 12);
    for (const [a, b] of [
      [-2.6, 3],
      [2.6, 3],
      [-2.6, -2.6],
      [2.6, -2.6],
    ])
      f.rod([x, 3.4, -8.6], [x + a, 5.15, -8.6 + b], 0.08, 0.06, 8);
    f.ink(0xfff2d8, 0.5, 0, 5).slab(x, 5.08, -5.4, 3.2, 0.05, 0.2, 0.02);
    f.slab(x + 5.5, 5.08, -11, 3.2, 0.05, 0.2, 0.02);
    if (i % 2 === 0) {
      f.ink(0x8a5a34, 0.7).slab(x + 5.4, 0.48, -9.2, 2.4, 0.07, 0.5, 0.02).slab(x + 5.4, 0.84, -9.46, 2.4, 0.3, 0.06, 0.02, -0.18);
      for (const s of [-1, 1]) f.ink(0x2b3138, 0.6, 0.3).box(x + 5.4 + s, 0.24, -9.2, 0.07, 0.48, 0.46);
    }
  }
  f.ink(0xdfe5ea, 0.5).slab(0, 5.3, -8.4, 272, 0.26, 8.6, 0.1);
  f.ink(0x15508f, 0.4).box(0, 5.3, -4.05, 272, 0.42, 0.08);
  glassHall(f, 0, 0.1, -17, 150, 2, 8);
  root.add(f.mesh('Platform'));
  const pane = new T.Mesh(
    new T.PlaneGeometry(150, 8.4).translate(0, 4.2, -16.8),
    new T.MeshStandardMaterial({ color: 0x223344, transparent: true, opacity: 0.14, roughness: 0.04, metalness: 0.1 })
  );
  root.add(pane);
  for (const x of [-22, 22]) {
    const sign = stationSign('АСТАНА   НҰРЛЫ   ЖОЛ', '#ffffff', '#15508f', 7.4, 0.86);
    sign.position.set(x, 4.35, -6.4);
    sign.rotation.y = x > 0 ? Math.PI / 2 : -Math.PI / 2;
    const back = sign.clone();
    back.rotation.y += Math.PI;
    root.add(sign, back);
  }
  return root;
}
