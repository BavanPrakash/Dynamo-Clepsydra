const STEP_EPSILON = 1e-9;

function createDefaultScheduler() {
  return {
    requestFrame:
      typeof globalThis.requestAnimationFrame === 'function'
        ? globalThis.requestAnimationFrame.bind(globalThis)
        : null,
    cancelFrame:
      typeof globalThis.cancelAnimationFrame === 'function'
        ? globalThis.cancelAnimationFrame.bind(globalThis)
        : null,
    now: () => (typeof globalThis.performance?.now === 'function' ? globalThis.performance.now() : Date.now())
  };
}

/**
 * Fixed-timestep game loop controller using requestAnimationFrame in the browser
 * and injectable scheduling/clock hooks for deterministic Node tests.
 */
export function createGameLoop({
  onUpdate,
  onRender,
  fixedStep = 1 / 60,
  maxDelta = 0.05,
  scheduler = createDefaultScheduler()
}) {
  if (typeof onUpdate !== 'function') {
    throw new TypeError('createGameLoop requires an onUpdate function.');
  }
  if (typeof onRender !== 'function') {
    throw new TypeError('createGameLoop requires an onRender function.');
  }
  if (typeof fixedStep !== 'number' || !Number.isFinite(fixedStep) || fixedStep <= 0) {
    throw new RangeError(`fixedStep must be a positive number, received ${fixedStep}.`);
  }
  if (typeof maxDelta !== 'number' || !Number.isFinite(maxDelta) || maxDelta < fixedStep) {
    throw new RangeError(`maxDelta (${maxDelta}) must be >= fixedStep (${fixedStep}).`);
  }

  let running = false;
  let frameId = null;
  let lastTimestampMs = null;
  let accumulator = 0;

  function tick(timestampMs) {
    if (typeof timestampMs !== 'number' || !Number.isFinite(timestampMs)) {
      throw new TypeError(`Timestamp must be a finite number, received ${timestampMs}.`);
    }

    if (lastTimestampMs === null) {
      lastTimestampMs = timestampMs;
      onRender(0);
      return { clampedDeltaSeconds: 0, stepsExecuted: 0, alpha: 0 };
    }

    const rawDeltaSeconds = Math.max(0, (timestampMs - lastTimestampMs) / 1000);
    lastTimestampMs = timestampMs;

    const clampedDeltaSeconds = Math.min(rawDeltaSeconds, maxDelta);
    accumulator += clampedDeltaSeconds;

    let stepsExecuted = 0;
    while (accumulator + STEP_EPSILON >= fixedStep) {
      onUpdate(fixedStep);
      accumulator = Math.max(0, accumulator - fixedStep);
      stepsExecuted += 1;
    }

    const alpha = accumulator / fixedStep;
    onRender(alpha);

    return { clampedDeltaSeconds, stepsExecuted, alpha };
  }

  function scheduleNextFrame() {
    if (!running) {
      return;
    }
    frameId = scheduler.requestFrame((timestampMs) => {
      if (!running) {
        return;
      }
      tick(timestampMs);
      scheduleNextFrame();
    });
  }

  function start() {
    if (running) {
      return false;
    }
    if (typeof scheduler.requestFrame !== 'function') {
      throw new Error('Cannot start game loop: requestAnimationFrame scheduler is unavailable.');
    }

    running = true;
    lastTimestampMs = null;
    accumulator = 0;
    scheduleNextFrame();
    return true;
  }

  function stop() {
    if (!running && frameId === null) {
      return false;
    }

    running = false;
    if (frameId !== null && typeof scheduler.cancelFrame === 'function') {
      scheduler.cancelFrame(frameId);
    }
    frameId = null;
    lastTimestampMs = null;
    accumulator = 0;
    return true;
  }

  function isRunning() {
    return running;
  }

  return Object.freeze({
    tick,
    start,
    stop,
    isRunning
  });
}
