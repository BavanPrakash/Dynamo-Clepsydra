/**
 * Core foundational project metadata, loop timing defaults, display bounds,
 * and declarative input bindings. Gameplay mechanics and level data are excluded.
 */
export const INPUT_BINDINGS = Object.freeze({
  moveUp: Object.freeze(['KeyW', 'ArrowUp']),
  moveDown: Object.freeze(['KeyS', 'ArrowDown']),
  moveLeft: Object.freeze(['KeyA', 'ArrowLeft']),
  moveRight: Object.freeze(['KeyD', 'ArrowRight']),
  chargeFlywheel: Object.freeze(['Space']),
  interactGate: Object.freeze(['KeyE', 'Enter']),
  pause: Object.freeze(['Escape', 'KeyP']),
  restart: Object.freeze(['KeyR'])
});

export const GAME_CONFIG = Object.freeze({
  id: 'dynamo-clepsydra',
  title: 'Dynamo Clepsydra',
  stage: 'foundation',
  canvasId: 'game-canvas',
  canvasWidth: 960,
  canvasHeight: 540,
  maxDevicePixelRatio: 2,
  totalLevels: 5,
  shadowDelaySeconds: 3,
  fixedStepSeconds: 1 / 60,
  maxDeltaSeconds: 0.05,
  initialMode: 'boot',
  inputBindings: INPUT_BINDINGS
});
