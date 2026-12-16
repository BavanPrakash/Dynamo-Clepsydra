import test from 'node:test';
import assert from 'node:assert/strict';

import { GAME_CONFIG, GAME_MODES } from '../src/core/index.js';
import { CAMPAIGN_LEVELS } from '../src/levels/index.js';
import { MENU_BUTTON_IDS, MENU_SCREENS, levelButtonId } from '../src/ui/index.js';
import { bootstrapGame } from '../src/main.js';

function createMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k)
  };
}

function createMockAudioContextEnv() {
  const instances = [];

  function makeParam(initial = 0) {
    return {
      value: initial,
      events: [],
      setValueAtTime(val, time) {
        this.value = val;
        this.events.push({ kind: 'set', val, time });
      },
      linearRampToValueAtTime(val, time) {
        this.value = val;
        this.events.push({ kind: 'linear', val, time });
      },
      exponentialRampToValueAtTime(val, time) {
        this.value = val;
        this.events.push({ kind: 'exp', val, time });
      }
    };
  }

  class MockAudioContext {
    constructor() {
      this.state = 'running';
      this.currentTime = 1.0;
      this.sampleRate = 44100;
      this.destination = { kind: 'destination', inputs: [] };
      this.gains = [];
      this.oscillators = [];
      this.bufferSources = [];
      instances.push(this);
    }
    resume() {
      this.state = 'running';
      return Promise.resolve();
    }
    close() {
      this.state = 'closed';
      return Promise.resolve();
    }
    createGain() {
      const node = {
        kind: 'gain',
        gain: makeParam(1),
        connectedTo: [],
        connect(t) {
          this.connectedTo.push(t);
          return t;
        },
        disconnect() {}
      };
      this.gains.push(node);
      return node;
    }
    createDynamicsCompressor() {
      return {
        connect(t) {
          return t;
        }
      };
    }
    createOscillator() {
      const node = {
        type: 'sine',
        frequency: makeParam(440),
        stoppedCalls: 0,
        onended: null,
        connect() {
          return this;
        },
        disconnect() {},
        start() {},
        stop() {
          this.stoppedCalls += 1;
        }
      };
      this.oscillators.push(node);
      return node;
    }
    createBuffer(channels, length, sampleRate) {
      const data = new Float32Array(length);
      return { numberOfChannels: channels, length, sampleRate, getChannelData: () => data };
    }
    createBufferSource() {
      const node = {
        buffer: null,
        loop: false,
        stoppedCalls: 0,
        onended: null,
        connect() {
          return this;
        },
        disconnect() {},
        start() {},
        stop() {
          this.stoppedCalls += 1;
        }
      };
      this.bufferSources.push(node);
      return node;
    }
    createBiquadFilter() {
      return {
        type: 'bandpass',
        frequency: makeParam(800),
        Q: makeParam(1),
        connect() {
          return this;
        },
        disconnect() {}
      };
    }
  }

  return { MockAudioContext, instances };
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
    addEventListener: noop,
    removeEventListener: noop,
    getElementById: (id) => (id === GAME_CONFIG.canvasId ? fakeCanvas : null),
    createElement: (tag) =>
      tag === 'canvas' ? { width: 0, height: 0, getContext: (t) => (t === '2d' ? fakeCtx : null) } : null
  };
  fakeCanvas.ownerDocument = fakeDoc;
  const fakeWin = {
    devicePixelRatio: 1,
    document: fakeDoc,
    addEventListener: noop,
    removeEventListener: noop,
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: noop
  };
  return { fakeDoc, fakeWin };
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

function solveLevel1(boot) {
  boot.input.handleKeyDown('Space', false);
  for (let i = 0; i < 120; i += 1) {
    boot.game.step(1 / 60);
  }
  boot.input.handleKeyUp('Space');
  boot.gates.open('l1-gate-sluice');
  for (let i = 0; i < 60 * 15; i += 1) {
    boot.game.step(1 / 60);
  }
  boot.player.setPosition(480, 340);
  boot.game.step(1 / 60);
  boot.input.handleKeyDown('KeyE', false);
  boot.game.step(1 / 60);
  boot.input.handleKeyUp('KeyE');
}

