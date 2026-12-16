import test from 'node:test';
import assert from 'node:assert/strict';

import { GAME_CONFIG, GAME_MODES } from '../src/core/index.js';
import { SIPHON_STATES } from '../src/entities/siphon.js';
import {
  CAMPAIGN_LEVELS,
  LEVEL_1_SILENT_RESERVOIR,
  LEVEL_2_SILTED_SIPHON,
  normalizeLevelDefinition
} from '../src/levels/index.js';
import { rectsOverlap } from '../src/systems/collision.js';
import { OBJECTIVE_STATUS, PUZZLE_STATUS } from '../src/systems/puzzle.js';
import { DEFAULT_DEMO_PUZZLE, bootstrapGame } from '../src/main.js';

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
  const surfaces = new Map();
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
      const surf = {
        width: 0,
        height: 0,
        getContext: (t) => (t === '2d' ? fakeCtx : null)
      };
      surfaces.set(surfaces.size, surf);
      return surf;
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

function createLevel2Boot(unlockedLevel = 2) {
  const { fakeDoc, fakeWin } = createFakeDomEnv();
  const completedLevels = Array.from({ length: unlockedLevel - 1 }, (_, idx) => idx + 1);
  const storage = createMemoryStorage({
    'dynamo-clepsydra:progression': JSON.stringify({
      version: 1,
      unlockedLevel,
      completedLevels
    })
  });
  const boot = bootstrapGame({
    doc: fakeDoc,
    win: fakeWin,
    levels: CAMPAIGN_LEVELS,
    progressionOptions: { storage }
  });
  if (unlockedLevel >= 2) {
    boot.loadLevel(2);
  }
  return boot;
}

function stepRealWalkTo(instance, targetX, targetY, { dt = 1 / 60, maxSteps = 1200, tolerance = 8 } = {}) {
  const { input, game, player } = instance;
  let downX = null;
  let downY = null;

  const releaseAll = () => {
    if (downX) {
      input.handleKeyUp(downX);
      downX = null;
    }
    if (downY) {
      input.handleKeyUp(downY);
      downY = null;
    }
  };

  try {
    for (let i = 0; i < maxSteps; i += 1) {
      const pos = player.getPosition();
      const dx = targetX - pos.x;
      const dy = targetY - pos.y;
      if (Math.hypot(dx, dy) <= tolerance) {
        releaseAll();
        return true;
      }

      const wantX = Math.abs(dx) > 4 ? (dx > 0 ? 'KeyD' : 'KeyA') : null;
      const wantY = Math.abs(dy) > 4 ? (dy > 0 ? 'KeyS' : 'KeyW') : null;

      if (downX && downX !== wantX) {
        input.handleKeyUp(downX);
        downX = null;
      }
      if (downY && downY !== wantY) {
        input.handleKeyUp(downY);
        downY = null;
      }
      if (wantX && !downX) {
        input.handleKeyDown(wantX, false);
        downX = wantX;
      }
      if (wantY && !downY) {
        input.handleKeyDown(wantY, false);
        downY = wantY;
      }

      game.step(dt);
    }
    return false;
  } finally {
    releaseAll();
  }
}

