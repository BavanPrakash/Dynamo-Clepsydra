import test from 'node:test';
import assert from 'node:assert/strict';

import {
  GAME_CONFIG,
  GAME_MODES,
  createEventBus,
  createGame,
  createGameLoop,
  createGameState,
  createInputController
} from '../src/core/index.js';
import { CAMPAIGN_LEVELS, createLevelLoader } from '../src/levels/index.js';
import { DEFAULT_DEMO_PUZZLE, bootstrapGame } from '../src/main.js';

function createMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k)
  };
}

function createFakeDomEnv() {
  const noop = () => {};
  const fakeCtx = new Proxy(
    {
      globalAlpha: 1,
      globalCompositeOperation: 'source-over',
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      lineCap: 'butt',
      lineJoin: 'miter',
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
  const fakeDoc = {
    getElementById: (id) => (id === GAME_CONFIG.canvasId ? fakeCanvas : null),
    createElement: (tag) => {
      if (tag !== 'canvas') {
        return null;
      }
      return {
        width: 0,
        height: 0,
        getContext: (t) => (t === '2d' ? fakeCtx : null)
      };
    }
  };
  const fakeCanvas = {
    width: 960,
    height: 540,
    dataset: {},
    style: {},
    ownerDocument: fakeDoc,
    addEventListener: noop,
    removeEventListener: noop,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 960, height: 540 }),
    getContext: (type) => (type === '2d' ? fakeCtx : null)
  };
  const fakeWin = {
    devicePixelRatio: 1,
    addEventListener: noop,
    removeEventListener: noop,
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: noop
  };

  return { fakeDoc, fakeWin };
}

