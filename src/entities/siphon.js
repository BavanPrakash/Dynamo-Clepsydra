import { SIPHON_CONFIG } from '../core/config.js';

export const SIPHON_STATES = Object.freeze({
  IDLE: 'idle',
  FLOWING: 'flowing',
  BLOCKED: 'blocked',
  DISABLED: 'disabled'
});

function assertNonEmptyString(value, label) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new TypeError(`${label} must be a non-empty string.`);
  }
}

function assertPositiveFiniteNumber(value, label) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new RangeError(`${label} must be a positive finite number, received ${value}.`);
  }
}

function freezePoint(point, label) {
  if (!point || typeof point !== 'object') {
    throw new TypeError(`${label} must be an object with finite x and y.`);
  }
  if (
    typeof point.x !== 'number' ||
    !Number.isFinite(point.x) ||
    typeof point.y !== 'number' ||
    !Number.isFinite(point.y)
  ) {
    throw new TypeError(`${label} must contain finite numeric x and y.`);
  }
  return Object.freeze({ x: point.x, y: point.y });
}

function normalizeConnectionPoints(connectionPoints) {
  if (connectionPoints === null || connectionPoints === undefined) {
    return null;
  }
  if (typeof connectionPoints !== 'object') {
    throw new TypeError('connectionPoints must be an object or null.');
  }
  return Object.freeze({
    from: freezePoint(connectionPoints.from, 'connectionPoints.from'),
    to: freezePoint(connectionPoints.to, 'connectionPoints.to')
  });
}

/**
 * Modular directional Siphon entity connecting a source water vessel to a
 * destination water vessel with configurable flow rate and immutable snapshots.
 */
export function createSiphon({
  id,
  name,
  sourceId,
  destinationId,
  flowRate = SIPHON_CONFIG.defaultMaxFlowRate,
  flowCoefficient = SIPHON_CONFIG.defaultFlowCoefficient,
  enabled = true,
  connectionPoints = null,
  metadata = {}
} = {}) {
  assertNonEmptyString(id, 'Siphon id');
  const displayName = name !== undefined ? name : id;
  assertNonEmptyString(displayName, 'Siphon name');
  assertNonEmptyString(sourceId, 'Siphon sourceId');
  assertNonEmptyString(destinationId, 'Siphon destinationId');

  if (sourceId === destinationId) {
    throw new RangeError(`Siphon "${id}" cannot connect vessel "${sourceId}" to itself.`);
  }

  assertPositiveFiniteNumber(flowRate, 'Siphon flowRate');
  assertPositiveFiniteNumber(flowCoefficient, 'Siphon flowCoefficient');

  const frozenPoints = normalizeConnectionPoints(connectionPoints);
  const frozenMeta = Object.freeze({ ...metadata });
  const initialEnabled = Boolean(enabled);

  let siphonEnabled = initialEnabled;
  let state = initialEnabled ? SIPHON_STATES.IDLE : SIPHON_STATES.DISABLED;
  let currentFlowRate = 0;
  let lastTransferredAmount = 0;
  let blockedReason = null;

  function setEnabled(value) {
    const previousEnabled = siphonEnabled;
    const nextEnabled = Boolean(value);
    siphonEnabled = nextEnabled;

    if (!nextEnabled) {
      state = SIPHON_STATES.DISABLED;
      currentFlowRate = 0;
      lastTransferredAmount = 0;
      blockedReason = null;
    } else if (state === SIPHON_STATES.DISABLED) {
      state = SIPHON_STATES.IDLE;
    }

    return Object.freeze({
      previousEnabled,
      enabled: nextEnabled,
      changed: nextEnabled !== previousEnabled
    });
  }

  function setFlowRuntime({
    state: nextState,
    currentFlowRate: nextRate = 0,
    lastTransferredAmount: nextTransferred = 0,
    blockedReason: nextReason = null
  }) {
    state = nextState;
    currentFlowRate = nextRate;
    lastTransferredAmount = nextTransferred;
    blockedReason = nextReason;
  }

  function reset() {
    siphonEnabled = initialEnabled;
    state = initialEnabled ? SIPHON_STATES.IDLE : SIPHON_STATES.DISABLED;
    currentFlowRate = 0;
    lastTransferredAmount = 0;
    blockedReason = null;
  }

  function getSnapshot() {
    return Object.freeze({
      id,
      name: displayName,
      sourceId,
      destinationId,
      flowRate,
      flowCoefficient,
      enabled: siphonEnabled,
      state,
      currentFlowRate,
      lastTransferredAmount,
      blockedReason,
      connectionPoints: frozenPoints,
      metadata: frozenMeta
    });
  }

  return Object.freeze({
    getId: () => id,
    getName: () => displayName,
    getSourceId: () => sourceId,
    getDestinationId: () => destinationId,
    getFlowRate: () => flowRate,
    getFlowCoefficient: () => flowCoefficient,
    isEnabled: () => siphonEnabled,
    setEnabled,
    getState: () => state,
    getCurrentFlowRate: () => currentFlowRate,
    getLastTransferredAmount: () => lastTransferredAmount,
    getBlockedReason: () => blockedReason,
    getConnectionPoints: () => frozenPoints,
    getMetadata: () => frozenMeta,
    setFlowRuntime,
    reset,
    getSnapshot
  });
}
