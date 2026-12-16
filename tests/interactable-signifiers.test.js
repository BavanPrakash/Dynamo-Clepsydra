import test from 'node:test';
import assert from 'node:assert/strict';

import { GAME_CONFIG } from '../src/core/index.js';
import { CAMPAIGN_LEVELS } from '../src/levels/index.js';
import {
  PALETTE,
  SIGNIFIER_KINDS,
  SIGNIFIER_VISUAL_STATES,
  classifyInteractableSignifier,
  createInteractableSignifierLayer,
  resolveSignifierVisualState
} from '../src/ui/index.js';
import { DEFAULT_CHAMBER_INTERACTABLES, bootstrapGame } from '../src/main.js';

function createMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k)
  };
}

function createSpyContext() {
  const arcs = [];
  const lines = [];
  const grads = [];
  let moveX = 0;
  let moveY = 0;
  const noop = () => {};
  const ctx = new Proxy(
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
      arc: (x, y, r, s, e) => arcs.push({ x, y, r, s, e, fillStyle: ctx.fillStyle, strokeStyle: ctx.strokeStyle }),
      moveTo: (x, y) => {
        moveX = x;
        moveY = y;
      },
      lineTo: (x, y) => {
        lines.push({ x1: moveX, y1: moveY, x2: x, y2: y });
        moveX = x;
        moveY = y;
      },
      createLinearGradient: (x0, y0, x1, y1) => {
        grads.push({ x0, y0, x1, y1 });
        return { addColorStop: noop };
      },
      createRadialGradient: () => ({ addColorStop: noop }),
      measureText: (s) => ({ width: String(s ?? '').length * 6 })
    },
    {
      get(target, prop) {
        return prop in target ? target[prop] : noop;
      }
    }
  );
  return { ctx, arcs, lines, grads };
}

