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

function createLevel4Boot(unlockedLevel = 4) {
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
  if (unlockedLevel >= 4) {
    boot.loadLevel(4);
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

test('LEVEL_4_BACKSPIN_FOUNDRY exposes valid normalized schema, explicit layout, vessels, gates, Shadow, and Torque config', () => {
  assert.ok(Object.isFrozen(LEVEL_4_BACKSPIN_FOUNDRY));
  assert.equal(LEVEL_4_BACKSPIN_FOUNDRY.number, 4);
  assert.equal(LEVEL_4_BACKSPIN_FOUNDRY.id, 'level-4-backspin-foundry');
  assert.equal(LEVEL_4_BACKSPIN_FOUNDRY.name, 'The Backspin Foundry');
  assert.equal(LEVEL_4_BACKSPIN_FOUNDRY.subtitle, 'Torque & Quench Chambers');

  assert.deepEqual(CAMPAIGN_LEVELS.slice(0, 4), [
    LEVEL_1_SILENT_RESERVOIR,
    LEVEL_2_SILTED_SIPHON,
    LEVEL_3_COUNTERWEIGHT_VAULT,
    LEVEL_4_BACKSPIN_FOUNDRY
  ]);
  assert.equal(GAME_CONFIG.totalLevels, 5);

  const normalized = normalizeLevelDefinition(LEVEL_4_BACKSPIN_FOUNDRY);
  assert.deepEqual(normalized.worldLayout.worldBounds, { minX: 0, minY: 0, maxX: 1280, maxY: 720 });
  assert.deepEqual(normalized.worldLayout.walkableBounds, { minX: 64, minY: 56, maxX: 1216, maxY: 664 });
  assert.deepEqual(normalized.camera.worldBounds, { minX: 0, minY: 0, maxX: 1280, maxY: 720 });
  assert.equal(normalized.worldLayout.floor.turbinePit.x, 640);
  assert.equal(normalized.worldLayout.floor.turbinePit.y, 360);
  assert.equal(normalized.worldLayout.machinery.stator.x, 640);
  assert.equal(normalized.worldLayout.machinery.stator.y, 360);
  assert.equal(normalized.worldLayout.structures.pillars.length, 4);
  assert.equal(normalized.obstacles.length, 5);

  // Spawn is inside walkable bounds and clear of obstacles
  assert.deepEqual(normalized.player, { spawnX: 200, spawnY: 500, facingX: 1, facingY: 0 });
  const halfW = GAME_CONFIG.player.width * 0.5;
  const halfH = GAME_CONFIG.player.height * 0.5;
  const spawnBox = {
    x: normalized.player.spawnX - halfW,
    y: normalized.player.spawnY - halfH,
    width: GAME_CONFIG.player.width,
    height: GAME_CONFIG.player.height
  };
  for (const obs of normalized.obstacles) {
    assert.equal(rectsOverlap(spawnBox, obs), false, `Spawn overlaps obstacle ${obs.id}`);
  }

  // Energy, Shadow, and exact Torque configuration
  assert.equal(normalized.flywheel.initialEnergy, 5);
  assert.equal(normalized.shadow.enabled, true);
  assert.deepEqual(normalized.shadow.worldBounds, { minX: 64, minY: 56, maxX: 1216, maxY: 664 });
  assert.deepEqual(normalized.torque, {
    enabled: true,
    warningThreshold: 60,
    criticalThreshold: 100,
    baseAccumulationRate: 26,
    highEnergyMultiplier: 1.35,
    highEnergyThreshold: 0.75,
    decayRatePerSecond: 20,
    spikeEnergyDrain: 12,
    disruptionDurationSeconds: 0.35,
    cooldownDurationSeconds: 1.4,
    postSpikeInstability: 15,
    cameraShakeIntensity: 5,
    cameraShakeDuration: 0.25,
    epicenterX: 640,
    epicenterY: 360,
    recoilDistance: 56,
    recoilDurationSeconds: 0.25
  });

  // Four vessels totaling 210 initial & target water
  assert.equal(normalized.vessels.length, 4);
  assert.equal(normalized.vessels.reduce((s, v) => s + v.currentLevel, 0), 210);
  assert.equal(normalized.vessels.reduce((s, v) => s + v.targetLevel, 0), 210);

  // Two independent siphons & two exclusive vertical gates
  assert.equal(normalized.siphons.length, 2);
  assert.equal(normalized.gates.length, 2);
  assert.deepEqual(normalized.gates[0].siphonIds, ['l4-siphon-west']);
  assert.equal(normalized.gates[0].orientation, 'vertical');
  assert.deepEqual(normalized.gates[1].siphonIds, ['l4-siphon-east']);
  assert.equal(normalized.gates[1].orientation, 'vertical');

  assert.equal(normalized.interactables[0].id, 'l4-foundry-lock');
  assert.equal(normalized.puzzle.id, 'level-4-puzzle');
  assert.deepEqual(
    normalized.puzzle.objectives.map((o) => o.id),
    [
      'open-west-quench',
      'open-east-quench',
      'equalize-foundry-basins',
      'reach-torque-warning',
      'charge-foundry-dynamo',
      'seal-foundry-lock'
    ]
  );
  assert.deepEqual(
    normalized.puzzle.failureConditions.map((fc) => ({ type: fc.type, value: fc.value, reason: fc.reason })),
    [
      { type: 'shadowCaught', value: undefined, reason: 'Your three-second shadow caught up to you.' },
      { type: 'torqueSpikeLimit', value: 3, reason: 'Repeated backspin torque spikes overloaded the foundry.' }
    ]
  );
});

test('Level 4 independent water pairs block when closed, equalize in any order, and conserve 210 water', () => {
  withMockRaf(() => {
    // 1. Closed gates block both siphons
    const blocked = createLevel4Boot(4);
    assert.equal(blocked.gates.get('l4-gate-west').isOpen(), false);
    assert.equal(blocked.gates.get('l4-gate-east').isOpen(), false);
    assert.equal(blocked.siphons.get('l4-siphon-west').getState(), SIPHON_STATES.DISABLED);
    assert.equal(blocked.siphons.get('l4-siphon-east').getState(), SIPHON_STATES.DISABLED);
    blocked.game.step(2.0);
    assert.deepEqual(
      [
        blocked.waterVessels.get('l4-boiler-west').getLevel(),
        blocked.waterVessels.get('l4-quench-west').getLevel(),
        blocked.waterVessels.get('l4-boiler-east').getLevel(),
        blocked.waterVessels.get('l4-quench-east').getLevel()
      ],
      [90, 10, 80, 30]
    );
    blocked.destroy();

    // 2. West then East order -> equalizes west to 50/50 and east to 55/55 while conserving 210
    const westFirst = createLevel4Boot(4);
    westFirst.gates.open('l4-gate-west');
    for (let i = 0; i < 600; i += 1) westFirst.game.step(1 / 60);
    assert.equal(westFirst.waterVessels.get('l4-boiler-west').isSynchronized(), true);
    assert.equal(westFirst.waterVessels.get('l4-quench-west').isSynchronized(), true);
    assert.equal(westFirst.waterVessels.get('l4-boiler-east').getLevel(), 80);
    assert.equal(westFirst.waterVessels.get('l4-quench-east').getLevel(), 30);
    assert.notEqual(
      westFirst.puzzle.getObjective('equalize-foundry-basins').status,
      OBJECTIVE_STATUS.COMPLETED
    );

    westFirst.gates.open('l4-gate-east');
    for (let i = 0; i < 600; i += 1) {
      westFirst.game.step(1 / 60);
      const sum =
        westFirst.waterVessels.get('l4-boiler-west').getLevel() +
        westFirst.waterVessels.get('l4-quench-west').getLevel() +
        westFirst.waterVessels.get('l4-boiler-east').getLevel() +
        westFirst.waterVessels.get('l4-quench-east').getLevel();
      assert.ok(Math.abs(sum - 210) < 1e-6);
    }
    assert.equal(westFirst.waterVessels.get('l4-boiler-east').isSynchronized(), true);
    assert.equal(westFirst.waterVessels.get('l4-quench-east').isSynchronized(), true);
    assert.equal(
      westFirst.puzzle.getObjective('equalize-foundry-basins').status,
      OBJECTIVE_STATUS.COMPLETED
    );
    westFirst.destroy();

    // 3. East then West order -> also synchronizes all four cleanly
    const eastFirst = createLevel4Boot(4);
    eastFirst.gates.open('l4-gate-east');
    for (let i = 0; i < 600; i += 1) eastFirst.game.step(1 / 60);
    assert.equal(eastFirst.waterVessels.get('l4-boiler-east').isSynchronized(), true);
    assert.equal(eastFirst.waterVessels.get('l4-boiler-west').getLevel(), 90);
    eastFirst.gates.open('l4-gate-west');
    for (let i = 0; i < 600; i += 1) eastFirst.game.step(1 / 60);
    assert.equal(
      eastFirst.puzzle.getObjective('equalize-foundry-basins').status,
      OBJECTIVE_STATUS.COMPLETED
    );
    eastFirst.destroy();
  });
});

test('Level 4 Torque warning, controlled bursts, greedy spike/recoil/recovery, and 3-spike failure work deterministically', () => {
  withMockRaf(() => {
    // 1. Controlled bursts reach warning >= 60 and energy >= 90 with zero spikes
    const controlled = createLevel4Boot(4);
    assert.equal(controlled.torque.isEnabled(), true);
    assert.equal(controlled.torque.getConfig().warningThreshold, 60);

    // Burst 1: 2.5s Space hold (instability ~65 >= 60 warning, energy 55, 0 spikes)
    controlled.input.handleKeyDown('Space', false);
    for (let i = 0; i < 150; i += 1) {
      controlled.game.step(1 / 60);
    }
    controlled.input.handleKeyUp('Space');
    controlled.game.step(1 / 60);

    assert.equal(controlled.torque.getSpikeCount(), 0);
    assert.ok(controlled.torque.getInstability() >= 60);
    assert.equal(
      controlled.puzzle.getObjective('reach-torque-warning').status,
      OBJECTIVE_STATUS.COMPLETED
    );

    // Cool down for 2.6s while instability decays toward 0
    for (let i = 0; i < 156; i += 1) {
      controlled.game.step(1 / 60);
    }
    assert.equal(controlled.torque.getSnapshot().state, TORQUE_STATES.NORMAL);

    // Burst 2: finish charging to >= 90 cleanly without spiking
    controlled.input.handleKeyDown('Space', false);
    for (let i = 0; i < 120; i += 1) {
      controlled.game.step(1 / 60);
    }
    controlled.input.handleKeyUp('Space');
    assert.equal(controlled.torque.getSpikeCount(), 0);
    assert.ok(controlled.flywheel.getEnergy() >= 90);
    assert.equal(
      controlled.puzzle.getObjective('charge-foundry-dynamo').status,
      OBJECTIVE_STATUS.COMPLETED
    );
    controlled.destroy();

    // 2. Greedy continuous hold triggers spike, recoil, drain, disruption -> cooldown -> recovery; 2 recoverable, 3rd fails
    const greedy = createLevel4Boot(4);
    greedy.shadow.setEnabled(false); // Isolate deterministic stationary Torque mechanics at fixed coordinates
    greedy.player.setPosition(560, 360); // 80px west of epicenter (640, 360) -> recoil pushes left
    const recoilPayloads = [];
    greedy.events.on('torque:recoilApplied', (p) => recoilPayloads.push(p));

    const triggerOneSpike = () => {
      const startSpikes = greedy.torque.getSpikeCount();
      greedy.input.handleKeyDown('Space', false);
      for (let i = 0; i < 360 && greedy.torque.getSpikeCount() === startSpikes; i += 1) {
        greedy.game.step(1 / 60);
      }
      greedy.input.handleKeyUp('Space');
      greedy.game.step(1 / 60);
    };

    // Pre-charge enough to verify 12-unit drain on spike
    greedy.input.handleKeyDown('Space', false);
    for (let i = 0; i < 60; i += 1) greedy.game.step(1 / 60); // 25 energy, ~26 instability
    const preSpikeEnergyCheck = greedy.flywheel.getEnergy();
    assert.ok(preSpikeEnergyCheck > 20);
    greedy.input.handleKeyUp('Space');
    greedy.game.step(1 / 60);

    // Trigger Spike #1
    let spikedEnergyBefore = null;
    greedy.events.once('flywheel:chargingStopped', (p) => {
      if (p.reason === 'backspin') spikedEnergyBefore = p.energy;
    });
    triggerOneSpike();
    assert.equal(greedy.torque.getSpikeCount(), 1);
    assert.equal(greedy.torque.getSnapshot().state, TORQUE_STATES.DISRUPTED);
    assert.ok(Math.abs(greedy.flywheel.getEnergy() - (spikedEnergyBefore - 12)) < 1e-6);
    assert.equal(recoilPayloads.length, 1);
    assert.ok(recoilPayloads[0].displacement.distance > 0);
    assert.ok(recoilPayloads[0].position.x < 560); // radially away from (640, 360)

    // Advance through 0.35s disruption -> cooldown -> 1.4s cooldown -> recovery
    for (let i = 0; i < 30; i += 1) greedy.game.step(1 / 60);
    assert.equal(greedy.torque.getSnapshot().state, TORQUE_STATES.COOLDOWN);
    assert.equal(greedy.torque.getInstability(), 15);
    for (let i = 0; i < 100; i += 1) greedy.game.step(1 / 60);
    assert.equal(greedy.torque.getSnapshot().recovered, true);
    assert.equal(greedy.torque.getSnapshot().chargingLocked, false);
    assert.equal(greedy.puzzle.isFailed(), false);

    // Trigger Spike #2 -> discharge flywheel headroom so charging can run long enough to spike again (limit is 3)
    greedy.energyManager.consume(60, { source: 'foundry-load' });
    triggerOneSpike();
    assert.equal(greedy.torque.getSpikeCount(), 2);
    assert.equal(greedy.puzzle.isFailed(), false);
    for (let i = 0; i < 130; i += 1) greedy.game.step(1 / 60);

    // Trigger Spike #3 -> triggers torqueSpikeLimit failure
    greedy.energyManager.consume(60, { source: 'foundry-load' });
    triggerOneSpike();
    assert.equal(greedy.torque.getSpikeCount(), 3);
    assert.equal(greedy.puzzle.getSnapshot().status, PUZZLE_STATUS.FAILED);
    assert.equal(
      greedy.puzzle.getSnapshot().failureReason,
      'Repeated backspin torque spikes overloaded the foundry.'
    );

    // Restart restores clean Torque and preserves Level 4 unlock
    greedy.restart();
    assert.equal(greedy.torque.getSpikeCount(), 0);
    assert.equal(greedy.torque.getInstability(), 0);
    assert.equal(greedy.torque.getSnapshot().state, TORQUE_STATES.NORMAL);
    assert.equal(greedy.flywheel.getEnergy(), 5);
    assert.equal(greedy.puzzle.getSnapshot().status, PUZZLE_STATUS.ACTIVE);
    assert.equal(greedy.progression.getSnapshot().unlockedLevel, 4);

    greedy.destroy();
  });
});

test('Level 4 full campaign progression (3->4->5), real-input completion with Shadow & Torque, and Shadow catch failure work end-to-end', () => {
  const { fakeDoc, fakeWin } = createFakeDomEnv();
  const storage = createMemoryStorage({
    'dynamo-clepsydra:progression': JSON.stringify({
      version: 1,
      unlockedLevel: 3,
      completedLevels: [1, 2]
    })
  });

  withMockRaf(() => {
    // 1. Default bootstrap keeps DEFAULT_DEMO_PUZZLE
    const demo = bootstrapGame({
      doc: fakeDoc,
      win: fakeWin,
      progressionOptions: { storage: createMemoryStorage() }
    });
    assert.equal(demo.puzzle.getSnapshot().id, DEFAULT_DEMO_PUZZLE.id);
    demo.destroy();

    // 2. Campaign progression from Level 3 unlock -> Level 4 -> Level 5
    const campaign = bootstrapGame({
      doc: fakeDoc,
      win: fakeWin,
      levels: CAMPAIGN_LEVELS,
      progressionOptions: { storage }
    });
    assert.throws(() => campaign.loadLevel(4), RangeError);

    // Complete Level 3 quickly to unlock Level 4
    campaign.loadLevel(3);
    campaign.gates.open('l3-gate-west');
    for (let i = 0; i < 480; i += 1) campaign.game.step(1 / 60);
    campaign.gates.open('l3-gate-east');
    for (let i = 0; i < 360; i += 1) campaign.game.step(1 / 60);
    campaign.gates.open('l3-gate-sump');
    for (let i = 0; i < 600; i += 1) campaign.game.step(1 / 60);
    campaign.input.handleKeyDown('Space', false);
    for (let i = 0; i < 150; i += 1) campaign.game.step(1 / 60);
    campaign.input.handleKeyUp('Space');
    campaign.player.setPosition(1080, 360);
    campaign.game.step(1 / 60);
    campaign.interaction.interactWith('l3-vault-exit');
    assert.equal(campaign.puzzle.isCompleted(), true);
    assert.equal(campaign.progression.getSnapshot().unlockedLevel, 4);

    // Load Level 4 cleanly
    const loaded4 = campaign.loadLevel(4);
    assert.equal(loaded4.number, 4);
    assert.equal(campaign.levelLoader.getCurrentLevel().id, 'level-4-backspin-foundry');
    assert.equal(campaign.waterVessels.has('l4-boiler-west'), true);
    assert.equal(campaign.waterVessels.has('l3-head-tank'), false);
    assert.equal(campaign.torque.isEnabled(), true);
    assert.equal(campaign.shadow.isEnabled(), true);

    // Premature foundry lock interaction cannot complete Level 4
    campaign.interaction.interactWith('l4-foundry-lock');
    assert.equal(campaign.puzzle.isCompleted(), false);

    // Real-input walkthrough: move around outer loop, charge safely in 2 moving bursts, open both gates, lock dynamo
    assert.equal(stepRealWalkTo(campaign, 380, 360), true);
    assert.equal(campaign.interaction.getActiveTarget()?.id, 'gate:l4-gate-west');
    campaign.input.handleKeyDown('KeyE', false);
    campaign.game.step(1 / 60);
    campaign.input.handleKeyUp('KeyE');
    assert.equal(campaign.gates.get('l4-gate-west').isOpen(), true);

    // Burst 1 while moving north then east across top corridor -> hits torque >= 60 cleanly, 0 spikes
    campaign.input.handleKeyDown('Space', false);
    assert.equal(stepRealWalkTo(campaign, 380, 200), true);
    assert.equal(stepRealWalkTo(campaign, 880, 200), true);
    campaign.input.handleKeyUp('Space');
    assert.equal(campaign.torque.getSpikeCount(), 0);
    assert.equal(
      campaign.puzzle.getObjective('reach-torque-warning').status,
      OBJECTIVE_STATUS.COMPLETED
    );

    // Walk down to East Quench Gate (900, 360) and south to cool torque, then open East gate
    assert.equal(stepRealWalkTo(campaign, 900, 360), true);
    assert.equal(campaign.interaction.getActiveTarget()?.id, 'gate:l4-gate-east');
    campaign.input.handleKeyDown('KeyE', false);
    campaign.game.step(1 / 60);
    campaign.input.handleKeyUp('KeyE');
    assert.equal(campaign.gates.get('l4-gate-east').isOpen(), true);

    // Cool while rounding SE corner to south center before Burst 2
    assert.equal(stepRealWalkTo(campaign, 900, 560), true);
    assert.equal(stepRealWalkTo(campaign, 640, 560), true);

    // Burst 2 while moving west then north along outer corridor until energy >= 90 with zero spikes
    campaign.input.handleKeyDown('Space', false);
    assert.equal(stepRealWalkTo(campaign, 380, 560), true);
    assert.equal(stepRealWalkTo(campaign, 380, 420), true);
    campaign.input.handleKeyUp('Space');
    assert.ok(campaign.flywheel.getEnergy() >= 90);
    assert.equal(campaign.torque.getSpikeCount(), 0);
    assert.equal(
      campaign.puzzle.getObjective('charge-foundry-dynamo').status,
      OBJECTIVE_STATUS.COMPLETED
    );

    const patrolLoop = [
      [380, 240],
      [900, 240],
      [900, 560],
      [380, 560]
    ];
    for (let idx = 0; idx < 16; idx += 1) {
      if (
        campaign.puzzle.getObjective('equalize-foundry-basins').status ===
        OBJECTIVE_STATUS.COMPLETED
      ) {
        break;
      }
      const [wx, wy] = patrolLoop[idx % patrolLoop.length];
      assert.equal(stepRealWalkTo(campaign, wx, wy), true);
    }
    assert.equal(
      campaign.puzzle.getObjective('equalize-foundry-basins').status,
      OBJECTIVE_STATUS.COMPLETED
    );
    assert.equal(campaign.puzzle.getObjective('seal-foundry-lock').status, OBJECTIVE_STATUS.ACTIVE);

    // Approach (640, 560) along the south corridor cleanly without backtracking into Shadow
    const posBeforeExit = campaign.player.getPosition();
    if (posBeforeExit.x < 640 && posBeforeExit.y >= 360) {
      assert.equal(stepRealWalkTo(campaign, 380, 240), true);
      assert.equal(stepRealWalkTo(campaign, 900, 240), true);
      assert.equal(stepRealWalkTo(campaign, 900, 560), true);
    } else if (posBeforeExit.y < 360) {
      assert.equal(stepRealWalkTo(campaign, 900, 240), true);
      assert.equal(stepRealWalkTo(campaign, 900, 560), true);
    }
    assert.equal(stepRealWalkTo(campaign, 640, 560), true);
    assert.equal(campaign.interaction.getActiveTarget()?.id, 'l4-foundry-lock');
    campaign.input.handleKeyDown('KeyE', false);
    campaign.game.step(1 / 60);
    campaign.input.handleKeyUp('KeyE');

    assert.equal(campaign.puzzle.getSnapshot().status, PUZZLE_STATUS.COMPLETED);
    assert.equal(campaign.shadow.getSnapshot().caught, false);
    assert.equal(campaign.progression.getSnapshot().unlockedLevel, 5);
    assert.deepEqual(campaign.progression.getSnapshot().completedLevels, [1, 2, 3, 4]);

    // Restarting Level 4 preserves Level 5 unlock and resets Shadow/Torque/chamber cleanly
    campaign.restart();
    assert.equal(campaign.levelLoader.getCurrentLevel().number, 4);
    assert.equal(campaign.shadow.getSnapshot().active, false);
    assert.equal(campaign.shadow.getSnapshot().caught, false);
    assert.equal(campaign.torque.getSpikeCount(), 0);
    assert.equal(campaign.flywheel.getEnergy(), 5);
    assert.equal(campaign.progression.getSnapshot().unlockedLevel, 5);
    assert.deepEqual(campaign.progression.getSnapshot().completedLevels, [1, 2, 3, 4]);

    campaign.destroy();

    // 3. Isolated Shadow catch triggers failure reason cleanly & restart clears history
    const shadowFail = createLevel4Boot(4);
    assert.equal(stepRealWalkTo(shadowFail, 420, 500), true);
    for (let i = 0; i < 240; i += 1) {
      shadowFail.game.step(1 / 60);
      if (shadowFail.puzzle.isFailed()) break;
    }
    assert.equal(shadowFail.shadow.getSnapshot().caught, true);
    assert.equal(shadowFail.puzzle.getSnapshot().status, PUZZLE_STATUS.FAILED);
    assert.equal(
      shadowFail.puzzle.getSnapshot().failureReason,
      'Your three-second shadow caught up to you.'
    );
    shadowFail.restart();
    assert.equal(shadowFail.shadow.getSnapshot().caught, false);
    assert.equal(shadowFail.shadow.getSnapshot().historyLength, 0);
    shadowFail.destroy();
  });
});
