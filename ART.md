# Graphics of Taraz Explorer

Third-person open world on Three.js and WebGL 2. Style: stylized low-poly models with physically based light, in the golden hour of the Silk Road. Everything is drawn by code. There are no texture downloads and no extra packages.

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
- **Camera.** Third person, 55° on foot and 56 to 70° in a car. A cool rim light from behind and contact shade under the feet separate people and cars from the ground.
- **Roads stay darker than pavements** in every weather. Snow covers yards and roofs and leaves the carriageway readable.
- **Key light.** Sun or moon, never both. They change over at 5:24 and 19:18 while the light is out. The sun's path is staged so it reaches the station front, so it is not astronomically correct. The mountains do stand in the south, as in the real city.

Hours, colours, light power, exposure and haze are one table in `src/game/render/palette.ts`.

## Modules in `src/game/render/`

| File | Job |
| --- | --- |
| `palette.ts` | The five colours and the look of every hour |
| `quality.ts` | Low, medium and high tiers, automatic choice, frame budget |
| `atmosphere.ts` | Rain, puddles, snow, grime and street lamp light on every lit material |
| `land.ts` | Map of paving, greenery, lamp light and free ground, painted once from the street data |
| `surfaces.ts` | Asphalt, pavers with kerbs, lawns, yards and the river |
| `facades.ts` | Panel, brick and plaster blocks, village houses, roofs, balconies |
| `greenery.ts` | Elms, pyramid poplars, grass around the camera |
| `sky.ts`, `mountains.ts` | Clouds, sun, moon, stars, the snowy Alatau, sky reflections |
| `effects.ts` | Smoke, sparks, fire and the mission beacons |
| `post.ts` | Contact shade, sun haze and shafts, bloom, film curve, colour grade |
| `meter.ts` | Frame meter |

`atmosphere.ts` extends the shader chunks of Three.js, so a new model gets rain, snow and lamp light without any setup. It relies on Three.js 0.187. Check it after an upgrade.

## Performance

Target: 60 frames a second, 16.7 ms.

| | Low | Medium | High |
| --- | --- | --- | --- |
| Shadow map | off, painted shade | 2048 | 4096 |
| Contact shade, taps | off | 7 | 12 |
| Bloom / sun shafts | off / off | on / off | on / on |
| Multisampling | off | 2× | 4× |
| Blocks drawn to | 530 m | 560 m | 700 m |
| Balconies and chimneys to | 110 m | 180 m | 280 m |
| Leafy trees to, then plain crowns | 45 m | 90 m | 150 m |
| Grass tufts | 0 | 5 000 | 14 000 |

- **Budget per frame:** 700 draw calls and 1.5 million triangles, shadow pass included.
- **Batching.** Houses, trees, lamps and details are instanced per 256 m district. A district is one draw call per material. Particles are one draw call.
- **Culling.** Districts leave the frame by frustum and by distance. The haze is tuned to hide a district just before it is dropped.
- **Adaptive.** On «Авто», the game first lowers the resolution when frames take longer than 26 ms. If that is not enough it moves down one tier.
- **Settings.** Esc → Параметры → Графика. `?gfx=low`, `medium` or `high` forces a tier for one visit.
- **Frame meter.** Add `?stats` to the address. Values over budget turn red.

## Asset manifest

The game runs without any of these files. The GLBs in `Models` are snapshots for Blender or for an artist who wants to replace a code-drawn model. Units are metres, Y is up, the front faces +Z.

**Vehicles.** Pivot on the ground at the centre of the wheelbase. Budget 3 000 triangles and 12 materials. Named parts: `Suspended body`, `Wheel …`. Animated in code: suspension, steering, wheel spin, brake lights, sirens.

| File in `Models/Vehicles` | Triangles | Width × height × length |
| --- | --- | --- |
| silk_sedan.glb | 2 480 | 2.40 × 1.45 × 4.62 |
| hatch_sport.glb | 2 528 | 2.36 × 1.48 × 4.27 |
| tolebi_gt.glb | 2 632 | 2.45 × 1.32 × 4.70 |
| silk_racer.glb | 2 608 | 2.54 × 1.19 × 4.80 |
| taraz_taxi.glb | 2 760 | 2.36 × 1.65 × 4.47 |
| patrol_cruiser.glb | 2 532 | 2.43 × 1.69 × 4.72 |
| steppe_suv.glb | 2 792 | 2.61 × 1.92 × 4.99 |
| steppe_pickup.glb | 2 652 | 2.61 × 1.85 × 5.07 |
| marshrutka_van.glb | 2 518 | 2.56 × 2.12 × 4.97 |
| bazaar_delivery.glb | 2 472 | 2.65 × 2.25 × 5.22 |
| taraz_ambulance.glb | 2 536 | 2.61 × 2.39 × 5.22 |
| city_bus.glb | 2 900 | 2.91 × 3.24 × 9.92 |

**People.** Pivot on the ground between the feet, 1.82 to 1.84 m tall. Budget 3 800 triangles and 3 materials. Rigid parts on local pivots, no skin weights. Animated in code: idle, walk, run, sit, swim, ride, aim, four fighting styles, falls.

| File in `Models/People` | Triangles |
| --- | --- |
| nurislam.glb | 3 580 |
| dimash.glb | 3 537 |
| damir.glb | 3 524 |
| bekzat.glb | 3 636 |
| officer.glb | 3 450 |
| citizen_amber, burgundy, navy, sand, slate, teal | 3 112 to 3 256 |

**Drawn at start**

| Asset | Size | Repeats every |
| --- | --- | --- |
| Land map | 2048 × 1402 px | once, 5 520 × 3 780 m |
| Asphalt, pavers, turf (slope, tone, mask) | 512 × 512 px each | 2.3 m, 3.2 m, 2.9 m |
| Mountain panorama | 2048 × 208 px | once around the horizon |
| Cloud noise | 256 × 256 px | — |
| Leaf cluster | 256 × 256 px | one card |
| Elm crown / poplar crown | 176 / 140 triangles near | pivot at the trunk base |
| Balcony | 84 triangles | pivot at the wall, on the slab |

## Prompts for external tools

Optional. Use them only to replace a code-drawn asset, and keep the budgets above.

- **Vehicle, 3D:** “Low-poly 1980s Central Asian four-door sedan, crisp bevelled panels, flat colour materials, separate wheels and body, under 3,000 triangles, no logos, neutral pose, front facing +Z, pivot on the ground.”
- **Resident, 3D:** “Stylized low-poly young Kazakh man, 1.82 m, bomber jacket and cap, flat colour materials, rigid separate head, torso, arms and legs, T-pose, under 3,800 triangles.”
- **Landmark, 3D:** “Stylized low-poly 11th century brick mausoleum with a pointed arch portal and carved terracotta tiles, warm limestone and turquoise accents, under 12,000 triangles, pivot at ground centre.”
- **Paving, image:** “Seamless top-down texture of worn concrete pavers in running bond, 20 by 40 cm, warm limestone and grey, moss in some joints, even light, no shadows, 1024 × 1024.”
- **Billboard, image:** “Vintage travel poster of Taraz, snowy Alatau mountains, turquoise dome, golden evening light, flat shapes, palette F2B04A C4532D 1FA6A8 1B2140 E9DCC3, no text, 2:1.”
