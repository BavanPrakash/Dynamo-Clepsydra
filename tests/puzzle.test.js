import test from 'node:test';
import assert from 'node:assert/strict';

import {
  GAME_CONFIG,
  TORQUE_CONFIG,
  createCamera,
  createEventBus,
  createGame,
  createInputController
} from '../src/core/index.js';
import { createPlayer } from '../src/entities/index.js';
import {
  DEFAULT_CONDITION_EVALUATORS,
  OBJECTIVE_STATUS,
  PUZZLE_STATUS,
  TORQUE_STATES,
  createEnergyManager,
  createFlywheelSystem,
  createGateSystem,
  createInteractionSystem,
  createMovementSystem,
  createPuzzleSystem,
  createShadowSystem,
  createSiphonSystem,
  createTorqueSystem,
  createWaterVesselSystem
} from '../src/systems/index.js';
import {
  PALETTE,
  createCanvasRenderer,
  createFailureOverlayLayer,
  createObjectiveHudLayer,
  createTerminalOverlayController
} from '../src/ui/index.js';
import {
  DEFAULT_CHAMBER_INTERACTABLES,
  DEFAULT_DEMO_GATES,
  DEFAULT_DEMO_PUZZLE,
  DEFAULT_DEMO_SIPHONS,
  DEFAULT_DEMO_VESSELS,
  bootstrapGame,
  createChamberResetHandler
} from '../src/main.js';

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

test('Default demo puzzle starts with upper gate closed, targets at 50, and blocks idle/unopened completion', () => {
  const { game, input, waterVessels, siphonSystem, gateSystem, puzzleSystem } =
    createPuzzleHarness({
      interactables: DEFAULT_CHAMBER_INTERACTABLES,
      vessels: DEFAULT_DEMO_VESSELS,
      siphons: DEFAULT_DEMO_SIPHONS,
      gates: DEFAULT_DEMO_GATES,
      puzzle: DEFAULT_DEMO_PUZZLE
    });

  // 1-2. Upper gate starts closed (disabling its siphon) and both upper vessel targets equal 50.
  assert.equal(gateSystem.get('demo-gate-upper').isOpen(), false);
  assert.equal(siphonSystem.get('demo-siphon-east-west').isEnabled(), false);
  assert.equal(waterVessels.get('demo-vessel-west').getTargetLevel(), 50);
  assert.equal(waterVessels.get('demo-vessel-east').getTargetLevel(), 50);
  assert.equal(waterVessels.get('demo-vessel-west').getLevel(), 35);
  assert.equal(waterVessels.get('demo-vessel-east').getLevel(), 65);

  // Initial sequence state: flywheel active, equalization & turbine locked.
  assert.equal(puzzleSystem.getObjective('charge-flywheel').status, OBJECTIVE_STATUS.ACTIVE);
  assert.equal(puzzleSystem.getObjective('equalize-upper-basin').status, OBJECTIVE_STATUS.LOCKED);
  assert.equal(puzzleSystem.getObjective('inspect-turbine').status, OBJECTIVE_STATUS.LOCKED);

  // 4. Idle simulation cannot transfer water or complete objectives.
  for (let i = 0; i < 10; i += 1) {
    game.step(1.0);
  }
  assert.equal(waterVessels.get('demo-vessel-west').getLevel(), 35);
  assert.equal(waterVessels.get('demo-vessel-east').getLevel(), 65);
  assert.equal(puzzleSystem.isObjectiveCompleted('charge-flywheel'), false);
  assert.equal(puzzleSystem.isObjectiveCompleted('equalize-upper-basin'), false);

  // Charge flywheel to >= 25% -> unlocks upper-basin objective; turbine stays locked.
  input.handleKeyDown('Space', false);
  game.step(1.5); // +30 energy
  input.handleKeyUp('Space');
  assert.equal(puzzleSystem.isObjectiveCompleted('charge-flywheel'), true);
  assert.equal(puzzleSystem.getObjective('equalize-upper-basin').status, OBJECTIVE_STATUS.ACTIVE);
  assert.equal(puzzleSystem.getObjective('inspect-turbine').status, OBJECTIVE_STATUS.LOCKED);

  // 5. Closed upper gate prevents equalization completion even if water levels match target.
  waterVessels.setLevel('demo-vessel-west', 50);
  waterVessels.setLevel('demo-vessel-east', 50);
  game.step(0.5);
  assert.equal(gateSystem.get('demo-gate-upper').isOpen(), false);
  assert.equal(puzzleSystem.isObjectiveCompleted('equalize-upper-basin'), false);

  // 3. Equalization requires BOTH upper vessels to be synchronized, not just west.
  waterVessels.setLevel('demo-vessel-west', 50);
  waterVessels.setLevel('demo-vessel-east', 65);
  gateSystem.open('demo-gate-upper');
  game.step(0.016);
  assert.equal(waterVessels.get('demo-vessel-west').isSynchronized(), true);
  assert.equal(waterVessels.get('demo-vessel-east').isSynchronized(), false);
  assert.equal(puzzleSystem.isObjectiveCompleted('equalize-upper-basin'), false);
  assert.equal(puzzleSystem.getObjective('inspect-turbine').status, OBJECTIVE_STATUS.LOCKED);

  game.destroy();
});

