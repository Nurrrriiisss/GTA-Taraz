import { fright } from './combat';
import { collisionIndex } from './spatial';
import {
  getTalasRiverCenterX,
  isPointInTalasRiver,
  TALAS_RIVER_HALF_WIDTH,
  TARAZ_VENUES,
  WORLD_PLAY_BOUNDS,
} from './tarazMapData';
import type { AABB, ActiveNpcDialogue, NpcState, PlayerFootState } from './types';

function normalizeAngle(a: number): number {
  let out = a;
  while (out > Math.PI) out -= Math.PI * 2;
  while (out < -Math.PI) out += Math.PI * 2;
  return out;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function pushOutOfAABB(
  x: number,
  z: number,
  vx: number,
  vz: number,
  radius: number,
  box: AABB,
  applyBounce: boolean
): { x: number; z: number; vx: number; vz: number } {
  const yaw = box.yaw ?? 0;
  const cx = (box.minX + box.maxX) * 0.5;
  const cz = (box.minZ + box.maxZ) * 0.5;
  const hx = (box.maxX - box.minX) * 0.5;
  const hz = (box.maxZ - box.minZ) * 0.5;

  const cos = yaw !== 0 ? Math.cos(yaw) : 1;
  const sin = yaw !== 0 ? Math.sin(yaw) : 0;

  const dx = x - cx;
  const dz = z - cz;
  const lx = yaw !== 0 ? dx * cos - dz * sin : dx;
  const lz = yaw !== 0 ? dx * sin + dz * cos : dz;

  const clx = clamp(lx, -hx, hx);
  const clz = clamp(lz, -hz, hz);
  const ox = lx - clx;
  const oz = lz - clz;
  const dSq = ox * ox + oz * oz;

  if (dSq >= radius * radius || dSq <= 1e-8) {
    return { x, z, vx, vz };
  }

  const d = Math.sqrt(dSq);
  const lnx = ox / d;
  const lnz = oz / d;
  const push = radius - d;

  const nx = yaw !== 0 ? lnx * cos + lnz * sin : lnx;
  const nz = yaw !== 0 ? -lnx * sin + lnz * cos : lnz;

  const nextX = x + nx * push;
  const nextZ = z + nz * push;
  let nextVx = vx;
  let nextVz = vz;

  if (applyBounce) {
    const vn = vx * nx + vz * nz;
    if (vn < 0) {
      nextVx -= 1.35 * vn * nx;
      nextVz -= 1.35 * vn * nz;
    }
  }

  return { x: nextX, z: nextZ, vx: nextVx, vz: nextVz };
}

export function createInitialNpcs(): NpcState[] {
  const rawNpcs: Array<
    Omit<
      NpcState,
      | 'y'
      | 'vx'
      | 'vy'
      | 'vz'
      | 'rotX'
      | 'rotZ'
      | 'knockdownTimer'
      | 'hp'
      | 'maxHp'
      | 'isDead'
      | 'deathTimer'
      | 'recruited'
      | 'inPlayerVehicle'
    >
  > = [
    {
      id: 'npc_bekzat',
      name: 'Bekzat',
      role: 'friend',
      roleLabel: 'University friend',
      appearance: 'bekzat',
      x: -34,
      z: 501,
      yaw: 0,
      walkCycle: 0,
      speed: 2.3,
      waypoints: [
        { x: -39, z: 502 },
        { x: -29, z: 499 },
      ],
      waypointIdx: 0,
      pauseTimer: 0,
      greetPauseTimer: 0,
      speakCooldown: 0,
      lineIndex: 0,
      lines: [
        'Salem, Nurislam! Welcome home. How was the train?',
        'Let’s go for a drive along the river.',
        'We can grab something to eat on the way.',
      ],
    },
    {
      id: 'npc_dimash',
      name: 'Dimash',
      role: 'friend',
      roleLabel: 'QAIRU · Astana Express',
      appearance: 'dimash',
      x: -18,
      z: 513,
      yaw: -Math.PI / 2,
      walkCycle: 0.7,
      speed: 2.35,
      waypoints: [
        { x: -24, z: 516 },
        { x: -12, z: 510 },
      ],
      waypointIdx: 0,
      pauseTimer: 0,
      greetPauseTimer: 0,
      speakCooldown: 0,
      lineIndex: 0,
      lines: [
        'We made it, Nurislam! That was a long ride from Astana.',
        'There’s Bekzat. Should we invite him along?',
        'Two thousand years of Silk Road history right along Tole Bi Avenue, bro!',
      ],
    },
    {
      id: 'npc_damir',
      name: 'Damir',
      role: 'friend',
      roleLabel: 'Friend · Taraz Welcome',
      appearance: 'damir',
      x: -8,
      z: 508,
      yaw: -Math.PI * 0.75,
      walkCycle: 0.3,
      speed: 2.2,
      waypoints: [
        { x: -13, z: 510 },
        { x: -4, z: 506 },
      ],
      waypointIdx: 0,
      pauseTimer: 0,
      greetPauseTimer: 0,
      speakCooldown: 0,
      lineIndex: 0,
      lines: [
        'Welcome back! Did you sleep on the train?',
        'Bekzat is waiting down the road.',
        'Let’s take a walk together.',
      ],
    },

    // === TARAZ WALKING CITIZENS ===
    {
      id: 'npc_vokzal_traveler',
      name: 'Aigerim',
      role: 'citizen',
      roleLabel: 'Taraz Traveler · Southside',
      appearance: 'citizen_teal',
      x: 10,
      z: 493,
      yaw: Math.PI / 2,
      walkCycle: 0.3,
      speed: 2.0,
      waypoints: [
        { x: 5, z: 495 },
        { x: 15, z: 491 },
      ],
      waypointIdx: 1,
      pauseTimer: 0,
      greetPauseTimer: 0,
      speakCooldown: 0,
      lineIndex: 0,
      lines: [
        'You can hear the train from here.',
        'Watch for the cobalt city taxis cruising Baluan Sholak Avenue.',
      ],
    },
    {
      id: 'npc_gym_trainer',
      name: 'Temirlan',
      role: 'citizen',
      roleLabel: 'Coach · Gym',
      appearance: 'citizen_navy',
      x: -188,
      z: -845,
      yaw: Math.PI,
      walkCycle: 0.6,
      speed: 2.0,
      waypoints: [
        { x: -188, z: -854 },
        { x: -188, z: -836 },
      ],
      waypointIdx: 1,
      pauseTimer: 0,
      greetPauseTimer: 0,
      speakCooldown: 0,
      lineIndex: 0,
      lines: [
        'Hey athlete! Drop by the gym right here off Abai Avenue to recharge your stamina.',
        'Jump with [Space] or train inside with [E] before exploring the city!',
      ],
    },
    {
      id: 'npc_bazaar_merchant',
      name: 'Bakhyt',
      role: 'citizen',
      roleLabel: 'Merchant · Market',
      appearance: 'citizen_amber',
      x: 664,
      z: -945,
      yaw: Math.PI / 2,
      walkCycle: 1.5,
      speed: 2.0,
      waypoints: [
        { x: 664, z: -959 },
        { x: 664, z: -931 },
      ],
      waypointIdx: 1,
      pauseTimer: 0,
      greetPauseTimer: 0,
      speakCooldown: 0,
      lineIndex: 0,
      lines: [
        'Assalaumagaleikum! Fresh samsa, sweet Taraz apples, and hot tandyr nan!',
        'Tashkent and Baizak Batyr get busy after work. Drive carefully!',
      ],
    },
    {
      id: 'npc_bazaar_shopper',
      name: 'Nurlan',
      role: 'citizen',
      roleLabel: 'Resident · Bazaar Quarter',
      appearance: 'citizen_navy',
      x: 669,
      z: -950,
      yaw: Math.PI / 2,
      walkCycle: 0.8,
      speed: 2.1,
      waypoints: [
        { x: 669, z: -961 },
        { x: 669, z: -939 },
      ],
      waypointIdx: 1,
      pauseTimer: 0,
      greetPauseTimer: 0,
      speakCooldown: 0,
      lineIndex: 0,
      lines: [
        'Try the kurt and dried apricots when you get a chance.',
        'Need quick cash? Check the courier runs on Mission Dispatch!',
      ],
    },
    {
      id: 'npc_talas_walker',
      name: 'Arman',
      role: 'citizen',
      roleLabel: 'Local · Mamyr Park & Talas',
      appearance: 'citizen_slate',
      x: 1115,
      z: -615,
      yaw: 0,
      walkCycle: 0.9,
      speed: 1.9,
      waypoints: [
        { x: 1115, z: -633 },
        { x: 1115, z: -597 },
      ],
      waypointIdx: 1,
      pauseTimer: 0,
      greetPauseTimer: 0,
      speakCooldown: 0,
      lineIndex: 0,
      lines: [
        'Listen to the Talas River breeze blowing past Mamyr Park.',
        'Take the bridge to cross the river.',
      ],
    },
  ];

  return rawNpcs.map((npc) => ({
    ...npc,
    y: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    rotX: 0,
    rotZ: 0,
    knockdownTimer: 0,
    hp: 100,
    maxHp: 100,
    isDead: false,
    deathTimer: 0,
    recruited: false,
    inPlayerVehicle: false,
  }));
}

export function stepNpcs(
  npcs: NpcState[],
  playerX: number,
  playerZ: number,
  playerSpeed: number,
  inVehicle: boolean,
  dt: number,
  aabbs: AABB[],
  currentDialogue: ActiveNpcDialogue | null,
  allowGreetings = true,
  playerYaw = 0
): ActiveNpcDialogue | null {
  let dialogue = currentDialogue;
  if (dialogue) {
    const nextRem = dialogue.remainingSec - dt;
    const speaker = npcs.find((n) => n.id === currentDialogue!.npcId);
    // The caption ends with the conversation: driving off must not leave it on screen.
    const near = speaker && Math.hypot(speaker.x - playerX, speaker.z - playerZ) < 20;
    dialogue = nextRem > 0 && near ? { ...dialogue, remainingSec: nextRem } : null;
  }

  let bestSpeaker: NpcState | null = null;
  let bestScore = Infinity;

  const triggerRange = inVehicle ? 16.0 : 10.5;
  const faceRange = inVehicle ? 13.0 : 9.5;
  const recruitedSquad = npcs.filter((n) => n.recruited && !n.isDead && n.knockdownTimer <= 0);

  for (const npc of npcs) {
    if (npc.speakCooldown > 0) {
      npc.speakCooldown = Math.max(0, npc.speakCooldown - dt);
    }

    // Dead pedestrian physics settling and distant city repopulation
    if (npc.isDead) {
      npc.deathTimer = Math.max(0, npc.deathTimer - dt);
      npc.inPlayerVehicle = false;
      npc.recruited = false;
      npc.greetPauseTimer = 0;

      // Grounded melee falls are integrated by updateRivals, including after death.
      if (!npc.impact?.down) {
        if (npc.y > 0.01 || npc.vy !== 0 || Math.hypot(npc.vx, npc.vz) > 0.08) {
          npc.x += npc.vx * dt;
          npc.z += npc.vz * dt;
          npc.y += npc.vy * dt;
          npc.vy -= 21.0 * dt;

          if (npc.x < WORLD_PLAY_BOUNDS.minX) {
            npc.x = WORLD_PLAY_BOUNDS.minX;
            npc.vx = Math.abs(npc.vx) * 0.35;
          } else if (npc.x > WORLD_PLAY_BOUNDS.maxX) {
            npc.x = WORLD_PLAY_BOUNDS.maxX;
            npc.vx = -Math.abs(npc.vx) * 0.35;
          }
          if (npc.z < WORLD_PLAY_BOUNDS.minZ) {
            npc.z = WORLD_PLAY_BOUNDS.minZ;
            npc.vz = Math.abs(npc.vz) * 0.35;
          } else if (npc.z > WORLD_PLAY_BOUNDS.maxZ) {
            npc.z = WORLD_PLAY_BOUNDS.maxZ;
            npc.vz = -Math.abs(npc.vz) * 0.35;
          }

          for (const box of collisionIndex(aabbs).at(npc.x, npc.z)) {
            const pushed = pushOutOfAABB(npc.x, npc.z, npc.vx, npc.vz, 0.55, box, true);
            npc.x = pushed.x;
            npc.z = pushed.z;
            npc.vx = pushed.vx;
            npc.vz = pushed.vz;
          }

          if (npc.y <= 0.6 && isPointInTalasRiver(npc.x, npc.z, 0.6)) {
            const cx = getTalasRiverCenterX(npc.z);
            const side = npc.x < cx ? -1 : 1;
            npc.x = cx + side * (TALAS_RIVER_HALF_WIDTH + 0.6);
            npc.vx *= -0.35;
          }

          if (npc.y > 0.05) {
            npc.rotX += dt * 7.2;
            npc.rotZ += dt * 4.5;
          } else {
            npc.y = 0;
            if (npc.vy < -4.2) {
              npc.vy = -npc.vy * 0.2;
            } else {
              npc.vy = 0;
            }
            const damp = Math.exp(-8.5 * dt);
            npc.vx *= damp;
            npc.vz *= damp;
            npc.rotX = Math.PI * 0.5;
            npc.rotZ = 0.22;
          }
        } else {
          npc.y = 0;
          npc.vx = 0;
          npc.vy = 0;
          npc.vz = 0;
          npc.rotX = Math.PI * 0.5;
          npc.rotZ = 0.22;
        }
      }
      if (npc.deathTimer <= 0 && Math.hypot(npc.x - playerX, npc.z - playerZ) > 28) {
        const home = npc.waypoints[0];
        if (home) {
          npc.x = home.x;
          npc.z = home.z;
        }
        npc.isDead = false;
        npc.hp = npc.maxHp;
        npc.y = 0;
        npc.vx = 0;
        npc.vy = 0;
        npc.vz = 0;
        npc.impact = undefined;
        npc.rotX = 0;
        npc.rotZ = 0;
        npc.knockdownTimer = 0;
        npc.pauseTimer = 0;
        npc.greetPauseTimer = 0;
      }
      continue;
    }

    // One foot on the street already. Everything else waits.
    if (npc.emerging && (npc.emerging.left -= dt) <= 0) npc.emerging = undefined;
    // Do not apply patrol steering or traffic gravity a second time.
    if (npc.impact || npc.reaction || npc.emerging) continue;

    // Knocked-down / flying pedestrian trajectory & ground knockdown recovery
    if (npc.knockdownTimer > 0 || npc.y > 0.01) {
      npc.knockdownTimer = Math.max(0, npc.knockdownTimer - dt);
      npc.x += npc.vx * dt;
      npc.z += npc.vz * dt;
      npc.y += npc.vy * dt;
      npc.vy -= 21.0 * dt;

      if (npc.x < WORLD_PLAY_BOUNDS.minX) {
        npc.x = WORLD_PLAY_BOUNDS.minX;
        npc.vx = Math.abs(npc.vx) * 0.4;
      } else if (npc.x > WORLD_PLAY_BOUNDS.maxX) {
        npc.x = WORLD_PLAY_BOUNDS.maxX;
        npc.vx = -Math.abs(npc.vx) * 0.4;
      }
      if (npc.z < WORLD_PLAY_BOUNDS.minZ) {
        npc.z = WORLD_PLAY_BOUNDS.minZ;
        npc.vz = Math.abs(npc.vz) * 0.4;
      } else if (npc.z > WORLD_PLAY_BOUNDS.maxZ) {
        npc.z = WORLD_PLAY_BOUNDS.maxZ;
        npc.vz = -Math.abs(npc.vz) * 0.4;
      }

      for (const box of collisionIndex(aabbs).at(npc.x, npc.z)) {
        const pushed = pushOutOfAABB(npc.x, npc.z, npc.vx, npc.vz, 0.55, box, true);
        npc.x = pushed.x;
        npc.z = pushed.z;
        npc.vx = pushed.vx;
        npc.vz = pushed.vz;
      }

      if (npc.y <= 0.6 && isPointInTalasRiver(npc.x, npc.z, 0.6)) {
        const cx = getTalasRiverCenterX(npc.z);
        const side = npc.x < cx ? -1 : 1;
        npc.x = cx + side * (TALAS_RIVER_HALF_WIDTH + 0.6);
        npc.vx *= -0.35;
      }

      if (npc.y > 0.05) {
        npc.rotX += dt * 7.8;
        npc.rotZ += dt * 5.2;
      } else {
        npc.y = 0;
        if (npc.vy < -3.8) {
          npc.vy = -npc.vy * 0.25;
        } else {
          npc.vy = 0;
        }
        const damp = Math.exp(-8.5 * dt);
        npc.vx *= damp;
        npc.vz *= damp;
        npc.rotX = Math.PI * 0.48;
        npc.rotZ = 0.18;
      }

      if (npc.knockdownTimer <= 0 && npc.y <= 0.01) {
        npc.y = 0;
        npc.vx = 0;
        npc.vy = 0;
        npc.vz = 0;
        npc.rotX = 0;
        npc.rotZ = 0;
      }
      npc.inPlayerVehicle = false;
      continue;
    }

    if (npc.officer || npc.gang) continue;
    // Recruited squad friends ride inside Nurislam's vehicle or jog alongside him on foot
    if (npc.recruited) {
      if (inVehicle) {
        npc.inPlayerVehicle = true;
        npc.x = playerX;
        npc.z = playerZ;
        npc.y = 0;
        npc.pauseTimer = 0;
        continue;
      }
      npc.inPlayerVehicle = false;
      const slotIdx = Math.max(0, recruitedSquad.indexOf(npc));
      const side = (slotIdx % 2 === 0 ? -1 : 1) * 1.45;
      const back = 1.65 + Math.floor(slotIdx / 2) * 1.1;
      const targetX = playerX - Math.sin(playerYaw) * back + Math.cos(playerYaw) * side;
      const targetZ = playerZ - Math.cos(playerYaw) * back - Math.sin(playerYaw) * side;
      const dx = targetX - npc.x;
      const dz = targetZ - npc.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 28) {
        // Snap cleanly if player exited car far away from squadmate
        npc.x = targetX;
        npc.z = targetZ;
      } else if (dist > 0.65) {
        npc.hurrying = dist > 5.5 || playerSpeed > 7;
        const followSpeed = npc.hurrying ? 11.4 : 6.4;
        const step = Math.min(dist, followSpeed * dt);
        npc.x += (dx / dist) * step;
        npc.z += (dz / dist) * step;
        const desiredYaw = Math.atan2(dx, dz);
        const diff = normalizeAngle(desiredYaw - npc.yaw);
        npc.yaw = normalizeAngle(npc.yaw + clamp(diff, -8 * dt, 8 * dt));
        npc.walkCycle += step * 2.1;
        npc.pauseTimer = 0;
      } else {
        const diff = normalizeAngle(playerYaw - npc.yaw);
        npc.yaw = normalizeAngle(npc.yaw + clamp(diff, -6 * dt, 6 * dt));
        npc.pauseTimer = 0.2;
        npc.hurrying = false;
      }
      continue;
    }
    npc.inPlayerVehicle = false;

    const dxP = playerX - npc.x;
    const dzP = playerZ - npc.z;
    const distToPlayer = Math.hypot(dxP, dzP);

    // Only Nurislam's friends greet & start dialogue; street citizens walk naturally without interaction
    if (
      allowGreetings &&
      npc.role === 'friend' &&
      distToPlayer < triggerRange &&
      playerSpeed < 26 &&
      npc.speakCooldown <= 0
    ) {
      const priorityScore = distToPlayer;
      if (priorityScore < bestScore) {
        bestScore = priorityScore;
        bestSpeaker = npc;
      }
    }

    if (npc.greetPauseTimer > 0) {
      npc.greetPauseTimer = Math.max(0, npc.greetPauseTimer - dt);
      // Turn smoothly toward Nurislam while talking
      const targetYaw = Math.atan2(dxP, dzP);
      const diff = normalizeAngle(targetYaw - npc.yaw);
      npc.yaw = normalizeAngle(npc.yaw + clamp(diff, -5 * dt, 5 * dt));
      continue;
    }

    if (npc.pauseTimer > 0) {
      npc.pauseTimer = Math.max(0, npc.pauseTimer - dt);
      continue;
    }

    const target = npc.waypoints[npc.waypointIdx];
    if (!target) continue;
    // Nobody goes on chatting while their friend is beaten up.
    const chat = npc.stay?.chat;
    if (
      chat &&
      npcs.some((o) => o !== npc && o.stay?.chat?.group === chat.group && (o.isDead || o.impact || o.reaction))
    ) {
      npc.reaction = fright(npc, 5, npc.id.length % 3 ? 0 : 1.6);
      continue;
    }
    if (npc.stay && Math.hypot(target.x - npc.x, target.z - npc.z) < 0.25) {
      // Stays here, facing the others or the street.
      const diff = normalizeAngle(npc.stay.yaw - npc.yaw);
      npc.yaw = normalizeAngle(npc.yaw + clamp(diff, -3 * dt, 3 * dt));
      npc.pauseTimer = 0;
      continue;
    }

    const dx = target.x - npc.x;
    const dz = target.z - npc.z;
    const dist = Math.hypot(dx, dz);

    if (dist < 0.7 && !npc.stay) {
      npc.waypointIdx = (npc.waypointIdx + 1) % npc.waypoints.length;
      npc.pauseTimer = 0.65;
      continue;
    }
    // Now and then a passer-by stops for a moment: a look at the phone, a stretch, a glance around.
    if (npc.routeId !== undefined && !npc.stay) {
      npc.stroll = (npc.stroll ?? 6 + (npc.routeId % 23)) - dt;
      if (npc.stroll <= 0) {
        npc.stroll = 14 + (npc.routeId % 19);
        npc.pauseTimer = 3 + (npc.routeId % 7) * 0.6;
        continue;
      }
    }

    const desiredYaw = Math.atan2(dx, dz);
    const diff = normalizeAngle(desiredYaw - npc.yaw);
    npc.yaw = normalizeAngle(npc.yaw + clamp(diff, -6 * dt, 6 * dt));

    const moveStep = Math.min(dist, npc.speed * dt);
    let nextX = npc.x + (dx / dist) * moveStep;
    let nextZ = npc.z + (dz / dist) * moveStep;

    // Gentle rotated OBB & Talas River avoidance so NPCs never clip through buildings or water
    for (const box of collisionIndex(aabbs).at(nextX, nextZ)) {
      const pushed = pushOutOfAABB(nextX, nextZ, 0, 0, 0.55, box, false);
      nextX = pushed.x;
      nextZ = pushed.z;
    }
    if (isPointInTalasRiver(nextX, nextZ, 0.6)) {
      const cx = getTalasRiverCenterX(nextZ);
      const side = nextX < cx ? -1 : 1;
      nextX = cx + side * (TALAS_RIVER_HALF_WIDTH + 0.6);
    }

    npc.x = nextX;
    npc.z = nextZ;
    npc.walkCycle += moveStep * 2.1;
  }

  if (bestSpeaker) {
    const line = bestSpeaker.lines[bestSpeaker.lineIndex % bestSpeaker.lines.length];
    bestSpeaker.lineIndex += 1;
    bestSpeaker.speakCooldown = bestSpeaker.role === 'friend' ? 9.5 : 13.0;

    const dxP = playerX - bestSpeaker.x;
    const dzP = playerZ - bestSpeaker.z;
    const distToPlayer = Math.hypot(dxP, dzP);
    if (distToPlayer < faceRange && (!inVehicle || playerSpeed < 4.5)) {
      bestSpeaker.greetPauseTimer = 2.6;
      bestSpeaker.yaw = Math.atan2(dxP, dzP);
    }

    dialogue = {
      npcId: bestSpeaker.id,
      speakerName: bestSpeaker.name,
      roleLabel: bestSpeaker.roleLabel,
      isFriend: bestSpeaker.role === 'friend',
      text: line,
      remainingSec: 4.8,
    };
  }

  return dialogue;
}

