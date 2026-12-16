import test from 'node:test';
import assert from 'node:assert/strict';

import { GAME_CONFIG, GAME_MODES, createCamera } from '../src/core/index.js';
import { CAMPAIGN_LEVELS } from '../src/levels/index.js';
import {
  CURSOR_TYPES,
  MENU_BUTTON_IDS,
  MENU_SCREENS,
  PAUSE_BUTTON_IDS,
  TERMINAL_BUTTON_IDS,
  createCursorManager,
  getAudioHudLayout,
  getMenuAudioHudLayout,
  getMenuOverlayLayout,
  getPauseOverlayLayout,
  getTerminalOverlayLayout,
  levelButtonId,
  resolveCanvasCursor
} from '../src/ui/index.js';
import { bootstrapGame } from '../src/main.js';

function createMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k)
  };
}

function createInteractiveDomEnv({ rect = { left: 0, top: 0, width: 960, height: 540 } } = {}) {
  const noop = () => {};
  let hidden = false;
  const winListeners = new Map();
  const canvasListeners = new Map();
  const docListeners = new Map();
  const cursorWrites = [];

  const trackAdd = (map, evt, fn) => {
    if (!map.has(evt)) {
      map.set(evt, new Set());
    }
    map.get(evt).add(fn);
  };
  const trackRemove = (map, evt, fn) => {
    map.get(evt)?.delete(fn);
  };

  let cursorValue = '';
  const canvasStyle = {};
  Object.defineProperty(canvasStyle, 'cursor', {
    enumerable: true,
    get: () => cursorValue,
    set: (val) => {
      cursorValue = String(val);
      cursorWrites.push(cursorValue);
    }
  });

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
      measureText: (text) => ({ width: String(text ?? '').length * 6.0 }),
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
    style: canvasStyle,
    addEventListener: (evt, fn) => trackAdd(canvasListeners, evt, fn),
    removeEventListener: (evt, fn) => trackRemove(canvasListeners, evt, fn),
    getBoundingClientRect: () => rect,
    getContext: (type) => (type === '2d' ? fakeCtx : null)
  };

  const fakeDoc = {
    get hidden() {
      return hidden;
    },
    set hidden(val) {
      hidden = Boolean(val);
    },
    getElementById: (id) => (id === GAME_CONFIG.canvasId ? fakeCanvas : null),
    createElement: (tag) =>
      tag === 'canvas'
        ? { width: 0, height: 0, getContext: (t) => (t === '2d' ? fakeCtx : null) }
        : null,
    addEventListener: (evt, fn) => trackAdd(docListeners, evt, fn),
    removeEventListener: (evt, fn) => trackRemove(docListeners, evt, fn)
  };
  fakeCanvas.ownerDocument = fakeDoc;

  const fakeWin = {
    devicePixelRatio: 1,
    document: fakeDoc,
    addEventListener: (evt, fn) => trackAdd(winListeners, evt, fn),
    removeEventListener: (evt, fn) => trackRemove(winListeners, evt, fn),
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: noop
  };

  const emitCanvas = (evt, payload = {}) => {
    for (const fn of canvasListeners.get(evt) ?? []) {
      fn(payload);
    }
  };
  const emitWindow = (evt, payload = {}) => {
    for (const fn of winListeners.get(evt) ?? []) {
      fn(payload);
    }
  };
  const emitDocument = (evt, payload = {}) => {
    for (const fn of docListeners.get(evt) ?? []) {
      fn(payload);
    }
  };

  return {
    fakeDoc,
    fakeWin,
    fakeCanvas,
    cursorWrites,
    emitCanvas,
    emitWindow,
    emitDocument,
    setHidden: (val) => {
      fakeDoc.hidden = val;
    },
    getListenerCounts: () => ({
      winKeydown: winListeners.get('keydown')?.size ?? 0,
      winBlur: winListeners.get('blur')?.size ?? 0,
      canvasMove: canvasListeners.get('pointermove')?.size ?? 0,
      canvasLeave: canvasListeners.get('pointerleave')?.size ?? 0,
      docVisibility: docListeners.get('visibilitychange')?.size ?? 0
    })
  };
}

