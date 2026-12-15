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
  createMovementSystem
} from './systems/index.js';
import {
  UI_LAYER,
  createCanvasRenderer,
  createPlayerLayer,
  createRenderPipeline,
  registerIndustrialWorldLayers
} from './ui/index.js';

export const FOUNDATION_LAYERS = Object.freeze([
  SYSTEMS_LAYER,
  ENTITIES_LAYER,
  LEVELS_LAYER,
  UI_LAYER
]);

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
 * environment layers, player entity/movement, input bindings, and Canvas 2D renderer.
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
  includeWorldLayers = true,
  includePlayer = true,
  worldLayerOptions = {},
  playerLayerOptions = {}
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

  if (includeWorldLayers) {
    registerIndustrialWorldLayers(pipeline, worldLayerOptions);
  }

  if (includePlayer && !pipeline.hasLayer('world-player')) {
    pipeline.register('entities', createPlayerLayer(playerLayerOptions), {
      id: 'world-player',
      order: 0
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
