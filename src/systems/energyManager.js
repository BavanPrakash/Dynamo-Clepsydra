import { ENERGY_CONFIG } from '../core/config.js';

function cloneMetadata(metadata) {
  if (metadata === undefined || metadata === null) {
    return null;
  }
  if (typeof metadata === 'object' && !Array.isArray(metadata)) {
    return Object.freeze({ ...metadata });
  }
  return metadata;
}

/**
 * Modular Energy Management System backed by the Flywheel System as the
 * single authoritative energy store.
 */
export function createEnergyManager({
  flywheel,
  config = ENERGY_CONFIG,
  events: fallbackEvents = null
} = {}) {
  if (
    !flywheel ||
    typeof flywheel.getEnergy !== 'function' ||
    typeof flywheel.getSnapshot !== 'function' ||
    typeof flywheel.consumeEnergy !== 'function'
  ) {
    throw new TypeError('createEnergyManager requires a valid flywheel system.');
  }

  const minConsumptionAmount = config.minConsumptionAmount ?? ENERGY_CONFIG.minConsumptionAmount ?? 0;
  const lowEnergyThresholdRatio =
    config.lowEnergyThresholdRatio ?? ENERGY_CONFIG.lowEnergyThresholdRatio ?? 0.2;
  const stopChargingOnConsume =
    config.stopChargingOnConsume ?? ENERGY_CONFIG.stopChargingOnConsume ?? true;

  if (
    typeof lowEnergyThresholdRatio !== 'number' ||
    !Number.isFinite(lowEnergyThresholdRatio) ||
    lowEnergyThresholdRatio < 0 ||
    lowEnergyThresholdRatio > 1
  ) {
    throw new RangeError(
      `lowEnergyThresholdRatio must be within [0, 1], received ${lowEnergyThresholdRatio}.`
    );
  }

  let lastContext = null;
  let lastConsumption = null;
  let suppressBusThresholdCheck = false;
  let unbindBusListeners = null;

  function getMinEnergy() {
    return flywheel.getMinEnergy?.() ?? flywheel.getSnapshot().minEnergy;
  }

  function getMaxEnergy() {
    return flywheel.getMaxEnergy?.() ?? flywheel.getSnapshot().maxEnergy;
  }

  function getAvailableEnergy() {
    return flywheel.getEnergy();
  }

  function getCapacity() {
    return getMaxEnergy() - getMinEnergy();
  }

  function getLowEnergyThreshold() {
    return getMinEnergy() + getCapacity() * lowEnergyThresholdRatio;
  }

  function getProgress(energyValue = getAvailableEnergy()) {
    const cap = getCapacity();
    if (cap <= 0) {
      return 0;
    }
    return Math.max(0, Math.min(1, (energyValue - getMinEnergy()) / cap));
  }

  function getEnergyPercentage() {
    return Math.round(getProgress() * 100);
  }

  function isLowEnergy(energyValue = getAvailableEnergy()) {
    if (lowEnergyThresholdRatio <= 0) {
      return energyValue <= getMinEnergy();
    }
    return energyValue <= getLowEnergyThreshold();
  }

  let wasLowEnergy = isLowEnergy(getAvailableEnergy());

  function resolveEvents(ctxOverride) {
    return ctxOverride?.events ?? lastContext?.events ?? fallbackEvents;
  }

  function resolveState(ctxOverride) {
    return ctxOverride?.state ?? lastContext?.state ?? null;
  }

  function getSnapshot() {
    const availableEnergy = getAvailableEnergy();
    const maxEnergy = getMaxEnergy();
    const minEnergy = getMinEnergy();
    const progress = getProgress(availableEnergy);
    return Object.freeze({
      availableEnergy,
      minEnergy,
      maxEnergy,
      progress,
      percentage: Math.round(progress * 100),
      lowEnergy: isLowEnergy(availableEnergy),
      lowEnergyThreshold: getLowEnergyThreshold(),
      lowEnergyThresholdRatio,
      lastConsumption
    });
  }

  function syncSlice(ctxOverride) {
    resolveState(ctxOverride)?.setSystemSlice?.('energy', getSnapshot());
  }

  function evaluateThresholdCrossing(previousEnergy, currentEnergy, ctxOverride, metadata = null) {
    const nowLow = isLowEnergy(currentEnergy);
    if (nowLow === wasLowEnergy) {
      return;
    }

    const events = resolveEvents(ctxOverride);
    const maxEnergy = getMaxEnergy();
    const threshold = getLowEnergyThreshold();
    const percentage = Math.round(getProgress(currentEnergy) * 100);

    if (!wasLowEnergy && nowLow) {
      wasLowEnergy = true;
      events?.emit('energy:low', {
        previousEnergy,
        currentEnergy,
        remainingEnergy: currentEnergy,
        maxEnergy,
        threshold,
        percentage,
        metadata
      });
    } else if (wasLowEnergy && !nowLow) {
      wasLowEnergy = false;
      events?.emit('energy:restored', {
        previousEnergy,
        currentEnergy,
        remainingEnergy: currentEnergy,
        maxEnergy,
        threshold,
        percentage,
        metadata
      });
    }
  }

  function bindEventListeners(events) {
    if (unbindBusListeners) {
      unbindBusListeners();
      unbindBusListeners = null;
    }
    if (!events || typeof events.on !== 'function') {
      return;
    }

    const offChanged = events.on('flywheel:energyChanged', (payload) => {
      if (suppressBusThresholdCheck || !payload) {
        return;
      }
      evaluateThresholdCrossing(payload.previousEnergy, payload.currentEnergy, lastContext, null);
      syncSlice(lastContext);
    });

    const offReset = events.on('flywheel:reset', () => {
      lastConsumption = null;
      wasLowEnergy = isLowEnergy(getAvailableEnergy());
      syncSlice(lastContext);
    });

    unbindBusListeners = () => {
      offChanged();
      offReset();
    };
  }

  function isValidAmount(amount) {
    return (
      typeof amount === 'number' &&
      Number.isFinite(amount) &&
      amount >= 0 &&
      amount >= minConsumptionAmount
    );
  }

  function canConsume(amount) {
    if (!isValidAmount(amount)) {
      return false;
    }
    return getAvailableEnergy() - amount >= getMinEnergy();
  }

  function consume(amount, metadata = null, ctxOverride = lastContext) {
    const safeMeta = cloneMetadata(metadata);
    const previousEnergy = getAvailableEnergy();
    const minEnergy = getMinEnergy();
    const maxEnergy = getMaxEnergy();
    const events = resolveEvents(ctxOverride);

    if (!isValidAmount(amount)) {
      return Object.freeze({
        success: false,
        requestedAmount: amount,
        consumedAmount: 0,
        previousEnergy,
        currentEnergy: previousEnergy,
        remainingEnergy: previousEnergy,
        maxEnergy,
        reason: 'invalid-amount',
        metadata: safeMeta
      });
    }

    if (amount === 0) {
      return Object.freeze({
        success: true,
        requestedAmount: 0,
        consumedAmount: 0,
        previousEnergy,
        currentEnergy: previousEnergy,
        remainingEnergy: previousEnergy,
        maxEnergy,
        reason: 'zero-amount',
        metadata: safeMeta
      });
    }

    if (previousEnergy - amount < minEnergy) {
      events?.emit('energy:insufficient', {
        previousEnergy,
        currentEnergy: previousEnergy,
        requestedAmount: amount,
        consumedAmount: 0,
        remainingEnergy: previousEnergy,
        maxEnergy,
        metadata: safeMeta
      });
      syncSlice(ctxOverride);

      return Object.freeze({
        success: false,
        requestedAmount: amount,
        consumedAmount: 0,
        previousEnergy,
        currentEnergy: previousEnergy,
        remainingEnergy: previousEnergy,
        maxEnergy,
        reason: 'insufficient-energy',
        metadata: safeMeta
      });
    }

    events?.emit('energy:consumptionStarted', {
      previousEnergy,
      requestedAmount: amount,
      maxEnergy,
      metadata: safeMeta
    });

    suppressBusThresholdCheck = true;
    let outcome;
    try {
      outcome = flywheel.consumeEnergy(amount, {
        stopChargingIfActive: stopChargingOnConsume,
        ctx: ctxOverride
      });
    } finally {
      suppressBusThresholdCheck = false;
    }

    if (!outcome?.success) {
      return Object.freeze({
        success: false,
        requestedAmount: amount,
        consumedAmount: 0,
        previousEnergy,
        currentEnergy: getAvailableEnergy(),
        remainingEnergy: getAvailableEnergy(),
        maxEnergy,
        reason: outcome?.reason ?? 'failed',
        metadata: safeMeta
      });
    }

    const currentEnergy = outcome.currentEnergy;
    const consumedAmount = outcome.consumed;
    const percentage = Math.round(getProgress(currentEnergy) * 100);
    const lowEnergy = isLowEnergy(currentEnergy);

    lastConsumption = Object.freeze({
      requestedAmount: amount,
      consumedAmount,
      previousEnergy,
      currentEnergy,
      metadata: safeMeta
    });

    events?.emit('energy:consumed', {
      previousEnergy,
      currentEnergy,
      requestedAmount: amount,
      consumedAmount,
      remainingEnergy: currentEnergy,
      maxEnergy,
      percentage,
      lowEnergy,
      metadata: safeMeta
    });

    evaluateThresholdCrossing(previousEnergy, currentEnergy, ctxOverride, safeMeta);
    syncSlice(ctxOverride);

    return Object.freeze({
      success: true,
      requestedAmount: amount,
      consumedAmount,
      previousEnergy,
      currentEnergy,
      remainingEnergy: currentEnergy,
      maxEnergy,
      percentage,
      lowEnergy,
      metadata: safeMeta
    });
  }

  function init(ctx) {
    lastContext = ctx ?? null;
    wasLowEnergy = isLowEnergy(getAvailableEnergy());
    bindEventListeners(resolveEvents(ctx));
    syncSlice(ctx);
  }

  function update(_dt, ctx) {
    lastContext = ctx ?? null;
    syncSlice(ctx);
  }

  function reset({ resetFlywheel = false } = {}, ctxOverride = lastContext) {
    if (resetFlywheel) {
      flywheel.reset(ctxOverride);
    }
    lastConsumption = null;
    wasLowEnergy = isLowEnergy(getAvailableEnergy());
    syncSlice(ctxOverride);
  }

  function destroy(ctxOverride = lastContext) {
    if (unbindBusListeners) {
      unbindBusListeners();
      unbindBusListeners = null;
    }
    syncSlice(ctxOverride);
  }

  return Object.freeze({
    name: 'energy',
    init,
    update,
    reset,
    destroy,
    getAvailableEnergy,
    getMinEnergy,
    getMaxEnergy,
    getEnergyPercentage,
    getLowEnergyThreshold,
    isLowEnergy,
    canConsume,
    consume,
    getSnapshot
  });
}
