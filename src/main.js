import {
  GAME_CONFIG,
  bindBrowserInput,
  createCamera,
  createEventBus,
  createGame,
  createGameState,
  createInputController
} from './core/index.js';
import { ENTITIES_LAYER, createPlayer } from './entities/index.js';
import { LEVELS_LAYER } from './levels/index.js';
import {
  SYSTEMS_LAYER,
  createCameraFollowSystem,
  createEnergyManager,
  createFlywheelSystem,
  createGateSystem,
  createInteractionSystem,
  createMovementSystem,
  createPuzzleSystem,
  createSiphonSystem,
  createWaterVesselSystem
} from './systems/index.js';
import {
  UI_LAYER,
  createCanvasRenderer,
  createFlywheelHudLayer,
  createGateLayer,
  createInteractionHighlightLayer,
  createInteractionPromptLayer,
  createObjectiveHudLayer,
  createPlayerLayer,
  createRenderPipeline,
  createSiphonLayer,
  createWaterVesselLayer,
  registerIndustrialWorldLayers
} from './ui/index.js';

export const FOUNDATION_LAYERS = Object.freeze([
  SYSTEMS_LAYER,
  ENTITIES_LAYER,
  LEVELS_LAYER,
  UI_LAYER
]);

export const DEFAULT_CHAMBER_INTERACTABLES = Object.freeze([
  Object.freeze({
    id: 'chamber-turbine-core',
    type: 'machinery',
    x: 480,
    y: 270,
    range: 86,
    priority: 2,
    name: 'Clepsydra Turbine',
    prompt: 'Inspect Mechanism',
    onInteract: () => ({ success: true, message: 'Turbine Idle' })
  }),
  Object.freeze({
    id: 'chamber-coil-sw',
    type: 'coil',
    x: 376,
    y: 341,
    range: 64,
    priority: 1,
    name: 'Inductive Coil (SW)',
    prompt: 'Inspect Coil',
    onInteract: () => ({ success: true, message: 'Coil Resonating' })
  }),
  Object.freeze({
    id: 'chamber-coil-se',
    type: 'coil',
    x: 584,
    y: 341,
    range: 64,
    priority: 1,
    name: 'Inductive Coil (SE)',
    prompt: 'Inspect Coil',
    onInteract: () => ({ success: true, message: 'Coil Resonating' })
  }),
  Object.freeze({
    id: 'chamber-manifold-west',
    type: 'panel',
    x: 172,
    y: 270,
    range: 64,
    enabled: false,
    name: 'West Valve Manifold',
    prompt: 'Sealed Conduit'
  })
]);

export const DEFAULT_DEMO_VESSELS = Object.freeze([
  Object.freeze({
    id: 'demo-vessel-west',
    name: 'West Basin Vessel',
    x: 290,
    y: 140,
    width: 56,
    height: 76,
    currentLevel: 35,
    targetLevel: 50,
    enabled: true
  }),
  Object.freeze({
    id: 'demo-vessel-east',
    name: 'East Basin Vessel',
    x: 670,
    y: 140,
    width: 56,
    height: 76,
    currentLevel: 65,
    targetLevel: 50,
    enabled: true
  }),
  Object.freeze({
    id: 'demo-vessel-aux',
    name: 'South Auxiliary Vessel',
    x: 670,
    y: 400,
    width: 52,
    height: 68,
    currentLevel: 20,
    targetLevel: 50,
    enabled: false
  })
]);

export const DEFAULT_DEMO_SIPHONS = Object.freeze([
  Object.freeze({
    id: 'demo-siphon-east-west',
    name: 'Upper Equalizer Siphon',
    sourceId: 'demo-vessel-east',
    destinationId: 'demo-vessel-west',
    flowRate: 6,
    flowCoefficient: 0.25,
    enabled: true
  }),
  Object.freeze({
    id: 'demo-siphon-east-aux',
    name: 'Auxiliary Bypass Siphon',
    sourceId: 'demo-vessel-east',
    destinationId: 'demo-vessel-aux',
    flowRate: 10,
    flowCoefficient: 0.4,
    enabled: false
  })
]);

export const DEFAULT_DEMO_GATES = Object.freeze([
  Object.freeze({
    id: 'demo-gate-upper',
    name: 'Upper Equalizer Gate',
    x: 480,
    y: 140,
    orientation: 'horizontal',
    siphonIds: Object.freeze(['demo-siphon-east-west']),
    open: false,
    enabled: true
  }),
  Object.freeze({
    id: 'demo-gate-bypass',
    name: 'Auxiliary Bypass Gate',
    x: 670,
    y: 270,
    orientation: 'vertical',
    siphonIds: Object.freeze(['demo-siphon-east-aux']),
    open: false,
    enabled: true
  })
]);

