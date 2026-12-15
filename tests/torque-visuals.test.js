import test from 'node:test';
import assert from 'node:assert/strict';

import { GAME_CONFIG, TORQUE_CONFIG, createEventBus, createGame, createInputController } from '../src/core/index.js';
import { createPlayer } from '../src/entities/index.js';
import {
  TORQUE_STATES,
  createEnergyManager,
  createFlywheelSystem,
  createMovementSystem,
  createTorqueSystem
} from '../src/systems/index.js';
import {
  PALETTE,
  PASS_SPACE,
  createTorqueEffectsLayer,
  createTorqueHudLayer,
  getTorqueHudLayout
} from '../src/ui/index.js';
import { bootstrapGame } from '../src/main.js';

function createRecordingCtx() {
  const arcs = [];
  const texts = [];
  const rects = [];
  const moves = [];
  const lines = [];
  let drawCalls = 0;

  const ctx = {
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    save() {},
    restore() {},
    setTransform() {},
    clearRect() {},
    beginPath() {},
    closePath() {},
    quadraticCurveTo() {},
    moveTo(x, y) {
      moves.push({ x, y });
    },
    lineTo(x, y) {
      lines.push({ x, y });
    },
    arc(x, y, radius, startAngle, endAngle) {
      arcs.push({
        x,
        y,
        radius,
        startAngle,
        endAngle,
        strokeStyle: ctx.strokeStyle,
        fillStyle: ctx.fillStyle,
        globalAlpha: ctx.globalAlpha
      });
    },
    fill() {
      drawCalls += 1;
    },
    stroke() {
      drawCalls += 1;
    },
    fillRect(x, y, width, height) {
      drawCalls += 1;
      rects.push({ x, y, width, height });
    },
    fillText(text, x, y) {
      drawCalls += 1;
      texts.push({ text: String(text), x, y, fillStyle: ctx.fillStyle });
    },
    measureText(text) {
      return { width: String(text).length * 6 };
    },
    createRadialGradient() {
      return { addColorStop() {} };
    },
    createLinearGradient() {
      return { addColorStop() {} };
    }
  };

  return {
    ctx,
    arcs,
    texts,
    rects,
    moves,
    lines,
    getDrawCalls: () => drawCalls
  };
}

function makeTorqueState(torqueOverrides = {}, playerOverrides = null) {
  return {
    systems: {
      torque: Object.freeze({
        ...TORQUE_CONFIG,
        enabled: true,
        state: TORQUE_STATES.NORMAL,
        instability: 0,
        spikeCount: 0,
        remainingDisruption: 0,
        remainingCooldown: 0,
        recoilActive: false,
        remainingRecoil: 0,
        recoilCount: 0,
        lastRecoilSpike: 0,
        lastRecoilDirection: null,
        lastRecoilDisplacement: null,
        chargingLocked: false,
        releasePending: false,
        warningActive: false,
        simulationTime: 0,
        ...torqueOverrides
      }),
      ...(playerOverrides ? { player: Object.freeze(playerOverrides) } : {})
    }
  };
}

test('torque effects and HUD layers can be created and destroyed cleanly', () => {
  const effectsLayer = createTorqueEffectsLayer();
  const hudLayer = createTorqueHudLayer();
  assert.equal(typeof effectsLayer.destroy, 'function');
  assert.equal(typeof effectsLayer.reset, 'function');
  assert.equal(typeof hudLayer.destroy, 'function');

  effectsLayer.destroy();
  hudLayer.destroy();

  const rec = createRecordingCtx();
  const state = makeTorqueState({ state: TORQUE_STATES.DISRUPTED, instability: 100, spikeCount: 1 });
  effectsLayer({ ctx: rec.ctx, state, config: GAME_CONFIG, palette: PALETTE, elapsedSeconds: 1.0 });
  hudLayer({ ctx: rec.ctx, state, config: GAME_CONFIG, palette: PALETTE, elapsedSeconds: 1.0 });

  assert.equal(rec.getDrawCalls(), 0);
});

