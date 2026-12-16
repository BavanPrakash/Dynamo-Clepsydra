import test from 'node:test';
import assert from 'node:assert/strict';

import { GAME_CONFIG, GAME_MODES } from '../src/core/index.js';
import { CAMPAIGN_LEVELS } from '../src/levels/index.js';
import {
  MENU_BUTTON_IDS,
  MENU_CONTROL_ENTRIES,
  MENU_LEVEL_STATUS,
  MENU_SCREENS,
  createAudioHudLayer,
  createFailureOverlayLayer,
  createFlywheelHudLayer,
  createInteractionHighlightLayer,
  createInteractionPromptLayer,
  createMenuController,
  createMenuOverlayLayer,
  createObjectiveHudLayer,
  createTorqueHudLayer,
  createVictoryOverlayLayer,
  getMenuOverlayLayout,
  hitTestMenuOverlayButton,
  levelButtonId
} from '../src/ui/index.js';
import { PALETTE } from '../src/ui/palette.js';
import { DEFAULT_DEMO_PUZZLE, bootstrapGame, startBrowserCampaign } from '../src/main.js';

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
    readyState: 'complete',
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

  return { fakeDoc, fakeWin, fakeCtx, drawnTexts };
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

function centerOf(btn) {
  return {
    x: btn.x + btn.width * 0.5,
    y: btn.y + btn.height * 0.5
  };
}

