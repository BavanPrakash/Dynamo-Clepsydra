import { GAME_CONFIG } from './config.js';

export const PROGRESSION_STORAGE_VERSION = 1;
export const DEFAULT_PROGRESSION_STORAGE_KEY = 'dynamo-clepsydra:progression';

function resolveDefaultStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function isStorageInterface(candidate) {
  return Boolean(
    candidate &&
      typeof candidate.getItem === 'function' &&
      typeof candidate.setItem === 'function' &&
      typeof candidate.removeItem === 'function'
  );
}

function assertValidTotalLevels(totalLevels) {
  if (!Number.isInteger(totalLevels) || totalLevels < 1) {
    throw new RangeError(`totalLevels must be a positive integer, received ${totalLevels}.`);
  }
}

function createDefaultProgressionData() {
  return Object.freeze({
    version: PROGRESSION_STORAGE_VERSION,
    unlockedLevel: 1,
    completedLevels: Object.freeze([])
  });
}

function normalizeSequentialProgression(candidate, totalLevels, { strict = true } = {}) {
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
    if (strict) {
      throw new TypeError('Progression payload must be a plain object.');
    }
    return createDefaultProgressionData();
  }

  if (candidate.version !== undefined && candidate.version !== PROGRESSION_STORAGE_VERSION) {
    if (strict) {
      throw new RangeError(`Unsupported progression version: ${candidate.version}.`);
    }
    return createDefaultProgressionData();
  }

  if (!Array.isArray(candidate.completedLevels)) {
    if (strict) {
      throw new TypeError('Progression completedLevels must be an array.');
    }
    return createDefaultProgressionData();
  }

  if (!Number.isInteger(candidate.unlockedLevel)) {
    if (strict) {
      throw new TypeError('Progression unlockedLevel must be an integer.');
    }
    return createDefaultProgressionData();
  }

  if (candidate.unlockedLevel < 1 || candidate.unlockedLevel > totalLevels) {
    if (strict) {
      throw new RangeError(
        `Progression unlockedLevel (${candidate.unlockedLevel}) must be within [1, ${totalLevels}].`
      );
    }
    return createDefaultProgressionData();
  }

  const uniqueCompleted = new Set();
  for (let i = 0; i < candidate.completedLevels.length; i += 1) {
    const level = candidate.completedLevels[i];
    if (!Number.isInteger(level) || level < 1 || level > totalLevels) {
      if (strict) {
        throw new RangeError(
          `Invalid completed level number (${level}); must be an integer within [1, ${totalLevels}].`
        );
      }
      return createDefaultProgressionData();
    }
    uniqueCompleted.add(level);
  }

  const sortedCompleted = [...uniqueCompleted].sort((a, b) => a - b);

  // Enforce sequential completion prefix [1, 2, ..., k] with no skipped levels.
  for (let i = 0; i < sortedCompleted.length; i += 1) {
    if (sortedCompleted[i] !== i + 1) {
      if (strict) {
        throw new RangeError('Completed levels must form a sequential prefix starting at 1.');
      }
      return createDefaultProgressionData();
    }
  }

  const expectedUnlocked = Math.min(totalLevels, sortedCompleted.length + 1);
  if (candidate.unlockedLevel !== expectedUnlocked) {
    if (strict) {
      throw new RangeError(
        `Unlocked level (${candidate.unlockedLevel}) must match sequential expectation (${expectedUnlocked}).`
      );
    }
    return createDefaultProgressionData();
  }

  return Object.freeze({
    version: PROGRESSION_STORAGE_VERSION,
    unlockedLevel: expectedUnlocked,
    completedLevels: Object.freeze(sortedCompleted)
  });
}

/**
 * Injectable persistence adapter storing only versioned sequential campaign
 * unlock and completion state while recovering safely from unavailable or corrupt data.
 */
export function createProgressionStorage({
  storage: injectedStorage,
  key = DEFAULT_PROGRESSION_STORAGE_KEY,
  totalLevels = GAME_CONFIG.totalLevels
} = {}) {
  assertValidTotalLevels(totalLevels);
  if (typeof key !== 'string' || key.trim().length === 0) {
    throw new TypeError('Progression storage key must be a non-empty string.');
  }

  const storageBackend = injectedStorage === undefined ? resolveDefaultStorage() : injectedStorage;
  const available = isStorageInterface(storageBackend);

  function load() {
    if (!available) {
      return createDefaultProgressionData();
    }

    let raw = null;
    try {
      raw = storageBackend.getItem(key);
    } catch {
      return createDefaultProgressionData();
    }

    if (typeof raw !== 'string' || raw.trim().length === 0) {
      return createDefaultProgressionData();
    }

    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return createDefaultProgressionData();
    }

    if (!parsed || typeof parsed !== 'object' || parsed.version !== PROGRESSION_STORAGE_VERSION) {
      return createDefaultProgressionData();
    }

    return normalizeSequentialProgression(parsed, totalLevels, { strict: false });
  }

  function save(progressionData) {
    const normalized = normalizeSequentialProgression(
      {
        version: PROGRESSION_STORAGE_VERSION,
        unlockedLevel: progressionData?.unlockedLevel,
        completedLevels: progressionData?.completedLevels
      },
      totalLevels,
      { strict: true }
    );

    if (!available) {
      return false;
    }

    try {
      storageBackend.setItem(key, JSON.stringify(normalized));
      return true;
    } catch {
      return false;
    }
  }

  function clear() {
    if (!available) {
      return false;
    }
    try {
      storageBackend.removeItem(key);
      return true;
    } catch {
      return false;
    }
  }

  return Object.freeze({
    key,
    version: PROGRESSION_STORAGE_VERSION,
    totalLevels,
    isAvailable: () => available,
    load,
    save,
    clear,
    getDefaultData: createDefaultProgressionData
  });
}
