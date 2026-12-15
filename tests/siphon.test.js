import test from 'node:test';
import assert from 'node:assert/strict';

import {
  GAME_CONFIG,
  SIPHON_CONFIG,
  createEventBus,
  createGame
} from '../src/core/index.js';
import { SIPHON_STATES, createSiphon } from '../src/entities/index.js';
import {
  createEnergyManager,
  createFlywheelSystem,
  createSiphonSystem,
  createWaterVesselSystem
} from '../src/systems/index.js';
import {
  createCanvasRenderer,
  createSiphonLayer,
  createWaterVesselLayer
} from '../src/ui/index.js';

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
    lineCap: 'butt',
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

function createSiphonHarness({ vessels = [], siphons = [], autoStart = true } = {}) {
  const events = createEventBus();
  const flywheel = createFlywheelSystem({ events });
  const energyManager = createEnergyManager({ flywheel, events });
  const waterVessels = createWaterVesselSystem({ vessels, events });
  const siphonSystem = createSiphonSystem({ waterVessels, siphons, events });

  const game = createGame({
    config: GAME_CONFIG,
    events,
    systems: [flywheel, energyManager, waterVessels, siphonSystem]
  });

  game.init();
  if (autoStart) {
    game.start({ startLoop: false });
  }

  return { game, events, flywheel, energyManager, waterVessels, siphonSystem };
}

test('Siphon entity initializes, validates config, rejects self-links & invalid rates, and freezes snapshots', () => {
  assert.throws(() => createSiphon({ sourceId: 'a', destinationId: 'b' }), /non-empty string/);
  assert.throws(() => createSiphon({ id: 's1', sourceId: '', destinationId: 'b' }), /non-empty string/);
  assert.throws(() => createSiphon({ id: 's1', sourceId: 'a', destinationId: '   ' }), /non-empty string/);
  assert.throws(() => createSiphon({ id: 's1', sourceId: 'a', destinationId: 'a' }), /cannot connect vessel/);
  assert.throws(() => createSiphon({ id: 's1', sourceId: 'a', destinationId: 'b', flowRate: 0 }), /positive/);
  assert.throws(() => createSiphon({ id: 's1', sourceId: 'a', destinationId: 'b', flowRate: -5 }), /positive/);
  assert.throws(() => createSiphon({ id: 's1', sourceId: 'a', destinationId: 'b', flowRate: NaN }), /positive/);
  assert.throws(() => createSiphon({ id: 's1', sourceId: 'a', destinationId: 'b', flowCoefficient: 0 }), /positive/);

  const siphon = createSiphon({
    id: 'pipe-1',
    name: 'Main Equalizer',
    sourceId: 'v-a',
    destinationId: 'v-b',
    flowRate: 20,
    flowCoefficient: 0.5,
    connectionPoints: { from: { x: 100, y: 100 }, to: { x: 200, y: 100 } },
    metadata: { valve: 'manual' }
  });

  assert.equal(siphon.getId(), 'pipe-1');
  assert.equal(siphon.getName(), 'Main Equalizer');
  assert.equal(siphon.getSourceId(), 'v-a');
  assert.equal(siphon.getDestinationId(), 'v-b');
  assert.equal(siphon.getFlowRate(), 20);
  assert.equal(siphon.getFlowCoefficient(), 0.5);
  assert.equal(siphon.isEnabled(), true);
  assert.equal(siphon.getState(), SIPHON_STATES.IDLE);

  const snap = siphon.getSnapshot();
  assert.ok(Object.isFrozen(snap));
  assert.ok(Object.isFrozen(snap.connectionPoints));
  assert.ok(Object.isFrozen(snap.metadata));
  assert.throws(() => {
    snap.state = 'flowing';
  }, TypeError);
});

