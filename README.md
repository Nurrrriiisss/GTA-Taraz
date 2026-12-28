# GTA-Taraz
3D open-world GTA-style driving and mission simulator set in Taraz, Kazakhstan with realistic vehicle drift physics, city landmarks, and Google Satellite Map integration.

![Weapons, crew wars, shops, bikes, parachute and weather](screenshots/features.jpg)

[Русская версия](README-RU.md) · [How the map matches the real city](MAP.md) · [Graphics and art direction](ART.md) · [How people move](MOTION.md) · [Fire, smoke and shots](EFFECTS.md) · [Crashes and damage](DAMAGE.md) · [Performance](PERFORMANCE.md)

## Play

Download **Taraz-Explorer.html** (open the file on GitHub, then press **Download raw file**) and open it in a desktop browser with WebGL 2. Choose **Start story** or press Enter. The title screen provides the user gesture for Web Audio. All artwork and the city are inside the HTML. No server or map key is required to play with the built-in radar.

## Run from source

Needs Node.js 20.19 or newer.

```bash
npm install
npm run dev       # play at http://localhost:3000
npm test          # automatic tests
npm run release   # one-file game in dist/Taraz-Explorer.html
```

## Graphics

![Before on the left, after on the right](screenshots/graphics.jpg)

The game picks a quality tier for your GPU. If frames get slow it first draws fewer pixels, then lowers the tier. Change it under **Esc → Параметры → Графика**. Below the four levels, **Подробные настройки** changes fifteen items one by one: resolution, shadows, view distance, textures, edges, plants, traffic, passers-by, particles, reflections, post-processing, damage and a frame limit. Effects, colours, modules and the asset manifest are in [ART.md](ART.md).

**F3** shows frames per second, the slowest hundredth of them, processor and graphics card times, draw calls, memory and more. What was slow, what was done about it and the measurements are in [PERFORMANCE.md](PERFORMANCE.md).

**A laptop with two graphics cards?** Windows often gives a browser the weak one inside the processor. The game then says so on the title screen. To change it, open Windows Settings → System → Display → Graphics, choose your browser, Options → High performance, and restart the browser.

## Move

![Sprint, leap, kick, getting in, car hit, arrest, conversation, reversing](screenshots/motion.jpg)

| Keys | On foot |
| --- | --- |
| **W A S D** | Jog, turn, step back. While aiming, **A** and **D** step sideways |
| **Alt** | Walk. On a touch screen push the stick lightly |
| **Shift** | Sprint |
| **Space** | Jump. With **B** held it is a dodge: back, or to the side of **A** or **D** |
| **F** | Get into the nearest vehicle, and out again |
| **Z** | Sit on a bench or on the ground |

Nurislam has weight. He needs a moment to reach full speed and a few steps to stop from a sprint, and a high landing takes the breath out of him. He walks to the driver’s door, opens it and sits down. Any movement key calls that off. Above 20 km/h **F** throws him out of the car, and he rolls until he can get up. Friends ride along in their own seats, and the driver of a stolen car leaves by the other door. How it works and how to add movements is in [MOTION.md](MOTION.md).

## Fire, smoke and shots

![Explosion, fire in the river, burnout, backfire, muzzle flash, bullets on a car, spray in the rain, engine on fire](screenshots/effects.jpg)

Explosions play in four stages, from the flash to a wreck that burns for twenty seconds and leaves the road black. Exhaust follows the revs, sports cars spit fire between gears, and a damaged engine steams, smokes and finally burns. Hold **W** and **Space** for a burnout. Bullets answer by material: sparks from metal, cracks in glass, splinters from wood, rings on water. Every sound comes from its place and echoes off the houses. The four levels **Low**, **Medium**, **High** and **Ultra** are under **Esc → Параметры → Графика**. How it works and how to add effects is in [EFFECTS.md](EFFECTS.md).

## Crashes

![Crushed corner, a pole, a door torn off, a crushed tail, a dented roof, a hood up in steam, a lost wheel, a bus](screenshots/damage.jpg)

Metal bends where it was struck, as deep as the energy of the crash reaches, and stays that way. A pole leaves a narrow notch, a wall a flat nose. Bumpers hang and drag sparks, hoods fly up, doors stick in their frames or come off, windscreens crack, side windows burst. A torn radiator steams until the engine gets too hot, a bent wheel pulls to its side, a flat tyre slides, and a car can lose a wheel or its engine for good. Traffic, police and parked cars take damage by the same rules. The workshop repairs everything. How it works is in [DAMAGE.md](DAMAGE.md).

## Drive Route 08

