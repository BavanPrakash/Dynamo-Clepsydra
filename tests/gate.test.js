import test from 'node:test';
import assert from 'node:assert/strict';

import {
  GAME_CONFIG,
  createCamera,
  createEventBus,
  createGame,
  createInputController
} from '../src/core/index.js';
import { SIPHON_STATES, createGate, createPlayer } from '../src/entities/index.js';
import {
  createGateSystem,
  createInteractionSystem,
  createMovementSystem,
  createSiphonSystem,
  createWaterVesselSystem
} from '../src/systems/index.js';
import {
  createCanvasRenderer,
  createGateLayer,
  createSiphonLayer,
  createWaterVesselLayer
} from '../src/ui/index.js';

function createMockCanvas(width = 960, height = 540) {
  const ops = [];
  const noopGrad = () => ({ addColorStop() {} });
  const ctx = {
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    save() {
      ops.push('save');
    },
    restore() {
      ops.push('restore');
    },
    setTransform() {},
    translate() {},
    rotate() {},
    clearRect() {},
    fillRect() {
      ops.push('fillRect');
    },
    strokeRect() {
      ops.push('strokeRect');
    },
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
    createRadialGradient: noopGrad,
    createLinearGradient: noopGrad
  };
  return {
    canvas: {
      width,
      height,
      getContext: (type) => (type === '2d' ? ctx : null)
    },
    ops
  };
}

function createGateHarness({
  playerX = 300,
  playerY = 200,
  vessels = [
    { id: 'v-a', x: 200, y: 200, currentLevel: 80, targetLevel: 50 },
    { id: 'v-b', x: 400, y: 200, currentLevel: 20, targetLevel: 50 }
  ],
  siphons = [
    { id: 's-ab', sourceId: 'v-a', destinationId: 'v-b', flowRate: 20, flowCoefficient: 0.5 }
  ],
  gates = [],
  requireProximityForClick = true,
  withInteraction = true
} = {}) {
  const events = createEventBus();
  const input = createInputController();
  const camera = createCamera({ viewportWidth: 960, viewportHeight: 540 });
  const player = createPlayer({ x: playerX, y: playerY, speed: 200 });
  const movement = createMovementSystem({ player });
  const interaction = withInteraction ? createInteractionSystem({ player }) : null;
  const waterVessels = createWaterVesselSystem({ vessels, events });
  const siphonSystem = createSiphonSystem({ waterVessels, siphons, events });
  const gateSystem = createGateSystem({
    siphons: siphonSystem,
    interaction,
    camera,
    player,
    gates,
    config: { ...GAME_CONFIG.gate, requireProximityForClick },
    events
  });

  const systems = [movement, gateSystem];
  if (interaction) {
    systems.push(interaction);
  }
  systems.push(waterVessels, siphonSystem);

  const game = createGame({
    config: GAME_CONFIG,
    events,
    input,
    systems
  });

  game.init();
  game.start({ startLoop: false });

  return {
    game,
    events,
    input,
    camera,
    player,
    interaction,
    waterVessels,
    siphonSystem,
    gateSystem
  };
}

test('Gate entity initializes, validates configuration, tests hit boxes, and freezes snapshots', () => {
  assert.throws(() => createGate({ siphonIds: ['s1'] }), /non-empty string/);
  assert.throws(() => createGate({ id: 'g1', siphonIds: [] }), /at least one siphonId/);
  assert.throws(() => createGate({ id: 'g1', siphonIds: ['s1', 's1'] }), /Duplicate siphonId/);
  assert.throws(() => createGate({ id: 'g1', siphonIds: ['s1'], width: 0 }), /positive/);
  assert.throws(() => createGate({ id: 'g1', siphonIds: ['s1'], range: -5 }), /positive/);

  const gate = createGate({
    id: 'gate-main',
    name: 'Upper Sluice',
    x: 300,
    y: 200,
    width: 40,
    height: 40,
    siphonIds: ['s1', 's2'],
    open: false
  });

  assert.equal(gate.getId(), 'gate-main');
  assert.equal(gate.getName(), 'Upper Sluice');
  assert.deepEqual(gate.getSiphonIds(), ['s1', 's2']);
  assert.equal(gate.isOpen(), false);
  assert.equal(gate.isEnabled(), true);
  assert.equal(gate.containsPoint(315, 215), true);
  assert.equal(gate.containsPoint(325, 200), false);

  const snap = gate.getSnapshot();
  assert.ok(Object.isFrozen(snap));
  assert.ok(Object.isFrozen(snap.siphonIds));
  assert.throws(() => {
    snap.open = true;
  }, TypeError);
});

