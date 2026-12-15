/**
 * Systems module namespace.
 * Exports collision, top-down movement, camera-follow, and interaction systems.
 */
export const SYSTEMS_LAYER = Object.freeze({
  name: 'systems',
  status: 'foundation'
});

export { toAabb, rectsOverlap, clampPositionToBounds, resolveAxisSeparatedMove } from './collision.js';
export { createMovementSystem } from './movement.js';
export { createCameraFollowSystem } from './cameraFollow.js';
export { createInteractionSystem } from './interaction.js';
