import test from 'node:test';
import assert from 'node:assert/strict';

import { GAME_CONFIG, GAME_MODES } from '../src/core/index.js';
import { CAMPAIGN_LEVELS } from '../src/levels/index.js';
import { PUZZLE_STATUS } from '../src/systems/puzzle.js';
import {
  MENU_BUTTON_IDS,
  MENU_SCREENS,
  PAUSE_BUTTON_IDS,
  TERMINAL_BUTTON_IDS,
  getPauseOverlayLayout,
  getTerminalOverlayLayout,
  hitTestTerminalOverlayButton,
  resolveTerminalOverlayContext
} from '../src/ui/index.js';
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
  const drawnTexts = [];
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
      fillText: (text, x, y) => {
        drawnTexts.push({ text: String(text), x, y });
      },
      measureText: (text) => ({ width: String(text ?? '').length * 6.2 }),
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

  return { fakeDoc, fakeWin, drawnTexts };
}

function withCountingRaf(fn) {
  const prevRaf = globalThis.requestAnimationFrame;
  const prevCancelRaf = globalThis.cancelAnimationFrame;
  let nextId = 1;
  const scheduled = new Map();

  globalThis.requestAnimationFrame = (cb) => {
    const id = nextId++;
    scheduled.set(id, cb);
    return id;
  };
  globalThis.cancelAnimationFrame = (id) => {
    scheduled.delete(id);
  };

  try {
    return fn({
      getActiveCount: () => scheduled.size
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

function clickCanvasAt(boot, x, y) {
  boot.input.handlePointerMove(x, y, true);
  boot.input.handlePointerDown(0, x, y, true);
  boot.game.step(1 / 60);
  boot.input.handlePointerUp(0, x, y, true);
}

function centerOf(btn) {
  return { x: btn.x + btn.width * 0.5, y: btn.y + btn.height * 0.5 };
}

function solveActiveCampaignLevel(boot) {
  const walkPatrol = (tx, ty) => {
    for (let i = 0; i < 600; i += 1) {
      const p = boot.player.getPosition();
      const dx = tx - p.x;
      const dy = ty - p.y;
      if (Math.hypot(dx, dy) <= 10) break;
      const wx = Math.abs(dx) > 4 ? (dx > 0 ? 'KeyD' : 'KeyA') : null;
      const wy = Math.abs(dy) > 4 ? (dy > 0 ? 'KeyS' : 'KeyW') : null;
      if (wx) boot.input.handleKeyDown(wx, false);
      if (wy) boot.input.handleKeyDown(wy, false);
      boot.game.step(1 / 60);
      if (wx) boot.input.handleKeyUp(wx);
      if (wy) boot.input.handleKeyUp(wy);
    }
  };

  const levelNum = boot.levelLoader.getCurrentLevel().number;
  if (levelNum === 1) {
    boot.input.handleKeyDown('Space', false);
    for (let i = 0; i < 60 * 2; i += 1) boot.game.step(1 / 60);
    boot.input.handleKeyUp('Space');
    boot.gates.open('l1-gate-sluice');
    for (let i = 0; i < 60 * 15; i += 1) boot.game.step(1 / 60);
    boot.player.setPosition(480, 340);
    boot.game.step(1 / 60);
    boot.interaction.interactWith('l1-turbine-core');
  } else if (levelNum === 2) {
    boot.gates.open('l2-gate-west');
    boot.gates.open('l2-gate-east');
    boot.input.handleKeyDown('Space', false);
    walkPatrol(960, 500);
    boot.input.handleKeyUp('Space');
    const loop = [
      [960, 200],
      [320, 200],
      [320, 500],
      [960, 500]
    ];
    for (let i = 0; i < 12; i += 1) {
      if (boot.puzzle.getObjective('equalize-conduits').status === 'completed') break;
      walkPatrol(loop[i % loop.length][0], loop[i % loop.length][1]);
    }
    walkPatrol(640, 540);
    boot.interaction.interactWith('l2-exit-valve');
  } else if (levelNum === 3) {
    const loop = [
      [1040, 540],
      [1040, 200],
      [320, 200],
      [320, 540]
    ];
    boot.gates.open('l3-gate-west');
    for (let i = 0; i < 12; i += 1) {
      if (boot.puzzle.getObjective('balance-west-counterweight').status === 'completed') break;
      walkPatrol(loop[i % loop.length][0], loop[i % loop.length][1]);
    }
    boot.gates.open('l3-gate-east');
    for (let i = 0; i < 12; i += 1) {
      if (boot.puzzle.getObjective('balance-east-counterweight').status === 'completed') break;
      walkPatrol(loop[(i + 2) % loop.length][0], loop[(i + 2) % loop.length][1]);
    }
    boot.gates.open('l3-gate-sump');
    boot.input.handleKeyDown('Space', false);
    for (let i = 0; i < 16; i += 1) {
      if (
        boot.puzzle.getObjective('stabilize-counterweights').status === 'completed' &&
        boot.flywheel.getEnergy() >= 55
      ) {
        break;
      }
      walkPatrol(loop[i % loop.length][0], loop[i % loop.length][1]);
    }
    boot.input.handleKeyUp('Space');
    walkPatrol(1080, 360);
    boot.interaction.interactWith('l3-vault-exit');
  } else if (levelNum === 4) {
    boot.gates.open('l4-gate-west');
    boot.gates.open('l4-gate-east');
    boot.input.handleKeyDown('Space', false);
    walkPatrol(900, 540);
    boot.input.handleKeyUp('Space');
    walkPatrol(900, 200);
    walkPatrol(380, 200);
    boot.input.handleKeyDown('Space', false);
    walkPatrol(380, 560);
    boot.input.handleKeyUp('Space');
    const loop = [
      [900, 560],
      [900, 220],
      [380, 220],
      [380, 560]
    ];
    for (let i = 0; i < 16; i += 1) {
      if (
        boot.puzzle.getObjective('equalize-foundry-basins').status === 'completed' &&
        boot.flywheel.getEnergy() >= 90
      ) {
        break;
      }
      const [wx, wy] = loop[i % loop.length];
      if (boot.flywheel.getEnergy() < 90 && boot.torque.getSnapshot().instability < 30) {
        boot.input.handleKeyDown('Space', false);
        walkPatrol(wx, wy);
        boot.input.handleKeyUp('Space');
      } else {
        walkPatrol(wx, wy);
      }
    }
    walkPatrol(640, 560);
    boot.interaction.interactWith('l4-foundry-lock');
  } else if (levelNum === 5) {
    boot.gates.open('l5-gate-west');
    walkPatrol(1240, 620);
    walkPatrol(1240, 200);
    boot.gates.open('l5-gate-east');
    walkPatrol(420, 200);
    walkPatrol(420, 560);
    boot.gates.open('l5-gate-condenser');

    boot.input.handleKeyDown('Space', false);
    walkPatrol(980, 560);
    boot.input.handleKeyUp('Space');
    walkPatrol(980, 200);
    walkPatrol(420, 200);
    boot.input.handleKeyDown('Space', false);
    walkPatrol(420, 540);
    boot.input.handleKeyUp('Space');
    walkPatrol(980, 540);
    boot.input.handleKeyDown('Space', false);
    walkPatrol(980, 220);
    boot.input.handleKeyUp('Space');
    while (boot.flywheel.getEnergy() < 90) {
      boot.input.handleKeyDown('Space', false);
      walkPatrol(720, 220);
      boot.input.handleKeyUp('Space');
    }
    walkPatrol(720, 470);
    boot.interaction.interactWith('l5-dynamo-core');
  }
}

test('Pause overlay provides RESUME, RESTART CHAMBER, and MAIN MENU while preserving progress and blocking world clicks', () => {
  withCountingRaf((raf) => {
    const env = createFakeDomEnv();
    const storage = createMemoryStorage({
      'dynamo-clepsydra:progression': JSON.stringify({
        version: 1,
        unlockedLevel: 3,
        completedLevels: [1, 2]
      })
    });

    const boot = bootstrapGame({
      doc: env.fakeDoc,
      win: env.fakeWin,
      levels: CAMPAIGN_LEVELS,
      progressionOptions: { storage },
      startInMenu: true
    });

    // Navigate to Level Select first so returning to menu later verifies TITLE reset
    boot.menu.openLevelSelect();
    assert.equal(boot.menu.getSnapshot().screen, MENU_SCREENS.LEVEL_SELECT);

    // Launch Level 2
    const lvl2Btn = boot.menu.getLayout().buttons.find((b) => b.levelNumber === 2);
    const l2Pt = centerOf(lvl2Btn);
    clickCanvasAt(boot, l2Pt.x, l2Pt.y);
    assert.equal(boot.state.getMode(), GAME_MODES.RUNNING);
    assert.equal(boot.levelLoader.getCurrentLevel().number, 2);

    // Charge flywheel to test RESUME preserves and RESTART clears only chamber state
    boot.input.handleKeyDown('Space', false);
    for (let i = 0; i < 60; i += 1) boot.game.step(1 / 60);
    boot.input.handleKeyUp('Space');
    assert.ok(boot.flywheel.getEnergy() > 0);

    // Pause -> verify all 3 Pause buttons render inside 960x540
    boot.game.pause();
    assert.equal(boot.state.getMode(), GAME_MODES.PAUSED);
    const pauseLayout = getPauseOverlayLayout(960, 540);
    assert.deepEqual(
      pauseLayout.buttons.map((b) => b.id),
      [PAUSE_BUTTON_IDS.RESUME, PAUSE_BUTTON_IDS.RESTART, PAUSE_BUTTON_IDS.MAIN_MENU]
    );
    assert.ok(pauseLayout.panel.y >= 0 && pauseLayout.panel.y + pauseLayout.panel.height <= 540);

    // Test RESUME button
    const resumePt = centerOf(pauseLayout.buttons[0]);
    clickCanvasAt(boot, resumePt.x, resumePt.y);
    assert.equal(boot.state.getMode(), GAME_MODES.RUNNING);
    assert.ok(boot.flywheel.getEnergy() > 0);

    // Place a test gate directly under MAIN MENU button center to verify pointer click cannot leak
    const mainMenuBtn = pauseLayout.buttons[2];
    const mmScreenPt = centerOf(mainMenuBtn);
    const mmWorldPt = boot.camera.screenToWorld(mmScreenPt.x, mmScreenPt.y);
    boot.siphons.register({
      id: 'pause-bleed-siphon',
      sourceId: 'l2-vessel-west',
      destinationId: 'l2-vessel-east',
      flowRate: 5,
      enabled: false
    });
    boot.gates.register({
      id: 'pause-bleed-gate',
      x: mmWorldPt.x,
      y: mmWorldPt.y,
      siphonId: 'pause-bleed-siphon',
      open: false,
      enabled: true
    });
    boot.player.setPosition(mmWorldPt.x, mmWorldPt.y);
    boot.game.step(1 / 60);

    // Test RESTART CHAMBER button -> resets chamber energy to Level 2's initial 10, keeps progression [1, 2]
    boot.game.pause();
    const restartPt = centerOf(pauseLayout.buttons[1]);
    clickCanvasAt(boot, restartPt.x, restartPt.y);
    assert.equal(boot.state.getMode(), GAME_MODES.RUNNING);
    assert.equal(boot.flywheel.getEnergy(), CAMPAIGN_LEVELS[1].flywheel.initialEnergy);
    assert.deepEqual(boot.progression.getSnapshot().completedLevels, [1, 2]);
    assert.equal(boot.progression.getSnapshot().unlockedLevel, 3);

    // Test MAIN MENU button -> enters MENU on TITLE screen, preserves progress & pauses audio, no gate leak
    boot.game.pause();
    clickCanvasAt(boot, mmScreenPt.x, mmScreenPt.y);

    assert.equal(boot.state.getMode(), GAME_MODES.MENU);
    assert.equal(boot.menu.getSnapshot().screen, MENU_SCREENS.TITLE);
    assert.equal(boot.menu.getSnapshot().hoveredButtonId, null);
    assert.equal(boot.audio.isPaused(), true);
    assert.equal(boot.game.isLoopRunning(), true);
    assert.equal(raf.getActiveCount(), 1);
    assert.equal(boot.gates.get('pause-bleed-gate').isOpen(), false);
    assert.deepEqual(JSON.parse(storage.getItem('dynamo-clepsydra:progression')).completedLevels, [
      1,
      2
    ]);

    // R, ESC, P cannot pause or restart while in MENU
    const prevTicks = boot.state.getSnapshot().time.tickCount;
    boot.input.handleKeyDown('KeyR', false);
    boot.input.handleKeyDown('Escape', false);
    boot.input.handleKeyDown('KeyP', false);
    boot.game.step(1 / 60);
    assert.equal(boot.state.getMode(), GAME_MODES.MENU);
    assert.equal(boot.state.getSnapshot().time.tickCount, prevTicks);

    boot.destroy();
  });
});

test('Full 5-level progression through Victory Next Chamber, Level 5 Campaign Completion, Replay, and Failure overlays works end-to-end', () => {
  withCountingRaf((raf) => {
    const env = createFakeDomEnv();
    const storage = createMemoryStorage();

    const boot = bootstrapGame({
      doc: env.fakeDoc,
      win: env.fakeWin,
      levels: CAMPAIGN_LEVELS,
      progressionOptions: { storage },
      startInMenu: true
    });

    const baselineListeners = boot.events.listenerCount('puzzle:completed');

    // Start Campaign (Level 1)
    boot.menu.activateButton(MENU_BUTTON_IDS.START_CAMPAIGN);
    assert.equal(boot.levelLoader.getCurrentLevel().number, 1);

    // Level 1 -> solve -> Victory overlay offers NEXT CHAMBER (CH 2), REPLAY CHAMBER, MAIN MENU
    solveActiveCampaignLevel(boot);
    assert.equal(boot.puzzle.isCompleted(), true);
    assert.equal(boot.progression.getSnapshot().unlockedLevel, 2);

    const ctx1 = resolveTerminalOverlayContext(boot.state.getSnapshot());
    assert.equal(ctx1.hasNextChamber, true);
    assert.equal(ctx1.nextLevelUnlocked, true);
    assert.equal(ctx1.isCampaignVictory, false);

    const layout1 = getTerminalOverlayLayout(960, 540, ctx1);
    assert.deepEqual(
      layout1.buttons.map((b) => b.id),
      [TERMINAL_BUTTON_IDS.NEXT_CHAMBER, TERMINAL_BUTTON_IDS.RESTART, TERMINAL_BUTTON_IDS.MAIN_MENU]
    );
    assert.equal(layout1.buttons[0].shortcut, 'CH 2');

    // Pressing KeyR on Level 1 victory restarts ONLY Level 1 (does not skip to Level 2!)
    boot.input.handleKeyDown('KeyR', false);
    boot.game.step(1 / 60);
    boot.input.handleKeyUp('KeyR');
    assert.equal(boot.levelLoader.getCurrentLevel().number, 1);
    assert.equal(boot.puzzle.isCompleted(), false);
    assert.deepEqual(boot.progression.getSnapshot().completedLevels, [1]);

    // Solve Level 1 again -> click NEXT CHAMBER -> advances cleanly to Level 2
    solveActiveCampaignLevel(boot);
    const next1Pt = centerOf(layout1.buttons[0]);
    clickCanvasAt(boot, next1Pt.x, next1Pt.y);
    assert.equal(boot.levelLoader.getCurrentLevel().number, 2);
    assert.equal(boot.state.getMode(), GAME_MODES.RUNNING);

    // Trigger Failure on Level 2 via Trailing Shadow -> Failure overlay displays CHAMBER FAILED + RESTART + MAIN MENU
    for (let i = 0; i < 60 * 3; i += 1) {
      boot.input.handleKeyDown('KeyD', false);
      boot.game.step(1 / 60);
      boot.input.handleKeyUp('KeyD');
    }
    for (let i = 0; i < 60 * 5; i += 1) {
      boot.input.handleKeyDown('KeyA', false);
      boot.game.step(1 / 60);
      boot.input.handleKeyUp('KeyA');
      if (boot.puzzle.isFailed()) break;
    }
    assert.equal(boot.puzzle.getSnapshot().status, PUZZLE_STATUS.FAILED);

    env.drawnTexts.length = 0;
    boot.game.render(0);
    assert.equal(env.drawnTexts.some((t) => t.text === 'CHAMBER FAILED'), true);
    assert.equal(env.drawnTexts.some((t) => t.text === 'RESTART CHAMBER'), true);
    assert.equal(env.drawnTexts.some((t) => t.text === 'MAIN MENU'), true);

    // Test Failure -> MAIN MENU preserves Level 1 completion & Level 2 unlock, then Continue Campaign resumes Level 2
    const failCtx = resolveTerminalOverlayContext(boot.state.getSnapshot());
    const failLayout = getTerminalOverlayLayout(960, 540, failCtx);
    const failMenuPt = centerOf(failLayout.buttons[1]);
    clickCanvasAt(boot, failMenuPt.x, failMenuPt.y);

    assert.equal(boot.state.getMode(), GAME_MODES.MENU);
    assert.equal(boot.menu.getSnapshot().screen, MENU_SCREENS.TITLE);
    assert.deepEqual(boot.progression.getSnapshot().completedLevels, [1]);
    assert.equal(boot.progression.getSnapshot().unlockedLevel, 2);

    // Continue Campaign returns to Level 2 -> trigger failure again -> test Failure RESTART CHAMBER button
    boot.menu.activateButton(MENU_BUTTON_IDS.CONTINUE_CAMPAIGN);
    assert.equal(boot.levelLoader.getCurrentLevel().number, 2);
    boot.player.setPosition(800, 360);
    for (let i = 0; i < 60 * 5; i += 1) {
      boot.game.step(1 / 60);
      if (boot.puzzle.isFailed()) break;
    }
    assert.equal(boot.puzzle.isFailed(), true);
    const failRestartPt = centerOf(failLayout.buttons[0]);
    clickCanvasAt(boot, failRestartPt.x, failRestartPt.y);
    assert.equal(boot.state.getMode(), GAME_MODES.RUNNING);
    assert.equal(boot.puzzle.isFailed(), false);
    assert.equal(boot.levelLoader.getCurrentLevel().number, 2);

    // Progress sequentially Levels 2 -> 3 -> 4 -> 5 via NEXT CHAMBER
    for (const expectedNext of [3, 4, 5]) {
      solveActiveCampaignLevel(boot);
      const vCtx = resolveTerminalOverlayContext(boot.state.getSnapshot());
      assert.equal(vCtx.hasNextChamber, true);
      const vLayout = getTerminalOverlayLayout(960, 540, vCtx);
      const nextPt = centerOf(vLayout.buttons[0]);
      clickCanvasAt(boot, nextPt.x, nextPt.y);
      assert.equal(boot.levelLoader.getCurrentLevel().number, expectedNext);
      assert.equal(boot.state.getMode(), GAME_MODES.RUNNING);
    }

    // Solve Level 5 -> Distinct CAMPAIGN COMPLETED screen without NEXT CHAMBER
    solveActiveCampaignLevel(boot);
    assert.equal(boot.puzzle.isCompleted(), true);
    assert.equal(boot.progression.getSnapshot().campaignCompleted, true);
    assert.deepEqual(boot.progression.getSnapshot().completedLevels, [1, 2, 3, 4, 5]);

    const finalCtx = resolveTerminalOverlayContext(boot.state.getSnapshot());
    assert.equal(finalCtx.isCampaignVictory, true);
    assert.equal(finalCtx.hasNextChamber, false);

    const finalLayout = getTerminalOverlayLayout(960, 540, finalCtx);
    assert.deepEqual(
      finalLayout.buttons.map((b) => b.id),
      [TERMINAL_BUTTON_IDS.RESTART, TERMINAL_BUTTON_IDS.MAIN_MENU]
    );
    assert.equal(finalLayout.buttons.some((b) => b.id === TERMINAL_BUTTON_IDS.NEXT_CHAMBER), false);

    env.drawnTexts.length = 0;
    boot.game.render(0);
    assert.equal(env.drawnTexts.some((t) => t.text === 'CAMPAIGN COMPLETED'), true);
    assert.equal(
      env.drawnTexts.some((t) => t.text === 'THE HEART OF THE DYNAMO IS STABLE'),
      true
    );
    assert.equal(env.drawnTexts.some((t) => t.text === 'REPLAY FINAL CHAMBER'), true);
    assert.equal(env.drawnTexts.some((t) => t.text === 'NEXT CHAMBER'), false);

    // Click REPLAY FINAL CHAMBER -> replays Level 5 while preserving all [1..5] completed records
    const replay5Pt = centerOf(finalLayout.buttons[0]);
    clickCanvasAt(boot, replay5Pt.x, replay5Pt.y);
    assert.equal(boot.levelLoader.getCurrentLevel().number, 5);
    assert.equal(boot.puzzle.isCompleted(), false);
    assert.deepEqual(boot.progression.getSnapshot().completedLevels, [1, 2, 3, 4, 5]);

    // Solve Level 5 again and click MAIN MENU -> returns cleanly to TITLE preserving saved campaign progress
    solveActiveCampaignLevel(boot);
    const mainMenu5Pt = centerOf(finalLayout.buttons[1]);
    clickCanvasAt(boot, mainMenu5Pt.x, mainMenu5Pt.y);
    assert.equal(boot.state.getMode(), GAME_MODES.MENU);
    assert.equal(boot.menu.getSnapshot().screen, MENU_SCREENS.TITLE);
    assert.equal(boot.menu.getSnapshot().campaignCompleted, true);

    const persisted = JSON.parse(storage.getItem('dynamo-clepsydra:progression'));
    assert.deepEqual(persisted, {
      version: 1,
      unlockedLevel: 5,
      completedLevels: [1, 2, 3, 4, 5]
    });
    assert.equal(raf.getActiveCount(), 1);
    assert.equal(boot.events.listenerCount('puzzle:completed'), baselineListeners);

    boot.destroy();
    assert.equal(raf.getActiveCount(), 0);
  });
});

test('Next-level guard blocks locked levels and default no-argument bootstrapGame remains unaffected', () => {
  // 1. Locked NEXT CHAMBER is non-clickable in hitTest & resolveTerminalOverlayContext
  const lockedCtx = {
    outcome: 'victory',
    hasMainMenu: true,
    isCampaign: true,
    isCampaignVictory: false,
    hasNextChamber: true,
    nextLevelUnlocked: false,
    currentLevel: 1
  };
  const lockedLayout = getTerminalOverlayLayout(960, 540, lockedCtx);
  const lockedNextBtn = lockedLayout.buttons[0];
  assert.equal(lockedNextBtn.id, TERMINAL_BUTTON_IDS.NEXT_CHAMBER);
  assert.equal(lockedNextBtn.disabled, true);
  assert.equal(
    hitTestTerminalOverlayButton(
      lockedNextBtn.x + 10,
      lockedNextBtn.y + 10,
      GAME_CONFIG,
      lockedLayout
    ),
    null
  );

  // 2. Default demo bootstrapGame() still starts DEFAULT_DEMO_PUZZLE in RUNNING mode
  withCountingRaf(() => {
    const env = createFakeDomEnv();
    const demoBoot = bootstrapGame({ doc: env.fakeDoc, win: env.fakeWin });
    assert.equal(demoBoot.state.getMode(), GAME_MODES.RUNNING);
    assert.equal(demoBoot.puzzle.getSnapshot().id, DEFAULT_DEMO_PUZZLE.id);
    demoBoot.destroy();
  });
});
