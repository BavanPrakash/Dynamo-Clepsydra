import { GAME_CONFIG } from './config.js';

export const GAME_MODES = Object.freeze({
  BOOT: 'boot',
  READY: 'ready',
  MENU: 'menu',
  RUNNING: 'running',
  PAUSED: 'paused',
  COMPLETE: 'complete'
});

const VALID_MODE_SET = new Set(Object.values(GAME_MODES));

const VALID_TRANSITIONS = Object.freeze({
  [GAME_MODES.BOOT]: new Set([GAME_MODES.READY]),
  [GAME_MODES.READY]: new Set([GAME_MODES.RUNNING, GAME_MODES.PAUSED, GAME_MODES.MENU]),
  [GAME_MODES.MENU]: new Set([GAME_MODES.READY, GAME_MODES.RUNNING]),
  [GAME_MODES.RUNNING]: new Set([
    GAME_MODES.PAUSED,
    GAME_MODES.COMPLETE,
    GAME_MODES.READY,
    GAME_MODES.MENU
  ]),
  [GAME_MODES.PAUSED]: new Set([GAME_MODES.RUNNING, GAME_MODES.READY, GAME_MODES.MENU]),
  [GAME_MODES.COMPLETE]: new Set([GAME_MODES.READY, GAME_MODES.RUNNING, GAME_MODES.MENU])
});

function clonePlainObject(value) {
  if (Array.isArray(value)) {
    return value.map(clonePlainObject);
  }
  if (value && typeof value === 'object') {
    const copy = {};
    for (const [key, entry] of Object.entries(value)) {
      copy[key] = clonePlainObject(entry);
    }
    return copy;
  }
  return value;
}

/**
 * Creates the centralized game state store managing lifecycle mode,
 * simulation timing, level progression, and system state slices.
 */
export function createGameState(config = GAME_CONFIG, events = null) {
  const totalLevels = config.totalLevels ?? GAME_CONFIG.totalLevels;
  const initialMode = config.initialMode ?? GAME_MODES.BOOT;

  if (!VALID_MODE_SET.has(initialMode)) {
    throw new Error(`Invalid initial mode: "${initialMode}".`);
  }

  let mode = initialMode;
  const time = {
    elapsedSeconds: 0,
    tickCount: 0,
    lastDeltaSeconds: 0
  };
  const progression = {
    currentLevel: 1,
    unlockedLevel: 1,
    totalLevels,
    completedLevels: []
  };
  /** @type {Record<string, unknown>} */
  const systems = {};

  function getMode() {
    return mode;
  }

  function isRunning() {
    return mode === GAME_MODES.RUNNING;
  }

  function setMode(nextMode) {
    if (!VALID_MODE_SET.has(nextMode)) {
      throw new Error(`Unknown game mode: "${nextMode}".`);
    }
    if (nextMode === mode) {
      return false;
    }

    const allowed = VALID_TRANSITIONS[mode];
    if (!allowed || !allowed.has(nextMode)) {
      throw new Error(`Invalid mode transition: "${mode}" -> "${nextMode}".`);
    }

    const previousMode = mode;
    mode = nextMode;
    events?.emit('state:modeChanged', { previousMode, mode });
    return true;
  }

  function advanceTime(dt) {
    if (typeof dt !== 'number' || !Number.isFinite(dt) || dt < 0) {
      throw new RangeError(`Delta time must be a non-negative finite number, received ${dt}.`);
    }

    time.elapsedSeconds += dt;
    time.tickCount += 1;
    time.lastDeltaSeconds = dt;
  }

  function setCurrentLevel(levelNumber) {
    if (!Number.isInteger(levelNumber) || levelNumber < 1 || levelNumber > progression.unlockedLevel) {
      throw new RangeError(
        `Level ${levelNumber} cannot be selected (unlocked up to ${progression.unlockedLevel}).`
      );
    }

    const previousLevel = progression.currentLevel;
    progression.currentLevel = levelNumber;
    if (previousLevel !== levelNumber) {
      events?.emit('progression:levelSelected', { previousLevel, currentLevel: levelNumber });
    }
  }

  function unlockLevel(levelNumber) {
    if (!Number.isInteger(levelNumber) || levelNumber < 1) {
      throw new RangeError(`Level number must be a positive integer, received ${levelNumber}.`);
    }

    const clamped = Math.min(levelNumber, progression.totalLevels);
    if (clamped > progression.unlockedLevel) {
      progression.unlockedLevel = clamped;
      events?.emit('progression:levelUnlocked', { unlockedLevel: clamped });
    }
    return progression.unlockedLevel;
  }

  function markLevelCompleted(levelNumber) {
    if (!Number.isInteger(levelNumber) || levelNumber < 1 || levelNumber > progression.totalLevels) {
      throw new RangeError(`Invalid level number: ${levelNumber}.`);
    }

    if (!progression.completedLevels.includes(levelNumber)) {
      progression.completedLevels.push(levelNumber);
      progression.completedLevels.sort((a, b) => a - b);
    }

    if (levelNumber < progression.totalLevels) {
      unlockLevel(levelNumber + 1);
    }
    events?.emit('progression:levelCompleted', { level: levelNumber });
  }

  function setSystemSlice(name, value) {
    if (typeof name !== 'string' || name.length === 0) {
      throw new TypeError('System slice name must be a non-empty string.');
    }
    systems[name] = value;
  }

  function getSystemSlice(name) {
    return systems[name];
  }

  function getSnapshot() {
    return Object.freeze({
      mode,
      time: Object.freeze({ ...time }),
      progression: Object.freeze({
        ...progression,
        completedLevels: Object.freeze([...progression.completedLevels])
      }),
      systems: Object.freeze(clonePlainObject(systems))
    });
  }

  function reset({ resetProgression = false, targetMode } = {}) {
    time.elapsedSeconds = 0;
    time.tickCount = 0;
    time.lastDeltaSeconds = 0;

    if (resetProgression) {
      progression.currentLevel = 1;
      progression.unlockedLevel = 1;
      progression.completedLevels = [];
    }

    if (targetMode !== undefined) {
      setMode(targetMode);
    }
  }

  return Object.freeze({
    getMode,
    isRunning,
    setMode,
    advanceTime,
    setCurrentLevel,
    unlockLevel,
    markLevelCompleted,
    setSystemSlice,
    getSystemSlice,
    getSnapshot,
    reset
  });
}
