import test from 'node:test';
import assert from 'node:assert/strict';

import {
  GAME_CONFIG,
  createCamera,
  createEventBus,
  createGame,
  createInputController
} from '../src/core/index.js';
import { createPlayer } from '../src/entities/index.js';
import {
  createGateSystem,
  createInteractionSystem,
  createSiphonSystem,
  createWaterVesselSystem
} from '../src/systems/index.js';

function createRegistryHarness() {
  const events = createEventBus();
  const input = createInputController(GAME_CONFIG.inputBindings);
  const camera = createCamera({
    viewportWidth: GAME_CONFIG.canvasWidth,
    viewportHeight: GAME_CONFIG.canvasHeight
  });
  const player = createPlayer(GAME_CONFIG.player);
  const interaction = createInteractionSystem({ player });
  const waterVessels = createWaterVesselSystem({ events });
  const siphons = createSiphonSystem({ waterVessels, events });
  const gates = createGateSystem({ siphons, interaction, camera, player, events });

  const game = createGame({
    config: GAME_CONFIG,
    input,
    events,
    systems: [waterVessels, siphons, interaction, gates]
  });
  game.init();
  game.start({ startLoop: false });

  return { events, input, camera, player, interaction, waterVessels, siphons, gates, game };
}

test('empty and repeated clear operations succeed safely across all four registries', () => {
  const { interaction, waterVessels, siphons, gates, game } = createRegistryHarness();

  assert.equal(gates.clear(), 0);
  assert.equal(siphons.clear(), 0);
  assert.equal(waterVessels.clear(), 0);
  assert.equal(interaction.clear(), 0);

  // Repeated clears remain idempotent and error-free
  assert.equal(gates.clear(), 0);
  assert.equal(siphons.clear(), 0);
  assert.equal(waterVessels.clear(), 0);
  assert.equal(interaction.clear(), 0);

  assert.equal(gates.getSnapshot().count, 0);
  assert.equal(siphons.getSnapshot().count, 0);
  assert.equal(waterVessels.getSnapshot().count, 0);
  assert.equal(interaction.getState().registeredCount, 0);

  game.destroy();
});

test('loadMany registers multiple entities, updates snapshots/state, and rejects invalid or duplicate entries', () => {
  const { interaction, waterVessels, siphons, gates, game } = createRegistryHarness();

  assert.throws(() => waterVessels.loadMany('invalid'), TypeError);
  assert.throws(() => siphons.loadMany(null), TypeError);
  assert.throws(() => gates.loadMany({}), TypeError);
  assert.throws(() => interaction.loadMany(42), TypeError);

  const loadedVessels = waterVessels.loadMany([
    { id: 'v1', x: 200, y: 150, currentLevel: 80, targetLevel: 50 },
    { id: 'v2', x: 400, y: 150, currentLevel: 20, targetLevel: 50 },
    { id: 'v3', x: 600, y: 150, currentLevel: 50, targetLevel: 50 }
  ]);
  assert.equal(loadedVessels.length, 3);
  assert.equal(waterVessels.getSnapshot().count, 3);
  assert.equal(game.getState().systems.waterVessels.count, 3);
  assert.ok(waterVessels.has('v1') && waterVessels.has('v2') && waterVessels.has('v3'));

  // Duplicate ID rejection against existing registry
  assert.throws(
    () => waterVessels.loadMany([{ id: 'v2', x: 100, y: 100 }]),
    /Duplicate water vessel id/
  );

  const loadedSiphons = siphons.loadMany([
    { id: 's1', sourceId: 'v1', destinationId: 'v2', flowRate: 10, enabled: true },
    { id: 's2', sourceId: 'v2', destinationId: 'v3', flowRate: 8, enabled: true }
  ]);
  assert.equal(loadedSiphons.length, 2);
  assert.equal(siphons.getSnapshot().count, 2);
  assert.throws(
    () => siphons.loadMany([{ id: 's1', sourceId: 'v1', destinationId: 'v2', flowRate: 5 }]),
    /Duplicate siphon id/
  );

  const loadedInteractables = interaction.loadMany([
    { id: 'i1', x: 480, y: 405, range: 64, name: 'Valve 1', prompt: 'Inspect' },
    { id: 'i2', x: 520, y: 405, range: 64, name: 'Valve 2', prompt: 'Inspect' }
  ]);
  assert.equal(loadedInteractables.length, 2);
  assert.equal(interaction.getState().registeredCount, 2);
  assert.throws(
    () => interaction.loadMany([{ id: 'i1', x: 480, y: 405 }]),
    /Duplicate interactable id/
  );

  const loadedGates = gates.loadMany([
    { id: 'g1', x: 300, y: 150, siphonIds: ['s1'], open: false },
    { id: 'g2', x: 500, y: 150, siphonIds: ['s2'], open: true }
  ]);
  assert.equal(loadedGates.length, 2);
  assert.equal(gates.getSnapshot().count, 2);
  assert.equal(gates.getSnapshot().openCount, 1);
  // Gate interactables are added cleanly alongside existing interactables (2 + 2 = 4)
  assert.equal(interaction.list().length, 4);
  assert.equal(interaction.has('gate:g1'), true);
  assert.equal(interaction.has('gate:g2'), true);
  assert.throws(
    () => gates.loadMany([{ id: 'g1', x: 300, y: 150, siphonIds: ['s1'] }]),
    /Duplicate gate id/
  );

  // Batch replace option swaps collections cleanly
  interaction.loadMany([{ id: 'i3', x: 480, y: 405, name: 'New Panel' }], { replace: true });
  assert.equal(interaction.list().length, 1);
  assert.equal(interaction.has('i1'), false);
  assert.equal(interaction.has('i3'), true);

  game.destroy();
});

