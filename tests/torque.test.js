import test from 'node:test';
import assert from 'node:assert/strict';

import {
  GAME_CONFIG,
  TORQUE_CONFIG,
  FLYWHEEL_CONFIG,
  SHADOW_CONFIG,
  createEventBus,
  createInputController,
  createGame
} from '../src/core/index.js';
import { createPlayer } from '../src/entities/index.js';
import {
  TORQUE_STATES,
  createFlywheelSystem,
  createEnergyManager,
  createMovementSystem,
  createShadowSystem,
  createTorqueSystem
} from '../src/systems/index.js';
import { bootstrapGame, createChamberResetHandler } from '../src/main.js';

function createTorqueHarness({
  torqueConfig = {},
  flywheelOptions = {},
  initialEnergy = 0,
  camera = null
} = {}) {
  const events = createEventBus();
  const input = createInputController();
  const flywheel = createFlywheelSystem({
    events,
    initialEnergy,
    ...flywheelOptions
  });
  const energyManager = createEnergyManager({ flywheel, events });
  const torque = createTorqueSystem({
    flywheel,
    energyManager,
    camera,
    events,
    config: {
      ...TORQUE_CONFIG,
      enabled: true,
      ...torqueConfig
    }
  });

  const game = createGame({
    config: GAME_CONFIG,
    input,
    events,
    systems: [flywheel, energyManager, torque]
  });
  game.init();
  game.start({ startLoop: false });

  return { events, state: game.getState(), input, flywheel, energyManager, torque, game };
}

test('TORQUE_CONFIG exposes frozen provisional defaults and attaches to GAME_CONFIG.torque', () => {
  assert.equal(Object.isFrozen(TORQUE_CONFIG), true);
  assert.equal(GAME_CONFIG.torque, TORQUE_CONFIG);
  assert.equal(TORQUE_CONFIG.enabled, false);
  assert.equal(TORQUE_CONFIG.minInstability, 0);
  assert.equal(TORQUE_CONFIG.maxInstability, 100);
  assert.equal(TORQUE_CONFIG.warningThreshold, 65);
  assert.equal(TORQUE_CONFIG.criticalThreshold, 100);
  assert.equal(TORQUE_CONFIG.baseAccumulationRate, 28);
  assert.equal(TORQUE_CONFIG.highEnergyMultiplier, 1.35);
  assert.equal(TORQUE_CONFIG.highEnergyThreshold, 0.75);
  assert.equal(TORQUE_CONFIG.decayRatePerSecond, 18);
  assert.equal(TORQUE_CONFIG.spikeEnergyDrain, 15);
  assert.equal(TORQUE_CONFIG.disruptionDurationSeconds, 0.35);
  assert.equal(TORQUE_CONFIG.cooldownDurationSeconds, 1.5);
  assert.equal(TORQUE_CONFIG.postSpikeInstability, 20);
  assert.equal(TORQUE_CONFIG.epicenterX, 480);
  assert.equal(TORQUE_CONFIG.epicenterY, 270);
  assert.equal(TORQUE_CONFIG.recoilDistance, 56);
  assert.equal(TORQUE_CONFIG.recoilDurationSeconds, 0.25);
});

