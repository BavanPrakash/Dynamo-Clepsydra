import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { GAME_CONFIG, GAME_MODES, createCamera } from '../src/core/index.js';
import { CAMPAIGN_LEVELS } from '../src/levels/index.js';
import {
  PALETTE,
  createChamberHudLayer,
  createInteractionPromptLayer,
  formatChamberLabel,
  getAudioHudLayout,
  getChamberHudLayout,
  getTorqueHudLayout
} from '../src/ui/index.js';
import { DEFAULT_DEMO_PUZZLE, bootstrapGame } from '../src/main.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = resolve(__dirname, '..');

function createMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k)
  };
}

function createFakeDomEnv() {
  const noop = () => {};
  const drawnTexts = [];
  const fakeCtx = new Proxy(
    {
      globalAlpha: 1,
      globalCompositeOperation: 'source-over',
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      lineCap: 'butt',
      lineJoin: 'miter',
      font: '',
      textAlign: 'left',
      textBaseline: 'alphabetic',
      fillText: (text, x, y) => {
        drawnTexts.push({ text: String(text), x, y });
      },
      measureText: (text) => ({ width: String(text ?? '').length * 5.7 }),
      createRadialGradient: () => ({ addColorStop: noop }),
      createLinearGradient: () => ({ addColorStop: noop })
    },
    {
      get(target, prop) {
        return prop in target ? target[prop] : noop;
      }
    }
  );
  const fakeDoc = {
    getElementById: (id) => (id === GAME_CONFIG.canvasId ? fakeCanvas : null),
    createElement: (tag) => {
      if (tag !== 'canvas') {
        return null;
      }
      return {
        width: 0,
        height: 0,
        getContext: (t) => (t === '2d' ? fakeCtx : null)
      };
    }
  };
  const fakeCanvas = {
    width: 960,
    height: 540,
    dataset: {},
    style: {},
    ownerDocument: fakeDoc,
    addEventListener: noop,
    removeEventListener: noop,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 960, height: 540 }),
    getContext: (type) => (type === '2d' ? fakeCtx : null)
  };
  const fakeWin = {
    devicePixelRatio: 1,
    addEventListener: noop,
    removeEventListener: noop,
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: noop
  };

  return { fakeDoc, fakeWin, fakeCtx, drawnTexts };
}

function withMockRaf(fn) {
  const prevRaf = globalThis.requestAnimationFrame;
  const prevCancelRaf = globalThis.cancelAnimationFrame;
  globalThis.requestAnimationFrame = () => 1;
  globalThis.cancelAnimationFrame = () => {};
  try {
    return fn();
  } finally {
    if (prevRaf === undefined) {
      delete globalThis.requestAnimationFrame;
    } else {
      globalThis.requestAnimationFrame = prevRaf;
    }
    if (prevCancelRaf === undefined) {
      delete globalThis.cancelAnimationFrame;
    } else {
      globalThis.cancelAnimationFrame = prevCancelRaf;
    }
  }
}

