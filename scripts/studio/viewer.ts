import * as T from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  buildVehicleMesh,
  buildNpcCharacterMesh,
  buildPlayerCharacterMesh,
  NPC_APPEARANCES,
} from '../../src/game/models';
import { VEHICLE_SPECS } from '../../src/game/tarazMapData';
import { createProceduralTextures } from '../../src/game/textures';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { Actor } from '../../src/game/motion/actor';
import { Idle } from '../../src/game/motion/idle';
import { REST_LEFT } from '../../src/game/motion/poses';
import { draw, row } from '../../src/game/motion/sheet';
import { BONES, Frame, Pose, REST } from '../../src/game/motion/skeleton';
import { dressBones } from '../../src/game/motion/skin';
import type { NpcAppearanceId } from '../../src/game/types';
/** The relaxed pose of the game, with the skin that bends at the joints. */
function stand(rig: ReturnType<typeof buildPlayerCharacterMesh>) {
  const pose = draw(REST_LEFT, new Pose(), new Frame());
  dressBones(rig);
  rig.bones[0].position.add(pose.hips);
  rig.bones.forEach((b, i) => b.quaternion.copy(pose.q[i]));
}
/** One loop of the game's own movement as a clip for other programs. The figure stays on the spot. */
function film(name: string, speed: number, seconds: number, frames: number) {
  const a = new Actor(),
    idle = new Idle(3),
    base = row(),
    m = { x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: speed, grounded: true };
  const step = (dt: number) => {
    m.z += speed * dt;
    a.follow(m, dt);
    idle.draw(base, dt, speed ? 0 : 1, true);
    idle.breathe(base, dt, 0);
    a.locomotion(base, dt);
    a.finish(dt);
  };
  for (let i = 0; i < 90; i++) step(1 / 60);
  if (speed) {
    // Exactly one cycle, from one right footprint to the next.
    const before = a.stride.phase;
    step(1 / 100);
    const beat = (a.stride.phase - before) * 100;
    seconds = 1 / beat;
    step((1 - (a.stride.phase % 1)) / beat);
  }
  const times: number[] = [],
    hips: number[] = [],
    turns = BONES.map((): number[] => []);
  for (let i = 0; i <= frames; i++) {
    times.push((i * seconds) / frames);
    hips.push(...a.pose.hips.clone().add(REST[0]).toArray());
    a.pose.q.forEach((q, b) => turns[b].push(...q.toArray()));
    step(seconds / frames);
  }
  return new T.AnimationClip(name, seconds, [
    new T.VectorKeyframeTrack(BONES[0] + '.position', times, hips),
    ...turns.map((v, b) => new T.QuaternionKeyframeTrack(BONES[b] + '.quaternion', times, v)),
  ]);
}
let clips: T.AnimationClip[] | undefined;
const $ = (id: string) => document.getElementById(id)!;
const list = $('list') as HTMLSelectElement,
  stage = $('stage');
const cars = Object.values(VEHICLE_SPECS);
const people = [
  'nurislam',
  'dimash',
  'bekzat',
  'damir',
  'officer',
  ...Object.keys(NPC_APPEARANCES).filter((k) => k.startsWith('citizen_')),
];
const names = [
  'Nurislam',
  'Dimash',
  'Bekzat',
  'Damir',
  'Patrol officer',
  'Amber',
  'Teal',
  'Burgundy',
  'Slate',
  'Sand',
  'Navy',
];
const roles = ['Player', 'Companion', 'Companion', 'Companion', 'City patrol'];
const types = [
  'Transit',
  'Sedan',
  'Taxi',
  'Off-road',
  'Coupe',
  'City patrol',
  'Hatchback',
  'Pickup',
  'Minibus',
  'Delivery',
  'Race car',
  'Emergency',
];
const renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.04;
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
stage.prepend(renderer.domElement);
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(32, 1, 0.02, 160);
const env = new RoomEnvironment(),
  baker = new T.PMREMGenerator(renderer);
