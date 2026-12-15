import { CAMERA_FOLLOW_CONFIG } from '../core/config.js';

function assertFiniteNumber(value, label) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new TypeError(`${label} must be a finite number, received ${value}.`);
  }
}

function normalizeWorldBounds(bounds) {
  if (bounds === null) {
    return null;
  }
  if (!bounds || typeof bounds !== 'object' || Array.isArray(bounds)) {
    throw new TypeError('Camera worldBounds must be a bounds object or null.');
  }
  assertFiniteNumber(bounds.minX, 'worldBounds.minX');
  assertFiniteNumber(bounds.minY, 'worldBounds.minY');
  assertFiniteNumber(bounds.maxX, 'worldBounds.maxX');
  assertFiniteNumber(bounds.maxY, 'worldBounds.maxY');

  if (bounds.maxX <= bounds.minX || bounds.maxY <= bounds.minY) {
    throw new RangeError('Camera worldBounds maxX/maxY must be greater than minX/minY.');
  }

  return Object.freeze({
    minX: bounds.minX,
    minY: bounds.minY,
    maxX: bounds.maxX,
    maxY: bounds.maxY
  });
}

/**
 * Integrates Camera2D with player world position and frame-rate-independent
 * smoothing while preserving world bounds and camera shake decay.
 */
export function createCameraFollowSystem({
  camera,
  target = null,
  config = CAMERA_FOLLOW_CONFIG
} = {}) {
  if (!camera) {
    throw new TypeError('createCameraFollowSystem requires a Camera2D instance.');
  }

  let enabled = config.enabled ?? true;
  let smoothing = config.smoothing ?? 10;
  let activeWorldBounds =
    config.worldBounds !== undefined ? normalizeWorldBounds(config.worldBounds) : null;

  function resolveTargetPosition(ctx) {
    if (target && typeof target.getPosition === 'function') {
      return target.getPosition();
    }
    const playerSlice = ctx?.state?.getSystemSlice?.('player');
    if (playerSlice && typeof playerSlice.x === 'number' && typeof playerSlice.y === 'number') {
      return playerSlice;
    }
    return null;
  }

  function setWorldBounds(nextBounds) {
    activeWorldBounds = normalizeWorldBounds(nextBounds);
    camera.setBounds(activeWorldBounds);
    return activeWorldBounds;
  }

  function init(ctx) {
    camera.setBounds(activeWorldBounds);
    const pos = resolveTargetPosition(ctx);
    if (pos) {
      camera.setPosition(pos.x, pos.y);
    }
  }

  function update(dt, ctx) {
    camera.update(dt);

    if (!enabled) {
      return;
    }

    const targetPos = resolveTargetPosition(ctx);
    if (!targetPos) {
      return;
    }

    const current = camera.getState();
    const alpha = smoothing > 0 && dt > 0 ? 1 - Math.exp(-smoothing * dt) : 1;
    const nextX = current.x + (targetPos.x - current.x) * alpha;
    const nextY = current.y + (targetPos.y - current.y) * alpha;
    camera.setPosition(nextX, nextY);
  }

  function setFollowEnabled(nextEnabled) {
    enabled = Boolean(nextEnabled);
  }

  function setSmoothing(nextSmoothing) {
    if (typeof nextSmoothing !== 'number' || !Number.isFinite(nextSmoothing) || nextSmoothing < 0) {
      throw new RangeError(`Camera smoothing must be >= 0, received ${nextSmoothing}.`);
    }
    smoothing = nextSmoothing;
  }

  function reset(ctx) {
    camera.resetShake?.();
    camera.setBounds(activeWorldBounds);
    const pos = resolveTargetPosition(ctx);
    if (pos) {
      camera.setPosition(pos.x, pos.y);
    }
  }

  return Object.freeze({
    name: 'camera',
    init,
    update,
    reset,
    setFollowEnabled,
    setSmoothing,
    setWorldBounds,
    getWorldBounds: () => activeWorldBounds
  });
}
