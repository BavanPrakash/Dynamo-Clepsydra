import { GAME_CONFIG } from './config.js';
import { createEventBus } from './events.js';
import { createInputController } from './input.js';
import { createGameLoop } from './loop.js';
import { GAME_MODES, createGameState } from './state.js';

function validateSystems(systems) {
  if (!Array.isArray(systems)) {
    throw new TypeError('systems must be an array.');
  }

  const seenNames = new Set();
  for (const system of systems) {
    if (!system || typeof system !== 'object') {
      throw new TypeError('Each system must be an object.');
    }
    if (typeof system.name !== 'string' || system.name.length === 0) {
      throw new TypeError('Each system must define a non-empty string name.');
    }
    if (seenNames.has(system.name)) {
      throw new Error(`Duplicate system name: "${system.name}".`);
    }
    seenNames.add(system.name);
  }
}

function defaultIsTerminalState(snapshot) {
  if (!snapshot) {
    return false;
  }
  if (snapshot.mode === GAME_MODES.COMPLETE) {
    return true;
  }
  const puzzle = snapshot.systems?.puzzle;
  return Boolean(puzzle?.hasPuzzle && (puzzle.completed || puzzle.failed));
}

/**
 * Central game coordinator orchestrating initialization, system updates,
 * input consumption, loop control, and read-only rendering.
 */
