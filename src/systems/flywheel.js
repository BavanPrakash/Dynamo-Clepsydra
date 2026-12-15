import { FLYWHEEL_CONFIG } from '../core/config.js';

function assertFiniteNumber(value, label) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new TypeError(`${label} must be a finite number, received ${value}.`);
  }
}

/**
 * Modular Flywheel-Coil energy system supporting hold-to-charge input,
 * delta-time accumulation, stored energy persistence, and EventBus notifications.
 */
export function createFlywheelSystem({
  config = FLYWHEEL_CONFIG,
  events: fallbackEvents = null,
  minEnergy = config.minEnergy ?? FLYWHEEL_CONFIG.minEnergy,
  maxEnergy = config.maxEnergy ?? FLYWHEEL_CONFIG.maxEnergy,
  initialEnergy = config.initialEnergy ?? FLYWHEEL_CONFIG.initialEnergy,
  fullChargeDurationSeconds = config.fullChargeDurationSeconds ?? FLYWHEEL_CONFIG.fullChargeDurationSeconds,
  chargeRatePerSecond,
  action = config.action ?? FLYWHEEL_CONFIG.action
} = {}) {
  assertFiniteNumber(minEnergy, 'Flywheel minEnergy');
  assertFiniteNumber(maxEnergy, 'Flywheel maxEnergy');
  assertFiniteNumber(initialEnergy, 'Flywheel initialEnergy');
  assertFiniteNumber(fullChargeDurationSeconds, 'Flywheel fullChargeDurationSeconds');

  if (maxEnergy <= minEnergy) {
    throw new RangeError(`maxEnergy (${maxEnergy}) must be greater than minEnergy (${minEnergy}).`);
  }
  if (initialEnergy < minEnergy || initialEnergy > maxEnergy) {
    throw new RangeError(
      `initialEnergy (${initialEnergy}) must be within [${minEnergy}, ${maxEnergy}].`
    );
  }
  if (fullChargeDurationSeconds <= 0) {
    throw new RangeError('fullChargeDurationSeconds must be positive.');
  }

  const capacity = maxEnergy - minEnergy;
  const resolvedChargeRate =
    chargeRatePerSecond !== undefined
      ? chargeRatePerSecond
      : config === FLYWHEEL_CONFIG && maxEnergy === FLYWHEEL_CONFIG.maxEnergy && minEnergy === FLYWHEEL_CONFIG.minEnergy
        ? FLYWHEEL_CONFIG.chargeRatePerSecond
        : capacity / fullChargeDurationSeconds;

  assertFiniteNumber(resolvedChargeRate, 'Flywheel chargeRatePerSecond');
  if (resolvedChargeRate <= 0) {
    throw new RangeError('Flywheel chargeRatePerSecond must be positive.');
  }

  let initialEnergyValue = initialEnergy;
  let energy = initialEnergyValue;
  let charging = false;
  let chargingLocked = false;
  let holdingInput = false;
  let lastChargingState = false;
  let fullyCharged = energy >= maxEnergy;
  let fullEmittedForCycle = fullyCharged;
  let lastContext = null;

  function resolveEvents(ctxOverride) {
    return ctxOverride?.events ?? lastContext?.events ?? fallbackEvents;
  }

  function resolveState(ctxOverride) {
    return ctxOverride?.state ?? lastContext?.state ?? null;
  }

  function getProgress() {
    return Math.max(0, Math.min(1, (energy - minEnergy) / capacity));
  }

  function getSnapshot() {
    const progress = getProgress();
    return Object.freeze({
      energy,
      initialEnergy: initialEnergyValue,
      minEnergy,
      maxEnergy,
      chargeRatePerSecond: resolvedChargeRate,
      progress,
      percentage: Math.round(progress * 100),
      charging,
      chargingLocked,
      holdingInput,
      fullyCharged,
      wasCharging: lastChargingState,
      action,
      controlHint: config.controlHint ?? FLYWHEEL_CONFIG.controlHint
    });
  }

  function syncSlice(ctxOverride) {
    resolveState(ctxOverride)?.setSystemSlice?.('flywheel', getSnapshot());
  }

  function startCharging(ctxOverride = lastContext) {
    if (chargingLocked || charging || energy >= maxEnergy) {
      return false;
    }

    lastChargingState = charging;
    charging = true;

    const progress = getProgress();
    resolveEvents(ctxOverride)?.emit('flywheel:chargingStarted', {
      energy,
      maxEnergy,
      progress
    });
    syncSlice(ctxOverride);
    return true;
  }

  function stopCharging(ctxOverride = lastContext, reason = 'stopped') {
    if (!charging) {
      return false;
    }

    lastChargingState = charging;
    charging = false;

    const progress = getProgress();
    resolveEvents(ctxOverride)?.emit('flywheel:chargingStopped', {
      energy,
      maxEnergy,
      progress,
      reason
    });
    syncSlice(ctxOverride);
    return true;
  }

  function init(ctx) {
    lastContext = ctx ?? null;
    syncSlice(ctx);
  }

  function update(dt, ctx) {
    lastContext = ctx ?? null;
    const state = ctx?.state;

    if (!state?.isRunning?.()) {
      holdingInput = false;
      if (charging) {
        stopCharging(ctx, 'paused');
      } else {
        syncSlice(ctx);
      }
      return;
    }

    if (typeof dt !== 'number' || !Number.isFinite(dt) || dt <= 0) {
      syncSlice(ctx);
      return;
    }

    const input = ctx.input;
    const isHeld = Boolean(input?.isActionDown?.(action));

    if (isHeld) {
      holdingInput = true;
      if (!charging && energy < maxEnergy) {
        startCharging(ctx);
      }
    } else if (holdingInput) {
      holdingInput = false;
      if (charging) {
        stopCharging(ctx, 'released');
      }
    }

    if (charging) {
      const previousEnergy = energy;
      const nextEnergy = Math.min(maxEnergy, energy + resolvedChargeRate * dt);

      if (nextEnergy !== previousEnergy) {
        energy = nextEnergy;
        fullyCharged = energy >= maxEnergy;

        resolveEvents(ctx)?.emit('flywheel:energyChanged', {
          previousEnergy,
          currentEnergy: energy,
          maxEnergy,
          minEnergy,
          progress: getProgress()
        });
      }

      if (energy >= maxEnergy) {
        energy = maxEnergy;
        fullyCharged = true;

        if (!fullEmittedForCycle) {
          fullEmittedForCycle = true;
          resolveEvents(ctx)?.emit('flywheel:fullyCharged', {
            energy,
            maxEnergy,
            progress: 1
          });
        }

        stopCharging(ctx, 'full');
        return;
      }
    }

    syncSlice(ctx);
  }

  function consumeEnergy(
    amount,
    { stopChargingIfActive = true, ctx: ctxOverride = lastContext } = {}
  ) {
    if (typeof amount !== 'number' || !Number.isFinite(amount) || amount < 0) {
      return {
        success: false,
        consumed: 0,
        previousEnergy: energy,
        currentEnergy: energy,
        reason: 'invalid-amount'
      };
    }

    if (amount === 0) {
      return {
        success: true,
        consumed: 0,
        previousEnergy: energy,
        currentEnergy: energy,
        reason: 'zero-amount'
      };
    }

    if (energy - amount < minEnergy) {
      return {
        success: false,
        consumed: 0,
        previousEnergy: energy,
        currentEnergy: energy,
        reason: 'insufficient-energy'
      };
    }

    if (stopChargingIfActive && charging) {
      stopCharging(ctxOverride, 'consumed');
    }

    const previousEnergy = energy;
    energy = Math.max(minEnergy, energy - amount);
    fullyCharged = energy >= maxEnergy;
    if (!fullyCharged) {
      fullEmittedForCycle = false;
    }

    resolveEvents(ctxOverride)?.emit('flywheel:energyChanged', {
      previousEnergy,
      currentEnergy: energy,
      maxEnergy,
      minEnergy,
      progress: getProgress()
    });
    syncSlice(ctxOverride);

    return {
      success: true,
      consumed: previousEnergy - energy,
      previousEnergy,
      currentEnergy: energy
    };
  }

  function setChargingLocked(nextLocked, ctxOverride = lastContext) {
    const resolved = Boolean(nextLocked);
    if (resolved === chargingLocked) {
      return false;
    }
    chargingLocked = resolved;
    if (chargingLocked && charging) {
      stopCharging(ctxOverride, 'locked');
      return true;
    }
    syncSlice(ctxOverride);
    return true;
  }

  function setInitialEnergy(amount) {
    assertFiniteNumber(amount, 'Flywheel initialEnergy');
    if (amount < minEnergy || amount > maxEnergy) {
      throw new RangeError(
        `initialEnergy (${amount}) must be within [${minEnergy}, ${maxEnergy}].`
      );
    }
    initialEnergyValue = amount;
    syncSlice();
    return initialEnergyValue;
  }

  function reset(ctxOverride = lastContext) {
    lastChargingState = charging;
    charging = false;
    chargingLocked = false;
    holdingInput = false;
    energy = initialEnergyValue;
    fullyCharged = energy >= maxEnergy;
    fullEmittedForCycle = fullyCharged;

    const progress = getProgress();
    syncSlice(ctxOverride);
    resolveEvents(ctxOverride)?.emit('flywheel:reset', {
      energy,
      maxEnergy,
      progress
    });
  }

  function destroy(ctxOverride = lastContext) {
    holdingInput = false;
    if (charging) {
      stopCharging(ctxOverride, 'destroyed');
    } else {
      syncSlice(ctxOverride);
    }
  }

  return Object.freeze({
    name: 'flywheel',
    init,
    update,
    destroy,
    startCharging,
    stopCharging,
    setChargingLocked,
    isChargingLocked: () => chargingLocked,
    consumeEnergy,
    reset,
    getEnergy: () => energy,
    getInitialEnergy: () => initialEnergyValue,
    setInitialEnergy,
    getMinEnergy: () => minEnergy,
    getMaxEnergy: () => maxEnergy,
    getSnapshot
  });
}
