# Performance

What was slow, what was done about it, what came of it, and what could not be measured here. [Русская версия](PERFORMANCE-RU.md)

**In short.** The processor spends 45 % less time on a frame, the slowest frames are 37 % shorter, there are 2.8 times fewer draw calls and half as much garbage. 2.3 MB are downloaded before the game starts instead of 13.2. The map, the controls and the rules are the same.

**There are no frames per second in the tables.** The measurements were made on a server without a graphics card, so neither the frame rate nor the time of a real card is known there. The game shows both on your computer: **F3**, or **Esc → Параметры → Графика → Подробные настройки → Замер скорости**, a drive through nine scenes that ends with a table.

## What was slow

| Place | How it was | Why it shows |
| --- | --- | --- |
| Sky reflections | Every 4.5 seconds the graphics card worked them out again within one frame. That costs 1.5 times as much as a whole picture of 1280 × 720 | A regular stutter |
| The city | 250 to 550 draw calls in a frame, up to 650. Every kind of house, lamp or tree had a mesh for every square of 256 m, some 3 500 in all | The processor is busy with commands for the graphics card |
| Camera | A ray from the camera to the walls went through all triangles of the houses around: 2.3 ms on average | Up to a third of the frame in a pursuit |
| Garbage | 0.8 to 1.9 MB of new objects in every frame | Pauses of the garbage collector |
| Whatever happens for the first time | The figure of a new passer-by was sewn in the middle of a frame, up to 20 ms. Two shaders were compiled during play | A stutter at the worst moment |
| Distant traffic | Cars 300 metres away were worked out like those next to you | Work for nothing |
| Loading | 18.8 MB of code, because all songs and pictures were inside. Shaders were compiled one after the other | A long wait |
| Memory | Pictures of buildings never left the graphics card | 311 MB after 15 minutes, and growing |

Checked and not slow: cars against each other, the river, distant particles. Pixels hidden behind houses cost 0 to 2 % of the picture.

## What was done

**Drawing**
- All vehicles and all parts that have come off are one draw call. So are the roads.
- Every thing of the city (a house, a balcony, a lamp, a tree, a bench) is one long list. Each frame only the copies that can be seen are put into it: first whole squares of the city are left out, then single things.
- Shadows have lists of their own, which are shorter. The far shadow map is only redrawn when the sun or the player has moved.
- The river mirrors the city only while a bit of it is on the screen.
- Sky reflections are painted in 43 small steps, one in a frame.

**Levels of detail**
- Three models for cars and two more that can be bent, two for trees, three for people, two for the city. The border lies 7 % further out in one direction than in the other, so nothing flickers.
- Things are seen further than before: balconies up to 340 m instead of 260, leafy trees up to 260 m instead of 150.

**Streaming**
- The city is divided into squares of 256 m. The models and signs of 127 landmarks, shops and bridges come to the graphics card four seconds before the player gets there, one in a frame. Those not seen for the longest time leave when 40 MB are used up.
- Ground, roads and the far city are always there. Nothing disappears under the wheels.

**Physics and traffic**
- Walls, poles and trees lie in a grid, and a car only checks those around it. Cars are compared with each other by distance first, which costs next to nothing for 50 to 90 of them. Parked cars sleep until something touches them.
- A frame longer than 1/30 s is split into two steps. Checked: at 270 km/h and 20 frames a second nobody gets through a fence or a pole.
- Traffic further away than 90 m thinks in every fourth frame, beyond 200 m in every eighth. The police and everything nearby always do.
- Passers-by in the distance walk along a path that is known beforehand and decide nothing.

**Dents**
- Only the vertices that are concerned are worked out again, for about 2 ms in a frame at most. A damaged car gets a model of its own, those of others do not change. See [DAMAGE.md](DAMAGE.md).

**Processor and memory**
- Rays of the camera and of bullets go through columns over the ground: 0.02 ms instead of 2.3. A test makes sure that the answers are the same.
- The most frequent calculations no longer create objects.
- One list of 22 000 walls for the game, the map and the shops instead of a copy for each.
- The vertices of vehicles take 28 bytes. The maps of the ground, 23 MB, leave the memory once they are on the graphics card.

**No stutter**
- Behind the loading screen a crash, some shots and a blast take place once, unseen. After that the first real crash does not stop the picture.
- All shaders are compiled before the game starts. Figures and the models that can be bent are made ready bit by bit on the title screen.