test('createTorqueSystem validates configuration bounds and numeric types', () => {
  assert.throws(
    () => createTorqueSystem({ config: { ...TORQUE_CONFIG, baseAccumulationRate: -1 } }),
    RangeError
  );
  assert.throws(
    () => createTorqueSystem({ config: { ...TORQUE_CONFIG, warningThreshold: 120 } }),
    RangeError
  );
  assert.throws(
    () => createTorqueSystem({ config: { ...TORQUE_CONFIG, criticalThreshold: 0 } }),
    RangeError
  );
  assert.throws(
    () => createTorqueSystem({ config: { ...TORQUE_CONFIG, maxInstability: 0 } }),
    RangeError
  );
  assert.throws(
    () => createTorqueSystem({ config: { ...TORQUE_CONFIG, disruptionDurationSeconds: -0.5 } }),
    RangeError
  );
  assert.throws(
    () => createTorqueSystem({ config: { ...TORQUE_CONFIG, highEnergyThreshold: 1.5 } }),
    RangeError
  );
  assert.throws(
    () => createTorqueSystem({ config: { ...TORQUE_CONFIG, postSpikeInstability: 100 } }),
    RangeError
  );
  assert.throws(
    () => createTorqueSystem({ config: { ...TORQUE_CONFIG, decayRatePerSecond: Number.NaN } }),
    TypeError
  );
  assert.throws(
    () => createTorqueSystem({ config: { ...TORQUE_CONFIG, recoilDistance: -10 } }),
    RangeError
  );
  assert.throws(
    () => createTorqueSystem({ config: { ...TORQUE_CONFIG, recoilDurationSeconds: -0.1 } }),
    RangeError
  );
  assert.throws(
    () => createTorqueSystem({ config: { ...TORQUE_CONFIG, epicenterX: Number.NaN } }),
    TypeError
  );
  assert.throws(
    () => createTorqueSystem({ config: { ...TORQUE_CONFIG, epicenterY: Number.POSITIVE_INFINITY } }),
    TypeError
  );
});

test('torque system defaults to disabled in TORQUE_CONFIG and accumulates nothing while disabled', () => {
  const { input, torque, game, events, state } = createTorqueHarness({
    torqueConfig: TORQUE_CONFIG
  });
  const fired = [];
  events.on('torque:warningStarted', (p) => fired.push(p));
  events.on('torque:spikeTriggered', (p) => fired.push(p));

  input.handleKeyDown('Space', false);
  // Step 2s while disabled (energy reaches 40%, still charging cleanly)
  for (let i = 0; i < 4; i += 1) {
    game.step(0.5);
  }

  assert.equal(torque.isEnabled(), false);
  assert.equal(torque.getInstability(), 0);
  assert.equal(torque.getSpikeCount(), 0);
  assert.equal(state.systems.torque.enabled, false);
  assert.equal(fired.length, 0);

  // Enabling mid-charge begins accumulating instability immediately
  torque.setEnabled(true);
  game.step(1.0);
  assert.ok(torque.getInstability() > 0);
  const frozenAt = torque.getInstability();

  // Disabling stops accumulation cleanly
  torque.setEnabled(false);
  game.step(1.0);
  assert.equal(torque.getInstability(), frozenAt);
  assert.equal(torque.getSnapshot().enabled, false);

  game.destroy();
});

test('instability accumulates at base rate while charging and applies high-energy multiplier at >= 75% progress', () => {
  const harnessA = createTorqueHarness({
    initialEnergy: 0,
    torqueConfig: { warningThreshold: 90, criticalThreshold: 100 }
  });
  harnessA.input.handleKeyDown('Space', false);
  harnessA.game.step(1.0);
  assert.ok(Math.abs(harnessA.torque.getInstability() - 28) < 1e-9);

  harnessA.input.handleKeyUp('Space');
  harnessA.game.step(1.0);
  assert.ok(Math.abs(harnessA.torque.getInstability() - 10) < 1e-9);
  harnessA.game.step(2.0);
  assert.equal(harnessA.torque.getInstability(), 0);
  harnessA.game.destroy();

  // Start at 80% energy and step 0.5s (80 -> 90, still actively charging >= 75% threshold)
  const harnessB = createTorqueHarness({
    initialEnergy: 80,
    torqueConfig: { warningThreshold: 90, criticalThreshold: 100 }
  });
  harnessB.input.handleKeyDown('Space', false);
  harnessB.game.step(0.5);
  const expectedHighRateDelta = 28 * 1.35 * 0.5; // 18.9
  assert.ok(Math.abs(harnessB.torque.getInstability() - expectedHighRateDelta) < 1e-9);
  harnessB.game.destroy();
});