test('GateSystem validates registration, prevents duplicate/shared siphon ownership, and cleans up on removal', () => {
  const { game, interaction, siphonSystem, gateSystem } = createGateHarness({
    vessels: [
      { id: 'v1', x: 100, y: 100, currentLevel: 80 },
      { id: 'v2', x: 200, y: 100, currentLevel: 20 },
      { id: 'v3', x: 300, y: 100, currentLevel: 10 }
    ],
    siphons: [
      { id: 's1', sourceId: 'v1', destinationId: 'v2' },
      { id: 's2', sourceId: 'v2', destinationId: 'v3' }
    ]
  });

  gateSystem.register({ id: 'g1', x: 150, y: 100, siphonIds: ['s1', 's2'], open: false });
  assert.equal(gateSystem.has('g1'), true);
  assert.equal(interaction.has('gate:g1'), true);

  // Siphons immediately sync to closed gate state.
  assert.equal(siphonSystem.get('s1').isEnabled(), false);
  assert.equal(siphonSystem.get('s2').isEnabled(), false);

  assert.throws(() => gateSystem.register({ id: 'g1', siphonIds: ['s1'] }), /Duplicate gate id/);
  assert.throws(() => gateSystem.register({ id: 'g2', siphonIds: ['missing'] }), /missing siphon/);
  assert.throws(() => gateSystem.register({ id: 'g2', siphonIds: ['s1'] }), /already controlled by gate/);

  assert.equal(gateSystem.remove('g1'), true);
  assert.equal(gateSystem.remove('g1'), false);
  assert.equal(interaction.has('gate:g1'), false);
  game.destroy();
});

test('Opening and closing a gate controls connected siphon flow without directly mutating water levels', () => {
  const { game, waterVessels, siphonSystem, gateSystem } = createGateHarness({
    gates: [{ id: 'g1', x: 300, y: 200, siphonId: 's-ab', open: false }]
  });

  // Closed gate blocks flow completely.
  assert.equal(siphonSystem.get('s-ab').getState(), SIPHON_STATES.DISABLED);
  game.step(1.0);
  assert.equal(waterVessels.get('v-a').getLevel(), 80);
  assert.equal(waterVessels.get('v-b').getLevel(), 20);

  // Opening gate enables siphon, without immediately changing vessel levels before simulation step.
  gateSystem.open('g1');
  assert.equal(gateSystem.get('g1').isOpen(), true);
  assert.equal(siphonSystem.get('s-ab').isEnabled(), true);
  assert.equal(waterVessels.get('v-a').getLevel(), 80);
  assert.equal(waterVessels.get('v-b').getLevel(), 20);

  // Stepping simulation flows water conservatively from v-a to v-b.
  game.step(0.5);
  assert.equal(waterVessels.get('v-a').getLevel(), 70);
  assert.equal(waterVessels.get('v-b').getLevel(), 30);
  assert.equal(siphonSystem.get('s-ab').getState(), SIPHON_STATES.FLOWING);

  // Closing gate mid-flow stops further transfer immediately.
  gateSystem.close('g1');
  assert.equal(siphonSystem.get('s-ab').getState(), SIPHON_STATES.DISABLED);
  game.step(1.0);
  assert.equal(waterVessels.get('v-a').getLevel(), 70);
  assert.equal(waterVessels.get('v-b').getLevel(), 30);

  game.destroy();
});