test('Menu navigation, screen transitions, button confirmation, and locked-level rejection play distinct cues without double-firing', () => {
  withMockRaf(() => {
    const env = createFakeDomEnv();
    const { MockAudioContext, instances } = createMockAudioContextEnv();
    const boot = bootstrapGame({
      doc: env.fakeDoc,
      win: env.fakeWin,
      levels: CAMPAIGN_LEVELS,
      progressionOptions: { storage: createMemoryStorage() },
      audioOptions: { AudioContextClass: MockAudioContext },
      startInMenu: true
    });

    boot.audio.unlock(boot.state);
    const ctx = instances[0];

    // Initial boot menu entry should not emit a spurious return-to-menu cue
    assert.equal(boot.uiAudio.getSnapshot().mainMenuCueCount, 0);
    assert.equal(boot.audio.isPaused(), true);

    // Keyboard Up/Down selection change plays menuSelectCue once per move
    boot.input.handleKeyDown('ArrowDown', false);
    boot.game.step(0.05);
    boot.input.handleKeyUp('ArrowDown');
    assert.equal(boot.uiAudio.getSnapshot().menuSelectCueCount, 1);

    // Confirming LEVEL_SELECT via Enter plays ONLY menuConfirmCue (NOT duplicate menuScreenCue)
    boot.input.handleKeyDown('Enter', false);
    boot.game.step(0.05);
    boot.input.handleKeyUp('Enter');
    assert.equal(boot.menu.getSnapshot().screen, MENU_SCREENS.LEVEL_SELECT);
    assert.equal(boot.uiAudio.getSnapshot().menuConfirmCueCount, 1);
    assert.equal(boot.uiAudio.getSnapshot().menuScreenCueCount, 0);

    // Clicking a locked Level 4 card produces distinct locked rejection cue without launching
    const lockedBtn = boot.menu.getLayout().buttons.find((b) => b.id === levelButtonId(4));
    assert.equal(lockedBtn.disabled, true);
    const oscBeforeReject = ctx.oscillators.length;
    clickAt(boot, lockedBtn.x + lockedBtn.width * 0.5, lockedBtn.y + lockedBtn.height * 0.5);
    assert.equal(boot.state.getMode(), GAME_MODES.MENU);
    assert.equal(boot.uiAudio.getSnapshot().menuRejectCueCount, 1);
    assert.equal(boot.uiAudio.getSnapshot().menuConfirmCueCount, 1);
    const rejectFreq = ctx.oscillators[oscBeforeReject].frequency.value;
    assert.notEqual(rejectFreq, ctx.oscillators[0].frequency.value);

    // Pressing Escape to return from Level Select to Title plays menuScreenCue once
    boot.input.handleKeyDown('Escape', false);
    boot.game.step(0.05);
    boot.input.handleKeyUp('Escape');
    assert.equal(boot.menu.getSnapshot().screen, MENU_SCREENS.TITLE);
    assert.equal(boot.uiAudio.getSnapshot().menuScreenCueCount, 1);

    // Navigate to Controls and click Start on unlocked Level 1 via Title
    const controlsBtn = boot.menu.getLayout().buttons.find((b) => b.id === MENU_BUTTON_IDS.CONTROLS);
    clickAt(boot, controlsBtn.x + controlsBtn.width * 0.5, controlsBtn.y + controlsBtn.height * 0.5);
    assert.equal(boot.menu.getSnapshot().screen, MENU_SCREENS.CONTROLS);
    assert.equal(boot.uiAudio.getSnapshot().menuConfirmCueCount, 2);
    assert.equal(boot.uiAudio.getSnapshot().menuScreenCueCount, 1);

    boot.destroy();
  });
});