test('torque:warningStarted and torque:warningEnded emit once per threshold crossing', () => {
  const { events, input, game, torque } = createTorqueHarness({
    torqueConfig: { warningThreshold: 65, criticalThreshold: 100 }
  });
  const warningStarts = [];
  const warningEnds = [];
  events.on('torque:warningStarted', (p) => warningStarts.push(p));
  events.on('torque:warningEnded', (p) => warningEnds.push(p));

  input.handleKeyDown('Space', false);
  game.step(2.0); // 56 (< 65)
  assert.equal(warningStarts.length, 0);
  assert.equal(torque.getSnapshot().state, TORQUE_STATES.NORMAL);

  game.step(0.5); // 70 (>= 65)
  assert.equal(warningStarts.length, 1);
  assert.equal(torque.getSnapshot().state, TORQUE_STATES.WARNING);

  game.step(0.5); // 84
  assert.equal(warningStarts.length, 1);
  assert.equal(warningEnds.length, 0);

  input.handleKeyUp('Space');
  game.step(1.5); // 84 - 27 = 57 (< 65)
  assert.equal(warningEnds.length, 1);
  assert.equal(torque.getSnapshot().state, TORQUE_STATES.NORMAL);

  game.step(1.0);
  assert.equal(warningEnds.length, 1);

  game.destroy();
});

test('critical spike interrupts flywheel, drains bounded energy, shakes camera, and transitions disrupted -> cooldown -> recovered', () => {
  const shakeCalls = [];
  const mockCamera = {
    triggerShake(intensity, duration) {
      shakeCalls.push({ intensity, duration });
    }
  };
  const { events, input, game, flywheel, torque } = createTorqueHarness({
    initialEnergy: 0,
    camera: mockCamera
  });

  const spikes = [];
  const warningEnds = [];
  const recovered = [];
  events.on('torque:spikeTriggered', (p) => spikes.push(p));
  events.on('torque:warningEnded', (p) => warningEnds.push(p));
  events.on('torque:recovered', (p) => recovered.push(p));

  input.handleKeyDown('Space', false);
  // 3.5s at 28/sec = 98 instability (< 100), energy = 70% (< 100%, still charging)
  game.step(3.5);
  assert.equal(spikes.length, 0);
  const energyBeforeSpikeStep = flywheel.getEnergy();
  assert.equal(energyBeforeSpikeStep, 70);

  // Next 0.25s adds 5 energy -> 75, and pushes instability >= 100 -> SPIKE!
  game.step(0.25);
  assert.equal(spikes.length, 1);
  assert.equal(spikes[0].drainedEnergy, TORQUE_CONFIG.spikeEnergyDrain);
  assert.equal(torque.getSpikeCount(), 1);
  assert.equal(shakeCalls.length, 1);
  assert.equal(shakeCalls[0].intensity, TORQUE_CONFIG.cameraShakeIntensity);
  assert.equal(shakeCalls[0].duration, TORQUE_CONFIG.cameraShakeDuration);

  const disruptedSnap = torque.getSnapshot();
  assert.equal(disruptedSnap.state, TORQUE_STATES.DISRUPTED);
  assert.equal(disruptedSnap.chargingLocked, true);
  assert.equal(disruptedSnap.releasePending, true);
  assert.equal(flywheel.getSnapshot().charging, false);
  assert.equal(flywheel.isChargingLocked(), true);
  assert.equal(flywheel.getEnergy(), 75 - TORQUE_CONFIG.spikeEnergyDrain);

  // Advance past disruptionDurationSeconds (0.35s) into cooldown
  game.step(0.4);
  const cooldownSnap = torque.getSnapshot();
  assert.equal(cooldownSnap.state, TORQUE_STATES.COOLDOWN);
  assert.equal(cooldownSnap.instability, TORQUE_CONFIG.postSpikeInstability);
  assert.equal(warningEnds.length, 1);
  assert.equal(cooldownSnap.chargingLocked, true);

  // Advance through cooldown (1.5s total)
  game.step(1.5);
  assert.equal(recovered.length, 1);
  const afterCooldownSnap = torque.getSnapshot();
  assert.equal(afterCooldownSnap.state, TORQUE_STATES.NORMAL);
  // Space is STILL held continuously, so releasePending keeps flywheel locked!
  assert.equal(afterCooldownSnap.releasePending, true);
  assert.equal(afterCooldownSnap.chargingLocked, true);
  assert.equal(flywheel.getSnapshot().charging, false);

  // Releasing Space clears releasePending so player can recharge and trigger another spike
  input.handleKeyUp('Space');
  game.step(0.05);
  assert.equal(torque.getSnapshot().releasePending, false);
  assert.equal(torque.getSnapshot().chargingLocked, false);
  assert.equal(flywheel.isChargingLocked(), false);

  input.handleKeyDown('Space', false);
  game.step(0.2);
  assert.equal(flywheel.getSnapshot().charging, true);

  game.destroy();
});

