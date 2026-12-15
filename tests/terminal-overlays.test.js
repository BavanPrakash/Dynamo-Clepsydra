import test from 'node:test';
import assert from 'node:assert/strict';

import {
  GAME_CONFIG,
  GAME_MODES,
  createCamera,
  createEventBus,
  createGame,
  createInputController
} from '../src/core/index.js';
import { createPlayer } from '../src/entities/index.js';
import {
  OBJECTIVE_STATUS,
  createCameraFollowSystem,
  createEnergyManager,
  createFlywheelSystem,
  createGateSystem,
  createInteractionSystem,
  createMovementSystem,
  createPuzzleSystem,
  createSiphonSystem,
  createWaterVesselSystem
} from '../src/systems/index.js';
import {
  PALETTE,
  TERMINAL_BUTTON_IDS,
  createCanvasRenderer,
  createFailureOverlayLayer,
  createFlywheelHudLayer,
  createObjectiveHudLayer,
  createPauseMenuController,
  createPauseOverlayLayer,
  createTerminalOverlayController,
  createVictoryOverlayLayer,
  getTerminalOverlayLayout,
  hitTestTerminalOverlayButton
} from '../src/ui/index.js';
import {
  DEFAULT_CHAMBER_INTERACTABLES,
  DEFAULT_DEMO_GATES,
  DEFAULT_DEMO_PUZZLE,
  DEFAULT_DEMO_SIPHONS,
  DEFAULT_DEMO_VESSELS,
  createChamberResetHandler
} from '../src/main.js';

function createMockCanvas(width = 960, height = 540) {
  const texts = [];
  const ops = [];
  const strokeColors = [];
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
      strokeColors.push(ctx.strokeStyle);
    },
    measureText: (str) => ({ width: str.length * 6.4 }),
    fillText(text, x, y) {
      texts.push({ text, x, y, fillStyle: ctx.fillStyle });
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
    ctx,
    texts,
    ops,
    strokeColors
  };
}

function createTerminalHarness({ puzzle = DEFAULT_DEMO_PUZZLE } = {}) {
  const { canvas, ctx, texts, ops, strokeColors } = createMockCanvas();
  const events = createEventBus();
  const input = createInputController(GAME_CONFIG.inputBindings);
  const camera = createCamera({
    viewportWidth: GAME_CONFIG.canvasWidth,
    viewportHeight: GAME_CONFIG.canvasHeight
  });
  const player = createPlayer(GAME_CONFIG.player);
  const movement = createMovementSystem({ player });
  const interaction = createInteractionSystem({
    player,
    interactables: DEFAULT_CHAMBER_INTERACTABLES,
    config: GAME_CONFIG.interaction
  });
  const flywheel = createFlywheelSystem({ config: GAME_CONFIG.flywheel, events });
  const energyManager = createEnergyManager({ flywheel, config: GAME_CONFIG.energy, events });
  const waterVessels = createWaterVesselSystem({ vessels: DEFAULT_DEMO_VESSELS, events });
  const siphonSystem = createSiphonSystem({
    waterVessels,
    siphons: DEFAULT_DEMO_SIPHONS,
    config: GAME_CONFIG.siphon,
    events
  });
  const gateSystem = createGateSystem({
    siphons: siphonSystem,
    interaction,
    camera,
    player,
    gates: DEFAULT_DEMO_GATES,
    config: GAME_CONFIG.gate,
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
    config: GAME_CONFIG.puzzle,
    events
  });
  const cameraSystem = createCameraFollowSystem({ camera, target: player });
  const pauseMenu = createPauseMenuController({ config: GAME_CONFIG });
  const terminalOverlay = createTerminalOverlayController({ config: GAME_CONFIG });

  const renderer = createCanvasRenderer(canvas, {
    config: GAME_CONFIG,
    camera,
    includeDefaultBackdrop: false
  });
  renderer.registerLayer('ui', createFlywheelHudLayer(), { id: 'ui-flywheel-hud', order: 10 });
  renderer.registerLayer('ui', createObjectiveHudLayer(), { id: 'ui-objective-hud', order: 15 });
  renderer.registerLayer('ui', createVictoryOverlayLayer(), { id: 'ui-victory-overlay', order: 40 });
  renderer.registerLayer('ui', createFailureOverlayLayer(), { id: 'ui-failure-overlay', order: 45 });
  renderer.registerLayer('ui', createPauseOverlayLayer(), { id: 'ui-pause-overlay', order: 50 });

  const onRestart = createChamberResetHandler({
    movement,
    cameraSystem,
    waterVessels,
    siphons: siphonSystem,
    gates: gateSystem,
    flywheel,
    energyManager,
    interaction,
    puzzle: puzzleSystem,
    extraSystems: [pauseMenu, terminalOverlay]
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
      puzzleSystem,
      cameraSystem
    ],
    renderer,
    onRestart,
    onPausedInput: pauseMenu.handlePausedInput,
    onTerminalInput: terminalOverlay.handleTerminalInput
  });

  game.init();
  game.start({ startLoop: false });

  return {
    game,
    events,
    input,
    camera,
    player,
    flywheel,
    waterVessels,
    siphonSystem,
    gateSystem,
    puzzleSystem,
    renderer,
    ctx,
    texts,
    ops,
    strokeColors
  };
}

