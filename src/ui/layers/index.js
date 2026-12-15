import { DEFAULT_WORLD_LAYOUT, normalizeWorldLayout } from '../worldLayout.js';
import { createBackgroundLayer, createFloorLayer, createStructuresLayer } from './environment.js';
import { createMachineryLayer } from './machinery.js';
import {
  createAtmosphereLayer,
  createForegroundLayer,
  createLightingLayer
} from './atmosphere.js';
import { createPlayerLayer } from './player.js';
import { createShadowLayer } from './shadow.js';
import {
  createInteractionHighlightLayer,
  createInteractionPromptLayer
} from './interaction.js';
import { createFlywheelHudLayer } from './flywheel.js';
import { createWaterVesselLayer } from './waterVessels.js';
import { createSiphonLayer } from './siphons.js';
import { createGateLayer } from './gates.js';
import { createObjectiveHudLayer } from './objectives.js';
import {
  createTorqueEffectsLayer,
  createTorqueHudLayer,
  getTorqueHudLayout
} from './torque.js';
import { createAudioHudLayer, getAudioHudLayout, hitTestAudioToggleButton } from './audio.js';
import {
  PAUSE_BUTTON_IDS,
  PAUSE_CONTROL_HINTS,
  createPauseMenuController,
  createPauseOverlayLayer,
  getPauseOverlayLayout,
  hitTestPauseOverlayButton
} from './pauseOverlay.js';
import {
  TERMINAL_BUTTON_IDS,
  createFailureOverlayLayer,
  createTerminalOverlayController,
  createVictoryOverlayLayer,
  getTerminalOverlayLayout,
  hitTestTerminalOverlayButton,
  isPuzzleTerminalState
} from './terminalOverlays.js';

export {
  createBackgroundLayer,
  createFloorLayer,
  createStructuresLayer,
  createMachineryLayer,
  createLightingLayer,
  createAtmosphereLayer,
  createForegroundLayer,
  createPlayerLayer,
  createShadowLayer,
  createInteractionHighlightLayer,
  createInteractionPromptLayer,
  createFlywheelHudLayer,
  createWaterVesselLayer,
  createSiphonLayer,
  createGateLayer,
  createObjectiveHudLayer,
  createTorqueEffectsLayer,
  createTorqueHudLayer,
  getTorqueHudLayout,
  createAudioHudLayer,
  getAudioHudLayout,
  hitTestAudioToggleButton,
  PAUSE_BUTTON_IDS,
  PAUSE_CONTROL_HINTS,
  createPauseMenuController,
  createPauseOverlayLayer,
  getPauseOverlayLayout,
  hitTestPauseOverlayButton,
  TERMINAL_BUTTON_IDS,
  createFailureOverlayLayer,
  createTerminalOverlayController,
  createVictoryOverlayLayer,
  getTerminalOverlayLayout,
  hitTestTerminalOverlayButton,
  isPuzzleTerminalState
};

/**
 * Registers the 7 Dark Industrial Fantasy world layers onto a render pipeline
 * or CanvasRenderer in canonical layer order, with runtime layout updates
 * and offscreen surface invalidation.
 */
export function registerIndustrialWorldLayers(target, options = {}) {
  const registerFn = target?.registerLayer ?? target?.register;
  if (typeof registerFn !== 'function') {
    throw new TypeError('registerIndustrialWorldLayers requires a renderer or pipeline.');
  }

  let currentLayout = options.layout ? normalizeWorldLayout(options.layout) : DEFAULT_WORLD_LAYOUT;
  let layoutVersion = 0;
  const getLayout = () => ({ layout: currentLayout, version: layoutVersion });

  const staticSurfaceKeys = [
    options.background?.cacheKey ?? 'world:background',
    options.floor?.cacheKey ?? 'world:floor',
    options.structures?.cacheKey ?? 'world:structures',
    options.machinery?.cacheKey ?? 'world:machinery-static',
    'world:shadows-static',
    'world:lighting-vignette',
    options.foreground?.cacheKey ?? 'world:foreground'
  ];

  const definitions = [
    { id: 'world-background', pass: 'backdrop', draw: createBackgroundLayer({ getLayout, ...options.background }) },
    { id: 'world-floor', pass: 'floor', draw: createFloorLayer({ getLayout, ...options.floor }) },
    { id: 'world-structures', pass: 'structures', draw: createStructuresLayer({ getLayout, ...options.structures }) },
    { id: 'world-machinery', pass: 'machinery', draw: createMachineryLayer({ getLayout, ...options.machinery }) },
    { id: 'world-lighting', pass: 'lighting', draw: createLightingLayer({ getLayout, ...options.lighting }) },
    { id: 'world-atmosphere', pass: 'atmosphere', draw: createAtmosphereLayer({ getLayout, ...options.atmosphere }) },
    { id: 'world-foreground', pass: 'foreground', draw: createForegroundLayer({ getLayout, ...options.foreground }) }
  ];

  const unsubscribers = definitions.map((def) =>
    registerFn(def.pass, def.draw, { id: def.id, order: 0 })
  );

  function invalidateSurfacesOn(surfaceHost) {
    const invalidateFn = surfaceHost?.invalidateSurface ?? surfaceHost?.invalidate;
    if (typeof invalidateFn !== 'function') {
      return;
    }
    for (let i = 0; i < staticSurfaceKeys.length; i += 1) {
      invalidateFn(staticSurfaceKeys[i]);
    }
  }

  function setLayout(nextLayout, { renderer: surfaceHost = null } = {}) {
    currentLayout = normalizeWorldLayout(nextLayout);
    layoutVersion += 1;
    invalidateSurfacesOn(surfaceHost ?? target);
    return currentLayout;
  }

  return Object.freeze({
    layerIds: Object.freeze(definitions.map((d) => d.id)),
    getLayout: () => currentLayout,
    getLayoutVersion: () => layoutVersion,
    setLayout,
    unregisterAll() {
      for (const unsub of unsubscribers) {
        unsub();
      }
    }
  });
}
