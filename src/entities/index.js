/**
 * Entities module namespace.
 * Exports player and interactable entity factories while preserving placeholder metadata.
 */
export const ENTITIES_LAYER = Object.freeze({
  name: 'entities',
  status: 'foundation'
});

export { createPlayer } from './player.js';
export { createInteractable } from './interactable.js';
export { createWaterVessel } from './waterVessel.js';
export { SIPHON_STATES, createSiphon } from './siphon.js';
export { createGate } from './gate.js';
export { createShadow } from './shadow.js';
