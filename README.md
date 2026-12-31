# DKill

An open-world flying game in the browser: four helicopters, a P-51D Mustang and an A-10 over a 16 km map of mountains, forests and lakes.

**[Play it now](https://suhasrangaswamy.github.io/DKill/)** on a computer, phone or tablet.

![The Viper meets flying wings and scout drones](docs/combat.jpg)

| | |
|---|---|
| ![Mi-17 lifting logs from a wooden deck](docs/logs.jpg) | ![A-10 firing its gun](docs/a10.jpg) |
| Fly logs out of the hills | Practise on ground targets with the A-10 |
| ![Mi-17 cockpit](docs/cockpit.jpg) | ![Wooden deck in the snow](docs/deck.jpg) |
| Every aircraft has a working cockpit | Land on small decks in the mountains |

## Modes

- **Campaign:** seven missions against drones and tanks, then Endless Swarms. Clear the area, then land at any base.
- **Free flight:** nothing shoots at you. Explore, carry cargo, or attack practice targets with the A-10.
- **Flight school:** step-by-step lessons. Start here if you are new.

## Run it yourself

You need Python 3.7 or newer, a browser with WebGL 2, and an internet connection (three.js comes from a CDN).

```
python serve.py
```

Open <http://localhost:8123>. The first start builds the world, which takes about 20 seconds.

## Controls

| Key | Helicopters | Planes, beginner | Planes, advanced |
|---|---|---|---|
| `W` / `S` | Collective up / down | Fast / slow, brake and land | Throttle |
| Arrow keys | Cyclic: forward, back, bank | Turn, climb, dive | Stick |
| `A` / `D` | Pedals (advanced only) | Turn | Rudder |
| `I` | Engine | | Engine |
| `R` / `F` | | Climb / dive | `R`: flaps |
| `G` / `B` | | Automatic | Landing gear / brakes |

| Key | Everywhere |
|---|---|
| `Space` | Guns; in free flight, release the cargo |
| `Shift` | Missile (helicopters, when locked) |
| Mouse | Look around |
| `V` / `T` / `Esc` | Cockpit view / time of day / pause |

- **Beginner** mode works a helicopter's pedals for you, and an instructor helps in the planes. Change it under **Controls**.
- **Too twitchy or too slow?** Move the slider under **Controls → Steering sensitivity**.
- **Phone:** hold it sideways, tilt to fly and use the throttle slider. Prefer not to tilt? Choose **Controls → On-screen stick**.
- **Full screen:** use the button at the top of the screen. `Esc` still pauses in Chrome and Edge; hold it to leave full screen.
- **iPhone full screen:** tap **Share → Add to Home Screen** and open the game from there.

## Aircraft

| | Gun | Missiles | Lifts | Lands on |
|---|---|---|---|---|
| AH-1Z Viper | 750 rounds | 8 | 1,800 kg | Helipad |
| UH-1Y Venom | 1,600 rounds | 4 | 3,000 kg | Helipad |
| AS350 Écureuil | 500 rounds | 4 | 1,400 kg | Helipad |
| Mi-17 (free flight and school) | None | None | 4,000 kg | Helipad |
| P-51D Mustang | 1,880 rounds | None | Three parcels | Runway |
| A-10 Thunderbolt II | 1,174 rounds | None | None | Runway |

## Cargo

Choose a load and a place under **Free flight → Cargo**. Orange smoke marks the spot.

- **Medical supplies, food, fuel, timber or a cabin** (250 to 2,600 kg) start on your hook. Lower them gently onto one of eleven platforms, four of them on a ship and rigs in the lakes.
- **Logs** (1,200 kg) wait beside nine small wooden decks on hillsides and mountains. Land on the deck and the loggers hook them on, or hover just above them. Then fly them to the Valley Sawmill.
- **The Mustang** drops light loads by parachute. Follow the text on the screen.

## Problems?

| Problem | Fix |
|---|---|
| Slow | **Graphics → Quality → Low** |
| Blurry | **Graphics → Quality → High**, and **Keep it sharp** |
| Laptop uses the slow graphics chip | Windows Settings → System → Display → Graphics: set the browser to High performance |
| Does not load | Check the internet connection, and start it with `serve.py`, not by opening `index.html` |

## For developers

**Development time:** about 5½ hours of work by Claude Code, spread over three days (29 to 31 December 2026). Time between requests is not counted.

Plain JavaScript modules and three.js, with no build step. The game code is in `src/` and starts in `src/main.js`. After changing `src/worldgen.worker.js` or `src/roadplan.js`, raise `VERSION` in the former, or browsers keep the old world.

Blender sources and rebuild commands: [assets/src](assets/src/README.md). Sources and licences: [assets/CREDITS.md](assets/CREDITS.md).
