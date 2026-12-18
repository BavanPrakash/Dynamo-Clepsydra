/**
 * UI and rendering module namespace.
 * Exports palette tokens, ordered render pipeline, Canvas 2D renderer, and world/UI layers.
 */
export const UI_LAYER = Object.freeze({
  name: 'ui',
  status: 'foundation'
});

export { PALETTE } from './palette.js';
export { CURSOR_TYPES, createCursorManager, resolveCanvasCursor } from './cursor.js';
export { PASS_SPACE, RENDER_PASSES, createRenderPipeline } from './pipeline.js';
export { createCanvasRenderer } from './renderer.js';
export {
  DEFAULT_WORLD_LAYOUT,
  createWorldLayoutState,
  normalizeWorldLayout
} from './worldLayout.js';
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
  levelButtonId,
  registerIndustrialWorldLayers,
  WORLD_SURFACE_CACHE_KEYS
} from './layers/index.js';