function withMockRaf(fn) {
  const prevRaf = globalThis.requestAnimationFrame;
  const prevCancelRaf = globalThis.cancelAnimationFrame;
  globalThis.requestAnimationFrame = () => 1;
  globalThis.cancelAnimationFrame = () => {};
  try {
    return fn();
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

function centerOf(rect) {
  return { x: rect.x + rect.width * 0.5, y: rect.y + rect.height * 0.5 };
}

test('resolveCanvasCursor handles disabled terminal buttons, locked levels, and camera-zoomed world gates purely', () => {
  const camera = createCamera({ viewportWidth: 960, viewportHeight: 540, x: 520, y: 290, zoom: 1.5 });
  const gateScreen = camera.worldToScreen(400, 250);

  const runningState = {
    mode: GAME_MODES.RUNNING,
    systems: {
      audio: { enabled: false },
      player: { x: 400, y: 250 },
      gates: {
        gates: [{ id: 'g1', x: 400, y: 250, width: 34, height: 34, range: 64, enabled: true }]
      }
    }
  };
  assert.equal(
    resolveCanvasCursor({ state: runningState, pointer: { x: gateScreen.x, y: gateScreen.y, inside: true }, camera }),
    CURSOR_TYPES.POINTER
  );

  // Out of canvas or outside targets -> default
  assert.equal(
    resolveCanvasCursor({ state: runningState, pointer: { x: gateScreen.x, y: gateScreen.y, inside: false }, camera }),
    CURSOR_TYPES.DEFAULT
  );
  assert.equal(
    resolveCanvasCursor({ state: runningState, pointer: { x: 20, y: 20, inside: true }, camera }),
    CURSOR_TYPES.DEFAULT
  );

  // Disabled terminal Next Chamber button -> default, while Replay -> pointer
  const lockedNextState = {
    mode: GAME_MODES.RUNNING,
    progression: { currentLevel: 1, totalLevels: 5, unlockedLevel: 1, completedLevels: [] },
    systems: {
      menu: { levels: CAMPAIGN_LEVELS },
      audio: { enabled: true },
      puzzle: { hasPuzzle: true, completed: true, failed: false }
    }
  };
  const termLayout = getTerminalOverlayLayout(960, 540, {
    outcome: 'victory',
    hasMainMenu: true,
    isCampaign: true,
    hasNextChamber: true,
    nextLevelUnlocked: false,
    currentLevel: 1
  });
  const nextBtn = termLayout.buttons.find((b) => b.id === TERMINAL_BUTTON_IDS.NEXT_CHAMBER);
  const replayBtn = termLayout.buttons.find((b) => b.id === TERMINAL_BUTTON_IDS.RESTART);
  assert.equal(
    resolveCanvasCursor({ state: lockedNextState, pointer: { ...centerOf(nextBtn), inside: true } }),
    CURSOR_TYPES.DEFAULT
  );
  assert.equal(
    resolveCanvasCursor({ state: lockedNextState, pointer: { ...centerOf(replayBtn), inside: true } }),
    CURSOR_TYPES.POINTER
  );
});

test('Cursor updates consistently across TITLE, LEVEL_SELECT (unlocked vs locked), CONTROLS, and audio pill without flicker', () => {
  withMockRaf(() => {
    const env = createInteractiveDomEnv();
    const storage = createMemoryStorage({
      'dynamo-clepsydra:progression': JSON.stringify({
        version: 1,
        unlockedLevel: 2,
        completedLevels: [1]
      })
    });

    const boot = bootstrapGame({
      doc: env.fakeDoc,
      win: env.fakeWin,
      levels: CAMPAIGN_LEVELS,
      progressionOptions: { storage },
      startInMenu: true
    });

    assert.equal(env.fakeCanvas.style.cursor, CURSOR_TYPES.DEFAULT);
    assert.equal(boot.cursor.getCursor(), CURSOR_TYPES.DEFAULT);

    // 1. TITLE: hover START CAMPAIGN -> pointer; move across adjacent LEVEL SELECT -> remains pointer with single style write
    const titleLayout = boot.menu.getLayout();
    const startPt = centerOf(titleLayout.buttons.find((b) => b.id === MENU_BUTTON_IDS.START_CAMPAIGN));
    const lvlSelectPt = centerOf(titleLayout.buttons.find((b) => b.id === MENU_BUTTON_IDS.LEVEL_SELECT));

    env.cursorWrites.length = 0;
    env.emitCanvas('pointermove', { clientX: startPt.x, clientY: startPt.y });
    assert.equal(env.fakeCanvas.style.cursor, CURSOR_TYPES.POINTER);
    env.emitCanvas('pointermove', { clientX: lvlSelectPt.x, clientY: lvlSelectPt.y });
    assert.equal(env.fakeCanvas.style.cursor, CURSOR_TYPES.POINTER);
    assert.deepEqual(env.cursorWrites, ['pointer']); // zero default flicker when moving between targets

    // Hover empty canvas -> default; hover menu audio mute pill -> pointer
    env.emitCanvas('pointermove', { clientX: 20, clientY: 20 });
    assert.equal(env.fakeCanvas.style.cursor, CURSOR_TYPES.DEFAULT);
    const menuAudioPt = centerOf(getMenuAudioHudLayout(GAME_CONFIG));
    env.emitCanvas('pointermove', { clientX: menuAudioPt.x, clientY: menuAudioPt.y });
    assert.equal(env.fakeCanvas.style.cursor, CURSOR_TYPES.POINTER);

    // 2. LEVEL_SELECT: unlocked Level 2 -> pointer; locked Level 4 -> default; Back -> pointer
    boot.menu.openLevelSelect();
    assert.equal(boot.menu.getSnapshot().screen, MENU_SCREENS.LEVEL_SELECT);
    const selectLayout = boot.menu.getLayout();
    const l2Pt = centerOf(selectLayout.buttons.find((b) => b.id === levelButtonId(2)));
    const l4Pt = centerOf(selectLayout.buttons.find((b) => b.id === levelButtonId(4)));
    const selectBackPt = centerOf(selectLayout.buttons.find((b) => b.id === MENU_BUTTON_IDS.BACK));

    env.emitCanvas('pointermove', { clientX: l2Pt.x, clientY: l2Pt.y });
    assert.equal(env.fakeCanvas.style.cursor, CURSOR_TYPES.POINTER);
    env.emitCanvas('pointermove', { clientX: l4Pt.x, clientY: l4Pt.y });
    assert.equal(env.fakeCanvas.style.cursor, CURSOR_TYPES.DEFAULT);
    env.emitCanvas('pointermove', { clientX: selectBackPt.x, clientY: selectBackPt.y });
    assert.equal(env.fakeCanvas.style.cursor, CURSOR_TYPES.POINTER);

    // 3. Screen transition reset: hovering START CAMPAIGN in TITLE then opening CONTROLS resets to default cleanly
    boot.menu.openTitle();
    env.emitCanvas('pointermove', { clientX: startPt.x, clientY: startPt.y });
    assert.equal(env.fakeCanvas.style.cursor, CURSOR_TYPES.POINTER);
    boot.menu.openControls();
    assert.equal(env.fakeCanvas.style.cursor, CURSOR_TYPES.DEFAULT);

    // CONTROLS Back button -> pointer
    const controlsBackPt = centerOf(
      boot.menu.getLayout().buttons.find((b) => b.id === MENU_BUTTON_IDS.BACK)
    );
    env.emitCanvas('pointermove', { clientX: controlsBackPt.x, clientY: controlsBackPt.y });
    assert.equal(env.fakeCanvas.style.cursor, CURSOR_TYPES.POINTER);

    boot.destroy();
    assert.equal(env.fakeCanvas.style.cursor, CURSOR_TYPES.DEFAULT);
  });
});

test('Cursor updates for Pause, Victory, Failure, and Campaign Completion overlays, blocking underlying world gates', () => {
  withMockRaf(() => {
    const env = createInteractiveDomEnv();
    const storage = createMemoryStorage({
      'dynamo-clepsydra:progression': JSON.stringify({
        version: 1,
        unlockedLevel: 5,
        completedLevels: [1, 2, 3, 4]
      })
    });

    const boot = bootstrapGame({
      doc: env.fakeDoc,
      win: env.fakeWin,
      levels: CAMPAIGN_LEVELS,
      progressionOptions: { storage },
      startInMenu: true
    });

    boot.loadLevel(1);
    const gate = boot.gates.get('l1-gate-sluice');
    const gatePos = gate.getSnapshot();
    const gateScreen = boot.camera.worldToScreen(gatePos.x, gatePos.y);

    // Stand near gate and hover -> pointer; pause -> cursor resets cleanly even over gate position!
    boot.player.setPosition(gatePos.x, gatePos.y);
    env.emitCanvas('pointermove', { clientX: gateScreen.x, clientY: gateScreen.y });
    assert.equal(env.fakeCanvas.style.cursor, CURSOR_TYPES.POINTER);

    boot.game.pause();
    assert.equal(env.fakeCanvas.style.cursor, CURSOR_TYPES.DEFAULT);

    // Re-hovering gate coordinates behind PAUSED dimmer stays default (world clicks blocked)
    env.emitCanvas('pointermove', { clientX: gateScreen.x, clientY: gateScreen.y });
    if (
      gateScreen.y < getPauseOverlayLayout(960, 540).panel.y ||
      gateScreen.y > getPauseOverlayLayout(960, 540).panel.y + getPauseOverlayLayout(960, 540).panel.height
    ) {
      assert.equal(env.fakeCanvas.style.cursor, CURSOR_TYPES.DEFAULT);
    }

    // Hover Pause buttons & Pause audio pill -> pointer
    const pauseLayout = getPauseOverlayLayout(960, 540);
    for (const btnId of [PAUSE_BUTTON_IDS.RESUME, PAUSE_BUTTON_IDS.RESTART, PAUSE_BUTTON_IDS.MAIN_MENU]) {
      const pt = centerOf(pauseLayout.buttons.find((b) => b.id === btnId));
      env.emitCanvas('pointermove', { clientX: pt.x, clientY: pt.y });
      assert.equal(env.fakeCanvas.style.cursor, CURSOR_TYPES.POINTER);
    }
    const audioPillPt = centerOf(getAudioHudLayout(GAME_CONFIG));
    env.emitCanvas('pointermove', { clientX: audioPillPt.x, clientY: audioPillPt.y });
    assert.equal(env.fakeCanvas.style.cursor, CURSOR_TYPES.POINTER);

    // Complete Level 1 -> Victory overlay buttons -> pointer; outside -> default
    boot.game.resume();
    boot.input.handleKeyDown('Space', false);
    for (let i = 0; i < 120; i += 1) boot.game.step(1 / 60);
    boot.input.handleKeyUp('Space');
    boot.gates.open('l1-gate-sluice');
    for (let i = 0; i < 60 * 15; i += 1) boot.game.step(1 / 60);
    boot.player.setPosition(480, 340);
    boot.game.step(1 / 60);
    boot.interaction.interactWith('l1-turbine-core');
    boot.game.step(1 / 60);
    assert.equal(boot.puzzle.isCompleted(), true);

    const victoryLayout = getTerminalOverlayLayout(960, 540, {
      outcome: 'victory',
      hasMainMenu: true,
      isCampaign: true,
      hasNextChamber: true,
      nextLevelUnlocked: true,
      currentLevel: 1
    });
    const nextBtnPt = centerOf(victoryLayout.buttons.find((b) => b.id === TERMINAL_BUTTON_IDS.NEXT_CHAMBER));
    env.emitCanvas('pointermove', { clientX: nextBtnPt.x, clientY: nextBtnPt.y });
    assert.equal(env.fakeCanvas.style.cursor, CURSOR_TYPES.POINTER);
    env.emitCanvas('pointermove', { clientX: audioPillPt.x, clientY: audioPillPt.y });
    assert.equal(env.fakeCanvas.style.cursor, CURSOR_TYPES.POINTER);
    env.emitCanvas('pointermove', { clientX: 40, clientY: 40 });
    assert.equal(env.fakeCanvas.style.cursor, CURSOR_TYPES.DEFAULT);

    // Fail Level 4 -> Failure overlay Restart & Main Menu buttons -> pointer
    boot.loadLevel(4);
    boot.input.handleKeyDown('Space', false);
    for (let i = 0; i < 900 && !boot.puzzle.isFailed(); i += 1) boot.game.step(1 / 60);
    boot.input.handleKeyUp('Space');
    assert.equal(boot.puzzle.isFailed(), true);

    const failLayout = getTerminalOverlayLayout(960, 540, {
      outcome: 'failure',
      hasMainMenu: true,
      isCampaign: true,
      currentLevel: 4
    });
    const failRestartPt = centerOf(failLayout.buttons.find((b) => b.id === TERMINAL_BUTTON_IDS.RESTART));
    env.emitCanvas('pointermove', { clientX: failRestartPt.x, clientY: failRestartPt.y });
    assert.equal(env.fakeCanvas.style.cursor, CURSOR_TYPES.POINTER);
    env.emitCanvas('pointermove', { clientX: 40, clientY: 40 });
    assert.equal(env.fakeCanvas.style.cursor, CURSOR_TYPES.DEFAULT);

    boot.destroy();
  });
});

test('Cursor respects gate proximity/disabled states, CSS-scaled canvas coordinates, canvas leave/blur/hide, and zero listener leaks', () => {
  withMockRaf(() => {
    // CSS-scaled 480x270 canvas positioned at client offset (100, 50)
    const scaledRect = { left: 100, top: 50, width: 480, height: 270 };
    const env = createInteractiveDomEnv({ rect: scaledRect });

    const boot = bootstrapGame({
      doc: env.fakeDoc,
      win: env.fakeWin,
      startInMenu: false
    });

    const initialListeners = env.getListenerCounts();
    assert.equal(initialListeners.canvasMove, 1);
    assert.equal(initialListeners.canvasLeave, 1);

    const gate = boot.gates.get('demo-gate-upper');
    const gatePos = gate.getSnapshot();
    const screenPt = boot.camera.worldToScreen(gatePos.x, gatePos.y);
    const toClient = (pt) => ({
      clientX: scaledRect.left + (pt.x / GAME_CONFIG.canvasWidth) * scaledRect.width,
      clientY: scaledRect.top + (pt.y / GAME_CONFIG.canvasHeight) * scaledRect.height
    });

    // Player starts far from demo-gate-upper -> hovering scaled gate stays default (out-of-range)
    const gateClient = toClient(screenPt);
    env.emitCanvas('pointermove', gateClient);
    assert.equal(env.fakeCanvas.style.cursor, CURSOR_TYPES.DEFAULT);

    // Move player into gate range and step without moving mouse -> cursor updates to pointer
    boot.player.setPosition(gatePos.x, gatePos.y + 30);
    boot.game.step(1 / 60);
    assert.equal(env.fakeCanvas.style.cursor, CURSOR_TYPES.POINTER);

    // Disabling gate resets cursor to default immediately
    boot.gates.setEnabled('demo-gate-upper', false);
    assert.equal(env.fakeCanvas.style.cursor, CURSOR_TYPES.DEFAULT);
    boot.gates.setEnabled('demo-gate-upper', true);
    assert.equal(env.fakeCanvas.style.cursor, CURSOR_TYPES.POINTER);

    // Leaving canvas resets cursor to default immediately
    env.emitCanvas('pointerleave');
    assert.equal(env.fakeCanvas.style.cursor, CURSOR_TYPES.DEFAULT);

    // Re-enter audio pill using scaled client coords -> pointer, then tab hidden resets to default
    const pillClient = toClient(centerOf(getAudioHudLayout(GAME_CONFIG)));
    env.emitCanvas('pointermove', pillClient);
    assert.equal(env.fakeCanvas.style.cursor, CURSOR_TYPES.POINTER);

    env.setHidden(true);
    env.emitDocument('visibilitychange');
    assert.equal(env.fakeCanvas.style.cursor, CURSOR_TYPES.DEFAULT);
    env.setHidden(false);

    // Window blur resets cursor to default
    env.emitCanvas('pointermove', pillClient);
    assert.equal(env.fakeCanvas.style.cursor, CURSOR_TYPES.POINTER);
    env.emitWindow('blur');
    assert.equal(env.fakeCanvas.style.cursor, CURSOR_TYPES.DEFAULT);

    // Repeated transitions create 0 extra DOM listeners
    for (let i = 0; i < 4; i += 1) {
      boot.game.pause();
      boot.game.resume();
      boot.game.enterMenu({ startLoop: true });
      boot.menu.openLevelSelect();
      boot.loadLevel(1);
    }
    assert.deepEqual(env.getListenerCounts(), initialListeners);

    boot.destroy();
    assert.deepEqual(env.getListenerCounts(), {
      winKeydown: 0,
      winBlur: 0,
      canvasMove: 0,
      canvasLeave: 0,
      docVisibility: 0
    });
    assert.equal(env.fakeCanvas.style.cursor, CURSOR_TYPES.DEFAULT);
  });
});