test('Default demo puzzle completes end-to-end via flywheel, manual gate opening, conservative water sync, and turbine inspection', () => {
  const { game, input, player, waterVessels, siphonSystem, gateSystem, puzzleSystem } =
    createPuzzleHarness({
      interactables: DEFAULT_CHAMBER_INTERACTABLES,
      vessels: DEFAULT_DEMO_VESSELS,
      siphons: DEFAULT_DEMO_SIPHONS,
      gates: DEFAULT_DEMO_GATES,
      puzzle: DEFAULT_DEMO_PUZZLE
    });

  // 10. Turbine inspection stays locked and ignores early E presses near turbine core.
  player.setPosition(480, 326);
  game.step(0.05);
  input.handleKeyDown('KeyE', false);
  game.step(0.05);
  input.handleKeyUp('KeyE');
  game.step(0.25);
  assert.equal(puzzleSystem.getObjective('inspect-turbine').status, OBJECTIVE_STATUS.LOCKED);

  // Step 1: Charge flywheel to >= 25% using Space.
  input.handleKeyDown('Space', false);
  game.step(1.5);
  input.handleKeyUp('Space');
  assert.equal(puzzleSystem.isObjectiveCompleted('charge-flywheel'), true);
  assert.equal(puzzleSystem.getObjective('equalize-upper-basin').status, OBJECTIVE_STATUS.ACTIVE);
  assert.equal(puzzleSystem.getObjective('inspect-turbine').status, OBJECTIVE_STATUS.LOCKED);

  // Step 2: Move near Upper Equalizer Gate (480, 140) and manually press E to open it.
  player.setPosition(480, 170);
  game.step(0.05);
  input.handleKeyDown('KeyE', false);
  game.step(0.05);
  input.handleKeyUp('KeyE');
  game.step(0.25);

  assert.equal(gateSystem.get('demo-gate-upper').isOpen(), true);
  assert.equal(siphonSystem.get('demo-siphon-east-west').isEnabled(), true);

  // Step 3: Simulate siphon transfer in deterministic steps; verify water conservation.
  const initialTotalWater =
    waterVessels.get('demo-vessel-west').getLevel() +
    waterVessels.get('demo-vessel-east').getLevel();

  // After 1s of transfer, west < 47 so neither vessel is within sync tolerance yet.
  game.step(1.0);
  const midWest = waterVessels.get('demo-vessel-west').getLevel();
  const midEast = waterVessels.get('demo-vessel-east').getLevel();
  assert.ok(midWest > 35 && midWest < 47);
  assert.ok(Math.abs(midWest + midEast - initialTotalWater) < 1e-6);
  assert.equal(puzzleSystem.isObjectiveCompleted('equalize-upper-basin'), false);
  assert.equal(puzzleSystem.getObjective('inspect-turbine').status, OBJECTIVE_STATUS.LOCKED);

  // Continue deterministic simulation until both vessels enter sync tolerance (50 +/- 3).
  for (let i = 0; i < 10; i += 1) {
    game.step(0.5);
    const totalNow =
      waterVessels.get('demo-vessel-west').getLevel() +
      waterVessels.get('demo-vessel-east').getLevel();
    assert.ok(Math.abs(totalNow - initialTotalWater) < 1e-6);
  }

  assert.equal(waterVessels.get('demo-vessel-west').isSynchronized(), true);
  assert.equal(waterVessels.get('demo-vessel-east').isSynchronized(), true);
  assert.equal(puzzleSystem.isObjectiveCompleted('equalize-upper-basin'), true);
  assert.equal(puzzleSystem.getObjective('inspect-turbine').status, OBJECTIVE_STATUS.ACTIVE);
  assert.equal(puzzleSystem.isCompleted(), false);

  // Step 4: Move near Clepsydra Turbine Core and press E to complete the puzzle.
  player.setPosition(480, 326);
  game.step(0.05);
  input.handleKeyDown('KeyE', false);
  game.step(0.05);
  input.handleKeyUp('KeyE');
  assert.equal(puzzleSystem.isObjectiveCompleted('inspect-turbine'), true);
  assert.equal(puzzleSystem.isCompleted(), true);

  game.destroy();
});

