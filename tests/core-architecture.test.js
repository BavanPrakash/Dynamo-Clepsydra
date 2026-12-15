import test from 'node:test';
import assert from 'node:assert/strict';

import {
  GAME_CONFIG,
  GAME_MODES,
  createEventBus,
  createGame,
  createGameLoop,
  createGameState,
  createInputController,
  normalizeCanvasPoint
} from '../src/core/index.js';
import { bootstrapGame } from '../src/main.js';

test('EventBus supports on, once, off, emit, and safe unsubscribe during dispatch', () => {
  const bus = createEventBus();
  const received = [];

  let unsubFirst;
  unsubFirst = bus.on('ping', (payload) => {
    received.push(`first:${payload}`);
    unsubFirst();
  });
  bus.on('ping', (payload) => received.push(`second:${payload}`));
  bus.once('ping', (payload) => received.push(`once:${payload}`));

  assert.equal(bus.listenerCount('ping'), 3);
  const firstCount = bus.emit('ping', 1);
  assert.equal(firstCount, 3);
  assert.deepEqual(received, ['first:1', 'second:1', 'once:1']);

  assert.equal(bus.listenerCount('ping'), 1);
  bus.emit('ping', 2);
  assert.deepEqual(received, ['first:1', 'second:1', 'once:1', 'second:2']);

  bus.clear();
  assert.equal(bus.listenerCount('ping'), 0);
});

test('GameState enforces valid mode transitions, tracks time, and bounds progression', () => {
  const events = createEventBus();
  const modeLog = [];
  events.on('state:modeChanged', (e) => modeLog.push(`${e.previousMode}->${e.mode}`));

  const state = createGameState(GAME_CONFIG, events);
  assert.equal(state.getMode(), GAME_MODES.BOOT);

  assert.throws(() => state.setMode(GAME_MODES.RUNNING), /Invalid mode transition/);

  assert.equal(state.setMode(GAME_MODES.READY), true);
  assert.equal(state.setMode(GAME_MODES.READY), false);
  assert.equal(state.setMode(GAME_MODES.RUNNING), true);
  assert.equal(state.setMode(GAME_MODES.PAUSED), true);
  assert.equal(state.setMode(GAME_MODES.RUNNING), true);

  state.advanceTime(0.25);
  state.markLevelCompleted(1);
  assert.equal(state.getSnapshot().progression.unlockedLevel, 2);

  state.setCurrentLevel(2);
  assert.throws(() => state.setCurrentLevel(3), /unlocked up to 2/);

  state.unlockLevel(99);
  const snapshot = state.getSnapshot();
  assert.equal(snapshot.progression.unlockedLevel, GAME_CONFIG.totalLevels);
  assert.equal(snapshot.time.tickCount, 1);
  assert.equal(snapshot.time.elapsedSeconds, 0.25);
  assert.ok(Object.isFrozen(snapshot));
  assert.deepEqual(modeLog, [
    'boot->ready',
    'ready->running',
    'running->paused',
    'paused->running'
  ]);
});

test('InputController tracks key edges, ignores key repeat, and maps logical pointer coords', () => {
  const input = createInputController();

  input.handleKeyDown('Space', false);
  assert.equal(input.isKeyDown('Space'), true);
  assert.equal(input.wasKeyPressed('Space'), true);
  assert.equal(input.isActionDown('chargeFlywheel'), true);
  assert.equal(input.wasActionPressed('chargeFlywheel'), true);

  input.consumeStep();
  input.handleKeyDown('Space', true);
  assert.equal(input.isKeyDown('Space'), true);
  assert.equal(input.wasKeyPressed('Space'), false);

  input.handleKeyUp('Space');
  assert.equal(input.isKeyDown('Space'), false);
  assert.equal(input.wasKeyReleased('Space'), true);
  input.consumeStep();
  assert.equal(input.wasKeyReleased('Space'), false);

  const mapped = normalizeCanvasPoint(240, 135, { left: 0, top: 0, width: 480, height: 270 }, 960, 540);
  assert.deepEqual(mapped, { x: 480, y: 270, inside: true });

  input.handlePointerDown(0, mapped.x, mapped.y, mapped.inside);
  assert.equal(input.isPointerDown(0), true);
  assert.equal(input.wasPointerPressed(0), true);
  assert.equal(input.getPointer().x, 480);

  input.reset();
  assert.equal(input.isPointerDown(0), false);
  assert.equal(input.getPointer().inside, false);
});