test('SiphonSystem registers, validates vessel references, removes safely, and supports enable/disable', () => {
  const { game, events, waterVessels, siphonSystem } = createSiphonHarness({
    vessels: [
      { id: 'v1', x: 100, y: 100, currentLevel: 80 },
      { id: 'v2', x: 200, y: 100, currentLevel: 20 }
    ]
  });

  const regEvents = [];
  const remEvents = [];
  const enableEvents = [];
  events.on('siphon:registered', (e) => regEvents.push(e.siphonId));
  events.on('siphon:removed', (e) => remEvents.push(e.siphonId));
  events.on('siphon:enabledChanged', (e) => enableEvents.push(e));

  siphonSystem.register({ id: 's1', sourceId: 'v1', destinationId: 'v2' });
  assert.equal(siphonSystem.has('s1'), true);
  assert.equal(regEvents.length, 1);

  assert.throws(() => siphonSystem.register({ id: 's1', sourceId: 'v1', destinationId: 'v2' }), /Duplicate siphon id/);
  assert.throws(() => siphonSystem.register({ id: 's2', sourceId: 'missing', destinationId: 'v2' }), /missing source vessel/);
  assert.throws(() => siphonSystem.register({ id: 's2', sourceId: 'v1', destinationId: 'missing' }), /missing destination vessel/);

  // Disabling prevents water transfer.
  siphonSystem.setEnabled('s1', false);
  assert.equal(siphonSystem.get('s1').getState(), SIPHON_STATES.DISABLED);
  assert.equal(enableEvents.length, 1);
  game.step(1.0);
  assert.equal(waterVessels.get('v1').getLevel(), 80);
  assert.equal(waterVessels.get('v2').getLevel(), 20);

  // Removing a connected vessel mid-run transitions siphon safely to blocked without crashing.
  siphonSystem.setEnabled('s1', true);
  waterVessels.remove('v2');
  game.step(0.5);
  assert.equal(siphonSystem.get('s1').getState(), SIPHON_STATES.BLOCKED);
  assert.equal(siphonSystem.get('s1').getBlockedReason(), 'vessel-missing');

  assert.equal(siphonSystem.remove('s1'), true);
  assert.equal(siphonSystem.remove('s1'), false);
  assert.deepEqual(remEvents, ['s1']);
  game.destroy();
});

test('Water flow uses delta time, conserves total water, never overshoots equilibrium, and ignores equal/reverse heads', () => {
  const { game, waterVessels, siphonSystem } = createSiphonHarness({
    vessels: [
      { id: 'src', x: 100, y: 100, currentLevel: 80, targetLevel: 50 },
      { id: 'dst', x: 200, y: 100, currentLevel: 20, targetLevel: 50 }
    ],
    siphons: [
      { id: 's1', sourceId: 'src', destinationId: 'dst', flowRate: 20, flowCoefficient: 0.5 }
    ]
  });

  const initialTotal = 80 + 20;

  // Step 1 (dt = 0.5s): head = 60, rate = min(20, 60 * 0.5) = 20 -> transfer = 10.
  game.step(0.5);
  assert.equal(waterVessels.get('src').getLevel(), 70);
  assert.equal(waterVessels.get('dst').getLevel(), 30);
  assert.equal(waterVessels.get('src').getLevel() + waterVessels.get('dst').getLevel(), initialTotal);
  assert.equal(siphonSystem.get('s1').getState(), SIPHON_STATES.FLOWING);

  // Step with huge dt = 10s must clamp at equilibrium (50, 50) without overshooting.
  game.step(10);
  assert.equal(waterVessels.get('src').getLevel(), 50);
  assert.equal(waterVessels.get('dst').getLevel(), 50);
  assert.equal(siphonSystem.get('s1').getState(), SIPHON_STATES.IDLE);

  // Equal levels produce no flow.
  game.step(1.0);
  assert.equal(waterVessels.get('src').getLevel(), 50);
  assert.equal(waterVessels.get('dst').getLevel(), 50);

  // Reverse head (src < dst) produces no reverse transfer.
  waterVessels.setLevel('src', 20);
  waterVessels.setLevel('dst', 75);
  game.step(1.0);
  assert.equal(waterVessels.get('src').getLevel(), 20);
  assert.equal(waterVessels.get('dst').getLevel(), 75);
  assert.equal(siphonSystem.get('s1').getState(), SIPHON_STATES.IDLE);

  game.destroy();
});

