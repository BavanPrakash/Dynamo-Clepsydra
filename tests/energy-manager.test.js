import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ENERGY_CONFIG,
  GAME_CONFIG,
  createEventBus,
  createGame,
  createInputController
} from '../src/core/index.js';
import { createEnergyManager, createFlywheelSystem } from '../src/systems/index.js';
import { createCanvasRenderer, createFlywheelHudLayer } from '../src/ui/index.js';

function createMockCanvas(width = 960, height = 540) {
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
  return {
    canvas: {
      width,
      height,
      getContext: (type) => (type === '2d' ? ctx : null)
    },
    texts
  };
}

function createEnergyHarness({ initialEnergy = 0, energyConfig = ENERGY_CONFIG } = {}) {
  const events = createEventBus();
  const input = createInputController();
  const flywheel = createFlywheelSystem({ events, initialEnergy });
  const energyManager = createEnergyManager({ flywheel, config: energyConfig, events });

  const game = createGame({
    config: GAME_CONFIG,
    events,
    input,
    systems: [flywheel, energyManager]
  });

  game.init();
  game.start({ startLoop: false });

  return { game, events, input, flywheel, energyManager };
}

test('EnergyManager initializes from Flywheel and reads energy, max capacity, and percentage', () => {
  const { game, flywheel, energyManager } = createEnergyHarness({ initialEnergy: 60 });
  const snap = energyManager.getSnapshot();

  assert.equal(energyManager.getAvailableEnergy(), 60);
  assert.equal(energyManager.getMaxEnergy(), flywheel.getMaxEnergy());
  assert.equal(energyManager.getEnergyPercentage(), 60);
  assert.equal(energyManager.isLowEnergy(), false);
  assert.equal(snap.availableEnergy, 60);
  assert.equal(snap.maxEnergy, 100);
  assert.equal(snap.percentage, 60);
  assert.equal(snap.lowEnergy, false);
  assert.equal(game.getState().systems.energy.availableEnergy, 60);
  assert.ok(Object.isFrozen(snap));

  game.destroy();
});

test('Valid consumption updates flywheel, state snapshots, HUD, and emits accurate events with safe metadata', () => {
  const { canvas, texts } = createMockCanvas();
  const { game, events, flywheel, energyManager } = createEnergyHarness({ initialEnergy: 80 });
  const renderer = createCanvasRenderer(canvas, {
    config: GAME_CONFIG,
    includeDefaultBackdrop: false
  });
  renderer.registerLayer('ui', createFlywheelHudLayer(), { id: 'ui-flywheel-hud', order: 10 });

  const started = [];
  const consumed = [];
  events.on('energy:consumptionStarted', (e) => started.push(e));
  events.on('energy:consumed', (e) => consumed.push(e));

  const metadata = { system: 'gate-actuator', id: 'gate-1' };
  assert.equal(energyManager.canConsume(30), true);

  const result = energyManager.consume(30, metadata);
  // Mutating original metadata after consume() must not affect stored snapshot or event payload.
  metadata.system = 'mutated';

  assert.equal(result.success, true);
  assert.equal(result.consumedAmount, 30);
  assert.equal(result.remainingEnergy, 50);
  assert.equal(flywheel.getEnergy(), 50);
  assert.equal(game.getState().systems.flywheel.energy, 50);
  assert.equal(game.getState().systems.energy.availableEnergy, 50);
  assert.equal(game.getState().systems.energy.lastConsumption.metadata.system, 'gate-actuator');

  assert.equal(started.length, 1);
  assert.deepEqual(started[0], {
    previousEnergy: 80,
    requestedAmount: 30,
    maxEnergy: 100,
    metadata: { system: 'gate-actuator', id: 'gate-1' }
  });

  assert.equal(consumed.length, 1);
  assert.deepEqual(consumed[0], {
    previousEnergy: 80,
    currentEnergy: 50,
    requestedAmount: 30,
    consumedAmount: 30,
    remainingEnergy: 50,
    maxEnergy: 100,
    percentage: 50,
    lowEnergy: false,
    metadata: { system: 'gate-actuator', id: 'gate-1' }
  });

  renderer.render(game.getState(), 0);
  assert.ok(texts.some((t) => t.text === '50%'));

  game.destroy();
});