export const DEFAULT_DEMO_PUZZLE = Object.freeze({
  id: 'demo-chamber-puzzle',
  name: 'Chamber Calibration',
  description: 'Charge the flywheel, equalize the upper basins, and inspect the turbine.',
  objectives: Object.freeze([
    Object.freeze({
      id: 'charge-flywheel',
      title: 'Charge Flywheel (25%)',
      sticky: true,
      required: true,
      conditions: Object.freeze([Object.freeze({ type: 'flywheelEnergy', minEnergy: 25 })])
    }),
    Object.freeze({
      id: 'equalize-upper-basin',
      title: 'Equalize Upper Basins',
      sticky: false,
      required: true,
      dependsOn: Object.freeze(['charge-flywheel']),
      conditionMode: 'all',
      conditions: Object.freeze([
        Object.freeze({ type: 'gateState', gateId: 'demo-gate-upper', open: true }),
        Object.freeze({ type: 'vesselSynchronized', vesselId: 'demo-vessel-west' }),
        Object.freeze({ type: 'vesselSynchronized', vesselId: 'demo-vessel-east' })
      ])
    }),
    Object.freeze({
      id: 'inspect-turbine',
      title: 'Inspect Turbine Core',
      sticky: true,
      required: true,
      dependsOn: Object.freeze(['charge-flywheel', 'equalize-upper-basin']),
      conditions: Object.freeze([
        Object.freeze({ type: 'interactionTriggered', interactableId: 'chamber-turbine-core' })
      ])
    })
  ])
});

/**
 * Verifies the presence of the target HTML5 Canvas element when running
 * in a browser context.
 *
 * @param {Document | undefined} doc
 * @returns {HTMLCanvasElement | null}
 */
export function locateGameCanvas(doc = globalThis.document) {
  if (!doc || typeof doc.getElementById !== 'function') {
    return null;
  }

  const canvas = doc.getElementById(GAME_CONFIG.canvasId);
  if (canvas && canvas.dataset) {
    canvas.dataset.foundation = GAME_CONFIG.stage;
  }

  return canvas;
}

/**
 * Initializes the core engine, camera, render pipeline, Dark Industrial Fantasy
 * environment layers, player entity/movement, contextual interaction system,
 * flywheel-coil system, input bindings, and Canvas 2D renderer.
 * Returns null when DOM APIs are unavailable.
 */
