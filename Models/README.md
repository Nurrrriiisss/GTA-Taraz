# Taraz Explorer models

The 23 binary glTF 2.0 files are snapshots of the same meshes used in the game. All materials, colors and printed signs travel inside each file. Units are metres with Y up and the model facing +Z. In Blender, choose File → Import → glTF 2.0 and select a GLB. Switch to Material Preview to see the colors.

- **Vehicles** contains the bus, sedan, taxi, SUV, GT, police cruiser, hatchback, pickup, marshrutka, delivery truck, track racer and ambulance. Turn the front steering pivots around local Y. Spin the wheels around their own X axes. The sprung body is a separate group.
- **People** contains Nurislam, Dimash, Bekzat, Damir, the officer and six city residents. The torso, head, arms, forearms, thighs and shins are rigid parts with local pivots. Use the named transform nodes to pose them. The GLBs contain a static pose without skin weights, a bone skeleton or animation clips. The engine animates the parts at runtime.

The viewer exports the visible model alone. The turntable, shadows, name tags and temporary gameplay effects are excluded. Replacing a GLB on disk has no effect on the running game.

| Source | Purpose |
| --- | --- |
| ../src/game/sculpt.ts | Geometry builder with vertex colors |
| ../src/game/fleet.ts | Vehicle profiles, signs, chassis, wheels, steering and lamps |
| ../src/game/tarazMapData.ts | Dimensions, paint, mass and handling |
| ../src/game/people.ts | Faces, hair, clothing, uniforms, bags and joints |
| ../src/game/crowd.ts | Reduced-detail instanced walkers for the city |
| ../src/game/TarazWorldEngine.ts | Character movement, wheels, lighting and chase camera |
| ../scripts/studio/viewer.ts | Turntable and individual GLB export |

To refresh the models after an edit, run npm run offline and then npm run showroom from the project root. Open dist/Taraz-Model-Studio.html, select the changed asset and use Export GLB to replace the corresponding snapshot.
