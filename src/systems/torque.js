import { COLLISION_CONFIG, FLYWHEEL_CONFIG, TORQUE_CONFIG, WORLD_CONFIG } from '../core/config.js';
import { resolveAxisSeparatedMove } from './collision.js';

export const TORQUE_STATES = Object.freeze({
  NORMAL: 'normal',
  WARNING: 'warning',
  DISRUPTED: 'disrupted',
  COOLDOWN: 'cooldown'
});

const ALLOWED_CONFIG_KEYS = new Set(Object.keys(TORQUE_CONFIG));

function assertFiniteNumber(value, label) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new TypeError(`${label} must be a finite number, received ${value}.`);
  }
}

export function validateTorqueConfig(rawConfig) {
  return validateConfig(rawConfig);
}

function validateConfig(rawConfig) {
  const cfg = rawConfig ?? TORQUE_CONFIG;
  if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) {
    throw new TypeError('Torque configuration must be an object.');
  }

  const keys = Object.keys(cfg);
  for (let i = 0; i < keys.length; i += 1) {
    if (!ALLOWED_CONFIG_KEYS.has(keys[i])) {
      throw new RangeError(`Unknown torque configuration property: "${keys[i]}".`);
    }
  }

  if (cfg.enabled !== undefined && typeof cfg.enabled !== 'boolean') {
    throw new TypeError(`Torque enabled must be a boolean, received ${cfg.enabled}.`);
  }
  const minInstability = cfg.minInstability ?? TORQUE_CONFIG.minInstability;
  const maxInstability = cfg.maxInstability ?? TORQUE_CONFIG.maxInstability;
  const warningThreshold = cfg.warningThreshold ?? TORQUE_CONFIG.warningThreshold;
  const criticalThreshold = cfg.criticalThreshold ?? TORQUE_CONFIG.criticalThreshold;
  const baseAccumulationRate = cfg.baseAccumulationRate ?? TORQUE_CONFIG.baseAccumulationRate;
  const highEnergyMultiplier = cfg.highEnergyMultiplier ?? TORQUE_CONFIG.highEnergyMultiplier;
  const highEnergyThreshold = cfg.highEnergyThreshold ?? TORQUE_CONFIG.highEnergyThreshold;
  const decayRatePerSecond = cfg.decayRatePerSecond ?? TORQUE_CONFIG.decayRatePerSecond;
  const spikeEnergyDrain = cfg.spikeEnergyDrain ?? TORQUE_CONFIG.spikeEnergyDrain;
  const disruptionDurationSeconds =
    cfg.disruptionDurationSeconds ?? TORQUE_CONFIG.disruptionDurationSeconds;
  const cooldownDurationSeconds =
    cfg.cooldownDurationSeconds ?? TORQUE_CONFIG.cooldownDurationSeconds;
  const postSpikeInstability = cfg.postSpikeInstability ?? TORQUE_CONFIG.postSpikeInstability;
  const cameraShakeIntensity = cfg.cameraShakeIntensity ?? TORQUE_CONFIG.cameraShakeIntensity;
  const cameraShakeDuration = cfg.cameraShakeDuration ?? TORQUE_CONFIG.cameraShakeDuration;
  const epicenterX = cfg.epicenterX ?? TORQUE_CONFIG.epicenterX;
  const epicenterY = cfg.epicenterY ?? TORQUE_CONFIG.epicenterY;
  const recoilDistance = cfg.recoilDistance ?? TORQUE_CONFIG.recoilDistance;
  const recoilDurationSeconds = cfg.recoilDurationSeconds ?? TORQUE_CONFIG.recoilDurationSeconds;

  assertFiniteNumber(minInstability, 'Torque minInstability');
  assertFiniteNumber(maxInstability, 'Torque maxInstability');
  assertFiniteNumber(warningThreshold, 'Torque warningThreshold');
  assertFiniteNumber(criticalThreshold, 'Torque criticalThreshold');
  assertFiniteNumber(baseAccumulationRate, 'Torque baseAccumulationRate');
  assertFiniteNumber(highEnergyMultiplier, 'Torque highEnergyMultiplier');
  assertFiniteNumber(highEnergyThreshold, 'Torque highEnergyThreshold');
  assertFiniteNumber(decayRatePerSecond, 'Torque decayRatePerSecond');
  assertFiniteNumber(spikeEnergyDrain, 'Torque spikeEnergyDrain');
  assertFiniteNumber(disruptionDurationSeconds, 'Torque disruptionDurationSeconds');
  assertFiniteNumber(cooldownDurationSeconds, 'Torque cooldownDurationSeconds');
  assertFiniteNumber(postSpikeInstability, 'Torque postSpikeInstability');
  assertFiniteNumber(cameraShakeIntensity, 'Torque cameraShakeIntensity');
  assertFiniteNumber(cameraShakeDuration, 'Torque cameraShakeDuration');
  assertFiniteNumber(epicenterX, 'Torque epicenterX');
  assertFiniteNumber(epicenterY, 'Torque epicenterY');
  assertFiniteNumber(recoilDistance, 'Torque recoilDistance');
  assertFiniteNumber(recoilDurationSeconds, 'Torque recoilDurationSeconds');

  if (maxInstability <= minInstability) {
    throw new RangeError('Torque maxInstability must be greater than minInstability.');
  }
  if (warningThreshold < minInstability || warningThreshold > criticalThreshold) {
    throw new RangeError('Torque warningThreshold must lie within [minInstability, criticalThreshold].');
  }
  if (criticalThreshold <= minInstability || criticalThreshold > maxInstability) {
    throw new RangeError('Torque criticalThreshold must lie within (minInstability, maxInstability].');
  }
  if (baseAccumulationRate < 0 || decayRatePerSecond < 0 || highEnergyMultiplier < 0) {
    throw new RangeError('Torque accumulation, decay rates, and multipliers must be non-negative.');
  }
  if (highEnergyThreshold < 0 || highEnergyThreshold > 1) {
    throw new RangeError('Torque highEnergyThreshold must be within [0, 1].');
  }
  if (spikeEnergyDrain < 0 || disruptionDurationSeconds < 0 || cooldownDurationSeconds < 0) {
    throw new RangeError('Torque drain and durations must be non-negative.');
  }
  if (cameraShakeIntensity < 0 || cameraShakeDuration < 0) {
    throw new RangeError('Torque camera shake values must be non-negative.');
  }
  if (recoilDistance < 0 || recoilDurationSeconds < 0) {
    throw new RangeError('Torque recoil distance and duration must be non-negative.');
  }
  if (postSpikeInstability < minInstability || postSpikeInstability >= criticalThreshold) {
    throw new RangeError('Torque postSpikeInstability must be in [minInstability, criticalThreshold).');
  }

  return Object.freeze({
    enabled: Boolean(cfg.enabled ?? TORQUE_CONFIG.enabled),
    minInstability,
    maxInstability,
    warningThreshold,
    criticalThreshold,
    baseAccumulationRate,
    highEnergyMultiplier,
    highEnergyThreshold,
    decayRatePerSecond,
    spikeEnergyDrain,
    disruptionDurationSeconds,
    cooldownDurationSeconds,
    postSpikeInstability,
    cameraShakeIntensity,
    cameraShakeDuration,
    epicenterX,
    epicenterY,
    recoilDistance,
    recoilDurationSeconds
  });
}