**Loading**
- Songs, photos and the backdrop of the intro are files of their own and load when they are needed. The single-page edition still has everything inside.
- Shaders compile while the city is being built. Six packages that nothing used are gone, and so is dead code.

## Windows: a fault that does not show on Linux

Everything above was tested on Linux only. On Windows the browser draws through Direct3D, and there the game was slow even with a strong graphics card. The reason was the shader of smoke, fire and sparks: it read the shadow map in a way that the compiler of Windows does not accept for corners. These effects were not drawn at all, and the shader was compiled again for every attempt, three times in a row. The graphics card was waiting all the while.

The game is now tested in Chrome 131 for Windows, too: Direct3D 11, the compiler of Microsoft, run with Wine. There is no graphics card, so the numbers are good for comparing only. The same scenario, 33 seconds, High, 640 × 360:

| | Before | Now |
| --- | --- | --- |
| Shader compilations that failed | 171 | **0** |
| Time spent on them | 21.5 s | **0 s** |
| Pictures drawn | 18 | **138** |
| Stop when the level changes, High → Medium | 2.1 s | **0.7 s** |
| Medium → Low | 6.0 s | **0.7 s** |
| Low → High | 1.6 s | **0.8 s** |

- The shaders of a new level are compiled in the background while the old level goes on drawing. That matters because "Auto" lowers the level just when the game is slow already.
- Direct3D can now skip samples of the shadow maps that are not needed. Not a single pixel of the picture has changed.
- The name of the graphics card comes from the very canvas that draws the game. On a laptop with two cards it could be the wrong one before. **Esc → Параметры** shows it. If the game was given the card inside the processor, the title screen explains how to turn on the other one.
- When the browser loses the graphics card, the game saves the progress, pauses and paints everything again, one level lower. If the picture is not back after six seconds, there is a button to restart. The loss itself did not happen here, so its cause is not known.

All 208 shaders of the four levels were also compiled and drawn with the library of Chrome 150. A test keeps this fault from coming back.

## Measurements

Nine identical scenes, the old version (`bac90db`) and the new one in turn on the same machine, twice each, level High. The time of the processor covers the game, the preparation of the picture and the commands for the graphics card. While it is measured everything is drawn with zero vertices, so the software renderer does not get in the way.

| Scene | Average, ms | 95 % of frames below, ms | Slowest 1 %, ms | Draw calls | Triangles, thousand | Garbage per frame, KB | Memory of the game, MB | Graphics card, MB |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| City centre | 5.0 → **3.1** | 6.8 → **4.3** | 11.7 → **9.4** | 337 → **124** | 552 → **380** | 884 → **481** | 184 → **156** | 179 → **188** |
| Full speed | 6.9 → **3.4** | 9.8 → **4.7** | 21.6 → **7.5** | 474 → **185** | 696 → **513** | 1123 → **497** | 200 → **158** | 204 → **197** |
| Dense traffic | 8.2 → **3.5** | 9.8 → **4.8** | 13.7 → **7.4** | 552 → **200** | 804 → **647** | 1202 → **503** | 222 → **159** | 234 → **209** |
| Pursuit | 5.9 → **3.2** | 7.9 → **4.6** | 11.9 → **7.1** | 308 → **98** | 440 → **342** | 1183 → **564** | 227 → **162** | 246 → **210** |
| 14 cars crash every second | 7.9 → **6.2** | 10.2 → **9.0** | 14.2 → **12.3** | 498 → **155** | 718 → **707** | 1709 → **917** | 228 → **167** | 256 → **210** |
| Blasts and shots | 9.4 → **4.4** | 12.8 → **7.1** | 18.4 → **11.2** | 495 → **153** | 661 → **650** | 1898 → **833** | 197 → **160** | 193 → **181** |
| Night drive | 5.1 → **2.9** | 7.0 → **4.3** | 11.8 → **8.5** | 266 → **99** | 451 → **282** | 810 → **411** | 203 → **161** | 201 → **183** |
| The whole city from above | 5.0 → **2.5** | 6.4 → **3.2** | 10.4 → **7.8** | 320 → **116** | 468 → **301** | 817 → **382** | 206 → **162** | 208 → **187** |
| Fast turn of the camera | 6.0 → **3.3** | 8.3 → **4.3** | 14.2 → **6.6** | 361 → **148** | 600 → **453** | 805 → **549** | 209 → **163** | 253 → **215** |