scene.environment = baker.fromScene(env, 0.04).texture;
scene.environmentIntensity = 0.46;
env.dispose();
baker.dispose();
const ctl = new OrbitControls(camera, renderer.domElement);
ctl.enablePan = false;
ctl.minPolarAngle = 0.29;
ctl.maxPolarAngle = 1.56;
ctl.autoRotateSpeed = 2;
scene.add(new T.HemisphereLight(0xf1f7ff, 0xffd2af, 1.1));
for (const [x, y, z, c, p] of [
  [-3, 6, 5, 0xffecda, 2.4],
  [3, 3, -4, 0x9acaff, 3.15],
  [3, 2, 4, 0xbee4ff, 0.72],
]) {
  const l = new T.DirectionalLight(c, p);
  l.position.set(x, y, z);
  scene.add(l);
}
const tx = createProceduralTextures(4);
const turntable = new T.Group();
scene.add(turntable);
const base = new T.Mesh(
  new T.CylinderGeometry(1, 1.01, 0.06, 120),
  new T.MeshStandardMaterial({ color: 0x253242, metalness: 0.12, roughness: 0.78 })
);
base.position.y = -0.033;
turntable.add(base);
function ring(a: number, b: number, color: number, start = 0, len = Math.PI * 2) {
  const m = new T.Mesh(
    new T.RingGeometry(a, b, 160, 1, start, len).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({ color })
  );
  m.position.y = -0.001;
  turntable.add(m);
}
ring(0.982, 0.985, 0x829cab);
ring(0.942, 0.945, 0x141f33);
ring(0.984, 0.998, 0xf8b33b, -2.59, 0.62);
ring(0.984, 0.998, 0xf8b33b, 0.55, 0.62);
let human = false,
  index = 0,
  count = 0,
  unit = 1,
  model: T.Group | undefined;
const cache = new Map<string, T.Group>();
const pad = (n: number) => String(n).padStart(2, '0');
function render() {
  renderer.render(scene, camera);
}
function reset() {
  const radius = unit * (human ? 2.14 : 1.81);
  ctl.target.set(0, unit * (human ? 0.476 : 0.149), 0);
  const a = human ? -0.29 : -0.843;
  camera.position.set(
    Math.sin(a) * radius,
    ctl.target.y + (human ? 0.09 : 0.284) * radius,
    Math.cos(a) * radius
  );
  ctl.minDistance = unit * 0.26;
  ctl.maxDistance = unit * 4.4;
  ctl.update();
  render();
}
function resize() {
  const w = stage.clientWidth,
    h = stage.clientHeight;
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.fov =
    (2 *
      Math.atan(Math.tan((16 * Math.PI) / 180) * Math.max(1, (human ? 0.62 : 1.39) / camera.aspect)) *
      180) /
    Math.PI;
  camera.updateProjectionMatrix();
  render();
}
function load(i: number) {
  index = (i + count) % count;
  list.selectedIndex = index;
  if (model) scene.remove(model);
  const key = human ? people[index] : cars[index].id;
  unit = human ? 1.86 : cars[index].length;
  if (!cache.has(key)) {
    if (human) {
      const rig = index
        ? buildNpcCharacterMesh(key as NpcAppearanceId, tx, false)
        : buildPlayerCharacterMesh(tx, false);
      if (rig.nameSprite) rig.nameSprite.visible = false;
      stand(rig);
      cache.set(key, rig.root);
    } else cache.set(key, buildVehicleMesh(cars[index], tx, false).root);
  }
  model = cache.get(key)!;
  scene.add(model);
  let tris = 0;
  model.traverse((o) => {
    if (o instanceof T.Mesh) tris += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3;
  });
  $('stats').textContent = 'Mesh   /   ' + tris.toLocaleString('en-US') + ' triangles';
  $('title').textContent = human ? names[index] : cars[index].name;
  $('counter').textContent = pad(index + 1) + ' / ' + pad(count);
  $('kind').textContent = human ? (roles[index] ?? 'Taraz resident') : types[index];
  const c = cars[index];
  $('sub').textContent = human
    ? ([
        'Varsity jacket, two-tone cap and a navy daypack.',
        'Teal overshirt and field trousers.',
        'Round-neck hoodie, glasses and an olive pack.',
        'Amber varsity jacket with contrast sleeves.',
        'Peaked cap, reflective vest and duty belt.',
      ][index] ?? 'Street collection · ' + names[index].toLowerCase() + ' edition.')
    : c.length.toFixed(2) +
      ' m long   /   ' +
      c.width.toFixed(2) +
      ' m wide\n' +
      Math.round(c.maxSpeed * 3.6) +
      ' km/h   ·   ' +
      c.mass.toLocaleString('en-US') +
      ' kg';
  $('sub').style.whiteSpace = 'pre-line';
  turntable.scale.setScalar(unit * (human ? 0.49 : 0.63));
  resize();
  reset();
}
function tab(isHuman: boolean) {
  human = isHuman;
  $('cars').setAttribute('aria-pressed', String(!human));
  $('people').setAttribute('aria-pressed', String(human));
  const labels = human ? names : cars.map((v) => v.name);
  count = labels.length;
  list.replaceChildren(...labels.map((v, i) => new Option(pad(i + 1) + '   ' + v, String(i))));
  load(0);
}
$('cars').onclick = () => tab(false);
$('people').onclick = () => tab(true);
$('next').onclick = () => load(index + 1);
$('prev').onclick = () => load(index - 1);
list.onchange = () => {
  load(list.selectedIndex);
  list.blur();
};
window.addEventListener('keydown', (e) => {
  if (e.target === list) return;
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') load(index + (e.key === 'ArrowRight' ? 1 : -1));
});
function zoom(q: number) {
  const dir = camera.position.clone().sub(ctl.target).multiplyScalar(q);
  camera.position.copy(ctl.target).add(dir);
  ctl.update();
}
$('in').onclick = () => zoom(0.81);
$('out').onclick = () => zoom(1.22);
$('reset').onclick = reset;
let last = 0,
  frame = 0;