test('Keyboard E interaction toggles nearby gate once per press and updates prompt text', () => {
  const { game, input, interaction, siphonSystem, gateSystem } = createGateHarness({
    playerX: 300,
    playerY: 220,
    gates: [{ id: 'g1', name: 'Main Sluice', x: 300, y: 200, range: 64, siphonId: 's-ab', open: false }]
  });

  game.step(0.016);
  assert.equal(interaction.getActiveTarget()?.id, 'gate:g1');
  assert.equal(interaction.getActiveTarget()?.prompt, 'Open Gate');

  // Fresh E press opens gate and flips prompt to "Close Gate".
  input.handleKeyDown('KeyE', false);
  game.step(0.016);
  assert.equal(gateSystem.get('g1').isOpen(), true);
  assert.equal(siphonSystem.get('s-ab').isEnabled(), true);
  assert.equal(interaction.getActiveTarget()?.prompt, 'Close Gate');

  // Holding E does not re-toggle.
  input.handleKeyDown('KeyE', true);
  game.step(0.25);
  assert.equal(gateSystem.get('g1').isOpen(), true);

  // Releasing and pressing E again closes gate.
  input.handleKeyUp('KeyE');
  game.step(0.25);
  input.handleKeyDown('KeyE', false);
  game.step(0.016);
  assert.equal(gateSystem.get('g1').isOpen(), false);
  assert.equal(interaction.getActiveTarget()?.prompt, 'Open Gate');

  game.destroy();
});

test('Mouse hover and left-click operate gates via Camera2D coordinates with proximity, pause, and disabled guards', () => {
  const { game, events, input, camera, player, gateSystem } = createGateHarness({
    playerX: 300,
    playerY: 220,
    requireProximityForClick: true,
    gates: [
      { id: 'g1', x: 300, y: 200, width: 34, height: 34, range: 64, siphonId: 's-ab', open: false }
    ]
  });

  const rejectedReasons = [];
  events.on('gate:rejected', (e) => rejectedReasons.push(e.reason));

  // Pan camera so world (300, 200) shifts on screen.
  camera.setPosition(480 + 50, 270 - 30);
  const screenPt = camera.worldToScreen(300, 200);

  // Hover highlights gate in state snapshot.
  input.handlePointerMove(screenPt.x, screenPt.y, true);
  game.step(0.016);
  assert.equal(game.getState().systems.gates.hoveredGateId, 'g1');
  assert.equal(game.getState().systems.gates.byId.g1.hovered, true);

  // Left-click within range toggles gate open.
  input.handlePointerDown(0, screenPt.x, screenPt.y, true);
  game.step(0.016);
  input.handlePointerUp(0, screenPt.x, screenPt.y, true);
  assert.equal(gateSystem.get('g1').isOpen(), true);

  // Move player out of range and click -> rejected with out-of-range.
  player.setPosition(100, 100);
  game.step(0.2);
  input.handlePointerDown(0, screenPt.x, screenPt.y, true);
  game.step(0.016);
  input.handlePointerUp(0, screenPt.x, screenPt.y, true);
  assert.equal(gateSystem.get('g1').isOpen(), true);
  assert.equal(rejectedReasons.includes('out-of-range'), true);

  // Move back in range, disable gate, and click -> rejected with disabled.
  player.setPosition(300, 220);
  gateSystem.setEnabled('g1', false);
  game.step(0.2);
  input.handlePointerDown(0, screenPt.x, screenPt.y, true);
  game.step(0.016);
  input.handlePointerUp(0, screenPt.x, screenPt.y, true);
  assert.equal(gateSystem.get('g1').isOpen(), true);
  assert.equal(rejectedReasons.includes('disabled'), true);

  // Pause prevents mouse clicks from operating gates.
  gateSystem.setEnabled('g1', true);
  game.pause();
  input.handlePointerDown(0, screenPt.x, screenPt.y, true);
  game.step(0.05);
  assert.equal(gateSystem.get('g1').isOpen(), true);

  game.destroy();
});

