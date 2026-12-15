/**
 * Entities module namespace.
 * Exports player entity factory while keeping placeholder metadata intact.
 */
export const ENTITIES_LAYER = Object.freeze({
  name: 'entities',
  status: 'foundation'
});

export { createPlayer } from './player.js';
