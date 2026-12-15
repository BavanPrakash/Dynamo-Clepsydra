import test from 'node:test';
import assert from 'node:assert/strict';

import {
  GAME_CONFIG,
  createCamera,
  createEventBus,
  createGame,
  createInputController
} from '../src/core/index.js';
import { createPlayer } from '../src/entities/index.js';
import {
  OBJECTIVE_STATUS,
  PUZZLE_STATUS,
  createEnergyManager,
  createFlywheelSystem,
  createGateSystem,
  createInteractionSystem,
  createMovementSystem,
  createPuzzleSystem,
  createSiphonSystem,
  createWaterVesselSystem
} from '../src/systems/index.js';
import { createCanvasRenderer, createObjectiveHudLayer } from '../src/ui/index.js';

function createMockCanvas(width = 960, height = 540) {
  const texts = [];
  const ops = [];
  const noopGrad = () => ({ addColorStop() {} });
  const ctx = {
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    save() {},
    restore() {},
    setTransform() {},
    clearRect() {},
    fillRect() {
      ops.push('fillRect');
    },
    strokeRect() {},
    drawImage() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    arc() {},
    fill() {
      ops.push('fill');
    },
    stroke() {
      ops.push('stroke');
    },
    fillText(text, x, y) {
      texts.push({ text, x, y });
    },
    createRadialGradient: noopGrad,
    createLinearGradient: noopGrad
  };
  return {
    canvas: {
      width,
      height,
      getContext: (type) => (type === '2d' ? ctx : null)
    },
    texts,
    ops
  };
}

function createPuzzleHarness({
  playerX = 480,
  playerY = 405,
  vessels = [
    { id: 'v-a', x: 200, y: 200, currentLevel: 80, targetLevel: 50, enabled: true },
    { id: 'v-b', x: 400, y: 200, currentLevel: 20, targetLevel: 50, enabled: true }
  ],
  siphons = [
    { id: 's-ab', sourceId: 'v-a', destinationId: 'v-b', flowRate: 20, flowCoefficient: 0.5, enabled: false }
  ],
  gates = [
    { id: 'g-ab', x: 300, y: 200, siphonId: 's-ab', open: false, enabled: true }
  ],
  interactables = [
    { id: 'exit-door', type: 'exit', x: 480, y: 390, range: 64, name: 'Chamber Exit' }
  ],
  puzzle = null,
  conditionEvaluators = {},
  autoStart = true
} = {}) {
  const events = createEventBus();
  const input = createInputController();
  const camera = createCamera({ viewportWidth: 960, viewportHeight: 540 });
  const player = createPlayer({ x: playerX, y: playerY, speed: 220 });
  const movement = createMovementSystem({ player });
  const interaction = createInteractionSystem({ player, interactables });
  const flywheel = createFlywheelSystem({ events });
  const energyManager = createEnergyManager({ flywheel, events });
  const waterVessels = createWaterVesselSystem({ vessels, events });
  const siphonSystem = createSiphonSystem({ waterVessels, siphons, events });
  const gateSystem = createGateSystem({
    siphons: siphonSystem,
    interaction,
    camera,
    player,
    gates,
    events
  });
  const puzzleSystem = createPuzzleSystem({
    puzzle,
    systems: {
      player,
      interaction,
      flywheel,
      energyManager,
      waterVessels,
      siphons: siphonSystem,
      gates: gateSystem
    },
    conditionEvaluators,
    events
  });

  const game = createGame({
    config: GAME_CONFIG,
    events,
    input,
    systems: [
      movement,
      gateSystem,
      interaction,
      flywheel,
      energyManager,
      waterVessels,
      siphonSystem,
      puzzleSystem
    ]
  });

  game.init();
  if (autoStart) {
    game.start({ startLoop: false });
  }

  return {
    game,
    events,
    input,
    player,
    interaction,
    flywheel,
    energyManager,
    waterVessels,
    siphonSystem,
    gateSystem,
    puzzleSystem
  };
}

