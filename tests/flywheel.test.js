import test from 'node:test';
import assert from 'node:assert/strict';

import {
  FLYWHEEL_CONFIG,
  GAME_CONFIG,
  GAME_MODES,
  createEventBus,
  createGame,
  createInputController
} from '../src/core/index.js';
import { createEnergyManager, createFlywheelSystem } from '../src/systems/index.js';
import { createCanvasRenderer, createFlywheelHudLayer } from '../src/ui/index.js';

function createMockContext2D() {
  const texts = [];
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
    fillRect() {},
    strokeRect() {},
    drawImage() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    arc() {},
    fill() {},
    stroke() {},
    fillText(text, x, y) {
      texts.push({ text, x, y });
    },
    createRadialGradient: noopGrad,
    createLinearGradient: noopGrad
  };
  return { ctx, texts };
}

function createMockCanvas(width = 960, height = 540) {
  const { ctx, texts } = createMockContext2D();
  return {
    canvas: {
      width,
      height,
      getContext(type) {
        return type === '2d' ? ctx : null;
      }
    },
    ctx,
    texts
  };
}

function createFlywheelHarness({ flywheelOptions = {}, autoStart = true } = {}) {
  const events = createEventBus();
  const input = createInputController();
  const flywheel = createFlywheelSystem({ events, ...flywheelOptions });
  const game = createGame({
    config: GAME_CONFIG,
    events,
    input,
    systems: [flywheel]
  });

  game.init();
  if (autoStart) {
    game.start({ startLoop: false });
  }

  return { game, events, input, flywheel };
}

test('Flywheel initializes with configured initial energy and non-charging state', () => {
  const { flywheel, game } = createFlywheelHarness();
  const snap = flywheel.getSnapshot();

  assert.equal(flywheel.getEnergy(), FLYWHEEL_CONFIG.initialEnergy);
  assert.equal(snap.energy, 0);
  assert.equal(snap.maxEnergy, 100);
  assert.equal(snap.charging, false);
  assert.equal(snap.holdingInput, false);
  assert.equal(snap.fullyCharged, false);
  assert.equal(snap.wasCharging, false);
  assert.equal(snap.progress, 0);
  assert.equal(snap.percentage, 0);
  assert.equal(game.getState().systems.flywheel.energy, 0);
  assert.ok(Object.isFrozen(snap));

  game.destroy();
});

test('Holding Space starts charging, increases energy based on delta time, and preserves stored energy on release', () => {
  const { game, input, flywheel } = createFlywheelHarness();

  // Hold Space: default rate is 20 energy/sec (100 in 5s).
  input.handleKeyDown('Space', false);
  game.step(0.5); // +10 energy
  assert.equal(flywheel.getSnapshot().charging, true);
  assert.equal(flywheel.getSnapshot().holdingInput, true);
  assert.equal(flywheel.getEnergy(), 10);

  // Delta-time scaling: 1.0s adds +20 -> 30 energy.
  game.step(1.0);
  assert.equal(flywheel.getEnergy(), 30);

  // Release Space: stops charging immediately and stores 30 energy.
  input.handleKeyUp('Space');
  game.step(0.5);
  assert.equal(flywheel.getSnapshot().charging, false);
  assert.equal(flywheel.getSnapshot().holdingInput, false);
  assert.equal(flywheel.getSnapshot().wasCharging, true);
  assert.equal(flywheel.getEnergy(), 30);

  // Press Space again: resumes charging from 30.
  input.handleKeyDown('Space', false);
  game.step(1.0); // +20 -> 50
  assert.equal(flywheel.getSnapshot().charging, true);
  assert.equal(flywheel.getEnergy(), 50);

  game.destroy();
});