test('Flow respects source minimum, destination maximum, disabled vessels, and independence across multiple siphons', () => {
  const { game, waterVessels, siphonSystem } = createSiphonHarness({
    vessels: [
      // Siphon 1: source has minCapacity=20 (can only give 20), dest has maxCapacity=50 (can only accept 10).
      { id: 's1-src', x: 100, y: 100, minCapacity: 20, maxCapacity: 100, currentLevel: 80, targetLevel: 50 },
      { id: 's1-dst', x: 200, y: 100, minCapacity: 0, maxCapacity: 50, currentLevel: 40, targetLevel: 50 },
      // Siphon 2: independent active connection.
      { id: 's2-src', x: 100, y: 200, currentLevel: 60, targetLevel: 40 },
      { id: 's2-dst', x: 200, y: 200, currentLevel: 20, targetLevel: 40 },
      // Siphon 3: disabled destination vessel blocks flow.
      { id: 's3-src', x: 100, y: 300, currentLevel: 70, targetLevel: 50 },
      { id: 's3-dst', x: 200, y: 300, currentLevel: 10, targetLevel: 50, enabled: false }
    ],
    siphons: [
      { id: 'pipe-1', sourceId: 's1-src', destinationId: 's1-dst', flowRate: 50, flowCoefficient: 1 },
      { id: 'pipe-2', sourceId: 's2-src', destinationId: 's2-dst', flowRate: 10, flowCoefficient: 0.5 },
      { id: 'pipe-3', sourceId: 's3-src', destinationId: 's3-dst', flowRate: 20, flowCoefficient: 0.5 }
    ]
  });

  game.step(1.0);

  // pipe-1 stops at s1-dst maxCapacity (50), transferring exactly 10 (80->70, 40->50), then blocked.
  assert.equal(waterVessels.get('s1-src').getLevel(), 70);
  assert.equal(waterVessels.get('s1-dst').getLevel(), 50);
  assert.equal(siphonSystem.get('pipe-1').getState(), SIPHON_STATES.BLOCKED);
  assert.equal(siphonSystem.get('pipe-1').getBlockedReason(), 'destination-full');

  // pipe-2 transfers 10 independently (60->50, 20->30).
  assert.equal(waterVessels.get('s2-src').getLevel(), 50);
  assert.equal(waterVessels.get('s2-dst').getLevel(), 30);
  assert.equal(siphonSystem.get('pipe-2').getState(), SIPHON_STATES.FLOWING);

  // pipe-3 does not transfer into disabled vessel s3-dst.
  assert.equal(waterVessels.get('s3-src').getLevel(), 70);
  assert.equal(waterVessels.get('s3-dst').getLevel(), 10);
  assert.equal(siphonSystem.get('pipe-3').getState(), SIPHON_STATES.BLOCKED);
  assert.equal(siphonSystem.get('pipe-3').getBlockedReason(), 'vessel-disabled');

  game.destroy();
});

