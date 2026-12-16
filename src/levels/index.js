import { LEVEL_1_SILENT_RESERVOIR } from './level1.js';
import { LEVEL_2_SILTED_SIPHON } from './level2.js';

/**
 * Levels module namespace.
 * Exports the level loader, schema validator, and future chamber definitions.
 */
export const LEVELS_LAYER = Object.freeze({
  name: 'levels',
  status: 'foundation',
  registeredLevels: Object.freeze([])
});

export const CAMPAIGN_LEVELS = Object.freeze([
  LEVEL_1_SILENT_RESERVOIR,
  LEVEL_2_SILTED_SIPHON
]);

export { LEVEL_1_SILENT_RESERVOIR, LEVEL_2_SILTED_SIPHON };
export { createLevelLoader, normalizeLevelDefinition } from './levelLoader.js';
