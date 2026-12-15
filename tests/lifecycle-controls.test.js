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
  DEFAULT_CHAMBER_INTERACTABLES,
  DEFAULT_DEMO_GATES,
  DEFAULT_DEMO_PUZZLE,
  DEFAULT_DEMO_SIPHONS,
  DEFAULT_DEMO_VESSELS,
  createChamberResetHandler
} from '../src/main.js';

function createChamberLifecycleHarness({ startLoop = false } = {}) {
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
  const flywheel = createFlywheelSystem({
    config: GAME_CONFIG.flywheel,
    events
  });
  const energyManager = createEnergyManager({
    flywheel,
    config: GAME_CONFIG.energy,
    events
  });
  const waterVessels = createWaterVesselSystem({
    vessels: DEFAULT_DEMO_VESSELS,
    events
  });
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

  const scheduled = [];
  const scheduler = {
    requestFrame(cb) {
      scheduled.push(cb);
      return scheduled.length;
    },
    cancelFrame() {}
  };

  const onRestart = createChamberResetHandler({
    movement,
    cameraSystem,
    waterVessels,
    siphons: siphonSystem,
    gates: gateSystem,
    flywheel,
    energyManager,
    interaction,
    puzzle: puzzleSystem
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
    scheduler,
    onRestart
  });

  game.init();
  game.start({ startLoop });

  return {
    game,
    events,
    input,
    camera,
    player,
    movement,
    interaction,
    flywheel,
    energyManager,
    waterVessels,
    siphonSystem,
    gateSystem,
    puzzleSystem,
    scheduled
  };
}

test('Escape and P keys pause a running chamber, halt simulation updates, ignore key repeat, and resume cleanly', () => {
  const { game, input, player, flywheel } = createChamberLifecycleHarness();

  // Advance gameplay before pausing: move player up and charge flywheel.
  input.handleKeyDown('KeyW', false);
  input.handleKeyDown('Space', false);
  game.step(0.5);
  const posBeforePause = player.getPosition();
  const energyBeforePause = flywheel.getEnergy();
  assert.ok(posBeforePause.y < GAME_CONFIG.player.spawnY);
  assert.equal(energyBeforePause, 10);

  // Pressing Escape pauses immediately and skips update on that step.
  input.handleKeyDown('Escape', false);
  game.step(0.5);
  assert.equal(game.getState().mode, GAME_MODES.PAUSED);
  assert.deepEqual(player.getPosition(), posBeforePause);
  assert.equal(flywheel.getEnergy(), energyBeforePause);

  // Repeated keydown while held does not unpause accidentally; held Space does not charge while paused.
  input.handleKeyDown('Escape', true);
  input.handleKeyDown('Space', false);
  game.step(1.0);
  assert.equal(game.getState().mode, GAME_MODES.PAUSED);
  assert.deepEqual(player.getPosition(), posBeforePause);
  assert.equal(flywheel.getEnergy(), energyBeforePause);
  input.handleKeyUp('Escape');
  input.handleKeyUp('Space');

  // Pressing Escape again resumes gameplay cleanly from preserved state.
  input.handleKeyDown('Escape', false);
  game.step(0.016);
  assert.equal(game.getState().mode, GAME_MODES.RUNNING);
  assert.equal(flywheel.getEnergy(), energyBeforePause);
  input.handleKeyUp('Escape');

  // Pressing KeyP pauses and pressing KeyP resumes.
  input.handleKeyDown('KeyP', false);
  game.step(0.016);
  assert.equal(game.getState().mode, GAME_MODES.PAUSED);
  input.handleKeyDown('KeyP', true);
  game.step(0.5);
  assert.equal(game.getState().mode, GAME_MODES.PAUSED);
  assert.deepEqual(player.getPosition(), posBeforePause);
  input.handleKeyUp('KeyP');

  input.handleKeyDown('KeyP', false);
  game.step(0.016);
  assert.equal(game.getState().mode, GAME_MODES.RUNNING);
  input.handleKeyUp('KeyP');

  // Simulation continues updating normally after resume.
  input.handleKeyDown('Space', false);
  game.step(0.5);
  assert.equal(flywheel.getEnergy(), energyBeforePause + 10);

  game.destroy();
});

