/**
 * Systems module namespace.
 * Exports collision, top-down movement, camera-follow, interaction, and flywheel systems.
 */
export const SYSTEMS_LAYER = Object.freeze({
  name: 'systems',
  status: 'foundation'
});

export { toAabb, rectsOverlap, clampPositionToBounds, resolveAxisSeparatedMove } from './collision.js';
export { createMovementSystem } from './movement.js';
export { createCameraFollowSystem } from './cameraFollow.js';
export { createInteractionSystem } from './interaction.js';
export { createFlywheelSystem } from './flywheel.js';
export { createEnergyManager } from './energyManager.js';
export { createWaterVesselSystem } from './waterVessel.js';
export { createSiphonSystem } from './siphon.js';
export { createGateSystem } from './gate.js';
export {
  PUZZLE_STATUS,
  OBJECTIVE_STATUS,
  DEFAULT_CONDITION_EVALUATORS,
  normalizePuzzleDefinition,
  createPuzzleSystem
} from './puzzle.js';
export { createShadowSystem } from './shadow.js';
export { TORQUE_STATES, validateTorqueConfig, createTorqueSystem } from './torque.js';
export { createTorqueAudioController } from './torqueAudio.js';
export { createGameplayAudioController } from './gameplayAudio.js';
export { createHazardAudioController } from './hazardAudio.js';
export { createUiAudioController } from './uiAudio.js';
export {
  AMBIENT_DRONE_VOICE_ID,
  AMBIENT_TEXTURE_VOICE_ID,
  AMBIENT_TAG,
  resolveChamberAmbientProfile,
  createAmbientAudioController
} from './ambientAudio.js';
export { createProgressionSystem } from './progression.js';
