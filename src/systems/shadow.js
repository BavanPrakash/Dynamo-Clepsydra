import { SHADOW_CONFIG, WORLD_CONFIG } from '../core/config.js';
import { createShadow } from '../entities/shadow.js';
import { clampPositionToBounds } from './collision.js';

function assertFiniteNonNegative(value, label) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new RangeError(`${label} must be a non-negative finite number, received ${value}.`);
  }
}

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
    throw new TypeError('Shadow worldBounds must be a bounds object or null.');
  }
  assertFiniteNumber(bounds.minX, 'worldBounds.minX');
  assertFiniteNumber(bounds.minY, 'worldBounds.minY');
  assertFiniteNumber(bounds.maxX, 'worldBounds.maxX');
  assertFiniteNumber(bounds.maxY, 'worldBounds.maxY');

  if (bounds.maxX <= bounds.minX || bounds.maxY <= bounds.minY) {
    throw new RangeError('Shadow worldBounds maxX/maxY must be greater than minX/minY.');
  }

  return Object.freeze({
    minX: bounds.minX,
    minY: bounds.minY,
    maxX: bounds.maxX,
    maxY: bounds.maxY
  });
}

/**
 * Computes world-space Euclidean distance between two centered entities and
 * normalized proximity inside [0, 1] for warning/catch evaluation.
 */
function computeDistanceAndProximity(playerPos, shadowPos, warningRadius, catchRadius) {
  const distance = Math.hypot(playerPos.x - shadowPos.x, playerPos.y - shadowPos.y);
  if (distance > warningRadius) {
    return { distance, proximity: 0 };
  }
  if (distance <= catchRadius) {
    return { distance, proximity: 1 };
  }
  const span = warningRadius - catchRadius;
  const proximity = span > 0 ? Math.max(0, Math.min(1, (warningRadius - distance) / span)) : 1;
  return { distance, proximity };
}

/**
 * Modular Trailing Shadow gameplay system.
 * Records post-movement player samples, enforces departure activation safety,
 * replays the player's delayed world path, and detects proximity and catch states.
 */