test('energy drain on spike is safely bounded when flywheel energy is below spikeEnergyDrain or zero', () => {
  // Real flywheel with energy < spikeEnergyDrain (15)
  const harness = createTorqueHarness({
    initialEnergy: 5,
    flywheelOptions: { chargeRatePerSecond: 1 },
    torqueConfig: { baseAccumulationRate: 50, spikeEnergyDrain: 15 }
  });

  harness.input.handleKeyDown('Space', false);
  harness.game.step(1.0); // energy 6, instability 50
  harness.game.step(1.0); // energy 7 before spike -> bounded drain to exact 0
  assert.equal(harness.torque.getSpikeCount(), 1);
  assert.equal(harness.flywheel.getEnergy(), 0);
  harness.game.destroy();

  // Exact zero energy available when spike triggers
  const events = createEventBus();
  const input = createInputController();
  const realFlywheel = createFlywheelSystem({ events, initialEnergy: 0 });
  const energyManager = createEnergyManager({ flywheel: realFlywheel, events });
  const insufficientEvents = [];
  events.on('energy:insufficient', (p) => insufficientEvents.push(p));

  const mockZeroChargingFlywheel = {
    getSnapshot() {
      return Object.freeze({
        energy: 0,
        progress: 0,
        charging: true,
        holdingInput: true,
        action: FLYWHEEL_CONFIG.action
      });
    },
    getEnergy() {
      return 0;
    },
    stopCharging(ctx, reason) {
      return realFlywheel.stopCharging(ctx, reason);
    },
    setChargingLocked(locked, ctx) {
      return realFlywheel.setChargingLocked(locked, ctx);
    }
  };

  const zeroTorque = createTorqueSystem({
    flywheel: mockZeroChargingFlywheel,
    energyManager,
    events,
    config: { ...TORQUE_CONFIG, enabled: true, baseAccumulationRate: 100, spikeEnergyDrain: 15 }
  });

  const spikes = [];
  events.on('torque:spikeTriggered', (p) => spikes.push(p));
  const game = createGame({
    config: GAME_CONFIG,
    input,
    events,
    systems: [zeroTorque]
  });
  game.init();
  game.start({ startLoop: false });
  game.step(1.0);

  assert.equal(spikes.length, 1);
  assert.equal(spikes[0].drainedEnergy, 0);
  assert.equal(realFlywheel.getEnergy(), 0);
  assert.equal(insufficientEvents.length, 0);
  game.destroy();
});

test('variable dt steps produce consistent instability and cooldown timing', () => {
  const coarse = createTorqueHarness({
    initialEnergy: 0,
    torqueConfig: { warningThreshold: 90, criticalThreshold: 100 }
  });
  const fine = createTorqueHarness({
    initialEnergy: 0,
    torqueConfig: { warningThreshold: 90, criticalThreshold: 100 }
  });

  coarse.input.handleKeyDown('Space', false);
  fine.input.handleKeyDown('Space', false);

  coarse.game.step(1.5);
  for (let i = 0; i < 15; i += 1) {
    fine.game.step(0.1);
  }

  assert.ok(Math.abs(coarse.torque.getInstability() - fine.torque.getInstability()) < 1e-9);
  assert.equal(coarse.torque.getSnapshot().state, fine.torque.getSnapshot().state);

  coarse.game.destroy();
  fine.game.destroy();
});