test('PuzzleSystem initializes safely with null puzzle and validates definitions & cycles', () => {
  const { game, puzzleSystem } = createPuzzleHarness();
  const emptySnap = puzzleSystem.getSnapshot();

  assert.equal(emptySnap.hasPuzzle, false);
  assert.equal(emptySnap.status, PUZZLE_STATUS.IDLE);
  assert.equal(emptySnap.completed, false);
  assert.equal(game.getState().systems.puzzle.hasPuzzle, false);

  assert.throws(() => puzzleSystem.loadPuzzle({ objectives: [] }), /non-empty string/);
  assert.throws(() => puzzleSystem.loadPuzzle({ id: 'p1', objectives: [] }), /non-empty objectives/);
  assert.throws(
    () =>
      puzzleSystem.loadPuzzle({
        id: 'p1',
        objectives: [
          { id: 'a', conditions: [{ type: 'flywheelEnergy', minEnergy: 10 }] },
          { id: 'a', conditions: [{ type: 'flywheelEnergy', minEnergy: 20 }] }
        ]
      }),
    /Duplicate objective id/
  );
  assert.throws(
    () =>
      puzzleSystem.loadPuzzle({
        id: 'p1',
        objectives: [{ id: 'a', conditions: [{ type: 'unknownType' }] }]
      }),
    /Unknown puzzle condition type/
  );
  assert.throws(
    () =>
      puzzleSystem.loadPuzzle({
        id: 'p1',
        objectives: [{ id: 'a', dependsOn: ['missing'], conditions: [{ type: 'flywheelEnergy', minEnergy: 1 }] }]
      }),
    /unknown objective/
  );
  assert.throws(
    () =>
      puzzleSystem.loadPuzzle({
        id: 'p1',
        objectives: [
          { id: 'a', dependsOn: ['b'], conditions: [{ type: 'flywheelEnergy', minEnergy: 1 }] },
          { id: 'b', dependsOn: ['a'], conditions: [{ type: 'flywheelEnergy', minEnergy: 1 }] }
        ]
      }),
    /Circular objective dependency/
  );

  game.destroy();
});

test('Built-in condition evaluators cover vessels, siphons, gates, flywheel, zones, interactions, and custom predicates', () => {
  const { game, input, player, flywheel, waterVessels, gateSystem, puzzleSystem } =
    createPuzzleHarness({
      playerX: 480,
      playerY: 405,
      puzzle: {
        id: 'conditions-suite',
        objectives: [
          {
            id: 'obj-vessel-level',
            conditions: [{ type: 'vesselLevel', vesselId: 'v-b', targetLevel: 50, tolerance: 2 }]
          },
          {
            id: 'obj-all-sync',
            conditions: [{ type: 'allVesselsSynchronized' }]
          },
          {
            id: 'obj-siphon-on',
            conditions: [{ type: 'siphonEnabled', siphonId: 's-ab', enabled: true }]
          },
          {
            id: 'obj-siphon-flowing',
            sticky: true,
            conditions: [{ type: 'siphonState', siphonId: 's-ab', state: 'flowing' }]
          },
          {
            id: 'obj-gate-open',
            conditions: [{ type: 'gateState', gateId: 'g-ab', open: true }]
          },
          {
            id: 'obj-flywheel',
            conditions: [{ type: 'flywheelEnergy', minEnergy: 20, minPercentage: 20 }]
          },
          {
            id: 'obj-zone',
            conditions: [{ type: 'playerInZone', x: 520, y: 405, radius: 15 }]
          },
          {
            id: 'obj-custom',
            conditions: [{ type: 'custom', predicate: ({ systems }) => systems.flywheel.getEnergy() >= 20 }]
          }
        ]
      }
    });

  // Initially none satisfied.
  assert.equal(puzzleSystem.getSnapshot().completedRequiredCount, 0);

  // Open gate -> s-ab becomes enabled & flowing on step; charge flywheel 1s -> 20; move player right to x=520.
  gateSystem.open('g-ab');
  input.handleKeyDown('Space', false);
  game.step(1.0); // v-a: 60, v-b: 40, flywheel: 20
  assert.equal(puzzleSystem.isObjectiveCompleted('obj-siphon-on'), true);
  assert.equal(puzzleSystem.isObjectiveCompleted('obj-siphon-flowing'), true);
  assert.equal(puzzleSystem.isObjectiveCompleted('obj-gate-open'), true);
  assert.equal(puzzleSystem.isObjectiveCompleted('obj-flywheel'), true);
  assert.equal(puzzleSystem.isObjectiveCompleted('obj-custom'), true);
  assert.equal(puzzleSystem.isObjectiveCompleted('obj-vessel-level'), false);

  // Step 1 more second -> v-a: 50, v-b: 50 (vessels synchronized!).
  input.handleKeyUp('Space');
  game.step(1.0);
  assert.equal(waterVessels.get('v-a').isSynchronized(), true);
  assert.equal(waterVessels.get('v-b').isSynchronized(), true);
  assert.equal(puzzleSystem.isObjectiveCompleted('obj-vessel-level'), true);
  assert.equal(puzzleSystem.isObjectiveCompleted('obj-all-sync'), true);

  // Move player to zone (520, 405) to complete final objective.
  player.setPosition(520, 405);
  game.step(0.016);
  assert.equal(puzzleSystem.isObjectiveCompleted('obj-zone'), true);
  assert.equal(puzzleSystem.isCompleted(), true);

  game.destroy();
});