test('Pause, resume, restart, and return to main menu play safely around audio pause state without duplicate listeners', () => {
  withMockRaf(() => {
    const env = createFakeDomEnv();
    const { MockAudioContext, instances } = createMockAudioContextEnv();
    const boot = bootstrapGame({
      doc: env.fakeDoc,
      win: env.fakeWin,
      levels: CAMPAIGN_LEVELS,
      progressionOptions: { storage: createMemoryStorage() },
      audioOptions: { AudioContextClass: MockAudioContext },
      startInMenu: true
    });

    boot.audio.unlock(boot.state);
    const ctx = instances[0];
    const masterGain = ctx.gains[0];

    // Verify global lifecycle subscriptions stay single-owned
    assert.equal(boot.events.listenerCount('game:paused'), 1);
    assert.equal(boot.events.listenerCount('game:resumed'), 1);
    assert.equal(boot.events.listenerCount('puzzle:completed'), 1);

    boot.loadLevel(1);
    assert.equal(boot.state.getMode(), GAME_MODES.RUNNING);

    // Pause silences masterGain while UI pause cue schedules cleanly via pause-safe UI node
    boot.game.pause();
    assert.equal(boot.audio.isPaused(), true);
    assert.equal(masterGain.gain.value, 0);
    assert.equal(boot.uiAudio.getSnapshot().pauseCueCount, 1);

    // Resume restores masterVolume & triggers resume cue
    boot.game.resume();
    assert.equal(boot.audio.isPaused(), false);
    assert.ok(Math.abs(masterGain.gain.value - GAME_CONFIG.audio.masterVolume) < 1e-9);
    assert.equal(boot.uiAudio.getSnapshot().resumeCueCount, 1);

    // Restart & Return to Main Menu each play once
    boot.restart();
    assert.equal(boot.uiAudio.getSnapshot().restartCueCount, 1);

    boot.game.enterMenu({ startLoop: true });
    assert.equal(boot.uiAudio.getSnapshot().mainMenuCueCount, 1);

    boot.destroy();
  });
});

