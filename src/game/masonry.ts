import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { withAir } from './render/atmosphere';

// A small mason's kit. Parts are placed in local space, coloured per vertex and
// merged into one mesh per finish, so a whole landmark costs a handful of draw calls.
export type Finish = 'stone' | 'brick' | 'glass' | 'gloss' | 'pane';
let finishes: Record<Finish, T.MeshStandardMaterial> | undefined;
/** Brick courses or trowelled plaster in relief, in metres. The colour comes from the vertices. */
function relief(m: T.MeshStandardMaterial, kind: 'brick' | 'stone') {
  m.name = 'landmark ' + kind;
  m.onBeforeCompile = (s) => {
    withAir(s);
    s.vertexShader = ('varying vec2 vCourse;\n' + s.vertexShader).replace(
      '#include <uv_vertex>',
      '#include <uv_vertex>\nvCourse=uv*vec2(1.7,1.2);'
    );
    const brick = kind === 'brick';
    s.fragmentShader = ('varying vec2 vCourse;vec4 tzStone;\nuniform sampler2D tzBrick;uniform sampler2D tzPlaster;\n' + s.fragmentShader)
      .replace(
        '#include <map_fragment>',
        brick
          ? `tzStone=texture2D(tzBrick,vCourse/4.32);float stain=tzFbm(vCourse*.31);
            diffuseColor.rgb*=mix((.55+.9*tzStone.b)*(.8+.34*stain),1.08,tzStone.a*.7);`
          : `tzStone=texture2D(tzPlaster,vCourse/4.);float stain=tzFbm(vCourse*.23);
            diffuseColor.rgb*=(.84+.26*stain)*(.82+.36*tzStone.b);`
      )
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor=${brick ? '.82+.14*tzStone.a' : '.9-.2*tzStone.b'};`)
      .replace(
        '#include <normal_fragment_maps>',
        `normal=tzRelief(normal,-vViewPosition,vCourse,(tzStone.rg-.5)*${brick ? '1.5' : '.8'}*(1.-smoothstep(30.,90.,length(vViewPosition))));`
      );
  };
  m.customProgramCacheKey = () => 'taraz-landmark-' + kind;
  return m;
}
export function finishMaterials() {
  if (finishes) return finishes;
  const make = (p: T.MeshStandardMaterialParameters) =>
    new T.MeshStandardMaterial({
      vertexColors: true,
      side: T.DoubleSide,
      ...p,
    });
  return (finishes = {
    stone: relief(make({ roughness: 0.82 }), 'stone'),
    brick: relief(make({ roughness: 0.88 }), 'brick'),
    glass: make({ roughness: 0.16, metalness: 0.55 }),
    gloss: make({ roughness: 0.36, metalness: 0.28 }),
    // Window panes glow from inside after sunset.
    pane: make({
      roughness: 0.2,
      metalness: 0.35,
      emissive: 0xffbd7a,
      emissiveIntensity: 0,
    }),
  });
}
export function landmarkNight(night: number) {
  if (finishes) finishes.pane.emissiveIntensity = night * 0.9;
}

/** A pointed eastern arch, drawn counter-clockwise from the bottom left. */
export function archShape(w: number, h: number, spring = h * 0.58) {
  const s = new T.Shape();
  s.moveTo(-w / 2, 0);
  s.lineTo(w / 2, 0);
  s.lineTo(w / 2, spring);
  s.quadraticCurveTo(w / 2, spring + (h - spring) * 0.74, 0, h);
  s.quadraticCurveTo(-w / 2, spring + (h - spring) * 0.74, -w / 2, spring);
  s.closePath();
  return s;
}
/** A wall panel with an arched doorway standing on the ground. */
export function portalShape(w: number, h: number, aw: number, ah: number, spring = ah * 0.58) {
  const s = new T.Shape();
  s.moveTo(-w / 2, 0);
  s.lineTo(-aw / 2, 0);
  s.lineTo(-aw / 2, spring);
  s.quadraticCurveTo(-aw / 2, spring + (ah - spring) * 0.74, 0, ah);
  s.quadraticCurveTo(aw / 2, spring + (ah - spring) * 0.74, aw / 2, spring);
  s.lineTo(aw / 2, 0);
  s.lineTo(w / 2, 0);
  s.lineTo(w / 2, h);
  s.lineTo(-w / 2, h);
  s.closePath();
  return s;
}

export class Mason {
  readonly root = new T.Group();
  private readonly batches = new Map<Finish, T.BufferGeometry[]>();
  private frame = new T.Matrix4();

  /** Build a group of parts around another origin. */
  at(x: number, y: number, z: number, yaw: number, build: () => void) {
    const outer = this.frame;
    this.frame = outer.clone().multiply(new T.Matrix4().makeRotationY(yaw).setPosition(x, y, z));
    build();
    this.frame = outer;
  }
  add(g: T.BufferGeometry, color: number, finish: Finish = 'stone') {
    const flat = g.index ? g.toNonIndexed() : g;
    if (flat !== g) g.dispose();
    for (const name of Object.keys(flat.attributes))
      if (name !== 'position' && name !== 'normal') flat.deleteAttribute(name);
    const p = flat.attributes.position,
      n = flat.attributes.normal;
    const uv = new Float32Array(p.count * 2),
      rgb = new Float32Array(p.count * 3),
      tint = new T.Color(color);
    for (let i = 0; i < p.count; i++) {
      // Bricks keep one size on every wall, whichever way it faces.
      const ax = Math.abs(n.getX(i)),
        ay = Math.abs(n.getY(i)),
        az = Math.abs(n.getZ(i));
      uv[i * 2] = (ax > az && ax > ay ? p.getZ(i) : p.getX(i)) / 1.7;
      uv[i * 2 + 1] = (ay > ax && ay > az ? p.getZ(i) : p.getY(i)) / 1.2;
      tint.toArray(rgb, i * 3);
    }
    flat.setAttribute('uv', new T.BufferAttribute(uv, 2));
    flat.setAttribute('color', new T.BufferAttribute(rgb, 3));
    flat.applyMatrix4(this.frame);
    const list = this.batches.get(finish);
    if (list) list.push(flat);
    else this.batches.set(finish, [flat]);
  }
  /** x, z are the centre and y is the underside. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, c: number, f?: Finish) {
    this.add(new T.BoxGeometry(w, h, d).translate(x, y + h / 2, z), c, f);
  }
  tube(
    x: number,
    y: number,
    z: number,
    r0: number,
    r1: number,
    h: number,
    c: number,
    f?: Finish,
    sides = 16
  ) {
    this.add(new T.CylinderGeometry(r1, r0, h, sides).translate(x, y + h / 2, z), c, f);
  }
  /** Dome of any profile: half sphere, tall bulb or a ribbed melon. */
  dome(x: number, y: number, z: number, r: number, h: number, c: number, ribs = 0, f: Finish = 'gloss') {
    const g = new T.SphereGeometry(1, ribs ? ribs * 4 : 32, 12, 0, Math.PI * 2, 0, Math.PI / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const px = p.getX(i),
        pz = p.getZ(i);
      const k = ribs ? 0.965 + 0.045 * Math.abs(Math.cos((Math.atan2(pz, px) * ribs) / 2)) : 1;
      p.setXYZ(i, px * r * k, p.getY(i) * h, pz * r * k);
    }
    g.computeVertexNormals();
    this.add(g.translate(x, y, z), c, f);
  }
  /** A turned profile, [radius, height] from the bottom up. */
  lathe(x: number, y: number, z: number, points: [number, number][], c: number, f?: Finish, sides = 20) {
    this.add(
      new T.LatheGeometry(
        points.map(([r, h]) => new T.Vector2(r, h)),
        sides
      ).translate(x, y, z),
      c,
      f
    );
  }
  slab(shape: T.Shape, x: number, y: number, z: number, depth: number, c: number, f?: Finish) {
    this.add(
      new T.ExtrudeGeometry(shape, {
        depth,
        bevelEnabled: false,
        curveSegments: 10,
      }).translate(x, y, z),
      c,
      f
    );
  }
  /** Arched window with a raised frame on a wall that faces +Z. */
  window(x: number, y: number, z: number, w: number, h: number, frame: number, glass = 0x23384a) {
    const trim = portalShape(w + 0.44, h + 0.36, w, h);
    this.slab(trim, x, y, z, 0.2, frame);
    this.slab(archShape(w, h), x, y, z, 0.07, glass, 'pane');
  }
  crescent(x: number, y: number, z: number, s: number) {
    this.tube(x, y, z, 0.05 * s, 0.035 * s, 0.9 * s, 0xd8b04c, 'gloss', 6);
    this.dome(x, y + 0.2 * s, z, 0.15 * s, 0.2 * s, 0xd8b04c);
    this.add(
      new T.TorusGeometry(0.24 * s, 0.05 * s, 6, 14, Math.PI * 1.45)
        .rotateZ(Math.PI * 0.775)
        .translate(x, y + 1.12 * s, z),
      0xd8b04c,
      'gloss'
    );
  }
  /** Loose letters on a clear background. */
  letters(text: string, x: number, y: number, z: number, h: number, color: string, yaw = 0, glow = true) {
    const cv = document.createElement('canvas');
    const font = '900 96px Arial, sans-serif';
    let c = cv.getContext('2d')!;
    c.font = font;
    cv.width = Math.ceil(c.measureText(text).width) + 24;
    cv.height = 128;
    c = cv.getContext('2d')!;
    c.font = font;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = color;
    c.fillText(text, cv.width / 2, 68);
    const map = new T.CanvasTexture(cv);
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = 4;
    const look = { map, transparent: true, alphaTest: 0.35, side: T.FrontSide };
    this.plane(
      glow ? new T.MeshBasicMaterial({ ...look, toneMapped: false }) : new T.MeshStandardMaterial(look),
      x,
      y,
      z,
      (h * cv.width) / 90,
      (h * 128) / 90,
      yaw
    );
  }
  plane(material: T.Material, x: number, y: number, z: number, w: number, h: number, yaw = 0) {
    const mesh = new T.Mesh(new T.PlaneGeometry(w, h), material);
    mesh.applyMatrix4(this.frame.clone().multiply(new T.Matrix4().makeRotationY(yaw).setPosition(x, y, z)));
    this.root.add(mesh);
  }
  finish(shadows = true) {
    const materials = finishMaterials();
    for (const [name, parts] of this.batches) {
      const mesh = new T.Mesh(mergeGeometries(parts), materials[name]);
      parts.forEach((g) => g.dispose());
      mesh.castShadow = shadows;
      mesh.receiveShadow = shadows;
      this.root.add(mesh);
    }
    this.batches.clear();
    return this.root;
  }
}
