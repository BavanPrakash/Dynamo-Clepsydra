import test from 'node:test';
import assert from 'node:assert/strict';

import { GAME_CONFIG, GAME_MODES, WORLD_CONFIG } from '../src/core/index.js';
import { LEVEL_1_SILENT_RESERVOIR, normalizeLevelDefinition } from '../src/levels/index.js';
import { rectsOverlap } from '../src/systems/collision.js';
import { OBJECTIVE_STATUS, PUZZLE_STATUS } from '../src/systems/puzzle.js';
import { SIPHON_STATES } from '../src/entities/siphon.js';
import { DEFAULT_WORLD_LAYOUT } from '../src/ui/index.js';
import { DEFAULT_DEMO_PUZZLE, bootstrapGame } from '../src/main.js';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k)
  };
}

function createFakeDomEnv() {
  const noop = () => {};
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
      measureText: () => ({ width: 0 }),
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

  return { fakeDoc, fakeWin };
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

test('LEVEL_1_SILENT_RESERVOIR exposes valid normalized schema, geometry, spawn clearance, and puzzle configuration', () => {
  assert.ok(Object.isFrozen(LEVEL_1_SILENT_RESERVOIR));
  assert.equal(LEVEL_1_SILENT_RESERVOIR.number, 1);
  assert.equal(LEVEL_1_SILENT_RESERVOIR.id, 'level-1-silent-reservoir');
  assert.equal(LEVEL_1_SILENT_RESERVOIR.name, 'The Silent Reservoir');
  assert.equal(LEVEL_1_SILENT_RESERVOIR.subtitle, 'Chamber Calibration');

  const normalized = normalizeLevelDefinition(LEVEL_1_SILENT_RESERVOIR);
  assert.deepEqual(normalized.worldLayout.worldBounds, { minX: 0, minY: 0, maxX: 960, maxY: 540 });
  assert.deepEqual(normalized.worldLayout.walkableBounds, { minX: 56, minY: 44, maxX: 904, maxY: 496 });
  assert.deepEqual(normalized.camera.worldBounds, { minX: 0, minY: 0, maxX: 960, maxY: 540 });
  assert.deepEqual(normalized.worldLayout, DEFAULT_WORLD_LAYOUT);
  assert.deepEqual(normalized.obstacles, WORLD_CONFIG.obstacles);

  // Hazards disabled & flywheel starts empty
  assert.equal(normalized.shadow.enabled, false);
  assert.equal(normalized.torque.enabled, false);
  assert.equal(normalized.flywheel.initialEnergy, 0);

  // Player spawn is centered below the turbine, inside walkable bounds, facing upward, clear of obstacles
  assert.deepEqual(normalized.player, { spawnX: 480, spawnY: 405, facingX: 0, facingY: -1 });
  const halfW = GAME_CONFIG.player.width * 0.5;
  const halfH = GAME_CONFIG.player.height * 0.5;
  const playerBox = {
    x: normalized.player.spawnX - halfW,
    y: normalized.player.spawnY - halfH,
    width: GAME_CONFIG.player.width,
    height: GAME_CONFIG.player.height
  };
  assert.ok(playerBox.x >= normalized.worldLayout.walkableBounds.minX);
  assert.ok(playerBox.y >= normalized.worldLayout.walkableBounds.minY);
  assert.ok(playerBox.x + playerBox.width <= normalized.worldLayout.walkableBounds.maxX);
  assert.ok(playerBox.y + playerBox.height <= normalized.worldLayout.walkableBounds.maxY);
  for (const obs of normalized.obstacles) {
    assert.equal(rectsOverlap(playerBox, obs), false, `Spawn overlaps obstacle ${obs.id}`);
  }

  // Unique entities & exact connectivity
  assert.equal(normalized.vessels.length, 2);
  assert.equal(normalized.siphons.length, 1);
  assert.equal(normalized.gates.length, 1);
  assert.equal(normalized.interactables.length, 1);

  const [west, east] = normalized.vessels;
  assert.equal(west.id, 'l1-basin-west');
  assert.equal(west.currentLevel, 30);
  assert.equal(west.targetLevel, 50);
  assert.equal(east.id, 'l1-basin-east');
  assert.equal(east.currentLevel, 70);
  assert.equal(east.targetLevel, 50);

  const [siphon] = normalized.siphons;
  assert.equal(siphon.id, 'l1-siphon-upper');
  assert.equal(siphon.sourceId, 'l1-basin-east');
  assert.equal(siphon.destinationId, 'l1-basin-west');
  assert.equal(siphon.flowRate, 8);
  assert.equal(siphon.flowCoefficient, 0.3);

  const [gate] = normalized.gates;
  assert.equal(gate.id, 'l1-gate-sluice');
  assert.equal(gate.orientation, 'horizontal');
  assert.deepEqual(gate.siphonIds, ['l1-siphon-upper']);
  assert.equal(gate.open, false);
  assert.equal(gate.enabled, true);

  const [turbine] = normalized.interactables;
  assert.equal(turbine.id, 'l1-turbine-core');
  assert.equal(turbine.type, 'machinery');
  assert.equal(turbine.x, 480);
  assert.equal(turbine.y, 270);
  assert.equal(turbine.range, 86);
  assert.equal(turbine.priority, 2);

  assert.equal(normalized.puzzle.id, 'level-1-puzzle');
  assert.deepEqual(
    normalized.puzzle.objectives.map((o) => o.id),
    ['charge-flywheel', 'open-reservoir-gate', 'synchronize-reservoirs', 'inspect-turbine']
  );
  assert.deepEqual(normalized.puzzle.failureConditions, []);
});

test('bootstrapGame loads Level 1 cleanly while no-argument bootstrapGame preserves default demo chamber', () => {
  const { fakeDoc, fakeWin } = createFakeDomEnv();
  const storage = createMemoryStorage();

  withMockRaf(() => {
    // 1. Default demo chamber remains untouched when levels option is omitted
    const demo = bootstrapGame({
      doc: fakeDoc,
      win: fakeWin,
      progressionOptions: { storage: createMemoryStorage() }
    });
    assert.equal(demo.levelLoader.getCurrentLevel().id, 'level-1-demo-chamber');
    assert.equal(demo.puzzle.getSnapshot().id, DEFAULT_DEMO_PUZZLE.id);
    assert.equal(demo.waterVessels.has('demo-vessel-west'), true);
    assert.equal(demo.shadow.isEnabled(), GAME_CONFIG.shadow.enabled);
    demo.destroy();

    // 2. Explicit Level 1 campaign bootstrap loads The Silent Reservoir cleanly
    const l1 = bootstrapGame({
      doc: fakeDoc,
      win: fakeWin,
      levels: [LEVEL_1_SILENT_RESERVOIR],
      progressionOptions: { storage }
    });

    assert.equal(l1.game.getState().mode, GAME_MODES.RUNNING);
    assert.equal(l1.levelLoader.getCurrentLevel().id, 'level-1-silent-reservoir');
    assert.equal(l1.flywheel.getEnergy(), 0);
    assert.equal(l1.shadow.isEnabled(), false);
    assert.equal(l1.torque.isEnabled(), false);

    assert.equal(l1.waterVessels.getSnapshot().count, 2);
    assert.equal(l1.waterVessels.has('l1-basin-west'), true);
    assert.equal(l1.waterVessels.has('l1-basin-east'), true);
    assert.equal(l1.waterVessels.has('demo-vessel-west'), false);

    assert.equal(l1.siphons.getSnapshot().count, 1);
    assert.equal(l1.siphons.has('l1-siphon-upper'), true);

    assert.equal(l1.gates.getSnapshot().count, 1);
    assert.equal(l1.gates.has('l1-gate-sluice'), true);
    assert.equal(l1.gates.get('l1-gate-sluice').isOpen(), false);
    assert.equal(l1.siphons.get('l1-siphon-upper').isEnabled(), false);

    assert.equal(l1.interaction.has('l1-turbine-core'), true);
    assert.equal(l1.interaction.has('gate:l1-gate-sluice'), true);
    assert.equal(l1.puzzle.getSnapshot().id, 'level-1-puzzle');

    l1.destroy();
  });
});

test('LEVEL_1_SILENT_RESERVOIR mechanical flow, water conservation, puzzle progression, and restart work end-to-end', () => {
  const { fakeDoc, fakeWin } = createFakeDomEnv();
  const storage = createMemoryStorage();

  withMockRaf(() => {
    const instance = bootstrapGame({
      doc: fakeDoc,
      win: fakeWin,
      levels: [LEVEL_1_SILENT_RESERVOIR],
      progressionOptions: { storage }
    });

    const west = instance.waterVessels.get('l1-basin-west');
    const east = instance.waterVessels.get('l1-basin-east');
    const siphon = instance.siphons.get('l1-siphon-upper');
    const gate = instance.gates.get('l1-gate-sluice');
    const initialTotalWater = west.getLevel() + east.getLevel();
    assert.equal(initialTotalWater, 100);

    // 1. Closed gate blocks siphon; advancing simulation keeps water unchanged
    assert.equal(gate.isOpen(), false);
    assert.equal(siphon.getState(), SIPHON_STATES.DISABLED);
    instance.game.step(2.0);
    assert.equal(west.getLevel(), 30);
    assert.equal(east.getLevel(), 70);

    // 2. Charge flywheel >= 25 using Space
    instance.input.handleKeyDown('Space', false);
    for (let i = 0; i < 90; i += 1) {
      instance.game.step(1 / 60);
    }
    instance.input.handleKeyUp('Space');
    assert.ok(instance.flywheel.getEnergy() >= 25);
    assert.equal(
      instance.puzzle.getObjective('charge-flywheel').status,
      OBJECTIVE_STATUS.COMPLETED
    );
    assert.equal(
      instance.puzzle.getObjective('open-reservoir-gate').status,
      OBJECTIVE_STATUS.ACTIVE
    );

    // 3. Move near gate (480, 140) and press E to toggle gate open via auto-registered interactable
    instance.player.setPosition(480, 175);
    instance.game.step(1 / 60);
    assert.equal(instance.interaction.getActiveTarget()?.id, 'gate:l1-gate-sluice');

    instance.input.handleKeyDown('KeyE', false);
    instance.game.step(1 / 60);
    instance.input.handleKeyUp('KeyE');

    assert.equal(gate.isOpen(), true);
    assert.equal(siphon.isEnabled(), true);
    assert.equal(
      instance.puzzle.getObjective('open-reservoir-gate').status,
      OBJECTIVE_STATUS.COMPLETED
    );

    // 4. Simulate gravity-driven equalization while checking water conservation at each step
    for (let i = 0; i < 900; i += 1) {
      instance.game.step(1 / 60);
      const total = west.getLevel() + east.getLevel();
      assert.ok(Math.abs(total - initialTotalWater) < 1e-6, `Water mass drifted: ${total}`);
    }

    assert.ok(east.getLevel() < 55 && east.getLevel() >= 50);
    assert.ok(west.getLevel() > 45 && west.getLevel() <= 50);
    assert.equal(west.isSynchronized(), true);
    assert.equal(east.isSynchronized(), true);
    assert.equal(
      instance.puzzle.getObjective('synchronize-reservoirs').status,
      OBJECTIVE_STATUS.COMPLETED
    );
    assert.equal(
      instance.puzzle.getObjective('inspect-turbine').status,
      OBJECTIVE_STATUS.ACTIVE
    );

    // 5. Approach turbine core (outside 88x88 obstacle, inside range 86) and press E to finish
    instance.player.setPosition(480, 340);
    instance.game.step(1 / 60);
    assert.equal(instance.interaction.getActiveTarget()?.id, 'l1-turbine-core');

    instance.input.handleKeyDown('KeyE', false);
    instance.game.step(1 / 60);
    instance.input.handleKeyUp('KeyE');

    const puzzleSnap = instance.puzzle.getSnapshot();
    assert.equal(puzzleSnap.status, PUZZLE_STATUS.COMPLETED);
    assert.equal(puzzleSnap.completed, true);
    assert.equal(puzzleSnap.failed, false);
    assert.equal(instance.progression.getSnapshot().unlockedLevel, 2);
    assert.deepEqual(instance.progression.getSnapshot().completedLevels, [1]);

    // 6. Restart restores Level 1 baseline cleanly while preserving campaign unlock
    instance.restart();
    assert.equal(instance.flywheel.getEnergy(), 0);
    assert.equal(west.getLevel(), 30);
    assert.equal(east.getLevel(), 70);
    assert.equal(gate.isOpen(), false);
    assert.equal(siphon.isEnabled(), false);
    assert.equal(instance.puzzle.getSnapshot().status, PUZZLE_STATUS.ACTIVE);
    assert.equal(instance.progression.getSnapshot().unlockedLevel, 2);
    assert.deepEqual(instance.progression.getSnapshot().completedLevels, [1]);

    instance.destroy();
  });
});