test('LEVEL_2_SILTED_SIPHON exposes valid normalized schema, explicit 1280x720 geometry, spawn clearance, and puzzle config', () => {
  assert.ok(Object.isFrozen(LEVEL_2_SILTED_SIPHON));
  assert.equal(LEVEL_2_SILTED_SIPHON.number, 2);
  assert.equal(LEVEL_2_SILTED_SIPHON.id, 'level-2-silted-siphon');
  assert.equal(LEVEL_2_SILTED_SIPHON.name, 'The Silted Siphon');
  assert.equal(LEVEL_2_SILTED_SIPHON.subtitle, 'Twin Sluice Vault');

  assert.deepEqual(CAMPAIGN_LEVELS.slice(0, 2), [LEVEL_1_SILENT_RESERVOIR, LEVEL_2_SILTED_SIPHON]);
  assert.equal(GAME_CONFIG.totalLevels, 5);

  const normalized = normalizeLevelDefinition(LEVEL_2_SILTED_SIPHON);
  assert.deepEqual(normalized.worldLayout.worldBounds, { minX: 0, minY: 0, maxX: 1280, maxY: 720 });
  assert.deepEqual(normalized.worldLayout.walkableBounds, { minX: 64, minY: 56, maxX: 1216, maxY: 664 });
  assert.deepEqual(normalized.camera.worldBounds, { minX: 0, minY: 0, maxX: 1280, maxY: 720 });

  // Explicit layout subsections centered on (640, 360) instead of 960x540 fallback coordinates
  assert.equal(normalized.worldLayout.floor.turbinePit.x, 640);
  assert.equal(normalized.worldLayout.floor.turbinePit.y, 360);
  assert.equal(normalized.worldLayout.machinery.stator.x, 640);
  assert.equal(normalized.worldLayout.machinery.stator.y, 360);
  assert.equal(normalized.worldLayout.structures.pillars.length, 4);
  assert.equal(normalized.worldLayout.structures.platforms.length, 2);
  assert.equal(normalized.obstacles.length, 5); // 4 corner pillars + central turbine core

  // Player spawn fits inside walkable area and avoids all obstacles
  assert.deepEqual(normalized.player, { spawnX: 180, spawnY: 500, facingX: 1, facingY: 0 });
  const halfW = GAME_CONFIG.player.width * 0.5;
  const halfH = GAME_CONFIG.player.height * 0.5;
  const spawnBox = {
    x: normalized.player.spawnX - halfW,
    y: normalized.player.spawnY - halfH,
    width: GAME_CONFIG.player.width,
    height: GAME_CONFIG.player.height
  };
  assert.ok(spawnBox.x >= normalized.worldLayout.walkableBounds.minX);
  assert.ok(spawnBox.y >= normalized.worldLayout.walkableBounds.minY);
  assert.ok(spawnBox.x + spawnBox.width <= normalized.worldLayout.walkableBounds.maxX);
  assert.ok(spawnBox.y + spawnBox.height <= normalized.worldLayout.walkableBounds.maxY);
  for (const obs of normalized.obstacles) {
    assert.equal(rectsOverlap(spawnBox, obs), false, `Spawn overlaps obstacle ${obs.id}`);
  }

  // Energy and hazard configuration
  assert.equal(normalized.flywheel.initialEnergy, 10);
  assert.equal(normalized.shadow.enabled, true);
  assert.deepEqual(normalized.shadow.worldBounds, { minX: 64, minY: 56, maxX: 1216, maxY: 664 });
  assert.equal(normalized.torque.enabled, false);

  // Three vessels totaling 150 initial water
  assert.equal(normalized.vessels.length, 3);
  const totalWater = normalized.vessels.reduce((sum, v) => sum + v.currentLevel, 0);
  assert.equal(totalWater, 150);
  assert.deepEqual(
    normalized.vessels.map((v) => ({ id: v.id, x: v.x, y: v.y, cur: v.currentLevel, tgt: v.targetLevel })),
    [
      { id: 'l2-vessel-west', x: 320, y: 200, cur: 90, tgt: 50 },
      { id: 'l2-vessel-mid', x: 640, y: 200, cur: 40, tgt: 50 },
      { id: 'l2-vessel-east', x: 960, y: 200, cur: 20, tgt: 50 }
    ]
  );

  // Two directional siphons & two independent gates
  assert.equal(normalized.siphons.length, 2);
  assert.equal(normalized.siphons[0].sourceId, 'l2-vessel-west');
  assert.equal(normalized.siphons[0].destinationId, 'l2-vessel-mid');
  assert.equal(normalized.siphons[1].sourceId, 'l2-vessel-mid');
  assert.equal(normalized.siphons[1].destinationId, 'l2-vessel-east');

  assert.equal(normalized.gates.length, 2);
  assert.deepEqual(normalized.gates[0].siphonIds, ['l2-siphon-west-mid']);
  assert.deepEqual(normalized.gates[1].siphonIds, ['l2-siphon-mid-east']);

  // Unique IDs across all entity collections
  const allIds = [
    ...normalized.vessels.map((v) => v.id),
    ...normalized.siphons.map((s) => s.id),
    ...normalized.gates.map((g) => g.id),
    ...normalized.interactables.map((i) => i.id)
  ];
  assert.equal(new Set(allIds).size, allIds.length);

  // Puzzle metadata & conditions
  assert.equal(normalized.puzzle.id, 'level-2-puzzle');
  assert.deepEqual(
    normalized.puzzle.objectives.map((o) => o.id),
    ['open-west-sluice', 'open-east-sluice', 'charge-dynamo', 'equalize-conduits', 'seal-vault-outlet']
  );
  assert.equal(normalized.puzzle.failureConditions.length, 1);
  assert.equal(normalized.puzzle.failureConditions[0].type, 'shadowCaught');
  assert.equal(
    normalized.puzzle.failureConditions[0].reason,
    'Your three-second shadow caught up to you.'
  );
});

