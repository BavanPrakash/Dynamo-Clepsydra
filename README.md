# Dynamo Clepsydra

A top-down 2D puzzle adventure in a Dark Industrial Fantasy setting. Explore ancient hydroelectric chambers, spin up a mechanical flywheel-coil to store kinetic energy, route pressurized water across interconnected basins through sluice gates and siphons, and outmaneuver temporal and mechanical hazards to stabilize **The Heart of the Dynamo**.

## Gameplay Overview

Each chamber challenges you to balance water levels across cylindrical glass vessels while managing machine power and chamber hazards:

- **Flywheel-Coil Charging & Energy Management:** Hold `Space` to spin up the flywheel (0–100 energy). Stored energy powers active mechanics and displays a `LOW ENERGY` HUD alert below 20%.
- **Water Vessels, Siphons & Gates:** Open or close mechanical sluice gates (nearby `E`, `Enter`, or click) to route gravity-fed water between interconnected vessels until each basin holds within ±3 units of its target level.
- **Contextual Interactions & Puzzle Objectives:** Track sequential, simultaneous, and optional objectives in real time on the HUD, then activate turbine cores and chamber valves (`E`) once requirements are met.
- **Trailing Shadow Hazard:** In deeper chambers (Levels 2–5), a temporal shadow retraces your exact movement path on a 3-second delay (`GAME_CONFIG.shadowDelaySeconds`). Letting it catch up triggers chamber failure.
- **Backspin Torque Instability:** In high-stress chambers (Levels 4–5), sustained charging accumulates instability toward a warning threshold and triggers a critical backspin spike—draining flywheel energy, shaking the camera, and recoiling the player safely away from the epicenter (with a spike limit failure condition).
- **Procedural Dark Industrial Audio:** Dynamic Web Audio synthesis powers chamber-specific ambience, water flow, gate mechanics, footsteps, flywheel hum, shadow pulse warnings, torque feedback, menu/objective chimes, and terminal fanfare cues with zero external audio files.
- **Five-Level Campaign & Persistence:** Sequential level unlocking and completion history are saved automatically in browser `localStorage` (falling back gracefully to in-session state if storage is blocked).

## Five-Level Campaign

1. **Chamber 1 — The Silent Reservoir** (`level-1-silent-reservoir`): Introduces movement, flywheel charging, manual gate control, two-basin synchronization, and turbine inspection (hazards disabled).
2. **Chamber 2 — The Silted Siphon** (`level-2-silted-siphon`): Dual sluice routing across three basins while evading the 3-second Trailing Shadow.
3. **Chamber 3 — The Counterweight Vault** (`level-3-counterweight-vault`): Three-stage sequential four-vessel cascade with capacity ceilings, flywheel management, and active Shadow hazard.
4. **Chamber 4 — The Backspin Foundry** (`level-4-backspin-foundry`): Dual independent unequal-target quench circuits combining Backspin Torque spikes/recoil with the Trailing Shadow.
5. **Chamber 5 — The Heart of the Dynamo** (`level-5-heart-of-dynamo`): Four-vessel sequential routing across three gates under active Backspin Torque and Trailing Shadow pressure to stabilize the Dynamo Heart.

## Controls

| Input | Action |
| --- | --- |
| `W` `A` `S` `D` / Arrow Keys | Move player (4 directions & diagonal) |
| `Space` (Hold) | Charge flywheel coil; activate focused button in menus |
| `E` | Contextual interaction (gates, machinery, chamber valves/exits) |
| `E` / `Enter` / Mouse Click | Toggle nearby mechanical gates (or click UI buttons) |
| `Esc` / `P` | Pause / resume active chamber |
| `R` | Restart current chamber (preserves campaign progress) |
| `M` / Audio HUD Pill | Toggle audio mute across menus, gameplay, pause, and terminal screens |
| Menu Navigation | Arrow keys / `W` `S` / `Enter` / `Space` or pointer hover + click |

## Technology Stack

- **HTML5 & CSS3** (responsive 16:9 viewport frame)
- **Vanilla JavaScript (ES Modules)** with zero runtime or npm dependencies
- **HTML5 Canvas 2D** (`960 × 540` logical resolution with camera pan/zoom and capped `devicePixelRatio` up to 2x)
- **Web Audio API** (lazy user-gesture unlock, compressor, master/SFX/ambience/UI buses, priority sustained voice budget)
- **Node.js built-in test runner (`node:test`)**

## Project Structure

```text
dynamo-clepsydra/
├── index.html                        # Entry HTML document with 960x540 game canvas
├── style.css                         # Dark Industrial Fantasy layout and 16:9 frame styling
├── package.json                      # ESM config, npm dev server, and node:test script
├── README.md                         # Project & release documentation
├── .gitignore                        # Standard Node.js, build, and OS ignores
├── assets/                           # Placeholder asset directories (runtime uses Canvas + Web Audio)
├── src/
│   ├── main.js                       # Composition root, bootstrapGame(), and startBrowserCampaign()
│   ├── core/                         # Config, EventBus, GameState, InputController, GameLoop, Camera, Audio, Storage
│   ├── entities/                     # Player, Shadow, WaterVessel, Siphon, Gate, Interactable factories
│   ├── systems/                      # Movement, Collision, Interaction, Flywheel, Energy, Vessels, Siphons, Gates, Shadow, Torque, Puzzle, Progression, Audio controllers
│   ├── levels/                       # CAMPAIGN_LEVELS (level1.js–level5.js) & transactional levelLoader.js
│   └── ui/                           # Canvas renderer, render pipeline, palette, world layout, HUDs, menus & overlays
└── tests/                            # Automated unit and end-to-end integration tests (node:test)
```

## Requirements & Running Locally

### Prerequisites
- **Node.js** (v20+ recommended with native ES modules and `node:test`)
- **Python 3** (used by `npm run dev`, or any static HTTP file server)

No `npm install` step or external packages are needed.

### Start the Game
ES modules must be served over HTTP rather than opened directly with `file://`:

```bash
npm run dev
```

This runs `python -m http.server 8080`. Open `http://localhost:8080` in a desktop browser and interact with the page (click or press a key) to unlock Web Audio.

### Run Automated Tests

```bash
npm test
```

Runs the full `node:test` suite covering core architecture, physics/collision, vessels/siphons/gates, shadow and torque hazards, puzzle evaluation, transactional level loading, menus/overlays, progression persistence, and procedural audio (currently **237 automated tests**).

## Browser Compatibility & Known Limitations

- **Supported Target:** Modern desktop browsers supporting HTML5 Canvas 2D, ES Modules, `localStorage`, and the Web Audio API (e.g., desktop Chromium-based browsers and Firefox).
- **Desktop Input Focus:** Designed for desktop keyboard and mouse pointer controls; dedicated touch/mobile virtual controls are not implemented.
- **Audio Autoplay Policy:** Browser audio remains muted/locked by design until the first valid user interaction (`keydown` or `pointerdown`), and automatically attempts recovery on `visibilitychange` / `focus` after tab suspension.
- **Offline QA Note:** The 237 automated tests run headlessly in Node.js with mocked DOM, Canvas 2D, and Web Audio mocks; interactive visual appearance and live speaker playback should be spot-checked in a local desktop browser after serving `index.html`.
