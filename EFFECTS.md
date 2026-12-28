# Fire, smoke and shots

Every effect in the game is original. The films of fire and smoke come from a small gas simulation that runs once on the developer's computer, the sounds are worked out from numbers while the title is on screen, and everything else is drawn in code. There are no downloaded effects and no extra packages. San Andreas was the reference for the feel only: quick, loud, readable, a little larger than life.

![Explosion, fire in the river, burnout, backfire, muzzle flash, bullets on a car, spray in the rain, engine on fire](screenshots/effects.jpg)

## What you see

**Explosions** (`explosions.ts`) are written down in one go and play by themselves. A bus goes up bigger than a motorbike.

| Seconds | Stage |
| --- | --- |
| 0 to 0.1 | White-yellow flash, light on everything around, a jolt of the camera by distance, a shell of air that bends the picture |
| 0.05 to 0.8 | Fireball of five uneven lobes, yellow inside, orange and dark red outside, with sparks |
| 0.4 to 5 | Black smoke climbs and drifts with the wind, burning scrap draws arcs, dust rolls over the ground, embers hang in the air |
| 5 to 34 | The wreck burns down over 21 s and smokes on for 34 s, its light fades, the ground stays black for almost two minutes |

A rocket in the river throws up a column of water. An explosion next to a house blackens the wall.

**Vehicles** (`traffic.ts`) follow engine speed, load, gear and wheel slip from `drivetrain.ts`, which reads them off the motion of the car. Handling is not touched.

| When | What happens |
| --- | --- |
| Idle | Thin pale puffs from the real pipes, one or two, in step with a slight tremble of the body |
| Full throttle, change of gear | Denser smoke. Buses, vans and trucks blow soot |
| Above 50 km/h | Thin, stretched exhaust and shimmering air |
| Sports cars and the motorbike | Now and then a blue and orange flame with a bang, sparks and light. The same with engine stage 2 |
| Nitro | Blue flames |
| Health or engine below 72, 50, 30, 14 % | Steam, grey smoke, black smoke with sparks, engine on fire. After a pile-up all engines together smoke as much as five |
| Tyres that slide | White smoke and lasting skid marks. **W** and **Space** together make a burnout |
| Earth, rain, snow | Dust and clods, a veil of water, powder |

**Shots** (`guns.ts`). Each flash has its own shape, size and turn and lasts 45 to 75 ms. The barrel smokes on after a burst. Casings fall, ring and roll out of the way, the shotgun throws its shell when it is pumped, and an empty magazine drops at a reload. One round in three to six leaves a streak. The gun kicks on springs, the trunk follows, the legs keep walking, and the crosshair opens and closes. Police and crews get the same treatment.

| Struck | Answer |
| --- | --- |
| Stone, asphalt | Dust, crumbs, a hole. Now and then a spark and a whine |
| Metal | Sparks that fly off the way the bullet would, a short flash, a dent |
| Glass | Splinters, a web of cracks that stays with the car |
| Wood | Splinters and light brown dust |
| Earth, grass | A burst of dirt |
| Water | A splash and rings |

**Crashes** (`crashes.ts`) follow the bent metal: sparks along the wall, chips of paint, crumbs of glass, steam from a torn radiator, parts that clatter down the street. See [DAMAGE.md](DAMAGE.md).

**The rest.** Dust under running feet and hard landings, threads of sand in a dust storm, motes in low sun, paint mist, jetpack flames.

**Sound** (`src/game/sound/`). Every noise has a place. It comes from its side, gets quieter and duller with distance, arrives late from far away, is muffled behind a house, and is answered by the street, the open steppe or the walls of a hall. The engine is two loops that follow the revs.

## How it works

1. **One manager.** `manager.ts` runs everything. The game calls `step()` after everybody has moved, `shake.apply()` once the camera stands, and `show()` before drawing.
2. **The graphics card moves the particles.** Air drags a particle until it drifts with the wind. That has an exact formula, so a particle is written once at birth, and the shader knows where it is at any moment. The picture is the same at 30, 60 and 144 frames a second. A living particle costs eight bytes a frame.
3. **Fixed pools.** Particles, marks, skids, scrap and casings have a fixed number of places that are used again. Nothing is allocated while you play. Another graphics level frees the old pools.
4. **Films.** Fire and smoke are sprite sheets of 32 pictures from the simulation: cover, heat, and light from the right and from above. The heat is turned into colour in the shader, so one card starts as fire and ends as smoke. The next picture is always blended in.
5. **Light.** Smoke is lit by the sun with the shadow of the houses on it, by the sky, street lamps, headlights and fire. Fire, flashes and backfires light the street through a few shared lamps. Thick smoke throws a shadow.
6. **A layer of their own.** Particles are drawn into a half-size picture against the depth of the scene, so they melt into walls and ground instead of cutting them, and are laid over the scene before bloom and the film curve. Smoke parts around cars and never shows inside one.
7. **A budget.** What is out of sight, too far or smaller than a pixel is skipped. When particles cover the screen too often, the pool fills up or the game gets slow, new effects use fewer of them. Inside a thick cloud fewer and denser layers are drawn.