test('ObjectiveHudLayer avoids east demo vessel, truncates long labels preserving (Opt), and suppresses empty panels', () => {
  const filledBoxes = [];
  let pathPoints = [];
  const texts = [];
  const ops = [];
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
    fillRect() {},
    strokeRect() {},
    drawImage() {},
    beginPath() {
      pathPoints = [];
    },
    closePath() {},
    moveTo(x, y) {
      pathPoints.push({ x, y });
    },
    lineTo(x, y) {
      pathPoints.push({ x, y });
    },
    quadraticCurveTo(cpx, cpy, x, y) {
      pathPoints.push({ x: cpx, y: cpy }, { x, y });
    },
    arc() {},
    fill() {
      ops.push('fill');
      if (pathPoints.length >= 4) {
        const xs = pathPoints.map((p) => p.x);
        const ys = pathPoints.map((p) => p.y);
        filledBoxes.push({
          left: Math.min(...xs),
          right: Math.max(...xs),
          top: Math.min(...ys),
          bottom: Math.max(...ys)
        });
      }
    },
    stroke() {
      ops.push('stroke');
    },
    measureText(str) {
      return { width: str.length * 6.5 };
    },
    fillText(text, x, y) {
      texts.push({ text, x, y });
    },
    createRadialGradient: () => ({ addColorStop() {} }),
    createLinearGradient: () => ({ addColorStop() {} })
  };

  const mockCanvas = {
    width: 960,
    height: 540,
    getContext: (type) => (type === '2d' ? ctx : null)
  };

  // 1. Default demo chamber: panel sits right of demo-vessel-east (642..698) without overlap.
  const { game, puzzleSystem } = createPuzzleHarness({
    interactables: DEFAULT_CHAMBER_INTERACTABLES,
    vessels: DEFAULT_DEMO_VESSELS,
    siphons: DEFAULT_DEMO_SIPHONS,
    gates: DEFAULT_DEMO_GATES,
    puzzle: DEFAULT_DEMO_PUZZLE
  });

  const renderer = createCanvasRenderer(mockCanvas, {
    config: GAME_CONFIG,
    includeDefaultBackdrop: false
  });
  renderer.registerLayer('ui', createObjectiveHudLayer(), { id: 'ui-objective-hud', order: 15 });

  renderer.render(game.getState(), 0);
  const panelBox = filledBoxes[0];
  const eastVessel = DEFAULT_DEMO_VESSELS.find((v) => v.id === 'demo-vessel-east');
  const eastRight = eastVessel.x + eastVessel.width * 0.5; // 670 + 28 = 698
  assert.ok(panelBox, 'Expected Objective HUD panel to render');
  assert.ok(
    panelBox.left > eastRight,
    `Objective HUD left (${panelBox.left}) must clear east demo vessel right (${eastRight})`
  );

  // 2. Excessively long titles truncate with ellipsis while preserving "(Opt)" and staying inside panel.
  filledBoxes.length = 0;
  texts.length = 0;
  puzzleSystem.loadPuzzle({
    id: 'overflow-test',
    objectives: [
      {
        id: 'long-req',
        title: 'Calibrate Primary Hydroelectric Coil Winding Array Mechanism',
        required: true,
        conditions: [{ type: 'flywheelEnergy', minEnergy: 10 }]
      },
      {
        id: 'long-opt',
        title: 'Inspect Every Auxiliary Brass Pressure Manifold Chamber Gauge',
        required: false,
        conditions: [{ type: 'gateState', gateId: 'demo-gate-upper', open: true }]
      }
    ]
  });

  renderer.render(game.getState(), 0);
  const overflowPanel = filledBoxes[0];
  const rowTexts = texts.filter((t) => t.text !== 'OBJECTIVES' && !/^\d+\/\d+$/.test(t.text));
  assert.equal(rowTexts.length, 2);
  assert.ok(rowTexts[0].text.includes('...'));
  assert.ok(rowTexts[1].text.includes('...'));
  assert.ok(rowTexts[1].text.endsWith(' (Opt)'));
  for (const row of rowTexts) {
    assert.ok(
      row.x + row.text.length * 6.5 <= overflowPanel.right - 10,
      `Row "${row.text}" exceeds panel right border`
    );
  }

  // 3. All hidden & locked objectives suppress empty panel completely; solved/failed headers remain compact.
  filledBoxes.length = 0;
  texts.length = 0;
  ops.length = 0;
  const drawHud = createObjectiveHudLayer();
  drawHud({
    ctx,
    palette: PALETTE,
    config: GAME_CONFIG,
    state: {
      systems: {
        puzzle: {
          hasPuzzle: true,
          completed: false,
          failed: false,
          completedRequiredCount: 0,
          requiredCount: 1,
          objectives: [
            { id: 'h1', title: 'Hidden', status: 'locked', completed: false, required: true, hiddenUntilUnlocked: true }
          ]
        }
      }
    }
  });
  assert.equal(ops.length, 0);
  assert.equal(texts.length, 0);

  // When an objective unlocks, the panel appears dynamically.
  drawHud({
    ctx,
    palette: PALETTE,
    config: GAME_CONFIG,
    state: {
      systems: {
        puzzle: {
          hasPuzzle: true,
          completed: false,
          failed: false,
          completedRequiredCount: 0,
          requiredCount: 1,
          objectives: [
            { id: 'h1', title: 'Hidden Step', status: 'active', completed: false, required: true, hiddenUntilUnlocked: true }
          ]
        }
      }
    }
  });
  assert.ok(texts.some((t) => t.text === 'Hidden Step'));

  // When failed or solved even with 0 visible rows, FAILED/SOLVED header remains visible without a blank row.
  filledBoxes.length = 0;
  texts.length = 0;
  drawHud({
    ctx,
    palette: PALETTE,
    config: GAME_CONFIG,
    state: {
      systems: {
        puzzle: {
          hasPuzzle: true,
          completed: false,
          failed: true,
          completedRequiredCount: 0,
          requiredCount: 1,
          objectives: [
            { id: 'h1', title: 'Hidden', status: 'locked', completed: false, required: true, hiddenUntilUnlocked: true }
          ]
        }
      }
    }
  });
  assert.ok(texts.some((t) => t.text === 'FAILED'));
  assert.equal(filledBoxes[0].bottom - filledBoxes[0].top, 30);

  game.destroy();
});