function rectsOverlap(a, b) {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

test('index.html displays THE HEART OF THE MACHINE subtitle instead of Project Foundation', () => {
  const html = readFileSync(resolve(ROOT_DIR, 'index.html'), 'utf8');
  assert.equal(html.includes('Project Foundation'), false);
  assert.match(html, /<p class="chamber-subtitle">THE HEART OF THE MACHINE<\/p>/);
});

test('formatChamberLabel formats all five campaign titles dynamically and getChamberHudLayout clears existing HUD panels', () => {
  const expectedLabels = [
    'CHAMBER 1 — THE SILENT RESERVOIR',
    'CHAMBER 2 — THE SILTED SIPHON',
    'CHAMBER 3 — THE COUNTERWEIGHT VAULT',
    'CHAMBER 4 — THE BACKSPIN FOUNDRY',
    'CHAMBER 5 — THE HEART OF THE DYNAMO'
  ];

  assert.deepEqual(CAMPAIGN_LEVELS.map(formatChamberLabel), expectedLabels);

  const chamberRect = getChamberHudLayout(GAME_CONFIG);
  const flywheelRect = { x: 22, y: 14, width: 252, height: 56 };
  const audioRect = getAudioHudLayout(GAME_CONFIG);
  const objectivesRect = {
    x: GAME_CONFIG.canvasWidth - GAME_CONFIG.puzzle.hudWidth - GAME_CONFIG.puzzle.hudMarginRight,
    y: GAME_CONFIG.puzzle.hudTop,
    width: GAME_CONFIG.puzzle.hudWidth,
    height: 220
  };
  const torqueRect = getTorqueHudLayout(GAME_CONFIG);

  assert.ok(chamberRect.x >= 0 && chamberRect.x + chamberRect.width <= GAME_CONFIG.canvasWidth);
  assert.ok(chamberRect.y >= 0 && chamberRect.y + chamberRect.height <= GAME_CONFIG.canvasHeight);
  assert.equal(rectsOverlap(chamberRect, flywheelRect), false);
  assert.equal(rectsOverlap(chamberRect, audioRect), false);
  assert.equal(rectsOverlap(chamberRect, objectivesRect), false);
  assert.equal(rectsOverlap(chamberRect, torqueRect), false);
});

test('ChamberHudLayer updates dynamically across levels, persists on restart, and hides on menu, pause, victory, and failure screens', () => {
  withMockRaf(() => {
    const env = createFakeDomEnv();
    const storage = createMemoryStorage({
      'dynamo-clepsydra:progression': JSON.stringify({
        version: 1,
        unlockedLevel: 5,
        completedLevels: [1, 2, 3, 4]
      })
    });

    const boot = bootstrapGame({
      doc: env.fakeDoc,
      win: env.fakeWin,
      levels: CAMPAIGN_LEVELS,
      progressionOptions: { storage },
      startInMenu: true
    });

    const chamberHudLayers = () =>
      boot.pipeline.getLayers().filter((l) => l.id === 'ui-chamber-hud');
    assert.equal(chamberHudLayers().length, 1);

    const expectedLabels = [
      'CHAMBER 1 — THE SILENT RESERVOIR',
      'CHAMBER 2 — THE SILTED SIPHON',
      'CHAMBER 3 — THE COUNTERWEIGHT VAULT',
      'CHAMBER 4 — THE BACKSPIN FOUNDRY',
      'CHAMBER 5 — THE HEART OF THE DYNAMO'
    ];

    // Hidden in MENU mode (Title, Level Select, Controls)
    env.drawnTexts.length = 0;
    boot.game.render(0);
    assert.equal(
      env.drawnTexts.some((t) => expectedLabels.includes(t.text)),
      false
    );
    boot.menu.openLevelSelect();
    env.drawnTexts.length = 0;
    boot.game.render(0);
    assert.equal(
      env.drawnTexts.some((t) => expectedLabels.includes(t.text)),
      false
    );
    boot.menu.openControls();
    env.drawnTexts.length = 0;
    boot.game.render(0);
    assert.equal(
      env.drawnTexts.some((t) => expectedLabels.includes(t.text)),
      false
    );

    // Load each of Levels 1..5 cleanly -> shows exact chamber title without duplicating layers
    for (let i = 0; i < 5; i += 1) {
      boot.loadLevel(i + 1);
      assert.equal(boot.state.getMode(), GAME_MODES.RUNNING);
      env.drawnTexts.length = 0;
      boot.game.render(0);
      assert.equal(
        env.drawnTexts.some((t) => t.text === expectedLabels[i]),
        true,
        `Expected "${expectedLabels[i]}" while running Level ${i + 1}`
      );
      assert.equal(chamberHudLayers().length, 1);
    }

    // Restart preserves exact chamber label
    boot.restart();
    env.drawnTexts.length = 0;
    boot.game.render(0);
    assert.equal(
      env.drawnTexts.some((t) => t.text === 'CHAMBER 5 — THE HEART OF THE DYNAMO'),
      true
    );

    // Pause hides indicator; Resume restores it
    boot.game.pause();
    env.drawnTexts.length = 0;
    boot.game.render(0);
    assert.equal(
      env.drawnTexts.some((t) => t.text === 'CHAMBER 5 — THE HEART OF THE DYNAMO'),
      false
    );
    boot.game.resume();
    env.drawnTexts.length = 0;
    boot.game.render(0);
    assert.equal(
      env.drawnTexts.some((t) => t.text === 'CHAMBER 5 — THE HEART OF THE DYNAMO'),
      true
    );

    // Returning to main menu hides indicator
    boot.game.enterMenu({ startLoop: true });
    env.drawnTexts.length = 0;
    boot.game.render(0);
    assert.equal(
      env.drawnTexts.some((t) => t.text === 'CHAMBER 5 — THE HEART OF THE DYNAMO'),
      false
    );

    boot.destroy();

    // Terminal screens (Victory & Failure) hide the indicator even when mode === RUNNING
    const { fakeCtx, drawnTexts } = createFakeDomEnv();
    const standalone = createChamberHudLayer();
    drawnTexts.length = 0;
    standalone({
      ctx: fakeCtx,
      palette: PALETTE,
      config: GAME_CONFIG,
      state: {
        mode: GAME_MODES.RUNNING,
        systems: {
          chamber: { number: 2, name: 'The Silted Siphon' },
          puzzle: { hasPuzzle: true, completed: true, failed: false }
        }
      }
    });
    standalone({
      ctx: fakeCtx,
      palette: PALETTE,
      config: GAME_CONFIG,
      state: {
        mode: GAME_MODES.RUNNING,
        systems: {
          chamber: { number: 2, name: 'The Silted Siphon' },
          puzzle: { hasPuzzle: true, completed: false, failed: true }
        }
      }
    });
    assert.equal(drawnTexts.length, 0);

    // Default no-argument bootstrapGame still runs demo cleanly and displays Chamber 1 label
    const demoEnv = createFakeDomEnv();
    const demoBoot = bootstrapGame({ doc: demoEnv.fakeDoc, win: demoEnv.fakeWin });
    assert.equal(demoBoot.puzzle.getSnapshot().id, DEFAULT_DEMO_PUZZLE.id);
    demoEnv.drawnTexts.length = 0;
    demoBoot.game.render(0);
    assert.equal(
      demoEnv.drawnTexts.some((t) => t.text === 'CHAMBER 1 — THE SILENT RESERVOIR'),
      true
    );
    demoBoot.destroy();
  });
});

test('InteractionPromptLayer dodges the active Chamber HUD banner region', () => {
  const boxes = [];
  let points = [];
  const ctx = {
    globalAlpha: 1,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    beginPath() {
      points = [];
    },
    closePath() {},
    moveTo(x, y) {
      points.push({ x, y });
    },
    lineTo(x, y) {
      points.push({ x, y });
    },
    quadraticCurveTo(cx, cy, x, y) {
      points.push({ x: cx, y: cy }, { x, y });
    },
    fill() {
      if (points.length >= 4) {
        const xs = points.map((p) => p.x);
        const ys = points.map((p) => p.y);
        boxes.push({
          x: Math.min(...xs),
          y: Math.min(...ys),
          width: Math.max(...xs) - Math.min(...xs),
          height: Math.max(...ys) - Math.min(...ys)
        });
      }
    },
    stroke() {},
    measureText: (s) => ({ width: s.length * 6.5 }),
    fillText() {}
  };

  const camera = createCamera({ viewportWidth: 960, viewportHeight: 540 });
  const chamberRect = getChamberHudLayout(GAME_CONFIG);
  const layer = createInteractionPromptLayer({ transitionSpeed: 100 });
  layer({
    ctx,
    camera,
    palette: PALETTE,
    config: GAME_CONFIG,
    elapsedSeconds: 1,
    state: {
      mode: GAME_MODES.RUNNING,
      systems: {
        chamber: { number: 1, name: 'The Silent Reservoir' },
        interaction: {
          activeTarget: {
            id: 'top-mid-gate',
            x: chamberRect.x + chamberRect.width * 0.5,
            y: chamberRect.y + chamberRect.height + 24,
            name: 'Reservoir Sluice Gate',
            prompt: 'Open Gate',
            keyLabel: 'E'
          },
          feedback: null
        }
      }
    }
  });

  assert.ok(boxes[0]);
  assert.equal(rectsOverlap(boxes[0], chamberRect), false);
});
