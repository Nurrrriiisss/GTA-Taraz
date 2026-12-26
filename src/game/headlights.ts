import * as T from 'three';
import type { WorldSimState } from './vehiclePhysics';
import { getPlayerVehicle } from './vehiclePhysics';
import { vehicleSpec } from './response';
import { airUniforms } from './render/atmosphere';

// Two overlapping beams painted once. One instanced draw lights the road for every
// moving car. Only the player's car also carries a real lamp for walls and people.
function beamTexture() {
  const w = 64,
    h = 128,
    data = new Uint8Array(w * h * 4);
  for (let j = 0; j < h; j++) {
    const far = (j + 0.5) / h;
    // Two cones leave the bumper, widen and melt into one pool of light.
    const spread = 0.07 + 0.42 * far,
      centre = 0.17 + 0.1 * far;
    const reach = Math.min(1, far / 0.05) * (1 - far) ** 0.95;
    for (let i = 0; i < w; i++) {
      const side = ((i + 0.5) / w) * 2 - 1;
      const edge = Math.min(1, (1 - Math.abs(side)) / 0.25);
      const glow =
        Math.exp(-(((side - centre) / spread) ** 2)) + Math.exp(-(((side + centre) / spread) ** 2));
      const k = Math.min(1, glow * 0.8) * reach * edge;
      data.set([255 * k, 232 * k, 186 * k, 255], (j * w + i) * 4);
    }
  }
  const map = new T.DataTexture(data, w, h);
  map.magFilter = map.minFilter = T.LinearFilter;
  map.colorSpace = T.SRGBColorSpace;
  map.needsUpdate = true;
  return map;
}

const LIMIT = 40;
export function headlightPool(realLamp: boolean) {
  // Row zero of the texture sits at the bumper and the last row far ahead, along +Z.
  const plane = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).rotateY(Math.PI).translate(0, 0, 0.5);
  const material = new T.MeshBasicMaterial({
    // Light adds up in linear space here, so a little goes a long way.
    color: new T.Color(0.42, 0.36, 0.26),
    map: beamTexture(),
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    fog: false,
    polygonOffset: true,
    polygonOffsetFactor: -12,
    polygonOffsetUnits: -12,
  });
  const root = new T.InstancedMesh(plane, material, LIMIT);
  root.frustumCulled = false;
  root.instanceMatrix.setUsage(T.DynamicDrawUsage);
  root.renderOrder = 5;
  const spot = realLamp ? new T.SpotLight(0xffecc8, 0, 46, 0.46, 0.75, 1.25) : null;
  const item = new T.Object3D();
  return {
    root,
    spot,
    update(sim: WorldSimState, camera: T.Vector3, night: number) {
      const on = sim.phase === 'playing' && night > 0.04;
      let n = 0;
      if (on) {
        material.opacity = Math.min(1, night) * 0.8;
        for (const v of sim.vehicles) {
          if (n === LIMIT) break;
          if (v.hp <= 0 || v.y > 0.6 || (v.aiRole === 'none' && !v.occupiedByPlayer)) continue;
          if ((v.x - camera.x) ** 2 + (v.z - camera.z) ** 2 > 190 ** 2) continue;
          const spec = vehicleSpec(v),
            nose = spec.length / 2 - 0.2;
          item.position.set(v.x + Math.sin(v.yaw) * nose, 0.09 + v.y, v.z + Math.cos(v.yaw) * nose);
          item.rotation.y = v.yaw;
          item.scale.set(spec.width * 3.6, 1, 27);
          item.updateMatrix();
          root.setMatrixAt(n++, item.matrix);
        }
      }
      root.count = n;
      root.visible = n > 0;
      if (n) root.instanceMatrix.needsUpdate = true;
      const car = on ? getPlayerVehicle(sim) : null;
      // The same lamps draw a beam where there is fog or dust in the air. The film has its own.
      const beam = airUniforms.uBeam.value;
      if (sim.phase !== 'intro') beam.w = 0;
      if (car) {
        const ahead = vehicleSpec(car).length / 2,
          s = Math.sin(car.yaw),
          c = Math.cos(car.yaw);
        beam.set(car.x + s * ahead, 0.75 + car.y, car.z + c * ahead, 55);
        airUniforms.uBeamDir.value.set(s, -0.03, c, 0.94);
        airUniforms.uBeamColor.value.setRGB(7 * night, 6.2 * night, 4.8 * night);
      }
      if (!spot) return;
      // Keep the lamp in the scene at zero power: adding one mid-game recompiles every shader.
      spot.intensity = car ? 46 * night : 0;
      if (!car) return;
      const fx = Math.sin(car.yaw),
        fz = Math.cos(car.yaw),
        nose = vehicleSpec(car).length / 2;
      spot.position.set(car.x + fx * nose, 0.95 + car.y, car.z + fz * nose);
      spot.target.position.set(car.x + fx * (nose + 16), 0.35 + car.y, car.z + fz * (nose + 16));
      spot.target.updateMatrixWorld();
    },
  };
}
