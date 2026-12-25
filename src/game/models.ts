import * as THREE from 'three';
import { stationSign } from './station';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { type BenchSpec, type BuildingBlockSpec, type UrbanPropSpec } from './tarazMapData';
import { paintTexture, createVenueSignTexture, type ProceduralTextureSet } from './textures';
import type { CityPickupKind, StuntRampDef } from './types';

export { buildVehicleMesh, type VehicleVisualRig } from './fleet';

export {
  NPC_APPEARANCES,
  buildPlayerCharacterMesh,
  buildNpcCharacterMesh,
  type FaceMood,
  type CharacterVisualRig,
} from './people';
interface BuildingSharedCache {
  baseMat: THREE.MeshStandardMaterial;
  bodyMats: Map<string, THREE.MeshStandardMaterial>;
  accentMats: Map<number, THREE.MeshStandardMaterial>;
}

const buildingAssetCache = new WeakMap<ProceduralTextureSet, BuildingSharedCache>();

function getBuildingSharedCache(textures: ProceduralTextureSet): BuildingSharedCache {
  const cached = buildingAssetCache.get(textures);
  if (cached) return cached;
  const cache: BuildingSharedCache = {
    baseMat: new THREE.MeshStandardMaterial({
      color: 0x4b5158,
      roughness: 0.88,
    }),
    bodyMats: new Map(),
    accentMats: new Map(),
  };
  buildingAssetCache.set(textures, cache);
  return cache;
}

function getBuildingBodyMat(
  cache: BuildingSharedCache,
  spec: BuildingBlockSpec,
  textures: ProceduralTextureSet
): THREE.MeshStandardMaterial {
  const key = `${spec.style}_${spec.color}`;
  let mat = cache.bodyMats.get(key);
  if (!mat) {
    const isStore = spec.style === 'shop_row';
    mat = new THREE.MeshStandardMaterial({
      color: spec.color,
      map: isStore ? textures.terracottaBrickMap : textures.facadeMap,
      bumpMap: isStore ? textures.terracottaBump : textures.facadeBump,
      bumpScale: isStore ? 0.06 : 0.04,
      ...(isStore ? {} : { roughnessMap: textures.facadeRoughness }),
      roughness: isStore ? 0.8 : 0.92,
      metalness: isStore ? 0.03 : 0.08,
      envMapIntensity: isStore ? 0.7 : 1.05,
    });
    cache.bodyMats.set(key, mat);
  }
  return mat;
}

function getBuildingAccentMat(cache: BuildingSharedCache, accentColor: number): THREE.MeshStandardMaterial {
  let mat = cache.accentMats.get(accentColor);
  if (!mat) {
    mat = new THREE.MeshStandardMaterial({
      color: accentColor,
      roughness: 0.45,
      metalness: 0.25,
    });
    cache.accentMats.set(accentColor, mat);
  }
  return mat;
}

/**
 * Scales BoxGeometry UVs proportionally to real world meters so windows keep crisp architectural proportions
 * instead of stretching vertically or horizontally on tall towers vs wide bazaars.
 */
export function createArchitecturalBoxGeometry(
  w: number,
  h: number,
  d: number,
  tileMeters = 12
): THREE.BoxGeometry {
  const geo = new THREE.BoxGeometry(w, h, d);
  const uv = geo.attributes.uv;
  const norm = geo.attributes.normal;
  for (let i = 0; i < uv.count; i++) {
    const nx = Math.abs(norm.getX(i));
    const ny = Math.abs(norm.getY(i));
    const u = uv.getX(i);
    const v = uv.getY(i);
    if (nx > 0.5) {
      uv.setXY(i, u * (d / tileMeters), v * (h / tileMeters));
    } else if (ny > 0.5) {
      uv.setXY(i, u * (w / tileMeters), v * (d / tileMeters));
    } else {
      uv.setXY(i, u * (w / tileMeters), v * (h / tileMeters));
    }
  }
  uv.needsUpdate = true;
  return geo;
}

function createBuildingVenueAddons(
  spec: BuildingBlockSpec,
  accentMat: THREE.MeshStandardMaterial
): THREE.Object3D[] {
  const venueConfigs: Record<string, { title: string; sub: string; bg: string; accent: string }> = {
    training_room: {
      title: 'FITNESS',
      sub: 'FITNESS · WORKOUT · 24/7',
      bg: '#111827',
      accent: '#f59e0b',
    },
  };

  const vc = venueConfigs[spec.id];
  if (!vc) return [];

  const signTex = createVenueSignTexture(vc.title, vc.sub, vc.bg, vc.accent);
  const signMat = new THREE.MeshStandardMaterial({
    map: signTex,
    emissive: 0xffffff,
    emissiveMap: signTex,
    emissiveIntensity: 0.35,
    roughness: 0.4,
  });
  const signW = Math.min(spec.d * 0.88, 12);
  const signMesh = new THREE.Mesh(new THREE.BoxGeometry(signW, 2.6, 0.35), signMat);
  signMesh.rotation.y = Math.PI / 2;
  signMesh.position.set(spec.x + spec.w / 2 + 0.25, 4.4, spec.z);

  const canopy = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.35, signW + 1), accentMat);
  canopy.position.set(spec.x + spec.w / 2 + 1.2, 2.8, spec.z);
  return [signMesh, canopy];
}

