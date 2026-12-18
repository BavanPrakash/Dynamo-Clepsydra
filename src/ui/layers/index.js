import { createBackgroundLayer, createFloorLayer, createStructuresLayer } from './environment.js';
import { createMachineryLayer } from './machinery.js';
import { DEFAULT_WORLD_LAYOUT, createWorldLayoutState } from '../worldLayout.js';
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
import {
  SIGNIFIER_KINDS,
  SIGNIFIER_VISUAL_STATES,
  classifyInteractableSignifier,
  createInteractableSignifierLayer,
  resolveSignifierVisualState
} from './interactableSignifiers.js';
import { createFlywheelHudLayer } from './flywheel.js';
import { createWaterVesselLayer, formatVesselReadout } from './waterVessels.js';
import { createSiphonLayer } from './siphons.js';
import { createGateLayer } from './gates.js';
import { createObjectiveHudLayer } from './objectives.js';
import {
  createTorqueEffectsLayer,
  createTorqueHudLayer,
  getTorqueHudLayout
} from './torque.js';
import {
  createAudioHudLayer,
  createAudioInputHandler,
  drawAudioMuteBadge,
  getAudioHudLayout,
  getMenuAudioHudLayout,
  handleAudioToggleInput,
  hitTestAudioToggleButton,
  hitTestMenuAudioToggleButton
} from './audio.js';
import {
  createChamberHudLayer,
  formatChamberLabel,
  getChamberHudLayout
} from './chamberHud.js';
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
  isPuzzleTerminalState,
  resolveTerminalOverlayContext
} from './terminalOverlays.js';
import {
  MENU_BUTTON_IDS,
  MENU_CONFIRM_BUTTON_IDS,
  MENU_CONTROL_ENTRIES,
  MENU_LEVEL_STATUS,
  MENU_SCREENS,
  RESET_CAMPAIGN_DIALOG_COPY,
  createMenuController,
  createMenuOverlayLayer,
  getMenuOverlayLayout,
  getResetCampaignConfirmLayout,
  hitTestMenuOverlayButton,
  hitTestResetCampaignConfirmButton,
  levelButtonId
} from './menuOverlay.js';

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
  SIGNIFIER_KINDS,
  SIGNIFIER_VISUAL_STATES,
  classifyInteractableSignifier,
  createInteractableSignifierLayer,
  resolveSignifierVisualState,
  createFlywheelHudLayer,
  createWaterVesselLayer,
  formatVesselReadout,
  createSiphonLayer,
  createGateLayer,
  createObjectiveHudLayer,
  createTorqueEffectsLayer,
  createTorqueHudLayer,
  getTorqueHudLayout,
  createAudioHudLayer,
  createAudioInputHandler,
  drawAudioMuteBadge,
  getAudioHudLayout,
  getMenuAudioHudLayout,
  handleAudioToggleInput,
  hitTestAudioToggleButton,
  hitTestMenuAudioToggleButton,
  createChamberHudLayer,
  formatChamberLabel,
  getChamberHudLayout,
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
  isPuzzleTerminalState,
  resolveTerminalOverlayContext,
  MENU_BUTTON_IDS,
  MENU_CONFIRM_BUTTON_IDS,
  MENU_CONTROL_ENTRIES,
  MENU_LEVEL_STATUS,
  MENU_SCREENS,
  RESET_CAMPAIGN_DIALOG_COPY,
  createMenuController,
  createMenuOverlayLayer,
  getMenuOverlayLayout,
  getResetCampaignConfirmLayout,
  hitTestMenuOverlayButton,
  hitTestResetCampaignConfirmButton,
  levelButtonId
};

export const WORLD_SURFACE_CACHE_KEYS = Object.freeze([
  'world:background',
  'world:floor',
  'world:structures',
  'world:machinery-static',
  'world:shadows-static',
  'world:lighting-vignette',
  'world:foreground'
]);