test('Gate events emit without duplicates on unchanged calls and reset restores initial open/enabled state', () => {
  const { game, events, siphonSystem, gateSystem } = createGateHarness({
    gates: [{ id: 'g1', x: 300, y: 200, siphonId: 's-ab', open: false, enabled: true }]
  });

  const counts = { opened: 0, closed: 0, stateChanged: 0, enabledChanged: 0, reset: 0 };
  events.on('gate:opened', () => { counts.opened += 1; });
  events.on('gate:closed', () => { counts.closed += 1; });
  events.on('gate:stateChanged', () => { counts.stateChanged += 1; });
  events.on('gate:enabledChanged', () => { counts.enabledChanged += 1; });
  events.on('gate:reset', () => { counts.reset += 1; });

  // Closing an already-closed gate emits no duplicate events.
  gateSystem.close('g1');
  assert.equal(counts.closed, 0);

  gateSystem.open('g1');
  gateSystem.open('g1');
  assert.equal(counts.opened, 1);
  assert.equal(counts.stateChanged, 1);

  gateSystem.setEnabled('g1', false);
  gateSystem.setEnabled('g1', false);
  assert.equal(counts.enabledChanged, 1);

  gateSystem.reset();
  assert.equal(gateSystem.get('g1').isOpen(), false);
  assert.equal(gateSystem.get('g1').isEnabled(), true);
  assert.equal(siphonSystem.get('s-ab').isEnabled(), false);
  assert.equal(counts.reset, 1);

  game.destroy();
});

test('GateLayer renders open, closed, hovered, and disabled gates without mutating state', () => {
  const { canvas, ops } = createMockCanvas();
  const { game, input, camera, waterVessels, siphonSystem, gateSystem } = createGateHarness({
    playerX: 250,
    playerY: 150,
    vessels: [
      { id: 'v1', x: 150, y: 150, currentLevel: 80 },
      { id: 'v2', x: 350, y: 150, currentLevel: 20 },
      { id: 'v3', x: 350, y: 300, currentLevel: 10 }
    ],
    siphons: [
      { id: 's1', sourceId: 'v1', destinationId: 'v2' },
      { id: 's2', sourceId: 'v2', destinationId: 'v3' }
    ],
    gates: [
      { id: 'g-open', x: 250, y: 150, siphonId: 's1', open: true, enabled: true },
      { id: 'g-disabled', x: 350, y: 225, siphonId: 's2', open: false, enabled: false }
    ]
  });

  const renderer = createCanvasRenderer(canvas, {
    config: GAME_CONFIG,
    camera,
    includeDefaultBackdrop: false
  });
  renderer.registerLayer('water', createSiphonLayer(), { id: 'world-siphons', order: -10 });
  renderer.registerLayer('water', createWaterVesselLayer(), { id: 'world-water-vessels', order: 0 });
  renderer.registerLayer('machinery', createGateLayer(), { id: 'world-gates', order: 10 });

  input.handlePointerMove(250, 150, true);
  game.step(0.1);

  const before = JSON.stringify(game.getState());
  renderer.render(game.getState(), 0);

  assert.equal(JSON.stringify(game.getState()), before);
  assert.equal(game.getState().systems.gates.byId['g-open'].hovered, true);
  assert.ok(ops.includes('fill'));
  assert.ok(ops.includes('stroke'));
  assert.equal(waterVessels.get('v1').getLevel() < 80, true);
  assert.equal(siphonSystem.get('s2').getState(), SIPHON_STATES.DISABLED);
  assert.equal(gateSystem.get('g-disabled').isEnabled(), false);

  game.destroy();
});

