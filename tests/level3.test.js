import test from 'node:test';
import assert from 'node:assert/strict';

import { GAME_CONFIG, GAME_MODES } from '../src/core/index.js';
import { SIPHON_STATES } from '../src/entities/siphon.js';
import {
  CAMPAIGN_LEVELS,
  LEVEL_1_SILENT_RESERVOIR,
  LEVEL_2_SILTED_SIPHON,
  LEVEL_3_COUNTERWEIGHT_VAULT,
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

function createLevel3Boot(unlockedLevel = 3) {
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
  if (unlockedLevel >= 3) {
    boot.loadLevel(3);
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

test('LEVEL_3_COUNTERWEIGHT_VAULT exposes valid normalized schema, explicit layout, capacities, and puzzle references', () => {
  assert.ok(Object.isFrozen(LEVEL_3_COUNTERWEIGHT_VAULT));
  assert.equal(LEVEL_3_COUNTERWEIGHT_VAULT.number, 3);
  assert.equal(LEVEL_3_COUNTERWEIGHT_VAULT.id, 'level-3-counterweight-vault');
  assert.equal(LEVEL_3_COUNTERWEIGHT_VAULT.name, 'The Counterweight Vault');
  assert.equal(LEVEL_3_COUNTERWEIGHT_VAULT.subtitle, 'Three-Stage Counterweight Cascade');

  assert.deepEqual(CAMPAIGN_LEVELS.slice(0, 3), [
    LEVEL_1_SILENT_RESERVOIR,
    LEVEL_2_SILTED_SIPHON,
    LEVEL_3_COUNTERWEIGHT_VAULT
  ]);
  assert.equal(GAME_CONFIG.totalLevels, 5);

  const normalized = normalizeLevelDefinition(LEVEL_3_COUNTERWEIGHT_VAULT);
  assert.deepEqual(normalized.worldLayout.worldBounds, { minX: 0, minY: 0, maxX: 1280, maxY: 720 });
  assert.deepEqual(normalized.worldLayout.walkableBounds, { minX: 64, minY: 56, maxX: 1216, maxY: 664 });
  assert.deepEqual(normalized.camera.worldBounds, { minX: 0, minY: 0, maxX: 1280, maxY: 720 });
  assert.equal(normalized.worldLayout.floor.turbinePit.x, 640);
  assert.equal(normalized.worldLayout.floor.turbinePit.y, 360);
  assert.equal(normalized.worldLayout.machinery.stator.x, 640);
  assert.equal(normalized.worldLayout.machinery.stator.y, 360);
  assert.equal(normalized.worldLayout.structures.pillars.length, 4);
  assert.equal(normalized.obstacles.length, 5); // 4 corner pillars + turbine-core

  // Spawn is valid and unobstructed
  assert.deepEqual(normalized.player, { spawnX: 180, spawnY: 360, facingX: 1, facingY: 0 });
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

  // Hazards & energy
  assert.equal(normalized.flywheel.initialEnergy, 15);
  assert.equal(normalized.shadow.enabled, true);
  assert.deepEqual(normalized.shadow.worldBounds, { minX: 64, minY: 56, maxX: 1216, maxY: 664 });
  assert.equal(normalized.torque.enabled, false);

  // Vessels, capacities, targets & water conservation sum
  assert.equal(normalized.vessels.length, 4);
  const initialTotal = normalized.vessels.reduce((s, v) => s + v.currentLevel, 0);
  const targetTotal = normalized.vessels.reduce((s, v) => s + v.targetLevel, 0);
  assert.equal(initialTotal, 160);
  assert.equal(targetTotal, 160);
  assert.deepEqual(
    normalized.vessels.map((v) => ({
      id: v.id,
      min: v.minCapacity,
      max: v.maxCapacity,
      cur: v.currentLevel,
      tgt: v.targetLevel
    })),
    [
      { id: 'l3-head-tank', min: 0, max: 100, cur: 100, tgt: 30 },
      { id: 'l3-cw-west', min: 0, max: 55, cur: 10, tgt: 55 },
      { id: 'l3-cw-east', min: 0, max: 45, cur: 35, tgt: 45 },
      { id: 'l3-sump-south', min: 0, max: 100, cur: 15, tgt: 30 }
    ]
  );

  // Siphons & exclusive gates
  assert.equal(normalized.siphons.length, 3);
  assert.equal(normalized.gates.length, 3);
  assert.deepEqual(normalized.gates[0].siphonIds, ['l3-siphon-west']);
  assert.deepEqual(normalized.gates[1].siphonIds, ['l3-siphon-east']);
  assert.deepEqual(normalized.gates[2].siphonIds, ['l3-siphon-sump']);
  assert.equal(normalized.gates[2].orientation, 'vertical');

  assert.equal(normalized.interactables[0].id, 'l3-vault-exit');
  assert.equal(normalized.interactables[0].range, 72);
  assert.equal(normalized.puzzle.id, 'level-3-puzzle');
  assert.deepEqual(
    normalized.puzzle.objectives.map((o) => o.id),
    [
      'open-west-counterweight',
      'balance-west-counterweight',
      'open-east-counterweight',
      'balance-east-counterweight',
      'open-sump-drain',
      'stabilize-counterweights',
      'charge-vault-flywheel',
      'unlock-vault-exit'
    ]
  );
  assert.equal(normalized.puzzle.failureConditions[0].type, 'shadowCaught');
  assert.equal(
    normalized.puzzle.failureConditions[0].reason,
    'Your three-second shadow caught up to you.'
  );
});

test('Level 3 water cascade blocks initially, respects capacity ceilings, conserves 160 mass, and supports early objective triggers', () => {
  withMockRaf(() => {
    // 1. Staged sequence + mass & maxCapacity checks
    const instance = createLevel3Boot(3);
    const head = instance.waterVessels.get('l3-head-tank');
    const west = instance.waterVessels.get('l3-cw-west');
    const east = instance.waterVessels.get('l3-cw-east');
    const sump = instance.waterVessels.get('l3-sump-south');

    assert.equal(instance.gates.get('l3-gate-west').isOpen(), false);
    assert.equal(instance.gates.get('l3-gate-east').isOpen(), false);
    assert.equal(instance.gates.get('l3-gate-sump').isOpen(), false);
    assert.equal(instance.siphons.get('l3-siphon-west').getState(), SIPHON_STATES.DISABLED);
    assert.equal(instance.siphons.get('l3-siphon-east').getState(), SIPHON_STATES.DISABLED);
    assert.equal(instance.siphons.get('l3-siphon-sump').getState(), SIPHON_STATES.DISABLED);

    instance.game.step(2.0);
    assert.deepEqual(
      [head.getLevel(), west.getLevel(), east.getLevel(), sump.getLevel()],
      [100, 10, 35, 15]
    );

    const assertMassConserved = () => {
      const total = head.getLevel() + west.getLevel() + east.getLevel() + sump.getLevel();
      assert.ok(Math.abs(total - 160) < 1e-6, `Expected total water 160, got ${total}`);
    };

    // Stage 1: West counterweight fills toward 55 without exceeding maxCapacity 55
    instance.gates.open('l3-gate-west');
    for (let i = 0; i < 480; i += 1) {
      instance.game.step(1 / 60);
      assertMassConserved();
      assert.ok(west.getLevel() <= 55 + 1e-9);
    }
    assert.equal(west.isSynchronized(), true);
    assert.equal(east.getLevel(), 35);
    assert.equal(sump.getLevel(), 15);

    // Stage 2: East counterweight fills toward 45 without exceeding maxCapacity 45
    instance.gates.open('l3-gate-east');
    for (let i = 0; i < 360; i += 1) {
      instance.game.step(1 / 60);
      assertMassConserved();
      assert.ok(east.getLevel() <= 45 + 1e-9);
    }
    assert.equal(east.isSynchronized(), true);
    assert.equal(sump.getLevel(), 15);

    // Stage 3: Sump gate drains head tank toward equilibrium (30, 30)
    instance.gates.open('l3-gate-sump');
    for (let i = 0; i < 600; i += 1) {
      instance.game.step(1 / 60);
      assertMassConserved();
    }
    assert.equal(head.isSynchronized(), true);
    assert.equal(west.isSynchronized(), true);
    assert.equal(east.isSynchronized(), true);
    assert.equal(sump.isSynchronized(), true);
    assert.equal(
      instance.puzzle.getObjective('stabilize-counterweights').status,
      OBJECTIVE_STATUS.COMPLETED
    );
    instance.destroy();

    // 2. Early-trigger player timing: open next gate the exact tick previous sync objective completes
    const early = createLevel3Boot(3);
    early.gates.open('l3-gate-west');
    for (let i = 0; i < 600; i += 1) {
      early.game.step(1 / 60);
      if (early.puzzle.getObjective('balance-west-counterweight').status === OBJECTIVE_STATUS.COMPLETED) {
        break;
      }
    }
    assert.equal(
      early.puzzle.getObjective('open-east-counterweight').status,
      OBJECTIVE_STATUS.ACTIVE
    );

    early.gates.open('l3-gate-east');
    for (let i = 0; i < 600; i += 1) {
      early.game.step(1 / 60);
      if (early.puzzle.getObjective('balance-east-counterweight').status === OBJECTIVE_STATUS.COMPLETED) {
        break;
      }
    }
    assert.equal(early.puzzle.getObjective('open-sump-drain').status, OBJECTIVE_STATUS.ACTIVE);

    early.gates.open('l3-gate-sump');
    for (let i = 0; i < 720; i += 1) {
      early.game.step(1 / 60);
      if (early.puzzle.getObjective('stabilize-counterweights').status === OBJECTIVE_STATUS.COMPLETED) {
        break;
      }
    }

    assert.equal(
      early.puzzle.getObjective('stabilize-counterweights').status,
      OBJECTIVE_STATUS.COMPLETED
    );
    const totalEarly =
      early.waterVessels.get('l3-head-tank').getLevel() +
      early.waterVessels.get('l3-cw-west').getLevel() +
      early.waterVessels.get('l3-cw-east').getLevel() +
      early.waterVessels.get('l3-sump-south').getLevel();
    assert.ok(Math.abs(totalEarly - 160) < 1e-6);
    early.destroy();
  });
});

test('Level 3 puzzle dependencies, flywheel charging, Shadow evasion/catch, and progression integration work end-to-end', () => {
  const { fakeDoc, fakeWin } = createFakeDomEnv();
  const storage = createMemoryStorage();

  withMockRaf(() => {
    // 1. Default no-arg bootstrap preserves DEFAULT_DEMO_PUZZLE
    const demo = bootstrapGame({
      doc: fakeDoc,
      win: fakeWin,
      progressionOptions: { storage: createMemoryStorage() }
    });
    assert.equal(demo.puzzle.getSnapshot().id, DEFAULT_DEMO_PUZZLE.id);
    demo.destroy();

    // 2. Campaign starts on Level 1, unlocks Level 2, unlocks Level 3, rejects locked selections
    const campaign = bootstrapGame({
      doc: fakeDoc,
      win: fakeWin,
      levels: CAMPAIGN_LEVELS,
      progressionOptions: { storage }
    });
    assert.equal(campaign.levelLoader.getCurrentLevel().number, 1);
    assert.throws(() => campaign.loadLevel(3), RangeError);

    // Complete Level 1 -> unlocks Level 2
    campaign.input.handleKeyDown('Space', false);
    for (let i = 0; i < 90; i += 1) campaign.game.step(1 / 60);
    campaign.input.handleKeyUp('Space');
    campaign.gates.open('l1-gate-sluice');
    for (let i = 0; i < 900; i += 1) campaign.game.step(1 / 60);
    campaign.player.setPosition(480, 340);
    campaign.game.step(1 / 60);
    campaign.input.handleKeyDown('KeyE', false);
    campaign.game.step(1 / 60);
    campaign.input.handleKeyUp('KeyE');
    assert.equal(campaign.progression.getSnapshot().unlockedLevel, 2);
    assert.throws(() => campaign.loadLevel(3), RangeError);

    // Load and complete Level 2 -> unlocks Level 3
    campaign.loadLevel(2);
    assert.equal(campaign.levelLoader.getCurrentLevel().id, 'level-2-silted-siphon');
    campaign.gates.open('l2-gate-west');
    campaign.gates.open('l2-gate-east');
    campaign.input.handleKeyDown('Space', false);
    for (let i = 0; i < 95; i += 1) campaign.game.step(1 / 60);
    campaign.input.handleKeyUp('Space');
    for (let i = 0; i < 900; i += 1) {
      campaign.game.step(1 / 60);
      if (campaign.puzzle.getObjective('equalize-conduits').status === OBJECTIVE_STATUS.COMPLETED) {
        break;
      }
    }
    campaign.player.setPosition(640, 500);
    campaign.game.step(1 / 60);
    campaign.input.handleKeyDown('KeyE', false);
    campaign.game.step(1 / 60);
    campaign.input.handleKeyUp('KeyE');
    assert.equal(campaign.progression.getSnapshot().unlockedLevel, 3);

    // Load Level 3 -> verify Level 2 entities cleared and Level 3 puzzle/systems ready
    const loaded3 = campaign.loadLevel(3);
    assert.equal(loaded3.number, 3);
    assert.equal(campaign.game.getState().mode, GAME_MODES.RUNNING);
    assert.equal(campaign.levelLoader.getCurrentLevel().id, 'level-3-counterweight-vault');
    assert.equal(campaign.waterVessels.has('l3-head-tank'), true);
    assert.equal(campaign.waterVessels.has('l2-vessel-west'), false);
    assert.equal(campaign.torque.isEnabled(), false);
    assert.equal(campaign.shadow.isEnabled(), true);
    assert.equal(campaign.flywheel.getEnergy(), 15);

    // Verify dependency gating & premature exit protection
    assert.equal(
      campaign.puzzle.getObjective('open-west-counterweight').status,
      OBJECTIVE_STATUS.ACTIVE
    );
    assert.equal(
      campaign.puzzle.getObjective('balance-west-counterweight').status,
      OBJECTIVE_STATUS.LOCKED
    );
    assert.equal(campaign.puzzle.getObjective('unlock-vault-exit').status, OBJECTIVE_STATUS.LOCKED);

    campaign.interaction.interactWith('l3-vault-exit');
    assert.equal(campaign.puzzle.isCompleted(), false);

    // Complete sequential objectives with real movement & Shadow evasion
    assert.equal(stepRealWalkTo(campaign, 480, 220), true);
    campaign.input.handleKeyDown('KeyE', false);
    campaign.game.step(1 / 60);
    campaign.input.handleKeyUp('KeyE');
    assert.equal(
      campaign.puzzle.getObjective('open-west-counterweight').status,
      OBJECTIVE_STATUS.COMPLETED
    );

    // Patrol west-to-south box loop while waiting for west counterweight + charging flywheel
    campaign.input.handleKeyDown('Space', false);
    assert.equal(stepRealWalkTo(campaign, 320, 480), true);
    campaign.input.handleKeyUp('Space');
    const westLoop = [
      [480, 480],
      [480, 220],
      [320, 220],
      [320, 480]
    ];
    for (let wIdx = 0; wIdx < 12; wIdx += 1) {
      if (
        campaign.puzzle.getObjective('balance-west-counterweight').status ===
        OBJECTIVE_STATUS.COMPLETED
      ) {
        break;
      }
      const [wx, wy] = westLoop[wIdx % westLoop.length];
      assert.equal(stepRealWalkTo(campaign, wx, wy), true);
    }

    assert.equal(stepRealWalkTo(campaign, 800, 220), true);
    campaign.input.handleKeyDown('KeyE', false);
    campaign.game.step(1 / 60);
    campaign.input.handleKeyUp('KeyE');
    assert.equal(
      campaign.puzzle.getObjective('open-east-counterweight').status,
      OBJECTIVE_STATUS.COMPLETED
    );

    campaign.input.handleKeyDown('Space', false);
    assert.equal(stepRealWalkTo(campaign, 960, 460), true);
    campaign.input.handleKeyUp('Space');
    assert.ok(campaign.flywheel.getEnergy() >= 55);
    assert.equal(
      campaign.puzzle.getObjective('charge-vault-flywheel').status,
      OBJECTIVE_STATUS.COMPLETED
    );

    const eastLoop = [
      [780, 460],
      [780, 220],
      [960, 220],
      [960, 460]
    ];
    for (let eIdx = 0; eIdx < 12; eIdx += 1) {
      if (
        campaign.puzzle.getObjective('balance-east-counterweight').status ===
        OBJECTIVE_STATUS.COMPLETED
      ) {
        break;
      }
      const [ex, ey] = eastLoop[eIdx % eastLoop.length];
      assert.equal(stepRealWalkTo(campaign, ex, ey), true);
    }

    assert.equal(stepRealWalkTo(campaign, 740, 360), true);
    campaign.input.handleKeyDown('KeyE', false);
    campaign.game.step(1 / 60);
    campaign.input.handleKeyUp('KeyE');
    assert.equal(
      campaign.puzzle.getObjective('open-sump-drain').status,
      OBJECTIVE_STATUS.COMPLETED
    );

    const patrolWaypoints = [
      [740, 520],
      [320, 520],
      [320, 240],
      [960, 240],
      [960, 520]
    ];
    let patrolIdx = 0;
    while (
      campaign.puzzle.getObjective('stabilize-counterweights').status !== OBJECTIVE_STATUS.COMPLETED &&
      patrolIdx < 16
    ) {
      const [wx, wy] = patrolWaypoints[patrolIdx % patrolWaypoints.length];
      assert.equal(stepRealWalkTo(campaign, wx, wy), true);
      patrolIdx += 1;
    }
    assert.equal(
      campaign.puzzle.getObjective('stabilize-counterweights').status,
      OBJECTIVE_STATUS.COMPLETED
    );
    assert.equal(campaign.puzzle.getObjective('unlock-vault-exit').status, OBJECTIVE_STATUS.ACTIVE);

    const exitPos = campaign.player.getPosition();
    if (exitPos.x < 640 && exitPos.y >= 360) {
      assert.equal(stepRealWalkTo(campaign, 320, 240), true);
      assert.equal(stepRealWalkTo(campaign, 1080, 240), true);
    } else if (exitPos.y < 360) {
      assert.equal(stepRealWalkTo(campaign, 1080, 240), true);
    } else {
      assert.equal(stepRealWalkTo(campaign, 1080, 520), true);
    }
    assert.equal(stepRealWalkTo(campaign, 1080, 360), true);
    assert.equal(campaign.interaction.getActiveTarget()?.id, 'l3-vault-exit');
    campaign.input.handleKeyDown('KeyE', false);
    campaign.game.step(1 / 60);
    campaign.input.handleKeyUp('KeyE');

    assert.equal(campaign.puzzle.getSnapshot().status, PUZZLE_STATUS.COMPLETED);
    assert.equal(campaign.shadow.getSnapshot().caught, false);
    assert.equal(campaign.progression.getSnapshot().unlockedLevel, 4);
    assert.deepEqual(campaign.progression.getSnapshot().completedLevels, [1, 2, 3]);

    // Restart preserves progression unlock while restoring clean Level 3 baseline
    campaign.restart();
    assert.equal(campaign.levelLoader.getCurrentLevel().number, 3);
    assert.equal(campaign.flywheel.getEnergy(), 15);
    assert.equal(campaign.waterVessels.get('l3-head-tank').getLevel(), 100);
    assert.equal(campaign.waterVessels.get('l3-cw-west').getLevel(), 10);
    assert.equal(campaign.waterVessels.get('l3-cw-east').getLevel(), 35);
    assert.equal(campaign.waterVessels.get('l3-sump-south').getLevel(), 15);
    assert.equal(campaign.gates.get('l3-gate-west').isOpen(), false);
    assert.equal(campaign.gates.get('l3-gate-east').isOpen(), false);
    assert.equal(campaign.gates.get('l3-gate-sump').isOpen(), false);
    assert.equal(campaign.puzzle.getSnapshot().status, PUZZLE_STATUS.ACTIVE);
    assert.equal(campaign.progression.getSnapshot().unlockedLevel, 4);
    assert.deepEqual(campaign.progression.getSnapshot().completedLevels, [1, 2, 3]);

    campaign.destroy();

    // 3. Isolated Shadow catch triggers failure reason cleanly
    const failRun = createLevel3Boot(3);
    assert.equal(stepRealWalkTo(failRun, 380, 360), true);
    for (let i = 0; i < 240; i += 1) {
      failRun.game.step(1 / 60);
      if (failRun.puzzle.isFailed()) {
        break;
      }
    }
    const failSnap = failRun.puzzle.getSnapshot();
    assert.equal(failRun.shadow.getSnapshot().caught, true);
    assert.equal(failSnap.status, PUZZLE_STATUS.FAILED);
    assert.equal(failSnap.failureReason, 'Your three-second shadow caught up to you.');
    failRun.destroy();
  });
});