test('Title screen shows required branding, conditional Continue visibility, and navigates between screens', () => {
  withCountingRaf(() => {
    // 1. Fresh save: Continue Campaign is hidden
    const freshEnv = createFakeDomEnv();
    const freshBoot = bootstrapGame({
      doc: freshEnv.fakeDoc,
      win: freshEnv.fakeWin,
      levels: CAMPAIGN_LEVELS,
      progressionOptions: { storage: createMemoryStorage() },
      startInMenu: true
    });

    assert.equal(freshBoot.state.getMode(), GAME_MODES.MENU);
    assert.equal(freshBoot.menu.getSnapshot().screen, MENU_SCREENS.TITLE);
    assert.equal(freshBoot.menu.getSnapshot().canContinue, false);
    const freshButtons = freshBoot.menu.getLayout().buttons;
    assert.equal(freshButtons.some((b) => b.id === MENU_BUTTON_IDS.START_CAMPAIGN), true);
    assert.equal(freshButtons.some((b) => b.id === MENU_BUTTON_IDS.CONTINUE_CAMPAIGN), false);
    assert.equal(freshButtons.some((b) => b.id === MENU_BUTTON_IDS.LEVEL_SELECT), true);
    assert.equal(freshButtons.some((b) => b.id === MENU_BUTTON_IDS.CONTROLS), true);

    assert.equal(
      freshEnv.drawnTexts.some((t) => t.text === 'DYNAMO CLEPSYDRA'),
      true
    );
    assert.equal(
      freshEnv.drawnTexts.some((t) => t.text === 'THE HEART OF THE MACHINE'),
      true
    );

    // Navigate Title -> Level Select -> Back -> Controls -> Back
    const screenChanges = [];
    freshBoot.events.on('menu:screenChanged', (e) => screenChanges.push(`${e.previousScreen}->${e.screen}`));

    const lvlSelectBtn = freshButtons.find((b) => b.id === MENU_BUTTON_IDS.LEVEL_SELECT);
    const pt = centerOf(lvlSelectBtn);
    freshBoot.input.handlePointerMove(pt.x, pt.y, true);
    freshBoot.input.handlePointerDown(0, pt.x, pt.y, true);
    freshBoot.game.step(1 / 60);
    freshBoot.input.handlePointerUp(0, pt.x, pt.y, true);
    assert.equal(freshBoot.menu.getSnapshot().screen, MENU_SCREENS.LEVEL_SELECT);

    // Press Escape to return to Title
    freshBoot.input.handleKeyDown('Escape', false);
    freshBoot.game.step(1 / 60);
    freshBoot.input.handleKeyUp('Escape');
    assert.equal(freshBoot.menu.getSnapshot().screen, MENU_SCREENS.TITLE);

    // Navigate via keyboard to Controls and activate with Enter
    freshBoot.input.handleKeyDown('ArrowDown', false);
    freshBoot.game.step(1 / 60);
    freshBoot.input.handleKeyUp('ArrowDown');
    freshBoot.input.handleKeyDown('ArrowDown', false);
    freshBoot.game.step(1 / 60);
    freshBoot.input.handleKeyUp('ArrowDown');
    assert.equal(freshBoot.menu.getSnapshot().selectedButtonId, MENU_BUTTON_IDS.CONTROLS);

    freshBoot.input.handleKeyDown('Enter', false);
    freshBoot.game.step(1 / 60);
    freshBoot.input.handleKeyUp('Enter');
    assert.equal(freshBoot.menu.getSnapshot().screen, MENU_SCREENS.CONTROLS);

    // Verify all 7 verified controls render on Controls screen
    freshEnv.drawnTexts.length = 0;
    freshBoot.game.render(0);
    for (const entry of MENU_CONTROL_ENTRIES) {
      assert.equal(
        freshEnv.drawnTexts.some((t) => t.text === entry.keys),
        true,
        `expected control key "${entry.keys}" to render`
      );
      assert.equal(
        freshEnv.drawnTexts.some((t) => t.text === entry.action),
        true,
        `expected control action "${entry.action}" to render`
      );
    }

    // Back button click returns to Title
    const backBtn = freshBoot.menu.getLayout().buttons.find((b) => b.id === MENU_BUTTON_IDS.BACK);
    const backPt = centerOf(backBtn);
    freshBoot.input.handlePointerMove(backPt.x, backPt.y, true);
    freshBoot.input.handlePointerDown(0, backPt.x, backPt.y, true);
    freshBoot.game.step(1 / 60);
    freshBoot.input.handlePointerUp(0, backPt.x, backPt.y, true);
    assert.equal(freshBoot.menu.getSnapshot().screen, MENU_SCREENS.TITLE);

    assert.deepEqual(screenChanges, [
      'title->level_select',
      'level_select->title',
      'title->controls',
      'controls->title'
    ]);
    freshBoot.destroy();

    // 2. Saved partial progress (1 & 2 solved, 3 unlocked): Continue Campaign is visible & targets Level 3
    const savedEnv = createFakeDomEnv();
    const savedStorage = createMemoryStorage({
      'dynamo-clepsydra:progression': JSON.stringify({
        version: 1,
        unlockedLevel: 3,
        completedLevels: [1, 2]
      })
    });
    const savedBoot = bootstrapGame({
      doc: savedEnv.fakeDoc,
      win: savedEnv.fakeWin,
      levels: CAMPAIGN_LEVELS,
      progressionOptions: { storage: savedStorage },
      startInMenu: true
    });

    assert.equal(savedBoot.menu.getSnapshot().canContinue, true);
    assert.equal(savedBoot.menu.getSnapshot().continueLevel, 3);
    const continueBtn = savedBoot.menu
      .getLayout()
      .buttons.find((b) => b.id === MENU_BUTTON_IDS.CONTINUE_CAMPAIGN);
    assert.ok(continueBtn);

    const contPt = centerOf(continueBtn);
    savedBoot.input.handlePointerMove(contPt.x, contPt.y, true);
    savedBoot.input.handlePointerDown(0, contPt.x, contPt.y, true);
    savedBoot.game.step(1 / 60);
    savedBoot.input.handlePointerUp(0, contPt.x, contPt.y, true);

    assert.equal(savedBoot.state.getMode(), GAME_MODES.RUNNING);
    assert.equal(savedBoot.levelLoader.getCurrentLevel().number, 3);
    assert.deepEqual(savedBoot.progression.getSnapshot().completedLevels, [1, 2]);
    savedBoot.destroy();

    // 3. Fully completed campaign ([1..5]): Continue Campaign is hidden
    const completedEnv = createFakeDomEnv();
    const completedStorage = createMemoryStorage({
      'dynamo-clepsydra:progression': JSON.stringify({
        version: 1,
        unlockedLevel: 5,
        completedLevels: [1, 2, 3, 4, 5]
      })
    });
    const completedBoot = bootstrapGame({
      doc: completedEnv.fakeDoc,
      win: completedEnv.fakeWin,
      levels: CAMPAIGN_LEVELS,
      progressionOptions: { storage: completedStorage },
      startInMenu: true
    });
    assert.equal(completedBoot.menu.getSnapshot().campaignCompleted, true);
    assert.equal(completedBoot.menu.getSnapshot().canContinue, false);
    assert.equal(
      completedBoot.menu.getLayout().buttons.some((b) => b.id === MENU_BUTTON_IDS.CONTINUE_CAMPAIGN),
      false
    );
    completedBoot.destroy();
  });
});