test('Flow events emit cleanly on transitions without duplicate starts/stops, and reset restores initial state', () => {
  const { game, events, waterVessels, siphonSystem } = createSiphonHarness({
    vessels: [
      { id: 'a', x: 100, y: 100, currentLevel: 60 },
      { id: 'b', x: 200, y: 100, currentLevel: 40 }
    ],
    siphons: [
      { id: 'eq', sourceId: 'a', destinationId: 'b', flowRate: 5, flowCoefficient: 0.5 }
    ]
  });

  const counts = {
    started: 0,
    updated: 0,
    stopped: 0,
    blocked: 0,
    completed: 0,
    reset: 0
  };
  events.on('waterFlow:started', () => { counts.started += 1; });
  events.on('waterFlow:updated', () => { counts.updated += 1; });
  events.on('waterFlow:stopped', () => { counts.stopped += 1; });
  events.on('waterFlow:blocked', () => { counts.blocked += 1; });
  events.on('waterFlow:completed', () => { counts.completed += 1; });
  events.on('siphon:reset', () => { counts.reset += 1; });

  // Step 1: 60->55, 40->45 (started once, updated once).
  game.step(1.0);
  assert.equal(counts.started, 1);
  assert.equal(counts.updated, 1);
  assert.equal(counts.completed, 0);

  // Step 2: 55->50, 45->50 (reaches equilibrium -> updated once more, completed once, stopped once).
  game.step(2.0);
  assert.equal(waterVessels.get('a').getLevel(), 50);
  assert.equal(waterVessels.get('b').getLevel(), 50);
  assert.equal(counts.started, 1);
  assert.equal(counts.updated, 2);
  assert.equal(counts.completed, 1);
  assert.equal(counts.stopped, 1);

  // Extra idle step emits nothing.
  game.step(1.0);
  assert.equal(counts.started, 1);
  assert.equal(counts.updated, 2);
  assert.equal(counts.completed, 1);
  assert.equal(counts.stopped, 1);

  // Reset restores initial enabled/idle state and emits siphon:reset.
  siphonSystem.setEnabled('eq', false);
  siphonSystem.reset();
  assert.equal(siphonSystem.get('eq').isEnabled(), true);
  assert.equal(siphonSystem.get('eq').getState(), SIPHON_STATES.IDLE);
  assert.equal(game.getState().systems.siphons.byId.eq.state, SIPHON_STATES.IDLE);
  assert.equal(counts.reset, 1);

  game.destroy();
});

test('SiphonLayer and WaterVesselLayer render flowing, idle, blocked, and disabled pipes without mutating state', () => {
  const { canvas, texts, ops } = createMockCanvas();
  const events = createEventBus();
  const waterVessels = createWaterVesselSystem({
    events,
    vessels: [
      { id: 'v1', x: 200, y: 150, currentLevel: 80 },
      { id: 'v2', x: 400, y: 150, currentLevel: 20 },
      { id: 'v3', x: 400, y: 300, currentLevel: 10, enabled: false }
    ]
  });
  const siphons = createSiphonSystem({
    waterVessels,
    events,
    siphons: [
      { id: 'flowing-pipe', sourceId: 'v1', destinationId: 'v2', flowRate: 10 },
      { id: 'blocked-pipe', sourceId: 'v1', destinationId: 'v3', flowRate: 10 },
      { id: 'disabled-pipe', sourceId: 'v2', destinationId: 'v3', flowRate: 10, enabled: false }
    ]
  });

  const renderer = createCanvasRenderer(canvas, {
    config: GAME_CONFIG,
    includeDefaultBackdrop: false
  });
  renderer.registerLayer('water', createSiphonLayer(), { id: 'world-siphons', order: -10 });
  renderer.registerLayer('water', createWaterVesselLayer(), { id: 'world-water-vessels', order: 0 });

  const game = createGame({
    config: GAME_CONFIG,
    events,
    systems: [waterVessels, siphons],
    renderer
  });

  game.init();
  game.start({ startLoop: false });
  game.step(0.5);

  const before = JSON.stringify(game.getState());
  renderer.render(game.getState(), 0);

  assert.equal(JSON.stringify(game.getState()), before);
  assert.ok(ops.includes('stroke'));
  assert.ok(ops.includes('fill'));
  assert.ok(texts.some((t) => t.text === '!'));
  assert.equal(SIPHON_CONFIG.defaultFlowCoefficient > 0, true);

  game.destroy();
});