test('Campaign switching starts at Level 1, unlocks and hot-swaps to Level 2 cleanly, and preserves default demo mode', () => {
  const { fakeDoc, fakeWin } = createFakeDomEnv();
  const storage = createMemoryStorage();

  withMockRaf(() => {
    // Default no-levels bootstrap still loads demo chamber cleanly
    const demo = bootstrapGame({
      doc: fakeDoc,
      win: fakeWin,
      progressionOptions: { storage: createMemoryStorage() }
    });
    assert.equal(demo.puzzle.getSnapshot().id, DEFAULT_DEMO_PUZZLE.id);
    demo.destroy();

    // Campaign bootstrap starts on Level 1 (The Silent Reservoir)
    const campaign = bootstrapGame({
      doc: fakeDoc,
      win: fakeWin,
      levels: CAMPAIGN_LEVELS,
      progressionOptions: { storage }
    });

    assert.equal(campaign.levelLoader.getCurrentLevel().id, 'level-1-silent-reservoir');
    assert.throws(() => campaign.loadLevel(2), RangeError);

    // Solve Level 1 to unlock Level 2
    campaign.input.handleKeyDown('Space', false);
    for (let i = 0; i < 90; i += 1) {
      campaign.game.step(1 / 60);
    }
    campaign.input.handleKeyUp('Space');
    campaign.gates.open('l1-gate-sluice');
    for (let i = 0; i < 900; i += 1) {
      campaign.game.step(1 / 60);
    }
    campaign.player.setPosition(480, 340);
    campaign.game.step(1 / 60);
    campaign.input.handleKeyDown('KeyE', false);
    campaign.game.step(1 / 60);
    campaign.input.handleKeyUp('KeyE');
    assert.equal(campaign.puzzle.isCompleted(), true);
    assert.equal(campaign.progression.getSnapshot().unlockedLevel, 2);

    // Load Level 2 cleanly through loadLevel(2)
    const loaded = campaign.loadLevel(2);
    assert.equal(loaded.number, 2);
    assert.equal(campaign.game.getState().mode, GAME_MODES.RUNNING);
    assert.equal(campaign.levelLoader.getCurrentLevel().id, 'level-2-silted-siphon');
    assert.equal(campaign.worldLayers.getLayout().id, 'layout-level-2-silted-siphon');
    assert.deepEqual(campaign.cameraSystem.getWorldBounds(), { minX: 0, minY: 0, maxX: 1280, maxY: 720 });
    assert.equal(campaign.flywheel.getEnergy(), 10);
    assert.equal(campaign.shadow.isEnabled(), true);
    assert.deepEqual(campaign.shadow.getWorldBounds(), { minX: 64, minY: 56, maxX: 1216, maxY: 664 });
    assert.equal(campaign.torque.isEnabled(), false);

    // Level 2 entities present, zero Level 1 leftovers
    assert.equal(campaign.waterVessels.has('l2-vessel-west'), true);
    assert.equal(campaign.waterVessels.has('l2-vessel-mid'), true);
    assert.equal(campaign.waterVessels.has('l2-vessel-east'), true);
    assert.equal(campaign.waterVessels.has('l1-basin-west'), false);
    assert.equal(campaign.siphons.has('l2-siphon-west-mid'), true);
    assert.equal(campaign.siphons.has('l2-siphon-mid-east'), true);
    assert.equal(campaign.siphons.has('l1-siphon-upper'), false);
    assert.equal(campaign.gates.has('l2-gate-west'), true);
    assert.equal(campaign.gates.has('l2-gate-east'), true);
    assert.equal(campaign.gates.has('l1-gate-sluice'), false);
    assert.equal(campaign.interaction.has('l2-exit-valve'), true);
    assert.equal(campaign.interaction.has('gate:l2-gate-west'), true);
    assert.equal(campaign.interaction.has('gate:l2-gate-east'), true);
    assert.equal(campaign.interaction.has('l1-turbine-core'), false);
    assert.equal(campaign.puzzle.getSnapshot().id, 'level-2-puzzle');

    campaign.destroy();
  });
});