test('dependency-ordered clear removes gate interactables, restores siphons, clears ownership, and leaves zero stale references', () => {
  const { events, input, player, interaction, waterVessels, siphons, gates, game } =
    createRegistryHarness();

  waterVessels.loadMany([
    { id: 'src', x: 250, y: 200, currentLevel: 90, targetLevel: 50 },
    { id: 'dst', x: 550, y: 200, currentLevel: 10, targetLevel: 50 }
  ]);
  siphons.loadMany([
    { id: 's-main', sourceId: 'src', destinationId: 'dst', flowRate: 20, enabled: true },
    { id: 's-aux', sourceId: 'dst', destinationId: 'src', flowRate: 10, enabled: true }
  ]);
  interaction.register({
    id: 'prop-switch',
    x: 480,
    y: 405,
    range: 80,
    name: 'Switch',
    onInteract: () => ({ success: true })
  });
  gates.loadMany([
    { id: 'g-main', x: 400, y: 200, siphonIds: ['s-main'], open: false },
    { id: 'g-aux', x: 400, y: 260, siphonIds: ['s-aux'], open: false }
  ]);

  // Closed gates disable controlled siphons
  assert.equal(siphons.get('s-main').isEnabled(), false);
  assert.equal(siphons.get('s-aux').isEnabled(), false);
  assert.equal(interaction.has('gate:g-main'), true);
  assert.equal(interaction.has('gate:g-aux'), true);

  // Advance one step so interaction selects prop-switch as active target
  game.step(0.05);
  assert.equal(interaction.getActiveTarget().id, 'prop-switch');

  const gateRemovedEvents = [];
  events.on('gate:removed', (p) => gateRemovedEvents.push(p.gateId));

  // Step 1 dependency clear: gates -> clears gate interactables, releases siphon ownership, restores siphons
  assert.equal(gates.clear(), 2);
  assert.deepEqual(gateRemovedEvents, ['g-main', 'g-aux']);
  assert.equal(gates.getSnapshot().count, 0);
  assert.equal(game.getState().systems.gates.count, 0);
  assert.equal(interaction.has('gate:g-main'), false);
  assert.equal(interaction.has('gate:g-aux'), false);
  // Non-gate interactable remains intact until interaction.clear()
  assert.equal(interaction.has('prop-switch'), true);
  // Siphons restored to enabled on gate removal (default restoreSiphonOnRemove: true)
  assert.equal(siphons.get('s-main').isEnabled(), true);
  assert.equal(siphons.get('s-aux').isEnabled(), true);

  // Ownership is cleared: a new gate can immediately claim 's-main' without ownership conflict
  const replacementGate = gates.register({ id: 'g-new', x: 400, y: 200, siphonIds: ['s-main'], open: true });
  assert.equal(replacementGate.isOpen(), true);
  assert.equal(gates.clear(), 1);

  // Step 2 & 3 & 4 dependency clear: siphons -> waterVessels -> interaction
  assert.equal(siphons.clear(), 2);
  assert.equal(siphons.getSnapshot().count, 0);
  assert.equal(game.getState().systems.siphons.count, 0);

  assert.equal(waterVessels.clear(), 2);
  assert.equal(waterVessels.getSnapshot().count, 0);
  assert.equal(game.getState().systems.waterVessels.count, 0);

  assert.equal(interaction.clear(), 1);
  assert.equal(interaction.list().length, 0);
  assert.equal(interaction.getActiveTarget(), null);
  assert.equal(game.getState().systems.interaction.registeredCount, 0);

  // Stepping simulation and pressing E after clear updates/interacts with nothing (no stale references)
  input.handleKeyDown('KeyE', false);
  game.step(0.5);
  input.handleKeyUp('KeyE');
  assert.equal(waterVessels.getSnapshot().count, 0);
  assert.equal(siphons.getSnapshot().count, 0);
  assert.equal(gates.getSnapshot().count, 0);
  assert.equal(interaction.getActiveTarget(), null);

  // Re-registering fresh chamber entities via single-entity & batch APIs works normally
  waterVessels.register({ id: 'fresh-a', x: 200, y: 200, currentLevel: 70, targetLevel: 50 });
  waterVessels.register({ id: 'fresh-b', x: 400, y: 200, currentLevel: 30, targetLevel: 50 });
  siphons.register({ id: 'fresh-s', sourceId: 'fresh-a', destinationId: 'fresh-b', flowRate: 20, enabled: false });
  gates.register({ id: 'fresh-g', x: 480, y: 405, range: 80, siphonIds: ['fresh-s'], open: false });

  player.setPosition(480, 405);
  game.step(0.05);
  input.handleKeyDown('KeyE', false);
  game.step(0.05);
  input.handleKeyUp('KeyE');
  game.step(0.5);

  assert.equal(gates.get('fresh-g').isOpen(), true);
  assert.equal(siphons.get('fresh-s').isEnabled(), true);
  assert.ok(waterVessels.get('fresh-a').getLevel() < 70);
  assert.ok(waterVessels.get('fresh-b').getLevel() > 30);

  game.destroy();
});