test('GameLoop clamps delta spikes and executes fixed-step updates with mock scheduler', () => {
  const updates = [];
  const renders = [];
  const scheduled = [];

  const scheduler = {
    requestFrame(cb) {
      scheduled.push(cb);
      return scheduled.length;
    },
    cancelFrame() {}
  };

  const fixedStep = 1 / 60;
  const maxDelta = 0.05;
  const loop = createGameLoop({
    onUpdate: (dt) => updates.push(dt),
    onRender: (alpha) => renders.push(alpha),
    fixedStep,
    maxDelta,
    scheduler
  });

  const first = loop.tick(1000);
  assert.equal(first.stepsExecuted, 0);
  assert.equal(renders.length, 1);

  // 500ms jump should clamp to maxDelta (0.05s) -> 3 fixed steps of 1/60s.
  const spike = loop.tick(1500);
  assert.equal(spike.clampedDeltaSeconds, maxDelta);
  assert.equal(spike.stepsExecuted, 3);
  assert.equal(updates.length, 3);

  assert.equal(loop.start(), true);
  assert.equal(loop.isRunning(), true);
  scheduled[0](16);
  assert.equal(loop.stop(), true);
  assert.equal(loop.isRunning(), false);
});

test('createGame enforces controlled initialization, system lifecycle, and update/render separation', () => {
  const lifecycle = [];
  const renderSnapshots = [];

  const testSystem = {
    name: 'probe',
    init(ctx) {
      lifecycle.push(`init:${ctx.state.getMode()}`);
      ctx.state.setSystemSlice('probe', { ticks: 0 });
    },
    update(dt, ctx) {
      const slice = ctx.state.getSystemSlice('probe');
      slice.ticks += 1;
      lifecycle.push(`update:${slice.ticks}:${ctx.input.wasActionPressed('chargeFlywheel')}`);
    },
    destroy() {
      lifecycle.push('destroy');
    }
  };

  const game = createGame({
    systems: [testSystem],
    renderer: {
      render(snapshot) {
        renderSnapshots.push({ mode: snapshot.mode, ticks: snapshot.time.tickCount });
      }
    },
    scheduler: {
      requestFrame: () => 1,
      cancelFrame: () => {}
    }
  });

  assert.throws(() => game.step(0.016), /initialized before stepping/);

  assert.equal(game.init(), true);
  assert.equal(game.init(), false);
  assert.equal(game.getState().mode, GAME_MODES.READY);

  const input = game.start({ startLoop: false });
  assert.equal(input, true);
  assert.equal(game.getState().mode, GAME_MODES.RUNNING);

  game.step(GAME_CONFIG.fixedStepSeconds);
  assert.equal(game.getState().time.tickCount, 1);

  game.pause();
  assert.equal(game.getState().mode, GAME_MODES.PAUSED);
  game.step(GAME_CONFIG.fixedStepSeconds);
  assert.equal(game.getState().time.tickCount, 1);

  game.resume();
  game.step(GAME_CONFIG.fixedStepSeconds);
  assert.equal(game.getState().time.tickCount, 2);

  game.render(0.5);
  assert.equal(renderSnapshots.at(-1).ticks, 2);

  game.destroy();
  assert.deepEqual(lifecycle, ['init:boot', 'update:1:false', 'update:2:false', 'destroy']);
  assert.equal(bootstrapGame(), null);
});
