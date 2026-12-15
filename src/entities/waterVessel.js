import { WATER_VESSEL_CONFIG } from '../core/config.js';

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

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

/**
 * Modular Water Vessel entity encapsulating water level, target level,
 * capacity bounds, synchronization tolerance, and immutable snapshots.
 */
export function createWaterVessel({
  id,
  name,
  x = 0,
  y = 0,
  width = WATER_VESSEL_CONFIG.defaultWidth,
  height = WATER_VESSEL_CONFIG.defaultHeight,
  minCapacity = WATER_VESSEL_CONFIG.minCapacity,
  maxCapacity = WATER_VESSEL_CONFIG.maxCapacity,
  currentLevel = WATER_VESSEL_CONFIG.initialLevel,
  targetLevel = WATER_VESSEL_CONFIG.initialTargetLevel,
  enabled = true,
  synchronizationTolerance = WATER_VESSEL_CONFIG.synchronizationTolerance
} = {}) {
  assertNonEmptyString(id, 'Water vessel id');
  const displayName = name !== undefined ? name : id;
  assertNonEmptyString(displayName, 'Water vessel name');

  assertFiniteNumber(x, 'Water vessel x');
  assertFiniteNumber(y, 'Water vessel y');
  assertFiniteNumber(width, 'Water vessel width');
  assertFiniteNumber(height, 'Water vessel height');
  assertFiniteNumber(minCapacity, 'Water vessel minCapacity');
  assertFiniteNumber(maxCapacity, 'Water vessel maxCapacity');
  assertFiniteNumber(currentLevel, 'Water vessel currentLevel');
  assertFiniteNumber(targetLevel, 'Water vessel targetLevel');
  assertFiniteNumber(synchronizationTolerance, 'Water vessel synchronizationTolerance');

  if (width <= 0 || height <= 0) {
    throw new RangeError('Water vessel dimensions must be positive.');
  }
  if (maxCapacity <= minCapacity) {
    throw new RangeError(
      `Water vessel maxCapacity (${maxCapacity}) must be greater than minCapacity (${minCapacity}).`
    );
  }
  if (synchronizationTolerance < 0) {
    throw new RangeError('Water vessel synchronizationTolerance must be non-negative.');
  }
  if (currentLevel < minCapacity || currentLevel > maxCapacity) {
    throw new RangeError(
      `Initial currentLevel (${currentLevel}) must be within [${minCapacity}, ${maxCapacity}].`
    );
  }
  if (targetLevel < minCapacity || targetLevel > maxCapacity) {
    throw new RangeError(
      `Initial targetLevel (${targetLevel}) must be within [${minCapacity}, ${maxCapacity}].`
    );
  }

  const capacitySpan = maxCapacity - minCapacity;
  const initialState = Object.freeze({
    currentLevel,
    targetLevel,
    enabled: Boolean(enabled)
  });

  let level = initialState.currentLevel;
  let target = initialState.targetLevel;
  let vesselEnabled = initialState.enabled;

  function computeFillPercentage(value = level) {
    return ((value - minCapacity) / capacitySpan) * 100;
  }

  function isSynchronized() {
    return Math.abs(level - target) <= synchronizationTolerance;
  }

  /**
   * Clamps valid finite level updates to [minCapacity, maxCapacity].
   */
  function setLevel(value) {
    assertFiniteNumber(value, 'Water level');
    const previousLevel = level;
    const previousSynchronized = isSynchronized();
    const nextLevel = clamp(value, minCapacity, maxCapacity);
    level = nextLevel;
    const synchronized = isSynchronized();

    return Object.freeze({
      previousLevel,
      currentLevel: nextLevel,
      changed: nextLevel !== previousLevel,
      previousSynchronized,
      synchronized
    });
  }

  /**
   * Clamps valid finite target level updates to [minCapacity, maxCapacity].
   */
  function setTargetLevel(value) {
    assertFiniteNumber(value, 'Target water level');
    const previousTargetLevel = target;
    const previousSynchronized = isSynchronized();
    const nextTarget = clamp(value, minCapacity, maxCapacity);
    target = nextTarget;
    const synchronized = isSynchronized();

    return Object.freeze({
      previousTargetLevel,
      targetLevel: nextTarget,
      changed: nextTarget !== previousTargetLevel,
      previousSynchronized,
      synchronized
    });
  }

  function setEnabled(value) {
    const previousEnabled = vesselEnabled;
    const nextEnabled = Boolean(value);
    vesselEnabled = nextEnabled;

    return Object.freeze({
      previousEnabled,
      enabled: nextEnabled,
      changed: nextEnabled !== previousEnabled
    });
  }

  function reset() {
    level = initialState.currentLevel;
    target = initialState.targetLevel;
    vesselEnabled = initialState.enabled;
  }

  function getSnapshot() {
    return Object.freeze({
      id,
      name: displayName,
      x,
      y,
      width,
      height,
      currentLevel: level,
      targetLevel: target,
      minCapacity,
      maxCapacity,
      enabled: vesselEnabled,
      synchronizationTolerance,
      fillPercentage: computeFillPercentage(level),
      targetPercentage: computeFillPercentage(target),
      synchronized: isSynchronized()
    });
  }

  return Object.freeze({
    getId: () => id,
    getName: () => displayName,
    getPosition: () => Object.freeze({ x, y }),
    getDimensions: () => Object.freeze({ width, height }),
    getLevel: () => level,
    getTargetLevel: () => target,
    getMinCapacity: () => minCapacity,
    getMaxCapacity: () => maxCapacity,
    getTolerance: () => synchronizationTolerance,
    isEnabled: () => vesselEnabled,
    getFillPercentage: () => computeFillPercentage(level),
    isSynchronized,
    setLevel,
    setTargetLevel,
    setEnabled,
    reset,
    getSnapshot
  });
}
