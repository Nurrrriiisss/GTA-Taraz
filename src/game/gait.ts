import type { CharacterVisualRig } from './people';

// Poses of the jointed figures, shared by the game and the film.

/** Walk, run, stand or cheer. `walkCycle` grows with the way travelled, one step per half turn. */
export function gait(
  rig: CharacterVisualRig,
  walkCycle: number,
  isMoving: boolean,
  isSprinting: boolean,
  isCelebrating: boolean,
  elapsed: number
) {
  rig.leftLeg.position.y = 0.84;
  rig.rightLeg.position.y = 0.84;
  rig.leftLeg.rotation.z = 0;
  rig.rightLeg.rotation.z = 0;

  if (isCelebrating) {
    // Enthusiastic friend welcome animation: joyful bounce hop + raised dual-arm wave + elbow flex
    const hop = Math.abs(Math.sin(elapsed * 8.5)) * 0.16;
    const wave = Math.sin(elapsed * 14) * 0.34;
    rig.root.position.y = hop;
    rig.shadowDisc.position.y = 0.02 - hop;
    rig.upperBody.position.y = 0;
    rig.upperBody.rotation.set(0.04, Math.sin(elapsed * 5.2) * 0.1, 0);
    rig.leftLeg.rotation.x = -0.14;
    rig.rightLeg.rotation.x = -0.14;
    rig.leftShin.rotation.x = 0.24;
    rig.rightShin.rotation.x = 0.24;
    rig.leftArm.rotation.x = -2.32;
    rig.leftArm.rotation.z = -0.32 - wave;
    rig.leftForearm.rotation.x = -0.62 + wave * 0.8;
    rig.rightArm.rotation.x = -2.32;
    rig.rightArm.rotation.z = 0.32 + wave;
    rig.rightForearm.rotation.x = -0.62 - wave * 0.8;
    return;
  }

  rig.shadowDisc.position.y = 0.02;

  if (isMoving) {
    const legAmp = isSprinting ? 0.88 : 0.56;
    const armAmp = isSprinting ? 0.98 : 0.62;
    const legSwing = Math.sin(walkCycle) * legAmp;
    const bounce = Math.abs(Math.cos(walkCycle)) * (isSprinting ? 0.095 : 0.045);

    rig.upperBody.position.y = bounce;
    rig.upperBody.rotation.set(
      isSprinting ? 0.22 : 0.06,
      Math.sin(walkCycle) * (isSprinting ? 0.13 : 0.06),
      0
    );

    rig.leftLeg.rotation.x = legSwing;
    rig.rightLeg.rotation.x = -legSwing;
    // Knees only bend naturally backward (positive rotation.x)
    rig.leftShin.rotation.x = Math.max(
      0.08,
      (isSprinting ? 0.92 : 0.48) * Math.max(0, Math.sin(walkCycle + 0.55))
    );
    rig.rightShin.rotation.x = Math.max(
      0.08,
      (isSprinting ? 0.92 : 0.48) * Math.max(0, -Math.sin(walkCycle + 0.55))
    );

    rig.leftArm.rotation.x = -Math.sin(walkCycle) * armAmp;
    rig.rightArm.rotation.x = Math.sin(walkCycle) * armAmp;
    rig.leftArm.rotation.z = -0.06;
    rig.rightArm.rotation.z = 0.06;

    // Elbows fold naturally forward (negative rotation.x)
    const elbowBase = isSprinting ? -1.12 : -0.34;
    rig.leftForearm.rotation.x =
      elbowBase - Math.max(0, -Math.sin(walkCycle)) * (isSprinting ? 0.35 : 0.22);
    rig.rightForearm.rotation.x =
      elbowBase - Math.max(0, Math.sin(walkCycle)) * (isSprinting ? 0.35 : 0.22);
  } else {
    // Relaxed breathing idle stance
    rig.upperBody.position.y = Math.sin(elapsed * 2.2) * 0.012;
    rig.upperBody.rotation.set(0, 0, 0);
    rig.leftLeg.rotation.x = 0;
    rig.rightLeg.rotation.x = 0;
    rig.leftShin.rotation.x = 0;
    rig.rightShin.rotation.x = 0;
    rig.leftArm.rotation.x = 0;
    rig.rightArm.rotation.x = 0;
    rig.leftArm.rotation.z = -0.05;
    rig.rightArm.rotation.z = 0.05;
    rig.leftForearm.rotation.x = -0.14;
    rig.rightForearm.rotation.x = -0.14;
  }
}
/** On a seat whose top is `seat` metres above the feet of the figure. Hands rest on the knees. */
export function sit(rig: CharacterVisualRig, seat: number, lean = 0) {
  rig.shadowDisc.visible = false;
  rig.upperBody.position.set(0, seat - 0.8, 0);
  rig.upperBody.rotation.set(lean, 0, 0);
  for (const [leg, shin] of [
    [rig.leftLeg, rig.leftShin],
    [rig.rightLeg, rig.rightShin],
  ]) {
    leg.position.y = seat + 0.04;
    leg.rotation.x = -Math.PI * 0.48;
    shin.rotation.x = Math.PI * 0.46;
  }
  for (const [arm, fore, side] of [
    [rig.leftArm, rig.leftForearm, -1],
    [rig.rightArm, rig.rightForearm, 1],
  ] as const) {
    arm.rotation.set(-0.5, 0, side * 0.08);
    fore.rotation.set(-0.75, 0, -side * 0.12);
  }
}