function withCountingRaf(fn) {
  const prevRaf = globalThis.requestAnimationFrame;
  const prevCancelRaf = globalThis.cancelAnimationFrame;
  let nextId = 1;
  const scheduled = new Map();
  let startRequests = 0;

  globalThis.requestAnimationFrame = (cb) => {
    startRequests += 1;
    const id = nextId++;
    scheduled.set(id, cb);
    return id;
  };
  globalThis.cancelAnimationFrame = (id) => {
    scheduled.delete(id);
  };

  try {
    return fn({
      getActiveCount: () => scheduled.size,
      getTotalRequests: () => startRequests,
      flushFrame: (timestampMs) => {
        const entries = [...scheduled.entries()];
        for (const [id, cb] of entries) {
          scheduled.delete(id);
          cb(timestampMs);
        }
      }
    });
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
}

test('GameState defines GAME_MODES.MENU and enforces valid/invalid menu mode transitions', () => {
  assert.equal(GAME_MODES.MENU, 'menu');

  const events = createEventBus();
  const modeLog = [];
  events.on('state:modeChanged', (e) => modeLog.push(`${e.previousMode}->${e.mode}`));

  const state = createGameState(GAME_CONFIG, events);
  assert.equal(state.getMode(), GAME_MODES.BOOT);

  // Invalid direct BOOT -> MENU
  assert.throws(() => state.setMode(GAME_MODES.MENU), /Invalid mode transition/);

  // BOOT -> READY -> MENU -> MENU (idempotent) -> RUNNING -> MENU -> PAUSED (from RUNNING) -> MENU
  assert.equal(state.setMode(GAME_MODES.READY), true);
  assert.equal(state.setMode(GAME_MODES.MENU), true);
  assert.equal(state.setMode(GAME_MODES.MENU), false); // No duplicate event

  // Invalid transitions out of MENU
  assert.throws(() => state.setMode(GAME_MODES.PAUSED), /Invalid mode transition/);
  assert.throws(() => state.setMode(GAME_MODES.COMPLETE), /Invalid mode transition/);
  assert.throws(() => state.setMode(GAME_MODES.BOOT), /Invalid mode transition/);

  // Valid transitions through RUNNING, PAUSED, COMPLETE, and READY
  assert.equal(state.setMode(GAME_MODES.RUNNING), true);
  assert.equal(state.setMode(GAME_MODES.MENU), true);
  assert.equal(state.setMode(GAME_MODES.READY), true);
  assert.equal(state.setMode(GAME_MODES.MENU), true);
  assert.equal(state.setMode(GAME_MODES.RUNNING), true);
  assert.equal(state.setMode(GAME_MODES.PAUSED), true);
  assert.equal(state.setMode(GAME_MODES.MENU), true);
  assert.equal(state.setMode(GAME_MODES.RUNNING), true);
  assert.equal(state.setMode(GAME_MODES.COMPLETE), true);
  assert.equal(state.setMode(GAME_MODES.MENU), true);

  assert.deepEqual(modeLog, [
    'boot->ready',
    'ready->menu',
    'menu->running',
    'running->menu',
    'menu->ready',
    'ready->menu',
    'menu->running',
    'running->paused',
    'paused->menu',
    'menu->running',
    'running->complete',
    'complete->menu'
  ]);
});

test('createGame keeps render loop active in MENU mode, freezes gameplay systems, executes onMenuInput safely, and blocks R/ESC/P shortcuts', () => {
  const events = createEventBus();
  const state = createGameState(GAME_CONFIG, events);
  const input = createInputController();
  let updateCalls = 0;
  let resetCalls = 0;
  let renderCalls = 0;
  const menuInputs = [];

  const scheduled = [];
  const scheduler = {
    requestFrame(cb) {
      scheduled.push(cb);
      return scheduled.length;
    },
    cancelFrame() {}
  };

  let terminalFlag = true;
  let triggerStartInCallback = false;
  const probeSystem = {
    name: 'probe',
    update() {
      updateCalls += 1;
    },
    reset() {
      resetCalls += 1;
    }
  };

  const game = createGame({
    events,
    state,
    input,
    systems: [probeSystem],
    renderer: {
      render() {
        renderCalls += 1;
      }
    },
    scheduler,
    isTerminalState: () => terminalFlag, // Verify terminal lock also cannot hijack MENU shortcuts
    onMenuInput: (ctx, actions) => {
      const pointer = ctx.input.getPointer();
      menuInputs.push({
        mode: ctx.state.getMode(),
        pressed: ctx.input.wasPointerPressed(0),
        x: pointer.x,
        y: pointer.y,
        keyPressed: ctx.input.wasActionPressed('chargeFlywheel')
      });
      if (triggerStartInCallback) {
        triggerStartInCallback = false;
        actions.start({ startLoop: true });
      }
    }
  });

  game.init();
  assert.equal(state.getMode(), GAME_MODES.READY);
  assert.equal(game.enterMenu({ startLoop: true }), true);
  assert.equal(state.getMode(), GAME_MODES.MENU);
  assert.equal(game.isLoopRunning(), true);
  assert.equal(scheduled.length, 1);

  const rendersBeforeTick = renderCalls;
  scheduled[0](1000);
  scheduled[1](1050); // Advances loop by 50ms (3 fixed steps)
  assert.ok(renderCalls > rendersBeforeTick);
  assert.equal(state.getSnapshot().time.tickCount, 0);
  assert.equal(state.getSnapshot().time.elapsedSeconds, 0);
  assert.equal(updateCalls, 0);

  // R, ESC, and P must not trigger pause or restart while in MENU mode
  input.handleKeyDown('KeyR', false);
  input.handleKeyDown('Escape', false);
  input.handleKeyDown('KeyP', false);
  game.step(GAME_CONFIG.fixedStepSeconds);
  assert.equal(state.getMode(), GAME_MODES.MENU);
  assert.equal(resetCalls, 0);
  assert.equal(updateCalls, 0);
  assert.equal(game.pause(), false);

  // Pointer + keyboard input reaches onMenuInput, clears edges cleanly, and never leaks into same-frame gameplay
  input.handlePointerDown(0, 320, 180, true);
  input.handleKeyDown('Space', false);
  triggerStartInCallback = true;
  game.step(GAME_CONFIG.fixedStepSeconds);

  const lastMenuInput = menuInputs.at(-1);
  assert.equal(lastMenuInput.pressed, true);
  assert.equal(lastMenuInput.x, 320);
  assert.equal(lastMenuInput.y, 180);
  assert.equal(lastMenuInput.keyPressed, true);
  // Mode transitioned to RUNNING, but same-frame gameplay updates did NOT execute and edges were consumed
  assert.equal(state.getMode(), GAME_MODES.RUNNING);
  assert.equal(updateCalls, 0);
  assert.equal(state.getSnapshot().time.tickCount, 0);
  assert.equal(input.wasPointerPressed(0), false);
  assert.equal(input.wasActionPressed('chargeFlywheel'), false);

  // Next step in RUNNING executes simulation normally once non-terminal
  terminalFlag = false;
  game.step(GAME_CONFIG.fixedStepSeconds);
  assert.equal(updateCalls, 1);
  assert.equal(state.getSnapshot().time.tickCount, 1);

  game.destroy();
});

test('bootstrapGame supports opt-in startInMenu: true while preserving default demo and custom-level startup', () => {
  withCountingRaf((raf) => {
    const { fakeDoc, fakeWin } = createFakeDomEnv();

    // 1. Default startInMenu omitted/false preserves legacy RUNNING boot & demo chamber
    const defaultBoot = bootstrapGame({ doc: fakeDoc, win: fakeWin });
    assert.equal(defaultBoot.state.getMode(), GAME_MODES.RUNNING);
    assert.equal(defaultBoot.game.isLoopRunning(), true);
    assert.equal(defaultBoot.puzzle.getSnapshot().id, DEFAULT_DEMO_PUZZLE.id);
    assert.equal(raf.getActiveCount(), 1);
    defaultBoot.destroy();
    assert.equal(raf.getActiveCount(), 0);

    // 2. startInMenu: true with CAMPAIGN_LEVELS & saved storage hydrates progression without starting gameplay
    const savedRaw = JSON.stringify({
      version: 1,
      unlockedLevel: 3,
      completedLevels: [1, 2]
    });
    const storage = createMemoryStorage({
      'dynamo-clepsydra:progression': savedRaw
    });

    const menuInputs = [];
    const menuBoot = bootstrapGame({
      doc: fakeDoc,
      win: fakeWin,
      levels: CAMPAIGN_LEVELS,
      progressionOptions: { storage },
      startInMenu: true,
      onMenuInput: () => menuInputs.push('tick')
    });

    assert.equal(menuBoot.game.isInitialized(), true);
    assert.equal(menuBoot.state.getMode(), GAME_MODES.MENU);
    assert.equal(menuBoot.game.isLoopRunning(), true);
    assert.equal(raf.getActiveCount(), 1);
    assert.deepEqual(menuBoot.progression.getSnapshot().completedLevels, [1, 2]);
    assert.equal(menuBoot.progression.getSnapshot().unlockedLevel, 3);
    assert.equal(storage.getItem('dynamo-clepsydra:progression'), savedRaw);

    const startSpawn = { ...menuBoot.player.getPosition() };
    menuBoot.input.handleKeyDown('KeyD', false);
    menuBoot.input.handleKeyDown('Space', false);
    menuBoot.game.step(1 / 60);
    menuBoot.game.step(1 / 60);
    assert.equal(menuInputs.length, 2);
    assert.equal(menuBoot.state.getSnapshot().time.tickCount, 0);
    assert.deepEqual(menuBoot.player.getPosition(), startSpawn);
    assert.equal(menuBoot.flywheel.getEnergy(), 0);

    // 3. Attempting locked level from MENU fails cleanly and keeps MENU mode & progression untouched
    assert.throws(() => menuBoot.loadLevel(4), RangeError);
    assert.equal(menuBoot.state.getMode(), GAME_MODES.MENU);
    assert.equal(menuBoot.game.isLoopRunning(), true);

    // 4. Loading an unlocked level from MENU transitions cleanly to RUNNING without duplicate loops or listeners
    const listenerCountsBefore = {
      puzzleCompleted: menuBoot.events.listenerCount('puzzle:completed'),
      siphonReset: menuBoot.events.listenerCount('siphon:reset')
    };

    const loaded2 = menuBoot.loadLevel(2);
    assert.equal(loaded2.number, 2);
    assert.equal(menuBoot.state.getMode(), GAME_MODES.RUNNING);
    assert.equal(menuBoot.game.isLoopRunning(), true);
    assert.equal(raf.getActiveCount(), 1);
    assert.equal(menuBoot.progression.getSnapshot().currentLevel, 2);

    // Simulation now advances normally
    menuBoot.game.step(1 / 60);
    assert.equal(menuBoot.state.getSnapshot().time.tickCount, 1);

    // 5. Repeated MENU <-> RUNNING cycles never leak loops or EventBus listeners
    for (let cycle = 0; cycle < 3; cycle += 1) {
      menuBoot.game.enterMenu({ startLoop: true });
      assert.equal(menuBoot.state.getMode(), GAME_MODES.MENU);
      assert.equal(raf.getActiveCount(), 1);

      menuBoot.loadLevel(cycle % 2 === 0 ? 1 : 3);
      assert.equal(menuBoot.state.getMode(), GAME_MODES.RUNNING);
      assert.equal(raf.getActiveCount(), 1);
    }

    assert.equal(menuBoot.events.listenerCount('puzzle:completed'), listenerCountsBefore.puzzleCompleted);
    assert.equal(menuBoot.events.listenerCount('siphon:reset'), listenerCountsBefore.siphonReset);
    assert.deepEqual(menuBoot.progression.getSnapshot().completedLevels, [1, 2]);
    assert.equal(menuBoot.progression.getSnapshot().unlockedLevel, 3);

    menuBoot.destroy();
    assert.equal(raf.getActiveCount(), 0);
  });
});

test('levelLoader rollback restores MENU mode for both game-managed and standalone-state failure cases', () => {
  withCountingRaf((raf) => {
    const events = createEventBus();
    const state = createGameState(GAME_CONFIG, events);
    const input = createInputController();
    const game = createGame({ events, state, input });

    const brokenWaterVessels = {
      clear() {},
      loadMany(entries) {
        if (entries.some((v) => v.id === 'boom-vessel')) {
          throw new Error('Injected vessel failure');
        }
      },
      reset() {}
    };

    const level1 = CAMPAIGN_LEVELS[0];
    const brokenLevel2 = {
      ...CAMPAIGN_LEVELS[1],
      vessels: Object.freeze([
        Object.freeze({
          id: 'boom-vessel',
          x: 200,
          y: 200,
          currentLevel: 50,
          targetLevel: 50
        })
      ]),
      siphons: Object.freeze([]),
      gates: Object.freeze([]),
      puzzle: null
    };

    const loader = createLevelLoader({
      levels: [level1, brokenLevel2],
      game,
      state,
      events,
      waterVessels: brokenWaterVessels
    });

    loader.loadLevel(1, { enforceProgression: false, start: false, startLoop: false });
    game.init();
    game.enterMenu({ startLoop: true });
    assert.equal(state.getMode(), GAME_MODES.MENU);
    assert.equal(game.isLoopRunning(), true);
    assert.equal(raf.getActiveCount(), 1);

    state.unlockLevel(2);
    const failedPayloads = [];
    events.on('level:loadFailed', (payload) => failedPayloads.push(payload));

    assert.throws(() => loader.loadLevel(2), /Injected vessel failure/);
    assert.equal(state.getMode(), GAME_MODES.MENU);
    assert.equal(game.isLoopRunning(), true);
    assert.equal(raf.getActiveCount(), 1);
    assert.equal(loader.getCurrentLevel().number, 1);
    assert.equal(failedPayloads.length, 1);
    assert.equal(failedPayloads[0].rolledBack, true);

    game.destroy();
    assert.equal(raf.getActiveCount(), 0);
  });

  // Standalone state (no game controller injected) also rolls back to MENU cleanly
  const events = createEventBus();
  const state = createGameState(GAME_CONFIG, events);
  state.setMode(GAME_MODES.READY);
  state.setMode(GAME_MODES.MENU);
  state.unlockLevel(2);

  let failLoad = false;
  const standaloneLoader = createLevelLoader({
    levels: [CAMPAIGN_LEVELS[0], CAMPAIGN_LEVELS[1]],
    state,
    events,
    waterVessels: {
      clear() {},
      loadMany() {
        if (failLoad) {
          throw new Error('Standalone vessel failure');
        }
      },
      reset() {}
    }
  });

  standaloneLoader.loadLevel(1, { enforceProgression: false, start: false });
  assert.equal(state.getMode(), GAME_MODES.MENU);

  failLoad = true;
  assert.throws(() => standaloneLoader.loadLevel(2), /Standalone vessel failure/);
  assert.equal(state.getMode(), GAME_MODES.MENU);
  assert.equal(standaloneLoader.getCurrentLevel().number, 1);
});