export function buildTarazBuilding(
  spec: BuildingBlockSpec,
  textures: ProceduralTextureSet,
  castShadows: boolean
): THREE.Group {
  const group = new THREE.Group();
  group.position.set(spec.x, 0, spec.z);

  const cache = getBuildingSharedCache(textures);
  const bodyMat = getBuildingBodyMat(cache, spec, textures);
  const baseMat = cache.baseMat;
  const accentMat = getBuildingAccentMat(cache, spec.accentColor);

  const baseH = 2.6;
  const base = new THREE.Mesh(new THREE.BoxGeometry(spec.w + 0.6, baseH, spec.d + 0.6), baseMat);
  base.position.y = baseH / 2;
  base.receiveShadow = castShadows;
  group.add(base);

  const upperH = Math.max(4, spec.h - baseH);
  const upper = new THREE.Mesh(createArchitecturalBoxGeometry(spec.w, upperH, spec.d, 12), bodyMat);
  upper.position.y = baseH + upperH / 2;
  upper.castShadow = castShadows;
  upper.receiveShadow = castShadows;
  group.add(upper);

  const cornice = new THREE.Mesh(new THREE.BoxGeometry(spec.w + 0.9, 0.65, spec.d + 0.9), accentMat);
  cornice.position.y = spec.h + 0.2;
  group.add(cornice);

  if (spec.style === 'shop_row') {
    const awning = new THREE.Mesh(new THREE.BoxGeometry(spec.w * 0.84, 1.35, spec.d * 0.72), accentMat);
    awning.position.y = spec.h + 1.0;
    group.add(awning);
  } else {
    const penthouse = new THREE.Mesh(new THREE.BoxGeometry(spec.w * 0.34, 1.7, spec.d * 0.34), baseMat);
    penthouse.position.set(spec.w * 0.14, spec.h + 1.05, -spec.d * 0.12);
    group.add(penthouse);
  }

  for (const addon of createBuildingVenueAddons(spec, accentMat)) {
    addon.position.x -= spec.x;
    addon.position.z -= spec.z;
    group.add(addon);
  }

  return group;
}

/**
 * Batches all static TARAZ_BUILDINGS into merged per-material meshes so the entire city
 * renders in ~15 draw calls instead of 300+ individual building meshes.
 */
export function buildMergedTarazBuildings(
  specs: BuildingBlockSpec[],
  textures: ProceduralTextureSet,
  castShadows: boolean
): THREE.Group {
  const root = new THREE.Group();
  const cache = getBuildingSharedCache(textures);

  const baseGeos: THREE.BufferGeometry[] = [];
  const bodyBatches = new Map<THREE.MeshStandardMaterial, { cast: boolean; geos: THREE.BufferGeometry[] }>();
  const accentBatches = new Map<THREE.MeshStandardMaterial, THREE.BufferGeometry[]>();

  const pushTranslated = (
    list: THREE.BufferGeometry[],
    geo: THREE.BoxGeometry,
    x: number,
    y: number,
    z: number
  ) => {
    geo.translate(x, y, z);
    list.push(geo);
  };

  for (const spec of specs) {
    const bodyMat = getBuildingBodyMat(cache, spec, textures);
    const accentMat = getBuildingAccentMat(cache, spec.accentColor);
    const baseH = 2.6;
    const upperH = Math.max(4, spec.h - baseH);

    pushTranslated(
      baseGeos,
      new THREE.BoxGeometry(spec.w + 0.6, baseH, spec.d + 0.6),
      spec.x,
      baseH / 2,
      spec.z
    );

    let bodyBucket = bodyBatches.get(bodyMat);
    if (!bodyBucket) {
      bodyBucket = { cast: castShadows, geos: [] };
      bodyBatches.set(bodyMat, bodyBucket);
    }
    pushTranslated(
      bodyBucket.geos,
      createArchitecturalBoxGeometry(spec.w, upperH, spec.d, 12),
      spec.x,
      baseH + upperH / 2,
      spec.z
    );

    let accentBucket = accentBatches.get(accentMat);
    if (!accentBucket) {
      accentBucket = [];
      accentBatches.set(accentMat, accentBucket);
    }
    pushTranslated(
      accentBucket,
      new THREE.BoxGeometry(spec.w + 0.9, 0.65, spec.d + 0.9),
      spec.x,
      spec.h + 0.2,
      spec.z
    );

    if (spec.style === 'shop_row') {
      pushTranslated(
        accentBucket,
        new THREE.BoxGeometry(spec.w * 0.84, 1.35, spec.d * 0.72),
        spec.x,
        spec.h + 1.0,
        spec.z
      );
    } else {
      pushTranslated(
        baseGeos,
        new THREE.BoxGeometry(spec.w * 0.34, 1.7, spec.d * 0.34),
        spec.x + spec.w * 0.14,
        spec.h + 1.05,
        spec.z - spec.d * 0.12
      );
    }

    for (const addon of createBuildingVenueAddons(spec, accentMat)) {
      root.add(addon);
    }
  }

  if (baseGeos.length > 0) {
    const mergedBase = mergeGeometries(baseGeos, false);
    baseGeos.forEach((g) => g.dispose());
    if (mergedBase) {
      const m = new THREE.Mesh(mergedBase, cache.baseMat);
      m.receiveShadow = castShadows;
      root.add(m);
    }
  }

  for (const [mat, bucket] of bodyBatches) {
    const mergedBody = mergeGeometries(bucket.geos, false);
    bucket.geos.forEach((g) => g.dispose());
    if (mergedBody) {
      const m = new THREE.Mesh(mergedBody, mat);
      m.castShadow = bucket.cast;
      m.receiveShadow = bucket.cast;
      root.add(m);
    }
  }

  for (const [mat, geos] of accentBatches) {
    const mergedAccent = mergeGeometries(geos, false);
    geos.forEach((g) => g.dispose());
    if (mergedAccent) {
      root.add(new THREE.Mesh(mergedAccent, mat));
    }
  }

  return root;
}

