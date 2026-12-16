import test from 'node:test';
import assert from 'node:assert/strict';

import {
  GAME_CONFIG,
  WATER_VESSEL_CONFIG,
  createEventBus,
  createGame
} from '../src/core/index.js';
import { createWaterVessel } from '../src/entities/index.js';
import { CAMPAIGN_LEVELS } from '../src/levels/index.js';
import { createWaterVesselSystem } from '../src/systems/index.js';
import { PALETTE, createCanvasRenderer, createWaterVesselLayer, formatVesselReadout } from '../src/ui/index.js';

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
    save() {
      ops.push('save');
    },
    restore() {
      ops.push('restore');
    },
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
    clip() {},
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

test('WaterVessel initializes, validates inputs, enforces capacity, and freezes snapshots', () => {
  assert.throws(() => createWaterVessel({}), /non-empty string/);
  assert.throws(() => createWaterVessel({ id: 'v1', width: 0 }), /positive/);
  assert.throws(() => createWaterVessel({ id: 'v1', height: -10 }), /positive/);
  assert.throws(() => createWaterVessel({ id: 'v1', x: NaN }), /finite number/);
  assert.throws(() => createWaterVessel({ id: 'v1', minCapacity: 50, maxCapacity: 50 }), /greater than/);
  assert.throws(() => createWaterVessel({ id: 'v1', minCapacity: 0, maxCapacity: 100, currentLevel: 150 }), /within/);
  assert.throws(() => createWaterVessel({ id: 'v1', minCapacity: 0, maxCapacity: 100, targetLevel: -5 }), /within/);
  assert.throws(() => createWaterVessel({ id: 'v1', synchronizationTolerance: -1 }), /non-negative/);

  const vessel = createWaterVessel({
    id: 'vessel-a',
    name: 'North Clepsydra',
    x: 200,
    y: 150,
    width: 60,
    height: 80,
    currentLevel: 40,
    targetLevel: 70
  });

  assert.equal(vessel.getId(), 'vessel-a');
  assert.equal(vessel.getName(), 'North Clepsydra');
  assert.deepEqual(vessel.getPosition(), { x: 200, y: 150 });
  assert.deepEqual(vessel.getDimensions(), { width: 60, height: 80 });
  assert.equal(vessel.getLevel(), 40);
  assert.equal(vessel.getTargetLevel(), 70);
  assert.equal(vessel.getMinCapacity(), WATER_VESSEL_CONFIG.minCapacity);
  assert.equal(vessel.getMaxCapacity(), WATER_VESSEL_CONFIG.maxCapacity);
  assert.equal(vessel.getFillPercentage(), 40);
  assert.equal(vessel.isSynchronized(), false);

  const snap = vessel.getSnapshot();
  assert.ok(Object.isFrozen(snap));
  assert.throws(() => {
    snap.currentLevel = 99;
  }, TypeError);
});

test('WaterVessel clamps level/target updates, rejects non-finite updates, and computes fill percentage & sync tolerance', () => {
  const vessel = createWaterVessel({
    id: 'vessel-custom',
    x: 100,
    y: 100,
    minCapacity: 20,
    maxCapacity: 120,
    currentLevel: 45,
    targetLevel: 70,
    synchronizationTolerance: 3
  });

  // (45 - 20) / (120 - 20) * 100 = 25%
  assert.equal(vessel.getFillPercentage(), 25);

  assert.throws(() => vessel.setLevel(NaN), /finite number/);
  assert.throws(() => vessel.setLevel(Infinity), /finite number/);
  assert.throws(() => vessel.setLevel('50'), /finite number/);
  assert.throws(() => vessel.setTargetLevel(undefined), /finite number/);

  // Below minimum clamps to minCapacity (20 -> 0%).
  const lowClamp = vessel.setLevel(-50);
  assert.equal(lowClamp.currentLevel, 20);
  assert.equal(vessel.getFillPercentage(), 0);

  // Above maximum clamps to maxCapacity (120 -> 100%).
  const highClamp = vessel.setLevel(999);
  assert.equal(highClamp.currentLevel, 120);
  assert.equal(vessel.getFillPercentage(), 100);

  // Tolerance boundary checks around targetLevel = 70 with tolerance = 3.
  vessel.setLevel(66.9);
  assert.equal(vessel.isSynchronized(), false);
  vessel.setLevel(67);
  assert.equal(vessel.isSynchronized(), true);
  vessel.setLevel(73);
  assert.equal(vessel.isSynchronized(), true);
  vessel.setLevel(73.1);
  assert.equal(vessel.isSynchronized(), false);

  // Disabled state preserves encapsulation.
  vessel.setEnabled(false);
  assert.equal(vessel.isEnabled(), false);
  assert.equal(vessel.getSnapshot().enabled, false);
});

