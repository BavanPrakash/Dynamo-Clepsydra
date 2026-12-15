/**
 * Levels module namespace.
 * Exports the level loader, schema validator, and future chamber definitions.
 */
export const LEVELS_LAYER = Object.freeze({
  name: 'levels',
  status: 'foundation',
  registeredLevels: Object.freeze([])
});

export { createLevelLoader, normalizeLevelDefinition } from './levelLoader.js';
