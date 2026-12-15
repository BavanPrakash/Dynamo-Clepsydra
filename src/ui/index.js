/**
 * UI module namespace.
 * Reserved for HUD, level progression indicators, and chamber overlays.
 */
export const UI_LAYER = Object.freeze({
  name: 'ui',
  status: 'foundation'
});

export { createCanvasRenderer } from './renderer.js';
