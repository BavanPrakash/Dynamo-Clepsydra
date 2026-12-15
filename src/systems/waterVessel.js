import { createWaterVessel } from '../entities/waterVessel.js';

function isWaterVesselEntity(candidate) {
  return (
    candidate &&
    typeof candidate === 'object' &&
    typeof candidate.getId === 'function' &&
    typeof candidate.getSnapshot === 'function' &&
    typeof candidate.setLevel === 'function' &&
    typeof candidate.setTargetLevel === 'function' &&
    typeof candidate.setEnabled === 'function' &&
    typeof candidate.reset === 'function'
  );
}

/**
 * Modular Water Vessel System managing multiple independent vessels,
 * capacity/level updates, synchronization transitions, EventBus events, and state snapshots.
 */
export function createWaterVesselSystem({ vessels = [], events: fallbackEvents = null } = {}) {
  /** @type {Array<ReturnType<typeof createWaterVessel>>} */
  const orderedVessels = [];
  /** @type {Map<string, ReturnType<typeof createWaterVessel>>} */
  const vesselsById = new Map();

  let lastContext = null;

  function resolveEvents(ctxOverride) {
    return ctxOverride?.events ?? lastContext?.events ?? fallbackEvents;
  }

  function resolveState(ctxOverride) {
    return ctxOverride?.state ?? lastContext?.state ?? null;
  }

  function getSnapshot() {
    const vesselSnapshots = [];
    const byId = {};
    let synchronizedCount = 0;

    for (let i = 0; i < orderedVessels.length; i += 1) {
      const snap = orderedVessels[i].getSnapshot();
      vesselSnapshots.push(snap);
      byId[snap.id] = snap;
      if (snap.synchronized) {
        synchronizedCount += 1;
      }
    }

    return Object.freeze({
      count: vesselSnapshots.length,
      synchronizedCount,
      vessels: Object.freeze(vesselSnapshots),
      byId: Object.freeze(byId)
    });
  }

  function syncSlice(ctxOverride = lastContext) {
    resolveState(ctxOverride)?.setSystemSlice?.('waterVessels', getSnapshot());
  }

  function emitSyncTransition(events, id, previousSynchronized, synchronized, snap) {
    if (!previousSynchronized && synchronized) {
      events?.emit('vessel:synchronized', {
        vesselId: id,
        previousValue: previousSynchronized,
        currentValue: true,
        targetLevel: snap.targetLevel,
        fillPercentage: snap.fillPercentage,
        synchronized: true
      });
    } else if (previousSynchronized && !synchronized) {
      events?.emit('vessel:unsynchronized', {
        vesselId: id,
        previousValue: previousSynchronized,
        currentValue: false,
        targetLevel: snap.targetLevel,
        fillPercentage: snap.fillPercentage,
        synchronized: false
      });
    }
  }

  function register(vesselOrSpec, ctxOverride = lastContext) {
    if (!vesselOrSpec || typeof vesselOrSpec !== 'object') {
      throw new TypeError('register requires a water vessel instance or configuration object.');
    }

    const vessel = isWaterVesselEntity(vesselOrSpec)
      ? vesselOrSpec
      : createWaterVessel(vesselOrSpec);
    const id = vessel.getId();

    if (vesselsById.has(id)) {
      throw new Error(`Duplicate water vessel id: "${id}".`);
    }

    vesselsById.set(id, vessel);
    orderedVessels.push(vessel);

    const snap = vessel.getSnapshot();
    syncSlice(ctxOverride);
    resolveEvents(ctxOverride)?.emit('vessel:registered', {
      vesselId: id,
      previousValue: null,
      currentValue: snap.currentLevel,
      targetLevel: snap.targetLevel,
      fillPercentage: snap.fillPercentage,
      synchronized: snap.synchronized,
      vessel: snap
    });

    return vessel;
  }

  function remove(id, ctxOverride = lastContext) {
    const vessel = vesselsById.get(id);
    if (!vessel) {
      return false;
    }

    const snap = vessel.getSnapshot();
    vesselsById.delete(id);
    const idx = orderedVessels.indexOf(vessel);
    if (idx !== -1) {
      orderedVessels.splice(idx, 1);
    }

    syncSlice(ctxOverride);
    resolveEvents(ctxOverride)?.emit('vessel:removed', {
      vesselId: id,
      previousValue: snap.currentLevel,
      currentValue: null,
      targetLevel: snap.targetLevel,
      fillPercentage: snap.fillPercentage,
      synchronized: snap.synchronized,
      vessel: snap
    });
    return true;
  }

  function clear(ctxOverride = lastContext) {
    const ids = orderedVessels.map((vessel) => vessel.getId());
    for (let i = 0; i < ids.length; i += 1) {
      remove(ids[i], ctxOverride);
    }
    syncSlice(ctxOverride);
    return ids.length;
  }

  function loadMany(entries = [], optionsOrCtx = lastContext) {
    if (!Array.isArray(entries)) {
      throw new TypeError('loadMany requires an array of water vessel entries.');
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
    return vesselsById.get(id) ?? null;
  }

  function has(id) {
    return vesselsById.has(id);
  }

  function list() {
    return Object.freeze(orderedVessels.map((vessel) => vessel.getSnapshot()));
  }

  function setLevel(id, value, ctxOverride = lastContext) {
    const vessel = vesselsById.get(id);
    if (!vessel) {
      return Object.freeze({ found: false, changed: false, reason: 'not-found' });
    }

    const result = vessel.setLevel(value);
    const snap = vessel.getSnapshot();

    if (result.changed) {
      const events = resolveEvents(ctxOverride);
      syncSlice(ctxOverride);
      events?.emit('vessel:levelChanged', {
        vesselId: id,
        previousValue: result.previousLevel,
        currentValue: result.currentLevel,
        targetLevel: snap.targetLevel,
        fillPercentage: snap.fillPercentage,
        synchronized: snap.synchronized
      });
      emitSyncTransition(
        events,
        id,
        result.previousSynchronized,
        result.synchronized,
        snap
      );
    }

    return Object.freeze({
      found: true,
      changed: result.changed,
      previousLevel: result.previousLevel,
      currentLevel: result.currentLevel,
      fillPercentage: snap.fillPercentage,
      synchronized: snap.synchronized
    });
  }

  function setTargetLevel(id, value, ctxOverride = lastContext) {
    const vessel = vesselsById.get(id);
    if (!vessel) {
      return Object.freeze({ found: false, changed: false, reason: 'not-found' });
    }

    const result = vessel.setTargetLevel(value);
    const snap = vessel.getSnapshot();

    if (result.changed) {
      const events = resolveEvents(ctxOverride);
      syncSlice(ctxOverride);
      events?.emit('vessel:targetChanged', {
        vesselId: id,
        previousValue: result.previousTargetLevel,
        currentValue: result.targetLevel,
        targetLevel: result.targetLevel,
        fillPercentage: snap.fillPercentage,
        synchronized: snap.synchronized
      });
      emitSyncTransition(
        events,
        id,
        result.previousSynchronized,
        result.synchronized,
        snap
      );
    }

    return Object.freeze({
      found: true,
      changed: result.changed,
      previousTargetLevel: result.previousTargetLevel,
      targetLevel: result.targetLevel,
      fillPercentage: snap.fillPercentage,
      synchronized: snap.synchronized
    });
  }

  function setEnabled(id, enabled, ctxOverride = lastContext) {
    const vessel = vesselsById.get(id);
    if (!vessel) {
      return Object.freeze({ found: false, changed: false, reason: 'not-found' });
    }

    const result = vessel.setEnabled(enabled);
    const snap = vessel.getSnapshot();

    if (result.changed) {
      syncSlice(ctxOverride);
      resolveEvents(ctxOverride)?.emit('vessel:enabledChanged', {
        vesselId: id,
        previousValue: result.previousEnabled,
        currentValue: result.enabled,
        targetLevel: snap.targetLevel,
        fillPercentage: snap.fillPercentage,
        synchronized: snap.synchronized
      });
    }

    return Object.freeze({
      found: true,
      changed: result.changed,
      enabled: result.enabled
    });
  }

  function reset(ctxOverride = lastContext) {
    for (let i = 0; i < orderedVessels.length; i += 1) {
      orderedVessels[i].reset();
    }

    const snapshot = getSnapshot();
    syncSlice(ctxOverride);
    resolveEvents(ctxOverride)?.emit('vessel:reset', {
      count: snapshot.count,
      vessels: snapshot.vessels
    });
  }

  for (const entry of vessels) {
    register(entry);
  }

  function init(ctx) {
    lastContext = ctx ?? null;
    syncSlice(ctx);
  }

  function update(_dt, ctx) {
    lastContext = ctx ?? null;
    syncSlice(ctx);
  }

  function destroy(ctxOverride = lastContext) {
    syncSlice(ctxOverride);
  }

  return Object.freeze({
    name: 'waterVessels',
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
    setLevel,
    setTargetLevel,
    setEnabled,
    reset,
    getSnapshot
  });
}