// Visitors can choose to speak with local guides. Only friends initiate a greeting.
const guides = new Set(['npc_bazaar_merchant', 'npc_gym_trainer']);
function talkRange(n: NpcState) {
  if (n.reaction || n.inPlayerVehicle || n.isDead || n.knockdownTimer > 0 || n.y > 0.05) return -1;
  return n.role === 'friend' ? 7.5 : guides.has(n.id) ? 2.4 : -1;
}
export function getNearbyInteractPrompt(playerX: number, playerZ: number, npcs: NpcState[]): string | null {
  let bestNpc: NpcState | null = null;
  let bestNpcScore = Infinity;

  for (const npc of npcs) {
    const dist = Math.hypot(npc.x - playerX, npc.z - playerZ);
    if (dist <= talkRange(npc) && dist < bestNpcScore) {
      bestNpcScore = dist;
      bestNpc = npc;
    }
  }

  let bestVenueDist = Infinity;
  let bestVenuePrompt: string | null = null;
  for (const venue of TARAZ_VENUES) {
    const dist = Math.hypot(venue.x - playerX, venue.z - playerZ);
    if (dist <= venue.radius && dist < bestVenueDist) {
      bestVenueDist = dist;
      bestVenuePrompt = venue.prompt;
    }
  }

  if (bestVenuePrompt && bestVenueDist < bestNpcScore) {
    return bestVenuePrompt;
  }

  if (bestNpc) {
    return bestNpc.role === 'friend'
      ? `[E] Hang Out & Talk with ${bestNpc.name}`
      : `[E] Talk to ${bestNpc.name}`;
  }

  return bestVenuePrompt;
}