| Loading (build for a server) | Before | After |
| --- | --- | --- |
| Code that is needed before the start | 18.8 MB | **3.5 MB** |
| Downloaded before the first picture | 13.2 MB | **2.3 MB** |
| Code is there at 30 Mbit/s | 4.2 s | **0.6 s** |
| First picture at 30 Mbit/s, software renderer | 19.0 s | **14.1 s** |
| Build the city and the scene, processor | 2.9 s | **2.4 s** |
| Memory of the game after the start | 202 MB | **182 MB** |

| Goal | Budget | What the processor takes of it now |
| --- | --- | --- |
| 60 frames a second | 16.67 ms | 19 to 54 % (95 % of frames), up to 74 % in the slowest 1 % |
| 90 | 11.11 ms | 28 to 81 % (95 % of frames), up to 111 % in the slowest 1 % |
| 120 | 8.33 ms | 38 to 107 % (95 % of frames), up to 148 % in the slowest 1 % |

This is the processor of this machine only. The graphics card works at the same time, and more often than not it decides.

**15 minutes without a break** (54 000 frames in a row: driving, traffic, pursuits, crashes and blasts in eleven streets, rain, snow, fog, two days on the clock). There were no errors.

| Minute | Memory of the game, MB | Graphics card, MB | Meshes on it | Textures on it |
| --- | --- | --- | --- | --- |
| 1 | 220 → **164** | 246 → **196** | 1010 → **329** | 468 → **135** |
| 5 | 241 → **173** | 289 → **210** | 1406 → **405** | 629 → **153** |
| 10 | 248 → **174** | 300 → **211** | 1522 → **406** | 676 → **154** |
| 15 | 251 → **176** | 311 → **211** | 1631 → **434** | 724 → **170** |

## Which settings to choose

Start with «Авто»: the game picks a level and lowers the resolution when it gets slow. To choose by hand:

| Computer | Level |
| --- | --- |
| Phone, integrated graphics by Intel or AMD | Medium. Below 60 frames: resolution 80 %, or Low |
| Ordinary graphics card (GTX 1060, RX 580 and later) at 1080p | High |
| Strong card (RTX 3070 and later) | Ultra |
| Slow processor, strong card | High, with traffic and passers-by on low |

This is where to start, not something that was measured. Check it on your computer with F3 or the measuring drive.

What each setting saves compared with High, as a share of the whole picture in the software renderer (a graphics card has other shares, the order is similar):

| Setting | Time of the picture |
| --- | --- |
| Level Low | −56 % |
| Resolution 67 % | −28 % |
| Shadows off | −27 % |
| Level Medium | −22 % |
| Plants low | −10 % |
| Shadows medium | −7 % |
| View distance low | −5 % |
| No post−processing | -5 % |
| Fast edges instead of MSAA 4x | −4 % |
| No shade in corners | −2 % |
| No reflections | −2 % |
| Textures low | 0 % |
| Level Ultra | +15 % |

## What is not there, and why

- **Occlusion culling** exists for the river only. Hidden pixels cost 0 to 2 %, because ground and sky are drawn last anyway. There is next to nothing to gain.
- **KTX2, Draco, Meshopt.** There is nothing to compress: models and textures are made by code, not loaded from files.
- **Web Workers.** Long work is cut into pieces of 1.5 ms. After that the measurements showed no long calculation that would be worth another thread.
- **Baked light.** The sun moves, and cars and people throw shadows, so only what never changes is baked: light of the lamps on the ground, shade at the foot of walls, relief of materials.

## What still limits it

- On a weak graphics card the number of pixels decides. Lower the resolution first.
- The most expensive frames now belong to heavy crashes and blasts next to the camera. They show dented cars, splinters and steam that were not there before. In the software renderer the picture of a large crash takes 40 % longer than in the old version, one with blasts 17 %. The other scenes are 4 % faster on average. On a weak graphics card the setting «Детальность повреждений» helps.
- The first start on a new computer takes longer: the driver compiles about a hundred shaders.
- The memory of the graphics card in F3 is an estimate, browsers do not tell. Not every browser tells the time of the graphics card.

## F3

![The panel behind F3](screenshots/f3.jpg)

The picture was taken on a server without a graphics card, which is why there are so few frames. The upper part is measured, the lower one estimated. Red is over the budget of 60 frames a second. `?stats` in the address opens the panel at once.
