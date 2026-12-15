import { SIPHON_CONFIG } from '../core/config.js';
import { SIPHON_STATES, createSiphon } from '../entities/siphon.js';

function isSiphonEntity(candidate) {
  return (
    candidate &&
    typeof candidate === 'object' &&
    typeof candidate.getId === 'function' &&
    typeof candidate.getSourceId === 'function' &&
    typeof candidate.getDestinationId === 'function' &&
    typeof candidate.getSnapshot === 'function' &&
    typeof candidate.setEnabled === 'function' &&
    typeof candidate.setFlowRuntime === 'function' &&
    typeof candidate.reset === 'function'
  );
}

/**
 * Modular Siphon and Water Flow Simulation System.
 * Transfers water conservatively between WaterVesselSystem tanks based on
 * head difference and delta time.
 */
export function createSiphonSystem({
  waterVessels,
  siphons = [],
  config = SIPHON_CONFIG,
  events: fallbackEvents = null
} = {}) {
  if (
    !waterVessels ||
    typeof waterVessels.has !== 'function' ||
    typeof waterVessels.get !== 'function' ||
    typeof waterVessels.setLevel !== 'function'
  ) {
    throw new TypeError('createSiphonSystem requires a valid waterVessels system.');
  }

  const minFlowThreshold = config.minFlowThreshold ?? SIPHON_CONFIG.minFlowThreshold;
  const epsilon = config.epsilon ?? SIPHON_CONFIG.epsilon;

  /** @type {Array<ReturnType<typeof createSiphon>>} */
  const orderedSiphons = [];
  /** @type {Map<string, ReturnType<typeof createSiphon>>} */
  const siphonsById = new Map();

  let lastContext = null;

  function resolveEvents(ctxOverride) {
    return ctxOverride?.events ?? lastContext?.events ?? fallbackEvents;
  }

  function resolveState(ctxOverride) {
    return ctxOverride?.state ?? lastContext?.state ?? null;
  }

  function getSnapshot() {
    const snapshots = [];
    const byId = {};
    let flowingCount = 0;

    for (let i = 0; i < orderedSiphons.length; i += 1) {
      const snap = orderedSiphons[i].getSnapshot();
      snapshots.push(snap);
      byId[snap.id] = snap;
      if (snap.state === SIPHON_STATES.FLOWING) {
        flowingCount += 1;
      }
    }

    return Object.freeze({
      count: snapshots.length,
      flowingCount,
      siphons: Object.freeze(snapshots),
      byId: Object.freeze(byId)
    });
  }

  function syncSlice(ctxOverride = lastContext) {
    resolveState(ctxOverride)?.setSystemSlice?.('siphons', getSnapshot());
  }

  function register(siphonOrSpec, ctxOverride = lastContext) {
    if (!siphonOrSpec || typeof siphonOrSpec !== 'object') {
      throw new TypeError('register requires a siphon instance or configuration object.');
    }

    const siphon = isSiphonEntity(siphonOrSpec) ? siphonOrSpec : createSiphon(siphonOrSpec);
    const id = siphon.getId();

    if (siphonsById.has(id)) {
      throw new Error(`Duplicate siphon id: "${id}".`);
    }

    const sourceId = siphon.getSourceId();
    const destinationId = siphon.getDestinationId();
    if (!waterVessels.has(sourceId)) {
      throw new Error(`Cannot register siphon "${id}": missing source vessel "${sourceId}".`);
    }
    if (!waterVessels.has(destinationId)) {
      throw new Error(
        `Cannot register siphon "${id}": missing destination vessel "${destinationId}".`
      );
    }

    siphonsById.set(id, siphon);
    orderedSiphons.push(siphon);

    const snap = siphon.getSnapshot();
    syncSlice(ctxOverride);
    resolveEvents(ctxOverride)?.emit('siphon:registered', {
      siphonId: id,
      sourceId,
      destinationId,
      siphon: snap
    });

    return siphon;
  }

  function remove(id, ctxOverride = lastContext) {
    const siphon = siphonsById.get(id);
    if (!siphon) {
      return false;
    }

    const snap = siphon.getSnapshot();
    const events = resolveEvents(ctxOverride);
    if (snap.state === SIPHON_STATES.FLOWING) {
      events?.emit('waterFlow:stopped', {
        siphonId: id,
        sourceId: snap.sourceId,
        destinationId: snap.destinationId,
        transferredAmount: 0,
        flowRate: 0,
        reason: 'removed'
      });
    }

    siphonsById.delete(id);
    const idx = orderedSiphons.indexOf(siphon);
    if (idx !== -1) {
      orderedSiphons.splice(idx, 1);
    }

    syncSlice(ctxOverride);
    events?.emit('siphon:removed', {
      siphonId: id,
      sourceId: snap.sourceId,
      destinationId: snap.destinationId,
      siphon: snap
    });
    return true;
  }

  function clear(ctxOverride = lastContext) {
    const ids = orderedSiphons.map((siphon) => siphon.getId());
    for (let i = 0; i < ids.length; i += 1) {
      remove(ids[i], ctxOverride);
    }
    syncSlice(ctxOverride);
    return ids.length;
  }

  function loadMany(entries = [], optionsOrCtx = lastContext) {
    if (!Array.isArray(entries)) {
      throw new TypeError('loadMany requires an array of siphon entries.');
    }

    const useOptions =
      optionsOrCtx &&
      typeof optionsOrCtx === 'object' &&
      ('replace' in optionsOrCtx || 'ctx' in optionsOrCtx);
    const replace = useOptions ? Boolean(optionsOrCtx.replace) : false;
    const ctxOverride = useOptions ? (optionsOrCtx.ctx ?? lastContext) : optionsOrCtx;

    if (replace) {
      clear(ctxOverride);
    }

    const registered = [];
    for (let i = 0; i < entries.length; i += 1) {
      registered.push(register(entries[i], ctxOverride));
    }
    syncSlice(ctxOverride);
    return Object.freeze(registered);
  }

  function get(id) {
    return siphonsById.get(id) ?? null;
  }

  function has(id) {
    return siphonsById.has(id);
  }

  function list() {
    return Object.freeze(orderedSiphons.map((s) => s.getSnapshot()));
  }

  function setEnabled(id, enabled, ctxOverride = lastContext) {
    const siphon = siphonsById.get(id);
    if (!siphon) {
      return Object.freeze({ found: false, changed: false, reason: 'not-found' });
    }

    const previousState = siphon.getState();
    const result = siphon.setEnabled(enabled);
    const snap = siphon.getSnapshot();

    if (result.changed) {
      const events = resolveEvents(ctxOverride);
      if (!result.enabled && previousState === SIPHON_STATES.FLOWING) {
        events?.emit('waterFlow:stopped', {
          siphonId: id,
          sourceId: snap.sourceId,
          destinationId: snap.destinationId,
          transferredAmount: 0,
          flowRate: 0,
          reason: 'disabled'
        });
      }

      syncSlice(ctxOverride);
      events?.emit('siphon:enabledChanged', {
        siphonId: id,
        sourceId: snap.sourceId,
        destinationId: snap.destinationId,
        previousValue: result.previousEnabled,
        currentValue: result.enabled,
        state: snap.state
      });
    }

    return Object.freeze({
      found: true,
      changed: result.changed,
      enabled: result.enabled,
      state: snap.state
    });
  }

  function setBlocked(siphon, previousState, reason, events) {
    const id = siphon.getId();
    const sourceId = siphon.getSourceId();
    const destinationId = siphon.getDestinationId();

    if (previousState === SIPHON_STATES.FLOWING) {
      events?.emit('waterFlow:stopped', {
        siphonId: id,
        sourceId,
        destinationId,
        transferredAmount: 0,
        flowRate: 0,
        reason
      });
    }

    siphon.setFlowRuntime({
      state: SIPHON_STATES.BLOCKED,
      currentFlowRate: 0,
      lastTransferredAmount: 0,
      blockedReason: reason
    });

    if (previousState !== SIPHON_STATES.BLOCKED) {
      events?.emit('waterFlow:blocked', {
        siphonId: id,
        sourceId,
        destinationId,
        reason
      });
    }
  }

  function stepSiphon(siphon, dt, ctx) {
    const events = resolveEvents(ctx);
    const id = siphon.getId();
    const sourceId = siphon.getSourceId();
    const destinationId = siphon.getDestinationId();
    const previousState = siphon.getState();

    if (!siphon.isEnabled()) {
      siphon.setFlowRuntime({
        state: SIPHON_STATES.DISABLED,
        currentFlowRate: 0,
        lastTransferredAmount: 0,
        blockedReason: null
      });
      return;
    }

    const src = waterVessels.get(sourceId);
    const dst = waterVessels.get(destinationId);
    if (!src || !dst) {
      setBlocked(siphon, previousState, 'vessel-missing', events);
      return;
    }

    const srcLevel = src.getLevel();
    const dstLevel = dst.getLevel();
    const headDifference = srcLevel - dstLevel;

    if (headDifference <= minFlowThreshold) {
      if (previousState === SIPHON_STATES.FLOWING) {
        events?.emit('waterFlow:completed', {
          siphonId: id,
          sourceId,
          destinationId,
          transferredAmount: 0,
          flowRate: 0,
          reason: 'equalized'
        });
        events?.emit('waterFlow:stopped', {
          siphonId: id,
          sourceId,
          destinationId,
          transferredAmount: 0,
          flowRate: 0,
          reason: 'equalized'
        });
      }

      siphon.setFlowRuntime({
        state: SIPHON_STATES.IDLE,
        currentFlowRate: 0,
        lastTransferredAmount: 0,
        blockedReason: null
      });
      return;
    }

    if (!src.isEnabled() || !dst.isEnabled()) {
      setBlocked(siphon, previousState, 'vessel-disabled', events);
      return;
    }

    const availableSource = Math.max(0, srcLevel - src.getMinCapacity());
    const availableDest = Math.max(0, dst.getMaxCapacity() - dstLevel);

    if (availableSource <= epsilon || availableDest <= epsilon) {
      const reason = availableSource <= epsilon ? 'source-empty' : 'destination-full';
      setBlocked(siphon, previousState, reason, events);
      return;
    }

    const effectiveRate = Math.min(
      siphon.getFlowRate(),
      headDifference * siphon.getFlowCoefficient()
    );
    const desiredTransfer = effectiveRate * dt;
    const equilibriumLimit = headDifference * 0.5;
    const transfer = Math.min(desiredTransfer, availableSource, availableDest, equilibriumLimit);

    if (transfer <= epsilon) {
      siphon.setFlowRuntime({
        state: SIPHON_STATES.IDLE,
        currentFlowRate: 0,
        lastTransferredAmount: 0,
        blockedReason: null
      });
      return;
    }

    const srcResult = waterVessels.setLevel(sourceId, srcLevel - transfer, ctx);
    const actualLoss = srcLevel - srcResult.currentLevel;
    const dstResult = waterVessels.setLevel(destinationId, dstLevel + actualLoss, ctx);

    if (previousState !== SIPHON_STATES.FLOWING) {
      events?.emit('waterFlow:started', {
        siphonId: id,
        sourceId,
        destinationId,
        flowRate: effectiveRate,
        headDifference
      });
    }

    events?.emit('waterFlow:updated', {
      siphonId: id,
      sourceId,
      destinationId,
      transferredAmount: actualLoss,
      flowRate: effectiveRate,
      sourceLevel: srcResult.currentLevel,
      destinationLevel: dstResult.currentLevel
    });

    const remainingHead = srcResult.currentLevel - dstResult.currentLevel;
    const remainingSrc = Math.max(0, srcResult.currentLevel - src.getMinCapacity());
    const remainingDst = Math.max(0, dst.getMaxCapacity() - dstResult.currentLevel);

    if (remainingHead <= minFlowThreshold) {
      siphon.setFlowRuntime({
        state: SIPHON_STATES.IDLE,
        currentFlowRate: 0,
        lastTransferredAmount: actualLoss,
        blockedReason: null
      });
      events?.emit('waterFlow:completed', {
        siphonId: id,
        sourceId,
        destinationId,
        transferredAmount: actualLoss,
        flowRate: effectiveRate,
        reason: 'equalized'
      });
      events?.emit('waterFlow:stopped', {
        siphonId: id,
        sourceId,
        destinationId,
        transferredAmount: actualLoss,
        flowRate: 0,
        reason: 'equalized'
      });
      return;
    }

    if (remainingSrc <= epsilon || remainingDst <= epsilon) {
      const reason = remainingSrc <= epsilon ? 'source-empty' : 'destination-full';
      siphon.setFlowRuntime({
        state: SIPHON_STATES.BLOCKED,
        currentFlowRate: 0,
        lastTransferredAmount: actualLoss,
        blockedReason: reason
      });
      events?.emit('waterFlow:stopped', {
        siphonId: id,
        sourceId,
        destinationId,
        transferredAmount: actualLoss,
        flowRate: 0,
        reason
      });
      events?.emit('waterFlow:blocked', {
        siphonId: id,
        sourceId,
        destinationId,
        reason
      });
      return;
    }

    siphon.setFlowRuntime({
      state: SIPHON_STATES.FLOWING,
      currentFlowRate: effectiveRate,
      lastTransferredAmount: actualLoss,
      blockedReason: null
    });
  }

  for (const entry of siphons) {
    register(entry);
  }

  function init(ctx) {
    lastContext = ctx ?? null;
    syncSlice(ctx);
  }

  function update(dt, ctx) {
    lastContext = ctx ?? null;

    if (!ctx?.state?.isRunning?.() || typeof dt !== 'number' || !Number.isFinite(dt) || dt <= 0) {
      syncSlice(ctx);
      return;
    }

    for (let i = 0; i < orderedSiphons.length; i += 1) {
      stepSiphon(orderedSiphons[i], dt, ctx);
    }

    syncSlice(ctx);
  }

  function reset(ctxOverride = lastContext) {
    for (let i = 0; i < orderedSiphons.length; i += 1) {
      orderedSiphons[i].reset();
    }
    const snap = getSnapshot();
    syncSlice(ctxOverride);
    resolveEvents(ctxOverride)?.emit('siphon:reset', {
      count: snap.count,
      siphons: snap.siphons
    });
  }

  function destroy(ctxOverride = lastContext) {
    syncSlice(ctxOverride);
  }

  return Object.freeze({
    name: 'siphons',
    init,
    update,
    destroy,
    register,
    remove,
    clear,
    loadMany,
    get,
    has,
    list,
    setEnabled,
    reset,
    getSnapshot
  });
}
