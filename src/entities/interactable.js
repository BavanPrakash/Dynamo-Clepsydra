import { INTERACTION_CONFIG } from '../core/config.js';

function assertNonEmptyString(value, label) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new TypeError(`${label} must be a non-empty string.`);
  }
}

function assertFiniteNumber(value, label) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new TypeError(`${label} must be a finite number, received ${value}.`);
  }
}

/**
 * Modular interactable world object supporting machinery, vessels, gates,
 * panels, and exits without coupling to Canvas rendering or puzzle logic.
 */
export function createInteractable({
  id,
  type = 'generic',
  x,
  y,
  range = INTERACTION_CONFIG.defaultRange,
  enabled = true,
  available = true,
  priority = INTERACTION_CONFIG.defaultPriority,
  name,
  prompt = 'Interact',
  keyLabel = INTERACTION_CONFIG.keyLabel,
  eventName = null,
  canInteract = null,
  onInteract = null,
  metadata = {}
} = {}) {
  assertNonEmptyString(id, 'Interactable id');
  assertNonEmptyString(type, 'Interactable type');
  assertFiniteNumber(x, 'Interactable x');
  assertFiniteNumber(y, 'Interactable y');
  assertFiniteNumber(range, 'Interactable range');
  assertFiniteNumber(priority, 'Interactable priority');

  if (range <= 0) {
    throw new RangeError('Interactable range must be positive.');
  }
  if (canInteract !== null && typeof canInteract !== 'function') {
    throw new TypeError('canInteract must be a function or null.');
  }
  if (onInteract !== null && typeof onInteract !== 'function') {
    throw new TypeError('onInteract must be a function or null.');
  }

  let posX = x;
  let posY = y;
  let isObjEnabled = Boolean(enabled);
  let isObjAvailable = Boolean(available);
  let objPriority = priority;
  let objRange = range;
  let displayName = name !== undefined ? name : id;
  assertNonEmptyString(displayName, 'Interactable name');
  let promptLabel = typeof prompt === 'string' && prompt.length > 0 ? prompt : 'Interact';
  let keyText = typeof keyLabel === 'string' && keyLabel.length > 0 ? keyLabel : INTERACTION_CONFIG.keyLabel;

  const frozenMeta = Object.freeze({ ...metadata });

  function isAvailable(context = null) {
    if (!isObjEnabled || !isObjAvailable) {
      return false;
    }
    if (canInteract) {
      return Boolean(canInteract(context, api));
    }
    return true;
  }

  function setEnabled(next) {
    isObjEnabled = Boolean(next);
  }

  function setAvailable(next) {
    isObjAvailable = Boolean(next);
  }

  function setPosition(nextX, nextY) {
    assertFiniteNumber(nextX, 'Interactable x');
    assertFiniteNumber(nextY, 'Interactable y');
    posX = nextX;
    posY = nextY;
  }

  function setPrompt(nextPrompt) {
    assertNonEmptyString(nextPrompt, 'Interactable prompt');
    promptLabel = nextPrompt;
  }

  function setDisplayName(nextName) {
    assertNonEmptyString(nextName, 'Interactable name');
    displayName = nextName;
  }

  function setPriority(nextPriority) {
    assertFiniteNumber(nextPriority, 'Interactable priority');
    objPriority = nextPriority;
  }

  function setRange(nextRange) {
    assertFiniteNumber(nextRange, 'Interactable range');
    if (nextRange <= 0) {
      throw new RangeError('Interactable range must be positive.');
    }
    objRange = nextRange;
  }

  function getSnapshot(context = null) {
    return Object.freeze({
      id,
      type,
      x: posX,
      y: posY,
      range: objRange,
      enabled: isObjEnabled,
      available: isAvailable(context),
      priority: objPriority,
      name: displayName,
      prompt: promptLabel,
      keyLabel: keyText,
      eventName,
      metadata: frozenMeta
    });
  }

  function invoke(context = null) {
    if (onInteract) {
      return onInteract(context, api);
    }
    return { success: true };
  }

  const api = Object.freeze({
    getId: () => id,
    getType: () => type,
    getPosition: () => Object.freeze({ x: posX, y: posY }),
    setPosition,
    getRange: () => objRange,
    setRange,
    getPriority: () => objPriority,
    setPriority,
    isEnabled: () => isObjEnabled,
    setEnabled,
    isAvailable,
    setAvailable,
    getDisplayName: () => displayName,
    setDisplayName,
    getPrompt: () => promptLabel,
    setPrompt,
    getKeyLabel: () => keyText,
    getEventName: () => eventName,
    invoke,
    getSnapshot
  });

  return api;
}