test('Post-init snapshots, siphonSystem.reset() synchronization, and removal cleanup remain consistent', () => {
  const events = createEventBus();
  const input = createInputController();
  const player = createPlayer({ x: 300, y: 200 });
  const movement = createMovementSystem({ player });
  const interaction = createInteractionSystem({ player });
  const waterVessels = createWaterVesselSystem({
    events,
    vessels: [
      { id: 'v1', x: 200, y: 200, currentLevel: 80 },
      { id: 'v2', x: 400, y: 200, currentLevel: 20 }
    ]
  });
  // Siphon initially enabled:true, while gate starts closed (open:false).
  const siphonSystem = createSiphonSystem({
    waterVessels,
    events,
    siphons: [{ id: 's1', sourceId: 'v1', destinationId: 'v2', enabled: true }]
  });
  const gateSystem = createGateSystem({
    siphons: siphonSystem,
    interaction,
    player,
    events,
    gates: [{ id: 'g1', x: 300, y: 200, siphonId: 's1', open: false }]
  });

  const game = createGame({
    config: GAME_CONFIG,
    events,
    input,
    systems: [movement, gateSystem, interaction, waterVessels, siphonSystem]
  });

  // Immediately after init() (before any step), all slices reflect closed gate -> disabled siphon.
  game.init();
  const initSnap = game.getState();
  assert.equal(initSnap.systems.gates.byId.g1.open, false);
  assert.equal(initSnap.systems.siphons.byId.s1.enabled, false);
  assert.equal(initSnap.systems.siphons.byId.s1.state, SIPHON_STATES.DISABLED);
  assert.equal(initSnap.systems.interaction.activeTarget.id, 'gate:g1');
  assert.equal(initSnap.systems.interaction.activeTarget.prompt, 'Open Gate');

  // Calling siphonSystem.reset() independently keeps s1 aligned with closed gate g1.
  siphonSystem.reset();
  assert.equal(siphonSystem.get('s1').isEnabled(), false);
  assert.equal(game.getState().systems.siphons.byId.s1.enabled, false);

  // Removing a closed gate restores its controlled siphon to enabled:true.
  assert.equal(gateSystem.remove('g1'), true);
  assert.equal(siphonSystem.get('s1').isEnabled(), true);

  // Removing a siphon referenced by a gate is safe and does not throw.
  gateSystem.register({ id: 'g2', x: 300, y: 200, siphonId: 's1', open: false });
  assert.equal(siphonSystem.remove('s1'), true);
  assert.doesNotThrow(() => gateSystem.open('g2'));

  game.destroy();
});

test('Multi-siphon gate controls multiple routes simultaneously and mouse cooldown/same-frame prompt work', () => {
  const { game, events, input, waterVessels, siphonSystem, gateSystem } = createGateHarness({
    playerX: 300,
    playerY: 220,
    vessels: [
      { id: 'v1', x: 100, y: 200, currentLevel: 80 },
      { id: 'v2', x: 300, y: 200, currentLevel: 40 },
      { id: 'v3', x: 500, y: 200, currentLevel: 10 }
    ],
    siphons: [
      { id: 's1', sourceId: 'v1', destinationId: 'v2', flowRate: 10, flowCoefficient: 0.5 },
      { id: 's2', sourceId: 'v2', destinationId: 'v3', flowRate: 10, flowCoefficient: 0.5 }
    ],
    gates: [
      { id: 'g-multi', x: 300, y: 200, range: 64, siphonIds: ['s1', 's2'], open: false }
    ],
    requireProximityForClick: false
  });

  const rejected = [];
  events.on('gate:rejected', (e) => rejected.push(e.reason));

  // Mouse click toggles multi-siphon gate open and updates interaction prompt on the SAME frame.
  input.handlePointerDown(0, 300, 200, true);
  game.step(0.5);
  input.handlePointerUp(0, 300, 200, true);

  assert.equal(gateSystem.get('g-multi').isOpen(), true);
  assert.equal(game.getState().systems.interaction.activeTarget.prompt, 'Close Gate');
  assert.equal(siphonSystem.get('s1').getState(), SIPHON_STATES.FLOWING);
  assert.equal(siphonSystem.get('s2').getState(), SIPHON_STATES.FLOWING);

  // Total water conserved across all 3 vessels.
  const totalWater =
    waterVessels.get('v1').getLevel() +
    waterVessels.get('v2').getLevel() +
    waterVessels.get('v3').getLevel();
  assert.ok(Math.abs(totalWater - 130) < 1e-9);

  // Immediate click within cooldown (0.15s) rejects cleanly.
  input.handlePointerDown(0, 300, 200, true);
  game.step(0.05);
  input.handlePointerUp(0, 300, 200, true);
  assert.equal(rejected.includes('cooldown'), true);
  assert.equal(gateSystem.get('g-multi').isOpen(), true);

  game.destroy();
});