/**
 * Kazakhstan Temir Zholy (KTZ) Astana -> Taraz Express Passenger Train
 * Locomotive + 4 coupled passenger coaches aligned along X-axis
 */
export function buildKazakhstanTrain(textures: ProceduralTextureSet, castShadows: boolean): THREE.Group {
  const train = new THREE.Group();

  const ktzBlueMat = new THREE.MeshPhysicalMaterial({
    color: 0x114d86,
    metalness: 0.45,
    roughness: 0.3,
    clearcoat: 0.7,
  });
  const coachMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.trainLiveryMap,
    roughness: 0.38,
    metalness: 0.15,
  });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.65 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xeab308, metalness: 0.5, roughness: 0.3 });
  const darkBogieMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 });

  // Locomotive (front facing -X toward Taraz West)
  const locoGroup = new THREE.Group();
  const locoBody = new THREE.Mesh(new THREE.BoxGeometry(16, 3.6, 3.3), ktzBlueMat);
  locoBody.position.y = 2.4;
  locoBody.castShadow = castShadows;
  const locoNose = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.7, 3.15), ktzBlueMat);
  locoNose.position.set(-8.6, 1.95, 0);
  const locoStripe = new THREE.Mesh(new THREE.BoxGeometry(17.5, 0.42, 3.36), goldMat);
  locoStripe.position.set(-0.4, 1.65, 0);
  const windshield = new THREE.Mesh(
    new THREE.BoxGeometry(0.4, 1.15, 2.6),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.1 })
  );
  windshield.position.set(-8.0, 3.15, 0);
  const headlamp = new THREE.Mesh(
    new THREE.BoxGeometry(0.3, 0.45, 1.5),
    new THREE.MeshStandardMaterial({ color: 0xfef9c3, emissive: 0xfef08a, emissiveIntensity: 1.8 })
  );
  headlamp.position.set(-9.75, 1.75, 0);
  const locoBogie = new THREE.Mesh(new THREE.BoxGeometry(14, 0.75, 2.5), darkBogieMat);
  locoBogie.position.y = 0.5;
  locoGroup.add(locoBody, locoNose, locoStripe, windshield, headlamp, locoBogie);
  locoGroup.position.x = -36;
  train.add(locoGroup);
  const detail = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    group = locoGroup
  ) => {
    const piece = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    piece.position.set(x, y, z);
    group.add(piece);
  };
  const glass = windshield.material;
  detail(-8.32, 3.38, 0, 0.25, 1.07, 3.03, glass);
  detail(-8.47, 3.38, 0, 0.06, 1.11, 0.1, roofMat);
  detail(-9.65, 0.77, 0, 0.52, 0.58, 3.48, darkBogieMat);
  detail(-0.13, 4.31, 0, 16.85, 0.28, 3.41, roofMat);
  detail(0.28, 4.56, 0, 10.28, 0.35, 2.38, darkBogieMat);
  for (const sign of [-1, 1]) {
    detail(-6.8, 3.34, 1.66 * sign, 1.96, 1.12, 0.05, glass);
    detail(-4.96, 2.42, 1.66 * sign, 1.26, 2.78, 0.05, roofMat);
    detail(-4.96, 3.29, 1.7 * sign, 0.87, 0.84, 0.04, glass);
    detail(0.78, 2.96, 1.68 * sign, 7.94, 1.28, 0.065, darkBogieMat);
    for (let j = 0; j < 5; j++) detail(0.78, 2.51 + j * 0.21, 1.735 * sign, 7.94, 0.07, 0.08, roofMat);
    detail(-8.96, 2.33, 1.58 * sign, 1.44, 0.14, 0.08, goldMat);
    detail(-9.85, 1.24, 1.19 * sign, 0.09, 0.26, 0.33, headlamp.material);
  }
  function wheels(group: THREE.Group) {
    const axle = new THREE.CylinderGeometry(0.47, 0.47, 3.03, 10);
    axle.rotateX(Math.PI / 2);
    for (let x of [-6.68, -5.36, 5.36, 6.68]) {
      const wheel = new THREE.Mesh(axle, darkBogieMat);
      wheel.position.set(x, 0.52, 0);
      group.add(wheel);
    }
  }
  wheels(locoGroup);

  // 4 Passenger Coaches
  for (let c = 0; c < 4; c++) {
    const coach = new THREE.Group();
    const carBody = new THREE.Mesh(new THREE.BoxGeometry(18.5, 3.4, 3.25), coachMat);
    carBody.position.y = 2.35;
    carBody.castShadow = castShadows;
    const carRoof = new THREE.Mesh(new THREE.BoxGeometry(18.6, 0.45, 3.0), roofMat);
    carRoof.position.y = 4.25;
    const bogie = new THREE.Mesh(new THREE.BoxGeometry(16.2, 0.7, 2.4), darkBogieMat);
    bogie.position.y = 0.5;
    const coupler = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.9, 1.8), darkBogieMat);
    coupler.position.set(-9.8, 2.0, 0);
    coach.add(carBody, carRoof, bogie, coupler);
    coach.position.x = -17.5 + c * 19.6;
    // The platform side of coach 02 has a sliding door, lit vestibule and folding step.
    if (c === 1) {
      const recess = new THREE.MeshBasicMaterial({ color: 0x131925 });
      const glow = new THREE.MeshBasicMaterial({ color: 0xffcc75 });
      detail(0, 2.02, -1.64, 1.52, 2.75, 0.05, recess, coach);
      detail(0, 3.38, -1.68, 1.55, 0.08, 0.08, glow, coach);
      for (const x of [-0.78, 0.78]) detail(x, 2.03, -1.69, 0.055, 2.79, 0.12, roofMat, coach);
      detail(0, 0.6, -1.8, 1.52, 0.14, 0.41, darkBogieMat, coach);
      detail(0, 0.29, -2, 1.52, 0.12, 0.34, roofMat, coach);
      const door = new THREE.Group();
      door.name = 'platform-door';
      detail(0, 2.04, -1.74, 1.48, 2.69, 0.08, ktzBlueMat, door);
      detail(0, 2.6, -1.8, 0.98, 0.94, 0.05, glass, door);
      detail(-0.54, 1.86, -1.81, 0.06, 0.45, 0.05, goldMat, door);
      coach.add(door);
      const sign = stationSign('02    АСТАНА   →   ТАРАЗ', '#ffdb7a', '#12233a', 3.48, 0.49);
      sign.position.set(-3.64, 3.63, -1.66);
      sign.rotation.y = Math.PI;
      coach.add(sign);
    }
    wheels(coach);
    train.add(coach);
  }

  return train;
}