test('Flywheel stops at maximum capacity and emits start/stop/full events exactly once per cycle', () => {
  const { game, events, input, flywheel } = createFlywheelHarness();
  const counts = {
    started: 0,
    stopped: 0,
    changed: 0,
    full: 0
  };
  const energyEvents = [];

  events.on('flywheel:chargingStarted', () => {
    counts.started += 1;
  });
  events.on('flywheel:chargingStopped', () => {
    counts.stopped += 1;
  });
  events.on('flywheel:energyChanged', (payload) => {
    counts.changed += 1;
    energyEvents.push(payload);
  });
  events.on('flywheel:fullyCharged', () => {
    counts.full += 1;
  });

  // Hold Space continuously across multiple frames until past full capacity (6.5s > 5s).
  input.handleKeyDown('Space', false);
  for (let i = 0; i < 6; i += 1) {
    game.step(1.0);
  }
  // Extra step while still holding Space after full capacity.
  game.step(1.0);

  assert.equal(flywheel.getEnergy(), 100);
  assert.equal(flywheel.getSnapshot().fullyCharged, true);
  assert.equal(flywheel.getSnapshot().charging, false);
  assert.equal(counts.started, 1);
  assert.equal(counts.stopped, 1);
  assert.equal(counts.full, 1);
  assert.equal(counts.changed, 5);
  assert.deepEqual(energyEvents[0], {
    previousEnergy: 0,
    currentEnergy: 20,
    maxEnergy: 100,
    minEnergy: 0,
    progress: 0.2
  });
  assert.deepEqual(energyEvents[4], {
    previousEnergy: 80,
    currentEnergy: 100,
    maxEnergy: 100,
    minEnergy: 0,
    progress: 1
  });

  // Releasing and pressing Space again while full does not emit duplicate full or start events.
  input.handleKeyUp('Space');
  game.step(0.1);
  input.handleKeyDown('Space', false);
  game.step(0.5);
  assert.equal(counts.started, 1);
  assert.equal(counts.stopped, 1);
  assert.equal(counts.full, 1);
  assert.equal(flywheel.getEnergy(), 100);

  game.destroy();
});

test('Charging does not occur while paused or stopped', () => {
  const { game, events, input, flywheel } = createFlywheelHarness();
  let stoppedReasons = [];
  events.on('flywheel:chargingStopped', (e) => stoppedReasons.push(e.reason));

  input.handleKeyDown('Space', false);
  game.step(1.0);
  assert.equal(flywheel.getEnergy(), 20);

  // Pause stops active charging and prevents further energy gain.
  game.pause();
  assert.equal(game.getState().mode, GAME_MODES.PAUSED);
  input.handleKeyDown('Space', false);
  game.step(1.0);
  assert.equal(flywheel.getEnergy(), 20);

  // Also verify calling update directly while paused emits stop once and does not charge.
  flywheel.startCharging();
  flywheel.update(1.0, { state: game.getState ? { isRunning: () => false } : null, input, events });
  assert.equal(flywheel.getSnapshot().charging, false);
  assert.equal(flywheel.getEnergy(), 20);
  assert.equal(stoppedReasons.includes('paused'), true);

  // Stop transitions to READY; holding Space does not charge while stopped.
  game.stop();
  assert.equal(game.getState().mode, GAME_MODES.READY);
  input.handleKeyDown('Space', false);
  game.step(1.0);
  assert.equal(flywheel.getEnergy(), 20);
  assert.equal(flywheel.getSnapshot().charging, false);

  game.destroy();
});

test('Manual startCharging/stopCharging and reset restore initial state and emit events', () => {
  const { game, events, flywheel } = createFlywheelHarness({
    flywheelOptions: { initialEnergy: 10, maxEnergy: 100, fullChargeDurationSeconds: 4.5 }
  });

  let startCount = 0;
  let stopCount = 0;
  let resetPayload = null;
  events.on('flywheel:chargingStarted', () => {
    startCount += 1;
  });
  events.on('flywheel:chargingStopped', () => {
    stopCount += 1;
  });
  events.on('flywheel:reset', (payload) => {
    resetPayload = payload;
  });

  assert.equal(flywheel.startCharging(), true);
  assert.equal(flywheel.startCharging(), false); // Duplicate start blocked
  assert.equal(startCount, 1);

  game.step(1.0); // Rate = 90 / 4.5 = 20 -> 10 + 20 = 30
  assert.equal(flywheel.getEnergy(), 30);

  assert.equal(flywheel.stopCharging(), true);
  assert.equal(flywheel.stopCharging(), false); // Duplicate stop blocked
  assert.equal(stopCount, 1);

  flywheel.reset();
  assert.equal(flywheel.getEnergy(), 10);
  assert.equal(flywheel.getSnapshot().charging, false);
  assert.equal(flywheel.getSnapshot().fullyCharged, false);
  assert.deepEqual(resetPayload, {
    energy: 10,
    maxEnergy: 100,
    progress: 0.1
  });

  game.destroy();
});

