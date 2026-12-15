import test from 'node:test';
import assert from 'node:assert/strict';

import {
  GAME_CONFIG,
  SHADOW_CONFIG,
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
  createShadowSystem,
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

function createShadowHarness({
  playerX = GAME_CONFIG.player.spawnX,
  playerY = GAME_CONFIG.player.spawnY,
  playerSpeed = 200,
  shadowConfig = SHADOW_CONFIG,
  includeFullChamber = false,
  obstacles = includeFullChamber ? GAME_CONFIG.world.obstacles : []
} = {}) {
  const events = createEventBus();
  const input = createInputController(GAME_CONFIG.inputBindings);
  const camera = createCamera({
    viewportWidth: GAME_CONFIG.canvasWidth,
    viewportHeight: GAME_CONFIG.canvasHeight
  });
  const player = createPlayer({
    x: playerX,
    y: playerY,
    speed: playerSpeed
  });
  const movement = createMovementSystem({
    player,
    obstacles,
    bounds: GAME_CONFIG.world.bounds
  });
  const flywheel = createFlywheelSystem({ config: GAME_CONFIG.flywheel, events });
  const energyManager = createEnergyManager({ flywheel, config: GAME_CONFIG.energy, events });
  const shadowSystem = createShadowSystem({
    player,
    worldBounds: GAME_CONFIG.world.bounds,
    config: shadowConfig,
    events
  });
  const cameraSystem = createCameraFollowSystem({ camera, target: player });

  const extra = {};
  const systems = [movement, flywheel, energyManager];

  if (includeFullChamber) {
    const interaction = createInteractionSystem({
      player,
      interactables: DEFAULT_CHAMBER_INTERACTABLES,
      config: GAME_CONFIG.interaction
    });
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
    Object.assign(extra, { interaction, waterVessels, siphonSystem, gateSystem, puzzleSystem });
    systems.splice(1, 0, gateSystem, interaction);
    systems.push(waterVessels, siphonSystem, shadowSystem, puzzleSystem, cameraSystem);
  } else {
    systems.push(shadowSystem, cameraSystem);
  }

  const onRestart = createChamberResetHandler({
    movement,
    cameraSystem,
    flywheel,
    energyManager,
    shadow: shadowSystem,
    waterVessels: extra.waterVessels,
    siphons: extra.siphonSystem,
    gates: extra.gateSystem,
    interaction: extra.interaction,
    puzzle: extra.puzzleSystem
  });

  const game = createGame({
    config: GAME_CONFIG,
    events,
    input,
    systems,
    onRestart
  });

  game.init();
  game.start({ startLoop: false });

  return {
    game,
    events,
    input,
    camera,
    player,
    movement,
    flywheel,
    energyManager,
    shadowSystem,
    ...extra
  };
}

test('ShadowSystem initializes safely, records post-movement history, and freezes snapshots', () => {
  const { game, input, player, shadowSystem } = createShadowHarness();

  const initialSnap = shadowSystem.getSnapshot();
  assert.equal(Object.isFrozen(initialSnap), true);
  assert.equal(initialSnap.enabled, true);
  assert.equal(initialSnap.active, false);
  assert.equal(initialSnap.caught, false);
  assert.equal(initialSnap.proximity, 0);
  assert.equal(initialSnap.historyLength, 0);
  assert.deepEqual(game.getState().systems.shadow.shadowPosition, {
    x: GAME_CONFIG.player.spawnX,
    y: GAME_CONFIG.player.spawnY
  });

  // Step right for 0.5s -> movement updates player first, then shadowSystem records post-movement position.
  input.handleKeyDown('KeyD', false);
  game.step(0.5); // 480 + 100 = 580
  const postPos = player.getPosition();
  assert.equal(postPos.x, 580);

  const history = shadowSystem.getShadow().getHistory();
  assert.equal(history.length, 1);
  assert.equal(history[0].x, postPos.x);
  assert.equal(history[0].y, postPos.y);
  assert.equal(history[0].t, 0.5);

  game.destroy();
});

test('Shadow remains inactive at spawn and never activates while charging the flywheel without departing', () => {
  const { game, events, input, flywheel, shadowSystem } = createShadowHarness();

  let activatedCount = 0;
  let caughtCount = 0;
  events.on('shadow:activated', () => {
    activatedCount += 1;
  });
  events.on('shadow:caught', () => {
    caughtCount += 1;
  });

  // Idle at spawn for 4s (> 3s delay).
  for (let i = 0; i < 8; i += 1) {
    game.step(0.5);
  }
  assert.equal(shadowSystem.getSnapshot().active, false);
  assert.equal(shadowSystem.getSnapshot().hasDeparted, false);

  // Charge flywheel at spawn for 5s to 100% -> still must NOT activate or catch.
  input.handleKeyDown('Space', false);
  for (let i = 0; i < 10; i += 1) {
    game.step(0.5);
  }
  input.handleKeyUp('Space');
  assert.equal(flywheel.getEnergy(), 100);
  assert.equal(shadowSystem.getSnapshot().active, false);
  assert.equal(shadowSystem.getSnapshot().caught, false);
  assert.equal(activatedCount, 0);
  assert.equal(caughtCount, 0);

  game.destroy();
});

test('Departure safeguard requires both departure distance and 3s history, then replays delayed path accurately', () => {
  const { game, events, input, player, shadowSystem } = createShadowHarness({
    playerX: 480,
    playerY: 405,
    playerSpeed: 100
  });

  const activatedEvents = [];
  events.on('shadow:activated', (e) => activatedEvents.push(e));

  // Move < 32px startupDepartureDistance (15px in 0.15s) -> still hasDeparted = false.
  input.handleKeyDown('KeyD', false);
  game.step(0.15); // x = 495, dist = 15 < 32
  input.handleKeyUp('KeyD');
  assert.equal(shadowSystem.getSnapshot().hasDeparted, false);

  // Move past departure threshold (495 -> 535, dist = 55 >= 32) at t = 0.55 -> hasDeparted = true,
  // but history still < 3s delay, so Shadow remains inactive.
  input.handleKeyDown('KeyD', false);
  game.step(0.4); // x = 535, t = 0.55
  input.handleKeyUp('KeyD');
  assert.equal(shadowSystem.getSnapshot().hasDeparted, true);
  assert.equal(shadowSystem.getSnapshot().active, false);

  // Wait / continue until t = 3.0 -> targetTime = 0 < firstSample.t (0.15) -> still inactive until t >= 3.15.
  game.step(2.45); // t = 3.0
  assert.equal(shadowSystem.getSnapshot().active, false);

  // Advance to t = 3.15 -> targetTime = 0.15 -> activates and replays x = 495!
  game.step(0.15); // t = 3.15
  assert.equal(shadowSystem.getSnapshot().active, true);
  assert.equal(activatedEvents.length, 1);
  assert.equal(shadowSystem.getSnapshot().shadowPosition.x, 495);

  // Advance to t = 3.55 -> targetTime = 0.55 -> replays x = 535 without changing player position.
  game.step(0.4); // t = 3.55
  assert.equal(shadowSystem.getSnapshot().shadowPosition.x, 535);
  assert.equal(player.getPosition().x, 535);

  game.destroy();
});

test('World-space distance, proximity warning transitions, camera-pan immunity, and single-emit catch detection work consistently', () => {
  const { game, events, input, camera, player, shadowSystem } = createShadowHarness({
    playerX: 480,
    playerY: 405,
    playerSpeed: 100
  });

  const warningStart = [];
  const warningEnd = [];
  const proximityChanges = [];
  const caughtEvents = [];
  events.on('shadow:warningStarted', (e) => warningStart.push(e));
  events.on('shadow:warningEnded', (e) => warningEnd.push(e));
  events.on('shadow:proximityChanged', (e) => proximityChanges.push(e));
  events.on('shadow:caught', (e) => caughtEvents.push(e));

  // Walk far right out to x = 680 over 2.0s (4 steps of 0.5s: 530, 580, 630, 680).
  input.handleKeyDown('KeyD', false);
  for (let i = 0; i < 4; i += 1) {
    game.step(0.5);
  }
  input.handleKeyUp('KeyD');
  assert.equal(player.getPosition().x, 680);

  // Step to t = 3.5 -> Shadow activates at t=0.5 position (x = 530), player is at 680 -> distance = 150 > warningRadius (112).
  game.step(1.5); // t = 3.5 -> targetTime = 0.5 -> shadow at x = 530
  assert.equal(shadowSystem.getSnapshot().active, true);
  assert.equal(shadowSystem.getSnapshot().shadowPosition.x, 530);
  assert.equal(shadowSystem.getSnapshot().distance, 150);
  assert.equal(shadowSystem.getSnapshot().proximity, 0);
  assert.equal(warningStart.length, 0);

  // Verify Camera2D panning never affects world-space distance/proximity.
  camera.setBounds(null);
  camera.setPosition(2000, -1000);
  assert.equal(shadowSystem.getSnapshot().distance, 150);
  assert.equal(shadowSystem.getSnapshot().proximity, 0);

  // Move player closer while standing Shadow moves to 580 (t = 4.0 -> target = 1.0 -> shadow x = 580).
  // Distance = 680 - 580 = 100 (< 112 warningRadius, > 20 catchRadius):
  // proximity = (112 - 100) / (112 - 20) = 12 / 92.
  game.step(0.5); // t = 4.0 -> shadow at x = 580
  assert.equal(shadowSystem.getSnapshot().shadowPosition.x, 580);
  assert.equal(shadowSystem.getSnapshot().distance, 100);
  assert.ok(Math.abs(shadowSystem.getSnapshot().proximity - 12 / 92) < 1e-9);
  assert.equal(warningStart.length, 1);
  assert.equal(shadowSystem.getSnapshot().warningActive, true);

  // Walk player away right to x = 750 -> shadow is at x = 630 (t = 4.5, target = 1.5), dist = 120 > 112 -> proximity returns to 0!
  input.handleKeyDown('KeyD', false);
  game.step(0.5); // t = 4.5 -> player moved +50 to 730? speed=100 * 0.5 = 730 -> dist = 730 - 630 = 100, step +0.2s more to reach 750:
  input.handleKeyUp('KeyD');
  player.setPosition(800, 405);
  game.step(0.5); // t = 5.0 -> shadow at x = 680, player at 800 -> dist = 120 > 112 -> proximity returns to 0.
  assert.equal(shadowSystem.getSnapshot().proximity, 0);
  assert.equal(warningEnd.length, 1);

  // Move player to catch threshold: shadow will reach 800 at t = 8.0, or position player within catchRadius (20).
  const proxCountAtEnd = proximityChanges.length;
  player.setPosition(695, 405); // shadow moving toward 680..730; step 0.5s (t = 5.5 -> target 2.5 -> shadow stays at 680)
  game.step(0.5);
  assert.equal(shadowSystem.getSnapshot().caught, true);
  assert.equal(caughtEvents.length, 1);

  // Subsequent updates while caught must NOT re-emit catch or continue proximity transitions.
  player.setPosition(880, 405);
  const proxAfterCatch = proximityChanges.length;
  game.step(0.5);
  game.step(0.5);
  assert.equal(shadowSystem.getSnapshot().caught, true);
  assert.equal(caughtEvents.length, 1);
  assert.equal(proximityChanges.length, proxAfterCatch);
  assert.ok(proxAfterCatch >= proxCountAtEnd);

  game.destroy();
});

test('Disabled and paused Shadow systems do not advance, record history, or emit events', () => {
  const { game, events, input, shadowSystem } = createShadowHarness({
    playerSpeed: 200
  });

  let anyShadowEvents = 0;
  for (const name of ['shadow:activated', 'shadow:warningStarted', 'shadow:proximityChanged', 'shadow:caught']) {
    events.on(name, () => {
      anyShadowEvents += 1;
    });
  }

  // Move player while disabled -> no history or simTime increments.
  assert.equal(shadowSystem.setEnabled(false), true);
  assert.equal(shadowSystem.setEnabled(false), false);
  input.handleKeyDown('KeyD', false);
  game.step(1.0);
  assert.equal(shadowSystem.getSnapshot().simulationTime, 0);
  assert.equal(shadowSystem.getSnapshot().historyLength, 0);
  assert.equal(anyShadowEvents, 0);

  // Re-enable and run for 1s, then pause and verify simulationTime & history stay frozen across paused steps.
  assert.equal(shadowSystem.setEnabled(true), true);
  game.step(1.0);
  input.handleKeyUp('KeyD');
  const timeBeforePause = shadowSystem.getSnapshot().simulationTime;
  const lenBeforePause = shadowSystem.getSnapshot().historyLength;

  game.pause();
  input.handleKeyDown('KeyD', false);
  game.step(2.0);
  assert.equal(shadowSystem.getSnapshot().simulationTime, timeBeforePause);
  assert.equal(shadowSystem.getSnapshot().historyLength, lenBeforePause);

  game.destroy();
});

test('Chamber restart resets Shadow after player spawn return and avoids listener leaks across repeated restarts', () => {
  const {
    game,
    events,
    input,
    player,
    shadowSystem
  } = createShadowHarness({
    includeFullChamber: true,
    playerSpeed: 200
  });

  const baselineResetListeners = events.listenerCount('shadow:reset');
  const baselineCaughtListeners = events.listenerCount('shadow:caught');

  // Move up away from spawn against turbine-core obstacle to activate Shadow & trigger caught.
  input.handleKeyDown('KeyW', false);
  game.step(0.5); // Clamped cleanly by turbine-core obstacle at y = 326
  input.handleKeyUp('KeyW');
  assert.deepEqual(player.getPosition(), { x: 480, y: 326 });
  game.step(3.5); // simTime = 4.0 -> Shadow activates and catches stationary player at (480, 326)!
  assert.equal(shadowSystem.getSnapshot().active, true);
  assert.equal(shadowSystem.getSnapshot().caught, true);

  // Trigger chamber restart via KeyR -> player returns to spawn first, then Shadow resets cleanly.
  for (let i = 0; i < 3; i += 1) {
    input.handleKeyDown('KeyR', false);
    game.step(0.016);
    input.handleKeyUp('KeyR');

    const snap = shadowSystem.getSnapshot();
    assert.deepEqual(player.getPosition(), {
      x: GAME_CONFIG.player.spawnX,
      y: GAME_CONFIG.player.spawnY
    });
    assert.deepEqual(snap.shadowPosition, {
      x: GAME_CONFIG.player.spawnX,
      y: GAME_CONFIG.player.spawnY
    });
    assert.equal(snap.active, false);
    assert.equal(snap.caught, false);
    assert.equal(snap.proximity, 0);
    assert.equal(snap.hasDeparted, false);
    assert.equal(snap.maxDistanceFromSpawn, 0);
    assert.equal(snap.simulationTime, 0);
    assert.equal(snap.historyLength, 0);
  }

  assert.equal(events.listenerCount('shadow:reset'), baselineResetListeners);
  assert.equal(events.listenerCount('shadow:caught'), baselineCaughtListeners);

  game.destroy();
});

test('Variable delta-time stepping produces deterministic delayed replay positions', () => {
  function runPathWithStepSize(stepSize) {
    const h = createShadowHarness({ playerX: 200, playerY: 200, playerSpeed: 100 });
    h.input.handleKeyDown('KeyD', false);
    const steps1 = Math.round(1.0 / stepSize);
    for (let i = 0; i < steps1; i += 1) {
      h.game.step(stepSize);
    }
    h.input.handleKeyUp('KeyD');

    h.input.handleKeyDown('KeyS', false);
    const steps2 = Math.round(1.0 / stepSize);
    for (let i = 0; i < steps2; i += 1) {
      h.game.step(stepSize);
    }
    h.input.handleKeyUp('KeyS');

    // Advance idle to reach t = 4.5s -> replays targetTime = 1.5s (0.5s down KeyS leg -> x=300, y=250).
    const stepsIdle = Math.round(2.5 / stepSize);
    for (let i = 0; i < stepsIdle; i += 1) {
      h.game.step(stepSize);
    }
    const pos = h.shadowSystem.getSnapshot().shadowPosition;
    h.game.destroy();
    return pos;
  }

  const coarse = runPathWithStepSize(0.5);
  const fine = runPathWithStepSize(0.1);
  assert.ok(Math.abs(coarse.x - 300) < 1e-6);
  assert.ok(Math.abs(coarse.y - 250) < 1e-6);
  assert.ok(Math.abs(fine.x - 300) < 1e-6);
  assert.ok(Math.abs(fine.y - 250) < 1e-6);
});

test('shadowSystem.setWorldBounds validates, defensively copies, clamps replay, and persists across reset', () => {
  const { game, events, input, player, movement, shadowSystem } = createShadowHarness({
    playerX: 480,
    playerY: 405,
    playerSpeed: 220
  });

  // 1. Default bounds match GAME_CONFIG.world.bounds
  assert.deepEqual(shadowSystem.getWorldBounds(), GAME_CONFIG.world.bounds);

  // 2. Reject invalid bounds consistently
  assert.throws(() => shadowSystem.setWorldBounds([]), TypeError);
  assert.throws(() => shadowSystem.setWorldBounds('bad'), TypeError);
  assert.throws(
    () => shadowSystem.setWorldBounds({ minX: Number.NaN, minY: 0, maxX: 500, maxY: 500 }),
    TypeError
  );
  assert.throws(
    () => shadowSystem.setWorldBounds({ minX: 100, minY: 0, maxX: 100, maxY: 500 }),
    RangeError
  );
  assert.throws(
    () => shadowSystem.setWorldBounds({ minX: 0, minY: 300, maxX: 500, maxY: 200 }),
    RangeError
  );

  // 3. Defensive copying on input and frozen copy returned on getter
  const incomingBounds = { minX: 100, minY: 100, maxX: 700, maxY: 500 };
  const applied = shadowSystem.setWorldBounds(incomingBounds);
  incomingBounds.maxX = 9999; // Mutating caller object must not leak inward
  assert.deepEqual(applied, { minX: 100, minY: 100, maxX: 700, maxY: 500 });

  const fetched = shadowSystem.getWorldBounds();
  assert.deepEqual(fetched, { minX: 100, minY: 100, maxX: 700, maxY: 500 });
  assert.equal(Object.isFrozen(fetched), true);
  assert.throws(() => {
    fetched.minX = -999;
  }, TypeError);
  assert.notEqual(fetched, applied);

  // 4. Subsequent shadow updates clamp to newly shrunk world bounds (700 - halfWidth 12 = 688)
  movement.setWorldGeometry({ bounds: { minX: 0, minY: 0, maxX: 1200, maxY: 800 } });
  player.setPosition(850, 405);
  game.step(0.5); // Departs spawn (480,405) -> (850,405) recorded inside history
  game.step(3.0); // Exceeds 3s delay -> shadow activates on (850, 405), clamped to maxX - 12 = 688
  assert.equal(shadowSystem.getSnapshot().active, true);
  assert.equal(shadowSystem.getSnapshot().shadowPosition.x, 688);

  // 5. Reconfiguring to tighter bounds clamps live active shadow immediately; null disables clamping
  shadowSystem.setWorldBounds({ minX: 100, minY: 100, maxX: 600, maxY: 500 });
  assert.equal(shadowSystem.getSnapshot().shadowPosition.x, 588);

  shadowSystem.setWorldBounds(null);
  assert.equal(shadowSystem.getWorldBounds(), null);
  game.step(0.5);
  assert.equal(shadowSystem.getSnapshot().shadowPosition.x, 850);

  // 6. Reset preserves latest configured bounds while resetting history & state cleanly
  shadowSystem.setWorldBounds({ minX: 200, minY: 120, maxX: 760, maxY: 480 });
  const resetListenersBefore = events.listenerCount('shadow:reset');
  shadowSystem.reset();
  assert.deepEqual(shadowSystem.getWorldBounds(), { minX: 200, minY: 120, maxX: 760, maxY: 480 });
  assert.equal(shadowSystem.getSnapshot().active, false);
  assert.equal(shadowSystem.getSnapshot().historyLength, 0);
  assert.equal(shadowSystem.getSnapshot().simulationTime, 0);

  // Repeated reconfigurations & resets preserve listener stability
  for (let i = 0; i < 3; i += 1) {
    shadowSystem.setWorldBounds({ minX: 100 + i * 10, minY: 100, maxX: 700, maxY: 500 });
    shadowSystem.reset();
  }
  assert.equal(events.listenerCount('shadow:reset'), resetListenersBefore);
  assert.deepEqual(shadowSystem.getWorldBounds(), { minX: 120, minY: 100, maxX: 700, maxY: 500 });

  game.destroy();
});
