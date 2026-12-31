# DKill

An open-world flying game that runs in the browser, with three helicopters, a P-51D Mustang and an A-10 Thunderbolt II.

- **Campaign:** eight missions against drones and tanks.
- **Free flight:** nothing shoots at you. Explore, carry cargo to remote places in the mountains, or destroy practice targets with the A-10.
- **Flight school:** step-by-step lessons for every aircraft, in beginner or advanced mode.

- [Run the game](#run-the-game)
- [How to play](#how-to-play)
- [Campaign](#campaign)
- [Free flight and cargo](#free-flight-and-cargo)
- [Controls](#controls)
- [Cockpit view](#cockpit-view)
- [Phones and tablets](#phones-and-tablets)
- [Flying the helicopters](#flying-the-helicopters)
- [Flying the planes](#flying-the-planes)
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

1. New to the game? Choose **Flight school**, an aircraft and a course. Lessons appear only there.
   Otherwise choose **Campaign** and a mission, or **Free flight**. Then choose an aircraft, and in free flight a cargo, and press **Take off**.
   You start in **Beginner** mode; change it under **Controls** in the start or pause menu.
2. Take off. In beginner mode, hold `W`, in helicopters and planes.
3. Follow the text at the top of the screen. It says what to do next, and a diamond or an arrow shows where.

## Campaign

| Mission | Task |
|---|---|
| 1. First Contact | Shoot down three scout drones |
| 2. Steel in the Grass | Destroy tanks on open ground |
| 3. Silent Wings | Clear the flying wings from the mountains |
| 4. The Convoy | Stop a column of tanks before it reaches a base |
| 5. Two Fronts | Clear a swarm, then a group of tanks |
| 6. Iron Ring | Break a strongpoint guarded by flak tanks |
| 7. Mothership | Destroy the carrier drone and its escort |
| Endless Swarms | No end, only a score. Each cleared swarm brings a harder one |

Missions 1 to 7 unlock one after another. Endless Swarms is always open. In each mission you fly to the area, destroy everything there, then land at any base.

- **Shoot:** hold the reticle near a target to select it, and aim at the small amber circle, which shows where it will be when your
  rounds arrive. In a helicopter, keep holding until the box turns red, then fire a missile.
- **Repair and rearm:** land at a base (green markers) and stay still: helicopters on the helipad, planes on the runway.
- **Lives:** you have three. You lose one when the airframe reaches zero, or when you hit the ground, a building, a bridge or water.
  Trees damage the aircraft, and in advanced mode flying into them at speed destroys it. You restart at the nearest base.

**Tips**

- Keep moving. Hunters and carriers hit a hovering helicopter far more often than a moving one.
- A flying wing only fires where its nose points. Dodge sideways during its run, and shoot as it turns away.
- Shoot kamikazes first. They fly straight at you and explode.
- One missile destroys a tank. Its armour stops much of the damage from helicopter guns.
- A tank's shell is slow: keep moving sideways and it misses. Flak tanks reach high and far, so approach low behind a ridge.
- In the Mustang, dive at a tank from about 1 km away, fire, and pull up early. The A-10's gun reaches about 1.6 km.
- Tunnels and bridges are wide enough to fly through and under. See [Roads, bridges and tunnels](#roads-bridges-and-tunnels).
- Ridges block both enemy fire and missile locks, so use them as cover.

## Free flight and cargo

**Targets for the A-10.** Choose the A-10 in free flight and three target areas appear on the map: supply depots, radar sites, tank parks and fuel farms.
Each has solid buildings (warehouses, bunkers, barracks, fuel tanks, ammunition stores, radar towers) and a few tanks. Nothing there shoots back.
Dive from about 1.5 km, put the ring on the target, fire in short bursts and pull up. Fuel and ammunition blow up their neighbours. When an area is destroyed, a new
one appears somewhere else. Land on a runway to repair and reload. The A-10 carries no cargo.


There are no enemies, weapons, points or lives, and you restart as often as you like. Choose a cargo and one of ten places to bring it, each with a landing
platform and orange smoke. **Cargo** in the pause menu changes both at any time.

| Cargo | Weight | Viper | Venom | AS350 | Mustang |
|---|---|---|---|---|---|
| Medical supplies (fragile) | 250 kg | Yes | Yes | Yes | As parcels |
| Food and mail | 500 kg | Yes | Yes | Yes | As parcels |
| Fuel drums | 900 kg | Yes | Yes | Yes | |
| Timber | 1,400 kg | Yes | Yes | Yes | |
| Mountain cabin | 2,600 kg | | Yes | | |

**On the water.** Four of the places stand in the lakes: a supply ship, a jack-up rig, a drilling rig and a group of linked platforms. Each has a helideck.
The rest is solid, so keep clear of the cranes, masts and legs. The way in from the nearest base is the open side. Fly in slowly, stop above the deck and come straight
down; a beginner's aeroplane climbs over the masts by itself, a helicopter does not. They are there in the campaign too.
Parcels from the Mustang float, so one that lands in the water close by still counts.

**Helicopters** carry the load on a rope:

1. You start with the load hooked on. Climb straight up, then fly off gently: the load swings, and a heavy one makes the helicopter slower.
2. Fly to the diamond. The text shows the load's height, and a ring shows where it would touch down. The ring turns green over the platform.
3. Hover and lower the load onto the platform. It unhooks by itself.
4. The next load waits at the nearest base. Hover just above it to hook it on.

`Space` releases the load at any time; hover above it to hook it again. A load that lands too hard or falls into water is lost, and a new one waits at the nearest base.

**The Mustang** carries three parcels with parachutes. Fly towards the place and follow the text: it tells you when to steer, and when to press `Space`. A
parcel counts within 70 m of the platform. Stop on a runway to load three more.

## Controls

### Both modes

| Input | Action |
|---|---|
| `Space` | Guns. In free flight: release the load or drop a parcel |
| `Shift` | Missile (helicopters in the campaign, needs a lock) |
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

The same controls and flight as in advanced mode, except that the pedals work by themselves: they cancel the rotor torque, keep the nose straight in the
hover and bring it round when you bank. The engine is already running. Nothing avoids the ground for you.

| Input | Action |
|---|---|
| `W` / `S` | Collective up / down (stays where you leave it) |
| `↑` / `↓` | Cyclic forward / back |
| `←` / `→` | Bank, which also turns, even in the hover |
| `I` | Engine on / off |

The guns follow the nearest target ahead, so turn roughly towards it and fire.

### Helicopters: advanced

You work the pedals too. Drones are worth 1.5 times the points.

| Input | Action |
|---|---|
| `I` | Engine on / off |
| `W` / `S` | Collective up / down (stays where you leave it) |
| Arrow keys | Cyclic: tap for small corrections, hold for more. Springs back when released, and the stability system then holds the attitude |
| `A` / `D` | Left / right pedal |

### Mustang and A-10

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
| Left stick | Collective | Collective and pedals |
| Right stick | Cyclic | Cyclic |
| Right / left trigger | Gun / missile | Gun / missile |

## Cockpit view

Press `V`, or tap the eye button on a phone, to sit in the pilot's seat. The displays and gauges are live, and the stick, collective or throttle and pedals
move with your inputs.

| | Seat | What you see |
|---|---|---|
| AH-1Z Viper | Rear (pilot) seat of the tandem cockpit | Flight and map displays, a small stores display, narrow framed canopy, the gunner ahead |
| UH-1Y Venom | Right seat, side by side with the copilot | Two large displays per pilot, standby horizon and altimeter, keypad, centre and overhead consoles |
| AS350 Écureuil | Right seat | Wide black panel under a curved hood: large map, two engine displays, round dials and two flight displays; radio console, breaker panel and green windows in the roof, view down past the pedals |
| P-51D Mustang | Single seat under the bubble canopy | Black panel with working dials, K-14 gunsight, throttle quadrant on the left, long nose and wings outside |
| A-10 Thunderbolt II | Single seat, high under the bubble canopy | Thick bolted canopy frame, head-up display between a G meter and a compass, three striped fire handles, large attitude ball, warning scope, round dials, moving map on the right |

The interiors are modelled in Blender by the scripts in `assets/src/cockpits/`. The layouts are simplified, and follow published descriptions and photos:
[US Navy fact file](https://www.navy.mil/Resources/Fact-Files/Display-FactFiles/Article/2160217),
[NAVAIR UH-1Y](https://www.navair.navy.mil/product/UH-1Y-Venom), [NAVAIR AH-1Z](https://www.navair.navy.mil/product/AH-1Z-Viper)
and Wikimedia Commons photos of the cockpits, such as *UH-1Y Glass Cockpit* by Ryo Chijiiwa. No image or model data was copied into the game.

## Phones and tablets

Open the game on the phone and hold it sideways. Allow motion access if the browser asks.

**Play full screen on an iPhone:** Safari's bars take a large part of the screen. Tap **Share**, then **Add to Home Screen**, and open DKill
from there. Other phones usually go full screen by themselves when you take off.

The layout adapts to the screen, from small phones to tablets, and stays clear of the notch:

- **Top left:** minimap, speed, height above the ground, health bar and lives (dots). A small note appears while the rotor is slow or the landing gear is out.
- **Top right:** centre the tilt, change the view, pause, and your score.
- **Top centre:** the current task.
- **Weapon buttons** show what is left. **MISSILE** turns red when it has a lock.
- **Arrows** point to the current task, or to the nearest swarm in Endless Swarms (red), and to a base (green) when you are damaged or low on ammunition.
- Controls hide when they do nothing, and their names disappear once you have used them. Large screens also show the compass.

| Control | Beginner | Advanced |
|---|---|---|
| Throttle slider (left edge) | Helicopter: collective, 0 to 100 %. Planes: fast / slow. It stays where you leave it | Throttle (collective), 0 to 100 %. It stays where you leave it |
| Yaw slider (right side, next to FIRE, or above the on-screen stick) | Hidden in helicopters, where the pedals are automatic; steers planes on the ground | Torque pedals; steers planes on the ground |
| Tilt top of phone away / back | Cyclic forward / back | Same |
| Tilt left / right | Bank, which turns the helicopter | Same |
| **FIRE** / **MISSILE** | Gun / missile | Gun / missile |
| **RELEASE** or **DROP** (free flight) | Let go of the load, or drop a parcel | Same |
| Buttons at the top right | Set the current tilt as level (crosshair), cockpit view (eye), pause | Same |
| **START ENGINE** / **ENGINE OFF** | | Shown on the ground, and in the air if the engine is off |
| Drag on the empty screen | Look around the aircraft or the cockpit | Same |

In the Mustang, slide the throttle up to take off and fly fast, and tilt to turn, climb and dive. In beginner mode, slide the
throttle down near a runway to land and brake. Gear and flaps move by themselves in both modes, and there is no missile button.

- **In advanced mode the yaw slider switches off in forward flight** (above about 25 knots), so the nose stays steady while you shoot. Turn by tilting.
- To help with aiming, the sight follows the nearest target ahead and the gun leads it.
- In a helicopter on a phone, a stabiliser holds the attitude you tilt to and damps drift in the hover. With a keyboard and
  mouse there is no such help.
- No motion sensor, or you prefer not to tilt? Choose **Controls → On-screen stick** in the start or pause menu. It takes over from tilting; the sliders stay.
- Motion sensors only work over HTTPS (such as GitHub Pages) or on `localhost`. A computer's address on your Wi-Fi
  (`http://192.168...`) will not give tilt control.

## Flying the helicopters

This holds for both modes. In beginner mode the engine already runs and you can skip everything about pedals.

The advanced course in **Flight school** teaches these steps and checks each one. If you crash, take off again and the lesson goes on where it stopped.

1. **Start up.** Keep the collective down and press `I`. Wait for the rotor to reach 100 %.
2. **Take off.** Raise the collective slowly. The helicopter lifts at a little under half. Torque swings the nose right, so hold left pedal.
   The AS350's rotor turns the other way: it swings left, so hold right pedal.
3. **Hover.** Use tiny cyclic inputs. Tilt against any drift, then level. The amber line on the collective gauge marks hover power.
4. **Transition.** Ease the cyclic forward and add collective. Lift builds up smoothly between about 10 and 45 knots, so lower the collective a little as you speed up.
5. **Approach.** Bring the cyclic back to slow down and lower the collective to descend.
6. **Land.** Hover over the pad and lower the collective gently. The helicopter floats on ground effect just above the pad, so keep
   lowering it to settle. Touch down slowly without sideways drift, then put the collective fully down.

| What the flight model does | What to do |
|---|---|
| **Vortex ring state:** descending fast and nearly vertically, you sink into your own downwash | Cyclic forward, collective down |
| **Retreating-blade stall:** above about 150 knots the nose rises and the helicopter rolls left | Slow down |
| **Autorotation:** with the engine off, the descent keeps the rotor turning | Collective fully down, then raise it just before touchdown |

## Flying the planes

In beginner mode, hold `W` until it lifts off, then turn with `A` / `D` and climb or dive with `R` / `F`. An instructor keeps it from stalling and
steers away from terrain, but a steep dive near the ground, or a tight valley among the highest peaks, can still end in a crash. To land, fly towards a runway and hold `S`.

The advanced course in **Flight school** teaches these steps:

1. **Start up.** Hold `B` for the brakes and press `I`.
2. **Take off.** Raise the throttle smoothly. The propeller pulls left, so hold right rudder. Past 100 knots, bring the stick back gently.
3. **Clean up.** Gear up (`G`), flaps up (`R`). Climb gently, never below 120 knots.
4. **Turn.** Bank, then pull. If the aircraft shudders, you are close to a stall: ease off.
5. **Approach.** Line up with a runway below 160 knots, gear down (`G`), flaps down (`R` twice), and fly through the green gates.
6. **Land.** Cross the runway end at about 105 knots, close the throttle, raise the nose and let it settle. Then hold `B` (or `S`) to brake; it stops in about 6 seconds.

The A-10 flies the same way, with three differences: its jet engines do not pull it to one side, it stands level on a nose wheel, and its ailerons split open as air brakes after landing.

If it stalls, push the stick forward, add power, and level the wings once it is flying again.

## Game details

### Aircraft

| | AH-1Z Viper | UH-1Y Venom | AS350 Écureuil | P-51D Mustang | A-10 Thunderbolt II |
|---|---|---|---|---|---|
| Role | Fast and nimble | Tough and steady | Light and agile | Fastest, cannot hover | Destroys buildings and tanks, cannot hover |
| Airframe | 100 | 160 | 85 | 110 | 240 |
| Gun | Chin cannon, 750 rounds | Two miniguns, 1,600 rounds | Gun pod, 500 rounds | Six .50 calibre guns, 1,880 rounds | 30 mm seven-barrel gun, 1,174 rounds |
| Guided missiles | 8 | 4 | 4 | None | None (the stores under its wings are for show) |
| Lifts (free flight) | 1,800 kg | 3,000 kg | 1,400 kg | Three parcels | None |
| Lands on | Helipad | Helipad | Helipad | Runway | Runway |

### Drones and tanks

| Enemy | Behaviour | Points |
|---|---|---|
| Scout | Quadcopter. Unarmed, dodges when you aim at it | 100 |
| Hunter | Six rotors. Circles you and fires bursts | 250 |
| Kamikaze | Small propeller-driven delta. Dives at you and explodes | 200 |
| Flying wing | Fast stealth jet, about 12 m across. Makes gun runs, breaks away, then comes round again | 400 |
| Carrier | Eight-rotor boss. Heavily armoured, fires long bursts and launches kamikazes | 2,000 |
| Tank | Patrols or drives in a convoy. Slow, heavy shell | 500 |
| Flak tank | Twin cannon with radar. Fires long bursts high into the air | 400 |

Clearing an area adds 500 points. Finishing a mission adds 1,000, and 500 for each life left. The browser saves your best scores and the missions you have opened.

In Endless Swarms, one of the first three swarms has a flying wing. Hunters, more flying wings and tanks join at threat level 2, kamikazes at level 3, and a carrier appears every fifth level.

### Roads, bridges and tunnels

One road network joins all six bases, with six bridges and seven tunnels. The minimap shows it: pale lines are roads, white are bridges
and dashed amber are tunnels.

- **Tunnels** are 36 m wide, 25 m high and up to about 1,200 m long, with room for every aircraft. The Mustang's wings span 11 m.
- **Flying through, beginner planes:** aim at an entrance. When you see **TUNNEL AHEAD**, the aircraft holds the centre line and you control
  the speed. To skip the tunnel, turn away before the entrance. Touching a wall costs airframe and pushes you back.
- **Flying through, helicopters and advanced planes:** you steer all the way yourself. In advanced mode, touching a wall destroys the aircraft.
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
- Drones, tanks, cargo, mountain outposts, helipads and runways modelled entirely in code, and all sound synthesised in the browser.

## Troubleshooting

| Problem | Fix |
|---|---|
| Low frame rate | Pause, open Graphics and set Quality to Low. Or choose **If the game runs slowly → Lower resolution**: the game then drops to 70 % of the resolution at most, and raises it again when there is speed to spare |
| Picture looks soft or pixelated | Pause, open Graphics, set Quality to High (matches your screen) or Ultra (sharper still, for fast graphics cards) and **If the game runs slowly** to **Keep it sharp** (the default). The resolution then never changes by itself |
| A laptop uses the slower graphics chip | Windows Settings → System → Display → Graphics: set your browser to High performance, then restart it |
| Stuck on the loading screen | Check the internet connection (three.js comes from a CDN) and the browser console |
| "lacks floating-point textures" | Update the graphics driver, or use another browser |
| The game reloads by itself and says it ran out of graphics memory | The phone dropped the picture. Press **Resume**: the flight goes on where it was. If it happens often, choose a lower setting under **Graphics** and close other tabs |
| Port already in use | Start with another port: `python serve.py 9000` |

## Code guide

| File | What it does |
|---|---|
| `index.html`, `style.css` | Page, menus, touch layout |
| `manifest.webmanifest` | Lets phones install the game and run it full screen |
| `serve.py` | Local web server |
| `src/main.js` | Game loop, weapons, swarms, camera, flight school |
| `src/heli.js`, `src/input.js` | Flight model, automatic pedals, controls |
| `src/plane.js` | Flight model of the Mustang and the A-10, beginner instructor and automatic landing |
| `src/cockpit.js`, `src/touch.js` | First-person cockpits; touch sliders and tilt sensor |
| `src/missions.js` | The campaign: the list of missions, their tasks, and where they take place |
| `src/cargo.js` | Free flight: outposts, cargo, the sling and the parcels |
| `src/offshore.js` | The ship and rigs on the lakes: where they stand, their helidecks and collisions |
| `src/recover.js` | Brings the flight back when a device drops the graphics, and saves graphics memory on phones |
| `src/targets.js` | Free flight: target areas with buildings and tanks for the A-10 |
| `src/drones.js`, `src/tanks.js` | Models and behaviour of the drones and tanks |
| `src/base.js` | Helipads and runways |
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

### Rebuilding the Mustang, the AS350, the A-10 and the cockpits

Only needed if you change the models. You need Blender 5.3, and Python with Pillow and numpy.

```
python assets/src/mustang/mustang_texture.py assets/src/mustang/mustang_skin.png
blender --background --factory-startup --python assets/src/mustang/build_mustang.py -- assets/models/mustang.glb
blender --background --factory-startup --python assets/src/as350/build_as350.py -- assets/models/as350.glb
blender --background --factory-startup --python assets/src/a10/build_a10.py -- assets/models/a10.glb

python assets/src/cockpits/labels.py assets/src/cockpits/labels.png
blender --background assets/src/viper/viper.blend --python assets/src/cockpits/build_cockpits.py -- viper assets/models/viper_cockpit.glb
blender --background assets/src/venom/venom.blend --python assets/src/cockpits/build_cockpits.py -- venom assets/models/venom_cockpit.glb
blender --background assets/src/as350/as350.blend --python assets/src/cockpits/build_cockpits.py -- as350 assets/models/as350_cockpit.glb
blender --background --factory-startup --python assets/src/cockpits/build_cockpits.py -- mustang assets/models/mustang_cockpit.glb
blender --background --factory-startup --python assets/src/cockpits/build_cockpits.py -- a10 assets/models/a10_cockpit.glb
```
