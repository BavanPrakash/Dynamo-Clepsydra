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
  PAUSE_BUTTON_IDS,
  PAUSE_CONTROL_HINTS,
  createCanvasRenderer,
  createFlywheelHudLayer,
  createObjectiveHudLayer,
  createPauseMenuController,
  createPauseOverlayLayer,
  getPauseOverlayLayout,
  hitTestPauseOverlayButton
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
    measureText: (str) => ({ width: str.length * 6.5 }),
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
    texts,
    ops,
    strokeColors
  };
}

function createPauseOverlayHarness() {
  const { canvas, texts, ops, strokeColors } = createMockCanvas();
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
    puzzle: DEFAULT_DEMO_PUZZLE,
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

  const renderer = createCanvasRenderer(canvas, {
    config: GAME_CONFIG,
    camera,
    includeDefaultBackdrop: false
  });
  renderer.registerLayer('ui', createFlywheelHudLayer(), { id: 'ui-flywheel-hud', order: 10 });
  renderer.registerLayer('ui', createObjectiveHudLayer(), { id: 'ui-objective-hud', order: 15 });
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
    extraSystems: [pauseMenu]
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
    onPausedInput: pauseMenu.handlePausedInput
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
    siphonSystem,
    gateSystem,
    puzzleSystem,
    texts,
    ops,
    strokeColors
  };
}

test('PauseOverlayLayer omits while RUNNING, renders immediately on first PAUSED frame, and displays required menu contents', () => {
  const { game, texts, ops } = createPauseOverlayHarness();

  // While RUNNING, pause overlay headings/buttons do not render.
  texts.length = 0;
  game.render(0);
  assert.equal(texts.some((t) => t.text === 'PAUSED'), false);
  assert.equal(texts.some((t) => t.text === 'RESUME'), false);
  assert.equal(texts.some((t) => t.text === 'RESTART CHAMBER'), false);

  // Immediately on first paused frame via game.pause(), overlay renders with zero animation delay.
  texts.length = 0;
  ops.length = 0;
  assert.equal(game.pause(), true);
  assert.equal(game.getState().mode, GAME_MODES.PAUSED);

  assert.ok(texts.some((t) => t.text === 'PAUSED'));
  assert.ok(texts.some((t) => t.text === 'RESUME'));
  assert.ok(texts.some((t) => t.text === 'RESTART CHAMBER'));
  assert.ok(texts.some((t) => t.text === 'CONTROLS'));
  for (const hint of PAUSE_CONTROL_HINTS) {
    assert.ok(texts.some((t) => t.text === hint.keys), `Missing control key "${hint.keys}"`);
    assert.ok(texts.some((t) => t.text === hint.action), `Missing control action "${hint.action}"`);
  }
  // Underlying HUD remains visible underneath dimmed overlay.
  assert.ok(texts.some((t) => t.text === 'FLYWHEEL COIL'));
  assert.ok(texts.some((t) => t.text === 'OBJECTIVES'));

  game.destroy();
});

test('PauseOverlay hit-testing uses screen coordinates independent of camera pan and updates hover feedback', () => {
  const { game, input, camera, texts, strokeColors } = createPauseOverlayHarness();
  const layout = getPauseOverlayLayout(960, 540);
  const resumeBtn = layout.buttons.find((b) => b.id === PAUSE_BUTTON_IDS.RESUME);
  const restartBtn = layout.buttons.find((b) => b.id === PAUSE_BUTTON_IDS.RESTART);

  const rx = resumeBtn.x + resumeBtn.width * 0.5;
  const ry = resumeBtn.y + resumeBtn.height * 0.5;
  const tx = restartBtn.x + restartBtn.width * 0.5;
  const ty = restartBtn.y + restartBtn.height * 0.5;

  // Hit-testing remains purely screen-space regardless of camera world shift.
  camera.setBounds(null);
  camera.setPosition(1200, -400);
  assert.equal(hitTestPauseOverlayButton(rx, ry, GAME_CONFIG), PAUSE_BUTTON_IDS.RESUME);
  assert.equal(hitTestPauseOverlayButton(tx, ty, GAME_CONFIG), PAUSE_BUTTON_IDS.RESTART);
  assert.equal(hitTestPauseOverlayButton(10, 10, GAME_CONFIG), null);

  game.pause();
  assert.equal(game.getState().systems.pauseMenu.hoveredButtonId, null);

  // Move pointer onto RESTART button -> hover state & visual highlight update cleanly.
  input.handlePointerMove(tx, ty, true);
  game.step(0.016);
  assert.equal(game.getState().systems.pauseMenu.hoveredButtonId, PAUSE_BUTTON_IDS.RESTART);

  texts.length = 0;
  strokeColors.length = 0;
  game.render(0);
  const restartText = texts.find((t) => t.text === 'RESTART CHAMBER');
  assert.equal(restartText.fillStyle, '#e6fcff');
  assert.ok(strokeColors.includes('#2ce6ff'));

  // Clicking outside buttons keeps game paused.
  input.handlePointerDown(0, 20, 20, true);
  game.step(0.016);
  input.handlePointerUp(0, 20, 20, true);
  assert.equal(game.getState().mode, GAME_MODES.PAUSED);

  game.destroy();
});

