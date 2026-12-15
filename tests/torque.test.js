import test from 'node:test';
import assert from 'node:assert/strict';

import {
  GAME_CONFIG,
  TORQUE_CONFIG,
  FLYWHEEL_CONFIG,
  createEventBus,
  createInputController,
  createGame
} from '../src/core/index.js';
import {
  TORQUE_STATES,
  createFlywheelSystem,
  createEnergyManager,
  createTorqueSystem
} from '../src/systems/index.js';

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
