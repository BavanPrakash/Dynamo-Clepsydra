import { GAME_CONFIG } from '../core/config.js';
import { createGameState } from '../core/state.js';

/**
 * Campaign Progression System coordinating sequential 5-level unlocking,
 * level selection validation, persistence synchronization, and campaign completion
 * cleanly on top of GameState without owning duplicate progression state.
 */
export function createProgressionSystem({
  state: providedState = null,
  events: fallbackEvents = null,
  storage = null,
  totalLevels: configuredTotalLevels = GAME_CONFIG.totalLevels
} = {}) {
  if (!Number.isInteger(configuredTotalLevels) || configuredTotalLevels < 1) {
    throw new RangeError(
      `totalLevels must be a positive integer, received ${configuredTotalLevels}.`
    );
  }

  let fallbackState = null;
  let hydratedStateRef = null;
  let campaignCompleted = false;
  let campaignCompletedEmitted = false;
  let lastSavedResult = null;
  let lastContext = null;
  let unbindBusListeners = null;
  let destroyed = false;

  function resolveState(ctxOverride = lastContext) {
    if (providedState) {
      return providedState;
    }
    if (ctxOverride?.state) {
      return ctxOverride.state;
    }
    if (!fallbackState) {
      fallbackState = createGameState(
        { ...GAME_CONFIG, totalLevels: configuredTotalLevels },
        resolveEvents(ctxOverride)
      );
    }
    return fallbackState;
  }

  function resolveEvents(ctxOverride = lastContext) {
    return ctxOverride?.events ?? lastContext?.events ?? fallbackEvents;
  }

  function hydrateStateIfNeeded(targetState) {
    if (!targetState || hydratedStateRef === targetState) {
      return;
    }
    hydratedStateRef = targetState;

    const loaded = storage?.load?.();
    if (!loaded || !Array.isArray(loaded.completedLevels)) {
      return;
    }

    const existing = targetState.getSnapshot().progression;
    const total = existing.totalLevels;
    for (let i = 0; i < loaded.completedLevels.length; i += 1) {
      const lvl = loaded.completedLevels[i];
      if (Number.isInteger(lvl) && lvl >= 1 && lvl <= total) {
        if (!targetState.getSnapshot().progression.completedLevels.includes(lvl)) {
          targetState.markLevelCompleted(lvl);
        }
      }
    }

    const hydratedProg = targetState.getSnapshot().progression;
    campaignCompleted = hydratedProg.completedLevels.length >= hydratedProg.totalLevels;
    campaignCompletedEmitted = campaignCompleted;
  }

  function getSnapshot(targetState = resolveState()) {
    hydrateStateIfNeeded(targetState);
    const prog = targetState.getSnapshot().progression;
    return Object.freeze({
      currentLevel: prog.currentLevel,
      unlockedLevel: prog.unlockedLevel,
      totalLevels: prog.totalLevels,
      completedLevels: prog.completedLevels,
      campaignCompleted,
      storageAvailable: Boolean(storage?.isAvailable?.()),
      lastSaved: lastSavedResult
    });
  }

  function syncSlice(ctxOverride = lastContext) {
    const targetState = resolveState(ctxOverride);
    targetState?.setSystemSlice?.('progression', getSnapshot(targetState));
  }

  function isLevelUnlocked(levelNumber) {
    const snap = getSnapshot();
    return Number.isInteger(levelNumber) && levelNumber >= 1 && levelNumber <= snap.unlockedLevel;
  }

  function isLevelCompleted(levelNumber) {
    const snap = getSnapshot();
    return Number.isInteger(levelNumber) && snap.completedLevels.includes(levelNumber);
  }

  function canSelectLevel(levelNumber) {
    const snap = getSnapshot();
    return (
      Number.isInteger(levelNumber) &&
      levelNumber >= 1 &&
      levelNumber <= snap.totalLevels &&
      levelNumber <= snap.unlockedLevel
    );
  }

  function selectLevel(levelNumber, ctxOverride = lastContext) {
    const targetState = resolveState(ctxOverride);
    hydrateStateIfNeeded(targetState);
    const before = targetState.getSnapshot().progression;

    if (!Number.isInteger(levelNumber)) {
      throw new TypeError(`Level number must be an integer, received ${levelNumber}.`);
    }
    if (levelNumber < 1 || levelNumber > before.totalLevels) {
      throw new RangeError(
        `Level ${levelNumber} is outside valid bounds [1, ${before.totalLevels}].`
      );
    }
    if (levelNumber > before.unlockedLevel) {
      throw new RangeError(
        `Level ${levelNumber} is locked (unlocked up to ${before.unlockedLevel}).`
      );
    }

    const previousLevel = before.currentLevel;
    targetState.setCurrentLevel(levelNumber);
    syncSlice(ctxOverride);

    if (previousLevel !== levelNumber) {
      resolveEvents(ctxOverride)?.emit('progression:levelChanged', {
        previousLevel,
        currentLevel: levelNumber
      });
    }

    return getSnapshot(targetState);
  }

  function completeCurrentLevel(ctxOverride = lastContext) {
    if (destroyed) {
      return Object.freeze({ completed: false, reason: 'destroyed' });
    }

    const targetState = resolveState(ctxOverride);
    hydrateStateIfNeeded(targetState);

    const before = targetState.getSnapshot().progression;
    const level = before.currentLevel;

    if (before.completedLevels.includes(level)) {
      syncSlice(ctxOverride);
      return Object.freeze({
        completed: false,
        duplicate: true,
        level,
        unlockedLevel: before.unlockedLevel,
        campaignCompleted
      });
    }

    targetState.markLevelCompleted(level);

    const after = targetState.getSnapshot().progression;
    campaignCompleted = after.completedLevels.length >= after.totalLevels;

    if (storage && typeof storage.save === 'function') {
      lastSavedResult = Boolean(
        storage.save({
          unlockedLevel: after.unlockedLevel,
          completedLevels: [...after.completedLevels]
        })
      );
    }

    syncSlice(ctxOverride);

    const events = resolveEvents(ctxOverride);
    if (campaignCompleted && !campaignCompletedEmitted) {
      campaignCompletedEmitted = true;
      events?.emit('progression:campaignCompleted', {
        totalLevels: after.totalLevels,
        completedLevels: after.completedLevels
      });
    }

    return Object.freeze({
      completed: true,
      duplicate: false,
      level,
      unlockedLevel: after.unlockedLevel,
      campaignCompleted
    });
  }

  function resetProgression(ctxOverride = lastContext) {
    const targetState = resolveState(ctxOverride);
    if (storage && typeof storage.clear === 'function') {
      storage.clear();
    }
    lastSavedResult = null;
    campaignCompleted = false;
    campaignCompletedEmitted = false;
    targetState.reset({ resetProgression: true });
    hydratedStateRef = targetState;
    syncSlice(ctxOverride);

    const snap = getSnapshot(targetState);
    resolveEvents(ctxOverride)?.emit('progression:reset', { snapshot: snap });
    return snap;
  }

  function bindEventListeners(events) {
    if (unbindBusListeners) {
      unbindBusListeners();
      unbindBusListeners = null;
    }
    if (!events || typeof events.on !== 'function') {
      return;
    }

    const offPuzzleCompleted = events.on('puzzle:completed', () => {
      if (destroyed) {
        return;
      }
      completeCurrentLevel(lastContext);
    });

    unbindBusListeners = () => {
      offPuzzleCompleted();
    };
  }

  if (providedState) {
    hydrateStateIfNeeded(providedState);
  }

  function init(ctx) {
    lastContext = ctx ?? null;
    destroyed = false;
    const targetState = resolveState(ctx);
    hydrateStateIfNeeded(targetState);
    bindEventListeners(resolveEvents(ctx));
    syncSlice(ctx);
  }

  function update(_dt, ctx) {
    lastContext = ctx ?? null;
    syncSlice(ctx);
  }

  /**
   * Ordinary chamber restarts preserve campaign progression; use resetProgression()
   * explicitly to wipe unlocked levels and saved progress.
   */
  function reset(ctxOverride = lastContext) {
    lastContext = ctxOverride ?? lastContext;
    syncSlice(ctxOverride);
  }

  function destroy(ctxOverride = lastContext) {
    destroyed = true;
    if (unbindBusListeners) {
      unbindBusListeners();
      unbindBusListeners = null;
    }
    syncSlice(ctxOverride);
  }

  return Object.freeze({
    name: 'progression',
    init,
    update,
    reset,
    destroy,
    selectLevel,
    canSelectLevel,
    isLevelUnlocked,
    isLevelCompleted,
    completeCurrentLevel,
    resetProgression,
    isCampaignCompleted: () => {
      hydrateStateIfNeeded(resolveState());
      return campaignCompleted;
    },
    getSnapshot: () => getSnapshot()
  });
}
