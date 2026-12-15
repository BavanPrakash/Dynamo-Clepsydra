import { FLYWHEEL_CONFIG, TORQUE_CONFIG } from '../core/config.js';

export const TORQUE_STATES = Object.freeze({
  NORMAL: 'normal',
  WARNING: 'warning',
  DISRUPTED: 'disrupted',
  COOLDOWN: 'cooldown'
});

function assertFiniteNumber(value, label) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new TypeError(`${label} must be a finite number, received ${value}.`);
  }
}

function validateConfig(rawConfig) {
  const cfg = rawConfig ?? TORQUE_CONFIG;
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
    cameraShakeDuration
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
  camera = null,
  config = TORQUE_CONFIG,
  events: fallbackEvents = null
} = {}) {
  const settings = validateConfig(config);

  let enabled = settings.enabled;
  let torqueState = TORQUE_STATES.NORMAL;
  let instability = settings.minInstability;
  let spikeCount = 0;
  let remainingDisruption = 0;
  let remainingCooldown = 0;
  let warningActive = false;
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
      chargingLocked: isChargingLocked(),
      releasePending,
      warningActive,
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

  function triggerSpike(ctx, events, chargeHeld) {
    instability = settings.criticalThreshold;
    spikeCount += 1;
    torqueState = TORQUE_STATES.DISRUPTED;
    remainingDisruption = settings.disruptionDurationSeconds;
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

    events?.emit('torque:spikeTriggered', {
      instability,
      spikeCount,
      drainedEnergy,
      disruptionDurationSeconds: settings.disruptionDurationSeconds,
      cooldownDurationSeconds: settings.cooldownDurationSeconds,
      chargingLocked: true,
      simulationTime
    });

    if (remainingDisruption <= 0) {
      enterCooldown(ctx, events);
      if (remainingCooldown <= 0) {
        finishCooldown(ctx, events);
      }
    }
  }

  function setEnabled(nextEnabled, ctxOverride = lastContext) {
    const resolved = Boolean(nextEnabled);
    if (resolved === enabled) {
      return false;
    }

    enabled = resolved;
    if (!enabled) {
      torqueState = TORQUE_STATES.NORMAL;
      remainingDisruption = 0;
      remainingCooldown = 0;
      warningActive = false;
      releasePending = false;
      flywheel?.setChargingLocked?.(false, ctxOverride);
    }
    syncSlice(ctxOverride);
    return true;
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

  function reset(ctxOverride = lastContext) {
    torqueState = TORQUE_STATES.NORMAL;
    instability = settings.minInstability;
    spikeCount = 0;
    remainingDisruption = 0;
    remainingCooldown = 0;
    warningActive = false;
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
    isChargingLocked,
    getInstability: () => instability,
    getSpikeCount: () => spikeCount,
    getSnapshot
  });
}