export interface InteractOutcome {
  dialogue: ActiveNpcDialogue | null;
  toastText: string | null;
  cashDelta: number;
  hpRestore: number;
  scoreBonus: number;
  interacted: boolean;
}

export function interactWithNearestNpcOrVenue(
  player: PlayerFootState,
  npcs: NpcState[],
  currentCashKzt: number
): InteractOutcome {
  let bestNpc: NpcState | null = null;
  let bestNpcScore = Infinity;

  for (const npc of npcs) {
    const dist = Math.hypot(npc.x - player.x, npc.z - player.z);
    if (dist <= talkRange(npc) && dist < bestNpcScore) {
      bestNpcScore = dist;
      bestNpc = npc;
    }
  }

  let bestVenue = null as (typeof TARAZ_VENUES)[number] | null;
  let bestVenueDist = Infinity;
  for (const v of TARAZ_VENUES) {
    const dist = Math.hypot(v.x - player.x, v.z - player.z);
    if (dist <= v.radius && dist < bestVenueDist) {
      bestVenueDist = dist;
      bestVenue = v;
    }
  }

  const useVenue = Boolean(bestVenue && bestVenueDist < bestNpcScore);

  if (!useVenue && bestNpc) {
    const dxP = player.x - bestNpc.x;
    const dzP = player.z - bestNpc.z;
    bestNpc.yaw = Math.atan2(dxP, dzP);
    bestNpc.greetPauseTimer = 3.2;
    bestNpc.speakCooldown = bestNpc.role === 'friend' ? 7.0 : 9.0;

    // Turn Nurislam to face his friend / neighbor and wave
    player.yaw = Math.atan2(-dxP, -dzP);
    player.greetTimer = 1.1;

    const line = bestNpc.lines[bestNpc.lineIndex % bestNpc.lines.length];
    bestNpc.lineIndex += 1;

    const isFriend = bestNpc.role === 'friend';
    return {
      dialogue: {
        npcId: bestNpc.id,
        speakerName: bestNpc.name,
        roleLabel: bestNpc.roleLabel,
        isFriend,
        text: line,
        remainingSec: 5.5,
      },
      toastText: isFriend
        ? `Chatted with student friend ${bestNpc.name}! (+150 Score)`
        : `Talked with ${bestNpc.name} (${bestNpc.roleLabel})`,
      cashDelta: 0,
      hpRestore: isFriend ? 15 : 0,
      scoreBonus: isFriend ? 150 : 50,
      interacted: true,
    };
  }

  if (bestVenue) {
    if (bestVenue.cashDelta < 0 && currentCashKzt + bestVenue.cashDelta < 0) {
      return {
        dialogue: null,
        toastText: `Not enough Tenge for ${bestVenue.name}! Complete a dispatch mission to earn ₸.`,
        cashDelta: 0,
        hpRestore: 0,
        scoreBonus: 0,
        interacted: true,
      };
    }

    player.greetTimer = 0.9;
    return {
      dialogue: null,
      toastText: bestVenue.actionToast,
      cashDelta: bestVenue.cashDelta,
      hpRestore: bestVenue.hpRestore,
      scoreBonus: bestVenue.scoreBonus,
      interacted: true,
    };
  }

  return {
    dialogue: null,
    toastText: 'Walk closer to Bekzat, Dimash, Damir, or a Taraz venue to interact with [E].',
    cashDelta: 0,
    hpRestore: 0,
    scoreBonus: 0,
    interacted: false,
  };
}