function resolveInitialOptionsLayout(options) {
  if (options.layout !== undefined) {
    return options.layout;
  }
  const hasLegacyOverrides =
    options.floor !== undefined ||
    options.lighting !== undefined ||
    options.atmosphere !== undefined;
  if (!hasLegacyOverrides) {
    return DEFAULT_WORLD_LAYOUT;
  }
  const partial = {};
  if (options.floor && (options.floor.tileSize !== undefined || options.floor.seed !== undefined)) {
    partial.floor = {
      ...(options.floor.tileSize !== undefined ? { tileSize: options.floor.tileSize } : {}),
      ...(options.floor.seed !== undefined ? { seed: options.floor.seed } : {})
    };
  }
  if (
    options.lighting &&
    (options.lighting.enableShadows !== undefined ||
      options.lighting.enableLights !== undefined ||
      options.lighting.glowIntensity !== undefined ||
      options.lighting.ambientOpacity !== undefined)
  ) {
    partial.lighting = {
      ...(options.lighting.enableShadows !== undefined
        ? { enableShadows: options.lighting.enableShadows }
        : {}),
      ...(options.lighting.enableLights !== undefined
        ? { enableLights: options.lighting.enableLights }
        : {}),
      ...(options.lighting.glowIntensity !== undefined
        ? { glowIntensity: options.lighting.glowIntensity }
        : {}),
      ...(options.lighting.ambientOpacity !== undefined
        ? { ambientOpacity: options.lighting.ambientOpacity }
        : {})
    };
  }
  if (
    options.atmosphere &&
    (options.atmosphere.fogOpacity !== undefined ||
      options.atmosphere.fogSpeed !== undefined ||
      options.atmosphere.particleCount !== undefined ||
      options.atmosphere.seed !== undefined ||
      options.atmosphere.width !== undefined ||
      options.atmosphere.height !== undefined)
  ) {
    partial.atmosphere = {
      ...(options.atmosphere.fogOpacity !== undefined
        ? { fogOpacity: options.atmosphere.fogOpacity }
        : {}),
      ...(options.atmosphere.fogSpeed !== undefined
        ? { fogSpeed: options.atmosphere.fogSpeed }
        : {}),
      ...(options.atmosphere.particleCount !== undefined
        ? { particleCount: options.atmosphere.particleCount }
        : {}),
      ...(options.atmosphere.seed !== undefined ? { seed: options.atmosphere.seed } : {}),
      ...(options.atmosphere.width !== undefined || options.atmosphere.height !== undefined
        ? {
            bounds: {
              minX: 0,
              minY: 0,
              maxX: options.atmosphere.width ?? 960,
              maxY: options.atmosphere.height ?? 540
            }
          }
        : {})
    };
  }
  return Object.keys(partial).length > 0 ? partial : DEFAULT_WORLD_LAYOUT;
}

/**
 * Registers the 7 Dark Industrial Fantasy world layers onto a render pipeline
 * or CanvasRenderer in canonical layer order, sharing a runtime-configurable WorldLayout.
 */
export function registerIndustrialWorldLayers(target, options = {}) {
  const registerFn = target?.registerLayer ?? target?.register;
  if (typeof registerFn !== 'function') {
    throw new TypeError('registerIndustrialWorldLayers requires a renderer or pipeline.');
  }

  const layoutState =
    options.layoutState ?? createWorldLayoutState(resolveInitialOptionsLayout(options));
  const invalidateSurface =
    typeof options.invalidateSurface === 'function'
      ? options.invalidateSurface
      : typeof target?.invalidateSurface === 'function'
        ? target.invalidateSurface
        : null;

  const cacheKeys = Object.freeze([
    options.background?.cacheKey ?? 'world:background',
    options.floor?.cacheKey ?? 'world:floor',
    options.structures?.cacheKey ?? 'world:structures',
    options.machinery?.cacheKey ?? 'world:machinery-static',
    'world:shadows-static',
    'world:lighting-vignette',
    options.foreground?.cacheKey ?? 'world:foreground'
  ]);

  const definitions = [
    {
      id: 'world-background',
      pass: 'backdrop',
      draw: createBackgroundLayer({ ...(options.background ?? {}), layoutState })
    },
    {
      id: 'world-floor',
      pass: 'floor',
      draw: createFloorLayer({ ...(options.floor ?? {}), layoutState })
    },
    {
      id: 'world-structures',
      pass: 'structures',
      draw: createStructuresLayer({ ...(options.structures ?? {}), layoutState })
    },
    {
      id: 'world-machinery',
      pass: 'machinery',
      draw: createMachineryLayer({ ...(options.machinery ?? {}), layoutState })
    },
    {
      id: 'world-lighting',
      pass: 'lighting',
      draw: createLightingLayer({ ...(options.lighting ?? {}), layoutState })
    },
    {
      id: 'world-atmosphere',
      pass: 'atmosphere',
      draw: createAtmosphereLayer({ ...(options.atmosphere ?? {}), layoutState })
    },
    {
      id: 'world-foreground',
      pass: 'foreground',
      draw: createForegroundLayer({ ...(options.foreground ?? {}), layoutState })
    }
  ];

  const unsubscribers = definitions.map((def) =>
    registerFn(def.pass, def.draw, { id: def.id, order: 0 })
  );

  return Object.freeze({
    layerIds: Object.freeze(definitions.map((d) => d.id)),
    cacheKeys,
    setLayout(nextLayout) {
      const updated = layoutState.setLayout(nextLayout);
      if (invalidateSurface) {
        for (let i = 0; i < cacheKeys.length; i += 1) {
          invalidateSurface(cacheKeys[i]);
        }
      }
      return updated;
    },
    getLayout: () => layoutState.getLayout(),
    getLayoutVersion: () => layoutState.getVersion(),
    unregisterAll() {
      for (const unsub of unsubscribers) {
        unsub();
      }
    }
  });
}
