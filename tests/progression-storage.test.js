import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_PROGRESSION_STORAGE_KEY,
  PROGRESSION_STORAGE_VERSION,
  createProgressionStorage
} from '../src/core/index.js';

function createMemoryStorage(initial = {}) {
  const store = new Map(Object.entries(initial));
  return {
    getItem(k) {
      return store.has(k) ? store.get(k) : null;
    },
    setItem(k, v) {
      store.set(k, String(v));
    },
    removeItem(k) {
      store.delete(k);
    },
    dump() {
      return Object.fromEntries(store.entries());
    }
  };
}

test('createProgressionStorage initializes with expected defaults and persists only campaign progression', () => {
  const backend = createMemoryStorage();
  const storage = createProgressionStorage({ storage: backend });

  assert.equal(storage.key, DEFAULT_PROGRESSION_STORAGE_KEY);
  assert.equal(storage.version, PROGRESSION_STORAGE_VERSION);
  assert.equal(storage.totalLevels, 5);
  assert.equal(storage.isAvailable(), true);

  const initial = storage.load();
  assert.deepEqual(initial, {
    version: PROGRESSION_STORAGE_VERSION,
    unlockedLevel: 1,
    completedLevels: []
  });

  const saved = storage.save({ unlockedLevel: 3, completedLevels: [2, 1, 1] });
  assert.equal(saved, true);

  const rawParsed = JSON.parse(backend.getItem(DEFAULT_PROGRESSION_STORAGE_KEY));
  assert.deepEqual(rawParsed, {
    version: 1,
    unlockedLevel: 3,
    completedLevels: [1, 2]
  });

  const reloaded = storage.load();
  assert.deepEqual(reloaded, {
    version: 1,
    unlockedLevel: 3,
    completedLevels: [1, 2]
  });

  assert.equal(storage.clear(), true);
  assert.deepEqual(storage.load(), {
    version: 1,
    unlockedLevel: 1,
    completedLevels: []
  });
});

test('createProgressionStorage recovers safely from malformed JSON, invalid schemas, versions, and corrupt unlocks', () => {
  const safeDefault = {
    version: PROGRESSION_STORAGE_VERSION,
    unlockedLevel: 1,
    completedLevels: []
  };

  // Unavailable storage backend
  const unavailable = createProgressionStorage({ storage: null });
  assert.equal(unavailable.isAvailable(), false);
  assert.deepEqual(unavailable.load(), safeDefault);
  assert.equal(unavailable.save({ unlockedLevel: 1, completedLevels: [] }), false);
  assert.equal(unavailable.clear(), false);

  const corruptInputs = [
    '{not-valid-json',
    'null',
    '[]',
    '"string"',
    JSON.stringify({ version: 99, unlockedLevel: 3, completedLevels: [1, 2] }),
    JSON.stringify({ version: 1, unlockedLevel: 'two', completedLevels: [] }),
    JSON.stringify({ version: 1, unlockedLevel: 2, completedLevels: 'bad' }),
    JSON.stringify({ version: 1, unlockedLevel: 5, completedLevels: [] }), // arbitrary unlock
    JSON.stringify({ version: 1, unlockedLevel: 3, completedLevels: [1, 3] }), // non-sequential skip
    JSON.stringify({ version: 1, unlockedLevel: 2, completedLevels: [1, 99] }), // invalid level number
    JSON.stringify({ version: 1, unlockedLevel: 0, completedLevels: [] })
  ];

  for (const payload of corruptInputs) {
    const backend = createMemoryStorage({ [DEFAULT_PROGRESSION_STORAGE_KEY]: payload });
    const storage = createProgressionStorage({ storage: backend });
    assert.deepEqual(storage.load(), safeDefault);
  }
});

test('createProgressionStorage deduplicates valid completed levels, rejects invalid programmatic saves, and survives storage exceptions', () => {
  const dedupBackend = createMemoryStorage({
    [DEFAULT_PROGRESSION_STORAGE_KEY]: JSON.stringify({
      version: 1,
      unlockedLevel: 3,
      completedLevels: [2, 1, 2, 1]
    })
  });
  const dedupStorage = createProgressionStorage({ storage: dedupBackend });
  assert.deepEqual(dedupStorage.load().completedLevels, [1, 2]);
  assert.equal(dedupStorage.load().unlockedLevel, 3);

  // Reject invalid level numbers or non-sequential saves
  assert.throws(
    () => dedupStorage.save({ unlockedLevel: 6, completedLevels: [1, 2, 3, 4, 5] }),
    RangeError
  );
  assert.throws(
    () => dedupStorage.save({ unlockedLevel: 1, completedLevels: [0] }),
    RangeError
  );
  assert.throws(
    () => dedupStorage.save({ unlockedLevel: 4, completedLevels: [1] }),
    RangeError
  );

  // Storage throwing getItem / setItem / removeItem exceptions recovers gracefully
  const throwingBackend = {
    getItem() {
      throw new Error('SecurityError');
    },
    setItem() {
      throw new Error('QuotaExceededError');
    },
    removeItem() {
      throw new Error('AccessDenied');
    }
  };
  const resilient = createProgressionStorage({ storage: throwingBackend });
  assert.equal(resilient.isAvailable(), true);
  assert.deepEqual(resilient.load(), {
    version: 1,
    unlockedLevel: 1,
    completedLevels: []
  });
  assert.equal(resilient.save({ unlockedLevel: 2, completedLevels: [1] }), false);
  assert.equal(resilient.clear(), false);
});