test('Level 2 gravity siphon routing requires both gates and conserves 150 units of water', () => {
  withMockRaf(() => {
    // Case 1: Closed gates block both siphons
    const blocked = createLevel2Boot(2);
    const w0 = blocked.waterVessels.get('l2-vessel-west');
    const m0 = blocked.waterVessels.get('l2-vessel-mid');
    const e0 = blocked.waterVessels.get('l2-vessel-east');
    assert.equal(blocked.siphons.get('l2-siphon-west-mid').getState(), SIPHON_STATES.DISABLED);
    assert.equal(blocked.siphons.get('l2-siphon-mid-east').getState(), SIPHON_STATES.DISABLED);
    blocked.game.step(3.0);
    assert.equal(w0.getLevel(), 90);
    assert.equal(m0.getLevel(), 40);
    assert.equal(e0.getLevel(), 20);
    blocked.destroy();

    // Case 2: Only West gate opened -> west/mid equalize around 65, east stays 20 (not synchronized)
    const westOnly = createLevel2Boot(2);
    westOnly.gates.open('l2-gate-west');
    for (let i = 0; i < 600; i += 1) {
      westOnly.game.step(1 / 60);
    }
    const wW = westOnly.waterVessels.get('l2-vessel-west').getLevel();
    const mW = westOnly.waterVessels.get('l2-vessel-mid').getLevel();
    const eW = westOnly.waterVessels.get('l2-vessel-east').getLevel();
    assert.ok(Math.abs(wW + mW + eW - 150) < 1e-6);
    assert.equal(eW, 20);
    assert.ok(wW > 60 && mW > 60);
    assert.equal(westOnly.waterVessels.get('l2-vessel-east').isSynchronized(), false);
    assert.notEqual(
      westOnly.puzzle.getObjective('equalize-conduits').status,
      OBJECTIVE_STATUS.COMPLETED
    );
    westOnly.destroy();

    // Case 3: Only East gate opened -> mid/east equalize around 30, west stays 90 (not synchronized)
    const eastOnly = createLevel2Boot(2);
    eastOnly.gates.open('l2-gate-east');
    for (let i = 0; i < 600; i += 1) {
      eastOnly.game.step(1 / 60);
    }
    const wE = eastOnly.waterVessels.get('l2-vessel-west').getLevel();
    const mE = eastOnly.waterVessels.get('l2-vessel-mid').getLevel();
    const eE = eastOnly.waterVessels.get('l2-vessel-east').getLevel();
    assert.ok(Math.abs(wE + mE + eE - 150) < 1e-6);
    assert.equal(wE, 90);
    assert.ok(mE < 35 && eE < 35);
    assert.equal(eastOnly.waterVessels.get('l2-vessel-west').isSynchronized(), false);
    assert.notEqual(
      eastOnly.puzzle.getObjective('equalize-conduits').status,
      OBJECTIVE_STATUS.COMPLETED
    );
    eastOnly.destroy();

    // Case 4: Both gates open -> west -> mid -> east converges smoothly to ~50 while conserving 150 water
    const both = createLevel2Boot(2);
    const west = both.waterVessels.get('l2-vessel-west');
    const mid = both.waterVessels.get('l2-vessel-mid');
    const east = both.waterVessels.get('l2-vessel-east');
    both.gates.open('l2-gate-west');
    both.gates.open('l2-gate-east');

    for (let i = 0; i < 1200; i += 1) {
      both.game.step(1 / 60);
      const sum = west.getLevel() + mid.getLevel() + east.getLevel();
      assert.ok(Math.abs(sum - 150) < 1e-6, `Expected total water 150, got ${sum}`);
    }

    assert.equal(west.isSynchronized(), true);
    assert.equal(mid.isSynchronized(), true);
    assert.equal(east.isSynchronized(), true);
    assert.equal(both.puzzle.getObjective('equalize-conduits').status, OBJECTIVE_STATUS.COMPLETED);
    both.destroy();
  });
});