test('paused game freezes torque accumulation, decay, and cooldown timers', () => {
  const { input, game, torque } = createTorqueHarness();
  input.handleKeyDown('Space', false);
  game.step(1.0);
  const frozen = torque.getInstability();
  assert.ok(frozen > 0);

  game.pause();
  game.step(2.0);
  assert.equal(torque.getInstability(), frozen);

  input.handleKeyUp('Space');
  game.step(2.0);
  assert.equal(torque.getInstability(), frozen);

  game.resume();
  game.step(0.5);
  assert.ok(torque.getInstability() < frozen);

  game.destroy();
});

test('snapshots are immutable and reset/destroy restore clean state and unsubscribe listeners', () => {
  const { events, input, game, flywheel, torque, state } = createTorqueHarness({
    torqueConfig: { baseAccumulationRate: 60 }
  });

  const resetEvents = [];
  events.on('torque:reset', (p) => resetEvents.push(p));

  const initialListeners = events.listenerCount('flywheel:reset');
  assert.ok(initialListeners >= 1);

  input.handleKeyDown('Space', false);
  game.step(2.0); // triggers spike -> disrupted
  assert.equal(torque.getSpikeCount(), 1);
  assert.equal(flywheel.isChargingLocked(), true);

  const snap = torque.getSnapshot();
  assert.equal(Object.isFrozen(snap), true);
  assert.throws(() => {
    snap.instability = 0;
  }, TypeError);

  flywheel.reset();
  torque.reset();

  assert.equal(resetEvents.length, 1);
  assert.equal(torque.getInstability(), 0);
  assert.equal(torque.getSpikeCount(), 0);
  assert.equal(torque.getSnapshot().state, TORQUE_STATES.NORMAL);
  assert.equal(torque.getSnapshot().chargingLocked, false);
  assert.equal(torque.getSnapshot().releasePending, false);
  assert.equal(flywheel.isChargingLocked(), false);
  assert.equal(state.systems.torque.instability, 0);

  torque.destroy();
  assert.equal(events.listenerCount('flywheel:reset'), initialListeners - 1);
});

function createRecoilHarness({
  playerX = GAME_CONFIG.player.spawnX,
  playerY = GAME_CONFIG.player.spawnY,
  playerSpeed = GAME_CONFIG.player.speed,
  obstacles = GAME_CONFIG.world.obstacles,
  bounds = GAME_CONFIG.world.bounds,
  torqueConfig = {},
  includeShadow = false,
  shadowConfig = SHADOW_CONFIG,
  initialEnergy = 0
} = {}) {
  const events = createEventBus();
  const input = createInputController(GAME_CONFIG.inputBindings);
  const player = createPlayer({
    x: playerX,
    y: playerY,
    speed: playerSpeed
  });
  const movement = createMovementSystem({
    player,
    obstacles,
    bounds
  });
  const flywheel = createFlywheelSystem({ events, initialEnergy });
  const energyManager = createEnergyManager({ flywheel, events });
  const torque = createTorqueSystem({
    flywheel,
    energyManager,
    player,
    obstacles,
    bounds,
    events,
    config: {
      ...TORQUE_CONFIG,
      enabled: true,
      ...torqueConfig
    }
  });
  const shadow = includeShadow
    ? createShadowSystem({
        player,
        worldBounds: bounds,
        config: shadowConfig,
        events
      })
    : null;

  const systems = [movement, flywheel, energyManager, torque];
  if (shadow) {
    systems.push(shadow);
  }

  const onRestart = createChamberResetHandler({
    movement,
    flywheel,
    energyManager,
    torque,
    shadow
  });

  const game = createGame({
    config: GAME_CONFIG,
    input,
    events,
    systems,
    onRestart
  });
  game.init();
  game.start({ startLoop: false });

  return {
    events,
    getState: () => game.getState(),
    input,
    player,
    movement,
    flywheel,
    energyManager,
    torque,
    shadow,
    game
  };
}

