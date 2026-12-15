import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_PROGRESSION_STORAGE_KEY,
  GAME_CONFIG,
  createEventBus,
  createGame,
  createGameState,
  createInputController,
  createProgressionStorage
} from '../src/core/index.js';
import { createProgressionSystem } from '../src/systems/index.js';
import { bootstrapGame } from '../src/main.js';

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
    }
  };
}

test('progression initializes cleanly at Level 1 of 5 and rejects locked or invalid level selection', () => {
  const events = createEventBus();
  const state = createGameState(GAME_CONFIG, events);
  const storage = createProgressionStorage({ storage: createMemoryStorage() });
  const progression = createProgressionSystem({ state, events, storage });

  progression.init({ state, events });

  const snap = progression.getSnapshot();
  assert.equal(snap.currentLevel, 1);
  assert.equal(snap.unlockedLevel, 1);
  assert.equal(snap.totalLevels, 5);
  assert.deepEqual(snap.completedLevels, []);
  assert.equal(progression.isCampaignCompleted(), false);
  assert.equal(progression.canSelectLevel(1), true);
  assert.equal(progression.canSelectLevel(2), false);

  assert.throws(() => progression.selectLevel(2), /locked/i);
  assert.throws(() => progression.selectLevel(0), RangeError);
  assert.throws(() => progression.selectLevel(6), RangeError);
  assert.throws(() => progression.selectLevel(1.5), TypeError);
  assert.throws(() => progression.selectLevel('2'), TypeError);

  progression.destroy();
});

test('levels unlock sequentially 1 through 5, persist across reloads, and trigger campaign completion once', () => {
  const backend = createMemoryStorage();
  const events = createEventBus();
  const state = createGameState(GAME_CONFIG, events);
  const storage = createProgressionStorage({ storage: backend });
  const progression = createProgressionSystem({ state, events, storage });

  const campaignEvents = [];
  events.on('progression:campaignCompleted', (p) => campaignEvents.push(p));

  progression.init({ state, events });

  // Complete Level 1 via puzzle:completed -> unlocks Level 2, does not complete campaign
  events.emit('puzzle:completed', { puzzleId: 'level-1' });
  let snap = progression.getSnapshot();
  assert.equal(snap.unlockedLevel, 2);
  assert.deepEqual(snap.completedLevels, [1]);
  assert.equal(progression.isCampaignCompleted(), false);

  // Duplicate puzzle:completed on Level 1 ignores redundant completion
  events.emit('puzzle:completed', { puzzleId: 'level-1' });
  assert.deepEqual(progression.getSnapshot().completedLevels, [1]);

  // Selecting Level 2 updates currentLevel without completing it
  progression.selectLevel(2);
  assert.equal(progression.getSnapshot().currentLevel, 2);
  assert.equal(progression.isLevelCompleted(2), false);
  assert.throws(() => progression.selectLevel(3), /locked/i);

  // Sequentially complete Levels 2, 3, 4
  events.emit('puzzle:completed', { puzzleId: 'level-2' });
  assert.equal(progression.getSnapshot().unlockedLevel, 3);
  progression.selectLevel(3);
  events.emit('puzzle:completed', { puzzleId: 'level-3' });
  assert.equal(progression.getSnapshot().unlockedLevel, 4);
  progression.selectLevel(4);
  events.emit('puzzle:completed', { puzzleId: 'level-4' });
  assert.equal(progression.getSnapshot().unlockedLevel, 5);
  assert.equal(progression.isCampaignCompleted(), false);
  assert.equal(campaignEvents.length, 0);

  // Complete Level 5 -> campaign completed & event emits once
  progression.selectLevel(5);
  events.emit('puzzle:completed', { puzzleId: 'level-5' });
  snap = progression.getSnapshot();
  assert.equal(snap.unlockedLevel, 5);
  assert.deepEqual(snap.completedLevels, [1, 2, 3, 4, 5]);
  assert.equal(progression.isCampaignCompleted(), true);
  assert.equal(campaignEvents.length, 1);

  // Duplicate Level 5 completion must NOT re-emit progression:campaignCompleted
  events.emit('puzzle:completed', { puzzleId: 'level-5' });
  assert.equal(campaignEvents.length, 1);
  progression.destroy();

  // Reload in a brand-new GameState + ProgressionSystem restores persisted progress
  const reloadEvents = createEventBus();
  const reloadState = createGameState(GAME_CONFIG, reloadEvents);
  const reloadStorage = createProgressionStorage({ storage: backend });
  const reloadedProgression = createProgressionSystem({
    state: reloadState,
    events: reloadEvents,
    storage: reloadStorage
  });
  reloadedProgression.init({ state: reloadState, events: reloadEvents });

  const reloadedSnap = reloadedProgression.getSnapshot();
  assert.equal(reloadedSnap.unlockedLevel, 5);
  assert.deepEqual(reloadedSnap.completedLevels, [1, 2, 3, 4, 5]);
  assert.equal(reloadedProgression.isCampaignCompleted(), true);
  reloadedProgression.destroy();
});