/**
 * Modular Backspin Torque System tracking flywheel mechanical instability,
 * warning thresholds, critical spikes, release-to-recharge lockouts,
 * bounded energy drain, and cooldown recovery.
 */
export function createTorqueSystem({
  flywheel = null,
  energyManager = null,
  player = null,
  obstacles = WORLD_CONFIG.obstacles,
  bounds = WORLD_CONFIG.bounds,
  collision = COLLISION_CONFIG,
  camera = null,
  config = TORQUE_CONFIG,
  events: fallbackEvents = null
} = {}) {
  let settings = validateConfig(config);

  let enabled = settings.enabled;
  let torqueState = TORQUE_STATES.NORMAL;
  let instability = settings.minInstability;
  let spikeCount = 0;
  let remainingDisruption = 0;
  let remainingCooldown = 0;
  let remainingRecoil = 0;
  let recoilCount = 0;
  let lastRecoilSpike = 0;
  let lastRecoilDirection = null;
  let lastRecoilDisplacement = null;
  let activeObstacles = [...obstacles];
  let activeBounds = bounds ? { ...bounds } : null;
  let warningActive = false;
  let recovered = false;
  let recoveredCount = 0;
  let releasePending = false;
  let simulationTime = 0;
  let lastContext = null;
  let unbindBusListeners = null;

  function resolveEvents(ctxOverride) {
    return ctxOverride?.events ?? lastContext?.events ?? fallbackEvents;
  }

  function resolveState(ctxOverride) {
    return ctxOverride?.state ?? lastContext?.state ?? null;
  }

  function isChargingLocked() {
    return (
      torqueState === TORQUE_STATES.DISRUPTED ||
      torqueState === TORQUE_STATES.COOLDOWN ||
      releasePending
    );
  }

  function getSnapshot() {
    return Object.freeze({
      enabled,
      state: torqueState,
      instability,
      minInstability: settings.minInstability,
      maxInstability: settings.maxInstability,
      warningThreshold: settings.warningThreshold,
      criticalThreshold: settings.criticalThreshold,
      spikeCount,
      remainingDisruption,
      remainingCooldown,
      disruptionDurationSeconds: settings.disruptionDurationSeconds,
      cooldownDurationSeconds: settings.cooldownDurationSeconds,
      epicenterX: settings.epicenterX,
      epicenterY: settings.epicenterY,
      recoilActive: remainingRecoil > 0,
      remainingRecoil,
      recoilDurationSeconds: settings.recoilDurationSeconds,
      recoilDistance: settings.recoilDistance,
      recoilCount,
      lastRecoilSpike,
      lastRecoilDirection,
      lastRecoilDisplacement,
      chargingLocked: isChargingLocked(),
      releasePending,
      warningActive,
      recovered,
      recoveredCount,
      simulationTime
    });
  }

  function syncSlice(ctxOverride = lastContext) {
    resolveState(ctxOverride)?.setSystemSlice?.('torque', getSnapshot());
  }

  function bindEventListeners(events) {
    if (unbindBusListeners) {
      unbindBusListeners();
      unbindBusListeners = null;
    }
    if (!events || typeof events.on !== 'function') {
      return;
    }

    const offFlywheelReset = events.on('flywheel:reset', () => {
      releasePending = false;
      if (torqueState === TORQUE_STATES.NORMAL || torqueState === TORQUE_STATES.WARNING) {
        flywheel?.setChargingLocked?.(false, lastContext);
      }
      syncSlice(lastContext);
    });

    unbindBusListeners = () => {
      offFlywheelReset();
    };
  }

  function enterCooldown(ctx, events) {
    remainingDisruption = 0;
    torqueState = TORQUE_STATES.COOLDOWN;
    remainingCooldown = settings.cooldownDurationSeconds;
    instability = settings.postSpikeInstability;

    if (warningActive && instability < settings.warningThreshold) {
      warningActive = false;
      events?.emit('torque:warningEnded', {
        instability,
        warningThreshold: settings.warningThreshold,
        spikeCount,
        simulationTime
      });
    }
  }

  function finishCooldown(ctx, events) {
    remainingCooldown = 0;
    const stillInWarning = instability >= settings.warningThreshold;
    torqueState = stillInWarning ? TORQUE_STATES.WARNING : TORQUE_STATES.NORMAL;
    recovered = true;
    recoveredCount += 1;

    if (stillInWarning && !warningActive) {
      warningActive = true;
      events?.emit('torque:warningStarted', {
        instability,
        warningThreshold: settings.warningThreshold,
        spikeCount,
        simulationTime
      });
    }

    flywheel?.setChargingLocked?.(isChargingLocked(), ctx);
    events?.emit('torque:recovered', {
      instability,
      spikeCount,
      chargingLocked: isChargingLocked(),
      simulationTime
    });
  }

  function resolveRecoilDirection(playerPos) {
    const vecX = playerPos.x - settings.epicenterX;
    const vecY = playerPos.y - settings.epicenterY;
    const distanceFromEpicenter = Math.hypot(vecX, vecY);

    if (distanceFromEpicenter > 1e-6) {
      return Object.freeze({
        x: vecX / distanceFromEpicenter,
        y: vecY / distanceFromEpicenter
      });
    }

    const facing = player?.getFacing?.();
    if (facing && Number.isFinite(facing.x) && Number.isFinite(facing.y)) {
      const facingLen = Math.hypot(facing.x, facing.y);
      if (facingLen > 1e-6) {
        return Object.freeze({
          x: -facing.x / facingLen,
          y: -facing.y / facingLen
        });
      }
    }

    return Object.freeze({ x: 0, y: 1 });
  }

  function applyRecoil(ctx, currentSpikeCount) {
    if (!player || lastRecoilSpike === currentSpikeCount) {
      return null;
    }

    lastRecoilSpike = currentSpikeCount;
    const startPos = player.getPosition();
    const dims = player.getDimensions();
    const direction = resolveRecoilDirection(startPos);
    const targetDx = direction.x * settings.recoilDistance;
    const targetDy = direction.y * settings.recoilDistance;
    const totalTargetDist = Math.hypot(targetDx, targetDy);

    let curX = startPos.x;
    let curY = startPos.y;
    let collidedX = false;
    let collidedY = false;
    let hitBounds = false;

    if (totalTargetDist > 0) {
      const maxStep = Math.max(1, Math.min(dims.width, dims.height) * 0.5);
      const steps = Math.max(1, Math.ceil(totalTargetDist / maxStep));
      let attemptedX = 0;
      let attemptedY = 0;

      for (let i = 0; i < steps; i += 1) {
        const stepDx = i === steps - 1 ? targetDx - attemptedX : targetDx / steps;
        const stepDy = i === steps - 1 ? targetDy - attemptedY : targetDy / steps;
        attemptedX += stepDx;
        attemptedY += stepDy;

        const resolved = resolveAxisSeparatedMove({
          x: curX,
          y: curY,
          width: dims.width,
          height: dims.height,
          dx: stepDx,
          dy: stepDy,
          obstacles: activeObstacles,
          bounds: activeBounds,
          epsilon: collision?.epsilon
        });

        curX = resolved.x;
        curY = resolved.y;
        if (resolved.collidedX) {
          collidedX = true;
        }
        if (resolved.collidedY) {
          collidedY = true;
        }
        if (resolved.hitBounds) {
          hitBounds = true;
        }
      }
    }

    player.setPosition(curX, curY);
    resolveState(ctx)?.setSystemSlice?.('player', player.getSnapshot());

    const actualDx = curX - startPos.x;
    const actualDy = curY - startPos.y;
    const actualDistance = Math.hypot(actualDx, actualDy);

    recoilCount += 1;
    remainingRecoil = settings.recoilDurationSeconds;
    lastRecoilDirection = direction;
    lastRecoilDisplacement = Object.freeze({
      dx: actualDx,
      dy: actualDy,
      distance: actualDistance
    });

    return Object.freeze({
      spikeCount: currentSpikeCount,
      spikeId: currentSpikeCount,
      previousPosition: Object.freeze({ x: startPos.x, y: startPos.y }),
      position: Object.freeze({ x: curX, y: curY }),
      direction,
      displacement: lastRecoilDisplacement,
      collidedX,
      collidedY,
      hitBounds,
      simulationTime
    });
  }

  function triggerSpike(ctx, events, chargeHeld) {
    instability = settings.criticalThreshold;
    spikeCount += 1;
    torqueState = TORQUE_STATES.DISRUPTED;
    remainingDisruption = settings.disruptionDurationSeconds;
    recovered = false;
    releasePending = Boolean(chargeHeld);

    flywheel?.stopCharging?.(ctx, 'backspin');
    flywheel?.setChargingLocked?.(true, ctx);

    let drainedEnergy = 0;
    if (energyManager && typeof energyManager.consume === 'function' && settings.spikeEnergyDrain > 0) {
      const available =
        typeof energyManager.getAvailableEnergy === 'function'
          ? energyManager.getAvailableEnergy()
          : flywheel?.getEnergy?.() ?? 0;
      const drainRequest = Math.min(Math.max(0, available), settings.spikeEnergyDrain);
      if (drainRequest > 0) {
        const res = energyManager.consume(drainRequest, {
          source: 'backspin-torque',
          spikeCount
        });
        drainedEnergy = res?.consumedAmount ?? drainRequest;
      }
    }

    if (settings.cameraShakeIntensity > 0 && settings.cameraShakeDuration > 0) {
      camera?.triggerShake?.(settings.cameraShakeIntensity, settings.cameraShakeDuration);
    }

    const recoilPayload = applyRecoil(ctx, spikeCount);

    events?.emit('torque:spikeTriggered', {
      instability,
      spikeCount,
      drainedEnergy,
      disruptionDurationSeconds: settings.disruptionDurationSeconds,
      cooldownDurationSeconds: settings.cooldownDurationSeconds,
      chargingLocked: true,
      simulationTime
    });

    if (recoilPayload) {
      events?.emit('torque:recoilApplied', recoilPayload);
    }

    if (remainingDisruption <= 0) {
      enterCooldown(ctx, events);
      if (remainingCooldown <= 0) {
        finishCooldown(ctx, events);
      }
    }
  }

  function settleDisruptionAndWarning(ctxOverride = lastContext) {
    const events = resolveEvents(ctxOverride);
    const wasWarning = warningActive;
    torqueState = TORQUE_STATES.NORMAL;
    remainingDisruption = 0;
    remainingCooldown = 0;
    remainingRecoil = 0;
    lastRecoilDirection = null;
    lastRecoilDisplacement = null;
    warningActive = false;
    recovered = false;
    recoveredCount = 0;
    releasePending = false;
    flywheel?.setChargingLocked?.(false, ctxOverride);

    if (wasWarning) {
      events?.emit('torque:warningEnded', {
        instability,
        warningThreshold: settings.warningThreshold,
        spikeCount,
        simulationTime
      });
    }
  }

  function resetCleanStateForEnable(ctxOverride = lastContext) {
    torqueState = TORQUE_STATES.NORMAL;
    instability = settings.minInstability;
    spikeCount = 0;
    remainingDisruption = 0;
    remainingCooldown = 0;
    remainingRecoil = 0;
    recoilCount = 0;
    lastRecoilSpike = 0;
    lastRecoilDirection = null;
    lastRecoilDisplacement = null;
    warningActive = false;
    recovered = false;
    recoveredCount = 0;
    releasePending = false;
    flywheel?.setChargingLocked?.(false, ctxOverride);
  }

  function setEnabled(nextEnabled, ctxOverride = lastContext) {
    if (typeof nextEnabled !== 'boolean') {
      throw new TypeError(`Torque enabled must be a boolean, received ${nextEnabled}.`);
    }
    if (nextEnabled === enabled) {
      return false;
    }

    enabled = nextEnabled;
    if (!enabled) {
      settleDisruptionAndWarning(ctxOverride);
      syncSlice(ctxOverride);
      resolveEvents(ctxOverride)?.emit('torque:disabled', {
        instability,
        spikeCount,
        simulationTime
      });
    } else {
      resetCleanStateForEnable(ctxOverride);
      syncSlice(ctxOverride);
      resolveEvents(ctxOverride)?.emit('torque:enabled', {
        instability,
        simulationTime
      });
    }
    return true;
  }

  function getConfig() {
    return Object.freeze({ ...settings, enabled });
  }

  function configure(options = {}, ctxOverride = lastContext) {
    if (!options || typeof options !== 'object' || Array.isArray(options)) {
      throw new TypeError('Torque configure options must be an object.');
    }

    const candidate = { ...settings, enabled, ...options };
    const nextSettings = validateConfig(candidate);
    const wasEnabled = enabled;
    const nextEnabled = nextSettings.enabled;

    settings = nextSettings;

    if (!nextEnabled) {
      enabled = false;
      settleDisruptionAndWarning(ctxOverride);
      instability = settings.minInstability;
      spikeCount = 0;
      recoilCount = 0;
      lastRecoilSpike = 0;
      syncSlice(ctxOverride);
      if (wasEnabled) {
        resolveEvents(ctxOverride)?.emit('torque:disabled', {
          instability,
          spikeCount,
          simulationTime
        });
      }
      return getConfig();
    }

    enabled = true;
    if (!wasEnabled) {
      resetCleanStateForEnable(ctxOverride);
      syncSlice(ctxOverride);
      resolveEvents(ctxOverride)?.emit('torque:enabled', {
        instability,
        simulationTime
      });
      return getConfig();
    }

    instability = Math.max(settings.minInstability, Math.min(settings.maxInstability, instability));

    if (torqueState === TORQUE_STATES.NORMAL || torqueState === TORQUE_STATES.WARNING) {
      const events = resolveEvents(ctxOverride);
      const nowInWarning = instability >= settings.warningThreshold;
      if (nowInWarning && !warningActive) {
        warningActive = true;
        torqueState = TORQUE_STATES.WARNING;
        events?.emit('torque:warningStarted', {
          instability,
          warningThreshold: settings.warningThreshold,
          spikeCount,
          simulationTime
        });
      } else if (!nowInWarning && warningActive) {
        warningActive = false;
        torqueState = TORQUE_STATES.NORMAL;
        events?.emit('torque:warningEnded', {
          instability,
          warningThreshold: settings.warningThreshold,
          spikeCount,
          simulationTime
        });
      }
    }

    syncSlice(ctxOverride);
    return getConfig();
  }

  function init(ctx) {
    lastContext = ctx ?? null;
    bindEventListeners(resolveEvents(ctx));
    flywheel?.setChargingLocked?.(enabled && isChargingLocked(), ctx);
    syncSlice(ctx);
  }

  function update(dt, ctx) {
    lastContext = ctx ?? null;

    if (!enabled || !ctx?.state?.isRunning?.() || typeof dt !== 'number' || !Number.isFinite(dt) || dt <= 0) {
      syncSlice(ctx);
      return;
    }

    const events = resolveEvents(ctx);
    simulationTime += dt;
    if (remainingRecoil > 0) {
      remainingRecoil = Math.max(0, remainingRecoil - dt);
    }

    const flywheelSnap = flywheel?.getSnapshot?.() ?? null;
    const chargeAction = flywheelSnap?.action ?? FLYWHEEL_CONFIG.action;
    const chargeHeld =
      ctx?.input && typeof ctx.input.isActionDown === 'function'
        ? Boolean(ctx.input.isActionDown(chargeAction))
        : Boolean(flywheelSnap?.charging || flywheelSnap?.holdingInput);

    if (releasePending && !chargeHeld) {
      releasePending = false;
    }

    let remainingDt = dt;

    if (torqueState === TORQUE_STATES.DISRUPTED && remainingDt > 0) {
      const used = Math.min(remainingDt, remainingDisruption);
      remainingDisruption = Math.max(0, remainingDisruption - used);
      remainingDt -= used;
      flywheel?.setChargingLocked?.(true, ctx);

      if (remainingDisruption <= 0) {
        enterCooldown(ctx, events);
      }
    }

    if (torqueState === TORQUE_STATES.COOLDOWN) {
      if (remainingCooldown > 0 && remainingDt > 0) {
        const used = Math.min(remainingDt, remainingCooldown);
        remainingCooldown = Math.max(0, remainingCooldown - used);
        remainingDt -= used;
      }
      flywheel?.setChargingLocked?.(true, ctx);

      if (remainingCooldown <= 0) {
        finishCooldown(ctx, events);
      }
    }

    if (
      (torqueState === TORQUE_STATES.NORMAL || torqueState === TORQUE_STATES.WARNING) &&
      remainingDt >= 0
    ) {
      flywheel?.setChargingLocked?.(releasePending, ctx);

      const isActivelyCharging = Boolean(flywheel?.getSnapshot?.()?.charging) && !releasePending;
      if (isActivelyCharging && remainingDt > 0) {
        const progress = flywheelSnap?.progress ?? 0;
        const multiplier =
          progress >= settings.highEnergyThreshold ? settings.highEnergyMultiplier : 1;
        instability = Math.min(
          settings.maxInstability,
          instability + settings.baseAccumulationRate * multiplier * remainingDt
        );
      } else if (remainingDt > 0) {
        instability = Math.max(
          settings.minInstability,
          instability - settings.decayRatePerSecond * remainingDt
        );
      }

      if (instability >= settings.criticalThreshold) {
        triggerSpike(ctx, events, chargeHeld);
        syncSlice(ctx);
        return;
      }

      if (!warningActive && instability >= settings.warningThreshold) {
        warningActive = true;
        torqueState = TORQUE_STATES.WARNING;
        events?.emit('torque:warningStarted', {
          instability,
          warningThreshold: settings.warningThreshold,
          spikeCount,
          simulationTime
        });
      } else if (warningActive && instability < settings.warningThreshold) {
        warningActive = false;
        torqueState = TORQUE_STATES.NORMAL;
        events?.emit('torque:warningEnded', {
          instability,
          warningThreshold: settings.warningThreshold,
          spikeCount,
          simulationTime
        });
      }
    }

    syncSlice(ctx);
  }

  function setWorldGeometry({ obstacles: nextObstacles, bounds: nextBounds } = {}) {
    if (nextObstacles !== undefined) {
      activeObstacles = [...nextObstacles];
    }
    if (nextBounds !== undefined) {
      activeBounds = nextBounds ? { ...nextBounds } : null;
    }
  }

  function reset(ctxOverride = lastContext) {
    torqueState = TORQUE_STATES.NORMAL;
    instability = settings.minInstability;
    spikeCount = 0;
    remainingDisruption = 0;
    remainingCooldown = 0;
    remainingRecoil = 0;
    recoilCount = 0;
    lastRecoilSpike = 0;
    lastRecoilDirection = null;
    lastRecoilDisplacement = null;
    warningActive = false;
    recovered = false;
    recoveredCount = 0;
    releasePending = false;
    simulationTime = 0;

    flywheel?.setChargingLocked?.(false, ctxOverride);

    const snap = getSnapshot();
    syncSlice(ctxOverride);
    resolveEvents(ctxOverride)?.emit('torque:reset', { snapshot: snap });
  }

  function destroy(ctxOverride = lastContext) {
    if (unbindBusListeners) {
      unbindBusListeners();
      unbindBusListeners = null;
    }
    releasePending = false;
    flywheel?.setChargingLocked?.(false, ctxOverride);
    syncSlice(ctxOverride);
  }

  return Object.freeze({
    name: 'torque',
    init,
    update,
    reset,
    destroy,
    isEnabled: () => enabled,
    setEnabled,
    configure,
    getConfig,
    setWorldGeometry,
    isChargingLocked,
    getInstability: () => instability,
    getSpikeCount: () => spikeCount,
    getSnapshot
  });
}