test('critical spike applies configured outward recoil, preserves speed/facing, and syncs authoritative state', () => {
  const { events, input, player, torque, getState, game } = createRecoilHarness({
    playerX: 480,
    playerY: 360,
    torqueConfig: {
      epicenterX: 480,
      epicenterY: 270,
      recoilDistance: 44,
      recoilDurationSeconds: 0.25,
      baseAccumulationRate: 100
    }
  });

  const order = [];
  const recoils = [];
  events.on('torque:spikeTriggered', () => order.push('spike'));
  events.on('torque:recoilApplied', (payload) => {
    order.push('recoil');
    recoils.push(payload);
  });

  const initialSpeed = player.getSpeed();
  const initialFacing = player.getFacing();

  input.handleKeyDown('Space', false);
  game.step(1.0); // reaches criticalThreshold -> spike + recoil

  assert.deepEqual(order, ['spike', 'recoil']);
  assert.equal(recoils.length, 1);
  assert.equal(recoils[0].spikeCount, 1);
  assert.equal(recoils[0].previousPosition.x, 480);
  assert.equal(recoils[0].previousPosition.y, 360);
  assert.equal(recoils[0].position.x, 480);
  assert.equal(recoils[0].position.y, 404);
  assert.ok(Math.abs(recoils[0].displacement.distance - 44) < 1e-9);

  // Player position and state slice match post-recoil position; speed & facing preserved
  assert.equal(player.getPosition().x, 480);
  assert.equal(player.getPosition().y, 404);
  assert.equal(getState().systems.player.x, 480);
  assert.equal(getState().systems.player.y, 404);
  assert.equal(player.getSpeed(), initialSpeed);
  assert.deepEqual(player.getFacing(), initialFacing);

  const snap = torque.getSnapshot();
  assert.equal(snap.recoilActive, true);
  assert.equal(snap.recoilCount, 1);
  assert.equal(snap.lastRecoilSpike, 1);
  assert.equal(Object.isFrozen(snap.lastRecoilDirection), true);
  assert.equal(Object.isFrozen(snap.lastRecoilDisplacement), true);

  // Recoil happens only once per spike; subsequent step ticks recoilActive cleanly
  game.step(0.15);
  assert.equal(player.getPosition().y, 404);
  assert.equal(recoils.length, 1);
  assert.equal(torque.getSnapshot().recoilActive, true);

  game.step(0.15);
  assert.equal(torque.getSnapshot().recoilActive, false);

  // Normal movement works immediately after recoil
  input.handleKeyUp('Space');
  input.handleKeyDown('KeyD', false);
  game.step(0.25);
  assert.ok(player.getPosition().x > 480);
  assert.equal(player.getSpeed(), initialSpeed);

  game.destroy();
});