test('explicit resetProgression wipes progress and save data while ordinary game.restart() preserves progression', () => {
  const backend = createMemoryStorage();
  const events = createEventBus();
  const input = createInputController(GAME_CONFIG.inputBindings);
  const state = createGameState(GAME_CONFIG, events);
  const storage = createProgressionStorage({ storage: backend });
  const progression = createProgressionSystem({ state, events, storage });

  let chamberRestartCalls = 0;
  const game = createGame({
    config: GAME_CONFIG,
    state,
    input,
    events,
    systems: [progression],
    onRestart: () => {
      chamberRestartCalls += 1;
      progression.reset({ state, events });
    }
  });

  game.init();
  game.start({ startLoop: false });

  events.emit('puzzle:completed', { puzzleId: 'level-1' });
  progression.selectLevel(2);
  assert.equal(progression.getSnapshot().unlockedLevel, 2);
  assert.deepEqual(progression.getSnapshot().completedLevels, [1]);

  // Ordinary chamber restart keeps progression & persisted save intact
  game.restart();
  assert.equal(chamberRestartCalls, 1);
  assert.equal(progression.getSnapshot().currentLevel, 2);
  assert.equal(progression.getSnapshot().unlockedLevel, 2);
  assert.deepEqual(progression.getSnapshot().completedLevels, [1]);
  assert.ok(backend.getItem(DEFAULT_PROGRESSION_STORAGE_KEY));

  // Explicit resetProgression clears stored save, unlocks, completions, and campaign state
  const resetEvents = [];
  events.on('progression:reset', (p) => resetEvents.push(p));

  progression.selectLevel(1);
  events.emit('puzzle:completed', { puzzleId: 'level-1' }); // already done
  const resetSnap = progression.resetProgression();

  assert.equal(resetSnap.currentLevel, 1);
  assert.equal(resetSnap.unlockedLevel, 1);
  assert.deepEqual(resetSnap.completedLevels, []);
  assert.equal(resetSnap.campaignCompleted, false);
  assert.equal(backend.getItem(DEFAULT_PROGRESSION_STORAGE_KEY), null);
  assert.equal(resetEvents.length, 1);

  assert.equal(events.listenerCount('puzzle:completed'), 1);
  game.destroy();
  assert.equal(events.listenerCount('puzzle:completed'), 0);
});

test('progression continues working in-session when storage throws or is unavailable and integrates in bootstrapGame', () => {
  const events = createEventBus();
  const state = createGameState(GAME_CONFIG, events);
  const throwingStorage = createProgressionStorage({
    storage: {
      getItem() {
        throw new Error('Read blocked');
      },
      setItem() {
        throw new Error('Write blocked');
      },
      removeItem() {
        throw new Error('Remove blocked');
      }
    }
  });

  const progression = createProgressionSystem({ state, events, storage: throwingStorage });
  progression.init({ state, events });

  events.emit('puzzle:completed', {});
  assert.equal(progression.getSnapshot().unlockedLevel, 2);
  assert.deepEqual(progression.getSnapshot().completedLevels, [1]);
  progression.destroy();

  // Verify bootstrapGame integration + clean cleanup
  const noop = () => {};
  const fakeCtx = new Proxy(
    {
      globalAlpha: 1,
      globalCompositeOperation: 'source-over',
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      font: '',
      textAlign: 'left',
      textBaseline: 'alphabetic',
      measureText: () => ({ width: 0 }),
      createRadialGradient: () => ({ addColorStop: noop }),
      createLinearGradient: () => ({ addColorStop: noop })
    },
    {
      get(target, prop) {
        return prop in target ? target[prop] : noop;
      }
    }
  );
  const fakeCanvas = {
    width: 960,
    height: 540,
    dataset: {},
    style: {},
    addEventListener: noop,
    removeEventListener: noop,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 960, height: 540 }),
    getContext: (type) => (type === '2d' ? fakeCtx : null)
  };
  const fakeDoc = {
    getElementById: (id) => (id === GAME_CONFIG.canvasId ? fakeCanvas : null)
  };
  const fakeWin = {
    devicePixelRatio: 1,
    addEventListener: noop,
    removeEventListener: noop
  };

  const prevRaf = globalThis.requestAnimationFrame;
  const prevCancelRaf = globalThis.cancelAnimationFrame;
  globalThis.requestAnimationFrame = () => 1;
  globalThis.cancelAnimationFrame = noop;

  try {
    const backend = createMemoryStorage();
    const instance = bootstrapGame({
      doc: fakeDoc,
      win: fakeWin,
      progressionOptions: { storage: backend }
    });
    assert.ok(instance.progression);
    assert.ok(instance.progressionStorage);
    assert.equal(instance.state.getSnapshot().progression.unlockedLevel, 1);

    instance.events.emit('puzzle:completed', {});
    assert.equal(instance.progression.getSnapshot().unlockedLevel, 2);
    assert.equal(instance.state.getSnapshot().progression.unlockedLevel, 2);
    instance.restart();
    assert.equal(instance.progression.getSnapshot().unlockedLevel, 2);

    instance.destroy();
    assert.equal(instance.events.listenerCount('puzzle:completed'), 0);
  } finally {
    if (prevRaf === undefined) {
      delete globalThis.requestAnimationFrame;
    } else {
      globalThis.requestAnimationFrame = prevRaf;
    }
    if (prevCancelRaf === undefined) {
      delete globalThis.cancelAnimationFrame;
    } else {
      globalThis.cancelAnimationFrame = prevCancelRaf;
    }
  }
});