test('R key restarts the chamber from both RUNNING and PAUSED states, restoring all systems consistently', () => {
  const {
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
    puzzleSystem,
    scheduled
  } = createChamberLifecycleHarness({ startLoop: true });

  const trackedEvents = [
    'siphon:reset',
    'gate:reset',
    'flywheel:reset',
    'vessel:levelChanged',
    'energy:consumed',
    'interaction:completed',
    'puzzle:reset'
  ];
  const baselineCounts = Object.fromEntries(
    trackedEvents.map((name) => [name, events.listenerCount(name)])
  );

  let restartEvents = 0;
  events.on('game:restarted', () => {
    restartEvents += 1;
  });

  // Progress through chamber state: charge flywheel, consume partial energy, open upper gate, move & interact with turbine.
  input.handleKeyDown('Space', false);
  game.step(2.0); // energy = 40 -> charge-flywheel completed
  input.handleKeyUp('Space');
  assert.equal(puzzleSystem.isObjectiveCompleted('charge-flywheel'), true);
  energyManager.consume(10, { source: 'test' });
  assert.equal(flywheel.getEnergy(), 30);
  assert.equal(energyManager.getSnapshot().lastConsumption.consumedAmount, 10);

  player.setPosition(480, 170);
  game.step(0.05);
  input.handleKeyDown('KeyE', false);
  game.step(0.05);
  input.handleKeyUp('KeyE');
  assert.equal(gateSystem.get('demo-gate-upper').isOpen(), true);
  assert.equal(siphonSystem.get('demo-siphon-east-west').isEnabled(), true);

  // Let water flow and trigger turbine feedback near spawn/turbine before completing puzzle.
  game.step(1.0);
  assert.ok(waterVessels.get('demo-vessel-west').getLevel() > 35);
  assert.ok(waterVessels.get('demo-vessel-east').getLevel() < 65);

  player.setPosition(480, 326);
  game.step(0.05);
  assert.equal(interaction.getActiveTarget()?.id, 'chamber-turbine-core');
  input.handleKeyDown('KeyE', false);
  game.step(0.016);
  input.handleKeyUp('KeyE');
  assert.ok(interaction.getState().feedback.timer > 0);
  assert.equal(interaction.getState().feedback.message, 'Turbine Idle');

  // Pause first via KeyP, then press KeyR while PAUSED -> must restart AND return to RUNNING.
  input.handleKeyDown('KeyP', false);
  game.step(0.016);
  assert.equal(game.getState().mode, GAME_MODES.PAUSED);
  input.handleKeyUp('KeyP');

  input.handleKeyDown('KeyR', false);
  game.step(0.5);
  input.handleKeyUp('KeyR');

  assert.equal(game.getState().mode, GAME_MODES.RUNNING);
  assert.equal(game.isLoopRunning(), true);
  assert.equal(restartEvents, 1);

  // Verify every subsystem restored cleanly to configured initial state.
  assert.deepEqual(player.getPosition(), {
    x: GAME_CONFIG.player.spawnX,
    y: GAME_CONFIG.player.spawnY
  });
  assert.deepEqual(player.getVelocity(), { vx: 0, vy: 0 });
  assert.equal(flywheel.getEnergy(), GAME_CONFIG.flywheel.initialEnergy);
  assert.equal(flywheel.getSnapshot().charging, false);
  assert.equal(energyManager.getAvailableEnergy(), GAME_CONFIG.flywheel.initialEnergy);
  assert.equal(energyManager.getSnapshot().lastConsumption, null);

  assert.equal(waterVessels.get('demo-vessel-west').getLevel(), 35);
  assert.equal(waterVessels.get('demo-vessel-east').getLevel(), 65);
  assert.equal(waterVessels.get('demo-vessel-aux').getLevel(), 20);
  assert.equal(gateSystem.get('demo-gate-upper').isOpen(), false);
  assert.equal(siphonSystem.get('demo-siphon-east-west').isEnabled(), false);
  assert.equal(interaction.get('gate:demo-gate-upper').getSnapshot().prompt, 'Open Gate');

  assert.equal(interaction.getActiveTarget(), null);
  assert.equal(interaction.getState().feedback.timer, 0);
  assert.equal(interaction.getState().feedback.message, '');

  assert.equal(puzzleSystem.isCompleted(), false);
  assert.equal(puzzleSystem.getObjective('charge-flywheel').status, OBJECTIVE_STATUS.ACTIVE);
  assert.equal(puzzleSystem.getObjective('equalize-upper-basin').status, OBJECTIVE_STATUS.LOCKED);
  assert.equal(puzzleSystem.getObjective('inspect-turbine').status, OBJECTIVE_STATUS.LOCKED);

  // Pressing R while RUNNING (and repeating R multiple times) keeps loop alive and does not leak EventBus listeners.
  input.handleKeyDown('Space', false);
  game.step(1.0); // energy = 20
  assert.equal(flywheel.getEnergy(), 20);

  for (let i = 0; i < 3; i += 1) {
    input.handleKeyDown('KeyR', false);
    game.step(0.016);
    input.handleKeyUp('KeyR');
  }
  assert.equal(flywheel.getEnergy(), 0);
  assert.equal(game.getState().mode, GAME_MODES.RUNNING);
  assert.ok(scheduled.length > 0);
  for (const name of trackedEvents) {
    assert.equal(
      events.listenerCount(name),
      baselineCounts[name],
      `Event listener leak detected on "${name}" after repeated restarts`
    );
  }

  // Subsequent simulation step works normally after restart.
  input.handleKeyDown('Space', false);
  game.step(0.5);
  assert.equal(flywheel.getEnergy(), 10);

  // Simultaneous KeyR + Escape leaves the restarted chamber RUNNING rather than PAUSED.
  input.handleKeyDown('Escape', false);
  input.handleKeyDown('KeyR', false);
  game.step(0.016);
  assert.equal(game.getState().mode, GAME_MODES.RUNNING);

  game.destroy();
});