Leave Platform 1 through the station hall. Look left across the square for the teal and gold bus with **08 ТАРАЗ • ВОКЗАЛ** on its destination board. Walk up to either door and press **F**. Steer with **A/D**, accelerate with **W**, brake or reverse with **S**, and use **F** again to step out. **C** selects the wide camera. The route number is fictional. A second bus drives in regular traffic. Both appear as teal and gold icons on the radar.

## Police in Taraz

| Stars | What changes in the game |
| --- | --- |
| 1 | Officers pursue and try to arrest you on foot or at the door of a stopped vehicle. They do not shoot. |
| 2 | Armed patrols can fire. The red **Taking aim** bar shows the time before a shot. Walls and vehicles block the shot. |
| 3 | On a wide road, patrols can set up a roadblock ahead of a moving car. Look for the yellow striped radar icon and distance in metres. |
| 4 | Arlan tactical vans join the chase. Backup can approach from ahead. |
| 5 | Sunkar interceptor SUVs arrive. Officers take aim faster. |
| 6 | Qorgan carriers reinforce the patrols. Up to four pursuit vehicles, one roadblock and five officers can respond. |

During **Searching**, the dashed radar circle marks the last reported location. Stars start to drop after 4.5 seconds out of sight. If a unit spots you again, the search bar resets. A star pickup removes one level. Repainting at Tulpar Garage suspends the pursuit for six seconds. Another offence during the countdown brings the previous heat back.

The unit names and response rules are fictional. Adjust thresholds, caps, speeds and vehicle handling in `src/game/response.ts`. Officer movement, sight checks, arrest timing and checkpoints live in `src/game/police.ts`. Run `npm test` to check these rules.

## Model Studio

Open **Taraz-Model-Studio.html** directly. Select **Vehicles** or **People**, then use the list or the arrow keys. Drag to orbit, scroll or pinch to zoom, or turn on **Rotate**. The home icon restores the camera. **Export GLB** downloads the current asset with its textures. The same 25 ready-to-import models are in **Models**. People come with their skeleton and four loops: idle, walk, jog and sprint.

The game builds all models in memory from the TypeScript sources, so the portable game still runs without extra files. To change the game models, edit the sources listed in [Models/README.md](Models/README.md).

## The train to Taraz

Choose **Start story**. Nurislam and Dimash leave QAIRU, ride south and step off coach 02 at Taraz Railway Station. The 64-second opening plays Steppe Riders, one of the game's own tracks. Press **V** to mute or unmute.

| Time | Action |
| --- | --- |
| 0–3 s | Astana skyline and Nur Alem |
| 3–6.72 s | The two students head out of the QAIRU courtyard |
| 6.72–7.94 s | A passing pillar reveals the students in the passenger window |
| 7.94–13.32 s | Sunset train and route reveal |
| 13.32–18.72 s | Damir texts the students in coach 02 |
| 18.72–24.11 s | Moonlight, wind turbines and a shooting star |
| 24.11–29.50 s | Driver’s view down the tracks and through the tunnel |
| 29.50–34.90 s | Sunrise, bridge crossing and title on the first refrain |
| 34.90–40.28 s | A herd of horses gallops beside the train |
| 40.28–45.68 s | Dimash photographs the view |
| 45.68–51.07 s | Aerial shot of the train winding through farmland |
| 51.07–56.47 s | Taraz skyline and city sign |
| 56.47–59.17 s | The 3D train pulls into Taraz |
| 59.17–64 s | The coach door opens, the students step down and the camera moves behind Nurislam |

**Skip Intro**, **Esc**, **Space** and **Enter** take you to the same spot on Platform 1. Walk forward under the EXIT sign to reach the square. The sedan is still at the curb. Press **F** near it to get in. Open **M → Rail → Taraz Railway Station** for directions back. **G** invites a friend, **WASD** moves, **Shift** sprints or engages nitro, **Space** jumps or applies the handbrake, **C** changes the camera, **N** opens missions, and **Esc** or **P** pauses.

## Walk into buildings

Press **M**, choose **Interiors**, then select a building. Close the map with **M** or **Esc**. Follow the purple route and walk the dotted last section. Move between the two posts at the open entrance and press **E** near the back of the hall. Leave through the same doorway under the green exit sign.

| Place | Playable area | E interaction |
| --- | --- | --- |
| MART | Ground-floor shopping arcade with an upper gallery in view | Read the atrium directory |
| IT Lyceum | Technology showcase with computer benches and two robot models | Read the robotics exhibit |
| Достық үйі | Assembly hall with a stage, seating and hanging lights | Read the exhibition note |
| Discovery Coffee | Seating area and counter | Order coffee for ₸450 and recover up to 38 HP |

