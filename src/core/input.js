import { GAME_CONFIG, INPUT_BINDINGS } from './config.js';

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

/**
 * Converts browser client coordinates into logical canvas coordinates,
 * accounting for responsive CSS scaling.
 */
export function normalizeCanvasPoint(
  clientX,
  clientY,
  rect,
  canvasWidth = GAME_CONFIG.canvasWidth,
  canvasHeight = GAME_CONFIG.canvasHeight
) {
  if (!rect || rect.width <= 0 || rect.height <= 0) {
    return { x: 0, y: 0, inside: false };
  }

  const rawX = ((clientX - rect.left) / rect.width) * canvasWidth;
  const rawY = ((clientY - rect.top) / rect.height) * canvasHeight;
  const inside = rawX >= 0 && rawX <= canvasWidth && rawY >= 0 && rawY <= canvasHeight;

  return {
    x: clamp(rawX, 0, canvasWidth),
    y: clamp(rawY, 0, canvasHeight),
    inside
  };
}

/**
 * Pure keyboard and pointer state tracker testable without a browser DOM.
 */
export function createInputController(bindings = INPUT_BINDINGS) {
  const keysDown = new Set();
  const keysPressed = new Set();
  const keysReleased = new Set();

  const pointer = {
    x: 0,
    y: 0,
    inside: false,
    buttonsDown: new Set(),
    buttonsPressed: new Set(),
    buttonsReleased: new Set()
  };

  const boundCodes = new Set();
  for (const codes of Object.values(bindings)) {
    for (const code of codes) {
      boundCodes.add(code);
    }
  }

  function hasBoundCode(code) {
    return boundCodes.has(code);
  }

  function handleKeyDown(code, repeat = false) {
    if (typeof code !== 'string' || code.length === 0) {
      return;
    }
    if (!repeat && !keysDown.has(code)) {
      keysPressed.add(code);
    }
    keysDown.add(code);
  }

  function handleKeyUp(code) {
    if (typeof code !== 'string' || code.length === 0) {
      return;
    }
    if (keysDown.delete(code)) {
      keysReleased.add(code);
    }
  }

  function updatePointerPosition(x, y, inside = true) {
    if (typeof x === 'number' && Number.isFinite(x)) {
      pointer.x = x;
    }
    if (typeof y === 'number' && Number.isFinite(y)) {
      pointer.y = y;
    }
    pointer.inside = Boolean(inside);
  }

  function handlePointerMove(x, y, inside = true) {
    updatePointerPosition(x, y, inside);
  }

  function handlePointerDown(button = 0, x, y, inside = true) {
    if (x !== undefined || y !== undefined) {
      updatePointerPosition(x, y, inside);
    }
    if (!pointer.buttonsDown.has(button)) {
      pointer.buttonsPressed.add(button);
    }
    pointer.buttonsDown.add(button);
  }

  function handlePointerUp(button = 0, x, y, inside = true) {
    if (x !== undefined || y !== undefined) {
      updatePointerPosition(x, y, inside);
    }
    if (pointer.buttonsDown.delete(button)) {
      pointer.buttonsReleased.add(button);
    }
  }

  function handlePointerLeave() {
    pointer.inside = false;
  }

  function isKeyDown(code) {
    return keysDown.has(code);
  }

  function wasKeyPressed(code) {
    return keysPressed.has(code);
  }

  function wasKeyReleased(code) {
    return keysReleased.has(code);
  }

  function matchesAction(action, predicate) {
    const codes = bindings[action];
    if (!codes) {
      return false;
    }
    return codes.some(predicate);
  }

  function isActionDown(action) {
    return matchesAction(action, isKeyDown);
  }

  function wasActionPressed(action) {
    return matchesAction(action, wasKeyPressed);
  }

  function wasActionReleased(action) {
    return matchesAction(action, wasKeyReleased);
  }

  function isPointerDown(button = 0) {
    return pointer.buttonsDown.has(button);
  }

  function wasPointerPressed(button = 0) {
    return pointer.buttonsPressed.has(button);
  }

  function wasPointerReleased(button = 0) {
    return pointer.buttonsReleased.has(button);
  }

  function getPointer() {
    return Object.freeze({
      x: pointer.x,
      y: pointer.y,
      inside: pointer.inside,
      buttonsDown: Object.freeze([...pointer.buttonsDown]),
      buttonsPressed: Object.freeze([...pointer.buttonsPressed]),
      buttonsReleased: Object.freeze([...pointer.buttonsReleased])
    });
  }

  /**
   * Clears one-shot edge flags after a simulation step consumes them.
   */
  function consumeStep() {
    keysPressed.clear();
    keysReleased.clear();
    pointer.buttonsPressed.clear();
    pointer.buttonsReleased.clear();
  }

  /**
   * Clears all held and edge-triggered input state (e.g. on focus loss).
   */
  function reset() {
    keysDown.clear();
    pointer.buttonsDown.clear();
    pointer.inside = false;
    consumeStep();
  }

  return Object.freeze({
    hasBoundCode,
    handleKeyDown,
    handleKeyUp,
    handlePointerMove,
    handlePointerDown,
    handlePointerUp,
    handlePointerLeave,
    isKeyDown,
    wasKeyPressed,
    wasKeyReleased,
    isActionDown,
    wasActionPressed,
    wasActionReleased,
    isPointerDown,
    wasPointerPressed,
    wasPointerReleased,
    getPointer,
    consumeStep,
    reset
  });
}