test('recoil points diagonally away from epicenter, respects obstacles and world bounds, and survives player at epicenter', () => {
  // Diagonal vector (3-4-5 triangle): epicenter (480, 270), player (510, 310) -> dir (0.6, 0.8)
  const diag = createRecoilHarness({
    playerX: 510,
    playerY: 310,
    obstacles: [],
    torqueConfig: {
      epicenterX: 480,
      epicenterY: 270,
      recoilDistance: 50,
      baseAccumulationRate: 100
    }
  });
  diag.input.handleKeyDown('Space', false);
  diag.game.step(1.0);
  assert.ok(Math.abs(diag.player.getPosition().x - 540) < 1e-9);
  assert.ok(Math.abs(diag.player.getPosition().y - 350) < 1e-9);
  diag.game.destroy();

  // Solid obstacle blocking recoil path prevents tunneling
  const obstacleBlocked = createRecoilHarness({
    playerX: 580,
    playerY: 270,
    obstacles: [{ id: 'test-wall', x: 610, y: 240, width: 16, height: 60 }],
    torqueConfig: {
      epicenterX: 480,
      epicenterY: 270,
      recoilDistance: 56,
      baseAccumulationRate: 100
    }
  });
  obstacleBlocked.input.handleKeyDown('Space', false);
  obstacleBlocked.game.step(1.0);
  // Wall left = 610, player halfWidth = 12 -> stops cleanly at x = 598
  assert.equal(obstacleBlocked.player.getPosition().x, 598);
  assert.equal(obstacleBlocked.player.getPosition().y, 270);
  obstacleBlocked.game.destroy();

  // World boundary clamping
  const boundClamped = createRecoilHarness({
    playerX: 885,
    playerY: 270,
    obstacles: [],
    bounds: { minX: 56, minY: 44, maxX: 904, maxY: 496 },
    torqueConfig: {
      epicenterX: 480,
      epicenterY: 270,
      recoilDistance: 56,
      baseAccumulationRate: 100
    }
  });
  boundClamped.input.handleKeyDown('Space', false);
  boundClamped.game.step(1.0);
  // maxX = 904, player halfWidth = 12 -> max center x = 892
  assert.equal(boundClamped.player.getPosition().x, 892);
  assert.equal(boundClamped.getState().systems.player.x, 892);
  boundClamped.game.destroy();

  // Player at exact epicenter never yields NaN or Infinity
  const atCenter = createRecoilHarness({
    playerX: 480,
    playerY: 270,
    obstacles: [],
    torqueConfig: {
      epicenterX: 480,
      epicenterY: 270,
      recoilDistance: 56,
      baseAccumulationRate: 100
    }
  });
  atCenter.input.handleKeyDown('Space', false);
  atCenter.game.step(1.0);
  const centerPos = atCenter.player.getPosition();
  assert.ok(Number.isFinite(centerPos.x) && Number.isFinite(centerPos.y));
  assert.ok(Math.hypot(centerPos.x - 480, centerPos.y - 270) > 0);
  atCenter.game.destroy();
});

test('subsequent spikes apply additional recoils, pause freezes recoil state, restart clears it, and disabled torque causes no recoil', () => {
  // Subsequent spike + pause + restart (spawn at default GAME_CONFIG.player spawn, move near turbine)
  const { input, player, torque, flywheel, getState, game } = createRecoilHarness({
    obstacles: [],
    torqueConfig: {
      epicenterX: 480,
      epicenterY: 270,
      recoilDistance: 30,
      recoilDurationSeconds: 0.25,
      baseAccumulationRate: 100,
      disruptionDurationSeconds: 0.2,
      cooldownDurationSeconds: 0.3,
      postSpikeInstability: 20
    }
  });
  player.setPosition(480, 330);

  input.handleKeyDown('Space', false);
  game.step(1.0); // spike #1 -> recoil to y = 360
  assert.equal(torque.getSnapshot().recoilCount, 1);
  assert.equal(player.getPosition().y, 360);

  // Wait through disruption + cooldown, then release and press Space for spike #2
  game.step(0.6);
  input.handleKeyUp('Space');
  game.step(0.05);
  input.handleKeyDown('Space', false);
  game.step(1.0); // spike #2 -> recoil from 360 to 390
  assert.equal(torque.getSnapshot().recoilCount, 2);
  assert.equal(player.getPosition().y, 390);
  assert.equal(torque.getSnapshot().recoilActive, true);

  // Pause prevents cooldown/recoil countdown and prevents recoil trigger updates
  game.pause();
  const pausedRecoil = torque.getSnapshot().remainingRecoil;
  game.step(0.5);
  assert.equal(torque.getSnapshot().remainingRecoil, pausedRecoil);
  assert.equal(player.getPosition().y, 390);

  game.resume();
  // Restart restores spawn position and clears recoil state
  game.restart();
  assert.equal(player.getPosition().x, GAME_CONFIG.player.spawnX);
  assert.equal(player.getPosition().y, GAME_CONFIG.player.spawnY);
  assert.equal(getState().systems.player.y, GAME_CONFIG.player.spawnY);
  assert.equal(torque.getSnapshot().recoilCount, 0);
  assert.equal(torque.getSnapshot().recoilActive, false);
  assert.equal(torque.getSnapshot().lastRecoilSpike, 0);
  assert.equal(torque.getSnapshot().lastRecoilDirection, null);
  assert.equal(torque.getSnapshot().lastRecoilDisplacement, null);
  assert.equal(flywheel.isChargingLocked(), false);
  game.destroy();

  // Default disabled torque produces no recoil
  const disabled = createRecoilHarness({
    playerX: 480,
    playerY: 360,
    torqueConfig: TORQUE_CONFIG
  });
  disabled.input.handleKeyDown('Space', false);
  for (let i = 0; i < 4; i += 1) {
    disabled.game.step(0.5);
  }
  assert.equal(disabled.torque.isEnabled(), false);
  assert.equal(disabled.torque.getSnapshot().recoilCount, 0);
  assert.equal(disabled.player.getPosition().y, 360);
  disabled.game.destroy();
});

