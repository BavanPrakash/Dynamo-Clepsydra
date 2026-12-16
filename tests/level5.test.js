import test from 'node:test';
import assert from 'node:assert/strict';

import { GAME_CONFIG, GAME_MODES } from '../src/core/index.js';
import { SIPHON_STATES } from '../src/entities/siphon.js';
import {
  CAMPAIGN_LEVELS,
  LEVEL_1_SILENT_RESERVOIR,
  LEVEL_2_SILTED_SIPHON,
  LEVEL_3_COUNTERWEIGHT_VAULT,
  LEVEL_4_BACKSPIN_FOUNDRY,
  LEVEL_5_HEART_OF_DYNAMO,
  normalizeLevelDefinition
} from '../src/levels/index.js';
import { rectsOverlap } from '../src/systems/collision.js';
import { OBJECTIVE_STATUS, PUZZLE_STATUS } from '../src/systems/puzzle.js';
import { TORQUE_STATES } from '../src/systems/torque.js';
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

function createLevel5Boot(unlockedLevel = 5, storage = null) {
  const { fakeDoc, fakeWin } = createFakeDomEnv();
  const completedLevels = Array.from({ length: unlockedLevel - 1 }, (_, idx) => idx + 1);
  const resolvedStorage =
    storage ??
    createMemoryStorage({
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
    progressionOptions: { storage: resolvedStorage }
  });
  if (unlockedLevel >= 5) {
    boot.loadLevel(5);
  }
  return { boot, storage: resolvedStorage, fakeDoc, fakeWin };
}

function stepRealWalkTo(
  instance,
  targetX,
  targetY,
  { dt = 1 / 60, maxSteps = 1200, tolerance = 8, onTick = null } = {}
) {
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
      onTick?.(i);
    }
    return false;
  } finally {
    releaseAll();
  }
}

test('LEVEL_5_HEART_OF_DYNAMO exposes valid normalized schema, 5-level campaign list, layout, and demo preservation', () => {
  assert.ok(Object.isFrozen(LEVEL_5_HEART_OF_DYNAMO));
  assert.equal(LEVEL_5_HEART_OF_DYNAMO.number, 5);
  assert.equal(LEVEL_5_HEART_OF_DYNAMO.id, 'level-5-heart-of-dynamo');
  assert.equal(LEVEL_5_HEART_OF_DYNAMO.name, 'The Heart of the Dynamo');
  assert.equal(LEVEL_5_HEART_OF_DYNAMO.subtitle, 'Core Synchronization');

  assert.deepEqual(CAMPAIGN_LEVELS, [
    LEVEL_1_SILENT_RESERVOIR,
    LEVEL_2_SILTED_SIPHON,
    LEVEL_3_COUNTERWEIGHT_VAULT,
    LEVEL_4_BACKSPIN_FOUNDRY,
    LEVEL_5_HEART_OF_DYNAMO
  ]);
  assert.equal(CAMPAIGN_LEVELS.length, GAME_CONFIG.totalLevels);
  assert.equal(GAME_CONFIG.totalLevels, 5);

  const normalized = normalizeLevelDefinition(LEVEL_5_HEART_OF_DYNAMO);
  assert.deepEqual(normalized.worldLayout.worldBounds, { minX: 0, minY: 0, maxX: 1440, maxY: 810 });
  assert.deepEqual(normalized.worldLayout.walkableBounds, { minX: 72, minY: 64, maxX: 1368, maxY: 746 });
  assert.deepEqual(normalized.camera.worldBounds, normalized.worldLayout.worldBounds);
  assert.deepEqual(normalized.player, { spawnX: 720, spawnY: 620, facingX: 0, facingY: -1 });
  assert.equal(normalized.flywheel.initialEnergy, 0);
  assert.equal(normalized.shadow.enabled, true);
  assert.equal(normalized.torque.enabled, true);
  assert.equal(normalized.torque.warningThreshold, 65);
  assert.equal(normalized.torque.criticalThreshold, 100);
  assert.deepEqual(
    normalized.vessels.map((v) => v.id),
    ['l5-core-reservoir', 'l5-coil-west', 'l5-coil-east', 'l5-condenser-south']
  );
  assert.deepEqual(
    normalized.siphons.map((s) => s.id),
    ['l5-siphon-west', 'l5-siphon-east', 'l5-siphon-condenser']
  );
  assert.deepEqual(
    normalized.gates.map((g) => g.id),
    ['l5-gate-west', 'l5-gate-east', 'l5-gate-condenser']
  );
  assert.equal(normalized.gates.every((g) => g.open === false), true);
  assert.equal(normalized.interactables[0].id, 'l5-dynamo-core');
  assert.equal(normalized.puzzle.objectives.length, 9);
  assert.deepEqual(
    normalized.puzzle.failureConditions.map((c) => c.type),
    ['shadowCaught', 'torqueSpikeLimit']
  );
  assert.equal(normalized.puzzle.failureConditions[1].value, 3);

  // Verify default demo bootstrapGame() remains completely unchanged
  withMockRaf(() => {
    const { fakeDoc, fakeWin } = createFakeDomEnv();
    const demoBoot = bootstrapGame({ doc: fakeDoc, win: fakeWin });
    assert.equal(demoBoot.puzzle.getSnapshot().id, DEFAULT_DEMO_PUZZLE.id);
    assert.equal(demoBoot.shadow.isEnabled(), true);
    assert.equal(demoBoot.torque.isEnabled(), false);
    assert.equal(demoBoot.waterVessels.has('l5-core-reservoir'), false);
    demoBoot.destroy();
  });
});