/**
 * Street seating
 */
export function buildParkBench(castShadows: boolean): THREE.Group {
  const group = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x925427, roughness: 0.78 });
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.65 });

  const seat = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.1, 0.62), woodMat);
  seat.position.set(0, 0.46, 0);
  seat.castShadow = castShadows;
  const back = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.45, 0.09), woodMat);
  back.position.set(0, 0.75, -0.26);
  back.rotation.x = -0.14;
  const legL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.46, 0.56), ironMat);
  legL.position.set(-0.92, 0.23, 0);
  const legR = legL.clone();
  legR.position.x = 0.92;
  group.add(seat, back, legL, legR);
  return group;
}

/**
 * Instanced batch of park benches across the city (2 draw calls total).
 */
export function buildInstancedParkBenches(benches: BenchSpec[], castShadows: boolean): THREE.Group {
  const group = new THREE.Group();
  if (benches.length === 0) return group;

  const seatGeo = new THREE.BoxGeometry(2.2, 0.1, 0.62);
  seatGeo.translate(0, 0.46, 0);
  const backGeo = new THREE.BoxGeometry(2.2, 0.45, 0.09);
  backGeo.rotateX(-0.14);
  backGeo.translate(0, 0.75, -0.26);
  const woodGeo = mergeGeometries([seatGeo, backGeo], false);
  seatGeo.dispose();
  backGeo.dispose();

  const legLGeo = new THREE.BoxGeometry(0.12, 0.46, 0.56);
  legLGeo.translate(-0.92, 0.23, 0);
  const legRGeo = new THREE.BoxGeometry(0.12, 0.46, 0.56);
  legRGeo.translate(0.92, 0.23, 0);
  const ironGeo = mergeGeometries([legLGeo, legRGeo], false);
  legLGeo.dispose();
  legRGeo.dispose();

  const woodMat = new THREE.MeshStandardMaterial({ color: 0x925427, roughness: 0.78 });
  const ironMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.55,
    metalness: 0.45,
  });

  if (!woodGeo || !ironGeo) return group;

  const woodInst = new THREE.InstancedMesh(woodGeo, woodMat, benches.length);
  woodInst.castShadow = castShadows;
  woodInst.receiveShadow = castShadows;
  const ironInst = new THREE.InstancedMesh(ironGeo, ironMat, benches.length);
  ironInst.castShadow = castShadows;

  const dummy = new THREE.Object3D();
  benches.forEach((b, idx) => {
    dummy.position.set(b.x, 0, b.z);
    dummy.rotation.set(0, b.yaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    woodInst.setMatrixAt(idx, dummy.matrix);
    ironInst.setMatrixAt(idx, dummy.matrix);
  });
  woodInst.computeBoundingSphere();
  ironInst.computeBoundingSphere();
  group.add(woodInst, ironInst);
  return group;
}