The four rooms are original, approximate interpretations. They share the street camera, collisions, NPC simulation and controls. Only the ground floor is playable. See [MAP.md](MAP.md) for references and implementation notes.

## Landmarks

Press **M → Landmarks**. Every site stands on its real map position (1 game unit is 2 m on the ground).

| Place | What to look for |
| --- | --- |
| MART | 205 m front, brown tower, ivory arch with the white ornament. Walk in |
| Достық үйі | Eight-pointed star under a shell dome on white arches. Walk in |
| Taraz railway station | Pale stone hall, terracotta wings, TARAZ / VOKZALY on the roof |
| City Akimat, Dostyk Square, Baidibek Batyr | City hall, paved square and the rider |
| Drama Theatre | Blue glass front, yellow masks |
| Central Stadium | Drive in through the south gate |
| Karakhan and Dauitbek mausoleums | Brick portals in the old park |
| Hibatulla Tarazi, Aulie-Ata and Abdykadyr mosques | Blue or turquoise domes |
| Dormition Cathedral, Tekturmas, Kone Taraz arches | See [MAP.md](MAP.md) for what is exact and what is approximate |

## On-foot combat

Click, press **Q** or tap **Punch** to strike. **F** also punches when no vehicle is available. Tap three times to chain light strikes into a finisher. **H** or the heavy button performs the selected style’s heavy attack. Punch while sprinting forward for a shove. Hold **B** for a moving guard against frontal hits. **B** and **Space** together step out of the way: back, or to the side with **A** or **D**. A punch pressed during the dodge follows at once. Hold **right mouse** or **L** to face a nearby hostile. Release, turn or sprint to drop focus. Drag the left mouse button to orbit as usual.

Press **Y** or click the style name on foot between attacks. Your camera remains free.

| Style | Three taps | H |
| --- | --- | --- |
| Street | Jab → cross → hook | Front kick |
| Boxing | Quick lead → body punch → overhand | Overhand |
| Kung fu | Palm → low kick → sweeping kick | Roundhouse |
| Kickboxing | Cross → low kick → knee | Knee |