test('disabled torque renders no world effects and hides HUD indicator', () => {
  const effectsLayer = createTorqueEffectsLayer();
  const hudLayer = createTorqueHudLayer();
  const rec = createRecordingCtx();
  const state = makeTorqueState({
    enabled: false,
    instability: 85,
    state: TORQUE_STATES.WARNING,
    spikeCount: 1
  });

  effectsLayer({ ctx: rec.ctx, state, config: GAME_CONFIG, palette: PALETTE, elapsedSeconds: 2.0 });
  hudLayer({ ctx: rec.ctx, state, config: GAME_CONFIG, palette: PALETTE, elapsedSeconds: 2.0 });

  assert.equal(rec.getDrawCalls(), 0);
  assert.equal(effectsLayer.getActiveShockwaves().length, 0);

  // Missing torque state also renders nothing safely.
  effectsLayer({ ctx: rec.ctx, state: { systems: {} }, config: GAME_CONFIG, palette: PALETTE, elapsedSeconds: 2.0 });
  hudLayer({ ctx: rec.ctx, state: { systems: {} }, config: GAME_CONFIG, palette: PALETTE, elapsedSeconds: 2.0 });
  assert.equal(rec.getDrawCalls(), 0);
});

test('warning visuals activate at warning threshold and disappear cleanly below threshold', () => {
  const effectsLayer = createTorqueEffectsLayer();

  // Below warning threshold: no warning arcs drawn.
  const recNormal = createRecordingCtx();
  effectsLayer({
    ctx: recNormal.ctx,
    state: makeTorqueState({ instability: 40, state: TORQUE_STATES.NORMAL, warningActive: false }),
    config: GAME_CONFIG,
    palette: PALETTE,
    elapsedSeconds: 1.0
  });
  assert.equal(recNormal.arcs.length, 0);

  // At/above warning threshold: copper + violet warning glow and containment rings around epicenter.
  const recWarning = createRecordingCtx();
  effectsLayer({
    ctx: recWarning.ctx,
    state: makeTorqueState({ instability: 80, state: TORQUE_STATES.WARNING, warningActive: true }),
    config: GAME_CONFIG,
    palette: PALETTE,
    elapsedSeconds: 1.5
  });
  assert.ok(recWarning.arcs.length >= 2);
  assert.ok(recWarning.arcs.every((a) => a.x === 480 && a.y === 270));

  // Recovery below threshold stops warning visuals immediately.
  const recRecovered = createRecordingCtx();
  effectsLayer({
    ctx: recRecovered.ctx,
    state: makeTorqueState({ instability: 30, state: TORQUE_STATES.NORMAL, warningActive: false }),
    config: GAME_CONFIG,
    palette: PALETTE,
    elapsedSeconds: 2.5
  });
  assert.equal(recRecovered.arcs.length, 0);
});

test('shockwaves trigger once per spike at configured epicenter, do not duplicate on re-renders, and support multiple spikes', () => {
  const effectsLayer = createTorqueEffectsLayer();
  const customEpicenter = { epicenterX: 320, epicenterY: 190 };

  // Spike #1 triggers exactly one shockwave centered at configured epicenter.
  const rec1 = createRecordingCtx();
  const spike1State = makeTorqueState({
    ...customEpicenter,
    state: TORQUE_STATES.DISRUPTED,
    instability: 100,
    spikeCount: 1,
    remainingDisruption: 0.35,
    simulationTime: 3.6
  });
  effectsLayer({ ctx: rec1.ctx, state: spike1State, config: GAME_CONFIG, palette: PALETTE, elapsedSeconds: 3.6 });

  const wavesAfterFirst = effectsLayer.getActiveShockwaves();
  assert.equal(wavesAfterFirst.length, 1);
  assert.equal(wavesAfterFirst[0].spikeId, 1);
  assert.equal(wavesAfterFirst[0].x, 320);
  assert.equal(wavesAfterFirst[0].y, 190);
  assert.ok(rec1.arcs.some((a) => a.x === 320 && a.y === 190));

  // Repeated renders of the same spike do NOT create duplicate shockwaves.
  effectsLayer({
    ctx: createRecordingCtx().ctx,
    state: {
      systems: {
        torque: { ...spike1State.systems.torque, remainingDisruption: 0.25, simulationTime: 3.7 }
      }
    },
    config: GAME_CONFIG,
    palette: PALETTE,
    elapsedSeconds: 3.7
  });
  effectsLayer({
    ctx: createRecordingCtx().ctx,
    state: {
      systems: {
        torque: { ...spike1State.systems.torque, remainingDisruption: 0.25, simulationTime: 3.7 }
      }
    },
    config: GAME_CONFIG,
    palette: PALETTE,
    elapsedSeconds: 3.7
  });
  assert.equal(effectsLayer.getActiveShockwaves().length, 1);

  // Spike #2 while #1 is still fading adds a distinct second shockwave.
  effectsLayer({
    ctx: createRecordingCtx().ctx,
    state: makeTorqueState({
      ...customEpicenter,
      state: TORQUE_STATES.DISRUPTED,
      instability: 100,
      spikeCount: 2,
      remainingDisruption: 0.35,
      simulationTime: 3.9
    }),
    config: GAME_CONFIG,
    palette: PALETTE,
    elapsedSeconds: 3.9
  });
  const wavesAfterSecond = effectsLayer.getActiveShockwaves();
  assert.equal(wavesAfterSecond.length, 2);
  assert.equal(wavesAfterSecond[0].spikeId, 1);
  assert.equal(wavesAfterSecond[1].spikeId, 2);
});