/**
 * Renders all Taraz street furniture (bus shelters, kiosks, billboards, ornamental planters, and bollards)
 * as tightly batched InstancedMeshes (~11 draw calls total for the whole city).
 */
export function buildInstancedUrbanProps(props: UrbanPropSpec[], castShadows: boolean): THREE.Group {
  const group = new THREE.Group();
  if (props.length === 0) return group;

  const dummy = new THREE.Object3D();
  const applyTransforms = (inst: THREE.InstancedMesh, list: UrbanPropSpec[]) => {
    list.forEach((p, idx) => {
      dummy.position.set(p.x, 0, p.z);
      dummy.rotation.set(0, p.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      inst.setMatrixAt(idx, dummy.matrix);
    });
    inst.computeBoundingSphere();
  };

  // 1. Bus Shelters (steel frame + turquoise awning + glass panels + bench seat)
  const busStops = props.filter((p) => p.kind === 'bus_stop');
  if (busStops.length > 0) {
    const p1 = new THREE.BoxGeometry(0.14, 2.55, 0.14);
    p1.translate(-1.7, 1.275, -0.78);
    const p2 = new THREE.BoxGeometry(0.14, 2.55, 0.14);
    p2.translate(1.7, 1.275, -0.78);
    const p3 = new THREE.BoxGeometry(0.12, 2.45, 0.12);
    p3.translate(-1.7, 1.225, 0.72);
    const p4 = new THREE.BoxGeometry(0.12, 2.45, 0.12);
    p4.translate(1.7, 1.225, 0.72);
    const roofRim = new THREE.BoxGeometry(3.85, 0.14, 1.95);
    roofRim.translate(0, 2.56, 0);
    const frameGeo = mergeGeometries([p1, p2, p3, p4, roofRim], false);
    [p1, p2, p3, p4, roofRim].forEach((g) => g.dispose());

    const canopyGeo = new THREE.BoxGeometry(3.95, 0.16, 2.05);
    canopyGeo.translate(0, 2.68, 0);

    const backGlass = new THREE.BoxGeometry(3.25, 2.05, 0.06);
    backGlass.translate(0, 1.32, -0.78);
    const sideGlass = new THREE.BoxGeometry(0.06, 2.05, 1.35);
    sideGlass.translate(-1.7, 1.32, -0.05);
    const glassGeo = mergeGeometries([backGlass, sideGlass], false);
    backGlass.dispose();
    sideGlass.dispose();

    const benchPlankGeo = new THREE.BoxGeometry(2.6, 0.1, 0.48);
    benchPlankGeo.translate(0.15, 0.48, -0.45);

    const frameMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.6, roughness: 0.35 });
    const canopyMat = new THREE.MeshStandardMaterial({ color: 0x0e7490, roughness: 0.42, metalness: 0.25 });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xbae6fd,
      roughness: 0.08,
      metalness: 0.1,
      transparent: true,
      opacity: 0.46,
    });
    const benchWoodMat = new THREE.MeshStandardMaterial({ color: 0x925427, roughness: 0.75 });

    if (frameGeo && glassGeo) {
      const iFrame = new THREE.InstancedMesh(frameGeo, frameMat, busStops.length);
      iFrame.castShadow = castShadows;
      const iCanopy = new THREE.InstancedMesh(canopyGeo, canopyMat, busStops.length);
      iCanopy.castShadow = castShadows;
      const iGlass = new THREE.InstancedMesh(glassGeo, glassMat, busStops.length);
      const iBench = new THREE.InstancedMesh(benchPlankGeo, benchWoodMat, busStops.length);
      applyTransforms(iFrame, busStops);
      applyTransforms(iCanopy, busStops);
      applyTransforms(iGlass, busStops);
      applyTransforms(iBench, busStops);
      group.add(iFrame, iCanopy, iGlass, iBench);
    }
  }

  // 2. Street Kiosks & Market Stalls (sandstone body + terracotta pitched awning + dark display glass)
  const kiosks = props.filter((p) => p.kind === 'kiosk');
  if (kiosks.length > 0) {
    const kBase = new THREE.BoxGeometry(3.2, 0.24, 2.4);
    kBase.translate(0, 0.12, 0);
    const kWalls = new THREE.BoxGeometry(3.0, 2.35, 2.2);
    kWalls.translate(0, 1.4, 0);
    const kBodyGeo = mergeGeometries([kBase, kWalls], false);
    kBase.dispose();
    kWalls.dispose();

    const kRoofGeo = new THREE.BoxGeometry(3.55, 0.38, 2.75);
    kRoofGeo.translate(0, 2.72, 0.08);
    const kGlassGeo = new THREE.BoxGeometry(2.3, 1.05, 0.1);
    kGlassGeo.translate(0, 1.55, 1.11);

    const kBodyMat = new THREE.MeshStandardMaterial({ color: 0xe7dec8, roughness: 0.8 });
    const kRoofMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.52 });
    const kGlassMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.16, metalness: 0.55 });

    if (kBodyGeo) {
      const iBody = new THREE.InstancedMesh(kBodyGeo, kBodyMat, kiosks.length);
      iBody.castShadow = castShadows;
      iBody.receiveShadow = castShadows;
      const iRoof = new THREE.InstancedMesh(kRoofGeo, kRoofMat, kiosks.length);
      iRoof.castShadow = castShadows;
      const iWin = new THREE.InstancedMesh(kGlassGeo, kGlassMat, kiosks.length);
      applyTransforms(iBody, kiosks);
      applyTransforms(iRoof, kiosks);
      applyTransforms(iWin, kiosks);
      group.add(iBody, iRoof, iWin);
    }
  }

  // 3. Roadside City Billboards (twin steel stanchions + glowing Silk Road poster)
  const billboards = props.filter((p) => p.kind === 'billboard');
  if (billboards.length > 0) {
    const leg1 = new THREE.CylinderGeometry(0.18, 0.22, 4.2, 8);
    leg1.translate(-1.6, 2.1, 0);
    const leg2 = new THREE.CylinderGeometry(0.18, 0.22, 4.2, 8);
    leg2.translate(1.6, 2.1, 0);
    const backing = new THREE.BoxGeometry(5.6, 2.6, 0.24);
    backing.translate(0, 5.2, 0);
    const bSteelGeo = mergeGeometries([leg1, leg2, backing], false);
    leg1.dispose();
    leg2.dispose();
    backing.dispose();

    const posterTex =
      typeof document !== 'undefined'
        ? createVenueSignTexture('TARAZ 2000', 'SILK ROAD · TARAZ', '#0f172a', '#f59e0b')
        : null;
    const bPanelGeo = new THREE.BoxGeometry(5.2, 2.25, 0.3);
    bPanelGeo.translate(0, 5.2, 0);
    const bSteelMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.65, roughness: 0.4 });
    const bPanelMat = new THREE.MeshStandardMaterial({
      color: posterTex ? 0xffffff : 0x0f172a,
      ...(posterTex ? { map: posterTex, emissiveMap: posterTex } : {}),
      emissive: posterTex ? 0xffffff : 0xf59e0b,
      emissiveIntensity: 0.28,
      roughness: 0.35,
    });

    if (bSteelGeo) {
      const iSteel = new THREE.InstancedMesh(bSteelGeo, bSteelMat, billboards.length);
      iSteel.castShadow = castShadows;
      const iPanel = new THREE.InstancedMesh(bPanelGeo, bPanelMat, billboards.length);
      applyTransforms(iSteel, billboards);
      applyTransforms(iPanel, billboards);
      group.add(iSteel, iPanel);
    }
  }

  // 4. Ornamental Street Planters (stone curb trough + lush hedge crown)
  const planters = props.filter((p) => p.kind === 'planter');
  if (planters.length > 0) {
    const curbGeo = new THREE.BoxGeometry(2.6, 0.62, 1.25);
    curbGeo.translate(0, 0.31, 0);
    const hedge1 = new THREE.IcosahedronGeometry(0.62, 1);
    hedge1.translate(-0.65, 0.82, 0);
    const hedge2 = new THREE.IcosahedronGeometry(0.7, 1);
    hedge2.translate(0, 0.88, 0);
    const hedge3 = new THREE.IcosahedronGeometry(0.62, 1);
    hedge3.translate(0.65, 0.82, 0);
    const hedgeGeo = mergeGeometries([hedge1, hedge2, hedge3], false);
    hedge1.dispose();
    hedge2.dispose();
    hedge3.dispose();

    const curbMat = new THREE.MeshStandardMaterial({ color: 0xc2b7a3, roughness: 0.88 });
    const hedgeMat = new THREE.MeshStandardMaterial({
      color: 0x2f6f39,
      roughness: 0.85,
      flatShading: true,
    });

    if (hedgeGeo) {
      const iCurb = new THREE.InstancedMesh(curbGeo, curbMat, planters.length);
      iCurb.castShadow = castShadows;
      iCurb.receiveShadow = castShadows;
      const iHedge = new THREE.InstancedMesh(hedgeGeo, hedgeMat, planters.length);
      iHedge.castShadow = castShadows;
      applyTransforms(iCurb, planters);
      applyTransforms(iHedge, planters);
      group.add(iCurb, iHedge);
    }
  }

  // 5. Sidewalk Bollards (dark steel shaft + reflective amber band)
  const bollards = props.filter((p) => p.kind === 'bollard');
  if (bollards.length > 0) {
    const postGeo = new THREE.CylinderGeometry(0.11, 0.13, 0.92, 8);
    postGeo.translate(0, 0.46, 0);
    const bandGeo = new THREE.CylinderGeometry(0.125, 0.125, 0.14, 8);
    bandGeo.translate(0, 0.72, 0);

    const postMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, metalness: 0.65, roughness: 0.35 });
    const bandMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 0.35,
      roughness: 0.35,
    });
    const iPost = new THREE.InstancedMesh(postGeo, postMat, bollards.length);
    iPost.castShadow = castShadows;
    const iBand = new THREE.InstancedMesh(bandGeo, bandMat, bollards.length);
    applyTransforms(iPost, bollards);
    applyTransforms(iBand, bollards);
    group.add(iPost, iBand);
  }

  return group;
}