A tap during the first or second hit’s recovery queues a single follow-up. Guard, jump or sprint away to disengage. Timing and motion are original. The linked [fighting-style comparison](https://www.youtube.com/watch?v=rnyTuswB-f8) informed the style choices. Its footage did not play during development, so the timings were tuned in the simulation.

Tune **STYLES** and **MELEE** at the top of `src/game/combat.ts`. Each move has base damage, contact time, total duration, reach, horizontal push, hit-stop and a knockdown flag. Times are seconds and distances are metres. **COUNTER** controls enemy damage, timing, block reduction and the health threshold for retreat. **DOWN_TIME** includes recovery.

## San Andreas features

Everything below is on the map under **Street life** and in the pause menu under **Крю**.

**Weapons.** Buy a pistol, SMG, shotgun, AK, rocket launcher, armor and a parachute in the two Arsenal shops. **1–7**, **Tab** or the wheel switches. Hold the right mouse button to aim and click to fire, or hold **L** to lock on and press **Q**. From a car, hold the right button and click, or press **Q** (pistol and SMG). Shooting practice tightens the aim. Cars burn, then explode after five seconds.

**Territory.** Three invented crews hold twelve districts: Talas Brothers (yours, green), Bazaar Cobras (purple) and Steppe Wolves (yellow). Put three rivals down in one district to start a war, survive three waves and it is yours. Each district pays ₸ 150 a minute and can be attacked later.

**Money.** Six businesses earn while you play (collect with **E**), two homes save the game and restore health. Vokzal Export pays for eight car models. Twenty rival tags can be sprayed over; all twenty unlock an AK and rockets.

**Vehicles.** A motorbike and a BMX: **Shift** lifts the front wheel, a hard crash throws the rider. Tuning shops sell engine stages, a bigger nitro bottle, bulletproof panels and paint. The lowrider contest on Dostyk Square is played with **WASD** or the arrows.

**Air.** The jetpack waits in Steppe Hangar: **Space** up, **Z** down, **F** drops it. A parachute opens with **Space** while falling.

**Nurislam.** Clothes change his model. Food adds fat, running and the gym remove it, and it affects sprinting and his shape. Rain, snow, fog and dust storms change the light and the grip.

**Cheats.** Press **`** (above Tab) and type a code: NAURYZ (health, armor, money), BATYR (weapons), OQSHEKSIZ (endless ammo), TYNYSH (no police), BAIQONYR (jetpack), PARASHUT, TULPAR (car), TEMIRAT (motorbike), QAR, JANBYR, TUMAN, BORAN, KUN (weather), TUN, TANGERTEN (time of day).

The code lives in `arsenal.ts`, `crew.ts`, `market.ts`, `flight.ts`, `contest.ts`, `weather.ts`, `street.ts`, `streetPlaces.ts` and `streetFx.ts`. Prices, damage, districts and shop positions are tables at the top of those files.

## Taraz FM, the built-in radio

Music starts when you arrive in Taraz. Nothing has to be attached.

**Music in this repository.** Six original Taraz FM tracks. The commercial songs used for private play-testing are not included.

- Your own songs: put MP3 files in `src/game/music/temporary` and edit the list in `src/game/temporarySongs.ts`.
- Public build: `npm run release` skips everything in that folder, so nothing private slips in. Git ignores the folder too.

Six original instrumentals follow and stay in every build.

| Song | Style |
| --- | --- |
| Tole Bi Cruise | G-funk, 93 BPM |
| Steppe Riders | Dombra beats, 112 BPM |
| Baluan Drift | Phonk, 134 BPM |
| Winter in Taraz | Lo-fi, 78 BPM |
| Talas Night | Trap, 140 BPM |
| Neon Zhibek Zholy | Synthwave, 106 BPM |

**R** turns the radio on or off, **J** plays the next song and **K** the previous one, in a car or on foot. **V** mutes everything. **Esc → Радио** has the playlist, volume, shuffle and a switch for listening on foot.

**Добавить свои MP3** adds your own files. They stay in this browser, so you add them once. Name a file `Artist - Song.mp3` to show both. Files called `audio/track1.mp3` to `audio/track4.mp3` next to the game are also picked up. Nothing is uploaded.

The songs were written in code for this game. `scripts/music/songs.py` renders them again with Python, NumPy and SciPy. The encoded files are in `src/game/music`.

## Saving

Progress is saved after every contract, side job, stunt and Silk token, and when the tab closes. The title screen then shows **Continue**, which returns Nurislam to the same street with a car nearby.

## Traffic

Up to 24 cars circulate around the player on the real street graph, 18 at the High level. They keep right, brake for people and cars, sound the horn and drive around a blocked lane. Tune this in `src/game/traffic.ts`. Cars are solid on foot and hurt at speed.

## Phones and tablets

A touch screen shows a steering stick (a light push walks), **F** (enter or leave), sprint or nitro, jump or handbrake, punch or fire, and a weapon switch. Drag the view to look around.

## Source and integration

Use Node 22.12+ and run the following commands in this folder.

```sh
npm install
npm run dev
npm run lint
npm test
npm run offline   # private build with the placeholder songs
npm run release   # public build without them
npm run showroom
```

The offline build creates `dist/Taraz-Explorer.html` and copies the optional audio folder next to it. Run the showroom build last to add `dist/Taraz-Model-Studio.html` to that folder.

The opening is integrated into the main engine. The Canvas animation and captions use the same clock as the train, platform and characters.

- `src/game/introTiming.ts` defines the shared cues in seconds.
- `src/components/IntroOverlay.tsx`, `railJourney.ts`, `intro.css` and `astana.webp` handle the illustrated scenes and titles.
- `src/components/southbound.ts` directs the extra shots. `nightTrain.ts` and `railLandscapes.ts` draw the scenery and `reelArt.ts` supplies shared drawing functions.
- `src/game/station.ts` builds the station around an open concourse. `stationPoint` in `tarazMapData.ts` maps door-relative positions into the city.
- `src/game/express.ts` builds the locomotive and the sleeping cars. `forge.ts` is the workbench for detailed models that cost one draw call.
- `src/game/train.ts` places each coach on the railway and controls the sliding door.
- `src/game/vehiclePhysics.ts` shares the same arrival pose for completion and skip.
- `src/game/TarazWorldEngine.ts` moves the camera, animates the two characters and hands control to the player.
- `src/game/audio.ts` decodes the intro music once: `arrival.mp3` if you add one, otherwise Steppe Riders. The music runs continuously from the start of the recording and fades from 62.12 s until control returns at 64 s. Replace it with a 64-second clip you can use before rebuilding if you want a different cue.
- `src/game/radio.ts` runs Taraz FM. `soundtrack.ts` knows the built-in songs and `musicLibrary.ts` keeps added MP3s. On a web server songs and pictures are files of their own that load when they are needed. `scripts/offline.mjs` packs them into the single page.

The game is based on [Taraz Explorer](https://github.com/Nurrrriiisss/Taraz-Explorer). See [MAP.md](MAP.md) for map credits and regeneration. The pause slideshow contains personal portraits. Keep that in mind before sharing the build publicly.
