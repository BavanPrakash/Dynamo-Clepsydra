import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_PROGRESSION_STORAGE_KEY,
  GAME_CONFIG,
  GAME_MODES
} from '../src/core/index.js';
import { CAMPAIGN_LEVELS } from '../src/levels/index.js';
import {
  CURSOR_TYPES,
  MENU_BUTTON_IDS,
  MENU_CONFIRM_BUTTON_IDS,
  MENU_LEVEL_STATUS,
  MENU_SCREENS,
  PAUSE_BUTTON_IDS,
  RESET_CAMPAIGN_DIALOG_COPY,
  getMenuAudioHudLayout,
  getPauseOverlayLayout,
  getResetCampaignConfirmLayout,
  levelButtonId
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

  return { fakeDoc, fakeWin, fakeCanvas, drawnTexts };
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

function clickAt(boot, x, y) {
  boot.input.handlePointerMove(x, y, true);
  boot.input.handlePointerDown(0, x, y, true);
  boot.game.step(1 / 60);
  boot.input.handlePointerUp(0, x, y, true);
}

function pressKey(boot, code) {
  boot.input.handleKeyDown(code, false);
  boot.game.step(1 / 60);
  boot.input.handleKeyUp(code);
}

function centerOf(rect) {
  return { x: rect.x + rect.width * 0.5, y: rect.y + rect.height * 0.5 };
}

test('Restart Chamber via Pause UI resets gameplay state across all 5 chambers while preserving campaign progression', () => {
  withMockRaf(() => {
    const env = createFakeDomEnv();
    const storage = createMemoryStorage({
      [DEFAULT_PROGRESSION_STORAGE_KEY]: JSON.stringify({
        version: 1,
        unlockedLevel: 5,
        completedLevels: [1, 2, 3, 4]
      }),
      'dynamo-clepsydra:achievements': JSON.stringify(['first-spark'])
    });

    const boot = bootstrapGame({
      doc: env.fakeDoc,
      win: env.fakeWin,
      levels: CAMPAIGN_LEVELS,
      progressionOptions: { storage },
      startInMenu: true
    });

    const pauseLayout = getPauseOverlayLayout(960, 540);
    const pauseRestartBtn = pauseLayout.buttons.find((b) => b.id === PAUSE_BUTTON_IDS.RESTART);
    assert.ok(pauseRestartBtn);
    assert.equal(pauseRestartBtn.label, 'RESTART CHAMBER');
    assert.equal(
      pauseLayout.buttons.some((b) => b.id === MENU_BUTTON_IDS.RESET_CAMPAIGN),
      false
    );

    const resetEvents = [];
    boot.events.on('progression:reset', (e) => resetEvents.push(e));

    for (const levelDef of CAMPAIGN_LEVELS) {
      boot.loadLevel(levelDef.number);
      assert.equal(boot.state.getMode(), GAME_MODES.RUNNING);

      // Mutate player position, flywheel energy, gate states, siphon flow, shadow/torque state, and puzzle objectives
      boot.input.handleKeyDown('KeyD', false);
      boot.input.handleKeyDown('Space', false);
      for (let i = 0; i < 120; i += 1) {
        boot.game.step(1 / 60);
      }
      boot.input.handleKeyUp('KeyD');
      boot.input.handleKeyUp('Space');

      const firstGate = levelDef.gates[0];
      boot.gates.open(firstGate.id);
      boot.game.step(0.15);

      const movedPos = boot.player.getPosition();
      assert.notEqual(movedPos.x, levelDef.player.spawnX);
      assert.ok(boot.flywheel.getEnergy() > levelDef.flywheel.initialEnergy);
      assert.equal(boot.gates.get(firstGate.id).isOpen(), true);
      if (levelDef.shadow.enabled) {
        assert.equal(boot.shadow.getSnapshot().historyLength > 0, true);
      }
      if (levelDef.torque.enabled) {
        assert.ok(boot.torque.getSnapshot().instability > 0);
      }

      // Pause and click RESTART CHAMBER button
      boot.game.pause();
      assert.equal(boot.state.getMode(), GAME_MODES.PAUSED);
      const restartPt = centerOf(pauseRestartBtn);
      clickAt(boot, restartPt.x, restartPt.y);

      // Returned to active gameplay for the exact same chamber with initial chamber state
      assert.equal(boot.state.getMode(), GAME_MODES.RUNNING);
      assert.equal(boot.levelLoader.getCurrentLevel().number, levelDef.number);
      assert.deepEqual(boot.player.getPosition(), {
        x: levelDef.player.spawnX,
        y: levelDef.player.spawnY
      });
      assert.equal(boot.flywheel.getEnergy(), levelDef.flywheel.initialEnergy);
      assert.equal(boot.gates.get(firstGate.id).isOpen(), Boolean(firstGate.open));
      for (const vessel of levelDef.vessels) {
        assert.equal(boot.waterVessels.get(vessel.id).getLevel(), vessel.currentLevel);
      }
      if (levelDef.shadow.enabled) {
        assert.equal(boot.shadow.getSnapshot().active, false);
        assert.equal(boot.shadow.getSnapshot().historyLength, 0);
      }
      if (levelDef.torque.enabled) {
        assert.equal(boot.torque.getSnapshot().instability, 0);
      }
      assert.equal(boot.puzzle.isCompleted(), false);
      assert.equal(boot.puzzle.isFailed(), false);

      // Progression & achievements stayed completely untouched
      assert.equal(boot.progression.getSnapshot().unlockedLevel, 5);
      assert.deepEqual(boot.progression.getSnapshot().completedLevels, [1, 2, 3, 4]);
      assert.equal(storage.getItem('dynamo-clepsydra:achievements'), JSON.stringify(['first-spark']));
      assert.equal(resetEvents.length, 0);
    }

    boot.destroy();
  });
});

test('Reset Campaign opens explicit confirmation modal, cancels safely without erasing or click-bleeding, and prevents accidental double-tap confirm', () => {
  withMockRaf(() => {
    const env = createFakeDomEnv();
    const savedPayload = JSON.stringify({
      version: 1,
      unlockedLevel: 4,
      completedLevels: [1, 2, 3]
    });
    const storage = createMemoryStorage({
      [DEFAULT_PROGRESSION_STORAGE_KEY]: savedPayload,
      'dynamo-clepsydra:achievements': JSON.stringify(['vault-opener'])
    });

    const boot = bootstrapGame({
      doc: env.fakeDoc,
      win: env.fakeWin,
      levels: CAMPAIGN_LEVELS,
      progressionOptions: { storage },
      startInMenu: true
    });

    // Mute audio before opening menu dialog to verify mute setting persists across cancel/reset
    pressKey(boot, 'KeyM');
    assert.equal(boot.audio.isMuted(), true);

    boot.menu.openLevelSelect();
    const levelSelectLayout = boot.menu.getLayout();
    const resetCampaignBtn = levelSelectLayout.buttons.find(
      (b) => b.id === MENU_BUTTON_IDS.RESET_CAMPAIGN
    );
    assert.ok(resetCampaignBtn);
    assert.equal(resetCampaignBtn.label, 'RESET CAMPAIGN');

    const resetEvents = [];
    boot.events.on('progression:reset', (e) => resetEvents.push(e));

    // 1. Clicking RESET CAMPAIGN opens confirmation dialog WITHOUT erasing anything
    const resetPt = centerOf(resetCampaignBtn);
    clickAt(boot, resetPt.x, resetPt.y);
    assert.equal(boot.menu.getSnapshot().confirmResetOpen, true);
    assert.equal(boot.menu.getSnapshot().confirmSelectedButtonId, MENU_CONFIRM_BUTTON_IDS.CANCEL);
    assert.equal(storage.getItem(DEFAULT_PROGRESSION_STORAGE_KEY), savedPayload);
    assert.equal(boot.progression.getSnapshot().unlockedLevel, 4);
    assert.deepEqual(boot.progression.getSnapshot().completedLevels, [1, 2, 3]);
    assert.equal(resetEvents.length, 0);

    // Render confirmation dialog and check required title, message, and button labels
    env.drawnTexts.length = 0;
    boot.game.render(0);
    assert.equal(
      env.drawnTexts.some((t) => t.text === RESET_CAMPAIGN_DIALOG_COPY.title),
      true
    );
    const renderedBody = env.drawnTexts.map((t) => t.text).join(' ');
    assert.equal(renderedBody.includes('erase your saved campaign progress'), true);
    assert.equal(renderedBody.includes('lock all chambers except Level 1'), true);
    assert.equal(
      env.drawnTexts.some((t) => t.text === RESET_CAMPAIGN_DIALOG_COPY.cancelLabel),
      true
    );
    assert.equal(
      env.drawnTexts.some((t) => t.text === RESET_CAMPAIGN_DIALOG_COPY.confirmLabel),
      true
    );

    // 2. Backdrop click and menu pill click behind modal do NOT bleed through or close/reset
    clickAt(boot, 30, 30);
    assert.equal(boot.menu.getSnapshot().confirmResetOpen, true);
    assert.equal(boot.state.getMode(), GAME_MODES.MENU);
    assert.equal(boot.menu.getSnapshot().screen, MENU_SCREENS.LEVEL_SELECT);

    const mutePill = getMenuAudioHudLayout(GAME_CONFIG);
    clickAt(boot, mutePill.x + mutePill.width * 0.5, mutePill.y + mutePill.height * 0.5);
    assert.equal(boot.audio.isMuted(), true);

    // Cursor only switches to pointer on confirmation modal buttons, not underlying cards
    const confirmLayout = getResetCampaignConfirmLayout(960, 540);
    const lvl1Card = levelSelectLayout.buttons.find((b) => b.id === levelButtonId(1));
    boot.input.handlePointerMove(lvl1Card.x + 12, lvl1Card.y + 12, true);
    boot.cursor.sync();
    assert.equal(env.fakeCanvas.style.cursor, CURSOR_TYPES.DEFAULT);

    const confirmBtn = confirmLayout.buttons.find(
      (b) => b.id === MENU_CONFIRM_BUTTON_IDS.CONFIRM
    );
    const confirmPt = centerOf(confirmBtn);
    boot.input.handlePointerMove(confirmPt.x, confirmPt.y, true);
    boot.cursor.sync();
    assert.equal(env.fakeCanvas.style.cursor, CURSOR_TYPES.POINTER);

    // 3. Clicking CANCEL closes dialog and preserves all saved progression & Level Select screen
    const cancelBtn = confirmLayout.buttons.find((b) => b.id === MENU_CONFIRM_BUTTON_IDS.CANCEL);
    const cancelPt = centerOf(cancelBtn);
    clickAt(boot, cancelPt.x, cancelPt.y);

    assert.equal(boot.menu.getSnapshot().confirmResetOpen, false);
    assert.equal(boot.menu.getSnapshot().screen, MENU_SCREENS.LEVEL_SELECT);
    assert.equal(boot.progression.getSnapshot().unlockedLevel, 4);
    assert.deepEqual(boot.progression.getSnapshot().completedLevels, [1, 2, 3]);
    assert.equal(storage.getItem(DEFAULT_PROGRESSION_STORAGE_KEY), savedPayload);
    assert.equal(resetEvents.length, 0);

    // 4. Accidental double-Enter when activating RESET CAMPAIGN defaults to CANCEL inside modal
    clickAt(boot, resetPt.x, resetPt.y);
    assert.equal(boot.menu.getSnapshot().confirmResetOpen, true);
    assert.equal(boot.menu.getSnapshot().confirmSelectedButtonId, MENU_CONFIRM_BUTTON_IDS.CANCEL);
    pressKey(boot, 'Enter');
    assert.equal(boot.menu.getSnapshot().confirmResetOpen, false);
    assert.equal(boot.progression.getSnapshot().unlockedLevel, 4);
    assert.equal(resetEvents.length, 0);

    // 5. Escape inside confirmation dialog also cancels safely without navigating away
    clickAt(boot, resetPt.x, resetPt.y);
    assert.equal(boot.menu.getSnapshot().confirmResetOpen, true);
    pressKey(boot, 'Escape');
    assert.equal(boot.menu.getSnapshot().confirmResetOpen, false);
    assert.equal(boot.menu.getSnapshot().screen, MENU_SCREENS.LEVEL_SELECT);
    assert.equal(boot.progression.getSnapshot().unlockedLevel, 4);
    assert.equal(resetEvents.length, 0);
    assert.equal(boot.audio.isMuted(), true);
    assert.equal(storage.getItem('dynamo-clepsydra:achievements'), JSON.stringify(['vault-opener']));

    boot.destroy();
  });
});

test('Confirming Reset Campaign clears saved progress, locks Levels 2-5, returns to Title, refreshes UI, persists after reload, and fires no duplicate resets', () => {
  withMockRaf(() => {
    const env = createFakeDomEnv();
    const storage = createMemoryStorage({
      [DEFAULT_PROGRESSION_STORAGE_KEY]: JSON.stringify({
        version: 1,
        unlockedLevel: 5,
        completedLevels: [1, 2, 3, 4, 5]
      }),
      'dynamo-clepsydra:achievements': JSON.stringify(['heart-stabilized'])
    });

    const boot = bootstrapGame({
      doc: env.fakeDoc,
      win: env.fakeWin,
      levels: CAMPAIGN_LEVELS,
      progressionOptions: { storage },
      startInMenu: true
    });

    // Preserve mute across campaign reset
    pressKey(boot, 'KeyM');
    assert.equal(boot.audio.isMuted(), true);

    const resetEvents = [];
    boot.events.on('progression:reset', (e) => resetEvents.push(e));

    // Also advance currentLevel to 4 first before returning to menu -> Level Select -> Reset Campaign
    boot.loadLevel(4);
    assert.equal(boot.progression.getSnapshot().currentLevel, 4);
    boot.game.enterMenu({ startLoop: true });
    boot.menu.openLevelSelect();

    const resetBtn = boot.menu
      .getLayout()
      .buttons.find((b) => b.id === MENU_BUTTON_IDS.RESET_CAMPAIGN);
    clickAt(boot, centerOf(resetBtn).x, centerOf(resetBtn).y);
    assert.equal(boot.menu.getSnapshot().confirmResetOpen, true);

    // Move selection explicitly to RESET CAMPAIGN via keyboard, then confirm with Enter
    pressKey(boot, 'ArrowRight');
    assert.equal(boot.menu.getSnapshot().confirmSelectedButtonId, MENU_CONFIRM_BUTTON_IDS.CONFIRM);
    pressKey(boot, 'Enter');

    // Dialog closed, returned to TITLE screen, single progression:reset emitted
    assert.equal(boot.menu.getSnapshot().confirmResetOpen, false);
    assert.equal(boot.menu.getSnapshot().screen, MENU_SCREENS.TITLE);
    assert.equal(resetEvents.length, 1);

    // Extra confirm calls when closed must be no-ops (zero duplicate resets)
    const repeatResult = boot.menu.confirmResetCampaign();
    assert.equal(repeatResult.reset, false);
    assert.equal(resetEvents.length, 1);

    // Progression and storage cleared cleanly while unrelated storage & audio mute preserved
    const progSnap = boot.progression.getSnapshot();
    assert.equal(progSnap.currentLevel, 1);
    assert.equal(progSnap.unlockedLevel, 1);
    assert.deepEqual(progSnap.completedLevels, []);
    assert.equal(progSnap.campaignCompleted, false);
    assert.equal(storage.getItem(DEFAULT_PROGRESSION_STORAGE_KEY), null);
    assert.equal(storage.getItem('dynamo-clepsydra:achievements'), JSON.stringify(['heart-stabilized']));
    assert.equal(boot.audio.isMuted(), true);

    // Title screen hides CONTINUE CAMPAIGN immediately
    const titleSnap = boot.menu.getSnapshot();
    assert.equal(titleSnap.canContinue, false);
    assert.equal(titleSnap.hasSavedProgress, false);
    assert.equal(
      boot.menu.getLayout().buttons.some((b) => b.id === MENU_BUTTON_IDS.CONTINUE_CAMPAIGN),
      false
    );

    // Level selection refreshes immediately: Level 1 UNLOCKED, Levels 2-5 LOCKED
    boot.menu.openLevelSelect();
    const refreshedSnap = boot.menu.getSnapshot();
    assert.equal(refreshedSnap.completedCount, 0);
    assert.equal(refreshedSnap.unlockedLevel, 1);
    assert.deepEqual(
      refreshedSnap.levels.map((l) => [l.number, l.status]),
      [
        [1, MENU_LEVEL_STATUS.UNLOCKED],
        [2, MENU_LEVEL_STATUS.LOCKED],
        [3, MENU_LEVEL_STATUS.LOCKED],
        [4, MENU_LEVEL_STATUS.LOCKED],
        [5, MENU_LEVEL_STATUS.LOCKED]
      ]
    );

    // Locked Level 2 cannot be launched after reset
    const lvl2Card = boot.menu.getLayout().buttons.find((b) => b.id === levelButtonId(2));
    assert.equal(lvl2Card.disabled, true);
    clickAt(boot, centerOf(lvl2Card).x, centerOf(lvl2Card).y);
    assert.equal(boot.state.getMode(), GAME_MODES.MENU);

    // If a gameplay pause happens cleanly via Start Campaign, confirmation dialog remains closed
    boot.menu.openTitle();
    clickAt(
      boot,
      centerOf(boot.menu.getLayout().buttons.find((b) => b.id === MENU_BUTTON_IDS.START_CAMPAIGN)).x,
      centerOf(boot.menu.getLayout().buttons.find((b) => b.id === MENU_BUTTON_IDS.START_CAMPAIGN)).y
    );
    assert.equal(boot.state.getMode(), GAME_MODES.RUNNING);
    assert.equal(boot.levelLoader.getCurrentLevel().number, 1);
    assert.equal(boot.menu.getSnapshot().confirmResetOpen, false);

    boot.destroy();

    // Simulate browser reload using the exact same storage backend -> clean Level 1 campaign state persists
    const reloadEnv = createFakeDomEnv();
    const reloadBoot = bootstrapGame({
      doc: reloadEnv.fakeDoc,
      win: reloadEnv.fakeWin,
      levels: CAMPAIGN_LEVELS,
      progressionOptions: { storage },
      startInMenu: true
    });

    assert.equal(reloadBoot.progression.getSnapshot().currentLevel, 1);
    assert.equal(reloadBoot.progression.getSnapshot().unlockedLevel, 1);
    assert.deepEqual(reloadBoot.progression.getSnapshot().completedLevels, []);
    assert.equal(reloadBoot.progression.getSnapshot().campaignCompleted, false);
    assert.equal(reloadBoot.menu.getSnapshot().canContinue, false);
    assert.deepEqual(
      reloadBoot.menu.getSnapshot().levels.map((l) => [l.number, l.status]),
      [
        [1, MENU_LEVEL_STATUS.UNLOCKED],
        [2, MENU_LEVEL_STATUS.LOCKED],
        [3, MENU_LEVEL_STATUS.LOCKED],
        [4, MENU_LEVEL_STATUS.LOCKED],
        [5, MENU_LEVEL_STATUS.LOCKED]
      ]
    );
    assert.equal(storage.getItem('dynamo-clepsydra:achievements'), JSON.stringify(['heart-stabilized']));

    reloadBoot.destroy();
  });
});