test('Victory and Failure overlays are hidden during active gameplay, appear immediately on completion/failure, and never show simultaneously', () => {
  const { game, input, player, waterVessels, puzzleSystem, texts } = createTerminalHarness({
    puzzle: {
      id: 'victory-or-fail-puzzle',
      name: 'Turbine Calibration',
      objectives: [
        {
          id: 'charge',
          title: 'Charge Coil',
          conditions: [{ type: 'flywheelEnergy', minEnergy: 20 }]
        }
      ],
      failureConditions: [
        {
          type: 'custom',
          reason: 'Auxiliary basin overflow threshold exceeded.',
          predicate: ({ systems }) => systems.waterVessels.get('demo-vessel-aux').getLevel() >= 90
        }
      ]
    }
  });

  // Active gameplay: neither terminal overlay is rendered.
  texts.length = 0;
  game.render(0);
  assert.equal(texts.some((t) => t.text === 'CHAMBER STABILIZED'), false);
  assert.equal(texts.some((t) => t.text === 'CHAMBER FAILURE'), false);
  assert.equal(texts.some((t) => t.text === 'RESTART CHAMBER'), false);

  // Trigger completion via Space charge -> Victory overlay renders immediately without advancing alpha timers; Failure & Pause remain hidden.
  input.handleKeyDown('Space', false);
  game.step(1.0); // 20 energy -> completes 'charge'
  input.handleKeyUp('Space');
  assert.equal(puzzleSystem.isCompleted(), true);
  assert.equal(puzzleSystem.isFailed(), false);

  texts.length = 0;
  game.render(0);
  assert.ok(texts.some((t) => t.text === 'CHAMBER STABILIZED'));
  assert.ok(texts.some((t) => t.text === 'RESTART CHAMBER'));
  assert.ok(texts.some((t) => t.text === 'Turbine Calibration Complete'));
  assert.equal(texts.some((t) => t.text === 'CHAMBER FAILURE'), false);
  assert.equal(texts.some((t) => t.text === 'PAUSED'), false);

  // Attempting to pause or move player while victory is active must be blocked cleanly.
  assert.equal(game.pause(), false);
  const posAtVictory = player.getPosition();
  input.handleKeyDown('Escape', false);
  input.handleKeyDown('KeyW', false);
  game.step(0.5);
  assert.equal(game.getState().mode, GAME_MODES.RUNNING);
  assert.deepEqual(player.getPosition(), posAtVictory);
  input.handleKeyUp('Escape');
  input.handleKeyUp('KeyW');

  // Restart via KeyR, then trigger failure -> Failure overlay displays exact reason; Victory remains hidden.
  input.handleKeyDown('KeyR', false);
  game.step(0.016);
  input.handleKeyUp('KeyR');
  assert.equal(puzzleSystem.isCompleted(), false);

  waterVessels.setLevel('demo-vessel-aux', 95);
  game.step(0.016);
  assert.equal(puzzleSystem.isFailed(), true);
  assert.equal(puzzleSystem.isCompleted(), false);

  texts.length = 0;
  game.render(0);
  assert.ok(texts.some((t) => t.text === 'CHAMBER FAILURE'));
  assert.ok(texts.some((t) => t.text === 'Auxiliary basin overflow threshold exceeded.'));
  assert.ok(texts.some((t) => t.text === 'RESTART CHAMBER'));
  assert.equal(texts.some((t) => t.text === 'CHAMBER STABILIZED'), false);
  assert.equal(texts.some((t) => t.text === 'PAUSED'), false);

  // Even if state were artificially forced to both completed and failed, overlays remain mutually exclusive.
  const layoutVerifyTexts = [];
  const drawVictory = createVictoryOverlayLayer();
  const drawFailure = createFailureOverlayLayer();
  const dummyState = {
    systems: {
      puzzle: { hasPuzzle: true, completed: true, failed: true, failureReason: 'overload' }
    }
  };
  const { ctx } = createMockCanvas();
  const spyCtx = {
    ...ctx,
    fillText(text, x, y) {
      layoutVerifyTexts.push({ text, x, y });
    }
  };
  drawVictory({ ctx: spyCtx, state: dummyState, palette: PALETTE, config: GAME_CONFIG });
  drawFailure({ ctx: spyCtx, state: dummyState, palette: PALETTE, config: GAME_CONFIG });
  assert.equal(layoutVerifyTexts.some((t) => t.text === 'CHAMBER STABILIZED'), false);
  assert.equal(layoutVerifyTexts.some((t) => t.text === 'CHAMBER FAILURE'), true);

  game.destroy();
});