test('Zero, negative, invalid numeric, and insufficient consumption requests behave safely', () => {
  const { game, events, flywheel, energyManager } = createEnergyHarness({ initialEnergy: 25 });
  const consumedEvents = [];
  const insufficientEvents = [];
  events.on('energy:consumed', (e) => consumedEvents.push(e));
  events.on('energy:insufficient', (e) => insufficientEvents.push(e));

  // Zero consumption succeeds without emitting misleading consumption events.
  assert.equal(energyManager.canConsume(0), true);
  const zeroRes = energyManager.consume(0, { system: 'noop' });
  assert.equal(zeroRes.success, true);
  assert.equal(zeroRes.consumedAmount, 0);
  assert.equal(flywheel.getEnergy(), 25);
  assert.equal(consumedEvents.length, 0);

  // Negative & invalid numeric values are rejected and leave energy unchanged.
  for (const invalid of [-1, -0.01, NaN, Infinity, -Infinity, '10', null, undefined]) {
    assert.equal(energyManager.canConsume(invalid), false);
    const res = energyManager.consume(invalid);
    assert.equal(res.success, false);
    assert.equal(res.reason, 'invalid-amount');
    assert.equal(flywheel.getEnergy(), 25);
  }
  assert.equal(insufficientEvents.length, 0);

  // Insufficient energy prevents consumption, avoids negative energy, and emits energy:insufficient.
  assert.equal(energyManager.canConsume(26), false);
  const failRes = energyManager.consume(26, { system: 'heavy-pump' });
  assert.equal(failRes.success, false);
  assert.equal(failRes.reason, 'insufficient-energy');
  assert.equal(failRes.consumedAmount, 0);
  assert.equal(flywheel.getEnergy(), 25);
  assert.equal(insufficientEvents.length, 1);
  assert.equal(insufficientEvents[0].requestedAmount, 26);
  assert.equal(insufficientEvents[0].remainingEnergy, 25);
  assert.equal(insufficientEvents[0].metadata.system, 'heavy-pump');

  game.destroy();
});

test('Low-energy and energy-restored events emit strictly on threshold crossings', () => {
  const { game, events, input, flywheel, energyManager } = createEnergyHarness({ initialEnergy: 40 });
  const lowEvents = [];
  const restoredEvents = [];
  events.on('energy:low', (e) => lowEvents.push(e));
  events.on('energy:restored', (e) => restoredEvents.push(e));

  // 40 -> 25 (still above 20% threshold): no low event.
  energyManager.consume(15);
  assert.equal(energyManager.isLowEnergy(), false);
  assert.equal(lowEvents.length, 0);

  // 25 -> 20 (crosses into <= 20% threshold): emits energy:low once.
  energyManager.consume(5);
  assert.equal(energyManager.isLowEnergy(), true);
  assert.equal(lowEvents.length, 1);
  assert.equal(lowEvents[0].currentEnergy, 20);
  assert.equal(lowEvents[0].threshold, 20);

  // 20 -> 10 (already low): does NOT emit energy:low again.
  energyManager.consume(10);
  assert.equal(energyManager.isLowEnergy(), true);
  assert.equal(lowEvents.length, 1);

  // Charge via Space-key from 10 -> 20 (still <= 20%): no restored event yet.
  input.handleKeyDown('Space', false);
  game.step(0.5); // +10 -> 20
  assert.equal(flywheel.getEnergy(), 20);
  assert.equal(restoredEvents.length, 0);

  // Continue charging from 20 -> 30 (> 20%): emits energy:restored once.
  game.step(0.5); // +10 -> 30
  assert.equal(flywheel.getEnergy(), 30);
  assert.equal(energyManager.isLowEnergy(), false);
  assert.equal(restoredEvents.length, 1);
  assert.equal(restoredEvents[0].currentEnergy, 30);

  // Continue charging 30 -> 50: does NOT emit energy:restored again.
  game.step(1.0);
  assert.equal(flywheel.getEnergy(), 50);
  assert.equal(restoredEvents.length, 1);

  game.destroy();
});