test('shadowCaught evaluator handles unavailable, disabled, active-uncaught, and caught shadow states', () => {
  const evalShadow = DEFAULT_CONDITION_EVALUATORS.shadowCaught;

  assert.equal(evalShadow({ type: 'shadowCaught' }, { systems: {} }), false);
  assert.equal(
    evalShadow(
      { type: 'shadowCaught' },
      { systems: { shadow: { getSnapshot: () => ({ enabled: false, active: true, caught: true }) } } }
    ),
    false
  );
  assert.equal(
    evalShadow(
      { type: 'shadowCaught' },
      { systems: { shadow: { getSnapshot: () => ({ enabled: true, active: true, caught: false }) } } }
    ),
    false
  );
  assert.equal(
    evalShadow(
      { type: 'shadowCaught' },
      { systems: { shadow: { getSnapshot: () => ({ enabled: true, active: true, caught: true }) } } }
    ),
    true
  );
});

test('Shadow failure is opt-in, reads authoritative snapshot on shadow:caught, and integrates cleanly with destroy and listener cleanup', () => {
  const events = createEventBus();
  const input = createInputController(GAME_CONFIG.inputBindings);
  const player = createPlayer({ x: 480, y: 405, speed: 200 });
  const movement = createMovementSystem({ player, bounds: GAME_CONFIG.world.bounds });
  const flywheel = createFlywheelSystem({ config: GAME_CONFIG.flywheel, events });
  const shadowSystem = createShadowSystem({
    player,
    worldBounds: GAME_CONFIG.world.bounds,
    config: GAME_CONFIG.shadow,
    events
  });

  // 1. Puzzle WITHOUT shadowCaught (e.g. DEFAULT_DEMO_PUZZLE) remains unaffected even when Shadow catches player.
  const puzzleOptOut = createPuzzleSystem({
    puzzle: DEFAULT_DEMO_PUZZLE,
    systems: { player, flywheel, shadow: shadowSystem },
    events
  });

  const game = createGame({
    config: GAME_CONFIG,
    events,
    input,
    systems: [movement, flywheel, shadowSystem, puzzleOptOut]
  });
  game.init();
  game.start({ startLoop: false });

  // Spurious shadow:caught event when authoritative shadow snapshot is NOT caught does NOT fail an opt-in puzzle either.
  events.emit('shadow:caught', { fake: true });
  assert.equal(puzzleOptOut.isFailed(), false);

  // Move out & stand until real shadow catch occurs -> opt-out demo puzzle stays ACTIVE (unfailed).
  input.handleKeyDown('KeyD', false);
  game.step(0.5);
  input.handleKeyUp('KeyD');
  game.step(3.5);
  assert.equal(shadowSystem.getSnapshot().caught, true);
  assert.equal(puzzleOptOut.isFailed(), false);
  game.destroy();

  // 2. Opt-in puzzle fails immediately on shadow:caught, emits once, cleans up listeners on destroy(), and does not accumulate on reinit.
  const bus2 = createEventBus();
  const ctrl2 = createInputController(GAME_CONFIG.inputBindings);
  const player2 = createPlayer({ x: 480, y: 405, speed: 200 });
  const mov2 = createMovementSystem({ player: player2, bounds: GAME_CONFIG.world.bounds });
  const shadow2 = createShadowSystem({
    player: player2,
    worldBounds: GAME_CONFIG.world.bounds,
    config: GAME_CONFIG.shadow,
    events: bus2
  });
  const puzzleOptIn = createPuzzleSystem({
    puzzle: {
      id: 'shadow-hazard-test',
      objectives: [{ id: 'move', conditions: [{ type: 'playerInZone', x: 700, y: 405, radius: 20 }] }],
      failureConditions: [{ type: 'shadowCaught' }]
    },
    systems: { player: player2, shadow: shadow2 },
    events: bus2
  });

  const baselineShadowListeners = bus2.listenerCount('shadow:caught');
  const game2 = createGame({
    config: GAME_CONFIG,
    events: bus2,
    input: ctrl2,
    systems: [mov2, shadow2, puzzleOptIn]
  });

  let failedCount = 0;
  let lastFailedPayload = null;
  bus2.on('puzzle:failed', (e) => {
    failedCount += 1;
    lastFailedPayload = e;
  });

  game2.init();
  assert.equal(bus2.listenerCount('shadow:caught'), baselineShadowListeners + 1);
  // Calling init() again / re-resetting puzzle must not stack duplicate listeners.
  puzzleOptIn.reset();
  assert.equal(bus2.listenerCount('shadow:caught'), baselineShadowListeners + 1);

  game2.start({ startLoop: false });
  ctrl2.handleKeyDown('KeyD', false);
  game2.step(0.5);
  ctrl2.handleKeyUp('KeyD');
  game2.step(3.5);

  assert.equal(shadow2.getSnapshot().caught, true);
  assert.equal(puzzleOptIn.isFailed(), true);
  assert.equal(failedCount, 1);
  assert.equal(lastFailedPayload.reason, 'Caught by the trailing shadow.');

  // Repeated shadow:caught emits must NOT produce duplicate puzzle:failed events.
  bus2.emit('shadow:caught', {});
  bus2.emit('shadow:caught', {});
  assert.equal(failedCount, 1);

  // Destroy removes PuzzleSystem EventBus subscriptions cleanly.
  game2.destroy();
  assert.equal(bus2.listenerCount('shadow:caught'), baselineShadowListeners);
});

