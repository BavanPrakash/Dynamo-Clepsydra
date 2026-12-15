import { GATE_CONFIG } from '../core/config.js';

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

function normalizeSiphonIds(siphonIds, siphonId) {
  const rawList =
    siphonIds !== undefined
      ? siphonIds
      : siphonId !== undefined
        ? [siphonId]
        : null;

  if (!Array.isArray(rawList) || rawList.length === 0) {
    throw new TypeError('Gate must specify at least one siphonId in siphonIds.');
  }

  const seen = new Set();
  const normalized = [];
  for (let i = 0; i < rawList.length; i += 1) {
    const id = rawList[i];
    assertNonEmptyString(id, `Gate siphonIds[${i}]`);
    if (seen.has(id)) {
      throw new Error(`Duplicate siphonId "${id}" inside gate siphonIds.`);
    }
    seen.add(id);
    normalized.push(id);
  }

  return Object.freeze(normalized);
}

/**
 * Modular physical Gate mechanism controlling one or more water-route siphons
 * without directly storing duplicate siphon state or transferring water.
 */
export function createGate({
  id,
  name,
  x = 0,
  y = 0,
  width = GATE_CONFIG.defaultWidth,
  height = GATE_CONFIG.defaultHeight,
  range = GATE_CONFIG.defaultRange,
  priority = GATE_CONFIG.defaultPriority,
  siphonId,
  siphonIds,
  open = GATE_CONFIG.defaultOpen,
  enabled = true,
  orientation = 'horizontal',
  metadata = {}
} = {}) {
  assertNonEmptyString(id, 'Gate id');
  const displayName = name !== undefined ? name : id;
  assertNonEmptyString(displayName, 'Gate name');

  assertFiniteNumber(x, 'Gate x');
  assertFiniteNumber(y, 'Gate y');
  assertFiniteNumber(width, 'Gate width');
  assertFiniteNumber(height, 'Gate height');
  assertFiniteNumber(range, 'Gate range');
  assertFiniteNumber(priority, 'Gate priority');

  if (width <= 0 || height <= 0) {
    throw new RangeError('Gate dimensions must be positive.');
  }
  if (range <= 0) {
    throw new RangeError('Gate interaction range must be positive.');
  }

  const controlledSiphons = normalizeSiphonIds(siphonIds, siphonId);
  const frozenMeta = Object.freeze({ ...metadata });
  const initialState = Object.freeze({
    open: Boolean(open),
    enabled: Boolean(enabled)
  });

  let isGateOpen = initialState.open;
  let isGateEnabled = initialState.enabled;

  function setOpen(nextOpen) {
    const previousOpen = isGateOpen;
    const resolved = Boolean(nextOpen);
    isGateOpen = resolved;

    return Object.freeze({
      previousOpen,
      open: resolved,
      changed: resolved !== previousOpen
    });
  }

  function setEnabled(nextEnabled) {
    const previousEnabled = isGateEnabled;
    const resolved = Boolean(nextEnabled);
    isGateEnabled = resolved;

    return Object.freeze({
      previousEnabled,
      enabled: resolved,
      changed: resolved !== previousEnabled
    });
  }

  function containsPoint(worldX, worldY) {
    if (
      typeof worldX !== 'number' ||
      !Number.isFinite(worldX) ||
      typeof worldY !== 'number' ||
      !Number.isFinite(worldY)
    ) {
      return false;
    }
    const halfW = width * 0.5;
    const halfH = height * 0.5;
    return (
      worldX >= x - halfW &&
      worldX <= x + halfW &&
      worldY >= y - halfH &&
      worldY <= y + halfH
    );
  }

  function reset() {
    isGateOpen = initialState.open;
    isGateEnabled = initialState.enabled;
  }

  function getSnapshot() {
    return Object.freeze({
      id,
      name: displayName,
      x,
      y,
      width,
      height,
      range,
      priority,
      orientation,
      siphonIds: controlledSiphons,
      open: isGateOpen,
      enabled: isGateEnabled,
      metadata: frozenMeta
    });
  }

  return Object.freeze({
    getId: () => id,
    getName: () => displayName,
    getPosition: () => Object.freeze({ x, y }),
    getDimensions: () => Object.freeze({ width, height }),
    getRange: () => range,
    getPriority: () => priority,
    getOrientation: () => orientation,
    getSiphonIds: () => controlledSiphons,
    isOpen: () => isGateOpen,
    setOpen,
    isEnabled: () => isGateEnabled,
    setEnabled,
    containsPoint,
    reset,
    getSnapshot
  });
}
