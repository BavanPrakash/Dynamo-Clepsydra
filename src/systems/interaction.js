import { INTERACTION_CONFIG } from '../core/config.js';
import { createInteractable } from '../entities/interactable.js';

function isInteractableEntity(candidate) {
  return (
    candidate &&
    typeof candidate === 'object' &&
    typeof candidate.getId === 'function' &&
    typeof candidate.getSnapshot === 'function'
  );
}

/**
 * Contextual object interaction system managing interactable registration,
 * range/priority target selection, fresh-press E controls, feedback state, and events.
 */
export function createInteractionSystem({
  player,
  interactables = [],
  config = INTERACTION_CONFIG,
  distanceEpsilon = 1e-6
} = {}) {
  if (!player || typeof player.getPosition !== 'function') {
    throw new TypeError('createInteractionSystem requires a valid player entity.');
  }

  const cooldownSeconds = config.cooldownSeconds ?? INTERACTION_CONFIG.cooldownSeconds;
  const feedbackDuration = config.feedbackDurationSeconds ?? INTERACTION_CONFIG.feedbackDurationSeconds;

  /** @type {Array<ReturnType<typeof createInteractable>>} */
  const orderedItems = [];
  /** @type {Map<string, ReturnType<typeof createInteractable>>} */
  const itemsById = new Map();

  let activeTarget = null;
  let activeDistance = null;
  let cooldownRemaining = 0;
  let isInteracting = false;
  let lastContext = null;

  let feedback = {
    status: 'idle',
    reason: null,
    targetId: null,
    x: 0,
    y: 0,
    message: '',
    timer: 0,
    duration: feedbackDuration
  };

  function register(itemOrSpec) {
    const entity = isInteractableEntity(itemOrSpec)
      ? itemOrSpec
      : createInteractable(itemOrSpec);
    const id = entity.getId();

    if (itemsById.has(id)) {
      throw new Error(`Duplicate interactable id: "${id}".`);
    }

    itemsById.set(id, entity);
    orderedItems.push(entity);
    return entity;
  }

  function remove(id) {
    const existing = itemsById.get(id);
    if (!existing) {
      return false;
    }

    itemsById.delete(id);
    const idx = orderedItems.indexOf(existing);
    if (idx !== -1) {
      orderedItems.splice(idx, 1);
    }

    if (activeTarget?.getId() === id) {
      const previousId = id;
      activeTarget = null;
      activeDistance = null;
      lastContext?.events?.emit('interaction:targetChanged', {
        previousTargetId: previousId,
        target: null
      });
    }
    return true;
  }

  function clear(ctxOverride = lastContext) {
    if (ctxOverride) {
      lastContext = ctxOverride;
    }
    const ids = orderedItems.map((item) => item.getId());
    for (let i = 0; i < ids.length; i += 1) {
      remove(ids[i]);
    }
    activeTarget = null;
    activeDistance = null;
    cooldownRemaining = 0;
    isInteracting = false;
    feedback = {
      status: 'idle',
      reason: null,
      targetId: null,
      x: 0,
      y: 0,
      message: '',
      timer: 0,
      duration: feedbackDuration
    };
    syncSlice(lastContext);
    return ids.length;
  }

  function loadMany(entries = [], optionsOrCtx = lastContext) {
    if (!Array.isArray(entries)) {
      throw new TypeError('loadMany requires an array of interactable entries.');
    }

    const useOptions =
      optionsOrCtx &&
      typeof optionsOrCtx === 'object' &&
      ('replace' in optionsOrCtx || 'ctx' in optionsOrCtx);
    const replace = useOptions ? Boolean(optionsOrCtx.replace) : false;
    const ctxOverride = useOptions ? (optionsOrCtx.ctx ?? lastContext) : optionsOrCtx;

    if (ctxOverride) {
      lastContext = ctxOverride;
    }
    if (replace) {
      clear(lastContext);
    }

    const registered = [];
    for (let i = 0; i < entries.length; i += 1) {
      registered.push(register(entries[i]));
    }
    selectActiveTarget(lastContext);
    syncSlice(lastContext);
    return Object.freeze(registered);
  }

  function get(id) {
    return itemsById.get(id) ?? null;
  }

  function has(id) {
    return itemsById.has(id);
  }

  function list() {
    return orderedItems.map((item) => item.getSnapshot(lastContext));
  }

  function setEnabled(id, enabled) {
    const item = itemsById.get(id);
    if (!item) {
      throw new Error(`Unknown interactable id: "${id}".`);
    }
    item.setEnabled(enabled);
  }

  function setAvailable(id, available) {
    const item = itemsById.get(id);
    if (!item) {
      throw new Error(`Unknown interactable id: "${id}".`);
    }
    item.setAvailable(available);
  }

  for (const entry of interactables) {
    register(entry);
  }

  function selectActiveTarget(ctx) {
    const playerPos = player.getPosition();
    let bestItem = null;
    let bestDistance = Infinity;
    let bestPriority = -Infinity;

    for (let i = 0; i < orderedItems.length; i += 1) {
      const item = orderedItems[i];
      if (!item.isEnabled() || !item.isAvailable(ctx)) {
        continue;
      }

      const pos = item.getPosition();
      const distance = Math.hypot(pos.x - playerPos.x, pos.y - playerPos.y);
      if (distance > item.getRange()) {
        continue;
      }

      const priority = item.getPriority();
      const distDiff = distance - bestDistance;

      if (bestItem === null) {
        bestItem = item;
        bestDistance = distance;
        bestPriority = priority;
      } else if (Math.abs(distDiff) <= distanceEpsilon) {
        if (priority > bestPriority) {
          bestItem = item;
          bestDistance = distance;
          bestPriority = priority;
        }
      } else if (distance < bestDistance) {
        bestItem = item;
        bestDistance = distance;
        bestPriority = priority;
      }
    }

    const previousId = activeTarget?.getId() ?? null;
    const nextId = bestItem?.getId() ?? null;

    activeTarget = bestItem;
    activeDistance = bestItem ? bestDistance : null;

    if (previousId !== nextId) {
      ctx?.events?.emit('interaction:targetChanged', {
        previousTargetId: previousId,
        target: bestItem ? bestItem.getSnapshot(ctx) : null
      });
    }

    return activeTarget;
  }

  function setFeedback(status, targetSnapshot, message, reason = null) {
    feedback = {
      status,
      reason,
      targetId: targetSnapshot?.id ?? null,
      x: targetSnapshot?.x ?? 0,
      y: targetSnapshot?.y ?? 0,
      message,
      timer: feedbackDuration,
      duration: feedbackDuration
    };
  }

  function executeInteraction(targetItem, ctx) {
    if (!ctx?.state?.isRunning?.() || !targetItem) {
      return { accepted: false, reason: 'inactive' };
    }

    const targetSnapshot = targetItem.getSnapshot(ctx);

    if (isInteracting) {
      ctx.events?.emit('interaction:rejected', {
        target: targetSnapshot,
        reason: 'in-progress'
      });
      return { accepted: false, reason: 'in-progress' };
    }

    if (!targetItem.isEnabled() || !targetItem.isAvailable(ctx)) {
      setFeedback('rejected', targetSnapshot, 'Unavailable', 'unavailable');
      ctx.events?.emit('interaction:rejected', {
        target: targetSnapshot,
        reason: 'unavailable'
      });
      return { accepted: false, reason: 'unavailable' };
    }

    if (cooldownRemaining > 0) {
      setFeedback('rejected', targetSnapshot, 'Cooling Down', 'cooldown');
      ctx.events?.emit('interaction:rejected', {
        target: targetSnapshot,
        reason: 'cooldown'
      });
      return { accepted: false, reason: 'cooldown' };
    }

    isInteracting = true;
    try {
      ctx.events?.emit('interaction:started', { target: targetSnapshot });
      const result = targetItem.invoke(ctx);
      cooldownRemaining = cooldownSeconds;

      const isRejected =
        result === false ||
        result?.success === false ||
        result?.accepted === false ||
        result?.rejected === true;

      if (isRejected) {
        const reason = result?.reason ?? 'unavailable';
        const message = result?.message ?? 'Unavailable';
        setFeedback('rejected', targetSnapshot, message, reason);
        ctx.events?.emit('interaction:rejected', {
          target: targetSnapshot,
          reason,
          result
        });
        return { accepted: false, reason, result };
      }

      const message = result?.message ?? 'Inspected';
      setFeedback('succeeded', targetSnapshot, message, null);

      const customEvent = targetItem.getEventName();
      if (customEvent) {
        ctx.events?.emit(customEvent, { target: targetSnapshot, result });
      }
      ctx.events?.emit('interaction:completed', { target: targetSnapshot, result });
      return { accepted: true, result };
    } finally {
      isInteracting = false;
    }
  }

  function getSliceSnapshot(ctx) {
    return Object.freeze({
      activeTarget: activeTarget ? activeTarget.getSnapshot(ctx) : null,
      activeDistance,
      cooldownRemaining,
      feedback: Object.freeze({ ...feedback }),
      registeredCount: orderedItems.length,
      items: Object.freeze(orderedItems.map((item) => item.getSnapshot(ctx)))
    });
  }

  function syncSlice(ctx) {
    ctx?.state?.setSystemSlice?.('interaction', getSliceSnapshot(ctx));
  }

  function init(ctx) {
    lastContext = ctx ?? null;
    cooldownRemaining = 0;
    selectActiveTarget(ctx);
    syncSlice(ctx);
  }

  function update(dt, ctx) {
    lastContext = ctx ?? null;

    if (!ctx?.state?.isRunning?.() || typeof dt !== 'number' || dt <= 0) {
      syncSlice(ctx);
      return;
    }

    if (cooldownRemaining > 0) {
      cooldownRemaining = Math.max(0, cooldownRemaining - dt);
    }

    if (feedback.timer > 0) {
      feedback.timer = Math.max(0, feedback.timer - dt);
      if (feedback.timer === 0) {
        feedback.status = 'idle';
        feedback.reason = null;
        feedback.message = '';
      }
    }

    selectActiveTarget(ctx);

    if (ctx.input?.wasActionPressed?.('interact') && activeTarget) {
      executeInteraction(activeTarget, ctx);
    }

    syncSlice(ctx);
  }

  function interactWith(id, ctx = lastContext) {
    const item = itemsById.get(id);
    if (!item) {
      return { accepted: false, reason: 'not-found' };
    }
    const outcome = executeInteraction(item, ctx);
    syncSlice(ctx);
    return outcome;
  }

  function reset(ctxOverride = lastContext) {
    lastContext = ctxOverride ?? lastContext;
    cooldownRemaining = 0;
    isInteracting = false;
    feedback = {
      status: 'idle',
      reason: null,
      targetId: null,
      x: 0,
      y: 0,
      message: '',
      timer: 0,
      duration: feedbackDuration
    };
    activeTarget = null;
    activeDistance = null;
    selectActiveTarget(lastContext);
    syncSlice(lastContext);
  }

  function destroy(ctx) {
    activeTarget = null;
    activeDistance = null;
    cooldownRemaining = 0;
    isInteracting = false;
    feedback = {
      status: 'idle',
      reason: null,
      targetId: null,
      x: 0,
      y: 0,
      message: '',
      timer: 0,
      duration: feedbackDuration
    };
    syncSlice(ctx ?? lastContext);
  }

  return Object.freeze({
    name: 'interaction',
    init,
    update,
    reset,
    destroy,
    register,
    remove,
    clear,
    loadMany,
    get,
    has,
    list,
    setEnabled,
    setAvailable,
    interactWith,
    getActiveTarget: () => (activeTarget ? activeTarget.getSnapshot(lastContext) : null),
    getState: () => getSliceSnapshot(lastContext)
  });
}
