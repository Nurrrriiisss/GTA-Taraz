# Taraz Explorer models

The 25 binary glTF 2.0 files are snapshots of the same meshes used in the game. All materials, colors and printed signs travel inside each file. Units are metres with Y up and the model facing +Z. In Blender, choose File → Import → glTF 2.0 and select a GLB. Switch to Material Preview to see the colors.

- **Vehicles** contains the bus, sedan, taxi, SUV, GT, police cruiser, hatchback, pickup, marshrutka, delivery truck, track racer, ambulance, motorbike and BMX. Turn the front steering pivots around local Y. Spin the wheels around their own X axes. The sprung body is a separate group.
- **People** contains Nurislam, Dimash, Bekzat, Damir, the officer and six city residents. Each one is a single mesh with a skeleton of 23 joints and smooth skin weights, standing at ease. Four loops come along as animations: Idle (3 s), Walk (1.4 m/s), Jog (6.2 m/s) and Sprint (10.8 m/s). The figure stays on the spot, so move it at that speed to keep the feet from sliding. In the game itself the movement is worked out frame by frame, see [MOTION.md](../MOTION.md).

The viewer exports the visible model alone. The turntable, shadows, name tags and temporary gameplay effects are excluded. Replacing a GLB on disk has no effect on the running game.

| Source | Purpose |
| --- | --- |
| ../src/game/sculpt.ts | Geometry builder with vertex colors |
| ../src/game/fleet.ts | Vehicle profiles, signs, chassis, wheels, steering and lamps |
| ../src/game/tarazMapData.ts | Dimensions, paint, mass and handling |
| ../src/game/people.ts | Faces, hair, clothing, uniforms and bags |
| ../src/game/motion/ | Skeleton, skin and all movements |
| ../src/game/motion/extras.ts | Light figures for the distant crowd |
| ../src/game/TarazWorldEngine.ts | Wheels, doors and lighting |
| ../scripts/studio/viewer.ts | Turntable and individual GLB export |

To refresh the models after an edit, run npm run showroom from the project root. Open dist/Taraz-Model-Studio.html, select the changed asset and use Export GLB to replace the corresponding snapshot.