test('Level 2 real-input navigation loop completes chamber cleanly without unavoidable Shadow catch and unlocks Level 3', () => {
  withMockRaf(() => {
    const instance = createLevel2Boot(2);

    // 1. Walk via real WASD inputs from spawn (180, 500) to West Relay Gate (480, 200) and toggle E
    assert.equal(stepRealWalkTo(instance, 480, 225), true);
    assert.equal(instance.interaction.getActiveTarget()?.id, 'gate:l2-gate-west');
    instance.input.handleKeyDown('KeyE', false);
    instance.game.step(1 / 60);
    instance.input.handleKeyUp('KeyE');
    assert.equal(instance.gates.get('l2-gate-west').isOpen(), true);
    assert.equal(instance.puzzle.getObjective('open-west-sluice').status, OBJECTIVE_STATUS.COMPLETED);

    // 2. Walk east to East Outlet Gate (800, 200) and toggle E (Shadow activates smoothly behind us)
    assert.equal(stepRealWalkTo(instance, 800, 225), true);
    assert.equal(instance.interaction.getActiveTarget()?.id, 'gate:l2-gate-east');
    instance.input.handleKeyDown('KeyE', false);
    instance.game.step(1 / 60);
    instance.input.handleKeyUp('KeyE');
    assert.equal(instance.gates.get('l2-gate-east').isOpen(), true);
    assert.equal(instance.puzzle.getObjective('open-east-sluice').status, OBJECTIVE_STATUS.COMPLETED);
    assert.equal(instance.shadow.getSnapshot().active, true);
    assert.equal(instance.shadow.getSnapshot().caught, false);

    // 3. Charge flywheel safely in two brief bursts separated by patrol legs around the chamber perimeter
    assert.equal(stepRealWalkTo(instance, 960, 240), true);
    instance.input.handleKeyDown('Space', false);
    for (let i = 0; i < 60; i += 1) {
      instance.game.step(1 / 60); // +20 energy in 1.0s (safe below 3.0s delay)
    }
    instance.input.handleKeyUp('Space');
    assert.equal(instance.shadow.getSnapshot().caught, false);

    assert.equal(stepRealWalkTo(instance, 960, 500), true);
    instance.input.handleKeyDown('Space', false);
    for (let i = 0; i < 45; i += 1) {
      instance.game.step(1 / 60); // +15 energy (10 + 20 + 15 = 45 >= 40)
    }
    instance.input.handleKeyUp('Space');
    assert.ok(instance.flywheel.getEnergy() >= 40);
    assert.equal(instance.puzzle.getObjective('charge-dynamo').status, OBJECTIVE_STATUS.COMPLETED);

    // 4. Loop cleanly along open perimeter corridors until all 3 vessels equalize while evading Shadow
    const loopWaypoints = [
      [320, 500],
      [320, 240],
      [960, 240],
      [960, 500]
    ];
    let lapIdx = 0;
    while (
      instance.puzzle.getObjective('equalize-conduits').status !== OBJECTIVE_STATUS.COMPLETED &&
      lapIdx < 16
    ) {
      const [wx, wy] = loopWaypoints[lapIdx % loopWaypoints.length];
      assert.equal(stepRealWalkTo(instance, wx, wy), true);
      assert.equal(instance.shadow.getSnapshot().caught, false);
      lapIdx += 1;
    }
    assert.equal(instance.puzzle.getObjective('equalize-conduits').status, OBJECTIVE_STATUS.COMPLETED);

    // 5. Walk to Vault Outlet Valve (640, 540) and press E to complete Level 2
    assert.equal(stepRealWalkTo(instance, 640, 500), true);
    assert.equal(instance.interaction.getActiveTarget()?.id, 'l2-exit-valve');
    instance.input.handleKeyDown('KeyE', false);
    instance.game.step(1 / 60);
    instance.input.handleKeyUp('KeyE');

    const puzzleSnap = instance.puzzle.getSnapshot();
    assert.equal(puzzleSnap.status, PUZZLE_STATUS.COMPLETED);
    assert.equal(puzzleSnap.completed, true);
    assert.equal(puzzleSnap.failed, false);
    assert.equal(instance.shadow.getSnapshot().caught, false);
    assert.equal(instance.progression.getSnapshot().unlockedLevel, 3);
    assert.deepEqual(instance.progression.getSnapshot().completedLevels, [1, 2]);

    // 6. Restart restores Level 2 clean entry state while preserving Level 3 unlock
    instance.restart();
    assert.equal(instance.levelLoader.getCurrentLevel().number, 2);
    assert.equal(instance.flywheel.getEnergy(), 10);
    assert.equal(instance.waterVessels.get('l2-vessel-west').getLevel(), 90);
    assert.equal(instance.waterVessels.get('l2-vessel-mid').getLevel(), 40);
    assert.equal(instance.waterVessels.get('l2-vessel-east').getLevel(), 20);
    assert.equal(instance.gates.get('l2-gate-west').isOpen(), false);
    assert.equal(instance.gates.get('l2-gate-east').isOpen(), false);
    assert.equal(instance.shadow.getSnapshot().active, false);
    assert.equal(instance.shadow.getSnapshot().caught, false);
    assert.equal(instance.puzzle.getSnapshot().status, PUZZLE_STATUS.ACTIVE);
    assert.equal(instance.progression.getSnapshot().unlockedLevel, 3);

    instance.destroy();
  });
});

