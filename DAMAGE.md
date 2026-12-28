# Crashes and damage

Every blow bends the car where it was struck, as deep as its energy reaches, and stays. There are no damaged models that are swapped in. Two crashes never look the same, and the way a car drives follows from what is broken on it. BeamNG.drive was the reference for the feel only: the simulation here is a small one, made to run for a whole street at once.

![Crushed corner, a pole, a door torn off, a crushed tail, a dented roof, a hood up in steam, a lost wheel, a bus](screenshots/damage.jpg)

## From the blow to the dent

1. **Contact** (`contact.ts`). Walls, houses, trees, lamps, trains, other cars and hard landings all end up in one description: where, in which direction, how fast against each other, how fast along each other, and the outline of the obstacle. A tree is a pole of 50 cm, a lamp one of 20 cm.
2. **Energy** (`strike` in `crash.ts`). Half the shared mass times the speed squared, less what bounces back. A blow past the middle turns the car and leaves less for the metal. A heavy car against a light one shares the energy by their masses.
3. **Depth.** The body resists with a certain force from the first centimetre on and with more for every further one, the rule that crash investigators use. A pole has a narrow front, so the same energy goes much deeper than against a wall.
4. **The cage** (`cage.ts`). Up to 272 nodes joined by beams. The nodes next to the obstacle are pushed in, then the beams pull at their neighbours. Metal folds easily and hardly stretches, so a crushed corner drags the hood and the fender along, while the cell around the people stays stiff. What is left when it has come to rest stays, and the next blow starts from there.
5. **What springs back.** Below 1.1 cm all of it: a knock at walking pace leaves nothing. A deeper dent comes back by about 7 %, at most 2 cm.

| Kind of metal | Force at the first centimetre, per metre of width | More for every metre further in |
| --- | --- | --- |
| Nose | 46 kN | 430 kN |
| Tail | 38 kN | 340 kN |
| Flank | 22 kN | 300 kN |
| Roof | 16 kN | 330 kN |

The numbers are for 1 450 kg. Heavier vehicles are stronger.

| Depth of the dent | What happens |
| --- | --- |
| Under 3.5 cm | Scratches, bare metal where it slid along |
| Up to 14 cm | Bent panels, blind lamps, cracked glass, a mirror gone |
| Up to 36 cm | Crushed bodywork, a hanging bumper, a hood that is no longer locked, bent wheels, a leaking radiator |
| More | Doors, lids and wheels come off, the engine dies |

## What breaks

**Parts** (`anatomy.ts`): both bumpers, hood, trunk, two doors, two mirrors, four lamps, spoiler, taxi sign or light bar, four wheels. Each has its own place, size, mass and two limits. At the first the mount gives way: a bumper hangs from one end and drags sparks, a hood flutters and stands up in the wind, a door is stuck in its frame or swings. At the second the part flies off.

**Loose parts** (`loose.ts`) are bodies of their own with weight, spin, bounce and friction. They fall, roll, slide, come to rest and can be driven into. Thirty at most: the one that matters least makes room.

**Glass.** The windscreen is laminated. It gets a web of cracks around the place of the blow, struck again the cracks run on, and in the end it falls out. Side and rear windows burst into crumbs. A door takes its window along. Bullets make holes with cracks around them.

**Tyres** lose air slowly after a sharp blow and at once when they are shot. The bare rim throws sparks.

## How it drives

A sound car drives exactly as before: `stepVehicleKinematics` gets nothing but ones and zeros. The rest is worked out by `handicapOf` in `state.ts`.

| Broken | Effect |
| --- | --- |
| Engine | Down to 30 % of its power and 45 % of the top speed, below 12 % health it stops for good |
| Radiator | Steam, then the engine gets hot. Gently driven it holds, at full throttle without water it wears out |
| Bent wheel | Pulls to its side, less grip, more resistance |
| Flat tyre | Less grip, slower, pulls to its side |
| Lost wheel | The body sits on the ground at that corner, 28 % less grip, strong pull, sparks |
| Crushed nose or flank | The collision outline shrinks with it, so a car stands closer to the wall that it has hit |

The workshop repairs everything. Damage is not saved with the game.

## How it is drawn

- **Only what is hurt.** Sound cars share three models of their kind. A car that is damaged gets a model of its own: a fine one within 58 m, with 10 to 13 thousand vertices, and one with 3 to 4 thousand further away.
- **Only where it is hurt.** The vertices lie in the order of the cells of the cage. A blow marks the cells it has moved, and only these vertices, their normals and their neighbours are worked out again and sent to the graphics card. A sedan against a pole moves about a fifth of them.
- **On top of the cage** every blow leaves its print: flat behind a wall, narrow around a pole, with folds behind it. The metal gives way within a tenth of a second, a little too far, and springs back.
- **Never more than 2 ms in a frame.** A pile-up is spread over several frames, the car of the player first, then the nearest. The old shape stays until the new one is ready.
- **Scratches, bare metal, cracks and soot** are drawn in the shader. The strength of each scratch is stored with the vertex.
- **Everything in one call.** All vehicles, bent or not, and all loose parts are one `BatchedMesh`. Each has a row in a small table with its colour, lamps, doors, wheels and cracks.

| | Low | Medium | High | Ultra |
| --- | --- | --- | --- | --- |
| Cars with a fine model | 4 | 6 | 10 | 12 |
| Cars with a simple one | 8 | 14 | 20 | 24 |

**Esc → Параметры → Графика → Подробные настройки → Детальность повреждений** changes this alone. The simulation is the same at every level.

## What you see and hear

`vfx/crashes.ts` follows the numbers of the simulation: sparks fly the way the car slides, chips have the colour of the paint, a wall gives dust and a tree bark, a torn radiator steams as long as there is water. The sounds in `sound/voices.ts` are worked out from numbers like all others: crunch, tearing, glass, a creaking mount, a slammed lid, scraping that lasts as long as the contact. The camera shakes with the change of speed.

## Files

| In `src/game/damage/` | |
| --- | --- |
| `anatomy.ts` | Parts and panes of every vehicle, sizes, masses, limits |
| `cage.ts` | Nodes and beams, where an obstacle touches, how the body gives way |
| `crash.ts` | From the blow to dent, parts, glass and machinery |
| `contact.ts` | Walls, poles, trains, cars, landings |
| `loose.ts` | Parts that have come off |
| `wear.ts` | What goes on afterwards: water, heat, air, swinging doors, burning out |
| `state.ts` | What is broken, and what that does to driving |

`src/game/cars/` draws it: `kit.ts` the models, `dense.ts` the one that can be bent, `bend.ts` from the blows to the shape, `paint.ts` the shader, `fleetView.ts` everything together. Tests are in `damage/damage.test.ts` and `cars/cars.test.ts`.
