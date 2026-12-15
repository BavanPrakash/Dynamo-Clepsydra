import test from 'node:test';
import assert from 'node:assert/strict';

import {
  GAME_CONFIG,
  GAME_MODES,
  createEventBus,
  createGame,
  createGameState
} from '../src/core/index.js';
import { createPlayer } from '../src/entities/index.js';
import {
  createCameraFollowSystem,
  createEnergyManager,
  createFlywheelSystem,
  createGateSystem,
  createInteractionSystem,
  createMovementSystem,
  createProgressionSystem,
  createPuzzleSystem,
  createShadowSystem,
  createSiphonSystem,
  createTorqueSystem,
  createWaterVesselSystem
} from '../src/systems/index.js';
import { createLevelLoader, normalizeLevelDefinition } from '../src/levels/index.js';
import { DEFAULT_WORLD_LAYOUT } from '../src/ui/index.js';
import {
  DEFAULT_CHAMBER_INTERACTABLES,
  DEFAULT_DEMO_GATES,
  DEFAULT_DEMO_PUZZLE,
  DEFAULT_DEMO_SIPHONS,
  DEFAULT_DEMO_VESSELS,
  bootstrapGame
} from '../src/main.js';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k)
  };
}

function createFakeDomEnv() {
  const noop = () => {};
  const surfaces = [];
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
  const fakeDoc = {
    getElementById: (id) => (id === GAME_CONFIG.canvasId ? fakeCanvas : null),
    createElement: (tag) => {
      if (tag !== 'canvas') {
        return null;
      }
      const surf = {
        width: 0,
        height: 0,
        getContext: (t) => (t === '2d' ? fakeCtx : null)
      };
      surfaces.push(surf);
      return surf;
    }
  };
  const fakeCanvas = {
    width: 960,
    height: 540,
    dataset: {},
    style: {},
    ownerDocument: fakeDoc,
    addEventListener: noop,
    removeEventListener: noop,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 960, height: 540 }),
    getContext: (type) => (type === '2d' ? fakeCtx : null)
  };
  const fakeWin = {
    devicePixelRatio: 1,
    addEventListener: noop,
    removeEventListener: noop,
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: noop
  };

  return { fakeDoc, fakeWin, surfaces };
}