test('Resume and Restart buttons execute existing APIs, block world-space click bleed-through, and preserve listener counts', () => {
  const { game, events, input, player, flywheel, siphonSystem, gateSystem, puzzleSystem } =
    createPauseOverlayHarness();
  const layout = getPauseOverlayLayout(960, 540);
  const resumeBtn = layout.buttons.find((b) => b.id === PAUSE_BUTTON_IDS.RESUME);
  const restartBtn = layout.buttons.find((b) => b.id === PAUSE_BUTTON_IDS.RESTART);

  // Position player in range of demo-gate-upper (480, 140), which also sits inside the centered RESUME button Y/X neighborhood or test exact click over gate!
  // Move camera slightly or align gate point directly under RESUME center (480, 188) by putting player in range (480, 180) and aligning button coordinates.
  player.setPosition(480, 170);
  // Charge flywheel to verify Resume preserves energy while Restart resets it.
  input.handleKeyDown('Space', false);
  game.step(1.5); // 30 energy -> charge-flywheel completed
  input.handleKeyUp('Space');
  assert.equal(flywheel.getEnergy(), 30);
  assert.equal(puzzleSystem.isObjectiveCompleted('charge-flywheel'), true);
  assert.equal(gateSystem.get('demo-gate-upper').isOpen(), false);

  const baselineGateListeners = events.listenerCount('gate:opened');
  const baselinePuzzleListeners = events.listenerCount('puzzle:reset');

  // Repeated Escape pause/resume cycles do not accumulate EventBus listeners.
  for (let i = 0; i < 4; i += 1) {
    input.handleKeyDown('Escape', false);
    game.step(0.016);
    assert.equal(game.getState().mode, GAME_MODES.PAUSED);
    input.handleKeyUp('Escape');

    input.handleKeyDown('Escape', false);
    game.step(0.016);
    assert.equal(game.getState().mode, GAME_MODES.RUNNING);
    input.handleKeyUp('Escape');
  }
  assert.equal(events.listenerCount('gate:opened'), baselineGateListeners);
  assert.equal(events.listenerCount('puzzle:reset'), baselinePuzzleListeners);

  // Pause and click RESUME button -> transitions to RUNNING, preserves state, and never triggers world gate clicks.
  input.handleKeyDown('KeyP', false);
  game.step(0.016);
  input.handleKeyUp('KeyP');
  assert.equal(game.getState().mode, GAME_MODES.PAUSED);

  const rx = resumeBtn.x + resumeBtn.width * 0.5;
  const ry = resumeBtn.y + resumeBtn.height * 0.5;
  input.handlePointerDown(0, rx, ry, true);
  game.step(0.016);
  game.step(0.016);
  input.handlePointerUp(0, rx, ry, true);

  assert.equal(game.getState().mode, GAME_MODES.RUNNING);
  assert.equal(flywheel.getEnergy(), 30);
  assert.equal(gateSystem.get('demo-gate-upper').isOpen(), false);
  assert.deepEqual(player.getPosition(), { x: 480, y: 170 });

  // Verify world click bleed-through is also prevented when gate world/screen position coincides directly with button center.
  siphonSystem.register({
    id: 'test-siphon-under-button',
    sourceId: 'demo-vessel-west',
    destinationId: 'demo-vessel-aux',
    flowRate: 5,
    enabled: false
  });
  gateSystem.register({
    id: 'test-gate-under-button',
    x: rx,
    y: ry,
    siphonId: 'test-siphon-under-button',
    open: false,
    enabled: true
  });
  player.setPosition(rx, ry);
  game.step(0.016);

  game.pause();
  input.handlePointerDown(0, rx, ry, true);
  game.step(0.016);
  assert.equal(game.getState().mode, GAME_MODES.RUNNING);
  assert.equal(gateSystem.get('test-gate-under-button').isOpen(), false);
  input.handlePointerUp(0, rx, ry, true);

  // Pause and click RESTART CHAMBER button -> executes restart API cleanly to RUNNING with restored defaults.
  game.pause();
  const tx = restartBtn.x + restartBtn.width * 0.5;
  const ty = restartBtn.y + restartBtn.height * 0.5;
  input.handlePointerDown(0, tx, ty, true);
  game.step(0.016);
  input.handlePointerUp(0, tx, ty, true);

  assert.equal(game.getState().mode, GAME_MODES.RUNNING);
  assert.equal(flywheel.getEnergy(), GAME_CONFIG.flywheel.initialEnergy);
  assert.equal(puzzleSystem.isObjectiveCompleted('charge-flywheel'), false);
  assert.deepEqual(player.getPosition(), {
    x: GAME_CONFIG.player.spawnX,
    y: GAME_CONFIG.player.spawnY
  });

  // Keyboard shortcuts continue working after button usage.
  input.handleKeyDown('KeyP', false);
  game.step(0.016);
  assert.equal(game.getState().mode, GAME_MODES.PAUSED);
  input.handleKeyUp('KeyP');
  input.handleKeyDown('KeyR', false);
  game.step(0.016);
  assert.equal(game.getState().mode, GAME_MODES.RUNNING);

  game.destroy();
});
