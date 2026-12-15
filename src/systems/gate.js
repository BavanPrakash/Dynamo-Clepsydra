import { GATE_CONFIG } from '../core/config.js';
import { createGate } from '../entities/gate.js';

function isGateEntity(candidate) {
  return (
    candidate &&
    typeof candidate === 'object' &&
    typeof candidate.getId === 'function' &&
    typeof candidate.getSiphonIds === 'function' &&
    typeof candidate.isOpen === 'function' &&
    typeof candidate.setOpen === 'function' &&
    typeof candidate.isEnabled === 'function' &&
    typeof candidate.setEnabled === 'function' &&
    typeof candidate.getSnapshot === 'function' &&
    typeof candidate.reset === 'function'
  );
}

/**
 * Modular manual Gate Control System synchronizing physical sluice gates
 * with SiphonSystem enabled states, contextual keyboard interaction, and
 * Camera2D-mapped mouse controls.
 */
export function createGateSystem({
  siphons,
  interaction = null,
  camera = null,
  player = null,
  gates = [],
  config = GATE_CONFIG,
  events: fallbackEvents = null
} = {}) {
  if (
    !siphons ||
    typeof siphons.has !== 'function' ||
    typeof siphons.setEnabled !== 'function'
  ) {
    throw new TypeError('createGateSystem requires a valid siphons system.');
  }

  const requireProximityForClick =
    config.requireProximityForClick ?? GATE_CONFIG.requireProximityForClick;
  const restoreSiphonOnRemove =
    config.restoreSiphonOnRemove ?? GATE_CONFIG.restoreSiphonOnRemove;
  const cooldownSeconds = config.cooldownSeconds ?? GATE_CONFIG.cooldownSeconds;

  /** @type {Array<ReturnType<typeof createGate>>} */
  const orderedGates = [];
  /** @type {Map<string, ReturnType<typeof createGate>>} */
  const gatesById = new Map();
  /** @type {Map<string, string>} */
  const siphonOwners = new Map();

  let hoveredGateId = null;
  let cooldownRemaining = 0;
  let lastContext = null;
  let unbindBusListeners = null;

  function resolveEvents(ctxOverride) {
    return ctxOverride?.events ?? lastContext?.events ?? fallbackEvents;
  }

  function resolveState(ctxOverride) {
    return ctxOverride?.state ?? lastContext?.state ?? null;
  }

  function interactableIdFor(gateId) {
    return `gate:${gateId}`;
  }

  function promptForGate(gate) {
    return gate.isOpen() ? 'Close Gate' : 'Open Gate';
  }

  function syncInteractable(gate) {
    if (!interaction) {
      return;
    }
    const entity = interaction.get?.(interactableIdFor(gate.getId()));
    if (!entity) {
      return;
    }
    entity.setPrompt(promptForGate(gate));
    entity.setEnabled(gate.isEnabled());
  }

  function syncControlledSiphons(gate, ctxOverride = lastContext) {
    const siphonIds = gate.getSiphonIds();
    const shouldEnable = gate.isOpen();
    for (let i = 0; i < siphonIds.length; i += 1) {
      siphons.setEnabled(siphonIds[i], shouldEnable, ctxOverride);
    }
  }

  function getSnapshot() {
    const snapshots = [];
    const byId = {};
    let openCount = 0;

    for (let i = 0; i < orderedGates.length; i += 1) {
      const base = orderedGates[i].getSnapshot();
      const snap = Object.freeze({
        ...base,
        hovered: base.id === hoveredGateId
      });
      snapshots.push(snap);
      byId[snap.id] = snap;
      if (snap.open) {
        openCount += 1;
      }
    }

    return Object.freeze({
      count: snapshots.length,
      openCount,
      hoveredGateId,
      gates: Object.freeze(snapshots),
      byId: Object.freeze(byId)
    });
  }

  function syncSlice(ctxOverride = lastContext) {
    resolveState(ctxOverride)?.setSystemSlice?.('gates', getSnapshot());
  }

  function register(gateOrSpec, ctxOverride = lastContext) {
    if (!gateOrSpec || typeof gateOrSpec !== 'object') {
      throw new TypeError('register requires a gate instance or configuration object.');
    }

    const gate = isGateEntity(gateOrSpec) ? gateOrSpec : createGate(gateOrSpec);
    const id = gate.getId();

    if (gatesById.has(id)) {
      throw new Error(`Duplicate gate id: "${id}".`);
    }

    const controlled = gate.getSiphonIds();
    for (let i = 0; i < controlled.length; i += 1) {
      const sid = controlled[i];
      if (!siphons.has(sid)) {
        throw new Error(`Cannot register gate "${id}": missing siphon "${sid}".`);
      }
      if (siphonOwners.has(sid)) {
        throw new Error(
          `Siphon "${sid}" is already controlled by gate "${siphonOwners.get(sid)}".`
        );
      }
    }

    gatesById.set(id, gate);
    orderedGates.push(gate);
    for (let i = 0; i < controlled.length; i += 1) {
      siphonOwners.set(controlled[i], id);
    }

    syncControlledSiphons(gate, ctxOverride);

    if (interaction && !interaction.has?.(interactableIdFor(id))) {
      const pos = gate.getPosition();
      interaction.register({
        id: interactableIdFor(id),
        type: 'gate',
        x: pos.x,
        y: pos.y,
        range: gate.getRange(),
        priority: gate.getPriority(),
        enabled: gate.isEnabled(),
        name: gate.getName(),
        prompt: promptForGate(gate),
        onInteract: (ctx) => {
          const outcome = toggle(id, 'keyboard', ctx);
          return {
            success: !outcome.rejected,
            message: outcome.open ? 'Gate Opened' : 'Gate Closed',
            reason: outcome.reason ?? null
          };
        }
      });
    }

    const snap = gate.getSnapshot();
    syncSlice(ctxOverride);
    resolveEvents(ctxOverride)?.emit('gate:registered', {
      gateId: id,
      siphonIds: snap.siphonIds,
      open: snap.open,
      enabled: snap.enabled,
      gate: snap
    });

    return gate;
  }

  function remove(id, ctxOverride = lastContext) {
    const gate = gatesById.get(id);
    if (!gate) {
      return false;
    }

    const snap = gate.getSnapshot();
    gatesById.delete(id);
    const idx = orderedGates.indexOf(gate);
    if (idx !== -1) {
      orderedGates.splice(idx, 1);
    }

    for (let i = 0; i < snap.siphonIds.length; i += 1) {
      const sid = snap.siphonIds[i];
      siphonOwners.delete(sid);
      if (restoreSiphonOnRemove) {
        siphons.setEnabled(sid, true, ctxOverride);
      }
    }

    if (hoveredGateId === id) {
      hoveredGateId = null;
    }

    interaction?.remove?.(interactableIdFor(id));

    syncSlice(ctxOverride);
    resolveEvents(ctxOverride)?.emit('gate:removed', {
      gateId: id,
      siphonIds: snap.siphonIds,
      gate: snap
    });
    return true;
  }

  function clear(ctxOverride = lastContext) {
    cooldownRemaining = 0;
    hoveredGateId = null;
    const ids = orderedGates.map((gate) => gate.getId());
    for (let i = 0; i < ids.length; i += 1) {
      remove(ids[i], ctxOverride);
    }
    syncSlice(ctxOverride);
    return ids.length;
  }

  function loadMany(entries = [], optionsOrCtx = lastContext) {
    if (!Array.isArray(entries)) {
      throw new TypeError('loadMany requires an array of gate entries.');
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
    return gatesById.get(id) ?? null;
  }

  function has(id) {
    return gatesById.has(id);
  }

  function list() {
    return getSnapshot().gates;
  }

  function setOpen(id, nextOpen, source = 'api', ctxOverride = lastContext) {
    const gate = gatesById.get(id);
    if (!gate) {
      return Object.freeze({ found: false, changed: false, reason: 'not-found' });
    }

    const events = resolveEvents(ctxOverride);
    if (!gate.isEnabled()) {
      events?.emit('gate:rejected', {
        gateId: id,
        reason: 'disabled',
        source
      });
      return Object.freeze({
        found: true,
        changed: false,
        rejected: true,
        open: gate.isOpen(),
        reason: 'disabled'
      });
    }

    const result = gate.setOpen(nextOpen);
    if (result.changed) {
      syncControlledSiphons(gate, ctxOverride);
      syncInteractable(gate);
      syncSlice(ctxOverride);

      const payload = {
        gateId: id,
        siphonIds: gate.getSiphonIds(),
        previousOpen: result.previousOpen,
        open: result.open,
        source
      };
      events?.emit(result.open ? 'gate:opened' : 'gate:closed', payload);
      events?.emit('gate:stateChanged', payload);
    }

    return Object.freeze({
      found: true,
      changed: result.changed,
      previousOpen: result.previousOpen,
      open: result.open
    });
  }

  function open(id, source = 'api', ctxOverride = lastContext) {
    return setOpen(id, true, source, ctxOverride);
  }

  function close(id, source = 'api', ctxOverride = lastContext) {
    return setOpen(id, false, source, ctxOverride);
  }

  function toggle(id, source = 'api', ctxOverride = lastContext) {
    const gate = gatesById.get(id);
    if (!gate) {
      return Object.freeze({ found: false, changed: false, reason: 'not-found' });
    }
    return setOpen(id, !gate.isOpen(), source, ctxOverride);
  }

  function setEnabled(id, enabled, ctxOverride = lastContext) {
    const gate = gatesById.get(id);
    if (!gate) {
      return Object.freeze({ found: false, changed: false, reason: 'not-found' });
    }

    const result = gate.setEnabled(enabled);
    if (result.changed) {
      syncInteractable(gate);
      syncSlice(ctxOverride);
      resolveEvents(ctxOverride)?.emit('gate:enabledChanged', {
        gateId: id,
        previousEnabled: result.previousEnabled,
        enabled: result.enabled
      });
    }

    return Object.freeze({
      found: true,
      changed: result.changed,
      enabled: result.enabled
    });
  }

  function findGateAtWorldPoint(wx, wy) {
    for (let i = orderedGates.length - 1; i >= 0; i -= 1) {
      const gate = orderedGates[i];
      if (gate.containsPoint(wx, wy)) {
        return gate;
      }
    }
    return null;
  }

  function handleMouseInput(ctx) {
    const input = ctx?.input;
    if (!input || typeof input.getPointer !== 'function') {
      hoveredGateId = null;
      return;
    }

    const pointer = input.getPointer();
    if (!pointer.inside) {
      hoveredGateId = null;
      return;
    }

    const worldPoint = camera
      ? camera.screenToWorld(pointer.x, pointer.y)
      : { x: pointer.x, y: pointer.y };

    const hitGate = findGateAtWorldPoint(worldPoint.x, worldPoint.y);
    hoveredGateId = hitGate ? hitGate.getId() : null;

    if (!input.wasPointerPressed?.(0) || !hitGate) {
      return;
    }

    const id = hitGate.getId();
    const events = resolveEvents(ctx);

    if (!hitGate.isEnabled()) {
      events?.emit('gate:rejected', {
        gateId: id,
        reason: 'disabled',
        source: 'mouse'
      });
      return;
    }

    if (cooldownRemaining > 0) {
      events?.emit('gate:rejected', {
        gateId: id,
        reason: 'cooldown',
        source: 'mouse'
      });
      return;
    }

    if (requireProximityForClick && player && typeof player.getPosition === 'function') {
      const pPos = player.getPosition();
      const gPos = hitGate.getPosition();
      const distance = Math.hypot(gPos.x - pPos.x, gPos.y - pPos.y);
      if (distance > hitGate.getRange()) {
        events?.emit('gate:rejected', {
          gateId: id,
          reason: 'out-of-range',
          source: 'mouse'
        });
        return;
      }
    }

    const outcome = toggle(id, 'mouse', ctx);
    if (outcome.changed) {
      cooldownRemaining = cooldownSeconds;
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

    const offSiphonReset = events.on('siphon:reset', () => {
      for (let i = 0; i < orderedGates.length; i += 1) {
        syncControlledSiphons(orderedGates[i], lastContext);
      }
      syncSlice(lastContext);
    });

    unbindBusListeners = () => {
      offSiphonReset();
    };
  }

  for (const entry of gates) {
    register(entry);
  }

  function init(ctx) {
    lastContext = ctx ?? null;
    cooldownRemaining = 0;
    hoveredGateId = null;
    bindEventListeners(resolveEvents(ctx));
    for (let i = 0; i < orderedGates.length; i += 1) {
      syncControlledSiphons(orderedGates[i], ctx);
      syncInteractable(orderedGates[i]);
    }
    syncSlice(ctx);
  }

  function update(dt, ctx) {
    lastContext = ctx ?? null;

    if (!ctx?.state?.isRunning?.() || typeof dt !== 'number' || !Number.isFinite(dt) || dt <= 0) {
      syncSlice(ctx);
      return;
    }

    if (cooldownRemaining > 0) {
      cooldownRemaining = Math.max(0, cooldownRemaining - dt);
    }

    handleMouseInput(ctx);
    syncSlice(ctx);
  }

  function reset(ctxOverride = lastContext) {
    cooldownRemaining = 0;
    hoveredGateId = null;
    for (let i = 0; i < orderedGates.length; i += 1) {
      const gate = orderedGates[i];
      gate.reset();
      syncControlledSiphons(gate, ctxOverride);
      syncInteractable(gate);
    }

    const snap = getSnapshot();
    syncSlice(ctxOverride);
    resolveEvents(ctxOverride)?.emit('gate:reset', {
      count: snap.count,
      gates: snap.gates
    });
  }

  function destroy(ctxOverride = lastContext) {
    if (unbindBusListeners) {
      unbindBusListeners();
      unbindBusListeners = null;
    }
    hoveredGateId = null;
    cooldownRemaining = 0;
    syncSlice(ctxOverride);
  }

  return Object.freeze({
    name: 'gates',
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
    open,
    close,
    toggle,
    setOpen,
    setEnabled,
    reset,
    getSnapshot
  });
}
