import { CAMERA_FOLLOW_CONFIG } from '../core/config.js';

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

  function init(ctx) {
    if (config.worldBounds) {
      camera.setBounds(config.worldBounds);
    }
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
    if (config.worldBounds) {
      camera.setBounds(config.worldBounds);
    }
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
    setSmoothing
  });
}