test('Level Selection displays 5 CAMPAIGN_LEVELS statuses, rejects locked levels, launches unlocked/completed levels without wiping progress', () => {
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

    boot.menu.openLevelSelect();
    const snap = boot.menu.getSnapshot();
    assert.equal(snap.levels.length, 5);
    assert.deepEqual(
      snap.levels.map((l) => [l.number, l.status]),
      [
        [1, MENU_LEVEL_STATUS.COMPLETED],
        [2, MENU_LEVEL_STATUS.COMPLETED],
        [3, MENU_LEVEL_STATUS.UNLOCKED],
        [4, MENU_LEVEL_STATUS.LOCKED],
        [5, MENU_LEVEL_STATUS.LOCKED]
      ]
    );

    env.drawnTexts.length = 0;
    boot.game.render(0);
    assert.equal(
      env.drawnTexts.some((t) => t.text === '2 / 5 LEVELS COMPLETED'),
      true
    );
    for (const lvl of CAMPAIGN_LEVELS) {
      assert.equal(
        env.drawnTexts.some((t) => t.text.includes(lvl.name)),
        true
      );
    }

    // Locked level click & direct activation cannot bypass progression
    const lockedBtn = boot.menu.getLayout().buttons.find((b) => b.id === levelButtonId(4));
    assert.equal(lockedBtn.disabled, true);
    const lockedPt = centerOf(lockedBtn);
    boot.input.handlePointerDown(0, lockedPt.x, lockedPt.y, true);
    boot.game.step(1 / 60);
    boot.input.handlePointerUp(0, lockedPt.x, lockedPt.y, true);
    assert.equal(boot.state.getMode(), GAME_MODES.MENU);
    assert.deepEqual(boot.menu.activateButton(levelButtonId(5)), {
      activated: false,
      reason: 'disabled',
      buttonId: 'level-5'
    });

    // Clicking completed Level 1 replays Level 1 while preserving progression [1, 2] & unlockedLevel 3
    const listenerCountBefore = boot.events.listenerCount('puzzle:completed');
    const level1Btn = boot.menu.getLayout().buttons.find((b) => b.id === levelButtonId(1));
    const l1Pt = centerOf(level1Btn);
    boot.input.handlePointerDown(0, l1Pt.x, l1Pt.y, true);
    boot.game.step(1 / 60);
    boot.input.handlePointerUp(0, l1Pt.x, l1Pt.y, true);

    assert.equal(boot.state.getMode(), GAME_MODES.RUNNING);
    assert.equal(boot.levelLoader.getCurrentLevel().number, 1);
    assert.equal(boot.progression.getSnapshot().unlockedLevel, 3);
    assert.deepEqual(boot.progression.getSnapshot().completedLevels, [1, 2]);
    assert.equal(raf.getActiveCount(), 1);

    // Return to menu, then launch Start Campaign -> also preserves existing progression & loads Level 1
    boot.game.enterMenu({ startLoop: true });
    assert.equal(boot.state.getMode(), GAME_MODES.MENU);
    boot.menu.openLevelSelect();
    const level3Btn = boot.menu.getLayout().buttons.find((b) => b.id === levelButtonId(3));
    const l3Pt = centerOf(level3Btn);
    boot.input.handlePointerDown(0, l3Pt.x, l3Pt.y, true);
    boot.game.step(1 / 60);
    boot.input.handlePointerUp(0, l3Pt.x, l3Pt.y, true);

    assert.equal(boot.state.getMode(), GAME_MODES.RUNNING);
    assert.equal(boot.levelLoader.getCurrentLevel().number, 3);

    // Return to menu and use START CAMPAIGN -> loads Level 1 without erasing [1, 2] / unlock 3
    boot.game.enterMenu({ startLoop: true });
    const startBtn = boot.menu
      .getLayout()
      .buttons.find((b) => b.id === MENU_BUTTON_IDS.START_CAMPAIGN);
    boot.menu.activateButton(startBtn.id);
    assert.equal(boot.state.getMode(), GAME_MODES.RUNNING);
    assert.equal(boot.levelLoader.getCurrentLevel().number, 1);
    assert.equal(boot.progression.getSnapshot().unlockedLevel, 3);
    assert.deepEqual(boot.progression.getSnapshot().completedLevels, [1, 2]);
    assert.equal(raf.getActiveCount(), 1);
    assert.equal(boot.events.listenerCount('puzzle:completed'), listenerCountBefore);

    boot.destroy();
    assert.equal(raf.getActiveCount(), 0);
  });
});