## Graphics levels

| | Low | Medium | High | Ultra |
| --- | --- | --- | --- | --- |
| Billows / sparks alive | 260 / 160 | 620 / 420 | 1 200 / 900 | 2 400 / 1 800 |
| Share of a full effect | 40 % | 70 % | 100 % | 150 % |
| Particle layer | half size | half size | half size | full size |
| Lamps of fire and shots | 2 | 3 | 5 | 8 |
| Bullet marks and burns | 48 | 110 | 220 | 400 |
| Pieces of skid marks | 256 | 640 | 1 400 | 2 800 |
| Scrap / casings | 16 / 14 | 34 / 30 | 64 / 56 | 110 / 96 |
| Small effects up to | 45 m | 70 m | 100 m | 140 m |
| Heat haze and shock waves | off | on | on | on |
| Shadow of smoke | off | off | on | on |
| Fire seen in the river | off | off | off | on |
| Sounds at once | 14 | 22 | 28 | 32 |

The table is `presets.ts`. Choose the level under **Esc → Параметры → Графика** or with `?gfx=low`, `medium`, `high` or `ultra`. Ultra is for strong graphics cards and is never chosen automatically.

## Files

| In `src/game/vfx/` | Job |
| --- | --- |
| `manager.ts`, `presets.ts`, `budget.ts` | The manager, the four levels, the budget |
| `looks.ts` | Every kind of particle, all numbers in one place |
| `explosions.ts`, `fires.ts`, `traffic.ts`, `guns.ts`, `crashes.ts`, `surroundings.ts` | When and where effects appear |
| `billows.ts`, `streaks.ts`, `haze.ts` | Fire and smoke, sparks and drops, bent air. One draw call each |
| `pool.ts`, `drift.ts`, `wind.ts` | Places for particles, how they fly, the wind |
| `light.ts`, `lamps.ts` | Light on smoke, light from fire |
| `marks.ts`, `skids.ts`, `scrap.ts` | Holes and burns, rubber, things that fall |
| `atlas.ts`, `sheets.ts`, `fire.webp`, `light.webp` | The sprite sheets, 530 KB |
| `shake.ts` | Camera shake and kick |

Next to them: `drivetrain.ts` (engine, gears, slip), `surfaces.ts` (what a bullet strikes), `motion/recoil.ts` (the kick in the arms), `sound/voices.ts` and `sound/field.ts` (sounds and their place).

## Numbers to tune

| What | Where |
| --- | --- |
| Colour, size, life and rise of a particle | `looks.ts` |
| Flash, smoke, kick and crosshair of a weapon | `FEEL` in `guns.ts`, `PUSH` in `motion/recoil.ts` |
| How long a wreck burns and smokes | `burning()` in `fires.ts` |
| How far a blast is felt | `felt()` in `shake.ts` |
| Damage stages of an engine | `damage()` in `traffic.ts` |
| Speeds of the gears | `GEARS` in `drivetrain.ts` |
| Loudness and reach of a sound | `KINDS` in `sound/field.ts` |

## Add an effect

Describe the particle in `looks.ts`, then let it go from wherever it belongs. Sizes are radii in metres.

```ts
export const CHIMNEYSMOKE: Look = { ...STEAM, tint: [0.5, 0.5, 0.52], life: [4, 7], size: [0.3, 2.4], lift: 0.8 };

// look, place, speed, size, opacity
v.puff(CHIMNEYSMOKE, x, y, z, 0, 0.6, 0, 1, 0.8);
```

It is lit, sorted, thinned out, blown by the wind and removed on its own.

## Film the fire again

```bash
python3 scripts/effects/sheets.py
```

Needs Python 3 with NumPy and Pillow, and a C compiler. It takes about five minutes on four cores. `recipes.py` holds the scenes and `gas.py` the simulation.