test('recoil visual feedback uses authoritative recoil snapshot around player and reset clears active effects', () => {
  const effectsLayer = createTorqueEffectsLayer();
  const rec = createRecordingCtx();

  const recoilState = makeTorqueState(
    {
      state: TORQUE_STATES.DISRUPTED,
      instability: 100,
      spikeCount: 1,
      remainingDisruption: 0.35,
      recoilActive: true,
      remainingRecoil: 0.2,
      recoilDurationSeconds: 0.25,
      lastRecoilDirection: Object.freeze({ x: 0, y: 1 }),
      lastRecoilDisplacement: Object.freeze({ dx: 0, dy: 56, distance: 56 }),
      simulationTime: 2.0
    },
    { x: 480, y: 461 }
  );

  effectsLayer({ ctx: rec.ctx, state: recoilState, config: GAME_CONFIG, palette: PALETTE, elapsedSeconds: 2.0 });
  assert.equal(effectsLayer.getActiveShockwaves().length, 1);
  // Expect ring centered on player post-recoil position (480, 461) and slipstream lines.
  assert.ok(rec.arcs.some((a) => a.x === 480 && a.y === 461));
  assert.ok(rec.lines.some((pt) => pt.y < 461));

  // Rendering a post-reset snapshot clears active shockwaves.
  effectsLayer({
    ctx: createRecordingCtx().ctx,
    state: makeTorqueState({ instability: 0, spikeCount: 0, simulationTime: 0 }),
    config: GAME_CONFIG,
    palette: PALETTE,
    elapsedSeconds: 0
  });
  assert.equal(effectsLayer.getActiveShockwaves().length, 0);

  // Explicit reset() also clears immediately.
  effectsLayer({ ctx: createRecordingCtx().ctx, state: recoilState, config: GAME_CONFIG, palette: PALETTE, elapsedSeconds: 2.0 });
  assert.equal(effectsLayer.getActiveShockwaves().length, 1);
  effectsLayer.reset();
  assert.equal(effectsLayer.getActiveShockwaves().length, 0);
});

test('HUD renders MACHINE INSTABILITY, percentage, and stable/warning/critical/recovery states without mutating state', () => {
  const hudLayer = createTorqueHudLayer();
  const effectsLayer = createTorqueEffectsLayer();

  const cases = [
    { state: TORQUE_STATES.NORMAL, instability: 18, expectedPct: '18%', expectedBadge: 'STABLE' },
    { state: TORQUE_STATES.WARNING, instability: 72, expectedPct: '72%', expectedBadge: 'WARNING' },
    { state: TORQUE_STATES.DISRUPTED, instability: 100, expectedPct: '100%', expectedBadge: 'CRITICAL', spikeCount: 1 },
    { state: TORQUE_STATES.COOLDOWN, instability: 20, expectedPct: '20%', expectedBadge: 'RECOVERY', spikeCount: 1 }
  ];

  for (const item of cases) {
    const rec = createRecordingCtx();
    const state = makeTorqueState({
      state: item.state,
      instability: item.instability,
      spikeCount: item.spikeCount ?? 0,
      simulationTime: 4.0
    });
    const beforeSnapshot = JSON.stringify(state);

    effectsLayer({ ctx: rec.ctx, state, config: GAME_CONFIG, palette: PALETTE, elapsedSeconds: 4.0 });
    hudLayer({ ctx: rec.ctx, state, config: GAME_CONFIG, palette: PALETTE, elapsedSeconds: 4.0 });

    const renderedTexts = rec.texts.map((t) => t.text);
    assert.ok(renderedTexts.includes('MACHINE INSTABILITY'));
    assert.ok(renderedTexts.includes(item.expectedPct));
    assert.ok(renderedTexts.includes(item.expectedBadge));
    assert.equal(JSON.stringify(state), beforeSnapshot);
  }
});