test('Level 5 water routing conserves 175 total units sequentially, warns against premature condenser drain, and blocks early core activation', () => {
  withMockRaf(() => {
    // 1. Premature condenser opening drains Core Reservoir before West Coil reaches 65
    const { boot: premature } = createLevel5Boot(5);
    premature.gates.open('l5-gate-condenser');
    premature.gates.open('l5-gate-west');
    for (let i = 0; i < 60 * 15; i += 1) {
      premature.game.step(1 / 60);
    }
    const premWest = premature.waterVessels.get('l5-coil-west').getSnapshot();
    const premTotal = premature.waterVessels
      .getSnapshot()
      .vessels.reduce((sum, v) => sum + v.currentLevel, 0);
    assert.ok(Math.abs(premTotal - 175) < 1e-6);
    assert.ok(premWest.currentLevel < 65, `expected premature condenser to starve West Coil (<65), got ${premWest.currentLevel}`);
    assert.equal(premature.puzzle.getObjective('stabilize-all-vessels').status, OBJECTIVE_STATUS.LOCKED);
    premature.destroy();

    // 2. Proper sequential routing (West -> East -> Condenser) + early trigger protection
    const { boot } = createLevel5Boot(5);
    const totalBefore = boot.waterVessels
      .getSnapshot()
      .vessels.reduce((sum, v) => sum + v.currentLevel, 0);
    assert.equal(totalBefore, 175);

    // Move near Dynamo Heart without solving objectives; engaging early must not complete puzzle
    boot.player.setPosition(720, 470);
    boot.game.step(1 / 60);
    boot.interaction.interactWith('l5-dynamo-core');
    assert.equal(boot.puzzle.getObjective('engage-dynamo-heart').status, OBJECTIVE_STATUS.LOCKED);
    assert.equal(boot.puzzle.isCompleted(), false);

    // Reset player back to spawn so Shadow stays dormant during stationary siphon check
    boot.restart();

    // Stage 1: West only
    boot.gates.open('l5-gate-west');
    for (let i = 0; i < 60 * 15; i += 1) boot.game.step(1 / 60);
    assert.equal(boot.waterVessels.get('l5-coil-west').isSynchronized(), true);
    assert.equal(boot.puzzle.getObjective('fill-west-coil').status, OBJECTIVE_STATUS.COMPLETED);

    // Stage 2: East
    boot.gates.open('l5-gate-east');
    for (let i = 0; i < 60 * 15; i += 1) boot.game.step(1 / 60);
    assert.equal(boot.waterVessels.get('l5-coil-east').isSynchronized(), true);
    assert.equal(boot.puzzle.getObjective('fill-east-coil').status, OBJECTIVE_STATUS.COMPLETED);

    // Stage 3: Condenser
    boot.gates.open('l5-gate-condenser');
    for (let i = 0; i < 60 * 15; i += 1) boot.game.step(1 / 60);
    const snap = boot.waterVessels.getSnapshot();
    const totalAfter = snap.vessels.reduce((sum, v) => sum + v.currentLevel, 0);
    assert.ok(Math.abs(totalAfter - 175) < 1e-6);
    assert.equal(snap.vessels.every((v) => v.synchronized), true);
    assert.equal(boot.puzzle.getObjective('stabilize-all-vessels').status, OBJECTIVE_STATUS.COMPLETED);
    assert.equal(boot.siphons.get('l5-siphon-west').getSnapshot().state, SIPHON_STATES.IDLE);

    boot.destroy();
  });
});

