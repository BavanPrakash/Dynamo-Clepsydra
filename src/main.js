import {
  GAME_CONFIG,
  bindBrowserAudioUnlock,
  bindBrowserInput,
  createAudioLifecycleController,
  createAudioManager,
  createCamera,
  createEventBus,
  createGame,
  createGameState,
  createInputController,
  createProgressionStorage
} from './core/index.js';
import { ENTITIES_LAYER, createPlayer } from './entities/index.js';
import { CAMPAIGN_LEVELS, LEVELS_LAYER, createLevelLoader } from './levels/index.js';
import {
  SYSTEMS_LAYER,
  createAmbientAudioController,
  createCameraFollowSystem,
  createEnergyManager,
  createFlywheelSystem,
  createGameplayAudioController,
  createGateSystem,
  createHazardAudioController,
  createInteractionSystem,
  createMovementSystem,
  createProgressionSystem,
  createPuzzleSystem,
  createShadowSystem,
  createSiphonSystem,
  createTorqueAudioController,
  createTorqueSystem,
  createUiAudioController,
  createWaterVesselSystem
} from './systems/index.js';
import {
  DEFAULT_WORLD_LAYOUT,
  UI_LAYER,
  createAudioHudLayer,
  createAudioInputHandler,
  createCanvasRenderer,
  createChamberHudLayer,
  createCursorManager,
  createFlywheelHudLayer,
  createFailureOverlayLayer,
  createGateLayer,
  createInteractableSignifierLayer,
  createInteractionHighlightLayer,
  createInteractionPromptLayer,
  createMenuController,
  createMenuOverlayLayer,
  createObjectiveHudLayer,
  createPauseMenuController,
  createPauseOverlayLayer,
  createPlayerLayer,
  createShadowLayer,
  createRenderPipeline,
  createSiphonLayer,
  createTerminalOverlayController,
  createTorqueEffectsLayer,
  createTorqueHudLayer,
  createVictoryOverlayLayer,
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
 * Coordinates chamber-wide system resets in dependency-safe order so vessels,
 * siphons, gates, energy, player, interaction, and puzzle states stay consistent.
 */
export function createChamberResetHandler({
  movement = null,
  cameraSystem = null,
  waterVessels = null,
  siphons = null,
  gates = null,
  flywheel = null,
  energyManager = null,
  torque = null,
  interaction = null,
  shadow = null,
  puzzle = null,
  extraSystems = []
} = {}) {
  return function resetChamber(ctx) {
    movement?.reset?.(ctx);
    cameraSystem?.reset?.(ctx);
    waterVessels?.reset?.(ctx);
    siphons?.reset?.(ctx);
    gates?.reset?.(ctx);
    flywheel?.reset?.(ctx);
    energyManager?.reset?.({ resetFlywheel: false }, ctx);
    torque?.reset?.(ctx);
    interaction?.reset?.(ctx);
    shadow?.reset?.(ctx);
    puzzle?.reset?.(ctx);

    for (let i = 0; i < extraSystems.length; i += 1) {
      extraSystems[i]?.reset?.(ctx);
    }
  };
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
  worldLayout = undefined,
  levels = undefined,
  includePlayer = true,
  includeInteraction = true,
  includeFlywheel = true,
  includeEnergyManager = true,
  includeWaterVessels = true,
  includeSiphons = true,
  includeGates = true,
  includeTorque = true,
  includeAudio = true,
  includeShadow = true,
  includePuzzle = true,
  includeProgression = true,
  worldLayerOptions = {},
  playerLayerOptions = {},
  interactionLayerOptions = {},
  flywheelOptions = {},
  flywheelHudOptions = {},
  energyManagerOptions = {},
  waterVesselLayerOptions = {},
  siphonLayerOptions = {},
  gateLayerOptions = {},
  torqueOptions = {},
  torqueEffectsLayerOptions = {},
  torqueHudOptions = {},
  audioOptions = {},
  audioHudOptions = {},
  shadowOptions = {},
  shadowLayerOptions = {},
  puzzleOptions = {},
  progressionOptions = {},
  objectiveHudOptions = {},
  includePauseOverlay = true,
  pauseOverlayOptions = {},
  includeTerminalOverlays = true,
  victoryOverlayOptions = {},
  failureOverlayOptions = {},
  includeMenuOverlay = true,
  menuOverlayOptions = {},
  includeChamberHud = true,
  chamberHudOptions = {},
  startInMenu = false,
  onMenuInput = null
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
  const torqueSystem =
    flywheel && includeTorque
      ? createTorqueSystem({
          flywheel,
          energyManager,
          player,
          obstacles: GAME_CONFIG.world.obstacles,
          bounds: GAME_CONFIG.world.bounds,
          collision: GAME_CONFIG.collision,
          camera,
          config: GAME_CONFIG.torque,
          events,
          ...torqueOptions
        })
      : null;
  const audioManager = includeAudio
    ? createAudioManager({
        config: GAME_CONFIG.audio,
        events,
        ...audioOptions
      })
    : null;
  const audioLifecycle = audioManager
    ? createAudioLifecycleController({
        audio: audioManager,
        events
      })
    : null;
  const torqueAudioController =
    audioManager && torqueSystem
      ? createTorqueAudioController({
          audio: audioManager,
          torque: torqueSystem,
          events,
          manageGlobalLifecycle: false
        })
      : null;
  const gameplayAudioController = audioManager
    ? createGameplayAudioController({
        audio: audioManager,
        player,
        flywheel,
        energyManager,
        interaction,
        events
      })
    : null;
  const shadowSystem =
    includePlayer && includeShadow
      ? createShadowSystem({
          player,
          worldBounds: GAME_CONFIG.world.bounds,
          config: GAME_CONFIG.shadow,
          events,
          ...shadowOptions
        })
      : null;
  const hazardAudioController = audioManager
    ? createHazardAudioController({
        audio: audioManager,
        siphons: siphonSystem,
        gates: gateSystem,
        waterVessels,
        shadow: shadowSystem,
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
          gates: gateSystem,
          torque: torqueSystem,
          shadow: shadowSystem
        },
        config: GAME_CONFIG.puzzle,
        events,
        ...puzzleOptions
      })
    : null;
  const {
    storage: progressionBackend,
    storageAdapter: providedProgressionAdapter,
    ...restProgressionOptions
  } = progressionOptions;
  const progressionStorage = includeProgression
    ? providedProgressionAdapter ??
      createProgressionStorage({
        totalLevels: GAME_CONFIG.totalLevels,
        ...(progressionBackend !== undefined ? { storage: progressionBackend } : {})
      })
    : null;
  const progressionSystem = includeProgression
    ? createProgressionSystem({
        state,
        events,
        storage: progressionStorage,
        totalLevels: GAME_CONFIG.totalLevels,
        ...restProgressionOptions
      })
    : null;
  const uiAudioController = audioManager
    ? createUiAudioController({
        audio: audioManager,
        audioLifecycle,
        puzzle: puzzleSystem,
        progression: progressionSystem,
        events
      })
    : null;
  const ambientAudioController = audioManager
    ? createAmbientAudioController({
        audio: audioManager,
        audioLifecycle,
        progression: progressionSystem
      })
    : null;

  const worldLayers = includeWorldLayers
    ? registerIndustrialWorldLayers(
        pipeline,
        worldLayout !== undefined ? { ...worldLayerOptions, layout: worldLayout } : worldLayerOptions
      )
    : null;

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

  const gateLayer =
    gateSystem && !pipeline.hasLayer('world-gates') ? createGateLayer(gateLayerOptions) : null;
  if (gateLayer) {
    pipeline.register('machinery', gateLayer, {
      id: 'world-gates',
      order: 10
    });
  }

  if (interaction && !pipeline.hasLayer('world-interactable-signifiers')) {
    pipeline.register('machinery', createInteractableSignifierLayer(), {
      id: 'world-interactable-signifiers',
      order: 5
    });
  }

  if (interaction && !pipeline.hasLayer('world-interaction-highlight')) {
    pipeline.register('entities', createInteractionHighlightLayer(), {
      id: 'world-interaction-highlight',
      order: -10
    });
  }

  const torqueEffectsLayer =
    torqueSystem && !pipeline.hasLayer('world-torque-effects')
      ? createTorqueEffectsLayer(torqueEffectsLayerOptions)
      : null;
  if (torqueEffectsLayer) {
    pipeline.register('atmosphere', torqueEffectsLayer, {
      id: 'world-torque-effects',
      order: 10
    });
  }

  if (shadowSystem && !pipeline.hasLayer('world-shadow')) {
    pipeline.register('entities', createShadowLayer(shadowLayerOptions), {
      id: 'world-shadow',
      order: -5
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

  const chamberHudLayer =
    includeChamberHud && !pipeline.hasLayer('ui-chamber-hud')
      ? createChamberHudLayer(chamberHudOptions)
      : null;
  if (chamberHudLayer) {
    pipeline.register('ui', chamberHudLayer, {
      id: 'ui-chamber-hud',
      order: 12
    });
  }

  if (puzzleSystem && !pipeline.hasLayer('ui-objective-hud')) {
    pipeline.register('ui', createObjectiveHudLayer(objectiveHudOptions), {
      id: 'ui-objective-hud',
      order: 15
    });
  }

  const torqueHudLayer =
    torqueSystem && !pipeline.hasLayer('ui-torque-hud')
      ? createTorqueHudLayer(torqueHudOptions)
      : null;
  if (torqueHudLayer) {
    pipeline.register('ui', torqueHudLayer, {
      id: 'ui-torque-hud',
      order: 18
    });
  }

  const interactionPromptLayer =
    interaction && !pipeline.hasLayer('ui-interaction-prompt')
      ? createInteractionPromptLayer(interactionLayerOptions)
      : null;
  if (interactionPromptLayer) {
    pipeline.register('ui', interactionPromptLayer, {
      id: 'ui-interaction-prompt',
      order: 20
    });
  }

  const audioHudLayer =
    audioManager && !pipeline.hasLayer('ui-audio-hud')
      ? createAudioHudLayer(audioHudOptions)
      : null;
  if (audioHudLayer) {
    pipeline.register('ui', audioHudLayer, {
      id: 'ui-audio-hud',
      order: 55
    });
  }

  const terminalOverlays =
    includePuzzle && includeTerminalOverlays
      ? createTerminalOverlayController({ config: GAME_CONFIG })
      : null;
  if (terminalOverlays && !pipeline.hasLayer('ui-victory-overlay')) {
    pipeline.register('ui', createVictoryOverlayLayer(victoryOverlayOptions), {
      id: 'ui-victory-overlay',
      order: 40
    });
  }
  if (terminalOverlays && !pipeline.hasLayer('ui-failure-overlay')) {
    pipeline.register('ui', createFailureOverlayLayer(failureOverlayOptions), {
      id: 'ui-failure-overlay',
      order: 45
    });
  }

  const pauseMenu = includePauseOverlay ? createPauseMenuController({ config: GAME_CONFIG }) : null;
  if (includePauseOverlay && !pipeline.hasLayer('ui-pause-overlay')) {
    pipeline.register('ui', createPauseOverlayLayer(pauseOverlayOptions), {
      id: 'ui-pause-overlay',
      order: 50
    });
  }

  const menuController = includeMenuOverlay
    ? createMenuController({
        progression: progressionSystem,
        state,
        events,
        config: GAME_CONFIG
      })
    : null;
  if (includeMenuOverlay && !pipeline.hasLayer('ui-menu-overlay')) {
    pipeline.register('ui', createMenuOverlayLayer(menuOverlayOptions), {
      id: 'ui-menu-overlay',
      order: 60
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

  const cursorManager = createCursorManager({
    canvas,
    state,
    input,
    camera,
    player,
    events,
    config: GAME_CONFIG
  });

  const unbindInput = bindBrowserInput({
    targetWindow: win,
    canvas,
    controller: input,
    config: GAME_CONFIG,
    onPointerUpdate: cursorManager.sync
  });
  const unbindAudioUnlock = audioManager
    ? bindBrowserAudioUnlock({
        targetWindow: win,
        targetDocument: doc,
        canvas,
        audio: audioManager,
        getState: () => state,
        recoverOnSuspend: true
      })
    : () => {};

  const movementSystem = includePlayer
    ? systems.find((system) => system?.name === 'movement') ?? createMovementSystem({ player })
    : null;
  const cameraSystem =
    systems.find((system) => system?.name === 'camera') ??
    (includePlayer
      ? createCameraFollowSystem({ camera, target: player })
      : { name: 'camera', update: (dt) => camera.update(dt) });

  const engineSystems = [];
  if (movementSystem) {
    engineSystems.push(movementSystem);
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
  if (torqueSystem && !systems.some((system) => system?.name === 'torque')) {
    engineSystems.push(torqueSystem);
  }
  if (torqueAudioController && !systems.some((system) => system?.name === 'torqueAudio')) {
    engineSystems.push(torqueAudioController);
  }
  if (audioLifecycle && !systems.some((system) => system?.name === 'audioLifecycle')) {
    engineSystems.push(audioLifecycle);
  }
  if (gameplayAudioController && !systems.some((system) => system?.name === 'gameplayAudio')) {
    engineSystems.push(gameplayAudioController);
  }
  if (shadowSystem && !systems.some((system) => system?.name === 'shadow')) {
    engineSystems.push(shadowSystem);
  }
  if (hazardAudioController && !systems.some((system) => system?.name === 'hazardAudio')) {
    engineSystems.push(hazardAudioController);
  }
  if (puzzleSystem && !systems.some((system) => system?.name === 'puzzle')) {
    engineSystems.push(puzzleSystem);
  }
  if (progressionSystem && !systems.some((system) => system?.name === 'progression')) {
    engineSystems.push(progressionSystem);
  }
  if (uiAudioController && !systems.some((system) => system?.name === 'uiAudio')) {
    engineSystems.push(uiAudioController);
  }
  if (ambientAudioController && !systems.some((system) => system?.name === 'ambientAudio')) {
    engineSystems.push(ambientAudioController);
  }
  if (cameraSystem) {
    engineSystems.push(cameraSystem);
  }
  const builtInNames = new Set(engineSystems.map((system) => system.name));
  const extraSystems = systems.filter((system) => !builtInNames.has(system.name));
  engineSystems.push(...extraSystems);

  const controllerResetList = [];
  if (pauseMenu) {
    controllerResetList.push(pauseMenu);
  }
  if (terminalOverlays) {
    controllerResetList.push(terminalOverlays);
  }
  if (menuController) {
    controllerResetList.push(menuController);
  }
  if (torqueEffectsLayer) {
    controllerResetList.push({ reset: () => torqueEffectsLayer.reset() });
  }
  if (gateLayer) {
    controllerResetList.push({ reset: () => gateLayer.reset() });
  }
  if (interactionPromptLayer) {
    controllerResetList.push({ reset: () => interactionPromptLayer.reset() });
  }
  if (torqueAudioController) {
    controllerResetList.push(torqueAudioController);
  }
  if (audioLifecycle) {
    controllerResetList.push(audioLifecycle);
  } else if (audioManager) {
    controllerResetList.push({ reset: (ctx) => audioManager.reset(ctx?.state) });
  }
  if (gameplayAudioController) {
    controllerResetList.push(gameplayAudioController);
  }
  if (hazardAudioController) {
    controllerResetList.push(hazardAudioController);
  }
  if (uiAudioController) {
    controllerResetList.push(uiAudioController);
  }
  if (ambientAudioController) {
    controllerResetList.push(ambientAudioController);
  }

  const onRestart = createChamberResetHandler({
    movement: movementSystem,
    cameraSystem,
    waterVessels,
    siphons: siphonSystem,
    gates: gateSystem,
    flywheel,
    energyManager,
    torque: torqueSystem,
    interaction,
    shadow: shadowSystem,
    puzzle: puzzleSystem,
    extraSystems: [...controllerResetList, ...extraSystems]
  });

  let levelLoader = null;
  let game = null;

  const advanceToNextChamber = () => {
    if (!levelLoader || !game) {
      return false;
    }
    const prog = progressionSystem?.getSnapshot?.() ?? state.getSnapshot().progression;
    const current = prog?.currentLevel ?? 1;
    const nextLevelNumber = current + 1;
    const total = prog?.totalLevels ?? GAME_CONFIG.totalLevels;
    if (nextLevelNumber > total || !levelLoader.hasLevel(nextLevelNumber)) {
      return false;
    }
    if (progressionSystem && !progressionSystem.canSelectLevel(nextLevelNumber)) {
      return false;
    }
    pauseMenu?.reset?.({ state, events });
    terminalOverlays?.reset?.({ state, events });
    const loaded = levelLoader.loadLevel(nextLevelNumber, {
      enforceProgression: true,
      start: true,
      startLoop: game.isLoopRunning()
    });
    return Boolean(loaded);
  };

  const returnToMainMenu = () => {
    if (!menuController || !game) {
      return false;
    }
    pauseMenu?.reset?.({ state, events });
    terminalOverlays?.reset?.({ state, events });
    torqueAudioController?.reset?.({ state, events });
    audioManager?.stopAll?.(0.02);
    menuController.reset({ state, events });
    game.enterMenu({ startLoop: game.isLoopRunning() });
    menuController.syncSlice({ state, events });
    game.render(0);
    return true;
  };

  const onAudioInput = audioManager
    ? createAudioInputHandler({ audio: audioManager, config: GAME_CONFIG })
    : null;

  game = createGame({
    config: GAME_CONFIG,
    events,
    state,
    input,
    systems: engineSystems,
    renderer,
    onRestart,
    onNextLevel: advanceToNextChamber,
    onMainMenu: menuController ? returnToMainMenu : null,
    onMenuInput: onMenuInput ?? (menuController ? menuController.handleMenuInput : null),
    onPausedInput: pauseMenu ? pauseMenu.handlePausedInput : null,
    onTerminalInput: terminalOverlays ? terminalOverlays.handleTerminalInput : null,
    onAudioInput,
    onCursorSync: cursorManager.sync
  });

  const setWorldLayout = (nextLayout) => {
    if (!worldLayers) {
      return null;
    }
    const updated = worldLayers.setLayout(nextLayout);
    for (let i = 0; i < worldLayers.cacheKeys.length; i += 1) {
      renderer.invalidateSurface(worldLayers.cacheKeys[i]);
    }
    gateLayer?.reset?.();
    interactionPromptLayer?.reset?.();
    torqueEffectsLayer?.reset?.();
    return updated;
  };

  const resetControllers = (ctx) => {
    const list = [...controllerResetList, ...extraSystems];
    for (let i = 0; i < list.length; i += 1) {
      list[i]?.reset?.(ctx);
    }
  };

  const defaultBootstrapLevel = {
    number: 1,
    id: 'level-1-demo-chamber',
    name: 'The Silent Reservoir',
    subtitle: 'Chamber Calibration',
    worldLayout: worldLayout ?? DEFAULT_WORLD_LAYOUT,
    obstacles: GAME_CONFIG.world.obstacles,
    player: {
      spawnX: player ? player.getSpawn().x : GAME_CONFIG.player.spawnX,
      spawnY: player ? player.getSpawn().y : GAME_CONFIG.player.spawnY,
      facingX: player ? player.getSpawn().facingX : 0,
      facingY: player ? player.getSpawn().facingY : -1
    },
    camera: {
      worldBounds: cameraSystem?.getWorldBounds?.() ?? GAME_CONFIG.cameraFollow.worldBounds
    },
    flywheel: {
      initialEnergy: flywheel ? flywheel.getInitialEnergy() : GAME_CONFIG.flywheel.initialEnergy
    },
    torque: torqueSystem ? torqueSystem.getConfig() : { enabled: GAME_CONFIG.torque.enabled },
    shadow: {
      enabled: shadowSystem ? shadowSystem.isEnabled() : GAME_CONFIG.shadow.enabled,
      worldBounds: shadowSystem ? shadowSystem.getWorldBounds() : GAME_CONFIG.world.bounds
    },
    vessels,
    siphons,
    gates,
    interactables,
    puzzle
  };

  const hasCustomLevel1 = Array.isArray(levels) && levels.some((entry) => entry?.number === 1);
  const registeredLevelList = Array.isArray(levels)
    ? hasCustomLevel1
      ? levels
      : [defaultBootstrapLevel, ...levels]
    : [defaultBootstrapLevel];

  levelLoader = createLevelLoader({
    levels: registeredLevelList,
    initialLevelNumber: 1,
    totalLevels: GAME_CONFIG.totalLevels,
    game,
    state,
    events,
    progression: progressionSystem,
    player,
    movement: movementSystem,
    cameraSystem,
    flywheel,
    energyManager,
    waterVessels,
    siphons: siphonSystem,
    gates: gateSystem,
    interaction,
    torque: torqueSystem,
    shadow: shadowSystem,
    puzzle: puzzleSystem,
    setWorldLayout,
    resetControllers
  });

  if (hasCustomLevel1) {
    levelLoader.loadLevel(1, {
      enforceProgression: false,
      start: false,
      startLoop: false
    });
  } else {
    state.setSystemSlice(
      'chamber',
      Object.freeze({
        number: defaultBootstrapLevel.number,
        id: defaultBootstrapLevel.id,
        name: defaultBootstrapLevel.name,
        subtitle: defaultBootstrapLevel.subtitle
      })
    );
  }

  if (menuController) {
    menuController.setLevels(levelLoader.getRegisteredLevels());
    menuController.setLevelLoader(levelLoader);
    menuController.syncSlice({ state, events });
  }

  const offMenuEnteredSync = events.on('game:menuEntered', () => {
    menuController?.syncSlice?.({ state, events });
  });
  const offGameStartedSync = events.on('game:started', () => {
    menuController?.syncSlice?.({ state, events });
  });
  const offMenuProgCompleted = events.on('progression:levelCompleted', () => {
    menuController?.syncSlice?.({ state, events });
  });
  const offMenuProgUnlocked = events.on('progression:levelUnlocked', () => {
    menuController?.syncSlice?.({ state, events });
  });
  const offMenuProgReset = events.on('progression:reset', () => {
    menuController?.syncSlice?.({ state, events });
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
    win.removeEventListener?.('beforeunload', destroy);
    offMenuEnteredSync();
    offGameStartedSync();
    offMenuProgCompleted();
    offMenuProgUnlocked();
    offMenuProgReset();
    unbindInput();
    unbindAudioUnlock();
    cursorManager.destroy();
    torqueEffectsLayer?.destroy?.();
    torqueHudLayer?.destroy?.();
    audioHudLayer?.destroy?.();
    chamberHudLayer?.destroy?.();
    game.destroy();
    audioManager?.destroy?.();
  };

  win.addEventListener?.('beforeunload', destroy, { once: true });

  audioManager?.syncState?.(state);
  game.init();
  if (startInMenu) {
    game.enterMenu();
  } else {
    game.start();
  }

  return Object.freeze({
    game,
    state,
    events,
    input,
    camera,
    pipeline,
    renderer,
    worldLayers,
    setWorldLayout,
    levelLoader,
    loadLevel: levelLoader.loadLevel,
    player,
    movement: movementSystem,
    cameraSystem,
    interaction,
    flywheel,
    energyManager,
    waterVessels,
    siphons: siphonSystem,
    gates: gateSystem,
    torque: torqueSystem,
    audio: audioManager,
    audioLifecycle,
    gameplayAudio: gameplayAudioController,
    hazardAudio: hazardAudioController,
    uiAudio: uiAudioController,
    ambientAudio: ambientAudioController,
    torqueAudio: torqueAudioController,
    shadow: shadowSystem,
    puzzle: puzzleSystem,
    progression: progressionSystem,
    progressionStorage,
    menu: menuController,
    cursor: cursorManager,
    restart: game.restart,
    destroy,
    getSystemOrder: () => Object.freeze(engineSystems.map((system) => system.name))
  });
}

export function startBrowserCampaign() {
  return bootstrapGame({
    levels: CAMPAIGN_LEVELS,
    startInMenu: true
  });
}

if (typeof document !== 'undefined' && typeof window !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startBrowserCampaign, { once: true });
  } else {
    startBrowserCampaign();
  }
}