export function createShadowSystem({
  player,
  shadow = null,
  worldBounds = WORLD_CONFIG.bounds,
  config = SHADOW_CONFIG,
  events: fallbackEvents = null
} = {}) {
  if (!player || typeof player.getPosition !== 'function' || typeof player.getSnapshot !== 'function') {
    throw new TypeError('createShadowSystem requires a valid player entity.');
  }

  let enabled = Boolean(config.enabled ?? SHADOW_CONFIG.enabled);
  let activeWorldBounds =
    worldBounds !== undefined ? normalizeWorldBounds(worldBounds) : null;
  const delaySeconds = config.delaySeconds ?? SHADOW_CONFIG.delaySeconds;
  const warningRadius = config.warningRadius ?? SHADOW_CONFIG.warningRadius;
  const catchRadius = config.catchRadius ?? SHADOW_CONFIG.catchRadius;
  const startupDepartureDistance =
    config.startupDepartureDistance ?? SHADOW_CONFIG.startupDepartureDistance;
  const maxHistorySeconds = config.maxHistorySeconds ?? SHADOW_CONFIG.maxHistorySeconds;
  const trailWindowSeconds = config.trailWindowSeconds ?? SHADOW_CONFIG.trailWindowSeconds;

  assertFiniteNonNegative(delaySeconds, 'Shadow delaySeconds');
  assertFiniteNonNegative(warningRadius, 'Shadow warningRadius');
  assertFiniteNonNegative(catchRadius, 'Shadow catchRadius');
  assertFiniteNonNegative(startupDepartureDistance, 'Shadow startupDepartureDistance');
  assertFiniteNonNegative(maxHistorySeconds, 'Shadow maxHistorySeconds');
  assertFiniteNonNegative(trailWindowSeconds, 'Shadow trailWindowSeconds');

  if (warningRadius < catchRadius) {
    throw new RangeError('Shadow warningRadius must be >= catchRadius.');
  }

  const initialPlayerPos = player.getPosition();
  const shadowEntity =
    shadow ??
    createShadow({
      x: initialPlayerPos.x,
      y: initialPlayerPos.y,
      width: config.width ?? SHADOW_CONFIG.width,
      height: config.height ?? SHADOW_CONFIG.height,
      delaySeconds,
      maxHistorySeconds
    });

  let spawnOrigin = { x: initialPlayerPos.x, y: initialPlayerPos.y };
  let maxDistanceFromSpawn = 0;
  let hasDeparted = startupDepartureDistance <= 0;
  let lastDistance = Math.hypot(
    initialPlayerPos.x - shadowEntity.getPosition().x,
    initialPlayerPos.y - shadowEntity.getPosition().y
  );
  let lastContext = null;

  function resolveEvents(ctxOverride) {
    return ctxOverride?.events ?? lastContext?.events ?? fallbackEvents;
  }

  function resolveState(ctxOverride) {
    return ctxOverride?.state ?? lastContext?.state ?? null;
  }

  function buildTrailSnapshot(shadowSnap) {
    if (!enabled || !shadowSnap.active || trailWindowSeconds <= 0) {
      return Object.freeze([]);
    }
    const raw = shadowEntity.getHistory();
    if (raw.length === 0) {
      return Object.freeze([]);
    }

    const replayTime = Math.max(0, shadowSnap.simulationTime - shadowSnap.delaySeconds);
    const windowStart = Math.max(0, replayTime - trailWindowSeconds);
    const insideWindow = [];

    for (let i = 0; i < raw.length; i += 1) {
      const sample = raw[i];
      if (sample.t >= windowStart && sample.t <= replayTime) {
        insideWindow.push(sample);
      }
    }

    if (insideWindow.length === 0) {
      return Object.freeze([]);
    }

    // Cap serialized trail points to keep per-frame rendering lightweight.
    const maxPoints = 8;
    const stride = insideWindow.length > maxPoints ? Math.ceil(insideWindow.length / maxPoints) : 1;
    const points = [];
    for (let i = 0; i < insideWindow.length; i += stride) {
      const s = insideWindow[i];
      points.push(Object.freeze({ x: s.x, y: s.y, t: s.t }));
    }

    return Object.freeze(points);
  }

  function getSnapshot() {
    const shadowSnap = shadowEntity.getSnapshot();
    const playerPos = player.getPosition();
    const shadowPos = Object.freeze({ x: shadowSnap.x, y: shadowSnap.y });
    const distance = Math.hypot(playerPos.x - shadowSnap.x, playerPos.y - shadowSnap.y);
    const trail = buildTrailSnapshot(shadowSnap);

    return Object.freeze({
      enabled,
      active: shadowSnap.active,
      caught: shadowSnap.caught,
      warningActive: shadowSnap.active && !shadowSnap.caught && shadowSnap.proximity > 0,
      proximity: shadowSnap.proximity,
      distance,
      warningRadius,
      catchRadius,
      startupDepartureDistance,
      maxDistanceFromSpawn,
      hasDeparted,
      delaySeconds: shadowSnap.delaySeconds,
      trailWindowSeconds,
      simulationTime: shadowSnap.simulationTime,
      historyLength: shadowSnap.historyLength,
      shadowPosition: shadowPos,
      playerPosition: Object.freeze({ x: playerPos.x, y: playerPos.y }),
      facing: Object.freeze({ x: shadowSnap.facingX, y: shadowSnap.facingY }),
      moving: shadowSnap.moving,
      trail
    });
  }

  function syncSlice(ctxOverride = lastContext) {
    resolveState(ctxOverride)?.setSystemSlice?.('shadow', getSnapshot());
  }

  function setEnabled(nextEnabled, ctxOverride = lastContext) {
    const resolved = Boolean(nextEnabled);
    if (resolved === enabled) {
      return false;
    }

    enabled = resolved;
    if (!enabled) {
      shadowEntity.setActive(false);
      shadowEntity.setMoving(false);
      shadowEntity.setProximity(0);
    }
    syncSlice(ctxOverride);
    return true;
  }

  function getWorldBounds() {
    return activeWorldBounds ? Object.freeze({ ...activeWorldBounds }) : null;
  }

  function setWorldBounds(nextBounds, ctxOverride = lastContext) {
    activeWorldBounds = normalizeWorldBounds(nextBounds);

    if (activeWorldBounds && shadowEntity.isActive()) {
      const dims = shadowEntity.getDimensions();
      const sPos = shadowEntity.getPosition();
      const clamped = clampPositionToBounds(
        sPos.x,
        sPos.y,
        dims.width * 0.5,
        dims.height * 0.5,
        activeWorldBounds
      );
      if (clamped.hitX || clamped.hitY) {
        shadowEntity.setPosition(clamped.x, clamped.y);
      }
      const pPos = player.getPosition();
      lastDistance = Math.hypot(
        pPos.x - shadowEntity.getPosition().x,
        pPos.y - shadowEntity.getPosition().y
      );
      syncSlice(ctxOverride);
    }

    return getWorldBounds();
  }

  function init(ctx) {
    lastContext = ctx ?? null;
    const pPos = player.getPosition();
    spawnOrigin = { x: pPos.x, y: pPos.y };
    lastDistance = Math.hypot(
      pPos.x - shadowEntity.getPosition().x,
      pPos.y - shadowEntity.getPosition().y
    );
    syncSlice(ctx);
  }

  function update(dt, ctx) {
    lastContext = ctx ?? null;

    if (!enabled || !ctx?.state?.isRunning?.() || typeof dt !== 'number' || !Number.isFinite(dt) || dt <= 0) {
      syncSlice(ctx);
      return;
    }

    const events = resolveEvents(ctx);
    const pSnap = player.getSnapshot();
    const pPos = { x: pSnap.x, y: pSnap.y };

    // 1. Freeze active chasing & proximity transitions once player is caught.
    if (shadowEntity.isCaught()) {
      lastDistance = Math.hypot(
        pPos.x - shadowEntity.getPosition().x,
        pPos.y - shadowEntity.getPosition().y
      );
      syncSlice(ctx);
      return;
    }

    // 2. Track departure safeguard from spawn before permitting Shadow activation.
    const distFromSpawn = Math.hypot(pPos.x - spawnOrigin.x, pPos.y - spawnOrigin.y);
    if (distFromSpawn > maxDistanceFromSpawn) {
      maxDistanceFromSpawn = distFromSpawn;
    }
    if (!hasDeparted && maxDistanceFromSpawn >= startupDepartureDistance) {
      hasDeparted = true;
    }

    // 3. Record authoritative post-movement player sample into entity history.
    shadowEntity.recordSample(
      {
        x: pSnap.x,
        y: pSnap.y,
        facingX: pSnap.facingX,
        facingY: pSnap.facingY,
        moving: pSnap.moving
      },
      dt
    );

    const wasActive = shadowEntity.isActive();

    // Remain dormant until player has departed spawn AND enough delay history exists.
    if (!hasDeparted) {
      shadowEntity.setActive(false);
      shadowEntity.setMoving(false);
      shadowEntity.setProximity(0);
      lastDistance = Math.hypot(
        pPos.x - shadowEntity.getPosition().x,
        pPos.y - shadowEntity.getPosition().y
      );
      syncSlice(ctx);
      return;
    }

    const replayed = shadowEntity.applyDelayedReplay();
    if (!replayed) {
      lastDistance = Math.hypot(
        pPos.x - shadowEntity.getPosition().x,
        pPos.y - shadowEntity.getPosition().y
      );
      syncSlice(ctx);
      return;
    }

    if (activeWorldBounds) {
      const dims = shadowEntity.getDimensions();
      const sPos = shadowEntity.getPosition();
      const clamped = clampPositionToBounds(
        sPos.x,
        sPos.y,
        dims.width * 0.5,
        dims.height * 0.5,
        activeWorldBounds
      );
      if (clamped.hitX || clamped.hitY) {
        shadowEntity.setPosition(clamped.x, clamped.y);
      }
    }

    const currentShadowPos = shadowEntity.getPosition();
    const { distance, proximity } = computeDistanceAndProximity(
      pPos,
      currentShadowPos,
      warningRadius,
      catchRadius
    );
    lastDistance = distance;

    if (!wasActive && shadowEntity.isActive()) {
      events?.emit('shadow:activated', {
        shadowPosition: currentShadowPos,
        playerPosition: Object.freeze({ ...pPos }),
        distance,
        simulationTime: shadowEntity.getSimulationTime(),
        maxDistanceFromSpawn
      });
    }

    const previousProximity = shadowEntity.getProximity();

    // 4. Catch check (authoritative world-space distance <= catchRadius).
    if (distance <= catchRadius) {
      shadowEntity.setProximity(1);
      shadowEntity.setCaught(true);
      shadowEntity.setMoving(false);
      syncSlice(ctx);

      events?.emit('shadow:caught', {
        distance,
        proximity: 1,
        catchRadius,
        shadowPosition: currentShadowPos,
        playerPosition: Object.freeze({ ...pPos }),
        simulationTime: shadowEntity.getSimulationTime()
      });
      return;
    }

    // 5. Proximity warning updates while active and uncaught.
    shadowEntity.setProximity(proximity);

    if (previousProximity === 0 && proximity > 0) {
      events?.emit('shadow:warningStarted', {
        distance,
        proximity,
        shadowPosition: currentShadowPos,
        playerPosition: Object.freeze({ ...pPos }),
        simulationTime: shadowEntity.getSimulationTime()
      });
    } else if (previousProximity > 0 && proximity === 0) {
      events?.emit('shadow:warningEnded', {
        distance,
        proximity: 0,
        shadowPosition: currentShadowPos,
        playerPosition: Object.freeze({ ...pPos }),
        simulationTime: shadowEntity.getSimulationTime()
      });
    }

    if (proximity !== previousProximity) {
      events?.emit('shadow:proximityChanged', {
        previousProximity,
        proximity,
        distance,
        warningActive: proximity > 0,
        shadowPosition: currentShadowPos,
        playerPosition: Object.freeze({ ...pPos })
      });
    }

    syncSlice(ctx);
  }

  function reset(ctxOverride = lastContext) {
    const pPos = player.getPosition();
    spawnOrigin = { x: pPos.x, y: pPos.y };
    maxDistanceFromSpawn = 0;
    hasDeparted = startupDepartureDistance <= 0;
    shadowEntity.reset(pPos.x, pPos.y);
    lastDistance = 0;

    const snap = getSnapshot();
    syncSlice(ctxOverride);
    resolveEvents(ctxOverride)?.emit('shadow:reset', { snapshot: snap });
  }

  function destroy(ctxOverride = lastContext) {
    shadowEntity.setMoving(false);
    syncSlice(ctxOverride);
  }

  return Object.freeze({
    name: 'shadow',
    init,
    update,
    reset,
    destroy,
    isEnabled: () => enabled,
    setEnabled,
    getWorldBounds,
    setWorldBounds,
    getShadow: () => shadowEntity,
    getDistance: () => lastDistance,
    getSnapshot
  });
}
