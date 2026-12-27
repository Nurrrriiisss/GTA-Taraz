# Graphics of Taraz Explorer

Third-person open world on Three.js and WebGL 2. Style: stylized low-poly models with physically based light, in the golden hour of the Silk Road. Everything is drawn by code. There are no texture downloads and no extra packages. Fire, smoke, shots and their sounds have a page of their own: [EFFECTS.md](EFFECTS.md).

![Before on the left, after on the right](screenshots/graphics.jpg)

## Art direction

| Colour | Hex | Where |
| --- | --- | --- |
| Steppe gold | `#F2B04A` | Low sun, lamps, HUD accent |
| Terracotta | `#C4532D` | Brick, sheet roofs, health bar |
| Turquoise | `#1FA6A8` | Shutters, domes, river, armour bar |
| Night indigo | `#1B2140` | Shade, night sky, HUD glass |
| Limestone | `#E9DCC3` | Plaster, paving, text |

- **Highlights** lean to gold and may burn past white. Only light above paper white blooms.
- **Shadows** lean to indigo and never reach black.
- **Camera.** Third person, 55° on foot, 58° at a sprint and 56 to 70° in a car. It falls back a little with speed and swings round after a turn. A cool rim light from behind and contact shade under the feet separate people and cars from the ground.
- **Roads stay darker than pavements** in every weather. Snow covers yards and roofs and leaves the carriageway readable.
- **Key light.** Sun or moon, never both. They change over at 5:24 and 19:18 while the light is out. The sun's path is staged so it reaches the station front, so it is not astronomically correct. The mountains do stand in the south, as in the real city.

Hours, colours, light power, exposure and haze are one table in `src/game/render/palette.ts`.

## Effects

| Effect | Where to look | File |
| --- | --- | --- |
| Procedural noise | Clouds, fog, stains, wind, water. Baked once on the GPU | `bake.ts` |
| Normal mapping | Asphalt cracks, pavers, turf, brick, plaster, folds in cloth | `bake.ts`, `surfaces.ts`, `facades.ts`, `masonry.ts` |
| Roughness | Polished wheel tracks, worn paint, dust on car sills, wet stone | `surfaces.ts`, `atmosphere.ts` |
| Ambient occlusion | Under eaves, balconies, cars and feet | `post.ts` |
| Soft directional shadows | Edges widen with the distance to whatever casts them | `shadows.ts` |
| Subsurface scattering | Leaves and grass against the sun, ears, fingers and cheeks | `atmosphere.ts` |
| Planar reflection | The Talas, puddles, polished floors in MART and Достық үйі | `mirror.ts` |
| Water caustics | The bed of the Talas and its stone banks | `surfaces.ts` |
| Fresnel rim light | People, cars and the train against the sky | `atmosphere.ts` |
| Volumetric fog | Morning haze, shafts between houses, cones under street lamps, headlight beams | `post.ts` |
| Emissive bloom | Lamps, windows, neon signs, brake lights, sparks | `post.ts` |
| ACES filmic tone mapping | The whole picture, in the last pass | `post.ts` |

## Modules in `src/game/render/`

| File | Job |
| --- | --- |
| `stage.ts` | Lights, sky, shadows, reflections and the lens. The game moves things, sets the hour and calls `draw()` |
| `palette.ts` | The five colours and the look of every hour |
| `quality.ts`, `governor.ts` | Low, medium, high and ultra tiers, frame budget, and the control that holds 60 frames a second |
| `atmosphere.ts` | Rain, puddles, snow, lamp light, rim light and scattering on every lit material |
| `bake.ts`, `surfaces.ts` | Relief maps painted at start, and the ground, streets, river and stone made of them |
| `land.ts` | Map of paving, greenery, lamp light and roofs, painted once from the street data |
| `districts.ts`, `farcity.ts` | The city in squares of 256 m, and its simple copy out to the haze |
| `facades.ts` | Panel, brick and plaster blocks, village houses, rooms behind the windows |
| `greenery.ts` | Elms, pyramid poplars, grass around the camera |
| `shadows.ts`, `mirror.ts` | Sun shadows in three rings, and the mirrored city |
| `sky.ts`, `mountains.ts` | Clouds and their shade, sun, moon, stars, the snowy Alatau |
| `fuse.ts` | Merges the parts of a car into one mesh |
| `effects.ts` | The mission beacons. Fire, smoke and sparks are in `../vfx`, see [EFFECTS.md](EFFECTS.md) |
| `post.ts` | Contact shade, fog, the layer of fire and smoke, bent air, bloom, depth of field, film curve, colour grade |
| `meter.ts` | Frame meter |