/**
 * Binds DOM keyboard and pointer listeners to an InputController and
 * returns a cleanup function that removes every listener.
 */
export function bindBrowserInput({
  targetWindow = globalThis.window,
  canvas,
  controller,
  config = GAME_CONFIG,
  onPointerUpdate = null
}) {
  if (!targetWindow || !canvas || !controller) {
    return () => {};
  }

  const notifyPointerUpdate = () => {
    if (typeof onPointerUpdate === 'function') {
      onPointerUpdate(controller.getPointer());
    }
  };

  const mapPointer = (event) => {
    const rect = canvas.getBoundingClientRect();
    return normalizeCanvasPoint(
      event.clientX,
      event.clientY,
      rect,
      config.canvasWidth,
      config.canvasHeight
    );
  };

  const onKeyDown = (event) => {
    if (controller.hasBoundCode(event.code)) {
      event.preventDefault();
    }
    controller.handleKeyDown(event.code, Boolean(event.repeat));
  };

  const onKeyUp = (event) => {
    if (controller.hasBoundCode(event.code)) {
      event.preventDefault();
    }
    controller.handleKeyUp(event.code);
  };

  const onPointerMove = (event) => {
    const point = mapPointer(event);
    controller.handlePointerMove(point.x, point.y, point.inside);
    notifyPointerUpdate();
  };

  const onPointerDown = (event) => {
    const point = mapPointer(event);
    controller.handlePointerDown(event.button, point.x, point.y, point.inside);
    notifyPointerUpdate();
  };

  const onPointerUp = (event) => {
    const point = mapPointer(event);
    controller.handlePointerUp(event.button, point.x, point.y, point.inside);
    notifyPointerUpdate();
  };

  const onPointerLeave = () => {
    controller.handlePointerLeave?.();
    notifyPointerUpdate();
  };

  const onBlur = () => {
    controller.reset();
    notifyPointerUpdate();
  };

  const onVisibilityChange = () => {
    if (targetWindow.document?.hidden) {
      controller.reset();
      notifyPointerUpdate();
    }
  };

  targetWindow.addEventListener('keydown', onKeyDown);
  targetWindow.addEventListener('keyup', onKeyUp);
  targetWindow.addEventListener('blur', onBlur);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointerleave', onPointerLeave);
  canvas.addEventListener('pointercancel', onPointerLeave);
  targetWindow.addEventListener('pointerup', onPointerUp);
  targetWindow.document?.addEventListener('visibilitychange', onVisibilityChange);

  return () => {
    targetWindow.removeEventListener('keydown', onKeyDown);
    targetWindow.removeEventListener('keyup', onKeyUp);
    targetWindow.removeEventListener('blur', onBlur);
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerdown', onPointerDown);
    canvas.removeEventListener('pointerleave', onPointerLeave);
    canvas.removeEventListener('pointercancel', onPointerLeave);
    targetWindow.removeEventListener('pointerup', onPointerUp);
    targetWindow.document?.removeEventListener('visibilitychange', onVisibilityChange);
  };
}