test('Torque HUD placement avoids Flywheel HUD and Objectives HUD across canvas sizes and main integrates render passes', () => {
  // Check layout non-overlap across standard and compact canvas sizes.
  const sizes = [
    { canvasWidth: 640, canvasHeight: 360 },
    { canvasWidth: 960, canvasHeight: 540 },
    { canvasWidth: 1280, canvasHeight: 720 }
  ];

  for (const size of sizes) {
    const tRect = getTorqueHudLayout(GAME_CONFIG, size);
    const flywheelRect = { x: 22, y: 14, width: 252, height: 56 };
    const objectivesRect = {
      x: size.canvasWidth - GAME_CONFIG.puzzle.hudWidth - GAME_CONFIG.puzzle.hudMarginRight,
      y: GAME_CONFIG.puzzle.hudTop,
      width: GAME_CONFIG.puzzle.hudWidth,
      height: 94
    };

    const overlaps = (a, b) =>
      a.x < b.x + b.width &&
      a.x + a.width > b.x &&
      a.y < b.y + b.height &&
      a.y + a.height > b.y;

    assert.equal(overlaps(tRect, flywheelRect), false);
    assert.equal(overlaps(tRect, objectivesRect), false);
    assert.ok(tRect.x >= 0 && tRect.y >= 0);
    assert.ok(tRect.x + tRect.width <= size.canvasWidth);
    assert.ok(tRect.y + tRect.height <= size.canvasHeight);
  }

  // Verify bootstrapGame layer registration passes & order with real torque system.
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
    const instance = bootstrapGame({ doc: fakeDoc, win: fakeWin });
    assert.equal(instance.torque.isEnabled(), false);

    const layers = instance.pipeline.getLayers();
    const worldTorque = layers.find((l) => l.id === 'world-torque-effects');
    const uiTorque = layers.find((l) => l.id === 'ui-torque-hud');
    const playerIdx = layers.findIndex((l) => l.id === 'world-player');
    const worldTorqueIdx = layers.findIndex((l) => l.id === 'world-torque-effects');
    const foregroundIdx = layers.findIndex((l) => l.id === 'world-foreground');
    const objHudIdx = layers.findIndex((l) => l.id === 'ui-objective-hud');
    const uiTorqueIdx = layers.findIndex((l) => l.id === 'ui-torque-hud');
    const pauseIdx = layers.findIndex((l) => l.id === 'ui-pause-overlay');

    assert.ok(worldTorque && worldTorque.passId === 'atmosphere' && worldTorque.space === PASS_SPACE.WORLD);
    assert.ok(uiTorque && uiTorque.passId === 'ui' && uiTorque.space === PASS_SPACE.SCREEN);
    assert.ok(worldTorqueIdx > playerIdx && worldTorqueIdx < foregroundIdx);
    assert.ok(uiTorqueIdx > objHudIdx && uiTorqueIdx < pauseIdx);

    instance.destroy();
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

test('live game spike + restart cycle renders and clears shockwaves via ChamberResetHandler cleanly', () => {
  const events = createEventBus();
  const input = createInputController(GAME_CONFIG.inputBindings);
  const player = createPlayer(GAME_CONFIG.player);
  const movement = createMovementSystem({ player });
  const flywheel = createFlywheelSystem({ events });
  const energyManager = createEnergyManager({ flywheel, events });
  const torque = createTorqueSystem({
    flywheel,
    energyManager,
    player,
    events,
    config: { ...TORQUE_CONFIG, enabled: true, baseAccumulationRate: 100 }
  });
  const effectsLayer = createTorqueEffectsLayer();

  const game = createGame({
    config: GAME_CONFIG,
    input,
    events,
    systems: [movement, flywheel, energyManager, torque],
    onRestart: (ctx) => {
      movement.reset(ctx);
      flywheel.reset(ctx);
      energyManager.reset({ resetFlywheel: false }, ctx);
      torque.reset(ctx);
      effectsLayer.reset();
    }
  });

  game.init();
  game.start({ startLoop: false });
  input.handleKeyDown('Space', false);
  game.step(1.0); // triggers spike #1

  effectsLayer({
    ctx: createRecordingCtx().ctx,
    state: game.getState(),
    config: GAME_CONFIG,
    palette: PALETTE,
    elapsedSeconds: 1.0
  });
  assert.equal(effectsLayer.getActiveShockwaves().length, 1);

  game.restart();
  assert.equal(effectsLayer.getActiveShockwaves().length, 0);
  game.destroy();
});
