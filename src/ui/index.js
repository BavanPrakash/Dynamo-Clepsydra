/**
 * UI and rendering module namespace.
 * Reserved for HUD, overlays, palette tokens, render pipeline, and Canvas 2D renderer.
 */
export const UI_LAYER = Object.freeze({
  name: 'ui',
  status: 'foundation'
});

export { PALETTE } from './palette.js';
export { PASS_SPACE, RENDER_PASSES, createRenderPipeline } from './pipeline.js';
export { createCanvasRenderer } from './renderer.js';