test('Level 5 Torque supports controlled burst charging to >=90 without spikes and enforces spike, recoil, 3-spike failure, and restart reset', () => {
  withMockRaf(() => {
    const { boot } = createLevel5Boot(5);
    assert.equal(boot.flywheel.getEnergy(), 0);
    assert.equal(boot.torque.isEnabled(), true);

    // Controlled bursts while keeping Shadow safely trailing behind
    // Burst 1 (~2.5s -> E~50, I~75 triggers warning >=65 without hitting 100)
    boot.input.handleKeyDown('Space', false);
    assert.equal(stepRealWalkTo(boot, 1270, 620, { maxSteps: 220 }), true);
    boot.input.handleKeyUp('Space');
    assert.equal(boot.torque.getSpikeCount(), 0);
    assert.equal(boot.puzzle.getObjective('endure-torque-surge').status, OBJECTIVE_STATUS.COMPLETED);

    // Cool while walking up & left
    assert.equal(stepRealWalkTo(boot, 1270, 200), true);
    assert.equal(stepRealWalkTo(boot, 950, 200), true);

    // Burst 2 (~1.4s -> E~78)
    boot.input.handleKeyDown('Space', false);
    assert.equal(stepRealWalkTo(boot, 640, 200, { maxSteps: 200 }), true);
    boot.input.handleKeyUp('Space');

    // Cool while walking west & south
    assert.equal(stepRealWalkTo(boot, 360, 200), true);
    assert.equal(stepRealWalkTo(boot, 360, 560), true);

    // Burst 3 (~0.9s -> E>=90)
    boot.input.handleKeyDown('Space', false);
    assert.equal(stepRealWalkTo(boot, 560, 560, { maxSteps: 200 }), true);
    boot.input.handleKeyUp('Space');

    assert.ok(boot.flywheel.getEnergy() >= 90, `expected energy >= 90, got ${boot.flywheel.getEnergy()}`);
    assert.equal(boot.torque.getSpikeCount(), 0);
    assert.equal(boot.shadow.getSnapshot().caught, false);
    assert.equal(boot.puzzle.getObjective('charge-heart-dynamo').status, OBJECTIVE_STATUS.COMPLETED);

    // Now drive deliberate spikes to verify recoil, lockout, cooldown, 3-spike failure, and restart
    boot.restart();
    assert.equal(boot.flywheel.getEnergy(), 0);
    assert.equal(boot.torque.getSpikeCount(), 0);

    // Walk away from spawn and keep moving laterally south of platforms while charging so Shadow does not catch before spike #1
    assert.equal(stepRealWalkTo(boot, 500, 520), true);
    const startDist = Math.hypot(
      boot.player.getPosition().x - 720,
      boot.player.getPosition().y - 405
    );

    boot.input.handleKeyDown('KeyD', false);
    boot.input.handleKeyDown('Space', false);
    for (let i = 0; i < 60 * 5; i += 1) {
      boot.game.step(1 / 60);
      if (boot.torque.getSpikeCount() >= 1) break;
    }
    boot.input.handleKeyUp('KeyD');
    boot.input.handleKeyUp('Space');
    assert.equal(boot.torque.getSpikeCount(), 1);
    assert.equal(boot.torque.getSnapshot().state, TORQUE_STATES.DISRUPTED);
    // Step through recoil duration while keeping moving south to stay clear of Shadow
    boot.input.handleKeyDown('KeyS', false);
    for (let i = 0; i < 20; i += 1) boot.game.step(1 / 60);
    boot.input.handleKeyUp('KeyS');
    const afterDist = Math.hypot(
      boot.player.getPosition().x - 720,
      boot.player.getPosition().y - 405
    );
    assert.ok(afterDist > startDist, `expected outward recoil from epicenter (${afterDist} > ${startDist})`);

    // Recover and consume energy so charging headroom remains for spikes 2 and 3 while patrolling clear floor
    const spikeRoute = [
      [1020, 560],
      [1020, 180],
      [420, 180],
      [420, 560]
    ];
    let routeIdx = 0;
    for (let s = 2; s <= 3; s += 1) {
      for (let i = 0; i < 4; i += 1) {
        const [wx, wy] = spikeRoute[routeIdx % spikeRoute.length];
        routeIdx += 1;
        assert.equal(stepRealWalkTo(boot, wx, wy), true);
        if (boot.torque.getSnapshot().remainingCooldown <= 0) break;
      }
      boot.energyManager.consume(50, `test-headroom-${s}`);
      boot.input.handleKeyDown('Space', false);
      for (let iter = 0; iter < 12 && boot.torque.getSpikeCount() < s; iter += 1) {
        const [wx, wy] = spikeRoute[routeIdx % spikeRoute.length];
        routeIdx += 1;
        stepRealWalkTo(boot, wx, wy, { maxSteps: 90 });
        if (boot.shadow.getSnapshot().caught) break;
      }
      boot.input.handleKeyUp('Space');
      assert.equal(boot.shadow.getSnapshot().caught, false);
      assert.equal(boot.torque.getSpikeCount(), s);
    }

    boot.game.step(1 / 60);
    assert.equal(boot.puzzle.getSnapshot().status, PUZZLE_STATUS.FAILED);
    assert.equal(
      boot.puzzle.getSnapshot().failureReason,
      'Uncontrolled backspin tore the Dynamo Heart apart.'
    );

    // Restart recovers cleanly
    boot.restart();
    assert.equal(boot.state.getMode(), GAME_MODES.RUNNING);
    assert.equal(boot.puzzle.getSnapshot().status, PUZZLE_STATUS.ACTIVE);
    assert.equal(boot.torque.getSpikeCount(), 0);
    assert.equal(boot.torque.getSnapshot().instability, 0);
    assert.equal(boot.flywheel.getEnergy(), 0);

    boot.destroy();
  });
});

