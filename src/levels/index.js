import { LEVEL_1_SILENT_RESERVOIR } from './level1.js';
import { LEVEL_2_SILTED_SIPHON } from './level2.js';
import { LEVEL_3_COUNTERWEIGHT_VAULT } from './level3.js';
import { LEVEL_4_BACKSPIN_FOUNDRY } from './level4.js';
import { LEVEL_5_HEART_OF_DYNAMO } from './level5.js';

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
  LEVEL_2_SILTED_SIPHON,
  LEVEL_3_COUNTERWEIGHT_VAULT,
  LEVEL_4_BACKSPIN_FOUNDRY,
  LEVEL_5_HEART_OF_DYNAMO
]);

export {
  LEVEL_1_SILENT_RESERVOIR,
  LEVEL_2_SILTED_SIPHON,
  LEVEL_3_COUNTERWEIGHT_VAULT,
  LEVEL_4_BACKSPIN_FOUNDRY,
  LEVEL_5_HEART_OF_DYNAMO
};
export { createLevelLoader, normalizeLevelDefinition } from './levelLoader.js';