export function getNearbySquadPrompt(playerX: number, playerZ: number, npcs: NpcState[]): string | null {
  let bestNpc: NpcState | null = null;
  let bestDist = 7.5;
  for (const npc of npcs) {
    if (npc.role !== 'friend' || npc.isDead || npc.knockdownTimer > 0 || npc.y > 0.05) continue;
    const d = Math.hypot(npc.x - playerX, npc.z - playerZ);
    if (d < bestDist) {
      bestDist = d;
      bestNpc = npc;
    }
  }
  if (!bestNpc) return null;
  return bestNpc.recruited ? `[G] Dismiss ${bestNpc.name} from Squad` : `[G] Invite ${bestNpc.name} to Squad`;
}

export function toggleSquadRecruit(
  player: PlayerFootState,
  npcs: NpcState[]
): { npc: NpcState | null; recruited: boolean; toastText: string } {
  let bestNpc: NpcState | null = null;
  let bestDist = 8.0;
  for (const npc of npcs) {
    if (npc.role !== 'friend' || npc.isDead || npc.knockdownTimer > 0 || npc.y > 0.05) continue;
    const d = Math.hypot(npc.x - player.x, npc.z - player.z);
    if (d < bestDist) {
      bestDist = d;
      bestNpc = npc;
    }
  }
  if (!bestNpc) {
    const anyRecruited = npcs.filter((n) => n.recruited);
    if (anyRecruited.length > 0) {
      for (const n of anyRecruited) {
        n.recruited = false;
        n.inPlayerVehicle = false;
      }
      return {
        npc: null,
        recruited: false,
        toastText: 'Squad dismissed — your friends returned to exploring Taraz.',
      };
    }
    return {
      npc: null,
      recruited: false,
      toastText: 'Get closer to Bekzat, Dimash, or Damir to invite them with [G]!',
    };
  }

  bestNpc.recruited = !bestNpc.recruited;
  bestNpc.inPlayerVehicle = false;
  bestNpc.greetPauseTimer = bestNpc.recruited ? 1.2 : 0;
  player.greetTimer = 0.8;
  return {
    npc: bestNpc,
    recruited: bestNpc.recruited,
    toastText: bestNpc.recruited
      ? `${bestNpc.name} joined your squad! Hop in a car or visit venues together!`
      : `${bestNpc.name} left your squad.`,
  };
}