test('Objective unlock, completion, optional completion, reversion, duplicate suppression, victory, failure, campaign completion, and unlock gating work cleanly', () => {
  withMockRaf(() => {
    const env = createFakeDomEnv();
    const { MockAudioContext, instances } = createMockAudioContextEnv();
    const storage = createMemoryStorage();
    const boot = bootstrapGame({
      doc: env.fakeDoc,
      win: env.fakeWin,
      levels: CAMPAIGN_LEVELS,
      progressionOptions: { storage },
      audioOptions: { AudioContextClass: MockAudioContext },
      startInMenu: true
    });

    boot.audio.unlock(boot.state);
    const ctx = instances[0];

    // 1. Fresh Level 1 play: objective unlock/complete/revert + deduplication + cooldown
    boot.loadLevel(1);
    assert.equal(boot.uiAudio.getSnapshot().highestKnownUnlockedLevel, 1);

    boot.events.emit('puzzle:objectiveUnlocked', { puzzleId: 'level-1-puzzle', objectiveId: 'obj-1' });
    boot.events.emit('puzzle:objectiveUnlocked', { puzzleId: 'level-1-puzzle', objectiveId: 'obj-1' });
    assert.equal(boot.uiAudio.getSnapshot().objectiveUnlockedCueCount, 1);

    boot.events.emit('puzzle:objectiveCompleted', { puzzleId: 'level-1-puzzle', objectiveId: 'obj-1', required: true });
    boot.events.emit('puzzle:objectiveCompleted', { puzzleId: 'level-1-puzzle', objectiveId: 'obj-1', required: true });
    assert.equal(boot.uiAudio.getSnapshot().objectiveCompletedCueCount, 1);

    // Simultaneous completion within cooldown throttles overlap; advancing clock allows optional completion
    boot.events.emit('puzzle:objectiveCompleted', { puzzleId: 'level-1-puzzle', objectiveId: 'obj-sim', required: true });
    assert.equal(boot.uiAudio.getSnapshot().objectiveCompletedCueCount, 1);

    boot.game.step(0.2);
    boot.events.emit('puzzle:objectiveCompleted', { puzzleId: 'level-1-puzzle', objectiveId: 'obj-opt', required: false });
    assert.equal(boot.uiAudio.getSnapshot().objectiveCompletedCueCount, 2);

    // Objective revert allows subsequent completion cue when re-completed later
    boot.events.emit('puzzle:objectiveReverted', { puzzleId: 'level-1-puzzle', objectiveId: 'obj-opt' });
    assert.equal(boot.uiAudio.getSnapshot().objectiveRevertedCueCount, 1);

    // Solve Level 1 genuinely -> Chamber Victory plays once AND Level 2 unlock shimmer plays once
    boot.restart();
    solveLevel1(boot);
    assert.equal(boot.puzzle.isCompleted(), true);
    assert.equal(boot.uiAudio.getSnapshot().victoryCueCount, 1);
    assert.equal(boot.uiAudio.getSnapshot().levelUnlockCueCount, 1);
    assert.equal(boot.uiAudio.getSnapshot().campaignCompleteCueCount, 0);

    // Additional steps on terminal screen do NOT repeat victory or unlock cues
    boot.game.step(0.2);
    boot.game.step(0.2);
    assert.equal(boot.uiAudio.getSnapshot().victoryCueCount, 1);
    assert.equal(boot.uiAudio.getSnapshot().levelUnlockCueCount, 1);

    // Replaying already-completed Level 1 plays Victory again cleanly WITHOUT false levelUnlockCue
    boot.loadLevel(1);
    solveLevel1(boot);
    assert.equal(boot.uiAudio.getSnapshot().victoryCueCount, 2);
    assert.equal(boot.uiAudio.getSnapshot().levelUnlockCueCount, 1);

    // 2. Failure overlay sound on Level 4 via 3 torque spikes -> failureCueCount === 1
    boot.destroy();

    // Fresh boot with Level 1..4 solved so Level 5 tests final Campaign Completion + Level 4 failure
    const env2 = createFakeDomEnv();
    const { MockAudioContext: MockAudio2 } = createMockAudioContextEnv();
    const boot2 = bootstrapGame({
      doc: env2.fakeDoc,
      win: env2.fakeWin,
      levels: CAMPAIGN_LEVELS,
      progressionOptions: {
        storage: createMemoryStorage({
          'dynamo-clepsydra:progression': JSON.stringify({
            version: 1,
            unlockedLevel: 5,
            completedLevels: [1, 2, 3, 4]
          })
        })
      },
      audioOptions: { AudioContextClass: MockAudio2 },
      startInMenu: true
    });
    boot2.audio.unlock(boot2.state);
    assert.equal(boot2.uiAudio.getSnapshot().highestKnownUnlockedLevel, 5);

    // Replaying Level 1 with full 1..5 unlocked produces NO false unlock chime
    boot2.loadLevel(1);
    solveLevel1(boot2);
    assert.equal(boot2.uiAudio.getSnapshot().levelUnlockCueCount, 0);

    // Level 4 failure via 3 torque spikes triggers failureCueCount once
    boot2.loadLevel(4);
    boot2.input.handleKeyDown('Space', false);
    for (let i = 0; i < 900 && !boot2.puzzle.isFailed(); i += 1) {
      boot2.game.step(1 / 60);
    }
    boot2.input.handleKeyUp('Space');
    assert.equal(boot2.puzzle.isFailed(), true);
    assert.equal(boot2.uiAudio.getSnapshot().failureCueCount, 1);
    boot2.game.step(0.1);
    assert.equal(boot2.uiAudio.getSnapshot().failureCueCount, 1);

    // Level 5 campaign completion plays grand campaignCompleteCueCount (NOT chamber victoryCueCount or unlock)
    const walkPatrol = (tx, ty) => {
      for (let i = 0; i < 600; i += 1) {
        const p = boot2.player.getPosition();
        const dx = tx - p.x;
        const dy = ty - p.y;
        if (Math.hypot(dx, dy) <= 10) break;
        const wx = Math.abs(dx) > 4 ? (dx > 0 ? 'KeyD' : 'KeyA') : null;
        const wy = Math.abs(dy) > 4 ? (dy > 0 ? 'KeyS' : 'KeyW') : null;
        if (wx) boot2.input.handleKeyDown(wx, false);
        if (wy) boot2.input.handleKeyDown(wy, false);
        boot2.game.step(1 / 60);
        if (wx) boot2.input.handleKeyUp(wx);
        if (wy) boot2.input.handleKeyUp(wy);
      }
    };

    const victoryBeforeL5 = boot2.uiAudio.getSnapshot().victoryCueCount;
    boot2.loadLevel(5);
    boot2.gates.open('l5-gate-west');
    walkPatrol(1240, 620);
    walkPatrol(1240, 200);
    boot2.gates.open('l5-gate-east');
    walkPatrol(420, 200);
    walkPatrol(420, 560);
    boot2.gates.open('l5-gate-condenser');
    boot2.input.handleKeyDown('Space', false);
    walkPatrol(980, 560);
    boot2.input.handleKeyUp('Space');
    walkPatrol(980, 200);
    walkPatrol(420, 200);
    boot2.input.handleKeyDown('Space', false);
    walkPatrol(420, 540);
    boot2.input.handleKeyUp('Space');
    walkPatrol(980, 540);
    boot2.input.handleKeyDown('Space', false);
    walkPatrol(980, 220);
    boot2.input.handleKeyUp('Space');
    while (boot2.flywheel.getEnergy() < 90) {
      boot2.input.handleKeyDown('Space', false);
      walkPatrol(720, 220);
      boot2.input.handleKeyUp('Space');
    }
    walkPatrol(720, 470);
    boot2.input.handleKeyDown('KeyE', false);
    boot2.game.step(1 / 60);
    boot2.input.handleKeyUp('KeyE');

    assert.equal(boot2.progression.isCampaignCompleted(), true);
    assert.equal(boot2.uiAudio.getSnapshot().campaignCompleteCueCount, 1);
    assert.equal(boot2.uiAudio.getSnapshot().victoryCueCount, victoryBeforeL5);
    assert.equal(boot2.uiAudio.getSnapshot().levelUnlockCueCount, 0);

    boot2.destroy();
    boot.destroy();
  });
});