function withMockRaf(fn) {
  const prevRaf = globalThis.requestAnimationFrame;
  const prevCancelRaf = globalThis.cancelAnimationFrame;
  globalThis.requestAnimationFrame = () => 1;
  globalThis.cancelAnimationFrame = () => {};
  try {
    return fn();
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
}

function makeLevel2Definition() {
  return {
    number: 2,
    id: 'level-2-silted-siphon',
    name: 'The Silted Siphon',
    subtitle: 'Expanded Conduit Vault',
    worldLayout: {
      id: 'layout-level-2',
      worldBounds: { minX: 0, minY: 0, maxX: 1280, maxY: 720 },
      structures: {
        platforms: [{ x: 300, y: 260, width: 120, height: 140 }],
        pillars: [{ id: 'p-center', x: 640, y: 360, size: 40 }]
      },
      machinery: {
        stator: { x: 640, y: 360, radius: 48 },
        coils: [{ x: 520, y: 300 }]
      }
    },
    player: { spawnX: 180, spawnY: 500, facingX: 1, facingY: 0 },
    flywheel: { initialEnergy: 35 },
    torque: { enabled: true, warningThreshold: 55, epicenterX: 640, epicenterY: 360 },
    shadow: { enabled: false, worldBounds: { minX: 60, minY: 50, maxX: 1220, maxY: 670 } },
    vessels: [
      { id: 'l2-north', x: 320, y: 180, currentLevel: 80, targetLevel: 50, enabled: true },
      { id: 'l2-south', x: 860, y: 180, currentLevel: 20, targetLevel: 50, enabled: true }
    ],
    siphons: [
      { id: 'l2-siphon', sourceId: 'l2-north', destinationId: 'l2-south', flowRate: 12, enabled: true }
    ],
    gates: [
      { id: 'l2-gate', x: 590, y: 180, siphonIds: ['l2-siphon'], open: false, enabled: true }
    ],
    interactables: [
      {
        id: 'l2-exit',
        type: 'exit',
        x: 1120,
        y: 360,
        range: 70,
        name: 'Vault Exit',
        prompt: 'Inspect Exit',
        onInteract: () => ({ success: true, message: 'Exit Sealed' })
      }
    ],
    puzzle: {
      id: 'level-2-puzzle',
      name: 'Silted Equilibrium',
      objectives: [
        {
          id: 'open-l2-gate',
          title: 'Open Sluice',
          conditions: [{ type: 'gateState', gateId: 'l2-gate', open: true }]
        },
        {
          id: 'sync-l2-basins',
          title: 'Synchronize Basins',
          dependsOn: ['open-l2-gate'],
          conditions: [
            { type: 'vesselSynchronized', vesselId: 'l2-north' },
            { type: 'vesselSynchronized', vesselId: 'l2-south' }
          ]
        }
      ],
      failureConditions: [{ type: 'torqueSpikeLimit', value: 2 }]
    }
  };
}

function makeLevel3SameSizeDistinctLayout() {
  return {
    number: 3,
    id: 'level-3-counterweight-vault',
    name: 'The Counterweight Vault',
    worldLayout: {
      id: 'layout-level-3',
      worldBounds: { minX: 0, minY: 0, maxX: 960, maxY: 540 },
      structures: {
        platforms: [{ x: 416, y: 200, width: 128, height: 140 }],
        pillars: []
      }
    },
    player: { spawnX: 480, spawnY: 420, facingX: 0, facingY: -1 },
    flywheel: { initialEnergy: 10 },
    torque: { enabled: false },
    shadow: { enabled: true },
    vessels: [{ id: 'l3-core', x: 480, y: 160, currentLevel: 50, targetLevel: 50, enabled: true }],
    siphons: [],
    gates: [],
    interactables: [],
    puzzle: {
      id: 'level-3-puzzle',
      name: 'Counterweight Check',
      objectives: [
        {
          id: 'l3-charge',
          title: 'Charge Core',
          conditions: [{ type: 'flywheelEnergy', minEnergy: 40 }]
        }
      ]
    }
  };
}

test('normalizeLevelDefinition validates schemas, unknown keys, cross-references, and puzzle definitions before mutation', () => {
  const valid = normalizeLevelDefinition(makeLevel2Definition());
  assert.equal(valid.number, 2);
  assert.equal(valid.worldLayout.id, 'layout-level-2');
  assert.deepEqual(valid.camera.worldBounds, { minX: 0, minY: 0, maxX: 1280, maxY: 720 });
  assert.deepEqual(valid.shadow.worldBounds, { minX: 60, minY: 50, maxX: 1220, maxY: 670 });
  assert.equal(valid.obstacles.length, 2); // 1 pillar + 1 turbine-core derived from worldLayout

  assert.throws(() => normalizeLevelDefinition(null), TypeError);
  assert.throws(() => normalizeLevelDefinition({ number: 0, id: 'bad' }), RangeError);
  assert.throws(() => normalizeLevelDefinition({ number: 9, id: 'bad' }), RangeError);
  assert.throws(() => normalizeLevelDefinition({ number: 1, id: 'bad', unknownField: true }), RangeError);
  assert.throws(
    () => normalizeLevelDefinition({ number: 1, id: 'bad', flywheel: { initialEnergy: 999 } }),
    RangeError
  );
  assert.throws(
    () => normalizeLevelDefinition({ number: 1, id: 'bad', torque: { misspelledKey: 1 } }),
    RangeError
  );
  assert.throws(
    () =>
      normalizeLevelDefinition({
        number: 1,
        id: 'bad-siphon',
        vessels: [{ id: 'v1', x: 100, y: 100 }],
        siphons: [{ id: 's1', sourceId: 'v1', destinationId: 'missing-vessel', flowRate: 5 }]
      }),
    /missing destination vessel/
  );
  assert.throws(
    () =>
      normalizeLevelDefinition({
        number: 1,
        id: 'shared-siphon-gates',
        vessels: [
          { id: 'v1', x: 100, y: 100 },
          { id: 'v2', x: 200, y: 100 }
        ],
        siphons: [{ id: 's1', sourceId: 'v1', destinationId: 'v2', flowRate: 5 }],
        gates: [
          { id: 'g1', x: 150, y: 100, siphonIds: ['s1'] },
          { id: 'g2', x: 150, y: 160, siphonIds: ['s1'] }
        ]
      }),
    /claimed by multiple gates/
  );
  assert.throws(
    () =>
      normalizeLevelDefinition({
        number: 1,
        id: 'interactable-collision',
        vessels: [
          { id: 'v1', x: 100, y: 100 },
          { id: 'v2', x: 200, y: 100 }
        ],
        siphons: [{ id: 's1', sourceId: 'v1', destinationId: 'v2', flowRate: 5 }],
        gates: [{ id: 'g1', x: 150, y: 100, siphonIds: ['s1'] }],
        interactables: [{ id: 'gate:g1', x: 150, y: 100 }]
      }),
    /conflicts with an explicit interactable/
  );
});

test('bootstrapGame preserves original demo as Level 1 and enforces sequential progression across level switches', () => {
  const { fakeDoc, fakeWin } = createFakeDomEnv();
  const storage = createMemoryStorage();
  const level2 = makeLevel2Definition();
  const level3 = makeLevel3SameSizeDistinctLayout();

  withMockRaf(() => {
    const instance = bootstrapGame({
      doc: fakeDoc,
      win: fakeWin,
      levels: [level2, level3],
      progressionOptions: { storage }
    });

    // Original demo preserved as active Level 1
    assert.equal(instance.levelLoader.getCurrentLevel().number, 1);
    assert.deepEqual(instance.worldLayers.getLayout(), DEFAULT_WORLD_LAYOUT);
    assert.equal(instance.waterVessels.getSnapshot().count, DEFAULT_DEMO_VESSELS.length);
    assert.equal(instance.siphons.getSnapshot().count, DEFAULT_DEMO_SIPHONS.length);
    assert.equal(instance.gates.getSnapshot().count, DEFAULT_DEMO_GATES.length);
    assert.equal(instance.puzzle.getSnapshot().id, DEFAULT_DEMO_PUZZLE.id);
    assert.equal(instance.torque.isEnabled(), false);

    // Locked Level 2 must reject cleanly without corrupting Level 1
    assert.throws(() => instance.loadLevel(2), RangeError);
    assert.equal(instance.progression.getSnapshot().currentLevel, 1);
    assert.equal(instance.waterVessels.getSnapshot().count, DEFAULT_DEMO_VESSELS.length);
    assert.equal(instance.puzzle.getSnapshot().id, DEFAULT_DEMO_PUZZLE.id);

    // Complete Level 1 genuinely -> unlocks Level 2, keeps Level 3 locked
    instance.input.handleKeyDown('Space', false);
    instance.game.step(1.5); // charges flywheel >= 25%
    instance.input.handleKeyUp('Space');
    instance.gates.open('demo-gate-upper');
    instance.game.step(12.0); // upper basins equalize
    instance.interaction.interactWith('chamber-turbine-core');
    assert.equal(instance.puzzle.isCompleted(), true);
    assert.equal(instance.progression.getSnapshot().unlockedLevel, 2);

    // Locked Level 3 still cannot be skipped to
    assert.throws(() => instance.loadLevel(3), RangeError);

    // Load Level 2 directly from Level 1 terminal completion state -> switches cleanly & resumes RUNNING
    const loaded2 = instance.loadLevel(2);
    assert.equal(loaded2.number, 2);
    assert.equal(instance.game.getState().mode, GAME_MODES.RUNNING);
    assert.equal(instance.progression.getSnapshot().currentLevel, 2);
    assert.deepEqual(instance.player.getPosition(), { x: 180, y: 500 });
    assert.deepEqual(instance.player.getFacing(), { x: 1, y: 0 });
    assert.deepEqual(instance.cameraSystem.getWorldBounds(), { minX: 0, minY: 0, maxX: 1280, maxY: 720 });
    assert.equal(instance.flywheel.getEnergy(), 35);
    assert.equal(instance.torque.isEnabled(), true);
    assert.equal(instance.torque.getConfig().warningThreshold, 55);
    assert.equal(instance.shadow.isEnabled(), false);
    assert.deepEqual(instance.shadow.getWorldBounds(), { minX: 60, minY: 50, maxX: 1220, maxY: 670 });
    assert.equal(instance.waterVessels.has('l2-north'), true);
    assert.equal(instance.waterVessels.has('demo-vessel-west'), false);
    assert.equal(instance.gates.has('l2-gate'), true);
    assert.equal(instance.interaction.has('l2-exit'), true);
    assert.equal(instance.interaction.has('chamber-turbine-core'), false);
    assert.equal(instance.puzzle.getSnapshot().id, 'level-2-puzzle');
    assert.equal(instance.puzzle.isCompleted(), false);
    assert.equal(instance.worldLayers.getLayout().id, 'layout-level-2');

    // Verify rendered surface updated to 1280x720 with no stale Level 1 floor cache
    assert.equal(instance.renderer.getOrCreateSurface('world:floor', 1280, 720).width, 1280);

    // Complete Level 2 and confirm progression persistence unlocks Level 3
    instance.gates.open('l2-gate');
    instance.game.step(12.0);
    assert.equal(instance.puzzle.isCompleted(), true);
    assert.equal(instance.progression.getSnapshot().unlockedLevel, 3);
    assert.deepEqual(instance.progression.getSnapshot().completedLevels, [1, 2]);

    instance.loadLevel(3);
    assert.equal(instance.worldLayers.getLayout().id, 'layout-level-3');
    assert.equal(instance.torque.isEnabled(), false);
    assert.equal(instance.shadow.isEnabled(), true);

    instance.destroy();
  });
});

test('Repeated switching preserves EventBus listener counts, world cache coherence, and current level across restarts', () => {
  const { fakeDoc, fakeWin } = createFakeDomEnv();
  const storage = createMemoryStorage();
  storage.setItem(
    'dynamo-clepsydra:progression',
    JSON.stringify({ version: 1, unlockedLevel: 3, completedLevels: [1, 2] })
  );

  withMockRaf(() => {
    const instance = bootstrapGame({
      doc: fakeDoc,
      win: fakeWin,
      levels: [makeLevel2Definition(), makeLevel3SameSizeDistinctLayout()],
      progressionOptions: { storage }
    });

    const baselineCounts = {
      flywheelReset: instance.events.listenerCount('flywheel:reset'),
      siphonReset: instance.events.listenerCount('siphon:reset'),
      puzzleCompleted: instance.events.listenerCount('puzzle:completed'),
      vesselChanged: instance.events.listenerCount('vessel:levelChanged'),
      torqueWarning: instance.events.listenerCount('torque:warningStarted'),
      torqueDisabled: instance.events.listenerCount('torque:disabled')
    };

    for (let i = 0; i < 8; i += 1) {
      const targetNum = (i % 3) + 1;
      instance.loadLevel(targetNum);
      instance.game.step(0.05);
    }

    // Load Level 2, charge & move away from spawn, then restart via game.restart()
    instance.loadLevel(2);
    assert.equal(instance.progression.getSnapshot().currentLevel, 2);
    instance.player.setPosition(250, 480);
    instance.input.handleKeyDown('Space', false);
    instance.game.step(0.5);
    instance.input.handleKeyUp('Space');
    assert.ok(instance.flywheel.getEnergy() > 35);

    instance.restart();

    // Restart stays on Level 2, keeps progression intact, and restores Level 2 initial config
    assert.equal(instance.progression.getSnapshot().currentLevel, 2);
    assert.deepEqual(instance.progression.getSnapshot().completedLevels, [1, 2]);
    assert.deepEqual(instance.player.getPosition(), { x: 180, y: 500 });
    assert.equal(instance.flywheel.getEnergy(), 35);
    assert.equal(instance.torque.isEnabled(), true);
    assert.equal(instance.waterVessels.has('l2-north'), true);
    assert.equal(instance.puzzle.getSnapshot().id, 'level-2-puzzle');

    assert.equal(instance.events.listenerCount('flywheel:reset'), baselineCounts.flywheelReset);
    assert.equal(instance.events.listenerCount('siphon:reset'), baselineCounts.siphonReset);
    assert.equal(instance.events.listenerCount('puzzle:completed'), baselineCounts.puzzleCompleted);
    assert.equal(instance.events.listenerCount('vessel:levelChanged'), baselineCounts.vesselChanged);
    assert.equal(instance.events.listenerCount('torque:warningStarted'), baselineCounts.torqueWarning);
    assert.equal(instance.events.listenerCount('torque:disabled'), baselineCounts.torqueDisabled);

    instance.destroy();
  });
});

test('LevelLoader rolls back cleanly to previous active level when mid-load registration fails partially', () => {
  const events = createEventBus();
  const player = createPlayer(GAME_CONFIG.player);
  const movement = createMovementSystem({ player });
  const flywheel = createFlywheelSystem({ events });
  const energyManager = createEnergyManager({ flywheel, events });
  const waterVessels = createWaterVesselSystem({ events });
  const siphons = createSiphonSystem({ waterVessels, events });
  const realInteraction = createInteractionSystem({ player });
  const gates = createGateSystem({ siphons, interaction: realInteraction, player, events });
  const torque = createTorqueSystem({ flywheel, energyManager, player, events });
  const shadow = createShadowSystem({ player, events });
  const puzzle = createPuzzleSystem({
    systems: {
      player,
      interaction: realInteraction,
      flywheel,
      energyManager,
      waterVessels,
      siphons,
      gates,
      torque,
      shadow
    },
    events
  });
  const progression = createProgressionSystem({
    events,
    storage: createMemoryStorage()
  });

  // Unlock Level 2 in progression
  progression.completeCurrentLevel();

  let failNextLoad = false;
  const wrappedInteraction = {
    ...realInteraction,
    loadMany(entries, opts) {
      if (failNextLoad) {
        failNextLoad = false;
        // Simulate partial mutation failing once after earlier systems already registered Level 2
        throw new Error('Injected interaction loadMany failure');
      }
      return realInteraction.loadMany(entries, opts);
    }
  };

  let activeLayout = DEFAULT_WORLD_LAYOUT;
  const cameraFollow = createCameraFollowSystem({
    camera: {
      setBounds() {},
      setPosition() {},
      update() {},
      resetShake() {},
      getState: () => ({ x: 480, y: 270 })
    },
    target: player
  });

  const level1 = {
    number: 1,
    id: 'level-1-safe',
    name: 'Safe Level 1',
    flywheel: { initialEnergy: 15 },
    vessels: DEFAULT_DEMO_VESSELS,
    siphons: DEFAULT_DEMO_SIPHONS,
    gates: DEFAULT_DEMO_GATES,
    interactables: DEFAULT_CHAMBER_INTERACTABLES,
    puzzle: DEFAULT_DEMO_PUZZLE
  };
  const level2 = makeLevel2Definition();

  const loader = createLevelLoader({
    levels: [level1, level2],
    initialLevelNumber: 1,
    events,
    progression,
    player,
    movement,
    cameraSystem: cameraFollow,
    flywheel,
    energyManager,
    waterVessels,
    siphons,
    gates,
    interaction: wrappedInteraction,
    torque,
    shadow,
    puzzle,
    setWorldLayout: (layout) => {
      activeLayout = layout;
      return layout;
    }
  });

  // Initial load of Level 1 succeeds
  loader.loadLevel(1);
  assert.equal(waterVessels.has('demo-vessel-west'), true);
  assert.equal(flywheel.getInitialEnergy(), 15);
  assert.equal(puzzle.getSnapshot().id, DEFAULT_DEMO_PUZZLE.id);

  const failures = [];
  events.on('level:loadFailed', (payload) => failures.push(payload));

  // Force partial failure halfway through loading Level 2 (after vessels/siphons/gates already loaded)
  failNextLoad = true;
  assert.throws(() => loader.loadLevel(2), /Injected interaction loadMany failure/);

  // Rollback restored Level 1 entities, configs, layout, and progression state completely
  assert.equal(failures.length, 1);
  assert.equal(failures[0].rolledBack, true);
  assert.equal(loader.getCurrentLevel().number, 1);
  assert.equal(progression.getSnapshot().currentLevel, 1);
  assert.equal(waterVessels.has('demo-vessel-west'), true);
  assert.equal(waterVessels.has('l2-north'), false);
  assert.equal(siphons.has('demo-siphon-east-west'), true);
  assert.equal(siphons.has('l2-siphon'), false);
  assert.equal(gates.has('demo-gate-upper'), true);
  assert.equal(gates.has('l2-gate'), false);
  assert.equal(realInteraction.has('chamber-turbine-core'), true);
  assert.equal(realInteraction.has('l2-exit'), false);
  assert.equal(flywheel.getInitialEnergy(), 15);
  assert.equal(torque.isEnabled(), false);
  assert.equal(shadow.isEnabled(), true);
  assert.equal(puzzle.getSnapshot().id, DEFAULT_DEMO_PUZZLE.id);
  assert.equal(activeLayout.id, DEFAULT_WORLD_LAYOUT.id);
});

test('bootstrapGame applies custom Level 1 before game init/start without duplicate loops or unlocking progression', () => {
  const { fakeDoc, fakeWin } = createFakeDomEnv();
  const storage = createMemoryStorage();
  let rafCount = 0;
  fakeWin.requestAnimationFrame = () => {
    rafCount += 1;
    return rafCount;
  };

  const customLevel1 = {
    number: 1,
    id: 'custom-level-1-reservoir',
    name: 'Custom Synchronized Reservoir',
    worldLayout: {
      id: 'custom-l1-layout',
      worldBounds: { minX: 0, minY: 0, maxX: 1120, maxY: 640 },
      structures: {
        platforms: [{ x: 240, y: 200, width: 100, height: 100 }],
        pillars: [{ id: 'c1-pillar', x: 560, y: 320, size: 32 }]
      }
    },
    player: { spawnX: 160, spawnY: 380, facingX: 1, facingY: 0 },
    flywheel: { initialEnergy: 42 },
    torque: { enabled: true, warningThreshold: 60, epicenterX: 560, epicenterY: 320 },
    shadow: { enabled: false, worldBounds: { minX: 60, minY: 50, maxX: 1060, maxY: 590 } },
    vessels: [
      { id: 'c1-west', x: 280, y: 180, currentLevel: 70, targetLevel: 50, enabled: true },
      { id: 'c1-east', x: 760, y: 180, currentLevel: 30, targetLevel: 50, enabled: true }
    ],
    siphons: [
      { id: 'c1-siphon', sourceId: 'c1-west', destinationId: 'c1-east', flowRate: 10, enabled: true }
    ],
    gates: [
      { id: 'c1-gate', x: 520, y: 180, siphonIds: ['c1-siphon'], open: false, enabled: true }
    ],
    interactables: [
      {
        id: 'c1-beacon',
        type: 'machinery',
        x: 900,
        y: 320,
        range: 64,
        name: 'Custom Beacon',
        prompt: 'Inspect Beacon',
        onInteract: () => ({ success: true, message: 'Beacon Ready' })
      }
    ],
    puzzle: {
      id: 'custom-l1-puzzle',
      name: 'Custom L1 Objective',
      objectives: [
        {
          id: 'c1-open-gate',
          title: 'Open Custom Gate',
          conditions: [{ type: 'gateState', gateId: 'c1-gate', open: true }]
        }
      ]
    }
  };

  const prevRaf = globalThis.requestAnimationFrame;
  const prevCancelRaf = globalThis.cancelAnimationFrame;
  globalThis.requestAnimationFrame = fakeWin.requestAnimationFrame;
  globalThis.cancelAnimationFrame = () => {};

  try {
    const instance = bootstrapGame({
      doc: fakeDoc,
      win: fakeWin,
      levels: [customLevel1, makeLevel2Definition()],
      progressionOptions: { storage }
    });

    // Live world & systems reflect custom Level 1 immediately on startup
    assert.equal(instance.game.getState().mode, GAME_MODES.RUNNING);
    assert.equal(instance.game.isLoopRunning(), true);
    assert.equal(rafCount, 1);
    assert.equal(instance.levelLoader.getCurrentLevel().id, 'custom-level-1-reservoir');
    assert.equal(instance.worldLayers.getLayout().id, 'custom-l1-layout');
    assert.equal(instance.renderer.getOrCreateSurface('world:floor', 1120, 640).width, 1120);

    assert.deepEqual(instance.player.getSpawn(), { x: 160, y: 380, facingX: 1, facingY: 0 });
    assert.deepEqual(instance.player.getPosition(), { x: 160, y: 380 });
    assert.deepEqual(instance.player.getFacing(), { x: 1, y: 0 });
    assert.deepEqual(instance.cameraSystem.getWorldBounds(), { minX: 0, minY: 0, maxX: 1120, maxY: 640 });

    assert.equal(instance.flywheel.getInitialEnergy(), 42);
    assert.equal(instance.flywheel.getEnergy(), 42);
    assert.equal(instance.torque.isEnabled(), true);
    assert.equal(instance.torque.getConfig().warningThreshold, 60);
    assert.equal(instance.shadow.isEnabled(), false);
    assert.deepEqual(instance.shadow.getWorldBounds(), { minX: 60, minY: 50, maxX: 1060, maxY: 590 });

    assert.equal(instance.waterVessels.has('c1-west'), true);
    assert.equal(instance.waterVessels.has('c1-east'), true);
    assert.equal(instance.waterVessels.has('demo-vessel-west'), false);
    assert.equal(instance.siphons.has('c1-siphon'), true);
    assert.equal(instance.siphons.has('demo-siphon-east-west'), false);
    assert.equal(instance.gates.has('c1-gate'), true);
    assert.equal(instance.gates.has('demo-gate-upper'), false);
    assert.equal(instance.interaction.has('c1-beacon'), true);
    assert.equal(instance.interaction.has('chamber-turbine-core'), false);
    assert.equal(instance.puzzle.getSnapshot().id, 'custom-l1-puzzle');
    assert.equal(instance.puzzle.isCompleted(), false);

    // Campaign progression remains strictly at initial unlocked=1, completed=[]
    assert.equal(instance.progression.getSnapshot().currentLevel, 1);
    assert.equal(instance.progression.getSnapshot().unlockedLevel, 1);
    assert.deepEqual(instance.progression.getSnapshot().completedLevels, []);

    // Verify no duplicate EventBus listeners from startup sync
    assert.equal(instance.events.listenerCount('puzzle:completed'), 1); // progression
    assert.equal(instance.events.listenerCount('siphon:reset'), 2); // gates + puzzle
    assert.equal(instance.events.listenerCount('flywheel:reset'), 3); // energyManager + torque + puzzle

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

test('loadLevel validates injected flywheel min/max bounds in preflight before stopping game or mutating chamber state', () => {
  const { fakeDoc, fakeWin } = createFakeDomEnv();
  const storage = createMemoryStorage();
  storage.setItem(
    'dynamo-clepsydra:progression',
    JSON.stringify({ version: 1, unlockedLevel: 2, completedLevels: [1] })
  );

  // Use tighter flywheel bounds [10, 80] than default FLYWHEEL_CONFIG [0, 100]
  const belowMinLevel = {
    ...makeLevel2Definition(),
    flywheel: { initialEnergy: 5 }
  };
  const aboveMaxLevel = {
    ...makeLevel2Definition(),
    flywheel: { initialEnergy: 95 }
  };
  const exactMinLevel = {
    ...makeLevel2Definition(),
    flywheel: { initialEnergy: 10 }
  };
  const exactMaxLevel = {
    ...makeLevel2Definition(),
    id: 'level-2-max-boundary',
    flywheel: { initialEnergy: 80 }
  };

  withMockRaf(() => {
    const instance = bootstrapGame({
      doc: fakeDoc,
      win: fakeWin,
      flywheelOptions: { minEnergy: 10, maxEnergy: 80, initialEnergy: 25 },
      progressionOptions: { storage }
    });

    const lifecycleEvents = [];
    instance.events.on('game:stopped', () => lifecycleEvents.push('game:stopped'));
    instance.events.on('vessel:removed', () => lifecycleEvents.push('vessel:removed'));
    instance.events.on('siphon:removed', () => lifecycleEvents.push('siphon:removed'));
    instance.events.on('gate:removed', () => lifecycleEvents.push('gate:removed'));
    instance.events.on('level:loadFailed', () => lifecycleEvents.push('level:loadFailed'));
    instance.events.on('puzzle:loaded', () => lifecycleEvents.push('puzzle:loaded'));

    // Snapshot pre-failure Level 1 state
    const expectedLayoutId = instance.worldLayers.getLayout().id;
    const expectedSpawn = instance.player.getSpawn();
    const expectedPos = instance.player.getPosition();
    const expectedPuzzleId = instance.puzzle.getSnapshot().id;
    const expectedProg = instance.progression.getSnapshot();

    // 1. Reject initialEnergy below injected minEnergy (5 < 10) with zero live mutations
    assert.throws(() => instance.loadLevel(belowMinLevel), RangeError);
    assert.deepEqual(lifecycleEvents, []);
    assert.equal(instance.game.getState().mode, GAME_MODES.RUNNING);
    assert.equal(instance.levelLoader.getCurrentLevel().number, 1);
    assert.equal(instance.waterVessels.has('demo-vessel-west'), true);
    assert.equal(instance.siphons.has('demo-siphon-east-west'), true);
    assert.equal(instance.gates.has('demo-gate-upper'), true);
    assert.equal(instance.interaction.has('chamber-turbine-core'), true);
    assert.equal(instance.worldLayers.getLayout().id, expectedLayoutId);
    assert.deepEqual(instance.player.getSpawn(), expectedSpawn);
    assert.deepEqual(instance.player.getPosition(), expectedPos);
    assert.equal(instance.flywheel.getInitialEnergy(), 25);
    assert.equal(instance.flywheel.getEnergy(), 25);
    assert.equal(instance.puzzle.getSnapshot().id, expectedPuzzleId);
    assert.equal(instance.progression.getSnapshot().currentLevel, expectedProg.currentLevel);
    assert.equal(instance.progression.getSnapshot().unlockedLevel, expectedProg.unlockedLevel);

    // 2. Reject initialEnergy above injected maxEnergy (95 > 80) with zero live mutations
    assert.throws(() => instance.loadLevel(aboveMaxLevel), RangeError);
    assert.deepEqual(lifecycleEvents, []);
    assert.equal(instance.game.getState().mode, GAME_MODES.RUNNING);
    assert.equal(instance.waterVessels.has('demo-vessel-west'), true);
    assert.equal(instance.flywheel.getEnergy(), 25);

    // 3. Exact lower (10) and upper (80) boundary values are accepted cleanly
    instance.loadLevel(exactMinLevel);
    assert.equal(instance.levelLoader.getCurrentLevel().number, 2);
    assert.equal(instance.flywheel.getInitialEnergy(), 10);
    assert.equal(instance.flywheel.getEnergy(), 10);
    assert.equal(instance.game.getState().mode, GAME_MODES.RUNNING);

    instance.loadLevel(exactMaxLevel);
    assert.equal(instance.levelLoader.getCurrentLevel().id, 'level-2-max-boundary');
    assert.equal(instance.flywheel.getInitialEnergy(), 80);
    assert.equal(instance.flywheel.getEnergy(), 80);
    assert.equal(instance.game.getState().mode, GAME_MODES.RUNNING);

    instance.destroy();
  });
});

test('LevelLoader rollback restores RUNNING, PAUSED, and COMPLETE modes for standalone state and game controller without duplicate loops', () => {
  // 1. Standalone state (no game controller): RUNNING and PAUSED rollback
  const events = createEventBus();
  const state = createGameState(GAME_CONFIG, events);
  state.setMode(GAME_MODES.READY);
  state.setMode(GAME_MODES.RUNNING);

  const player = createPlayer(GAME_CONFIG.player);
  const waterVessels = createWaterVesselSystem({ events });
  const siphons = createSiphonSystem({ waterVessels, events });
  const realInteraction = createInteractionSystem({ player });
  const gates = createGateSystem({ siphons, interaction: realInteraction, player, events });
  const progression = createProgressionSystem({ state, events, storage: createMemoryStorage() });
  progression.completeCurrentLevel();

  let failStandalone = false;
  const interactionProxy = {
    ...realInteraction,
    loadMany(entries, opts) {
      if (failStandalone) {
        failStandalone = false;
        throw new Error('Standalone mid-load failure');
      }
      return realInteraction.loadMany(entries, opts);
    }
  };

  const level1 = {
    number: 1,
    id: 'l1-standalone',
    name: 'L1',
    vessels: DEFAULT_DEMO_VESSELS,
    siphons: DEFAULT_DEMO_SIPHONS,
    gates: DEFAULT_DEMO_GATES,
    interactables: DEFAULT_CHAMBER_INTERACTABLES,
    puzzle: DEFAULT_DEMO_PUZZLE
  };
  const level2 = makeLevel2Definition();

  const standaloneLoader = createLevelLoader({
    levels: [level1, level2],
    initialLevelNumber: 1,
    state,
    events,
    progression,
    player,
    waterVessels,
    siphons,
    gates,
    interaction: interactionProxy
  });

  standaloneLoader.loadLevel(1);
  assert.equal(state.getMode(), GAME_MODES.RUNNING);

  const standaloneFailures = [];
  events.on('level:loadFailed', (p) => standaloneFailures.push(p));

  failStandalone = true;
  assert.throws(() => standaloneLoader.loadLevel(2), /Standalone mid-load failure/);
  assert.equal(state.getMode(), GAME_MODES.RUNNING);
  assert.equal(standaloneLoader.getCurrentLevel().number, 1);
  assert.equal(standaloneFailures.length, 1);
  assert.equal(standaloneFailures[0].rolledBack, true);
  assert.equal(standaloneFailures[0].rollbackError, null);

  // Switch standalone state to PAUSED and COMPLETE and verify valid rollback restoration
  state.setMode(GAME_MODES.PAUSED);
  failStandalone = true;
  assert.throws(() => standaloneLoader.loadLevel(2), /Standalone mid-load failure/);
  assert.equal(state.getMode(), GAME_MODES.PAUSED);

  state.setMode(GAME_MODES.RUNNING);
  state.setMode(GAME_MODES.COMPLETE);
  failStandalone = true;
  assert.throws(() => standaloneLoader.loadLevel(2), /Standalone mid-load failure/);
  assert.equal(state.getMode(), GAME_MODES.COMPLETE);

  // 2. Game-controller rollback from PAUSED mode with active loop tracks zero duplicate rAF chains
  const gEvents = createEventBus();
  const gState = createGameState(GAME_CONFIG, gEvents);
  const gPlayer = createPlayer(GAME_CONFIG.player);
  const gVessels = createWaterVesselSystem({ events: gEvents });
  const gSiphons = createSiphonSystem({ waterVessels: gVessels, events: gEvents });
  const gInteractionReal = createInteractionSystem({ player: gPlayer });
  const gGates = createGateSystem({ siphons: gSiphons, interaction: gInteractionReal, player: gPlayer, events: gEvents });
  const gProg = createProgressionSystem({ state: gState, events: gEvents, storage: createMemoryStorage() });
  gProg.completeCurrentLevel();

  let failGameLoad = false;
  const gInteraction = {
    ...gInteractionReal,
    loadMany(entries, opts) {
      if (failGameLoad) {
        failGameLoad = false;
        throw new Error('Paused game load failure');
      }
      return gInteractionReal.loadMany(entries, opts);
    }
  };

  let scheduledCount = 0;
  let cancelledCount = 0;
  const mockScheduler = {
    requestFrame() {
      scheduledCount += 1;
      return scheduledCount;
    },
    cancelFrame() {
      cancelledCount += 1;
    },
    now: () => 0
  };

  const game = createGame({
    config: GAME_CONFIG,
    events: gEvents,
    state: gState,
    systems: [gVessels, gSiphons, gInteractionReal, gGates, gProg],
    scheduler: mockScheduler
  });

  const gLoader = createLevelLoader({
    levels: [level1, level2],
    initialLevelNumber: 1,
    game,
    state: gState,
    events: gEvents,
    progression: gProg,
    player: gPlayer,
    waterVessels: gVessels,
    siphons: gSiphons,
    gates: gGates,
    interaction: gInteraction
  });

  gLoader.loadLevel(1);
  game.start({ startLoop: true });
  assert.equal(game.isLoopRunning(), true);
  assert.equal(scheduledCount, 1);

  game.pause();
  assert.equal(gState.getMode(), GAME_MODES.PAUSED);

  failGameLoad = true;
  assert.throws(() => gLoader.loadLevel(2), /Paused game load failure/);

  assert.equal(gState.getMode(), GAME_MODES.PAUSED);
  assert.equal(game.isLoopRunning(), true);
  // stop() cancelled initial loop (1), rollback start() scheduled 1 replacement loop (total 2 scheduled, 1 cancelled -> 1 live)
  assert.equal(cancelledCount, 1);
  assert.equal(scheduledCount, 2);
  assert.equal(gLoader.getCurrentLevel().number, 1);
  game.destroy();
});

test('LevelLoader reports rolledBack: false and rollbackError details while rethrowing original error (including non-Error values)', () => {
  const events = createEventBus();
  const state = createGameState(GAME_CONFIG, events);
  state.setMode(GAME_MODES.READY);
  state.setMode(GAME_MODES.RUNNING);

  const player = createPlayer(GAME_CONFIG.player);
  const waterVessels = createWaterVesselSystem({ events });
  const siphons = createSiphonSystem({ waterVessels, events });
  const realInteraction = createInteractionSystem({ player });
  const gates = createGateSystem({ siphons, interaction: realInteraction, player, events });
  const progression = createProgressionSystem({ state, events, storage: createMemoryStorage() });
  progression.completeCurrentLevel();

  let stepMode = 'normal';
  const throwingInteraction = {
    ...realInteraction,
    loadMany(entries, opts) {
      if (stepMode === 'fail-both') {
        stepMode = 'fail-rollback';
        throw new Error('Primary level-2 load error');
      }
      if (stepMode === 'fail-rollback') {
        throw new Error('Secondary rollback error');
      }
      if (stepMode === 'non-error-both') {
        stepMode = 'non-error-rollback';
        // eslint-disable-next-line no-throw-literal
        throw 'Primary string failure';
      }
      if (stepMode === 'non-error-rollback') {
        // eslint-disable-next-line no-throw-literal
        throw { message: 'Rollback object failure' };
      }
      return realInteraction.loadMany(entries, opts);
    }
  };

  const level1 = {
    number: 1,
    id: 'l1-double-fail',
    name: 'L1',
    vessels: DEFAULT_DEMO_VESSELS,
    siphons: DEFAULT_DEMO_SIPHONS,
    gates: DEFAULT_DEMO_GATES,
    interactables: DEFAULT_CHAMBER_INTERACTABLES,
    puzzle: DEFAULT_DEMO_PUZZLE
  };
  const level2 = makeLevel2Definition();

  const loader = createLevelLoader({
    levels: [level1, level2],
    initialLevelNumber: 1,
    state,
    events,
    progression,
    player,
    waterVessels,
    siphons,
    gates,
    interaction: throwingInteraction
  });

  loader.loadLevel(1);
  const failures = [];
  events.on('level:loadFailed', (p) => failures.push(p));

  // 1. Standard Error primary + Error rollback failure
  stepMode = 'fail-both';
  let caughtPrimary = null;
  try {
    loader.loadLevel(2);
  } catch (err) {
    caughtPrimary = err;
  }
  assert.ok(caughtPrimary instanceof Error);
  assert.equal(caughtPrimary.message, 'Primary level-2 load error');
  assert.equal(failures.length, 1);
  assert.equal(failures[0].rolledBack, false);
  assert.equal(failures[0].error, 'Primary level-2 load error');
  assert.equal(failures[0].rollbackError, 'Secondary rollback error');
  assert.equal(loader.getCurrentLevel().number, 1);

  // 2. Non-Error primary + object rollback failure handled safely without masking original thrown value
  stepMode = 'non-error-both';
  let caughtNonError = null;
  try {
    loader.loadLevel(2);
  } catch (err) {
    caughtNonError = err;
  }
  assert.equal(caughtNonError, 'Primary string failure');
  assert.equal(failures.length, 2);
  assert.equal(failures[1].rolledBack, false);
  assert.equal(failures[1].error, 'Primary string failure');
  assert.equal(failures[1].rollbackError, 'Rollback object failure');
});

test('loadLevel rejects enforceProgression=false for locked levels before mutating live state when progression is attached', () => {
  const { fakeDoc, fakeWin } = createFakeDomEnv();
  const storage = createMemoryStorage();
  const level2 = makeLevel2Definition();

  withMockRaf(() => {
    const boot = bootstrapGame({
      doc: fakeDoc,
      win: fakeWin,
      progressionOptions: { storage },
      levels: [level2],
    });

    const events = [];
    boot.events.on('game:stopped', () => events.push('game:stopped'));
    boot.events.on('vessel:removed', () => events.push('vessel:removed'));
    boot.events.on('gate:removed', () => events.push('gate:removed'));

    assert.throws(
      () => boot.levelLoader.loadLevel(2, { enforceProgression: false }),
      (err) => err instanceof RangeError && /Cannot bypass progression to load locked level 2/i.test(err.message),
    );

    assert.equal(events.length, 0);
    assert.equal(boot.levelLoader.getCurrentLevel().number, 1);
    assert.equal(boot.progression.getSnapshot().currentLevel, 1);
    assert.equal(boot.progression.getSnapshot().unlockedLevel, 1);
    assert.deepEqual(boot.progression.getSnapshot().completedLevels, []);
    assert.equal(boot.state.getSnapshot().progression.currentLevel, 1);
    assert.equal(boot.state.getSnapshot().mode, GAME_MODES.RUNNING);

    // Active chamber remains intact and completing it marks Level 1 (matching activeLevel), never Level 2.
    boot.events.emit('puzzle:completed', { puzzleId: 'demo' });
    assert.deepEqual(boot.progression.getSnapshot().completedLevels, [1]);
    assert.equal(boot.progression.getSnapshot().unlockedLevel, 2);

    boot.destroy();
  });
});

test('loadLevel rejects enforceProgression=false for locked levels when only GameState is attached without ProgressionSystem', () => {
  const events = createEventBus();
  const state = createGameState(GAME_CONFIG, events);
  state.setMode(GAME_MODES.READY);
  state.setMode(GAME_MODES.RUNNING);

  const player = createPlayer(GAME_CONFIG.player);
  const waterVessels = createWaterVesselSystem({ events });
  const siphons = createSiphonSystem({ waterVessels, events });
  const interaction = createInteractionSystem({ player });
  const gates = createGateSystem({ siphons, interaction, player, events });
  const flywheel = createFlywheelSystem({ config: GAME_CONFIG.flywheel, events });
  const energyManager = createEnergyManager({ flywheel, events });
  const puzzle = createPuzzleSystem({
    waterVessels,
    siphons,
    gates,
    flywheel,
    energyManager,
    player,
    events,
  });

  const level1 = {
    number: 1,
    id: 'l1-state-only',
    name: 'Level 1',
    vessels: DEFAULT_DEMO_VESSELS,
    siphons: DEFAULT_DEMO_SIPHONS,
    gates: DEFAULT_DEMO_GATES,
    interactables: DEFAULT_CHAMBER_INTERACTABLES,
    puzzle: DEFAULT_DEMO_PUZZLE,
  };
  const level2 = makeLevel2Definition();

  const loader = createLevelLoader({
    levels: [level1, level2],
    initialLevelNumber: 1,
    state,
    events,
    player,
    waterVessels,
    siphons,
    gates,
    interaction,
    flywheel,
    energyManager,
    puzzle,
  });

  loader.loadLevel(1, { start: false, startLoop: false });
  const removedEvents = [];
  events.on('vessel:removed', () => removedEvents.push('vessel:removed'));
  events.on('gate:removed', () => removedEvents.push('gate:removed'));

  assert.throws(
    () => loader.loadLevel(2, { enforceProgression: false, start: false, startLoop: false }),
    (err) => err instanceof RangeError && /Cannot bypass progression to load locked level 2/i.test(err.message),
  );

  assert.equal(removedEvents.length, 0);
  assert.equal(loader.getCurrentLevel().number, 1);
  assert.equal(state.getSnapshot().progression.currentLevel, 1);
  assert.equal(state.getSnapshot().progression.unlockedLevel, 1);
});

test('loadLevel with enforceProgression=false synchronizes unlocked level selection without auto-unlocking', () => {
  const { fakeDoc, fakeWin } = createFakeDomEnv();
  const storage = createMemoryStorage();
  const level2 = makeLevel2Definition();
  const level3 = makeLevel3SameSizeDistinctLayout();

  withMockRaf(() => {
    const boot = bootstrapGame({
      doc: fakeDoc,
      win: fakeWin,
      progressionOptions: { storage },
      levels: [level2, level3],
    });

    // Unlock Level 2 legitimately while staying on Level 1, then switch to Level 2 with enforceProgression: false.
    boot.progression.completeCurrentLevel();
    assert.equal(boot.progression.getSnapshot().unlockedLevel, 2);
    assert.deepEqual(boot.progression.getSnapshot().completedLevels, [1]);

    boot.levelLoader.loadLevel(2, { enforceProgression: false });

    assert.equal(boot.levelLoader.getCurrentLevel().number, 2);
    assert.equal(boot.progression.getSnapshot().currentLevel, 2);
    assert.equal(boot.progression.getSnapshot().unlockedLevel, 2);
    assert.deepEqual(boot.progression.getSnapshot().completedLevels, [1]);
    assert.equal(boot.state.getSnapshot().progression.currentLevel, 2);

    // Completing Level 2's puzzle completes Level 2 (active level matches progression.currentLevel).
    boot.events.emit('puzzle:completed', { puzzleId: 'level-2-puzzle' });
    assert.deepEqual(boot.progression.getSnapshot().completedLevels, [1, 2]);
    assert.equal(boot.progression.getSnapshot().unlockedLevel, 3);

    boot.destroy();
  });
});

test('headless loadLevel without progression or state supports enforceProgression=false across arbitrary levels', () => {
  const events = createEventBus();
  const player = createPlayer(GAME_CONFIG.player);
  const waterVessels = createWaterVesselSystem({ events });
  const siphons = createSiphonSystem({ waterVessels, events });
  const interaction = createInteractionSystem({ player });
  const gates = createGateSystem({ siphons, interaction, player, events });

  const level1 = {
    number: 1,
    id: 'l1-headless',
    name: 'Headless 1',
    vessels: DEFAULT_DEMO_VESSELS,
    siphons: DEFAULT_DEMO_SIPHONS,
    gates: DEFAULT_DEMO_GATES,
    interactables: DEFAULT_CHAMBER_INTERACTABLES,
  };
  const level3 = makeLevel3SameSizeDistinctLayout();

  const loader = createLevelLoader({
    events,
    player,
    waterVessels,
    siphons,
    gates,
    interaction,
    levels: [level1, level3],
  });

  loader.loadLevel(1, { start: false, startLoop: false });
  assert.equal(loader.getCurrentLevel().number, 1);

  const loaded = loader.loadLevel(3, { enforceProgression: false, start: false, startLoop: false });
  assert.equal(loaded.number, 3);
  assert.equal(loader.getCurrentLevel().number, 3);
});

test('normalizeLevelDefinition validates puzzle entity cross-references across condition types, gate interactables, optional objectives, and failureConditions', () => {
  function makeLevelWithPuzzle(puzzle) {
    return {
      number: 2,
      id: 'xref-level-2',
      name: 'Cross-Reference Vault',
      vessels: [
        { id: 'v-east', x: 300, y: 200, currentLevel: 80, targetLevel: 50 },
        { id: 'v-west', x: 600, y: 200, currentLevel: 20, targetLevel: 50 }
      ],
      siphons: [
        { id: 's-main', sourceId: 'v-east', destinationId: 'v-west', flowRate: 10, enabled: false }
      ],
      gates: [
        { id: 'g-main', x: 450, y: 200, siphonIds: ['s-main'], open: false, enabled: true }
      ],
      interactables: [
        { id: 'panel-aux', x: 480, y: 360, range: 64, name: 'Aux Panel', prompt: 'Inspect' }
      ],
      puzzle
    };
  }

  // Valid references covering vessels, siphons, gates, explicit + gate-generated interactables, and entity-less conditions
  const validNormalized = normalizeLevelDefinition(
    makeLevelWithPuzzle({
      id: 'valid-xref-puzzle',
      objectives: [
        {
          id: 'obj-vessels-and-energy',
          conditionMode: 'all',
          conditions: [
            { type: 'vesselLevel', vesselId: 'v-east', minLevel: 40 },
            { type: 'vesselSynchronized', vesselId: 'v-west' },
            { type: 'vesselSynchronized', vesselIds: ['v-east', 'v-west'] },
            { type: 'allVesselsSynchronized' },
            { type: 'allVesselsSynchronized', vesselIds: ['v-east', 'v-west'] },
            { type: 'flywheelEnergy', minEnergy: 10 },
            { type: 'playerInZone', x: 480, y: 270, radius: 40 },
            { type: 'torqueInstability', operator: '<=', value: 80 },
            { type: 'torqueState', value: 'normal' },
            { type: 'torqueSpikeCount', operator: '<=', value: 1 },
            { type: 'torqueRecovered', minCount: 1 },
            { type: 'custom', predicate: () => true }
          ]
        },
        {
          id: 'obj-siphons-gates-interactables',
          required: false,
          dependsOn: ['obj-vessels-and-energy'],
          conditionMode: 'any',
          conditions: [
            { type: 'siphonEnabled', siphonId: 's-main', enabled: true },
            { type: 'siphonState', siphonId: 's-main', state: 'flowing' },
            { type: 'gateState', gateId: 'g-main', open: true },
            { type: 'interactionTriggered', interactableId: 'panel-aux' },
            { type: 'interactionTriggered', interactableId: 'gate:g-main' }
          ]
        }
      ],
      failureConditions: [
        { type: 'shadowCaught' },
        { type: 'torqueSpikeLimit', value: 3 }
      ]
    })
  );
  assert.equal(validNormalized.puzzle.id, 'valid-xref-puzzle');

  // Entity-less conditions remain valid even when a level defines zero entities
  const entityless = normalizeLevelDefinition({
    number: 1,
    id: 'entityless-ok',
    vessels: [],
    siphons: [],
    gates: [],
    interactables: [],
    puzzle: {
      id: 'entityless-puzzle',
      objectives: [
        {
          id: 'charge-only',
          conditions: [
            { type: 'flywheelEnergy', minEnergy: 20 },
            { type: 'allVesselsSynchronized' },
            { type: 'playerInZone', x: 100, y: 100, width: 50, height: 50 }
          ]
        }
      ],
      failureConditions: [{ type: 'shadowCaught' }, { type: 'torqueSpikeLimit', value: 2 }]
    }
  });
  assert.equal(entityless.puzzle.id, 'entityless-puzzle');

  // Invalid references across each supported condition type (and inside optional/failureConditions)
  const invalidCases = [
    {
      desc: 'vesselLevel missing vesselId',
      puzzle: {
        id: 'bad-vessel-level',
        objectives: [{ id: 'o1', conditions: [{ type: 'vesselLevel', vesselId: 'missing-v', minLevel: 10 }] }]
      },
      pattern: /"vesselLevel".*missing vessel "missing-v"/
    },
    {
      desc: 'vesselSynchronized missing vesselId',
      puzzle: {
        id: 'bad-vessel-sync-single',
        objectives: [{ id: 'o1', conditions: [{ type: 'vesselSynchronized', vesselId: 'ghost-v' }] }]
      },
      pattern: /"vesselSynchronized".*missing vessel "ghost-v"/
    },
    {
      desc: 'vesselSynchronized missing entry in vesselIds',
      puzzle: {
        id: 'bad-vessel-sync-list',
        objectives: [
          { id: 'o1', conditions: [{ type: 'vesselSynchronized', vesselIds: ['v-east', 'unknown-v'] }] }
        ]
      },
      pattern: /"vesselSynchronized".*missing vessel "unknown-v"/
    },
    {
      desc: 'allVesselsSynchronized missing explicit vesselId in vesselIds',
      puzzle: {
        id: 'bad-all-vessels-list',
        objectives: [
          {
            id: 'o1',
            required: false,
            conditions: [{ type: 'allVesselsSynchronized', vesselIds: ['v-east', 'missing-all-v'] }]
          }
        ]
      },
      pattern: /"allVesselsSynchronized".*missing vessel "missing-all-v"/
    },
    {
      desc: 'siphonEnabled missing siphonId',
      puzzle: {
        id: 'bad-siphon-enabled',
        objectives: [{ id: 'o1', conditions: [{ type: 'siphonEnabled', siphonId: 'missing-siphon' }] }]
      },
      pattern: /"siphonEnabled".*missing siphon "missing-siphon"/
    },
    {
      desc: 'siphonState missing siphonId',
      puzzle: {
        id: 'bad-siphon-state',
        objectives: [
          { id: 'o1', conditions: [{ type: 'siphonState', siphonId: 'bad-siphon-state-id', state: 'flowing' }] }
        ]
      },
      pattern: /"siphonState".*missing siphon "bad-siphon-state-id"/
    },
    {
      desc: 'gateState missing gateId',
      puzzle: {
        id: 'bad-gate-state',
        objectives: [{ id: 'o1', conditions: [{ type: 'gateState', gateId: 'missing-gate', open: true }] }]
      },
      pattern: /"gateState".*missing gate "missing-gate"/
    },
    {
      desc: 'interactionTriggered missing explicit interactableId',
      puzzle: {
        id: 'bad-interaction-explicit',
        objectives: [
          { id: 'o1', conditions: [{ type: 'interactionTriggered', interactableId: 'missing-panel' }] }
        ]
      },
      pattern: /"interactionTriggered".*missing interactable "missing-panel"/
    },
    {
      desc: 'interactionTriggered missing gate-generated interactableId',
      puzzle: {
        id: 'bad-interaction-gate',
        objectives: [
          { id: 'o1', conditions: [{ type: 'interactionTriggered', interactableId: 'gate:missing-gate' }] }
        ]
      },
      pattern: /"interactionTriggered".*missing interactable "gate:missing-gate"/
    },
    {
      desc: 'failureConditions missing gate reference',
      puzzle: {
        id: 'bad-failure-ref',
        objectives: [{ id: 'o1', conditions: [{ type: 'flywheelEnergy', minEnergy: 10 }] }],
        failureConditions: [{ type: 'gateState', gateId: 'nonexistent-fail-gate', open: false }]
      },
      pattern: /"gateState".*missing gate "nonexistent-fail-gate"/
    }
  ];

  for (let i = 0; i < invalidCases.length; i += 1) {
    const testCase = invalidCases[i];
    assert.throws(
      () => normalizeLevelDefinition(makeLevelWithPuzzle(testCase.puzzle)),
      testCase.pattern,
      `Expected rejection for: ${testCase.desc}`
    );
  }
});

test('loadLevel rejects invalid puzzle entity cross-references in preflight before stopping game or mutating live chamber state', () => {
  const { fakeDoc, fakeWin } = createFakeDomEnv();
  const storage = createMemoryStorage();
  storage.setItem(
    'dynamo-clepsydra:progression',
    JSON.stringify({ version: 1, unlockedLevel: 2, completedLevels: [1] })
  );

  withMockRaf(() => {
    const instance = bootstrapGame({
      doc: fakeDoc,
      win: fakeWin,
      progressionOptions: { storage }
    });

    const lifecycleEvents = [];
    instance.events.on('game:stopped', () => lifecycleEvents.push('game:stopped'));
    instance.events.on('vessel:removed', () => lifecycleEvents.push('vessel:removed'));
    instance.events.on('siphon:removed', () => lifecycleEvents.push('siphon:removed'));
    instance.events.on('gate:removed', () => lifecycleEvents.push('gate:removed'));
    instance.events.on('puzzle:loaded', () => lifecycleEvents.push('puzzle:loaded'));

    const invalidLevel2 = {
      ...makeLevel2Definition(),
      puzzle: {
        id: 'level-2-bad-xref',
        objectives: [
          {
            id: 'open-missing-gate',
            conditions: [{ type: 'gateState', gateId: 'does-not-exist', open: true }]
          }
        ]
      }
    };

    assert.throws(
      () => instance.loadLevel(invalidLevel2),
      /"gateState".*missing gate "does-not-exist"/
    );

    // Zero preflight leakage or live mutations occurred
    assert.deepEqual(lifecycleEvents, []);
    assert.equal(instance.game.getState().mode, GAME_MODES.RUNNING);
    assert.equal(instance.levelLoader.getCurrentLevel().number, 1);
    assert.equal(instance.progression.getSnapshot().currentLevel, 1);
    assert.equal(instance.waterVessels.has('demo-vessel-west'), true);
    assert.equal(instance.gates.has('demo-gate-upper'), true);
    assert.equal(instance.puzzle.getSnapshot().id, DEFAULT_DEMO_PUZZLE.id);

    instance.destroy();
  });
});
