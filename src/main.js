import { GAME_CONFIG } from './core/index.js';
import { SYSTEMS_LAYER } from './systems/index.js';
import { ENTITIES_LAYER } from './entities/index.js';
import { LEVELS_LAYER } from './levels/index.js';
import { UI_LAYER } from './ui/index.js';

export const FOUNDATION_LAYERS = Object.freeze([
  SYSTEMS_LAYER,
  ENTITIES_LAYER,
  LEVELS_LAYER,
  UI_LAYER
]);

/**
 * Verifies the presence of the target HTML5 Canvas element when running
 * in a browser context without initiating any gameplay loop.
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

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => locateGameCanvas(document), {
      once: true
    });
  } else {
    locateGameCanvas(document);
  }
}
