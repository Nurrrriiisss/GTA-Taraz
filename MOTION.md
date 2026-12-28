# How people move

Every movement is original and drawn in code: key poses on paper-like exposure sheets, blended on one skeleton. There are no motion-capture files, no copied assets and no extra packages. San Andreas was the reference for the feel only: direct controls, visible weight, slightly larger gestures than in real life.

![Sprint, leap, kick, getting in, car hit, arrest, conversation, reversing](screenshots/motion.jpg)

## From the game to the picture

1. **Simulation** (`src/game/*.ts`) decides where somebody is, how fast they go and what they do. It knows nothing about bones, so it is tested without a browser.
2. **State machine** (`machine.ts`) picks the most important action that is wanted: fall 95, get up 90, car door 85, drive or ride 80, swim 60, parachute 55, jetpack 54, in the air 50, crouch before a jump 45, sit 40, land 35, move 0. Any action can interrupt any other at any moment.
3. **Pose.** The action writes one row of numbers: angles, places for hands and feet. Walking, jogging and sprinting are a blend tree on one beat. Blows, reloading, waving and hit reactions are layers for the upper body.
4. **Blending** (`settle.ts`). A new action takes over at once. What is left of the old pose, and its speed, fades out on a spring, so nothing snaps and nothing waits.
5. **Feet** (`stride.ts`). A foot is planted on a spot in the world or in flight to the next one. The beat follows the real speed. That is why feet do not slide, in any direction, on steps and on slopes.
6. **Hands** (`actor.ts`) reach for the things they hold: door handles, steering wheel, weapon, the arm of somebody under arrest.
7. **Falling** (`ragdoll.ts`, `fall.ts`). Sixteen points with physics take the pose and the speed over, bounce off cars and walls, and hand back to a clip for getting up.

## Files in `src/game/motion/`

| File | Job |
| --- | --- |
| `skeleton.ts`, `skin.ts` | 23 bones, and one mesh that bends at the joints |
| `sheet.ts`, `clip.ts` | Pose rows, key poses and the curves between them |
| `gaits.ts`, `stride.ts` | The three gaits, and the footwork |
| `poses.ts`, `acts.ts`, `fight.ts`, `social.ts` | The poses themselves |
| `player.ts`, `npc.ts`, `arrival.ts` | Which action, for Nurislam, for everybody else, for the arrival |
| `driving.ts`, `weapons.ts` | In, on and out of vehicles; hands on weapons |
| `idle.ts`, `manners.ts` | Breathing, small habits, and who walks how |
| `cast.ts` | Full figures nearby: 6, 10 or 14 by quality, moved less often when far |
| `reels.ts`, `extras.ts` | The distant crowd: the same poses filmed once into a texture, two draw calls for everybody |
| `camera.ts` | The camera behind Nurislam |

Rules of movement live next to the simulation: `footing.ts` (speeds, inertia, landings), `boarding.ts` (car doors), `resting.ts` (benches), `gatherings.ts` (conversations), `combat.ts` (blows and dodges), `terrain.ts` (height of the ground).

## Numbers to tune

| What | Where | Now |
| --- | --- | --- |
| Idle → walk, walk → run, run → sprint | `BLENDS` in `actor.ts` | 0.20, 0.15, 0.12 s |
| Sprint → stop, jump → landing, landing → movement | `BLENDS` | 0.30, 0.15, 0.20 s |
| Run → stop, walk → stop | `BLENDS` | 0.24, 0.20 s |
| Walk, jog, backwards, turning | `PACE` in `footing.ts` | 1.75, 6.2, 4.4 m/s, 3.2 rad/s |
| Landings that stumble, crouch, hurt | `LANDING` in `footing.ts` | from 9.6, 13, 16.5 m/s |
| Seconds at a car door | `TIMES` in `boarding.ts` | open 0.40, sit down 0.62, get out 0.78, close 0.40 |
| Speed from which he falls out of a car | `BAIL_SPEED` | 6 m/s |
| Dodge | `DODGE` in `combat.ts` | 0.46 s, 1.1 to 1.25 m, safe from 0.02 to 0.36 s |

## Add a movement

Write the key poses in `poses.ts` or `acts.ts`. A key names only what changes. Angles are degrees, places are metres, `R` and `L` are the figure's own right and left.

```ts
export const SALUTE = clip('salute', NEUTRAL, [
  { t: 0 },
  { t: 0.25, chest: [-2], R: { clavi: [4, 6], face: [0.07, 0.03, 0.11], flare: 70, palm: 60, grip: 0.05 } },
  { t: 1.1 },
  { t: 1.4, R: { arm: [1, 9, 2], elbow: 17, grip: 0.36 } },
]);
```

Then add an action with a rank to the list in `player.ts` or `npc.ts`, or blend the clip over the arms like the wave.

## Tests

`npm test` measures the movement itself: blend times, millimetres of sliding, feet below ground, joints that bend the wrong way, scarecrow poses, jumps between any two poses, the same second at 30, 60 and 144 frames, bodies that end up inside cars, hands on the steering wheel, and walkers in step.