test('Sequential dependencies, sticky vs non-sticky reversion, and interactionTriggered gating work cleanly', () => {
  const { game, events, input, waterVessels, puzzleSystem } = createPuzzleHarness({
    playerX: 480,
    playerY: 405,
    puzzle: {
      id: 'sequential-chamber',
      objectives: [
        {
          id: 'step-1',
          title: 'Sync Vessels',
          sticky: false,
          conditions: [{ type: 'vesselSynchronized', vesselIds: ['v-a', 'v-b'] }]
        },
        {
          id: 'step-2',
          title: 'Activate Exit',
          sticky: true,
          dependsOn: ['step-1'],
          conditions: [{ type: 'interactionTriggered', interactableId: 'exit-door' }]
        }
      ]
    }
  });

  const eventLog = [];
  events.on('puzzle:objectiveUnlocked', (e) => eventLog.push(`unlocked:${e.objectiveId}`));
  events.on('puzzle:objectiveCompleted', (e) => eventLog.push(`done:${e.objectiveId}`));
  events.on('puzzle:objectiveReverted', (e) => eventLog.push(`reverted:${e.objectiveId}`));
  events.on('puzzle:completed', (e) => eventLog.push(`puzzle:${e.puzzleId}`));

  // step-2 starts locked; interacting with exit-door while locked must NOT satisfy step-2.
  assert.equal(puzzleSystem.getObjective('step-2').status, OBJECTIVE_STATUS.LOCKED);
  input.handleKeyDown('KeyE', false);
  game.step(0.016);
  input.handleKeyUp('KeyE');
  game.step(0.25);

  // Satisfy step-1 -> unlocks step-2.
  waterVessels.setLevel('v-a', 50);
  waterVessels.setLevel('v-b', 50);
  assert.equal(puzzleSystem.getObjective('step-1').status, OBJECTIVE_STATUS.COMPLETED);
  assert.equal(puzzleSystem.getObjective('step-2').status, OBJECTIVE_STATUS.ACTIVE);

  // Desynchronize v-a before interacting with exit -> step-1 reverts and step-2 re-locks!
  waterVessels.setLevel('v-a', 80);
  assert.equal(puzzleSystem.getObjective('step-1').status, OBJECTIVE_STATUS.ACTIVE);
  assert.equal(puzzleSystem.getObjective('step-2').status, OBJECTIVE_STATUS.LOCKED);

  // Re-sync step-1, then press E on exit-door -> puzzle completes!
  waterVessels.setLevel('v-a', 50);
  input.handleKeyDown('KeyE', false);
  game.step(0.016);
  assert.equal(puzzleSystem.getObjective('step-2').status, OBJECTIVE_STATUS.COMPLETED);
  assert.equal(puzzleSystem.isCompleted(), true);

  // Repeated ticks and post-victory desync must NOT emit duplicate puzzle:completed or revert victory (lockOnComplete).
  waterVessels.setLevel('v-a', 10);
  game.step(0.1);
  assert.equal(puzzleSystem.isCompleted(), true);
  assert.equal(eventLog.filter((e) => e === 'puzzle:sequential-chamber').length, 1);
  assert.ok(eventLog.includes('reverted:step-1'));
  assert.ok(eventLog.includes('unlocked:step-2'));

  game.destroy();
});