test('WaterVesselSystem manages multiple independent vessels, preserves order, and rejects duplicates/unknowns safely', () => {
  const events = createEventBus();
  const system = createWaterVesselSystem({ events });
  const game = createGame({
    config: GAME_CONFIG,
    events,
    systems: [system]
  });
  game.init();

  const registeredIds = [];
  const removedIds = [];
  events.on('vessel:registered', (e) => registeredIds.push(e.vesselId));
  events.on('vessel:removed', (e) => removedIds.push(e.vesselId));

  system.register({ id: 'v1', x: 100, y: 100, currentLevel: 20, targetLevel: 50 });
  system.register({ id: 'v2', x: 200, y: 100, currentLevel: 80, targetLevel: 80 });
  system.register({ id: 'v3', x: 300, y: 100, currentLevel: 10, targetLevel: 60 });

  assert.throws(() => system.register({ id: 'v2', x: 0, y: 0 }), /Duplicate water vessel id/);
  assert.throws(() => system.register(null), /requires a water vessel/);

  assert.deepEqual(
    system.list().map((v) => v.id),
    ['v1', 'v2', 'v3']
  );
  assert.deepEqual(registeredIds, ['v1', 'v2', 'v3']);

  // Updating v1 does not alter v2 or v3.
  system.setLevel('v1', 50);
  assert.equal(system.get('v1').getLevel(), 50);
  assert.equal(system.get('v2').getLevel(), 80);
  assert.equal(system.get('v3').getLevel(), 10);

  // Unknown IDs fail safely without throwing.
  assert.equal(system.has('missing'), false);
  assert.equal(system.get('missing'), null);
  assert.equal(system.remove('missing'), false);
  assert.deepEqual(system.setLevel('missing', 10), { found: false, changed: false, reason: 'not-found' });
  assert.deepEqual(system.setTargetLevel('missing', 10), { found: false, changed: false, reason: 'not-found' });
  assert.deepEqual(system.setEnabled('missing', false), { found: false, changed: false, reason: 'not-found' });

  // Removal updates list and state snapshot cleanly.
  assert.equal(system.remove('v2'), true);
  assert.deepEqual(removedIds, ['v2']);
  assert.deepEqual(
    game.getState().systems.waterVessels.vessels.map((v) => v.id),
    ['v1', 'v3']
  );

  game.destroy();
});