test('Shadow catch triggers CHAMBER FAILURE overlay with configured reason and KeyR restart resets player, shadow, and puzzle cleanly', () => {
  const { canvas, texts } = createMockCanvas();
  const events = createEventBus();
  const input = createInputController(GAME_CONFIG.inputBindings);
  const camera = createCamera({
    viewportWidth: GAME_CONFIG.canvasWidth,
    viewportHeight: GAME_CONFIG.canvasHeight
  });
  const player = createPlayer(GAME_CONFIG.player);
  const movement = createMovementSystem({ player, bounds: GAME_CONFIG.world.bounds });
  const flywheel = createFlywheelSystem({ config: GAME_CONFIG.flywheel, events });
  const energyManager = createEnergyManager({ flywheel, config: GAME_CONFIG.energy, events });
  const shadowSystem = createShadowSystem({
    player,
    worldBounds: GAME_CONFIG.world.bounds,
    config: GAME_CONFIG.shadow,
    events
  });
  const puzzleSystem = createPuzzleSystem({
    puzzle: {
      id: 'chamber-shadow-fail',
      objectives: [{ id: 'charge', title: 'Charge Coil', conditions: [{ type: 'flywheelEnergy', minEnergy: 25 }] }],
      failureConditions: [{ type: 'shadowCaught', reason: 'Claimed by your temporal shadow.' }]
    },
    systems: { player, flywheel, energyManager, shadow: shadowSystem },
    config: GAME_CONFIG.puzzle,
    events
  });
  const terminalOverlay = createTerminalOverlayController({ config: GAME_CONFIG });

  const renderer = createCanvasRenderer(canvas, {
    config: GAME_CONFIG,
    camera,
    includeDefaultBackdrop: false
  });
  renderer.registerLayer('ui', createFailureOverlayLayer(), { id: 'ui-failure-overlay', order: 45 });

  const onRestart = createChamberResetHandler({
    movement,
    flywheel,
    energyManager,
    shadow: shadowSystem,
    puzzle: puzzleSystem,
    extraSystems: [terminalOverlay]
  });

  const game = createGame({
    config: GAME_CONFIG,
    events,
    input,
    systems: [movement, flywheel, energyManager, shadowSystem, puzzleSystem],
    renderer,
    onRestart,
    onTerminalInput: terminalOverlay.handleTerminalInput
  });

  game.init();
  game.start({ startLoop: false });

  // Trigger Shadow capture: walk away from spawn then wait for 3s shadow replay to catch player.
  input.handleKeyDown('KeyD', false);
  game.step(0.5);
  input.handleKeyUp('KeyD');
  game.step(3.5);

  assert.equal(shadowSystem.getSnapshot().caught, true);
  assert.equal(puzzleSystem.isFailed(), true);
  assert.equal(puzzleSystem.getSnapshot().failureReason, 'Claimed by your temporal shadow.');

  // CHAMBER FAILURE overlay displays configured shadow failure reason.
  texts.length = 0;
  game.render(0);
  assert.ok(texts.some((t) => t.text === 'CHAMBER FAILURE'));
  assert.ok(texts.some((t) => t.text === 'Claimed by your temporal shadow.'));
  assert.ok(texts.some((t) => t.text === 'RESTART CHAMBER'));

  // Press KeyR to restart -> resets player to spawn, Shadow dormant/cleared, Puzzle active, Failure overlay hidden.
  input.handleKeyDown('KeyR', false);
  game.step(0.016);
  input.handleKeyUp('KeyR');

  assert.deepEqual(player.getPosition(), {
    x: GAME_CONFIG.player.spawnX,
    y: GAME_CONFIG.player.spawnY
  });
  assert.equal(shadowSystem.getSnapshot().active, false);
  assert.equal(shadowSystem.getSnapshot().caught, false);
  assert.equal(shadowSystem.getSnapshot().historyLength, 0);
  assert.equal(puzzleSystem.isFailed(), false);
  assert.equal(puzzleSystem.getSnapshot().status, PUZZLE_STATUS.ACTIVE);

  texts.length = 0;
  game.render(0);
  assert.equal(texts.some((t) => t.text === 'CHAMBER FAILURE'), false);

  game.destroy();
});