/**
 * Taraz IT Litsei-Internat (modeled after user's 2GIS reference photos):
 * Dark navy lower floor, crisp white upper floor, royal-blue vertical pilasters & pitched metal roof,
 * central blue tower with "IT LITSEI-INTERNAT" sign, white portico with gold KZ emblem, ramp & flag.
 */
export function buildPayNSprayBay(castShadows: boolean): THREE.Group {
  const group = new THREE.Group();

  const padMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.75,
  });
  const stripeMat = new THREE.MeshStandardMaterial({
    color: 0x14b8a6,
    emissive: 0x0d9488,
    emissiveIntensity: 0.75,
    roughness: 0.35,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xd97706,
    emissiveIntensity: 0.45,
    roughness: 0.35,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    metalness: 0.65,
    roughness: 0.35,
  });

  // Ground service pad
  const pad = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.08, 9.2), padMat);
  pad.position.y = 0.04;
  pad.receiveShadow = castShadows;
  group.add(pad);

  // Glowing perimeter strips
  for (const sx of [-4.2, 4.2]) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.1, 8.6), stripeMat);
    strip.position.set(sx, 0.06, 0);
    group.add(strip);
  }
  for (const sz of [-4.2, 4.2]) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.1, 0.35), goldMat);
    strip.position.set(0, 0.06, sz);
    group.add(strip);
  }

  // Open Drive-Through Service Arch Columns + Canopy
  for (const px of [-4.2, 4.2]) {
    for (const pz of [-3.4, 3.4]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.55, 4.4, 0.55), steelMat);
      col.position.set(px, 2.2, pz);
      col.castShadow = castShadows;
      group.add(col);
    }
  }

  const roof = new THREE.Mesh(new THREE.BoxGeometry(9.4, 0.55, 8.0), steelMat);
  roof.position.set(0, 4.6, 0);
  roof.castShadow = castShadows;
  group.add(roof);

  // Neon Tulpar Garage fascia sign boards (front & back)
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = '#14b8a6';
  ctx.lineWidth = 8;
  ctx.strokeRect(6, 6, 500, 116);
  ctx.fillStyle = '#2dd4bf';
  ctx.font = 'bold 42px "Space Grotesk", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('TARAZ TULPAR GARAGE', 256, 58);
  ctx.fillStyle = '#fbbf24';
  ctx.font = 'bold 24px "Space Grotesk", sans-serif';
  ctx.fillText('REPAIR · RESPRAY · NITRO · CLEAR WANTED', 256, 98);
  const signTex = paintTexture(canvas);
  signTex.colorSpace = THREE.SRGBColorSpace;
  const signMat = new THREE.MeshStandardMaterial({
    map: signTex,
    emissive: 0xffffff,
    emissiveMap: signTex,
    emissiveIntensity: 0.45,
    roughness: 0.3,
  });

  const signFront = new THREE.Mesh(new THREE.BoxGeometry(8.4, 1.35, 0.16), signMat);
  signFront.position.set(0, 4.9, 4.08);
  const signBack = signFront.clone();
  signBack.position.z = -4.08;
  signBack.rotation.y = Math.PI;
  group.add(signFront, signBack);

  return group;
}