export function bootstrapGame({
  doc = globalThis.document,
  win = globalThis.window,
  systems = [],
  renderLayers = [],
  camera: providedCamera,
  pipeline: providedPipeline,
  player: providedPlayer,
  interactables = DEFAULT_CHAMBER_INTERACTABLES,
  vessels = DEFAULT_DEMO_VESSELS,
  siphons = DEFAULT_DEMO_SIPHONS,
  gates = DEFAULT_DEMO_GATES,
  puzzle = DEFAULT_DEMO_PUZZLE,
  includeWorldLayers = true,
  includePlayer = true,
  includeInteraction = true,
  includeFlywheel = true,
  includeEnergyManager = true,
  includeWaterVessels = true,
  includeSiphons = true,
  includeGates = true,
  includePuzzle = true,
  worldLayerOptions = {},
  playerLayerOptions = {},
  interactionLayerOptions = {},
  flywheelOptions = {},
  flywheelHudOptions = {},
  energyManagerOptions = {},
  waterVesselLayerOptions = {},
  siphonLayerOptions = {},
  gateLayerOptions = {},
  puzzleOptions = {},
  objectiveHudOptions = {}
} = {}) {
  if (!doc || !win) {
    return null;
  }

  const canvas = locateGameCanvas(doc);
  if (!canvas) {
    return null;
  }

  const events = createEventBus();
  const state = createGameState(GAME_CONFIG, events);
  const input = createInputController(GAME_CONFIG.inputBindings);
  const camera =
    providedCamera ??
    createCamera({
      viewportWidth: GAME_CONFIG.canvasWidth,
      viewportHeight: GAME_CONFIG.canvasHeight
    });
  const pipeline = providedPipeline ?? createRenderPipeline();
  const player = includePlayer ? (providedPlayer ?? createPlayer(GAME_CONFIG.player)) : null;
  const interaction =
    includePlayer && includeInteraction
      ? createInteractionSystem({
          player,
          interactables,
          config: GAME_CONFIG.interaction
        })
      : null;
  const flywheel = includeFlywheel
    ? createFlywheelSystem({
        config: GAME_CONFIG.flywheel,
        events,
        ...flywheelOptions
      })
    : null;
  const energyManager =
    flywheel && includeEnergyManager
      ? createEnergyManager({
          flywheel,
          config: GAME_CONFIG.energy,
          events,
          ...energyManagerOptions
        })
      : null;
  const waterVessels = includeWaterVessels
    ? createWaterVesselSystem({
        vessels,
        events
      })
    : null;
  const siphonSystem =
    waterVessels && includeSiphons
      ? createSiphonSystem({
          waterVessels,
          siphons,
          config: GAME_CONFIG.siphon,
          events
        })
      : null;
  const gateSystem =
    siphonSystem && includeGates
      ? createGateSystem({
          siphons: siphonSystem,
          interaction,
          camera,
          player,
          gates,
          config: GAME_CONFIG.gate,
          events
        })
      : null;
  const puzzleSystem = includePuzzle
    ? createPuzzleSystem({
        puzzle,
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
        events,
        ...puzzleOptions
      })
    : null;

  if (includeWorldLayers) {
    registerIndustrialWorldLayers(pipeline, worldLayerOptions);
  }

  if (siphonSystem && !pipeline.hasLayer('world-siphons')) {
    pipeline.register('water', createSiphonLayer(siphonLayerOptions), {
      id: 'world-siphons',
      order: -10
    });
  }

  if (waterVessels && !pipeline.hasLayer('world-water-vessels')) {
    pipeline.register('water', createWaterVesselLayer(waterVesselLayerOptions), {
      id: 'world-water-vessels',
      order: 0
    });
  }

  if (gateSystem && !pipeline.hasLayer('world-gates')) {
    pipeline.register('machinery', createGateLayer(gateLayerOptions), {
      id: 'world-gates',
      order: 10
    });
  }

  if (interaction && !pipeline.hasLayer('world-interaction-highlight')) {
    pipeline.register('entities', createInteractionHighlightLayer(), {
      id: 'world-interaction-highlight',
      order: -10
    });
  }

  if (includePlayer && !pipeline.hasLayer('world-player')) {
    pipeline.register('entities', createPlayerLayer(playerLayerOptions), {
      id: 'world-player',
      order: 0
    });
  }

  if (flywheel && !pipeline.hasLayer('ui-flywheel-hud')) {
    pipeline.register('ui', createFlywheelHudLayer(flywheelHudOptions), {
      id: 'ui-flywheel-hud',
      order: 10
    });
  }

  if (puzzleSystem && !pipeline.hasLayer('ui-objective-hud')) {
    pipeline.register('ui', createObjectiveHudLayer(objectiveHudOptions), {
      id: 'ui-objective-hud',
      order: 15
    });
  }

  if (interaction && !pipeline.hasLayer('ui-interaction-prompt')) {
    pipeline.register('ui', createInteractionPromptLayer(interactionLayerOptions), {
      id: 'ui-interaction-prompt',
      order: 20
    });
  }

  const renderer = createCanvasRenderer(canvas, {
    config: GAME_CONFIG,
    camera,
    pipeline,
    dpr: win.devicePixelRatio ?? 1,
    includeDefaultBackdrop: !includeWorldLayers,
    renderLayers
  });

  const unbindInput = bindBrowserInput({
    targetWindow: win,
    canvas,
    controller: input,
    config: GAME_CONFIG
  });

  const engineSystems = [];
  if (includePlayer && !systems.some((system) => system?.name === 'movement')) {
    engineSystems.push(createMovementSystem({ player }));
  }
  if (gateSystem && !systems.some((system) => system?.name === 'gates')) {
    engineSystems.push(gateSystem);
  }
  if (interaction && !systems.some((system) => system?.name === 'interaction')) {
    engineSystems.push(interaction);
  }
  if (flywheel && !systems.some((system) => system?.name === 'flywheel')) {
    engineSystems.push(flywheel);
  }
  if (energyManager && !systems.some((system) => system?.name === 'energy')) {
    engineSystems.push(energyManager);
  }
  if (waterVessels && !systems.some((system) => system?.name === 'waterVessels')) {
    engineSystems.push(waterVessels);
  }
  if (siphonSystem && !systems.some((system) => system?.name === 'siphons')) {
    engineSystems.push(siphonSystem);
  }
  if (puzzleSystem && !systems.some((system) => system?.name === 'puzzle')) {
    engineSystems.push(puzzleSystem);
  }
  if (!systems.some((system) => system?.name === 'camera')) {
    engineSystems.push(
      includePlayer
        ? createCameraFollowSystem({ camera, target: player })
        : { name: 'camera', update: (dt) => camera.update(dt) }
    );
  }
  engineSystems.push(...systems);

  const game = createGame({
    config: GAME_CONFIG,
    events,
    state,
    input,
    systems: engineSystems,
    renderer
  });

  const onResize = () => {
    const previousDpr = renderer.getDevicePixelRatio();
    const nextDpr = renderer.resize(win.devicePixelRatio ?? 1);
    if (nextDpr !== previousDpr) {
      game.render(0);
    }
  };

  win.addEventListener?.('resize', onResize);

  const destroy = () => {
    win.removeEventListener?.('resize', onResize);
    unbindInput();
    game.destroy();
  };

  win.addEventListener?.('beforeunload', destroy, { once: true });

  game.init();
  game.start();

  return Object.freeze({
    game,
    state,
    events,
    input,
    camera,
    pipeline,
    renderer,
    player,
    interaction,
    flywheel,
    energyManager,
    waterVessels,
    siphons: siphonSystem,
    gates: gateSystem,
    puzzle: puzzleSystem,
    destroy
  });
}

if (typeof document !== 'undefined' && typeof window !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => bootstrapGame(), { once: true });
  } else {
    bootstrapGame();
  }
}