test('torqueInstability, torqueState, torqueSpikeCount, and torqueRecovered evaluate safely with validation and disabled/missing guards', () => {
  // Invalid configurations are rejected eagerly.
  assert.throws(
    () =>
      createPuzzleSystem({
        puzzle: {
          id: 'bad-torque-state',
          objectives: [{ id: 'o1', conditions: [{ type: 'torqueState', value: 'overloaded' }] }]
        }
      }),
    RangeError
  );
  assert.throws(
    () =>
      createPuzzleSystem({
        puzzle: {
          id: 'bad-torque-op',
          objectives: [{ id: 'o1', conditions: [{ type: 'torqueInstability', operator: '~=', value: 50 }] }]
        }
      }),
    RangeError
  );
  assert.throws(
    () =>
      createPuzzleSystem({
        puzzle: {
          id: 'bad-torque-threshold',
          objectives: [{ id: 'o1', conditions: [{ type: 'torqueInstability', value: -5 }] }]
        }
      }),
    RangeError
  );
  assert.throws(
    () =>
      createPuzzleSystem({
        puzzle: {
          id: 'bad-torque-limit',
          objectives: [{ id: 'o1', conditions: [{ type: 'torqueInstability', value: 10 }] }],
          failureConditions: [{ type: 'torqueSpikeLimit', value: 0 }]
        }
      }),
    RangeError
  );

  // Missing torque system returns false cleanly across all evaluators.
  const missingTorquePuzzle = createPuzzleSystem({
    puzzle: {
      id: 'missing-torque',
      objectives: [
        { id: 'instab', conditions: [{ type: 'torqueInstability', operator: '>=', value: 0 }] },
        { id: 'state', conditions: [{ type: 'torqueState', value: TORQUE_STATES.NORMAL }] },
        { id: 'spikes', conditions: [{ type: 'torqueSpikeCount', operator: '>=', value: 0 }] },
        { id: 'rec', conditions: [{ type: 'torqueRecovered' }] }
      ]
    },
    systems: {}
  });
  const missingSnap = missingTorquePuzzle.evaluate();
  assert.equal(missingSnap.byId.instab.completed, false);
  assert.equal(missingSnap.byId.state.completed, false);
  assert.equal(missingSnap.byId.spikes.completed, false);
  assert.equal(missingSnap.byId.rec.completed, false);

  // Disabled torque system returns false across all evaluators even if threshold is 0.
  const events = createEventBus();
  const input = createInputController(GAME_CONFIG.inputBindings);
  const flywheel = createFlywheelSystem({ events });
  const energyManager = createEnergyManager({ flywheel, events });
  const disabledTorque = createTorqueSystem({
    flywheel,
    energyManager,
    events,
    config: { ...TORQUE_CONFIG, enabled: false }
  });
  const disabledPuzzle = createPuzzleSystem({
    puzzle: {
      id: 'disabled-torque',
      objectives: [
        { id: 'instab', conditions: [{ type: 'torqueInstability', operator: '>=', value: 0 }] },
        { id: 'state', conditions: [{ type: 'torqueState', value: TORQUE_STATES.NORMAL }] }
      ]
    },
    systems: { torque: disabledTorque },
    events
  });
  const disSnap = disabledPuzzle.evaluate();
  assert.equal(disSnap.byId.instab.completed, false);
  assert.equal(disSnap.byId.state.completed, false);

  // Operator matrix and live state transitions (normal -> warning -> disrupted -> cooldown -> recovered).
  const activeTorque = createTorqueSystem({
    flywheel,
    energyManager,
    events,
    config: {
      ...TORQUE_CONFIG,
      enabled: true,
      warningThreshold: 60,
      criticalThreshold: 100,
      baseAccumulationRate: 50,
      disruptionDurationSeconds: 0.2,
      cooldownDurationSeconds: 0.3,
      postSpikeInstability: 20
    }
  });
  const opPuzzle = createPuzzleSystem({
    puzzle: {
      id: 'torque-ops',
      objectives: [
        { id: 'ge60', sticky: false, conditions: [{ type: 'torqueInstability', operator: '>=', value: 60 }] },
        { id: 'gt50', sticky: false, conditions: [{ type: 'torqueInstability', operator: '>', value: 50 }] },
        { id: 'lt70', sticky: false, conditions: [{ type: 'torqueInstability', operator: '<', value: 70 }] },
        { id: 'le50', sticky: false, conditions: [{ type: 'torqueInstability', operator: '<=', value: 50 }] },
        { id: 'eq50', sticky: false, conditions: [{ type: 'torqueInstability', operator: '===', value: 50 }] },
        { id: 'ne50', sticky: false, conditions: [{ type: 'torqueInstability', operator: '!==', value: 50 }] },
        { id: 'isWarn', sticky: false, conditions: [{ type: 'torqueState', value: TORQUE_STATES.WARNING }] },
        { id: 'isDisrupted', sticky: false, conditions: [{ type: 'torqueState', value: TORQUE_STATES.DISRUPTED }] },
        { id: 'isCooldown', sticky: false, conditions: [{ type: 'torqueState', value: TORQUE_STATES.COOLDOWN }] },
        { id: 'spike1', sticky: true, conditions: [{ type: 'torqueSpikeCount', operator: '>=', value: 1 }] },
        { id: 'rec1', sticky: false, conditions: [{ type: 'torqueRecovered' }] }
      ]
    },
    systems: { flywheel, energyManager, torque: activeTorque },
    events
  });

  const game = createGame({
    config: GAME_CONFIG,
    input,
    events,
    systems: [flywheel, energyManager, activeTorque, opPuzzle],
    onRestart: (ctx) => {
      flywheel.reset(ctx);
      energyManager.reset({ resetFlywheel: false }, ctx);
      activeTorque.reset(ctx);
      opPuzzle.reset(ctx);
    }
  });
  game.init();
  game.start({ startLoop: false });

  // At t=1.0s charging: instability === 50 (normal)
  input.handleKeyDown('Space', false);
  game.step(1.0);
  let snap = opPuzzle.getSnapshot();
  assert.equal(snap.byId.eq50.completed, true);
  assert.equal(snap.byId.le50.completed, true);
  assert.equal(snap.byId.ne50.completed, false);
  assert.equal(snap.byId.lt70.completed, true);
  assert.equal(snap.byId.ge60.completed, false);

  // At t=1.3s: instability === 65 (warning state -> torque:warningStarted reevaluates immediately)
  game.step(0.3);
  snap = opPuzzle.getSnapshot();
  assert.equal(snap.byId.ge60.completed, true);
  assert.equal(snap.byId.gt50.completed, true);
  assert.equal(snap.byId.isWarn.completed, true);

  // Push to spike #1 -> disrupted state + spike1 completed
  game.step(0.8);
  snap = opPuzzle.getSnapshot();
  assert.equal(snap.byId.isDisrupted.completed, true);
  assert.equal(snap.byId.spike1.completed, true);
  assert.equal(snap.byId.rec1.completed, false);

  // Duplicate manual spike event does NOT increment authoritative spike count
  events.emit('torque:spikeTriggered', { spikeCount: 1 });
  assert.equal(activeTorque.getSpikeCount(), 1);

  // Advance into cooldown (0.2s disrupted -> cooldown)
  game.step(0.2);
  snap = opPuzzle.getSnapshot();
  assert.equal(snap.byId.isCooldown.completed, true);
  assert.equal(snap.byId.rec1.completed, false);

  // Advance past cooldown -> torque:recovered sets torqueRecovered === true
  game.step(0.35);
  snap = opPuzzle.getSnapshot();
  assert.equal(snap.byId.rec1.completed, true);

  // Restart clears recovery history and restores initial puzzle state
  game.restart();
  assert.equal(activeTorque.getSnapshot().recovered, false);
  assert.equal(activeTorque.getSnapshot().recoveredCount, 0);
  snap = opPuzzle.getSnapshot();
  assert.equal(snap.byId.rec1.completed, false);
  assert.equal(snap.byId.spike1.completed, false);

  game.destroy();
});