export function buildStuntRampMesh(ramp: StuntRampDef, castShadows: boolean): THREE.Group {
  const group = new THREE.Group();
  const shape = new THREE.Shape();
  const halfL = ramp.length * 0.5;
  shape.moveTo(-halfL, 0);
  shape.lineTo(halfL, 0);
  shape.lineTo(halfL, ramp.height);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: ramp.width,
    bevelEnabled: false,
  });
  // Extrude is along +Z, profile in XY -> rotate so length runs along +Z and width along X
  geo.rotateY(-Math.PI / 2);
  geo.translate(ramp.width * 0.5, 0, 0);

  const deckMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.72,
    metalness: 0.25,
  });
  const wedge = new THREE.Mesh(geo, deckMat);
  wedge.castShadow = castShadows;
  wedge.receiveShadow = castShadows;
  group.add(wedge);

  // High-visibility amber safety rails & launch edge strip
  const railMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xd97706,
    emissiveIntensity: 0.45,
    roughness: 0.35,
  });
  const slopeLen = Math.hypot(ramp.length, ramp.height);
  const slopeAngle = Math.atan2(ramp.height, ramp.length);
  for (const sx of [-ramp.width * 0.46, ramp.width * 0.46]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.18, slopeLen), railMat);
    rail.position.set(sx, ramp.height * 0.5 + 0.08, 0);
    rail.rotation.x = -slopeAngle;
    group.add(rail);
  }
  const lip = new THREE.Mesh(
    new THREE.BoxGeometry(ramp.width, 0.18, 0.45),
    new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x06b6d4,
      emissiveIntensity: 0.85,
    })
  );
  lip.position.set(0, ramp.height - 0.05, halfL - 0.2);
  group.add(lip);

  group.position.set(ramp.x, 0, ramp.z);
  group.rotation.y = ramp.yaw;
  return group;
}

