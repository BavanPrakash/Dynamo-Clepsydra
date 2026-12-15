import { GAME_CONFIG } from './config.js';

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function clampAxis(value, minBound, maxBound, halfViewport) {
  const span = maxBound - minBound;
  if (span <= halfViewport * 2) {
    return (minBound + maxBound) / 2;
  }
  return clamp(value, minBound + halfViewport, maxBound - halfViewport);
}

/**
 * Pure 2D top-down camera managing logical viewport coordinates, zoom,
 * bounds clamping, screen shake, and world/screen transform matrices.
 */
export function createCamera({
  viewportWidth = GAME_CONFIG.canvasWidth,
  viewportHeight = GAME_CONFIG.canvasHeight,
  x = viewportWidth / 2,
  y = viewportHeight / 2,
  zoom = 1,
  bounds = null,
  random = Math.random
} = {}) {
  let camX = x;
  let camY = y;
  let camZoom = zoom > 0 ? zoom : 1;
  let worldBounds = bounds ? { ...bounds } : null;

  let shakeIntensity = 0;
  let shakeDuration = 0;
  let shakeElapsed = 0;
  let shakeOffsetX = 0;
  let shakeOffsetY = 0;

  function applyBounds() {
    if (!worldBounds) {
      return;
    }
    const halfViewW = viewportWidth / (2 * camZoom);
    const halfViewH = viewportHeight / (2 * camZoom);
    camX = clampAxis(camX, worldBounds.minX, worldBounds.maxX, halfViewW);
    camY = clampAxis(camY, worldBounds.minY, worldBounds.maxY, halfViewH);
  }

  applyBounds();

  function setPosition(nextX, nextY) {
    if (typeof nextX === 'number' && Number.isFinite(nextX)) {
      camX = nextX;
    }
    if (typeof nextY === 'number' && Number.isFinite(nextY)) {
      camY = nextY;
    }
    applyBounds();
  }

  function setZoom(nextZoom) {
    if (typeof nextZoom !== 'number' || !Number.isFinite(nextZoom) || nextZoom <= 0) {
      throw new RangeError(`Camera zoom must be a positive finite number, received ${nextZoom}.`);
    }
    camZoom = nextZoom;
    applyBounds();
  }

  function setBounds(nextBounds) {
    worldBounds = nextBounds ? { ...nextBounds } : null;
    applyBounds();
  }

  function triggerShake(intensity, durationSeconds = 0.25) {
    if (intensity <= 0 || durationSeconds <= 0) {
      return;
    }
    shakeIntensity = Math.max(shakeIntensity, intensity);
    shakeDuration = Math.max(shakeDuration - shakeElapsed, durationSeconds);
    shakeElapsed = 0;
  }

  function resetShake() {
    shakeIntensity = 0;
    shakeDuration = 0;
    shakeElapsed = 0;
    shakeOffsetX = 0;
    shakeOffsetY = 0;
  }

  function update(dt) {
    if (shakeDuration <= 0 || dt <= 0) {
      return;
    }

    shakeElapsed += dt;
    if (shakeElapsed >= shakeDuration) {
      shakeIntensity = 0;
      shakeDuration = 0;
      shakeElapsed = 0;
      shakeOffsetX = 0;
      shakeOffsetY = 0;
      return;
    }

    const remainingRatio = 1 - shakeElapsed / shakeDuration;
    const currentAmplitude = shakeIntensity * remainingRatio;
    shakeOffsetX = (random() * 2 - 1) * currentAmplitude;
    shakeOffsetY = (random() * 2 - 1) * currentAmplitude;
  }

  function getEffectiveCenter() {
    return {
      x: camX + shakeOffsetX,
      y: camY + shakeOffsetY
    };
  }

  function worldToScreen(wx, wy) {
    const center = getEffectiveCenter();
    return {
      x: (wx - center.x) * camZoom + viewportWidth / 2,
      y: (wy - center.y) * camZoom + viewportHeight / 2
    };
  }

  function screenToWorld(sx, sy) {
    const center = getEffectiveCenter();
    return {
      x: (sx - viewportWidth / 2) / camZoom + center.x,
      y: (sy - viewportHeight / 2) / camZoom + center.y
    };
  }

  function getVisibleBounds() {
    const center = getEffectiveCenter();
    const halfW = viewportWidth / (2 * camZoom);
    const halfH = viewportHeight / (2 * camZoom);
    return Object.freeze({
      left: center.x - halfW,
      top: center.y - halfH,
      right: center.x + halfW,
      bottom: center.y + halfH,
      width: halfW * 2,
      height: halfH * 2
    });
  }

  function getWorldMatrix(dpr = 1) {
    const center = getEffectiveCenter();
    const scale = dpr * camZoom;
    return [
      scale,
      0,
      0,
      scale,
      dpr * (viewportWidth / 2 - center.x * camZoom),
      dpr * (viewportHeight / 2 - center.y * camZoom)
    ];
  }

  function getScreenMatrix(dpr = 1) {
    return [dpr, 0, 0, dpr, 0, 0];
  }

  function getState() {
    return Object.freeze({
      x: camX,
      y: camY,
      zoom: camZoom,
      viewportWidth,
      viewportHeight,
      shakeOffsetX,
      shakeOffsetY
    });
  }

  return Object.freeze({
    setPosition,
    setZoom,
    setBounds,
    triggerShake,
    resetShake,
    clearShake: resetShake,
    update,
    worldToScreen,
    screenToWorld,
    getVisibleBounds,
    getWorldMatrix,
    getScreenMatrix,
    getState
  });
}