test('Flywheel HUD renders screen-space percentage, control hint, charging, and full states', () => {
  const { canvas, texts } = createMockCanvas();
  const { game, input } = createFlywheelHarness();

  const renderer = createCanvasRenderer(canvas, {
    config: GAME_CONFIG,
    includeDefaultBackdrop: false
  });
  renderer.registerLayer('ui', createFlywheelHudLayer(), { id: 'ui-flywheel-hud', order: 10 });

  // Initial 0% idle render.
  renderer.render(game.getState(), 0);
  assert.ok(texts.some((t) => t.text === 'FLYWHEEL COIL'));
  assert.ok(texts.some((t) => t.text === '0%'));
  assert.ok(texts.some((t) => t.text === FLYWHEEL_CONFIG.controlHint));
  assert.equal(texts.some((t) => t.text === 'CHARGING'), false);

  // Charging state at 50%.
  texts.length = 0;
  input.handleKeyDown('Space', false);
  game.step(2.5);
  renderer.render(game.getState(), 0);
  assert.ok(texts.some((t) => t.text === '50%'));
  assert.ok(texts.some((t) => t.text === 'CHARGING'));

  // Fully charged state at 100%.
  texts.length = 0;
  game.step(2.5);
  renderer.render(game.getState(), 0);
  assert.ok(texts.some((t) => t.text === '100%'));
  assert.ok(texts.some((t) => t.text === 'FULL'));

  game.destroy();
});

test('flywheel.setInitialEnergy validates bounds, preserves live energy, clears locks on reset, and coordinates with EnergyManager', () => {
  const events = createEventBus();
  const input = createInputController();
  const flywheel = createFlywheelSystem({ events });
  const energyManager = createEnergyManager({ flywheel, events });
  const game = createGame({
    config: GAME_CONFIG,
    events,
    input,
    systems: [flywheel, energyManager]
  });
  game.init();
  game.start({ startLoop: false });

  // 1. Default initial energy matches FLYWHEEL_CONFIG
  assert.equal(flywheel.getInitialEnergy(), FLYWHEEL_CONFIG.initialEnergy);
  assert.equal(flywheel.getSnapshot().initialEnergy, FLYWHEEL_CONFIG.initialEnergy);

  // 2-3. Rejects invalid non-finite / out-of-range initialEnergy inputs cleanly
  assert.throws(() => flywheel.setInitialEnergy(-1), RangeError);
  assert.throws(() => flywheel.setInitialEnergy(101), RangeError);
  assert.throws(() => flywheel.setInitialEnergy(Number.NaN), TypeError);
  assert.throws(() => flywheel.setInitialEnergy(Number.POSITIVE_INFINITY), TypeError);
  assert.throws(() => flywheel.setInitialEnergy('50'), TypeError);
  assert.equal(flywheel.getInitialEnergy(), FLYWHEEL_CONFIG.initialEnergy);

  // 4. Charging and lockout active -> calling setInitialEnergy does NOT mutate current energy
  input.handleKeyDown('Space', false);
  game.step(1.0); // current energy = 20, charging = true
  assert.equal(flywheel.getEnergy(), 20);
  assert.equal(flywheel.getSnapshot().charging, true);

  assert.equal(flywheel.setInitialEnergy(45), 45);
  assert.equal(flywheel.getInitialEnergy(), 45);
  assert.equal(flywheel.getSnapshot().initialEnergy, 45);
  assert.equal(flywheel.getEnergy(), 20); // live energy untouched

  // Lockout active prior to reset
  flywheel.setChargingLocked(true);
  assert.equal(flywheel.isChargingLocked(), true);

  // 5-8. Reset restores new initialEnergy, clears charging & lockout, and cooperates with energyManager.reset({ resetFlywheel: false })
  flywheel.reset();
  energyManager.reset({ resetFlywheel: false });
  assert.equal(flywheel.getEnergy(), 45);
  assert.equal(flywheel.getSnapshot().charging, false);
  assert.equal(flywheel.getSnapshot().holdingInput, false);
  assert.equal(flywheel.isChargingLocked(), false);
  assert.equal(energyManager.getAvailableEnergy(), 45);
  assert.equal(energyManager.isLowEnergy(), false);

  // Calling energyManager.reset({ resetFlywheel: false }) alone must not alter initialEnergy or reset energy
  const consumeRes = energyManager.consume(35, { source: 'test-drain' });
  assert.equal(consumeRes.success, true);
  assert.equal(flywheel.getEnergy(), 10);
  energyManager.reset({ resetFlywheel: false });
  assert.equal(flywheel.getEnergy(), 10);
  assert.equal(flywheel.getInitialEnergy(), 45);

  // 9. Repeated reset and charging continue working seamlessly after reconfiguration
  flywheel.reset();
  assert.equal(flywheel.getEnergy(), 45);
  input.handleKeyDown('Space', false);
  game.step(1.0);
  assert.equal(flywheel.getEnergy(), 65);

  // Full boundary (100) also sets fullyCharged cleanly on reset
  flywheel.setInitialEnergy(100);
  flywheel.reset();
  assert.equal(flywheel.getEnergy(), 100);
  assert.equal(flywheel.getSnapshot().fullyCharged, true);

  game.destroy();
});