test('Muted/disabled audio keeps UI & progression audio silent and destroy unbinds all subscriptions cleanly', () => {
  withMockRaf(() => {
    const env = createFakeDomEnv();
    const { MockAudioContext, instances } = createMockAudioContextEnv();
    const boot = bootstrapGame({
      doc: env.fakeDoc,
      win: env.fakeWin,
      levels: CAMPAIGN_LEVELS,
      progressionOptions: { storage: createMemoryStorage() },
      audioOptions: { AudioContextClass: MockAudioContext },
      startInMenu: true
    });

    boot.audio.unlock(boot.state);
    const ctx = instances[0];

    // Muted stays silent across menu, pause, objective, and terminal events
    boot.audio.setMuted(true);
    const oscBeforeMute = ctx.oscillators.length;
    boot.input.handleKeyDown('ArrowDown', false);
    boot.game.step(0.05);
    boot.input.handleKeyUp('ArrowDown');
    boot.menu.activateButton(MENU_BUTTON_IDS.START_CAMPAIGN);
    boot.game.pause();
    boot.game.resume();
    boot.events.emit('puzzle:objectiveCompleted', { puzzleId: 'x', objectiveId: 'o1' });
    boot.events.emit('puzzle:failed', { puzzleId: 'x', reason: 'test' });
    assert.equal(ctx.oscillators.length, oscBeforeMute);

    // Disabled stays silent
    boot.audio.setMuted(false);
    boot.audio.setEnabled(false);
    boot.game.enterMenu({ startLoop: true });
    boot.menu.openControls();
    assert.equal(ctx.oscillators.length, oscBeforeMute);

    // Destroy cleans up all EventBus listeners & lifecycle observers cleanly
    boot.destroy();
    assert.equal(boot.uiAudio.getSnapshot().destroyed, true);
    assert.equal(boot.uiAudio.getSnapshot().listenerBound, false);
    assert.equal(boot.uiAudio.getSnapshot().lifecycleObserved, false);
    assert.equal(boot.events.listenerCount('menu:selectionChanged'), 0);
    assert.equal(boot.events.listenerCount('menu:buttonActivated'), 0);
    assert.equal(boot.events.listenerCount('puzzle:objectiveCompleted'), 0);
    assert.equal(boot.events.listenerCount('puzzle:failed'), 0);
    assert.equal(boot.events.listenerCount('progression:levelUnlocked'), 0);
    assert.equal(boot.events.listenerCount('game:paused'), 0);
    assert.equal(boot.events.listenerCount('puzzle:completed'), 0);
  });
});