test('torqueSpikeLimit failure triggers once with custom reason, unconfigured chambers stay safe, and warning/recovery events reevaluate', () => {
  const events = createEventBus();
  const input = createInputController(GAME_CONFIG.inputBindings);
  const flywheel = createFlywheelSystem({ events });
  const energyManager = createEnergyManager({ flywheel, events });
  const torque = createTorqueSystem({
    flywheel,
    energyManager,
    events,
    config: {
      ...TORQUE_CONFIG,
      enabled: true,
      warningThreshold: 50,
      criticalThreshold: 100,
      baseAccumulationRate: 100,
      disruptionDurationSeconds: 0.1,
      cooldownDurationSeconds: 0.2,
      postSpikeInstability: 20
    }
  });

  const customReason = 'The machine suffered too many backspin spikes.';
  const puzzle = createPuzzleSystem({
    puzzle: {
      id: 'torque-failure-test',
      objectives: [
        { id: 'warn-obj', sticky: true, conditions: [{ type: 'torqueState', value: TORQUE_STATES.WARNING }] },
        { id: 'rec-obj', sticky: true, conditions: [{ type: 'torqueRecovered' }] },
        { id: 'finish-coil', conditions: [{ type: 'flywheelEnergy', minEnergy: 95 }] }
      ],
      failureConditions: [{ type: 'torqueSpikeLimit', value: 2, reason: customReason }]
    },
    systems: { flywheel, energyManager, torque },
    events
  });

  const unconfiguredPuzzle = createPuzzleSystem({
    puzzle: {
      id: 'torque-safe-test',
      objectives: [{ id: 'rec', conditions: [{ type: 'torqueRecovered' }] }]
    },
    systems: { flywheel, energyManager, torque },
    events
  });

  let failedEvents = 0;
  let lastFail = null;
  events.on('puzzle:failed', (p) => {
    if (p.puzzleId === 'torque-failure-test') {
      failedEvents += 1;
      lastFail = p;
    }
  });

  const baselineWarnListeners = events.listenerCount('torque:warningStarted');
  const game = createGame({
    config: GAME_CONFIG,
    input,
    events,
    systems: [flywheel, energyManager, torque, puzzle],
    onRestart: (ctx) => {
      flywheel.reset(ctx);
      energyManager.reset({ resetFlywheel: false }, ctx);
      torque.reset(ctx);
      puzzle.reset(ctx);
      unconfiguredPuzzle.reset(ctx);
    }
  });

  game.init();
  unconfiguredPuzzle.init({ events, state: game.getState() });
  assert.equal(events.listenerCount('torque:warningStarted'), baselineWarnListeners + 2);
  game.start({ startLoop: false });

  // Warning event directly triggers immediate reevaluation on active objective
  input.handleKeyDown('Space', false);
  game.step(0.6); // 60 instability -> warningStarted
  assert.equal(puzzle.isObjectiveCompleted('warn-obj'), true);

  // Spike #1 -> recovery completes unconfiguredPuzzle and rec-obj without failing limit=2
  game.step(0.5); // spike #1
  assert.equal(torque.getSpikeCount(), 1);
  assert.equal(puzzle.isFailed(), false);
  game.step(0.35); // recovers from spike #1
  unconfiguredPuzzle.update(0.35, { state: { isRunning: () => true }, events });
  assert.equal(puzzle.isObjectiveCompleted('rec-obj'), true);
  assert.equal(unconfiguredPuzzle.isCompleted(), true);

  // Release Space, then charge into spike #2 -> triggers torqueSpikeLimit === 2 once
  input.handleKeyUp('Space');
  game.step(0.05);
  input.handleKeyDown('Space', false);
  game.step(1.0);
  unconfiguredPuzzle.update(1.0, { state: { isRunning: () => true }, events });
  assert.equal(torque.getSpikeCount(), 2);
  assert.equal(puzzle.isFailed(), true);
  assert.equal(failedEvents, 1);
  assert.equal(lastFail.reason, customReason);
  assert.equal(unconfiguredPuzzle.isFailed(), false);

  // Duplicate spike events do not emit duplicate failure
  events.emit('torque:spikeTriggered', { spikeCount: 2 });
  assert.equal(failedEvents, 1);

  // Full restart restores objectives & failure status cleanly
  game.restart();
  assert.equal(puzzle.isFailed(), false);
  assert.equal(puzzle.isObjectiveCompleted('warn-obj'), false);
  assert.equal(puzzle.isObjectiveCompleted('rec-obj'), false);
  assert.equal(torque.getSpikeCount(), 0);

  unconfiguredPuzzle.destroy();
  game.destroy();
  assert.equal(events.listenerCount('torque:warningStarted'), baselineWarnListeners);
  assert.equal(events.listenerCount('torque:recovered'), 0);
  assert.equal(events.listenerCount('torque:reset'), 0);
});