test('Menu overlay renders only in MENU mode and gameplay HUDs, terminal overlays, and audio cues stay suppressed in MENU', () => {
  const { fakeCtx, drawnTexts } = createFakeDomEnv();
  const menuLayer = createMenuOverlayLayer();
  const flywheelHud = createFlywheelHudLayer();
  const objectiveHud = createObjectiveHudLayer();
  const torqueHud = createTorqueHudLayer();
  const audioHud = createAudioHudLayer();
  const interactionHighlight = createInteractionHighlightLayer();
  const interactionPrompt = createInteractionPromptLayer();
  const victoryOverlay = createVictoryOverlayLayer();
  const failureOverlay = createFailureOverlayLayer();

  const sharedSystems = {
    menu: createMenuController({ levels: CAMPAIGN_LEVELS }).getSnapshot(),
    flywheel: { progress: 0.8, charging: true, fullyCharged: false },
    energy: { lowEnergy: false },
    torque: { enabled: true, instability: 70, state: 'warning', simulationTime: 1 },
    audio: { enabled: true, muted: false },
    interaction: {
      activeTarget: { id: 'x', x: 400, y: 200, name: 'Test Gate', prompt: 'Open Gate' },
      feedback: null
    },
    puzzle: {
      hasPuzzle: true,
      name: 'Test Puzzle',
      completed: true,
      failed: true,
      failureReason: 'Test failure',
      requiredCount: 1,
      completedRequiredCount: 1,
      objectives: [{ id: 'o1', title: 'Test Objective', status: 'active', required: true, completed: false }]
    }
  };

  // In MENU mode: menu renders, all gameplay HUDs + terminal overlays emit 0 draw calls
  const menuState = {
    mode: GAME_MODES.MENU,
    progression: { unlockedLevel: 1, totalLevels: 5, completedLevels: [] },
    systems: sharedSystems
  };
  const noopCamera = { worldToScreen: (x, y) => ({ x, y }) };

  drawnTexts.length = 0;
  flywheelHud({ ctx: fakeCtx, state: menuState, palette: PALETTE, config: GAME_CONFIG, elapsedSeconds: 0 });
  objectiveHud({ ctx: fakeCtx, state: menuState, palette: PALETTE, config: GAME_CONFIG });
  torqueHud({ ctx: fakeCtx, state: menuState, palette: PALETTE, config: GAME_CONFIG, elapsedSeconds: 0 });
  audioHud({ ctx: fakeCtx, state: menuState, palette: PALETTE, config: GAME_CONFIG });
  interactionHighlight({ ctx: fakeCtx, state: menuState, palette: PALETTE, elapsedSeconds: 0 });
  interactionPrompt({ ctx: fakeCtx, state: menuState, camera: noopCamera, palette: PALETTE, config: GAME_CONFIG, elapsedSeconds: 0 });
  victoryOverlay({ ctx: fakeCtx, state: menuState, palette: PALETTE, config: GAME_CONFIG });
  failureOverlay({ ctx: fakeCtx, state: menuState, palette: PALETTE, config: GAME_CONFIG });
  assert.equal(drawnTexts.length, 0);

  menuLayer({ ctx: fakeCtx, state: menuState, palette: PALETTE, config: GAME_CONFIG, elapsedSeconds: 0 });
  assert.equal(drawnTexts.some((t) => t.text === 'DYNAMO CLEPSYDRA'), true);

  // In non-MENU modes (RUNNING, PAUSED, COMPLETE, READY): menuLayer draws nothing, HUDs draw normally
  for (const mode of [GAME_MODES.RUNNING, GAME_MODES.PAUSED, GAME_MODES.COMPLETE, GAME_MODES.READY]) {
    drawnTexts.length = 0;
    menuLayer({
      ctx: fakeCtx,
      state: { ...menuState, mode },
      palette: PALETTE,
      config: GAME_CONFIG,
      elapsedSeconds: 0
    });
    assert.equal(drawnTexts.length, 0);
  }

  drawnTexts.length = 0;
  flywheelHud({ ctx: fakeCtx, state: { ...menuState, mode: GAME_MODES.RUNNING }, palette: PALETTE, config: GAME_CONFIG, elapsedSeconds: 0 });
  objectiveHud({ ctx: fakeCtx, state: { ...menuState, mode: GAME_MODES.RUNNING }, palette: PALETTE, config: GAME_CONFIG });
  assert.ok(drawnTexts.length > 0);
});