test('Level 2 Trailing Shadow enforces departure startup guard, activates after 3s delay, and fails puzzle on catch', () => {
  withMockRaf(() => {
    const instance = createLevel2Boot(2);

    // 1. Standing still near spawn keeps Shadow dormant due to startupDepartureDistance = 32
    for (let i = 0; i < 240; i += 1) {
      instance.game.step(1 / 60); // 4.0s at spawn
    }
    let shadowSnap = instance.shadow.getSnapshot();
    assert.equal(shadowSnap.enabled, true);
    assert.equal(shadowSnap.hasDeparted, false);
    assert.equal(shadowSnap.active, false);
    assert.equal(shadowSnap.caught, false);
    assert.equal(instance.puzzle.isFailed(), false);

    // 2. Walk away (> 32 px) so Shadow activates after 3s delay, then stop and wait > 3s for catch
    assert.equal(stepRealWalkTo(instance, 420, 500), true);
    for (let i = 0; i < 210; i += 1) {
      instance.game.step(1 / 60);
      if (instance.puzzle.isFailed()) {
        break;
      }
    }

    shadowSnap = instance.shadow.getSnapshot();
    const puzzleSnap = instance.puzzle.getSnapshot();
    assert.equal(shadowSnap.hasDeparted, true);
    assert.equal(shadowSnap.active, true);
    assert.equal(shadowSnap.caught, true);
    assert.equal(puzzleSnap.status, PUZZLE_STATUS.FAILED);
    assert.equal(puzzleSnap.failed, true);
    assert.equal(puzzleSnap.failureReason, 'Your three-second shadow caught up to you.');

    instance.destroy();
  });
});