test('Level 5 Trailing Shadow enforces 1440x810 walkableBounds, catches on backtrack, and resets on restart', () => {
  withMockRaf(() => {
    const { boot } = createLevel5Boot(5);
    assert.equal(boot.shadow.isEnabled(), true);
    assert.deepEqual(boot.shadow.getWorldBounds(), {
      minX: 72,
      minY: 64,
      maxX: 1368,
      maxY: 746
    });

    // Depart spawn across west clearance (>3s travel) then backtrack into 3-second shadow
    assert.equal(stepRealWalkTo(boot, 360, 620), true);
    assert.equal(stepRealWalkTo(boot, 360, 140), true);
    assert.equal(stepRealWalkTo(boot, 600, 140), true);
    assert.equal(boot.shadow.getSnapshot().active, true);
    assert.equal(stepRealWalkTo(boot, 360, 140), true);

    // Wait briefly at backtrack target so shadow catches up
    for (let i = 0; i < 60 * 4; i += 1) {
      boot.game.step(1 / 60);
      if (boot.puzzle.getSnapshot().status === PUZZLE_STATUS.FAILED) break;
    }

    assert.equal(boot.shadow.getSnapshot().caught, true);
    assert.equal(boot.puzzle.getSnapshot().status, PUZZLE_STATUS.FAILED);
    assert.equal(
      boot.puzzle.getSnapshot().failureReason,
      'Your three-second shadow caught up to you.'
    );

    // Restart restores clean initial state
    boot.restart();
    assert.equal(boot.shadow.getSnapshot().caught, false);
    assert.equal(boot.shadow.getSnapshot().active, false);
    assert.deepEqual(boot.player.getPosition(), { x: 720, y: 620 });
    assert.equal(boot.state.getMode(), GAME_MODES.RUNNING);

    boot.destroy();
  });
});