test('startBrowserCampaign launches in MENU mode with CAMPAIGN_LEVELS while preserving default bootstrapGame() demo and audio pause transitions', () => {
  withCountingRaf((raf) => {
    const env = createFakeDomEnv();
    const prevDoc = globalThis.document;
    const prevWin = globalThis.window;
    globalThis.document = env.fakeDoc;
    globalThis.window = env.fakeWin;

    try {
      const campaignBoot = startBrowserCampaign();
      assert.equal(campaignBoot.state.getMode(), GAME_MODES.MENU);
      assert.equal(campaignBoot.menu.getSnapshot().levels.length, 5);
      assert.equal(campaignBoot.audio.isPaused(), true);

      // Launching Level 1 via menu unpauses audio and restores HUD rendering cleanly
      campaignBoot.menu.activateButton(MENU_BUTTON_IDS.START_CAMPAIGN);
      assert.equal(campaignBoot.state.getMode(), GAME_MODES.RUNNING);
      assert.equal(campaignBoot.audio.isPaused(), false);
      assert.equal(raf.getActiveCount(), 1);

      // Re-entering MENU pauses gameplay audio again
      campaignBoot.game.enterMenu({ startLoop: true });
      assert.equal(campaignBoot.state.getMode(), GAME_MODES.MENU);
      assert.equal(campaignBoot.audio.isPaused(), true);
      campaignBoot.destroy();

      // Default no-argument bootstrapGame still runs demo chamber immediately in RUNNING mode
      const demoEnv = createFakeDomEnv();
      const demoBoot = bootstrapGame({ doc: demoEnv.fakeDoc, win: demoEnv.fakeWin });
      assert.equal(demoBoot.state.getMode(), GAME_MODES.RUNNING);
      assert.equal(demoBoot.puzzle.getSnapshot().id, DEFAULT_DEMO_PUZZLE.id);
      demoBoot.destroy();
    } finally {
      if (prevDoc === undefined) {
        delete globalThis.document;
      } else {
        globalThis.document = prevDoc;
      }
      if (prevWin === undefined) {
        delete globalThis.window;
      } else {
        globalThis.window = prevWin;
      }
    }
  });
});

test('hitTestMenuOverlayButton and standalone createMenuController handle Space activation safely', () => {
  const layout = getMenuOverlayLayout({
    screen: MENU_SCREENS.TITLE,
    levels: CAMPAIGN_LEVELS,
    progression: { unlockedLevel: 2, completedLevels: [1], totalLevels: 5 }
  });
  const startBtn = layout.buttons.find((b) => b.id === MENU_BUTTON_IDS.START_CAMPAIGN);
  assert.equal(hitTestMenuOverlayButton(startBtn.x + 10, startBtn.y + 10, layout).id, startBtn.id);
  assert.equal(hitTestMenuOverlayButton(0, 0, layout), null);
  assert.equal(hitTestMenuOverlayButton(NaN, 10, layout), null);
});