test('shadow records the post-recoil player position and bootstrapGame orders torque before shadow while staying disabled by default', () => {
  const { input, player, shadow, game } = createRecoilHarness({
    playerX: 480,
    playerY: 360,
    obstacles: [],
    includeShadow: true,
    shadowConfig: {
      ...SHADOW_CONFIG,
      delaySeconds: 1.0,
      startupDepartureDistance: 10
    },
    torqueConfig: {
      epicenterX: 480,
      epicenterY: 270,
      recoilDistance: 50,
      baseAccumulationRate: 100
    }
  });

  // Trigger spike + recoil on t = 0.5s
  input.handleKeyDown('Space', false);
  game.step(1.0);
  assert.equal(player.getPosition().y, 410);

  // Move player away so startupDepartureDistance is satisfied while shadow replays t = 1.0s
  input.handleKeyUp('Space');
  input.handleKeyDown('KeyD', false);
  game.step(0.2);
  input.handleKeyUp('KeyD');
  // Advance until shadow sim time catches up past 1.0s replay of spike frame (t=1.0 -> at sim t=2.0)
  game.step(0.8);

  const shadowSnap = shadow.getSnapshot();
  assert.equal(shadowSnap.active, true);
  // At replay time ~1.0s (first step after spike recoil), shadow must reflect post-recoil y = 410
  assert.ok(Math.abs(shadowSnap.shadowPosition.y - 410) < 1e-6);
  game.destroy();

  // Verify bootstrapGame wiring keeps torque disabled and orders movement -> ... -> torque -> shadow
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
    removeEventListener: noop,
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: noop
  };

  const prevRaf = globalThis.requestAnimationFrame;
  const prevCancelRaf = globalThis.cancelAnimationFrame;
  globalThis.requestAnimationFrame = () => 1;
  globalThis.cancelAnimationFrame = noop;

  try {
    const instance = bootstrapGame({ doc: fakeDoc, win: fakeWin });
    assert.ok(instance);
    assert.equal(instance.torque.isEnabled(), false);
    const order = instance.getSystemOrder();
    const moveIdx = order.indexOf('movement');
    const flywheelIdx = order.indexOf('flywheel');
    const energyIdx = order.indexOf('energy');
    const torqueIdx = order.indexOf('torque');
    const shadowIdx = order.indexOf('shadow');
    const cameraIdx = order.indexOf('camera');
    assert.ok(moveIdx >= 0 && flywheelIdx > moveIdx);
    assert.ok(energyIdx > flywheelIdx && torqueIdx > energyIdx);
    assert.ok(shadowIdx > torqueIdx && cameraIdx > shadowIdx);
    instance.destroy();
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