test('WaterVesselSystem emits accurate transition events, skips unchanged duplicates, and supports reset', () => {
  const events = createEventBus();
  const system = createWaterVesselSystem({
    events,
    vessels: [{ id: 'main', x: 300, y: 200, currentLevel: 10, targetLevel: 50, enabled: true }]
  });
  const game = createGame({
    config: GAME_CONFIG,
    events,
    systems: [system]
  });
  game.init();

  const log = [];
  for (const name of [
    'vessel:levelChanged',
    'vessel:targetChanged',
    'vessel:synchronized',
    'vessel:unsynchronized',
    'vessel:enabledChanged',
    'vessel:reset'
  ]) {
    events.on(name, (payload) => log.push({ name, payload }));
  }

  // Unchanged level does not emit vessel:levelChanged.
  system.setLevel('main', 10);
  assert.equal(log.length, 0);

  // Enter synchronized window (50 within +-3): emits levelChanged and synchronized once.
  system.setLevel('main', 49);
  assert.equal(log.filter((e) => e.name === 'vessel:levelChanged').length, 1);
  assert.equal(log.filter((e) => e.name === 'vessel:synchronized').length, 1);

  // Move within synchronized window (49 -> 51): emits levelChanged, does NOT re-emit synchronized.
  system.setLevel('main', 51);
  assert.equal(log.filter((e) => e.name === 'vessel:levelChanged').length, 2);
  assert.equal(log.filter((e) => e.name === 'vessel:synchronized').length, 1);

  // Move target away from current level (50 -> 80): emits targetChanged and unsynchronized once.
  system.setTargetLevel('main', 80);
  assert.equal(log.filter((e) => e.name === 'vessel:targetChanged').length, 1);
  assert.equal(log.filter((e) => e.name === 'vessel:unsynchronized').length, 1);

  // Toggle enabled state; repeating same enabled value emits nothing extra.
  system.setEnabled('main', false);
  system.setEnabled('main', false);
  assert.equal(log.filter((e) => e.name === 'vessel:enabledChanged').length, 1);

  // Reset restores initial values (10, 50, true) and emits vessel:reset.
  system.reset();
  const snap = game.getState().systems.waterVessels.byId.main;
  assert.equal(snap.currentLevel, 10);
  assert.equal(snap.targetLevel, 50);
  assert.equal(snap.enabled, true);
  assert.equal(snap.synchronized, false);
  assert.equal(log.filter((e) => e.name === 'vessel:reset').length, 1);

  game.destroy();
});

test('WaterVesselLayer renders active, synchronized, and disabled vessels from read-only state', () => {
  const { canvas, texts, ops } = createMockCanvas();
  const system = createWaterVesselSystem({
    vessels: [
      { id: 'sync', x: 250, y: 180, currentLevel: 60, targetLevel: 60, enabled: true },
      { id: 'off', x: 450, y: 180, currentLevel: 30, targetLevel: 50, enabled: false }
    ]
  });
  const renderer = createCanvasRenderer(canvas, {
    config: GAME_CONFIG,
    includeDefaultBackdrop: false
  });
  renderer.registerLayer('water', createWaterVesselLayer(), { id: 'world-water-vessels' });

  const game = createGame({
    config: GAME_CONFIG,
    systems: [system],
    renderer
  });

  game.init();
  const before = JSON.stringify(game.getState());
  renderer.render(game.getState(), 0.25);

  assert.equal(JSON.stringify(game.getState()), before);
  assert.ok(ops.includes('fill'));
  assert.ok(ops.includes('stroke'));
  assert.ok(texts.some((t) => t.text === 'OFFLINE'));
  assert.ok(texts.some((t) => t.text === '60 / 60'));
  assert.ok(texts.some((t) => t.text === '30 / 50'));

  game.destroy();
});