test('Composite any/all modes, optional objectives, failure conditions, pause guard, and reset behave accurately', () => {
  const { game, events, input, flywheel, puzzleSystem } = createPuzzleHarness({
    puzzle: {
      id: 'composite-test',
      objectives: [
        {
          id: 'either-or',
          conditionMode: 'any',
          required: true,
          sticky: true,
          conditions: [
            { type: 'flywheelEnergy', minEnergy: 50 },
            { type: 'gateState', gateId: 'g-ab', open: true }
          ]
        },
        {
          id: 'bonus-opt',
          title: 'Full Flywheel Bonus',
          required: false,
          conditions: [{ type: 'flywheelEnergy', fullyCharged: true }]
        }
      ],
      failureConditions: [
        {
          type: 'custom',
          reason: 'overload',
          predicate: ({ systems }) => systems.flywheel.getEnergy() >= 90
        }
      ]
    }
  });

  let failedReason = null;
  let resetCount = 0;
  events.on('puzzle:failed', (e) => { failedReason = e.reason; });
  events.on('puzzle:reset', () => { resetCount += 1; });

  // While paused, holding Space or changing state does not advance puzzle evaluation.
  game.pause();
  input.handleKeyDown('Space', false);
  game.step(3.0);
  assert.equal(puzzleSystem.isCompleted(), false);
  game.resume();

  // Charge flywheel to 50 -> required objective 'either-or' completes even though optional 'bonus-opt' is incomplete!
  input.handleKeyDown('Space', false);
  game.step(2.5); // +50 energy
  assert.equal(puzzleSystem.isObjectiveCompleted('either-or'), true);
  assert.equal(puzzleSystem.isObjectiveCompleted('bonus-opt'), false);
  assert.equal(puzzleSystem.isCompleted(), true);

  // Reset puzzle & flywheel, then trigger failure condition (energy >= 90) before completing.
  flywheel.reset();
  puzzleSystem.reset();
  assert.equal(puzzleSystem.isCompleted(), false);
  assert.equal(puzzleSystem.isObjectiveCompleted('either-or'), false);
  assert.equal(resetCount, 1);

  puzzleSystem.loadPuzzle({
    id: 'fail-first',
    objectives: [{ id: 'req', conditions: [{ type: 'gateState', gateId: 'g-ab', open: true }] }],
    failureConditions: [
      { type: 'custom', reason: 'coil-overload', predicate: ({ systems }) => systems.flywheel.getEnergy() >= 80 }
    ]
  });
  game.step(4.0); // 4s * 20 = 80 energy -> triggers failure
  assert.equal(puzzleSystem.isFailed(), true);
  assert.equal(puzzleSystem.isCompleted(), false);
  assert.equal(failedReason, 'coil-overload');

  game.destroy();
});

test('ObjectiveHudLayer renders checklist, progress count, solved badge, and hides when empty without mutating state', () => {
  const { canvas, texts } = createMockCanvas();
  const { game, waterVessels, puzzleSystem } = createPuzzleHarness({
    puzzle: {
      id: 'hud-puzzle',
      objectives: [
        {
          id: 'sync',
          title: 'Equalize Basins',
          required: true,
          conditions: [{ type: 'vesselSynchronized', vesselIds: ['v-a', 'v-b'] }]
        },
        {
          id: 'secret',
          title: 'Secret Step',
          required: false,
          hiddenUntilUnlocked: true,
          dependsOn: ['sync'],
          conditions: [{ type: 'gateState', gateId: 'g-ab', open: true }]
        }
      ]
    }
  });

  const renderer = createCanvasRenderer(canvas, {
    config: GAME_CONFIG,
    includeDefaultBackdrop: false
  });
  renderer.registerLayer('ui', createObjectiveHudLayer(), { id: 'ui-objective-hud', order: 15 });

  // Active state: 0/1 shown, hiddenUntilUnlocked locked objective omitted.
  const before = JSON.stringify(game.getState());
  renderer.render(game.getState(), 0);
  assert.equal(JSON.stringify(game.getState()), before);
  assert.ok(texts.some((t) => t.text === 'OBJECTIVES'));
  assert.ok(texts.some((t) => t.text === '0/1'));
  assert.ok(texts.some((t) => t.text === 'Equalize Basins'));
  assert.equal(texts.some((t) => t.text.includes('Secret Step')), false);

  // Solve puzzle -> SOLVED badge & unlocked optional objective become visible.
  texts.length = 0;
  waterVessels.setLevel('v-a', 50);
  waterVessels.setLevel('v-b', 50);
  renderer.render(game.getState(), 0);
  assert.ok(texts.some((t) => t.text === 'SOLVED'));
  assert.ok(texts.some((t) => t.text === 'Secret Step (Opt)'));

  // Cleared puzzle renders nothing.
  texts.length = 0;
  puzzleSystem.clearPuzzle();
  renderer.render(game.getState(), 0);
  assert.equal(texts.length, 0);

  game.destroy();
});