export function createGame({
  config = GAME_CONFIG,
  events = createEventBus(),
  state = createGameState(config, events),
  input = createInputController(config.inputBindings),
  systems = [],
  renderer = null,
  scheduler,
  loop,
  onRestart = null,
  onNextLevel = null,
  onMainMenu = null,
  onMenuInput = null,
  onPausedInput = null,
  onTerminalInput = null,
  onAudioInput = null,
  onCursorSync = null,
  isTerminalState = defaultIsTerminalState
} = {}) {
  validateSystems(systems);

  const registeredSystems = [...systems];
  const resolvedAudioInput =
    typeof onAudioInput === 'function'
      ? onAudioInput
      : registeredSystems.find((system) => typeof system?.handleAudioInput === 'function')
          ?.handleAudioInput ?? null;
  const context = Object.freeze({ config, state, events, input });

  let initialized = false;
  let destroyed = false;

  function assertActive() {
    if (destroyed) {
      throw new Error('Cannot operate on a destroyed game instance.');
    }
  }

  function init() {
    assertActive();
    if (initialized) {
      return false;
    }

    for (const system of registeredSystems) {
      system.init?.(context);
    }

    if (state.getMode() === GAME_MODES.BOOT) {
      state.setMode(GAME_MODES.READY);
    }

    initialized = true;
    events.emit('game:initialized', { mode: state.getMode() });
    render(0);
    onCursorSync?.(context);
    return true;
  }

  function resolveTerminal() {
    return typeof isTerminalState === 'function' ? Boolean(isTerminalState(state.getSnapshot())) : false;
  }

  function handleLifecycleInput() {
    if (resolvedAudioInput) {
      const audioAction = resolvedAudioInput(context);
      if (audioAction === 'audio-toggled-pointer') {
        return 'audio-toggled-pointer';
      }
    }

    const mode = state.getMode();
    if (mode === GAME_MODES.MENU) {
      if (typeof onMenuInput === 'function') {
        onMenuInput(context, { start, enterMenu });
      }
      return 'menu-active';
    }

    const isTerminal = resolveTerminal();

    if (input.wasActionPressed?.('restart')) {
      if (
        isTerminal ||
        mode === GAME_MODES.RUNNING ||
        mode === GAME_MODES.PAUSED ||
        mode === GAME_MODES.COMPLETE
      ) {
        restart();
        return 'restarted';
      }
    }

    if (isTerminal) {
      if (typeof onTerminalInput === 'function') {
        return (
          onTerminalInput(context, {
            restart,
            nextLevel: typeof onNextLevel === 'function' ? onNextLevel : null,
            mainMenu: typeof onMainMenu === 'function' ? onMainMenu : null
          }) ?? 'terminal-blocked'
        );
      }
      return 'terminal-blocked';
    }

    if (input.wasActionPressed?.('pause')) {
      if (mode === GAME_MODES.RUNNING) {
        pause();
        return 'paused';
      }
      if (mode === GAME_MODES.PAUSED) {
        resume();
        return 'resumed';
      }
    }
    if (state.getMode() === GAME_MODES.PAUSED && typeof onPausedInput === 'function') {
      return onPausedInput(context, {
        resume,
        restart,
        mainMenu: typeof onMainMenu === 'function' ? onMainMenu : null
      });
    }
    return null;
  }

  function step(dt = config.fixedStepSeconds) {
    assertActive();
    if (!initialized) {
      throw new Error('Game must be initialized before stepping.');
    }

    const lifecycleAction = handleLifecycleInput();

    if (
      lifecycleAction !== 'menu-active' &&
      lifecycleAction !== 'restarted' &&
      lifecycleAction !== 'ui-resumed' &&
      lifecycleAction !== 'ui-restarted' &&
      lifecycleAction !== 'ui-main-menu' &&
      lifecycleAction !== 'ui-next-level' &&
      lifecycleAction !== 'terminal-blocked' &&
      lifecycleAction !== 'audio-toggled-pointer' &&
      state.getMode() === GAME_MODES.RUNNING
    ) {
      state.advanceTime(dt);
      for (const system of registeredSystems) {
        system.update?.(dt, context);
      }
    }

    // Always clear one-shot edges after a step so stale presses do not queue while paused.
    input.consumeStep();
    onCursorSync?.(context);
  }

  function render(alpha = 0) {
    assertActive();
    renderer?.render(state.getSnapshot(), alpha);
  }

  const gameLoop =
    loop ??
    createGameLoop({
      onUpdate: step,
      onRender: render,
      fixedStep: config.fixedStepSeconds,
      maxDelta: config.maxDeltaSeconds,
      ...(scheduler ? { scheduler } : {})
    });

  function enterMenu({ startLoop = true } = {}) {
    assertActive();
    if (!initialized) {
      init();
    }

    input.reset();
    if (state.getMode() !== GAME_MODES.MENU) {
      state.setMode(GAME_MODES.MENU);
    }

    if (startLoop) {
      gameLoop.start();
    }
    events.emit('game:menuEntered', { mode: state.getMode() });
    render(0);
    onCursorSync?.(context);
    return true;
  }

  function start({ startLoop = true } = {}) {
    assertActive();
    if (!initialized) {
      init();
    }

    const mode = state.getMode();
    if (
      mode === GAME_MODES.READY ||
      mode === GAME_MODES.MENU ||
      mode === GAME_MODES.PAUSED ||
      mode === GAME_MODES.COMPLETE
    ) {
      state.setMode(GAME_MODES.RUNNING);
    }

    if (startLoop) {
      gameLoop.start();
    }
    events.emit('game:started', { mode: state.getMode() });
    onCursorSync?.(context);
    return true;
  }

  function pause() {
    assertActive();
    if (state.getMode() !== GAME_MODES.RUNNING || resolveTerminal()) {
      return false;
    }

    state.setMode(GAME_MODES.PAUSED);
    input.reset();
    if (typeof onPausedInput === 'function') {
      onPausedInput(context, {
        resume,
        restart,
        mainMenu: typeof onMainMenu === 'function' ? onMainMenu : null
      });
    }
    events.emit('game:paused', { mode: state.getMode() });
    render(0);
    onCursorSync?.(context);
    return true;
  }

  function resume() {
    assertActive();
    if (state.getMode() !== GAME_MODES.PAUSED) {
      return false;
    }

    state.setMode(GAME_MODES.RUNNING);
    events.emit('game:resumed', { mode: state.getMode() });
    onCursorSync?.(context);
    return true;
  }

  function restart() {
    assertActive();
    if (!initialized) {
      init();
    }

    input.reset();

    if (typeof onRestart === 'function') {
      onRestart(context);
    } else {
      for (const system of registeredSystems) {
        system.reset?.(context);
      }
    }

    state.reset({ targetMode: GAME_MODES.RUNNING });
    events.emit('game:restarted', { mode: state.getMode() });
    render(0);
    onCursorSync?.(context);
    return true;
  }

  function stop() {
    if (destroyed) {
      return false;
    }

    gameLoop.stop();
    input.reset();

    const mode = state.getMode();
    if (
      mode === GAME_MODES.RUNNING ||
      mode === GAME_MODES.PAUSED ||
      mode === GAME_MODES.COMPLETE ||
      mode === GAME_MODES.MENU
    ) {
      state.setMode(GAME_MODES.READY);
    }

    events.emit('game:stopped', { mode: state.getMode() });
    render(0);
    onCursorSync?.(context);
    return true;
  }

  function destroy() {
    if (destroyed) {
      return false;
    }

    gameLoop.stop();
    input.reset();

    for (let i = registeredSystems.length - 1; i >= 0; i -= 1) {
      registeredSystems[i].destroy?.(context);
    }

    events.emit('game:destroyed');
    events.clear();
    destroyed = true;
    return true;
  }

  return Object.freeze({
    init,
    enterMenu,
    start,
    pause,
    resume,
    restart,
    stop,
    destroy,
    step,
    render,
    getState: state.getSnapshot,
    isInitialized: () => initialized,
    isLoopRunning: () => gameLoop.isRunning()
  });
}