test('FailureOverlay uses fallback message when reason is missing and truncates excessively long reasons cleanly', () => {
  const { ctx, texts } = createMockCanvas();
  const drawFailure = createFailureOverlayLayer();
  const layout = getTerminalOverlayLayout(960, 540);

  // Missing failureReason falls back cleanly.
  drawFailure({
    ctx,
    palette: PALETTE,
    config: GAME_CONFIG,
    state: {
      systems: {
        puzzle: {
          hasPuzzle: true,
          completed: false,
          failed: true,
          failureReason: null
        }
      }
    }
  });
  assert.ok(texts.some((t) => t.text === 'Chamber synchronization failed.'));

  // Long failureReason truncates with ellipsis to fit panel width.
  texts.length = 0;
  const longReason =
    'Catastrophic hydroelectric turbine coil resonance overload across all auxiliary overflow conduits in sector nine';
  drawFailure({
    ctx,
    palette: PALETTE,
    config: GAME_CONFIG,
    state: {
      systems: {
        puzzle: {
          hasPuzzle: true,
          completed: false,
          failed: true,
          failureReason: longReason
        }
      }
    }
  });
  const reasonEntry = texts.find((t) => t.y === layout.messageY);
  assert.ok(reasonEntry);
  assert.ok(reasonEntry.text.endsWith('...'));
  assert.ok(reasonEntry.text.length * 6.4 <= layout.maxTextWidth);
});

