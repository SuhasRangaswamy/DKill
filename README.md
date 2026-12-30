# DKill

An open-world flying game that runs in the browser, with two helicopters and a P-51D Mustang. Drone swarms hold the valleys: take off, hunt them down,
and land to repair and rearm before the next one.

- [Run the game](#run-the-game)
- [How to play](#how-to-play)
- [Controls](#controls)
- [Cockpit view](#cockpit-view)
- [Phones and tablets](#phones-and-tablets)
- [Flying in advanced mode](#flying-in-advanced-mode)
- [Flying the Mustang](#flying-the-mustang)
- [Game details](#game-details)
- [Troubleshooting](#troubleshooting)
- [Code guide](#code-guide)

## Run the game

You need:

- Python 3.7 or newer (only to serve the files; there is nothing to install or build)
- a desktop browser with WebGL 2, such as a current Chrome, Edge or Firefox
- an internet connection, because three.js loads from cdn.jsdelivr.net

From the project folder:

```
python serve.py
```

Open <http://localhost:8123>. To use another port, add it to the command: `python serve.py 9000`.
Press Ctrl+C in the terminal to stop the server.

The first start builds the world, which takes about 20 seconds. The browser keeps the result, so later starts take a few seconds.
Opening `index.html` directly does not work: browsers block JavaScript modules loaded from a file.

## How to play

1. Press **Play**, choose an aircraft and press **Take off**. You start in **Beginner** mode; change it under **Controls** in the start or pause menu.
2. Take off. In beginner mode, hold `R` in a helicopter or `W` in the Mustang.
3. Find a swarm. Swarms are the red marks on the minimap and compass, with the distance shown in the world.
4. Shoot. Hold the reticle near a drone to select it, and aim at the small amber circle, which shows where the drone will be when
   your rounds arrive. In a helicopter, keep holding until the box turns red, then fire a missile.
5. Clear the whole swarm. That raises the threat level, and a new, harder swarm appears.
6. Land at a base (green markers) and stay still to repair and rearm: helicopters on the helipad, the Mustang on the runway.

You have three lives. You lose one when the airframe reaches zero, or when you hit the ground, a building, a bridge or water.
Trees damage the aircraft, and in advanced mode flying into them at speed destroys it. You restart at the nearest base.

**Tips**

- Keep moving. Hunters and carriers hit a hovering helicopter far more often than a moving one.
- A flying wing only fires where its nose points. Dodge sideways during its run, and shoot as it turns away.
- Shoot kamikazes first. They fly straight at you and explode.
- Tunnels and bridges are wide enough to fly through and under. See [Roads, bridges and tunnels](#roads-bridges-and-tunnels).
- Ridges block both enemy fire and missile locks, so use them as cover.

## Controls

### Both modes

| Input | Action |
|---|---|
| `Space` | Guns |
| `Shift` | Missile (helicopters only, needs a lock) |
| Mouse | Look around the aircraft, or around the cockpit. It never steers |
| `V` | Switch between chase view and cockpit view |
| `T` | Change the time of day |
| **❚❚ PAUSE** button (next to the minimap), `Esc` or `P` | Pause. **Controls** holds flying mode, mouse and the key list; **Graphics** holds quality and time of day |

Leave the mouse still for a moment and the view swings back ahead. Your aim does not change while you look around.
The mouse pointer stays free so you can click the pause button. If you prefer the game to capture the mouse, choose
**Controls → Mouse → Captured** in the start or pause menu; then pause with `Esc` or `P`.

If Windows shows a "Sticky Keys" message after several quick presses of `Shift`, turn off its keyboard shortcut in
Settings → Accessibility → Keyboard.

### Helicopters: beginner

The helicopter hovers and levels itself, and climbs over terrain, trees and buildings in its path.

| Input | Action |
|---|---|
| `W` / `S` | Forward / back. Keep holding `W` for full speed |
| `A` / `D` or `←` / `→` | Turn left / right |
| `R` / `F` or `↑` / `↓` | Up / down |
| `Q` / `E` | Slide left / right |

The sight follows the nearest target ahead, so turn roughly towards a drone and fire.

### Helicopters: advanced

Nothing flies itself. Drones are worth 1.5 times the points.

| Input | Action |
|---|---|
| `I` | Engine on / off |
| `W` / `S` | Collective up / down (stays where you leave it) |
| Arrow keys | Cyclic: tap for small corrections, hold for more. Springs back when released |
| `A` / `D` | Left / right pedal |

### Mustang

| Input | Beginner | Advanced |
|---|---|---|
| `W` | Take off, fly fast. Keep holding for full power | Throttle up |
| `S` | Slow down; lined up with a runway, it lands itself. On the ground: brakes | Throttle down. On the ground with the throttle closed: brakes |
| `A` / `D` | Turn left / right | Rudder |
| `R` / `F` | Climb / dive | |
| Arrow keys | Turn, climb (`↑`), dive (`↓`) | Stick: `↓` raises the nose |
| `I` | | Engine on / off |
| `G` / `R` / `B` | Gear, flaps and brakes are automatic | Landing gear / flaps / wheel brakes |

In beginner mode, the nose settles on the target ahead while you fire and are not steering.

### Gamepad (helicopters)

| Input | Beginner | Advanced |
|---|---|---|
| Left stick | Move | Collective and pedals |
| Right stick | Aim and turn | Cyclic |
| A / B | Up / down | |
| Left bumper | Full speed | |
| Right / left trigger | Gun / missile | Gun / missile |

## Cockpit view

Press `V`, or tap the eye button on a phone, to sit in the pilot's seat. The displays and gauges are live, and the stick, collective or throttle and pedals
move with your inputs.

| | Seat | What you see |
|---|---|---|
| AH-1Z Viper | Rear (pilot) seat of the tandem cockpit | Flight and map displays, a small stores display, narrow framed canopy, the gunner ahead |
| UH-1Y Venom | Right seat, side by side with the copilot | Two large displays per pilot, standby horizon and altimeter, keypad, centre and overhead consoles |
| P-51D Mustang | Single seat under the bubble canopy | Black panel with working dials, K-14 gunsight, throttle quadrant on the left, long nose and wings outside |

The interiors are modelled in Blender by the scripts in `assets/src/cockpits/`. The layouts are simplified, and follow published descriptions and photos:
[US Navy fact file](https://www.navy.mil/Resources/Fact-Files/Display-FactFiles/Article/2160217),
[NAVAIR UH-1Y](https://www.navair.navy.mil/product/UH-1Y-Venom), [NAVAIR AH-1Z](https://www.navair.navy.mil/product/AH-1Z-Viper)
and Wikimedia Commons photos of the three cockpits, such as *UH-1Y Glass Cockpit* by Ryo Chijiiwa. No image or model data was copied into the game.

## Phones and tablets

Open the game on the phone and hold it sideways. Allow motion access if the browser asks.

**Play full screen on an iPhone:** Safari's bars take a large part of the screen. Tap **Share**, then **Add to Home Screen**, and open DKill
from there. Other phones usually go full screen by themselves when you take off.

The layout adapts to the screen, from small phones to tablets, and stays clear of the notch:

- **Top left:** minimap, speed, height above the ground, health bar and lives (dots). A small note appears while the rotor is slow or the landing gear is out.
- **Top right:** centre the tilt, change the view, pause, and your score.
- **Weapon buttons** show what is left. **MISSILE** turns red when it has a lock.
- **Arrows** point to the nearest swarm (red), and to a base (green) when you are damaged or low on ammunition.
- Controls hide when they do nothing, and their names disappear once you have used them. Large screens also show the compass.

| Control | Beginner | Advanced |
|---|---|---|
| Throttle slider (left edge) | Helicopter: climb / descend, springs back to hover. Mustang: fast / slow, stays where you leave it | Throttle (collective), 0 to 100 %. It stays where you leave it |
| Yaw slider (beside it) | Torque pedals; steers the Mustang on the ground | Same |
| Tilt top of phone away / back | Fly forward / back | Cyclic forward / back |
| Tilt left / right | Turn | Bank (turns the helicopter in forward flight) |
| **FIRE** / **MISSILE** | Gun / missile | Gun / missile |
| Buttons at the top right | Set the current tilt as level (crosshair), cockpit view (eye), pause | Same |
| **START ENGINE** / **ENGINE OFF** | | Shown on the ground, and in the air if the engine is off |
| Drag on the empty screen | Look around the aircraft or the cockpit | Same |

In the Mustang, slide the throttle up to take off and fly fast, and tilt to turn, climb and dive. In beginner mode, slide the
throttle down near a runway to land and brake. Gear and flaps move by themselves in both modes, and there is no missile button.

- **The yaw slider switches off in forward flight** (above about 25 knots), so the nose stays steady while you shoot. Turn by tilting.
- To help with aiming, the sight follows the nearest target ahead and the gun leads it.
- In advanced mode on a phone, a stabiliser holds the attitude you tilt to and damps drift in the hover. With a keyboard and
  mouse, advanced mode has no such help.
- No motion sensor, or you prefer not to tilt? Choose **Controls → On-screen stick** in the start or pause menu. It takes over from tilting; the sliders stay.
- Motion sensors only work over HTTPS (such as GitHub Pages) or on `localhost`. A computer's address on your Wi-Fi
  (`http://192.168...`) will not give tilt control.

## Flying in advanced mode

Flight school runs at the bottom of the screen and checks each step. Finishing it earns 1,000 points.

1. **Start up.** Keep the collective down and press `I`. Wait for the rotor to reach 100 %.
2. **Take off.** Raise the collective slowly. The helicopter lifts at a little under half. Torque swings the nose right, so hold left pedal.
3. **Hover.** Use tiny cyclic inputs. Tilt against any drift, then level. The amber line on the collective gauge marks hover power.
4. **Transition.** Ease the cyclic forward and add collective. Lift jumps near 20 knots.
5. **Approach.** Bring the cyclic back to slow down and lower the collective to descend.
6. **Land.** Hover over the pad and lower the collective gently. The helicopter floats on ground effect just above the pad, so keep
   lowering it to settle. Touch down slowly without sideways drift, then put the collective fully down.

| What the flight model does | What to do |
|---|---|
| **Vortex ring state:** descending fast and nearly vertically, you sink into your own downwash | Cyclic forward, collective down |
| **Retreating-blade stall:** above about 150 knots the nose rises and the helicopter rolls left | Slow down |
| **Autorotation:** with the engine off, the descent keeps the rotor turning | Collective fully down, then raise it just before touchdown |

## Flying the Mustang

In beginner mode, hold `W` until it lifts off, then turn with `A` / `D` and climb or dive with `R` / `F`. An instructor keeps it from stalling and
steers away from terrain, but a steep dive near the ground can still end in a crash. To land, fly towards a runway and hold `S`.

In advanced mode, flight school teaches these steps:

1. **Start up.** Hold `B` for the brakes and press `I`.
2. **Take off.** Raise the throttle smoothly. The propeller pulls left, so hold right rudder. Past 100 knots, bring the stick back gently.
3. **Clean up.** Gear up (`G`), flaps up (`R`). Climb gently, never below 120 knots.
4. **Turn.** Bank, then pull. If the aircraft shudders, you are close to a stall: ease off.
5. **Approach.** Line up with a runway below 160 knots, gear down (`G`), flaps down (`R` twice), and fly through the green gates.
6. **Land.** Cross the runway end at about 105 knots, close the throttle, raise the nose and let it settle. Then hold `B` (or `S`) to brake; it stops in about 6 seconds.

If it stalls, push the stick forward, add power, and level the wings once it is flying again.

## Game details

### Aircraft

| | AH-1Z Viper | UH-1Y Venom | P-51D Mustang |
|---|---|---|---|
| Role | Fast and nimble | Tough and steady | Fastest, cannot hover |
| Airframe | 100 | 160 | 110 |
| Gun | Chin cannon, 750 rounds | Two miniguns, 1,600 rounds | Six .50 calibre guns, 1,880 rounds |
| Guided missiles | 8 | 4 | None |
| Lands on | Helipad | Helipad | Runway |

### Drones

| Drone | Behaviour | Points |
|---|---|---|
| Scout | Quadcopter. Unarmed, dodges when you aim at it | 100 |
| Hunter | Six rotors. Circles you and fires bursts | 250 |
| Kamikaze | Small propeller-driven delta. Dives at you and explodes | 200 |
| Flying wing | Fast stealth jet, about 12 m across. Makes gun runs, breaks away, then comes round again | 400 |
| Carrier | Eight-rotor boss. Heavily armoured, fires long bursts and launches kamikazes | 2,000 |

Clearing a swarm adds 500 points. One of the first three swarms has a flying wing. Hunters and more flying wings join at threat level 2, kamikazes at level 3, and a carrier appears every fifth level.
Your best score is saved in the browser.

### Roads, bridges and tunnels

One road network joins all six bases, with six bridges and seven tunnels. The minimap shows it: pale lines are roads, white are bridges
and dashed amber are tunnels.

- **Tunnels** are 36 m wide, 25 m high and up to about 1,200 m long, with room for every aircraft. The Mustang's wings span 11 m.
- **Flying through, beginner mode:** aim at an entrance. When you see **TUNNEL AHEAD**, the aircraft holds the centre line and you control
  the speed. To skip the tunnel, turn away before the entrance. Touching a wall costs airframe and pushes you back.
- **Flying through, advanced mode:** there is no help, and touching a wall destroys the aircraft.
- **Bridges:** four of the six are high enough to fly under, but hitting the deck, a pier or a tower destroys the aircraft in
  either mode. Helicopters can land on the deck. The cables are only for show.

### World and graphics

- A 16 km map that repeats without a seam, so you can fly in any direction for as long as you like. It has six bases, each with a helipad and
  a 1,100 m lit runway.
- Mountains from layered noise and simulated erosion, with lakes and fir forests.
- Rock, snow, grass and gravel PBR textures, generated on the graphics card at start-up.
- Atmospheric scattering for the sky and distance haze, with four times of day.
- Volumetric clouds that cast shadows and that you can fly through.
- GPU particles for smoke, fire, sparks, rotor dust and snowfall.
- Drones, helipads and runways modelled entirely in code, and all sound synthesised in the browser.

## Troubleshooting

| Problem | Fix |
|---|---|
| Low frame rate | Pause, open Graphics and set Quality to Low. The game also lowers its resolution by itself when it runs slowly |
| Picture looks soft or pixelated | Pause, open Graphics and set Quality to High. When frames are slow the resolution drops to 70 % of the setting at most, and comes back when there is speed to spare. If fewer pixels do not help, it stays at the full setting |
| A laptop uses the slower graphics chip | Windows Settings → System → Display → Graphics: set your browser to High performance, then restart it |
| Stuck on the loading screen | Check the internet connection (three.js comes from a CDN) and the browser console |
| "lacks floating-point textures" | Update the graphics driver, or use another browser |
| Port already in use | Start with another port: `python serve.py 9000` |

## Code guide

| File | What it does |
|---|---|
| `index.html`, `style.css` | Page, menus, touch layout |
| `manifest.webmanifest` | Lets phones install the game and run it full screen |
| `serve.py` | Local web server |
| `src/main.js` | Game loop, weapons, swarms, camera, flight school |
| `src/heli.js`, `src/input.js` | Flight model, beginner autopilot, controls |
| `src/plane.js` | Mustang flight model, beginner instructor and automatic landing |
| `src/cockpit.js`, `src/touch.js` | First-person cockpits; touch sliders and tilt sensor |
| `src/drones.js`, `src/base.js` | Drone models and behaviour; helipads and runways |
| `src/worldgen.worker.js` | Heightmap, erosion, base sites, forest map. Raise `VERSION` after changing it, or browsers keep the old world |
| `src/roadplan.js` | Plans the road routes, bridges and tunnels, and shapes the ground for them. Raise `VERSION` in the file above after changing it |
| `src/roads.js` | Road, bridge and tunnel models, their collisions, and beginner guidance through tunnels |
| `src/terrain.js`, `src/trees.js` | Terrain, water and forest rendering |
| `src/textures.js` | Cloud noise and PBR ground textures |
| `src/atmosphere.js` | Sky, haze, clouds, bloom, tone mapping |
| `src/particles.js` | GPU particles, snowfall, tracers |
| `src/hud.js`, `src/audio.js` | Head-up display, sound |
| `src/shared.js` | Shared settings and shader code |
| `assets/src/` | Blender and Python sources of the aircraft and cockpits (see below) |
| `assets/` | Aircraft models and other assets. Sources and licences are in [assets/CREDITS.md](assets/CREDITS.md) |

### Rebuilding the Mustang and the cockpits

Only needed if you change the models. You need Blender 5.3, and Python with Pillow and numpy.

```
python assets/src/mustang/mustang_texture.py assets/src/mustang/mustang_skin.png
blender --background --factory-startup --python assets/src/mustang/build_mustang.py -- assets/models/mustang.glb

python assets/src/cockpits/labels.py assets/src/cockpits/labels.png
blender --background assets/src/viper/viper.blend --python assets/src/cockpits/build_cockpits.py -- viper assets/models/viper_cockpit.glb
blender --background assets/src/venom/venom.blend --python assets/src/cockpits/build_cockpits.py -- venom assets/models/venom_cockpit.glb
blender --background --factory-startup --python assets/src/cockpits/build_cockpits.py -- mustang assets/models/mustang_cockpit.glb
```