function createFakeDomEnv() {
  const noop = () => {};
  const spy = createSpyContext();
  const fakeDoc = {
    getElementById: (id) => (id === GAME_CONFIG.canvasId ? fakeCanvas : null),
    createElement: (tag) => {
      if (tag !== 'canvas') return null;
      return { width: 0, height: 0, getContext: (t) => (t === '2d' ? spy.ctx : null) };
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
    getContext: (type) => (type === '2d' ? spy.ctx : null)
  };
  const fakeWin = {
    devicePixelRatio: 1,
    addEventListener: noop,
    removeEventListener: noop,
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: noop
  };
  return { fakeDoc, fakeWin, ...spy };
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

test('classifyInteractableSignifier and resolveSignifierVisualState classify exits, cores, inspection points, and states accurately', () => {
  // Exits & core machinery
  assert.equal(
    classifyInteractableSignifier({ id: 'l1-turbine-core', type: 'machinery', x: 480, y: 270 }),
    SIGNIFIER_KINDS.MACHINERY_CORE
  );
  assert.equal(
    classifyInteractableSignifier({ id: 'l2-exit-valve', type: 'exit', x: 640, y: 540 }),
    SIGNIFIER_KINDS.EXIT
  );
  assert.equal(
    classifyInteractableSignifier({ id: 'l3-vault-exit', type: 'exit', x: 1080, y: 360 }),
    SIGNIFIER_KINDS.EXIT
  );
  assert.equal(
    classifyInteractableSignifier({ id: 'l4-foundry-lock', type: 'exit', x: 640, y: 560 }),
    SIGNIFIER_KINDS.EXIT
  );
  assert.equal(
    classifyInteractableSignifier({ id: 'l5-dynamo-core', type: 'machinery', x: 720, y: 405 }),
    SIGNIFIER_KINDS.MACHINERY_CORE
  );

  // Exclude gates, ordinary coils/panels, generic objects, and invalid coords
  assert.equal(
    classifyInteractableSignifier({ id: 'gate:l1-gate-sluice', type: 'gate', x: 480, y: 140 }),
    null
  );
  assert.equal(
    classifyInteractableSignifier({ id: 'chamber-coil-sw', type: 'coil', x: 376, y: 341 }),
    null
  );
  assert.equal(
    classifyInteractableSignifier({ id: 'chamber-manifold-west', type: 'panel', x: 172, y: 270 }),
    null
  );
  assert.equal(
    classifyInteractableSignifier({ id: 'broken', type: 'exit', x: NaN, y: 100 }),
    null
  );
  assert.equal(classifyInteractableSignifier(null), null);

  // State resolution
  const exitItem = { id: 'l2-exit-valve', type: 'exit', enabled: true, available: true };
  assert.equal(
    resolveSignifierVisualState({ ...exitItem, enabled: false }, null, null),
    SIGNIFIER_VISUAL_STATES.INACTIVE
  );
  assert.equal(
    resolveSignifierVisualState({ ...exitItem, available: false }, null, null),
    SIGNIFIER_VISUAL_STATES.INACTIVE
  );
  assert.equal(
    resolveSignifierVisualState(exitItem, { activeTarget: null }, { hasPuzzle: false }),
    SIGNIFIER_VISUAL_STATES.AVAILABLE
  );
  assert.equal(
    resolveSignifierVisualState(exitItem, { activeTarget: { id: 'l2-exit-valve' } }, null),
    SIGNIFIER_VISUAL_STATES.ACTIVE_TARGET
  );
  assert.equal(
    resolveSignifierVisualState(
      exitItem,
      { activeTarget: { id: 'l2-exit-valve' } },
      { hasPuzzle: true, completed: true }
    ),
    SIGNIFIER_VISUAL_STATES.COMPLETED
  );
});

test('InteractableSignifierLayer renders at exact world coordinates, skips non-exits/invalid geometry, and distinguishes inactive vs active proximity states', () => {
  const layer = createInteractableSignifierLayer();

  // 1. Available exit across the room renders pedestal + upward beacon beam centered at (640, 540)
  const availSpy = createSpyContext();
  layer({
    ctx: availSpy.ctx,
    palette: PALETTE,
    elapsedSeconds: 0.5,
    state: {
      systems: {
        player: { x: 100, y: 100 },
        puzzle: { hasPuzzle: true, completed: false },
        interaction: {
          activeTarget: null,
          items: [
            { id: 'l2-exit-valve', type: 'exit', x: 640, y: 540, range: 72, enabled: true, available: true },
            { id: 'gate:l2-gate-west', type: 'gate', x: 480, y: 200, range: 64, enabled: true, available: true },
            { id: 'coil-1', type: 'coil', x: 300, y: 300, range: 64, enabled: true, available: true },
            { id: 'bad', type: 'exit', x: Infinity, y: 200, range: 64, enabled: true, available: true }
          ]
        }
      }
    }
  });

  // Beacon upward beam & centered core circle must appear ONLY at (640, 540), NOT (480, 200) or (300, 300)
  assert.equal(availSpy.arcs.some((a) => a.x === 640 && a.y === 540), true);
  assert.equal(availSpy.arcs.some((a) => a.x === 480 && a.y === 200), false);
  assert.equal(availSpy.arcs.some((a) => a.x === 300 && a.y === 300), false);
  assert.equal(availSpy.grads.some((g) => g.x0 === 640 && g.y0 === 540), true);

  // 2. Active target proximity boosts central core radius and beacon span vs available/far
  const nearSpy = createSpyContext();
  layer({
    ctx: nearSpy.ctx,
    palette: PALETTE,
    elapsedSeconds: 0.5,
    state: {
      systems: {
        player: { x: 640, y: 520 },
        puzzle: { hasPuzzle: true, completed: false },
        interaction: {
          activeTarget: { id: 'l2-exit-valve' },
          items: [
            { id: 'l2-exit-valve', type: 'exit', x: 640, y: 540, range: 72, enabled: true, available: true }
          ]
        }
      }
    }
  });
  const farJewel = availSpy.arcs.find((a) => a.x === 640 && a.y === 540 && a.r < 7);
  const nearJewel = nearSpy.arcs.find((a) => a.x === 640 && a.y === 540 && a.r < 7);
  assert.ok(nearJewel.r > farJewel.r);

  // 3. Inactive interactable draws subdued pedestal without upward light beam gradient
  const inactiveSpy = createSpyContext();
  layer({
    ctx: inactiveSpy.ctx,
    palette: PALETTE,
    elapsedSeconds: 0.5,
    state: {
      systems: {
        player: { x: 640, y: 520 },
        puzzle: { hasPuzzle: true, completed: false },
        interaction: {
          activeTarget: null,
          items: [
            { id: 'l2-exit-valve', type: 'exit', x: 640, y: 540, range: 72, enabled: false, available: true }
          ]
        }
      }
    }
  });
  assert.equal(inactiveSpy.arcs.some((a) => a.x === 640 && a.y === 540), true);
  assert.equal(inactiveSpy.grads.length, 0);
});

test('bootstrapGame registers signifier layer cleanly in machinery pass across default demo and all 5 campaign levels', () => {
  withMockRaf(() => {
    // 1. Default demo chamber: layer order is between world-machinery (0) and world-gates (10),
    // and only chamber-turbine-core is rendered as a signifier among DEFAULT_CHAMBER_INTERACTABLES.
    const demoEnv = createFakeDomEnv();
    const demoBoot = bootstrapGame({ doc: demoEnv.fakeDoc, win: demoEnv.fakeWin });
    const layers = demoBoot.pipeline.getLayers();
    const machIdx = layers.findIndex((l) => l.id === 'world-machinery');
    const sigIdx = layers.findIndex((l) => l.id === 'world-interactable-signifiers');
    const gateIdx = layers.findIndex((l) => l.id === 'world-gates');
    const playerIdx = layers.findIndex((l) => l.id === 'world-player');

    assert.ok(machIdx !== -1 && sigIdx !== -1 && gateIdx !== -1 && playerIdx !== -1);
    assert.ok(machIdx < sigIdx && sigIdx < gateIdx && gateIdx < playerIdx);

    const demoSnapshotItems = demoBoot.game.getState().systems.interaction.items;
    assert.equal(demoSnapshotItems.length, DEFAULT_CHAMBER_INTERACTABLES.length + 2); // +2 demo gates
    assert.deepEqual(
      demoSnapshotItems.filter((i) => classifyInteractableSignifier(i) !== null).map((i) => i.id),
      ['chamber-turbine-core']
    );
    demoBoot.destroy();

    // 2. All 5 CAMPAIGN_LEVELS: load each level and verify exact single important signifier renders at target world point
    const campaignEnv = createFakeDomEnv();
    const storage = createMemoryStorage({
      'dynamo-clepsydra:progression': JSON.stringify({
        version: 1,
        unlockedLevel: 5,
        completedLevels: [1, 2, 3, 4]
      })
    });
    const campaignBoot = bootstrapGame({
      doc: campaignEnv.fakeDoc,
      win: campaignEnv.fakeWin,
      levels: CAMPAIGN_LEVELS,
      progressionOptions: { storage }
    });

    const expectedByLevel = [
      { level: 1, id: 'l1-turbine-core', kind: SIGNIFIER_KINDS.MACHINERY_CORE, x: 480, y: 270 },
      { level: 2, id: 'l2-exit-valve', kind: SIGNIFIER_KINDS.EXIT, x: 640, y: 540 },
      { level: 3, id: 'l3-vault-exit', kind: SIGNIFIER_KINDS.EXIT, x: 1080, y: 360 },
      { level: 4, id: 'l4-foundry-lock', kind: SIGNIFIER_KINDS.EXIT, x: 640, y: 560 },
      { level: 5, id: 'l5-dynamo-core', kind: SIGNIFIER_KINDS.MACHINERY_CORE, x: 720, y: 405 }
    ];

    for (const exp of expectedByLevel) {
      campaignBoot.loadLevel(exp.level);
      campaignEnv.grads.length = 0;
      campaignEnv.arcs.length = 0;
      campaignBoot.game.render(0);

      const items = campaignBoot.game.getState().systems.interaction.items;
      const classified = items.filter((i) => classifyInteractableSignifier(i) !== null);
      assert.equal(classified.length, 1);
      assert.equal(classified[0].id, exp.id);
      assert.equal(classifyInteractableSignifier(classified[0]), exp.kind);
      assert.equal(
        campaignEnv.grads.some((g) => g.x0 === exp.x && g.y0 === exp.y),
        true,
        `Expected beacon gradient at (${exp.x}, ${exp.y}) for Level ${exp.level}`
      );
    }

    campaignBoot.destroy();
  });
});