test('WaterVesselLayer aligns meniscus fill and crest quadratic curve, keeps crest visible at 0% and 100%, and renders numeric readouts for all 5 levels', () => {
  const quadEvents = [];
  const strokeLines = [];
  const texts = [];
  let inPath = [];
  let clipDepth = 0;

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
    restore() {
      if (clipDepth > 0) clipDepth -= 1;
    },
    beginPath() {
      inPath = [];
    },
    closePath() {
      inPath.push({ op: 'closePath' });
    },
    moveTo(x, y) {
      inPath.push({ op: 'moveTo', x, y });
    },
    lineTo(x, y) {
      inPath.push({ op: 'lineTo', x, y });
    },
    quadraticCurveTo(cpx, cpy, x, y) {
      inPath.push({ op: 'quadraticCurveTo', cpx, cpy, x, y });
    },
    arc() {},
    clip() {
      clipDepth += 1;
    },
    fill() {
      if (clipDepth > 0) {
        const q = inPath.find((s) => s.op === 'quadraticCurveTo');
        if (q) quadEvents.push({ pass: 'fill', ...q });
      }
    },
    stroke() {
      if (clipDepth > 0) {
        const q = inPath.find((s) => s.op === 'quadraticCurveTo');
        if (q) quadEvents.push({ pass: 'stroke', ...q });
        const lines = inPath.filter((s) => s.op === 'lineTo');
        strokeLines.push({ hasQuad: Boolean(q), lineCount: lines.length, strokeStyle: ctx.strokeStyle });
      }
    },
    fillText(text, x, y) {
      texts.push({ text: String(text), x, y });
    },
    createLinearGradient: () => ({ addColorStop() {} })
  };

  const layer = createWaterVesselLayer();

  // 1. Mid-fill active vessel: fill and crest stroke must share the exact quadraticCurveTo parameters
  layer({
    ctx,
    palette: PALETTE,
    elapsedSeconds: 0.45,
    state: {
      systems: {
        waterVessels: {
          vessels: [
            {
              id: 'active-mid',
              x: 300,
              y: 200,
              width: 56,
              height: 76,
              currentLevel: 35.4,
              targetLevel: 50,
              fillPercentage: 35.4,
              targetPercentage: 50,
              enabled: true,
              synchronized: false
            }
          ]
        }
      }
    }
  });

  const fillQuads = quadEvents.filter((q) => q.pass === 'fill');
  const strokeQuads = quadEvents.filter((q) => q.pass === 'stroke');
  assert.equal(fillQuads.length, 1);
  assert.equal(strokeQuads.length, 1);
  assert.deepEqual(
    { cpx: strokeQuads[0].cpx, cpy: strokeQuads[0].cpy, x: strokeQuads[0].x, y: strokeQuads[0].y },
    { cpx: fillQuads[0].cpx, cpy: fillQuads[0].cpy, x: fillQuads[0].x, y: fillQuads[0].y }
  );
  // Conflicting flat straight crest line inside clipped region must be gone
  assert.equal(strokeLines.every((s) => s.hasQuad), true);
  assert.equal(texts.some((t) => t.text === '35 / 50'), true);

  // 2. Empty (0%) and Full (100%) vessels still render visible clipped crest strokes + distinct readouts,
  // and disabled vessel separates OFFLINE (center) from numeric plaque (lower rim) without overlap.
  quadEvents.length = 0;
  strokeLines.length = 0;
  texts.length = 0;
  layer({
    ctx,
    palette: PALETTE,
    elapsedSeconds: 1.0,
    state: {
      systems: {
        waterVessels: {
          vessels: [
            {
              id: 'empty-v',
              x: 200,
              y: 200,
              width: 56,
              height: 76,
              currentLevel: 0,
              targetLevel: 50,
              fillPercentage: 0,
              targetPercentage: 50,
              enabled: true,
              synchronized: false
            },
            {
              id: 'full-v',
              x: 400,
              y: 200,
              width: 56,
              height: 76,
              currentLevel: 65,
              targetLevel: 65,
              fillPercentage: 100,
              targetPercentage: 100,
              enabled: true,
              synchronized: true
            },
            {
              id: 'disabled-v',
              x: 600,
              y: 200,
              width: 56,
              height: 76,
              currentLevel: 70,
              targetLevel: 50,
              fillPercentage: 70,
              targetPercentage: 50,
              enabled: false,
              synchronized: false
            }
          ]
        }
      }
    }
  });

  // One clipped crest stroke per vessel (empty, full, disabled)
  assert.equal(strokeLines.length, 3);
  assert.equal(texts.some((t) => t.text === '0 / 50'), true);
  assert.equal(texts.some((t) => t.text === '65 / 65'), true);
  const offlineLabel = texts.find((t) => t.text === 'OFFLINE');
  const disabledReadout = texts.find((t) => t.text === '70 / 50');
  assert.ok(offlineLabel && disabledReadout);
  assert.ok(Math.abs(disabledReadout.y - offlineLabel.y) >= 30);

  // 3. Verify compatibility across all five CAMPAIGN_LEVELS definitions
  for (const level of CAMPAIGN_LEVELS) {
    const vesselSys = createWaterVesselSystem({ vessels: level.vessels });
    texts.length = 0;
    layer({
      ctx,
      palette: PALETTE,
      elapsedSeconds: 0.25,
      state: { systems: { waterVessels: vesselSys.getSnapshot() } }
    });
    for (const v of vesselSys.getSnapshot().vessels) {
      const expected = formatVesselReadout(v);
      assert.equal(
        texts.some((t) => t.text === expected),
        true,
        `Level ${level.number} missing vessel readout "${expected}" for ${v.id}`
      );
    }
  }
});