`atmosphere.ts` extends the shader chunks of Three.js, so a new model gets rain, snow and lamp light without any setup. Rim light, scattering and the other traits are switched on by a define, listed at the top of the file. It relies on Three.js 0.187. Check it after an upgrade.

## Performance

Target: 60 frames a second, 16.7 ms.

| | Low | Medium | High | Ultra |
| --- | --- | --- | --- | --- |
| Shadow map near / far | off, painted shade | 1536 / 1024 | 2048 / 2048, soft | 3072 / 2048, soft |
| Ambient occlusion, taps | off | 6 | 11 | 16 |
| Fog steps | off, haze only | 7 | 14 | 20 |
| Bloom | off | on | on | on |
| Reflections | sky only | river | river, wet streets, floors | the same, sharper, with fire and smoke |
| Edge smoothing | filter | filter | 4× multisampling | 4× multisampling |
| Full detail to | 230 m | 300 m | 400 m | 480 m |
| Simple city to | 1 100 m | 1 600 m | 2 400 m | 2 800 m |
| Balconies and chimneys to | 90 m | 150 m | 260 m | 320 m |
| Leafy trees to, then plain crowns | 45 m | 90 m | 150 m | 200 m |
| Grass tufts | 0 | 5 000 | 14 000 | 20 000 |
| Full figures among the passers-by, up to | 6 within 11 m | 10 within 17 m | 14 within 24 m | 18 within 30 m |
| Pixels shaded, at most | 1.25 M | 1.75 M | 3.7 M | 6.2 M |

What the effects may cost at each level is listed in [EFFECTS.md](EFFECTS.md). Ultra is for strong graphics cards. «Авто» never picks it.

- **Budget per frame:** 700 draw calls and 1.5 million triangles, shadows and reflections included.
- **Batching.** A district is one draw call per material. People and cars are one skinned mesh per material. Everybody further away is two draw calls together: their poses come from a texture that is filmed at start. The train is 24 meshes.
- **Culling.** Districts and landmarks leave the frame by frustum and by distance. The simple city takes over where full detail ends, and the haze hides its edge.
- **Order.** The ground is drawn after everything that stands on it, so hidden ground costs nothing.
- **Cached.** The far shadow map, the cloud shade and the sky reflections are redrawn only when the light or the player has moved.
- **Adaptive.** On «Авто», the game lowers the resolution in steps when it drops below 55 frames a second, then moves down one tier. A step that does not help is undone.
- **No stutter.** Shaders compile in the background behind the loading screen.
- **Settings.** Esc → Параметры → Графика. `?gfx=low`, `medium`, `high` or `ultra` forces a tier for one visit.
- **Frame meter.** Add `?stats` to the address. Values over budget turn red.

## Asset manifest

The game runs without any of these files. The GLBs in `Models` are snapshots for Blender or for an artist who wants to replace a code-drawn model. Units are metres, Y is up, the front faces +Z.

**Vehicles.** Pivot on the ground at the centre of the wheelbase. Budget 3 000 triangles and 12 materials. Named parts: `Suspended body`, `Wheel …`, doors. Animated in code: suspension, steering, wheel spin, doors, brake lights, sirens. Seats, dashboard and steering wheel are built when somebody opens a door.