test('Level 5 obstacle layout clears all vessels, gates, interactables, and spawn, and completes campaign from Level 4 -> Level 5 with persistence', () => {
  const normalized = normalizeLevelDefinition(LEVEL_5_HEART_OF_DYNAMO);
  const obstacles = normalized.worldLayout.obstacles ?? [];
  const spawnRect = { x: 720 - 12, y: 620 - 12, width: 24, height: 24 };
  for (const obs of obstacles) {
    assert.equal(rectsOverlap(spawnRect, obs), false);
    for (const g of normalized.gates) {
      assert.equal(rectsOverlap({ x: g.x - 16, y: g.y - 16, width: 32, height: 32 }, obs), false);
    }
    for (const v of normalized.vessels) {
      assert.equal(rectsOverlap({ x: v.x - 16, y: v.y - 16, width: 32, height: 32 }, obs), false);
    }
  }

  withMockRaf(() => {
    const { fakeDoc, fakeWin } = createFakeDomEnv();
    const storage = createMemoryStorage({
      'dynamo-clepsydra:progression': JSON.stringify({
        version: 1,
        unlockedLevel: 4,
        completedLevels: [1, 2, 3]
      })
    });

    const campaign = bootstrapGame({
      doc: fakeDoc,
      win: fakeWin,
      levels: CAMPAIGN_LEVELS,
      progressionOptions: { storage }
    });

    // Level 5 is locked until Level 4 is completed
    assert.throws(() => campaign.loadLevel(5), RangeError);

    let campaignCompletedEvents = 0;
    let lastCampaignPayload = null;
    campaign.events.on('progression:campaignCompleted', (payload) => {
      campaignCompletedEvents += 1;
      lastCampaignPayload = payload;
    });

    // Complete Level 4 via its systems to unlock Level 5 cleanly
    campaign.loadLevel(4);
    campaign.gates.open('l4-gate-west');
    campaign.gates.open('l4-gate-east');
    for (let i = 0; i < 60 * 12; i += 1) campaign.game.step(1 / 60);
    // Controlled two-burst flywheel charge on Level 4 to reach >= 60 torque & >= 90 energy safely
    campaign.input.handleKeyDown('Space', false);
    for (let i = 0; i < 60 * 2.5; i += 1) campaign.game.step(1 / 60);
    campaign.input.handleKeyUp('Space');
    for (let i = 0; i < 60 * 3.5; i += 1) campaign.game.step(1 / 60);
    campaign.input.handleKeyDown('Space', false);
    for (let i = 0; i < 60 * 2.1; i += 1) campaign.game.step(1 / 60);
    campaign.input.handleKeyUp('Space');
    campaign.player.setPosition(640, 560);
    campaign.game.step(1 / 60);
    campaign.interaction.interactWith('l4-foundry-lock');
    assert.equal(campaign.puzzle.isCompleted(), true);
    assert.equal(campaign.progression.getSnapshot().unlockedLevel, 5);
    assert.equal(campaignCompletedEvents, 0);

    // Load Level 5 cleanly
    const loaded5 = campaign.loadLevel(5);
    assert.equal(loaded5.number, 5);
    assert.equal(campaign.levelLoader.getCurrentLevel().id, 'level-5-heart-of-dynamo');
    assert.equal(campaign.waterVessels.has('l5-core-reservoir'), true);
    assert.equal(campaign.waterVessels.has('l4-boiler-west'), false);
    assert.equal(campaign.torque.isEnabled(), true);
    assert.equal(campaign.shadow.isEnabled(), true);

    // Real-input walkthrough on Level 5:
    // 1. Burst 1 (west + north) -> reach l5-gate-west (540, 200) & endure warning (>= 65) with 0 spikes
    campaign.input.handleKeyDown('Space', false);
    assert.equal(stepRealWalkTo(campaign, 540, 620), true);
    assert.equal(stepRealWalkTo(campaign, 540, 220), true);
    campaign.input.handleKeyUp('Space');
    assert.equal(campaign.torque.getSpikeCount(), 0);
    assert.equal(campaign.puzzle.getObjective('endure-torque-surge').status, OBJECTIVE_STATUS.COMPLETED);

    assert.equal(campaign.interaction.getActiveTarget()?.id, 'gate:l5-gate-west');
    campaign.input.handleKeyDown('KeyE', false);
    campaign.game.step(1 / 60);
    campaign.input.handleKeyUp('KeyE');
    assert.equal(campaign.gates.get('l5-gate-west').isOpen(), true);
    assert.equal(campaign.puzzle.getObjective('open-west-coil-gate').status, OBJECTIVE_STATUS.COMPLETED);

    // 2. Patrol outer perimeter south then east to cool torque & let West Coil reach 65
    const loop1 = [
      [360, 220],
      [360, 560],
      [900, 560],
      [900, 420]
    ];
    for (const [wx, wy] of loop1) {
      assert.equal(stepRealWalkTo(campaign, wx, wy), true);
    }
    const extraLoop1 = [
      [1020, 420],
      [1020, 220],
      [900, 220]
    ];
    for (const [wx, wy] of extraLoop1) {
      assert.equal(stepRealWalkTo(campaign, wx, wy), true);
    }
    assert.equal(campaign.puzzle.getObjective('fill-west-coil').status, OBJECTIVE_STATUS.COMPLETED);

    // 3. Burst 2 while walking west/south/east? Wait: first open East Gate at (900, 220)!
    assert.equal(campaign.interaction.getActiveTarget()?.id, 'gate:l5-gate-east');
    campaign.input.handleKeyDown('KeyE', false);
    campaign.game.step(1 / 60);
    campaign.input.handleKeyUp('KeyE');
    assert.equal(campaign.gates.get('l5-gate-east').isOpen(), true);
    assert.equal(campaign.puzzle.getObjective('open-east-coil-gate').status, OBJECTIVE_STATUS.COMPLETED);

    // Walk wide loop holding Space for Burst 2 while cooling/routing East Coil
    campaign.input.handleKeyDown('Space', false);
    assert.equal(stepRealWalkTo(campaign, 1120, 220, { maxSteps: 90 }), true);
    campaign.input.handleKeyUp('Space');
    assert.equal(stepRealWalkTo(campaign, 1120, 560), true);
    assert.equal(stepRealWalkTo(campaign, 520, 560), true);

    // Finish charging >= 90 during Burst 3 across south corridor
    campaign.input.handleKeyDown('Space', false);
    assert.equal(stepRealWalkTo(campaign, 360, 560, { maxSteps: 90 }), true);
    campaign.input.handleKeyUp('Space');
    if (campaign.flywheel.getEnergy() < 90) {
      campaign.input.handleKeyDown('Space', false);
      assert.equal(stepRealWalkTo(campaign, 360, 240, { maxSteps: 90 }), true);
      campaign.input.handleKeyUp('Space');
    } else {
      assert.equal(stepRealWalkTo(campaign, 360, 240), true);
    }
    assert.ok(campaign.flywheel.getEnergy() >= 90);
    assert.equal(campaign.torque.getSpikeCount(), 0);
    assert.equal(campaign.puzzle.getObjective('charge-heart-dynamo').status, OBJECTIVE_STATUS.COMPLETED);

    // Continue clockwise north & east to arrive at East Coil complete and Condenser Gate (830, 405)
    assert.equal(stepRealWalkTo(campaign, 1020, 240), true);
    assert.equal(campaign.puzzle.getObjective('fill-east-coil').status, OBJECTIVE_STATUS.COMPLETED);
    assert.equal(stepRealWalkTo(campaign, 830, 405), true);

    assert.equal(campaign.interaction.getActiveTarget()?.id, 'gate:l5-gate-condenser');
    campaign.input.handleKeyDown('KeyE', false);
    campaign.game.step(1 / 60);
    campaign.input.handleKeyUp('KeyE');
    assert.equal(campaign.gates.get('l5-gate-condenser').isOpen(), true);
    assert.equal(campaign.puzzle.getObjective('open-condenser-gate').status, OBJECTIVE_STATUS.COMPLETED);

    // Patrol clockwise loop around central turbine until all four vessels stabilize
    const outerLoop = [
      [1020, 540],
      [420, 540],
      [420, 240],
      [1020, 240]
    ];
    for (let i = 0; i < 16; i += 1) {
      if (
        campaign.puzzle.getObjective('stabilize-all-vessels').status === OBJECTIVE_STATUS.COMPLETED
      ) {
        break;
      }
      const [wx, wy] = outerLoop[i % outerLoop.length];
      assert.equal(stepRealWalkTo(campaign, wx, wy), true);
    }
    assert.equal(
      campaign.puzzle.getObjective('stabilize-all-vessels').status,
      OBJECTIVE_STATUS.COMPLETED
    );

    // Approach Heart of the Dynamo cleanly from current outer loop to (720, 470) without hitting turbine-core
    assert.equal(stepRealWalkTo(campaign, 720, 520), true);
    assert.equal(stepRealWalkTo(campaign, 720, 470), true);
    assert.equal(campaign.shadow.getSnapshot().caught, false);
    assert.equal(campaign.interaction.getActiveTarget()?.id, 'l5-dynamo-core');

    campaign.input.handleKeyDown('KeyE', false);
    campaign.game.step(1 / 60);
    campaign.input.handleKeyUp('KeyE');

    // Verify full completion + single campaignCompleted emission + storage persistence
    assert.equal(campaign.puzzle.isCompleted(), true);
    assert.equal(campaign.puzzle.getSnapshot().status, PUZZLE_STATUS.COMPLETED);
    assert.equal(campaignCompletedEvents, 1);
    assert.equal(lastCampaignPayload.totalLevels, 5);
    assert.deepEqual(lastCampaignPayload.completedLevels, [1, 2, 3, 4, 5]);
    assert.equal(campaign.progression.getSnapshot().campaignCompleted, true);
    assert.equal(campaign.progression.getSnapshot().unlockedLevel, 5);
    assert.deepEqual(campaign.progression.getSnapshot().completedLevels, [1, 2, 3, 4, 5]);

    // Duplicate puzzle:completed emission must NOT emit campaignCompleted again
    campaign.events.emit('puzzle:completed', { puzzleId: 'level-5-puzzle' });
    assert.equal(campaignCompletedEvents, 1);

    // Ordinary restart keeps campaignCompleted and completedLevels intact
    campaign.restart();
    assert.equal(campaign.state.getMode(), GAME_MODES.RUNNING);
    assert.equal(campaign.progression.getSnapshot().campaignCompleted, true);
    assert.deepEqual(campaign.progression.getSnapshot().completedLevels, [1, 2, 3, 4, 5]);

    // Reloading from persisted storage preserves unlockedLevel=5, completedLevels=[1..5], campaignCompleted=true
    const saved = JSON.parse(storage.getItem('dynamo-clepsydra:progression'));
    assert.deepEqual(saved, {
      version: 1,
      unlockedLevel: 5,
      completedLevels: [1, 2, 3, 4, 5]
    });

    campaign.destroy();

    const reloaded = bootstrapGame({
      doc: fakeDoc,
      win: fakeWin,
      levels: CAMPAIGN_LEVELS,
      progressionOptions: { storage }
    });
    assert.equal(reloaded.progression.getSnapshot().unlockedLevel, 5);
    assert.deepEqual(reloaded.progression.getSnapshot().completedLevels, [1, 2, 3, 4, 5]);
    assert.equal(reloaded.progression.getSnapshot().campaignCompleted, true);
    assert.equal(reloaded.loadLevel(5).number, 5);
    reloaded.destroy();
  });
});