function rotate(now: number) {
  if (!ctl.autoRotate) return;
  ctl.update(Math.min(0.08, (now - last) / 1000));
  last = now;
  frame = requestAnimationFrame(rotate);
}
$('spin').onclick = () => {
  ctl.autoRotate = !ctl.autoRotate;
  $('spin').setAttribute('aria-pressed', String(ctl.autoRotate));
  if (ctl.autoRotate) {
    last = performance.now();
    frame = requestAnimationFrame(rotate);
  } else cancelAnimationFrame(frame);
};
ctl.addEventListener('change', render);
new ResizeObserver(resize).observe(stage);
tab(false);

// Export the selected model without scene lighting, UI sprites or contact decals.
// Geometry remains split at steering pivots and wheel hubs. People keep their skeleton and skin, and
// bring four loops along.
const save = $('export') as HTMLButtonElement;
save.onclick = async () => {
  if (!model) return;
  const title = save.textContent;
  save.disabled = true;
  save.textContent = 'PREPARING…';
  const key = human ? people[index] : cars[index].id;
  const asset = human ? cloneSkinned(model) : model.clone();
  asset.traverse((o) => {
    if (o instanceof T.Sprite || o.name === 'Contact') o.visible = false;
    if (o instanceof T.Mesh && o.geometry.attributes.color) {
      o.geometry = o.geometry.clone();
      const a = o.geometry.attributes.color.array;
      for (let i = 0; i < a.length; i++) a[i] = Math.min(1, Math.max(0, a[i]));
    }
  });
  try {
    clips ??= [film('Idle', 0, 3, 24), film('Walk', 1.4, 0, 24), film('Jog', 6.2, 0, 20), film('Sprint', 10.8, 0, 20)];
    const data = await new GLTFExporter().parseAsync(asset, {
      binary: true,
      onlyVisible: true,
      trs: true,
      animations: human ? clips : [],
    });
    if (!(data instanceof ArrayBuffer)) throw new Error('Expected binary glTF');
    const file = URL.createObjectURL(new Blob([data], { type: 'model/gltf-binary' }));
    const link = document.createElement('a');
    link.href = file;
    link.download = key + '.glb';
    link.click();
    setTimeout(() => URL.revokeObjectURL(file), 60000);
    save.textContent = title;
  } catch (e) {
    console.error(e);
    save.textContent = 'RETRY EXPORT';
  } finally {
    save.disabled = false;
  }
};