test('bootstrapGame keeps DEFAULT_DEMO_PUZZLE intact, disables torque by default, and preserves torque -> puzzle ordering', () => {
  const noop = () => {};
  const fakeCtx = new Proxy(
    {
      globalAlpha: 1,
      globalCompositeOperation: 'source-over',
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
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
  const fakeCanvas = {
    width: 960,
    height: 540,
    dataset: {},
    style: {},
    addEventListener: noop,
    removeEventListener: noop,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 960, height: 540 }),
    getContext: (type) => (type === '2d' ? fakeCtx : null)
  };
  const fakeDoc = {
    getElementById: (id) => (id === GAME_CONFIG.canvasId ? fakeCanvas : null)
  };
  const fakeWin = {
    devicePixelRatio: 1,
    addEventListener: noop,
    removeEventListener: noop
  };

  const prevRaf = globalThis.requestAnimationFrame;
  const prevCancelRaf = globalThis.cancelAnimationFrame;
  globalThis.requestAnimationFrame = () => 1;
  globalThis.cancelAnimationFrame = noop;

  try {
    const instance = bootstrapGame({ doc: fakeDoc, win: fakeWin });
    assert.equal(instance.torque.isEnabled(), false);
    assert.equal(instance.puzzle.getSnapshot().id, DEFAULT_DEMO_PUZZLE.id);
    assert.equal(instance.puzzle.isFailed(), false);

    const order = instance.getSystemOrder();
    assert.ok(order.indexOf('torque') < order.indexOf('puzzle'));

    // Torque disabled chamber remains completely unaffected even on spurious torque events.
    instance.events.emit('torque:spikeTriggered', { spikeCount: 5 });
    assert.equal(instance.puzzle.isFailed(), false);

    instance.destroy();
    assert.equal(instance.events.listenerCount('torque:spikeTriggered'), 0);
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
});