| File in `Models/Vehicles` | Triangles | Width × height × length |
| --- | --- | --- |
| silk_sedan.glb | 2 629 | 2.40 × 1.45 × 4.64 |
| hatch_sport.glb | 2 682 | 2.36 × 1.48 × 4.29 |
| tolebi_gt.glb | 2 762 | 2.45 × 1.32 × 4.71 |
| silk_racer.glb | 2 750 | 2.54 × 1.19 × 4.81 |
| taraz_taxi.glb | 2 857 | 2.36 × 1.65 × 4.49 |
| patrol_cruiser.glb | 2 710 | 2.43 × 1.69 × 4.74 |
| steppe_suv.glb | 2 926 | 2.61 × 1.92 × 4.99 |
| steppe_pickup.glb | 2 817 | 2.61 × 1.85 × 5.09 |
| marshrutka_van.glb | 2 595 | 2.56 × 2.12 × 4.99 |
| bazaar_delivery.glb | 2 573 | 2.65 × 2.25 × 5.24 |
| taraz_ambulance.glb | 2 629 | 2.61 × 2.39 × 5.24 |
| city_bus.glb | 2 897 | 2.91 × 3.24 × 9.94 |
| steppe_bike.glb, city_bmx.glb | 1 213, 1 040 | two wheels |

**People.** Pivot on the ground between the feet, 1.82 to 1.84 m tall. Budget 4 000 triangles and 3 materials. One mesh on 23 joints with smooth weights. The files bring four loops along: idle, walk, jog and sprint. All movement in the game is described in [MOTION.md](MOTION.md).

| File in `Models/People` | Triangles |
| --- | --- |
| nurislam.glb | 3 924 |
| dimash.glb | 3 912 |
| damir.glb | 3 868 |
| bekzat.glb | 3 960 |
| officer.glb | 3 762 |
| citizen_amber, burgundy, navy, sand, slate, teal | 3 456 to 3 604 |

**The express.** Built in `src/game/express.ts`: a locomotive and four sleeping cars of 18.5 m, 24 meshes, under 60 000 triangles. The windows show compartments with seats, curtains and passengers, drawn in the shader.

**Drawn at start, and the sprite sheets**

| Asset | Size | Repeats every |
| --- | --- | --- |
| Land map | 2048 × 1402 px | once, 5 520 × 3 780 m |
| Asphalt, pavers, turf (slope, tone, mask) | 256 to 1024 px, by tier | 2.3 m, 3.2 m, 2.9 m |
| Brick, plaster (slope, tone, mask) | 256 to 1024 px, by tier | 4.3 m, 4 m |
| Mountain panorama | 2048 × 208 px | once around the horizon |
| Noise: two smooth fields, caustics, clouds | 256 to 1024 px, by tier | 32 to 64 cells |
| Leaf cluster | 256 × 256 px | one card |
| Films of fire, smoke, flames and muzzle flashes, and marks of bullets and burns (two WebP files, 530 KB) | 2560 × 2048 px, half on low and medium | 32 pictures a film |
| Elm crown / poplar crown | 176 / 140 triangles near | pivot at the trunk base |
| Balcony | 84 triangles | pivot at the wall, on the slab |

## Prompts for external tools

Optional. Use them only to replace a code-drawn asset, and keep the budgets above.

- **Vehicle, 3D:** “Low-poly 1980s Central Asian four-door sedan, crisp bevelled panels, flat colour materials, separate wheels and body, under 3,000 triangles, no logos, neutral pose, front facing +Z, pivot on the ground.”
- **Resident, 3D:** “Stylized low-poly young Kazakh man, 1.82 m, bomber jacket and cap, flat colour materials, one skinned mesh, arms hanging down, under 4,000 triangles.”
- **Landmark, 3D:** “Stylized low-poly 11th century brick mausoleum with a pointed arch portal and carved terracotta tiles, warm limestone and turquoise accents, under 12,000 triangles, pivot at ground centre.”
- **Paving, image:** “Seamless top-down texture of worn concrete pavers in running bond, 20 by 40 cm, warm limestone and grey, moss in some joints, even light, no shadows, 1024 × 1024.”
- **Billboard, image:** “Vintage travel poster of Taraz, snowy Alatau mountains, turquoise dome, golden evening light, flat shapes, palette F2B04A C4532D 1FA6A8 1B2140 E9DCC3, no text, 2:1.”