test('Terminal RESTART CHAMBER button supports camera-independent hit-testing, hover visual state, blocks world clicks, and avoids listener leaks', () => {
  const {
    game,
    events,
    input,
    camera,
    player,
    flywheel,
    siphonSystem,
    gateSystem,
    puzzleSystem,
    texts,
    strokeColors
  } = createTerminalHarness({
    puzzle: {
      id: 'restart-button-test',
      objectives: [
        {
          id: 'step-1',
          title: 'Charge',
          conditions: [{ type: 'flywheelEnergy', minEnergy: 20 }]
        }
      ]
    }
  });

  const layout = getTerminalOverlayLayout(960, 540);
  const restartBtn = layout.buttons[0];
  const bx = restartBtn.x + restartBtn.width * 0.5;
  const by = restartBtn.y + restartBtn.height * 0.5;

  // Screen-space hit-testing stays unaffected by camera pan.
  camera.setBounds(null);
  camera.setPosition(1400, -500);
  assert.equal(hitTestTerminalOverlayButton(bx, by, GAME_CONFIG), TERMINAL_BUTTON_IDS.RESTART);
  assert.equal(hitTestTerminalOverlayButton(25, 25, GAME_CONFIG), null);

  // Reset camera to default world framing and place a gate directly underneath button center.
  camera.setBounds(GAME_CONFIG.cameraFollow.worldBounds);
  camera.setPosition(480, 270);
  siphonSystem.register({
    id: 'test-siphon-under-terminal',
    sourceId: 'demo-vessel-west',
    destinationId: 'demo-vessel-aux',
    flowRate: 5,
    enabled: false
  });
  gateSystem.register({
    id: 'test-gate-under-terminal',
    x: bx,
    y: by,
    siphonId: 'test-siphon-under-terminal',
    open: false,
    enabled: true
  });

  const baselineResetListeners = events.listenerCount('puzzle:reset');
  const baselineGateListeners = events.listenerCount('gate:opened');

  // Complete puzzle and verify hover feedback on RESTART CHAMBER button.
  player.setPosition(bx, by);
  input.handleKeyDown('Space', false);
  game.step(1.0); // 20 energy -> completed
  input.handleKeyUp('Space');
  assert.equal(puzzleSystem.isCompleted(), true);

  input.handlePointerMove(bx, by, true);
  game.step(0.016);
  assert.equal(game.getState().systems.terminalOverlay.hoveredButtonId, TERMINAL_BUTTON_IDS.RESTART);

  texts.length = 0;
  strokeColors.length = 0;
  game.render(0);
  const btnLabel = texts.find((t) => t.text === 'RESTART CHAMBER');
  assert.equal(btnLabel.fillStyle, '#f4fcff');
  assert.ok(strokeColors.includes(PALETTE.water.cyanGlow));

  // Click outside button while terminal -> neither gate toggles nor puzzle resets.
  input.handlePointerDown(0, 40, 40, true);
  game.step(0.016);
  input.handlePointerUp(0, 40, 40, true);
  assert.equal(puzzleSystem.isCompleted(), true);
  assert.equal(gateSystem.get('test-gate-under-terminal').isOpen(), false);

  // Click RESTART CHAMBER button directly over the gate -> resets chamber without triggering gate click.
  input.handlePointerDown(0, bx, by, true);
  game.step(0.016);
  input.handlePointerUp(0, bx, by, true);

  assert.equal(puzzleSystem.isCompleted(), false);
  assert.equal(puzzleSystem.getObjective('step-1').status, OBJECTIVE_STATUS.ACTIVE);
  assert.equal(flywheel.getEnergy(), GAME_CONFIG.flywheel.initialEnergy);
  assert.equal(gateSystem.get('test-gate-under-terminal').isOpen(), false);
  assert.deepEqual(player.getPosition(), {
    x: GAME_CONFIG.player.spawnX,
    y: GAME_CONFIG.player.spawnY
  });

  // Repeat completion + restart cycle and confirm zero listener accumulation.
  for (let i = 0; i < 3; i += 1) {
    input.handleKeyDown('Space', false);
    game.step(1.0);
    input.handleKeyUp('Space');
    assert.equal(puzzleSystem.isCompleted(), true);

    input.handlePointerDown(0, bx, by, true);
    game.step(0.016);
    input.handlePointerUp(0, bx, by, true);
    assert.equal(puzzleSystem.isCompleted(), false);
  }

  assert.equal(events.listenerCount('puzzle:reset'), baselineResetListeners);
  assert.equal(events.listenerCount('gate:opened'), baselineGateListeners);

  game.destroy();

  // Verify fresh re-initialization after teardown also creates identical listener counts.
  const second = createTerminalHarness();
  assert.equal(second.events.listenerCount('puzzle:reset'), baselineResetListeners);
  assert.equal(second.events.listenerCount('gate:opened'), baselineGateListeners);
  second.game.destroy();
});