test('Consuming energy stops active charging cleanly and allows recharging back to full capacity', () => {
  const { game, events, input, flywheel, energyManager } = createEnergyHarness({ initialEnergy: 0 });
  const stopReasons = [];
  let fullEvents = 0;
  events.on('flywheel:chargingStopped', (e) => stopReasons.push(e.reason));
  events.on('flywheel:fullyCharged', () => {
    fullEvents += 1;
  });

  // Charge to 100% (emits fullyCharged once).
  input.handleKeyDown('Space', false);
  game.step(5.0);
  assert.equal(flywheel.getEnergy(), 100);
  assert.equal(fullEvents, 1);
  input.handleKeyUp('Space');
  game.step(0.1);

  // Start charging again from 50 after consuming 50, then consume 20 mid-charge.
  energyManager.consume(50);
  assert.equal(flywheel.getEnergy(), 50);
  assert.equal(flywheel.getSnapshot().fullyCharged, false);

  flywheel.startCharging();
  assert.equal(flywheel.getSnapshot().charging, true);

  const midResult = energyManager.consume(20, { system: 'coil-discharge' });
  assert.equal(midResult.success, true);
  assert.equal(flywheel.getEnergy(), 30);
  assert.equal(flywheel.getSnapshot().charging, false);
  assert.equal(stopReasons.includes('consumed'), true);

  // Recharge from 30 back to 100: emits fullyCharged once for the new cycle.
  input.handleKeyDown('Space', false);
  game.step(3.5); // +70 -> 100
  assert.equal(flywheel.getEnergy(), 100);
  assert.equal(flywheel.getSnapshot().fullyCharged, true);
  assert.equal(fullEvents, 2);

  game.destroy();
});

test('Flywheel HUD displays LOW ENERGY warning from authoritative EnergyManager state and recovers cleanly', () => {
  const { canvas, texts } = createMockCanvas();
  const { game, input, energyManager } = createEnergyHarness({ initialEnergy: 50 });

  const renderer = createCanvasRenderer(canvas, {
    config: GAME_CONFIG,
    includeDefaultBackdrop: false
  });
  renderer.registerLayer('ui', createFlywheelHudLayer(), { id: 'ui-flywheel-hud', order: 10 });

  // Above threshold (50%): warning hidden, percentage rendered.
  texts.length = 0;
  renderer.render(game.getState(), 0);
  assert.equal(game.getState().systems.energy.lowEnergy, false);
  assert.ok(texts.some((t) => t.text === '50%'));
  assert.equal(texts.some((t) => t.text === 'LOW ENERGY'), false);

  // Consume down to 15% (<= 20 threshold): warning renders immediately on first frame.
  energyManager.consume(35, { system: 'actuator' });
  assert.equal(game.getState().systems.energy.lowEnergy, true);

  texts.length = 0;
  renderer.render(game.getState(), 0);
  assert.ok(texts.some((t) => t.text === '15%'));
  assert.ok(texts.some((t) => t.text === 'LOW ENERGY'));
  assert.ok(texts.some((t) => t.text === 'FLYWHEEL COIL'));

  // Holding Space while still <= 20% preserves both CHARGING and LOW ENERGY indicators without conflict.
  input.handleKeyDown('Space', false);
  game.step(0.25); // 15 -> 20 (still <= 20 threshold)
  assert.equal(game.getState().systems.energy.lowEnergy, true);
  texts.length = 0;
  renderer.render(game.getState(), 0);
  assert.ok(texts.some((t) => t.text === '20%'));
  assert.ok(texts.some((t) => t.text === 'CHARGING'));
  assert.ok(texts.some((t) => t.text === 'LOW ENERGY'));

  // Charging past threshold (20 -> 30): LOW ENERGY disappears while CHARGING & percentage continue.
  game.step(0.5); // 20 -> 30
  assert.equal(game.getState().systems.energy.lowEnergy, false);
  texts.length = 0;
  renderer.render(game.getState(), 0);
  assert.ok(texts.some((t) => t.text === '30%'));
  assert.ok(texts.some((t) => t.text === 'CHARGING'));
  assert.equal(texts.some((t) => t.text === 'LOW ENERGY'), false);

  // Charging to 100%: FULL indicator remains functional.
  game.step(3.5);
  texts.length = 0;
  renderer.render(game.getState(), 0);
  assert.ok(texts.some((t) => t.text === '100%'));
  assert.ok(texts.some((t) => t.text === 'FULL'));
  assert.equal(texts.some((t) => t.text === 'LOW ENERGY'), false);

  // Missing systems.energy state renders Flywheel HUD safely without LOW ENERGY.
  texts.length = 0;
  renderer.render(
    {
      time: { elapsedSeconds: 0 },
      systems: {
        flywheel: { energy: 5, maxEnergy: 100, progress: 0.05, percentage: 5, charging: false, fullyCharged: false }
      }
    },
    0
  );
  assert.ok(texts.some((t) => t.text === '5%'));
  assert.equal(texts.some((t) => t.text === 'LOW ENERGY'), false);

  game.destroy();
});