export function buildSilkTokenMesh(): THREE.Group {
  const group = new THREE.Group();
  const coinMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.75,
    metalness: 0.85,
    roughness: 0.18,
  });
  const coinGeo = new THREE.CylinderGeometry(0.95, 0.95, 0.22, 20);
  coinGeo.rotateX(Math.PI / 2);
  const coin = new THREE.Mesh(coinGeo, coinMat);
  coin.position.y = 1.6;

  const coreMat = new THREE.MeshStandardMaterial({
    color: 0x22d3ee,
    emissive: 0x06b6d4,
    emissiveIntensity: 1.0,
    roughness: 0.2,
  });
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.36, 0), coreMat);
  core.position.y = 1.6;

  const halo = new THREE.Mesh(
    new THREE.RingGeometry(1.15, 1.4, 24),
    new THREE.MeshBasicMaterial({
      color: 0xfde047,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.72,
    })
  );
  halo.rotation.x = -Math.PI / 2;
  halo.position.y = 0.08;

  group.add(coin, core, halo);
  return group;
}

export function buildCityPickupMesh(kind: CityPickupKind): THREE.Group {
  const group = new THREE.Group();
  const hex = kind === 'bribe' ? 0xf59e0b : kind === 'armor' ? 0x38bdf8 : 0x22c55e;

  const halo = new THREE.Mesh(
    new THREE.RingGeometry(1.05, 1.32, 22),
    new THREE.MeshBasicMaterial({
      color: hex,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.72,
    })
  );
  halo.rotation.x = -Math.PI / 2;
  halo.position.y = 0.08;
  group.add(halo);

  const mat = new THREE.MeshStandardMaterial({
    color: hex,
    emissive: hex,
    emissiveIntensity: 0.72,
    metalness: 0.45,
    roughness: 0.25,
  });

  const icon = new THREE.Group();
  icon.position.y = 1.45;

  if (kind === 'bribe') {
    // Silk Road 5-point Star Police Bribe silhouette
    const starShape = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? 0.92 : 0.42;
      const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
      if (i === 0) starShape.moveTo(Math.cos(a) * r, -Math.sin(a) * r);
      else starShape.lineTo(Math.cos(a) * r, -Math.sin(a) * r);
    }
    starShape.closePath();
    const starGeo = new THREE.ExtrudeGeometry(starShape, { depth: 0.24, bevelEnabled: false });
    starGeo.center();
    icon.add(new THREE.Mesh(starGeo, mat));
  } else if (kind === 'armor') {
    // Kevlar Body Armor Vest / Shield icon
    const plate = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.25, 0.34), mat);
    const chest = new THREE.Mesh(
      new THREE.BoxGeometry(0.75, 0.45, 0.4),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.35 })
    );
    chest.position.y = 0.12;
    icon.add(plate, chest);
  } else {
    // Silk Road Floating Health Cross
    const vBar = new THREE.Mesh(new THREE.BoxGeometry(0.38, 1.18, 0.32), mat);
    const hBar = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.38, 0.32), mat);
    const backing = new THREE.Mesh(
      new THREE.BoxGeometry(1.36, 1.36, 0.16),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 })
    );
    icon.add(backing, vBar, hBar);
  }

  group.add(icon);
  return group;
}

export function buildSafehouseMarker(): THREE.Group {
  const group = new THREE.Group();
  const greenMat = new THREE.MeshStandardMaterial({
    color: 0x22c55e,
    emissive: 0x16a34a,
    emissiveIntensity: 0.85,
    metalness: 0.3,
    roughness: 0.25,
  });
  const halo = new THREE.Mesh(
    new THREE.RingGeometry(1.4, 1.75, 24),
    new THREE.MeshBasicMaterial({
      color: 0x4ade80,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.78,
    })
  );
  halo.rotation.x = -Math.PI / 2;
  halo.position.y = 0.08;

  // Classic rotating Floppy Disk / House icon
  const icon = new THREE.Group();
  icon.position.y = 1.65;
  const disk = new THREE.Mesh(new THREE.BoxGeometry(1.25, 1.3, 0.24), greenMat);
  const shutter = new THREE.Mesh(
    new THREE.BoxGeometry(0.68, 0.42, 0.28),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.7, roughness: 0.2 })
  );
  shutter.position.y = 0.34;
  icon.add(disk, shutter);
  group.add(halo, icon);
  return group;
}

export function buildStreetRaceMarker(): THREE.Group {
  const group = new THREE.Group();
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(2.8, 3.5, 28),
    new THREE.MeshBasicMaterial({
      color: 0xf43f5e,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
    })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.08;

  const poleMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, metalness: 0.5 });
  for (const sx of [-3.4, 3.4]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 4.6, 8), poleMat);
    pole.position.set(sx, 2.3, 0);
    group.add(pole);
  }
  const banner = new THREE.Mesh(
    new THREE.BoxGeometry(7.2, 1.05, 0.28),
    new THREE.MeshStandardMaterial({
      color: 0xf43f5e,
      emissive: 0xe11d48,
      emissiveIntensity: 0.55,
    })
  );
  banner.position.set(0, 4.2, 0);
  group.add(ring, banner);
  return group;
}
