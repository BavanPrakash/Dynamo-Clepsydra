# Dynamo Clepsydra

Top-down 2D puzzle adventure featuring a flywheel-coil clepsydra mechanism, set in hydroelectric turbine chambers with a Dark Industrial Fantasy visual direction.

> **Current Status:** Project foundation only. Gameplay mechanics, entities, and playable levels are not yet implemented.

## Technology Stack

- HTML5 & CSS3
- Vanilla JavaScript (ES Modules)
- HTML5 Canvas (single-screen 2D)
- Node.js & npm
- Node.js built-in test runner (`node:test`)

## Project Structure

```text
dynamo-clepsydra/
├── index.html          # Minimal HTML5 entry point with game canvas
├── style.css           # Dark Industrial Fantasy base styling
├── package.json        # npm configuration (ESM + test/dev scripts)
├── README.md           # Project setup and usage documentation
├── .gitignore          # Node.js and common development ignores
├── src/
│   ├── main.js         # Browser ES module entry point
│   ├── core/           # Core configuration and shared engine foundations
│   ├── systems/        # Game systems (future implementation)
│   ├── entities/       # Game entities (future implementation)
│   ├── levels/         # Level definitions & progression (future implementation)
│   └── ui/             # HUD & interface modules (future implementation)
├── assets/
│   ├── images/         # Visual assets
│   └── audio/          # Sound effects & ambience
└── tests/
    └── foundation.test.js
```

## Setup

No third-party npm packages are required.

Prerequisites:
- Node.js (with ES module and `node:test` support)
- Python 3 (used by the lightweight `dev` static server script)

## Commands

Run the foundation test suite:

```bash
npm test
```

Start the lightweight local development server (serves on port `8080`):

```bash
npm run dev
```

Then open `http://localhost:8080` in your browser.
