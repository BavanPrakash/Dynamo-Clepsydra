import test from 'node:test';
import assert from 'node:assert/strict';

import { AUDIO_CONFIG, GAME_CONFIG, GAME_MODES } from '../src/core/index.js';
import { CAMPAIGN_LEVELS } from '../src/levels/index.js';
import {
  MENU_SCREENS,
  getAudioHudLayout,
  getMenuAudioHudLayout,
  getMenuOverlayLayout,
  hitTestAudioToggleButton,
  hitTestMenuAudioToggleButton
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

function createTrackingMockAudioEnv() {
  const instances = [];

  class MockAudioContext {
    constructor() {
      this.state = 'running';
      this.currentTime = 1.0;
      this.sampleRate = 44100;
      this.destination = { kind: 'destination' };
      this.gains = [];
      instances.push(this);
    }
    resume() {
      return Promise.resolve();
    }
    close() {
      this.state = 'closed';
      return Promise.resolve();
    }
    createGain() {
      const node = {
        gain: {
          value: 1,
          setValueAtTime(v) {
            this.value = v;
          }
        },
        connect() {
          return this;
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
      return {
        type: 'sine',
        frequency: { value: 440, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} },
        onended: null,
        connect() {
          return this;
        },
        disconnect() {},
        start() {},
        stop() {}
      };
    }
    createBuffer(channels, length, sampleRate) {
      return { numberOfChannels: channels, length, sampleRate, getChannelData: () => new Float32Array(length) };
    }
    createBufferSource() {
      return {
        buffer: null,
        onended: null,
        connect() {
          return this;
        },
        disconnect() {},
        start() {},
        stop() {}
      };
    }
    createBiquadFilter() {
      return {
        type: 'bandpass',
        frequency: { value: 800, setValueAtTime() {} },
        Q: { value: 1, setValueAtTime() {} },
        connect() {
          return this;
        }
      };
    }
  }

  return { MockAudioContext, instances };
}

function createSpyDomEnv() {
  const noop = () => {};
  const drawnTexts = [];
  const winListeners = new Map();
  const canvasListeners = new Map();

  const trackAdd = (map, evt, fn) => {
    if (!map.has(evt)) {
      map.set(evt, new Set());
    }
    map.get(evt).add(fn);
  };
  const trackRemove = (map, evt, fn) => {
    map.get(evt)?.delete(fn);
  };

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
    style: {},
    addEventListener: (evt, fn) => trackAdd(canvasListeners, evt, fn),
    removeEventListener: (evt, fn) => trackRemove(canvasListeners, evt, fn),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 960, height: 540 }),
    getContext: (type) => (type === '2d' ? fakeCtx : null)
  };
  const fakeDoc = {
    getElementById: (id) => (id === GAME_CONFIG.canvasId ? fakeCanvas : null),
    createElement: (tag) =>
      tag === 'canvas'
        ? { width: 0, height: 0, getContext: (t) => (t === '2d' ? fakeCtx : null) }
        : null
  };
  fakeCanvas.ownerDocument = fakeDoc;

  const fakeWin = {
    devicePixelRatio: 1,
    addEventListener: (evt, fn) => trackAdd(winListeners, evt, fn),
    removeEventListener: (evt, fn) => trackRemove(winListeners, evt, fn),
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: noop
  };

  return {
    fakeDoc,
    fakeWin,
    drawnTexts,
    getWindowListenerCount: (evt) => winListeners.get(evt)?.size ?? 0,
    getCanvasListenerCount: (evt) => canvasListeners.get(evt)?.size ?? 0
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

function pressKeyM(boot, repeat = false) {
  boot.input.handleKeyDown('KeyM', repeat);
  boot.game.step(1 / 60);
  boot.input.handleKeyUp('KeyM');
}

function clickAudioPill(boot, inMenu = false) {
  const rect = inMenu ? getMenuAudioHudLayout(GAME_CONFIG) : getAudioHudLayout(GAME_CONFIG);
  const cx = rect.x + rect.width * 0.5;
  const cy = rect.y + rect.height * 0.5;
  boot.input.handlePointerMove(cx, cy, true);
  boot.input.handlePointerDown(0, cx, cy, true);
  boot.game.step(1 / 60);
  boot.input.handlePointerUp(0, cx, cy, true);
}

function renderedAudioLabels(drawnTexts) {
  return drawnTexts.filter((t) => t.text === '[M] SOUND' || t.text === '[M] MUTED');
}

function rectsOverlap(a, b) {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

test('getMenuAudioHudLayout clears all three menu panels and hit-tests consistently', () => {
  const menuPill = getMenuAudioHudLayout(GAME_CONFIG);
  for (const screen of [MENU_SCREENS.TITLE, MENU_SCREENS.LEVEL_SELECT, MENU_SCREENS.CONTROLS]) {
    const layout = getMenuOverlayLayout({ screen, levels: CAMPAIGN_LEVELS });
    assert.equal(rectsOverlap(menuPill, layout.panel), false, `Expected menu pill clear of ${screen} panel`);
  }
  assert.equal(hitTestMenuAudioToggleButton(menuPill.x + 12, menuPill.y + 12, GAME_CONFIG), true);
  assert.equal(hitTestMenuAudioToggleButton(10, 10, GAME_CONFIG), false);
});

test('M shortcut and mute pill toggle audio consistently in TITLE, LEVEL_SELECT, and CONTROLS without triggering menu actions', () => {
  withMockRaf(() => {
    const env = createSpyDomEnv();
    const { MockAudioContext, instances } = createTrackingMockAudioEnv();
    const boot = bootstrapGame({
      doc: env.fakeDoc,
      win: env.fakeWin,
      levels: CAMPAIGN_LEVELS,
      progressionOptions: { storage: createMemoryStorage() },
      audioOptions: { AudioContextClass: MockAudioContext },
      startInMenu: true
    });

    const muteEvents = [];
    boot.events.on('audio:muteChanged', (p) => muteEvents.push(p.muted));

    // Unlock audio context once so gain verification works without eager creation or recreation
    boot.audio.unlock(boot.state);
    assert.equal(instances.length, 1);

    // 1. TITLE screen: M toggles mute -> muted=true, does not launch campaign, renders single [M] MUTED badge
    assert.equal(boot.state.getMode(), GAME_MODES.MENU);
    assert.equal(boot.menu.getSnapshot().screen, MENU_SCREENS.TITLE);
    pressKeyM(boot);
    assert.equal(boot.audio.isMuted(), true);
    assert.equal(boot.state.getMode(), GAME_MODES.MENU);
    assert.equal(boot.menu.getSnapshot().screen, MENU_SCREENS.TITLE);
    assert.deepEqual(muteEvents, [true]);

    // Key repeat on KeyM is ignored cleanly
    boot.input.handleKeyDown('KeyM', false);
    boot.game.step(1 / 60);
    boot.input.handleKeyDown('KeyM', true);
    boot.game.step(1 / 60);
    boot.input.handleKeyUp('KeyM');
    assert.equal(boot.audio.isMuted(), false);
    assert.deepEqual(muteEvents, [true, false]);

    env.drawnTexts.length = 0;
    boot.game.render(0);
    assert.deepEqual(renderedAudioLabels(env.drawnTexts).map((t) => t.text), ['[M] SOUND']);

    // Clicking menu pill on TITLE toggles mute cleanly without launching buttons
    clickAudioPill(boot, true);
    assert.equal(boot.audio.isMuted(), true);
    assert.equal(boot.state.getMode(), GAME_MODES.MENU);
    env.drawnTexts.length = 0;
    boot.game.render(0);
    assert.deepEqual(renderedAudioLabels(env.drawnTexts).map((t) => t.text), ['[M] MUTED']);

    // 2. LEVEL_SELECT: preserves mute state, M unmutes then mutes cleanly
    boot.menu.openLevelSelect();
    assert.equal(boot.audio.isMuted(), true);
    env.drawnTexts.length = 0;
    boot.game.render(0);
    assert.deepEqual(renderedAudioLabels(env.drawnTexts).map((t) => t.text), ['[M] MUTED']);

    pressKeyM(boot);
    assert.equal(boot.audio.isMuted(), false);
    assert.equal(boot.menu.getSnapshot().screen, MENU_SCREENS.LEVEL_SELECT);
    env.drawnTexts.length = 0;
    boot.game.render(0);
    assert.deepEqual(renderedAudioLabels(env.drawnTexts).map((t) => t.text), ['[M] SOUND']);

    // 3. CONTROLS: M toggles mute, click toggles back, screen stays CONTROLS
    boot.menu.openControls();
    pressKeyM(boot);
    assert.equal(boot.audio.isMuted(), true);
    assert.equal(boot.menu.getSnapshot().screen, MENU_SCREENS.CONTROLS);
    env.drawnTexts.length = 0;
    boot.game.render(0);
    assert.deepEqual(renderedAudioLabels(env.drawnTexts).map((t) => t.text), ['[M] MUTED']);

    clickAudioPill(boot, true);
    assert.equal(boot.audio.isMuted(), false);
    assert.equal(boot.menu.getSnapshot().screen, MENU_SCREENS.CONTROLS);
    assert.equal(instances.length, 1);

    boot.destroy();
  });
});

test('Mute toggles cleanly across RUNNING, PAUSED, Victory, Failure, and Campaign Completion while preserving state across transitions and restarts', () => {
  withMockRaf(() => {
    const env = createSpyDomEnv();
    const { MockAudioContext, instances } = createTrackingMockAudioEnv();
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
      audioOptions: { AudioContextClass: MockAudioContext },
      startInMenu: true
    });

    boot.audio.unlock(boot.state);
    const masterGain = instances[0].gains[0];
    const muteEvents = [];
    boot.events.on('audio:muteChanged', (p) => muteEvents.push(p.muted));

    // Mute in MENU, then start Level 1 -> RUNNING preserves muted=true and gain=0
    pressKeyM(boot);
    assert.equal(boot.audio.isMuted(), true);
    boot.menu.activateButton('start-campaign');
    assert.equal(boot.state.getMode(), GAME_MODES.RUNNING);
    assert.equal(boot.audio.isMuted(), true);
    assert.equal(boot.audio.isPaused(), false);
    assert.equal(masterGain.gain.value, 0);

    // RUNNING: M unmutes once (no double toggle!) and restores masterVolume; movement continues smoothly
    const startPos = boot.player.getPosition();
    boot.input.handleKeyDown('KeyD', false);
    boot.input.handleKeyDown('KeyM', false);
    boot.game.step(0.1);
    boot.input.handleKeyUp('KeyM');
    boot.input.handleKeyUp('KeyD');
    assert.equal(boot.audio.isMuted(), false);
    assert.ok(Math.abs(masterGain.gain.value - AUDIO_CONFIG.masterVolume) < 1e-9);
    assert.ok(boot.player.getPosition().x > startPos.x);

    // Clicking audio pill while RUNNING & standing right beside a gate does NOT toggle gate
    const gate = boot.gates.get('l1-gate-sluice');
    const gateSnap = gate.getSnapshot();
    const pillRect = getAudioHudLayout(GAME_CONFIG);
    boot.player.setPosition(gateSnap.x, gateSnap.y);
    const gateOpenBefore = gate.isOpen();
    assert.equal(hitTestAudioToggleButton(pillRect.x + 10, pillRect.y + 10, GAME_CONFIG), true);
    clickAudioPill(boot, false);
    assert.equal(boot.audio.isMuted(), true);
    assert.equal(gate.isOpen(), gateOpenBefore);

    // PAUSED: M unmutes without unpausing/restarting; masterGain stays 0 until resume
    boot.game.pause();
    assert.equal(boot.state.getMode(), GAME_MODES.PAUSED);
    assert.equal(boot.audio.isPaused(), true);
    assert.equal(boot.audio.isMuted(), true);
    env.drawnTexts.length = 0;
    boot.game.render(0);
    const pauseIdx = env.drawnTexts.findIndex((t) => t.text === 'PAUSED');
    const mutedIdx = env.drawnTexts.findIndex((t) => t.text === '[M] MUTED');
    assert.ok(pauseIdx !== -1 && mutedIdx > pauseIdx, 'Audio HUD should render legibly above Pause overlay');

    pressKeyM(boot);
    assert.equal(boot.state.getMode(), GAME_MODES.PAUSED);
    assert.equal(boot.audio.isMuted(), false);
    assert.equal(masterGain.gain.value, 0);
    env.drawnTexts.length = 0;
    boot.game.render(0);
    assert.deepEqual(renderedAudioLabels(env.drawnTexts).map((t) => t.text), ['[M] SOUND']);

    // Toggle back to muted while PAUSED -> resuming preserves muted=true and keeps gain=0
    clickAudioPill(boot, false);
    assert.equal(boot.audio.isMuted(), true);
    boot.game.resume();
    assert.equal(boot.state.getMode(), GAME_MODES.RUNNING);
    assert.equal(boot.audio.isMuted(), true);
    assert.equal(masterGain.gain.value, 0);

    // Restart preserves muted state
    boot.restart();
    assert.equal(boot.audio.isMuted(), true);
    assert.equal(masterGain.gain.value, 0);

    // VICTORY overlay on Level 1: charge flywheel, open sluice, equalize vessels, inspect turbine core
    boot.loadLevel(1);
    assert.equal(boot.audio.isMuted(), true); // preserved across level transition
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
    boot.interaction.interactWith('l1-turbine-core');
    boot.game.step(1 / 60);
    assert.equal(boot.puzzle.isCompleted(), true);

    env.drawnTexts.length = 0;
    boot.game.render(0);
    const victoryIdx = env.drawnTexts.findIndex((t) => t.text === 'CHAMBER STABILIZED');
    const victoryMutedIdx = env.drawnTexts.findIndex((t) => t.text === '[M] MUTED');
    assert.ok(victoryIdx !== -1 && victoryMutedIdx > victoryIdx);

    // Toggle mute via M & pill click on Victory overlay -> does not restart or leave Victory
    pressKeyM(boot);
    assert.equal(boot.puzzle.isCompleted(), true);
    assert.equal(boot.audio.isMuted(), false);
    env.drawnTexts.length = 0;
    boot.game.render(0);
    assert.deepEqual(renderedAudioLabels(env.drawnTexts).map((t) => t.text), ['[M] SOUND']);

    clickAudioPill(boot, false); // mute again via pill click before advancing
    assert.equal(boot.puzzle.isCompleted(), true);
    assert.equal(boot.audio.isMuted(), true);

    // Level transition via loadLevel(4) preserves muted=true; trigger FAILURE overlay via 3 torque spikes
    boot.loadLevel(4);
    assert.equal(boot.audio.isMuted(), true);
    boot.input.handleKeyDown('Space', false);
    for (let i = 0; i < 900 && !boot.puzzle.isFailed(); i += 1) {
      boot.game.step(1 / 60);
    }
    boot.input.handleKeyUp('Space');
    assert.equal(boot.puzzle.isFailed(), true);

    env.drawnTexts.length = 0;
    boot.game.render(0);
    const failIdx = env.drawnTexts.findIndex((t) => t.text === 'CHAMBER FAILED');
    const failMutedIdx = env.drawnTexts.findIndex((t) => t.text === '[M] MUTED');
    assert.ok(failIdx !== -1 && failMutedIdx > failIdx);

    // Toggle mute on Failure overlay via M without triggering restart
    pressKeyM(boot);
    assert.equal(boot.puzzle.isFailed(), true);
    assert.equal(boot.audio.isMuted(), false);
    env.drawnTexts.length = 0;
    boot.game.render(0);
    assert.deepEqual(renderedAudioLabels(env.drawnTexts).map((t) => t.text), ['[M] SOUND']);

    // Level 5 Campaign Completion screen: M and pill toggle cleanly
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

    boot.loadLevel(5);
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
    boot.game.step(1 / 60);
    assert.equal(boot.puzzle.isCompleted(), true);

    env.drawnTexts.length = 0;
    boot.game.render(0);
    const campIdx = env.drawnTexts.findIndex((t) => t.text === 'CAMPAIGN COMPLETED');
    const campSoundIdx = env.drawnTexts.findIndex((t) => t.text === '[M] SOUND');
    assert.ok(campIdx !== -1 && campSoundIdx > campIdx);

    pressKeyM(boot);
    assert.equal(boot.audio.isMuted(), true);
    assert.equal(boot.puzzle.isCompleted(), true);

    clickAudioPill(boot, false);
    assert.equal(boot.audio.isMuted(), false);
    assert.equal(boot.puzzle.isCompleted(), true);
    pressKeyM(boot);
    assert.equal(boot.audio.isMuted(), true);

    // Return to MAIN MENU preserves mute state and accumulates 0 duplicate listeners/AudioContexts
    const winKeydownBefore = env.getWindowListenerCount('keydown');
    const muteListenersBefore = boot.events.listenerCount('audio:muteChanged');
    const spikeListenersBefore = boot.events.listenerCount('torque:spikeTriggered');

    boot.game.enterMenu({ startLoop: true });
    assert.equal(boot.state.getMode(), GAME_MODES.MENU);
    assert.equal(boot.audio.isMuted(), true);

    for (let c = 0; c < 3; c += 1) {
      boot.loadLevel(1);
      boot.game.pause();
      boot.restart();
      boot.game.enterMenu({ startLoop: true });
    }
    assert.equal(boot.audio.isMuted(), true);
    assert.equal(env.getWindowListenerCount('keydown'), winKeydownBefore);
    assert.equal(boot.events.listenerCount('audio:muteChanged'), muteListenersBefore);
    assert.equal(boot.events.listenerCount('torque:spikeTriggered'), spikeListenersBefore);
    assert.equal(instances.length, 1);

    // Emit audio:muteChanged count check (1 event per actual toggle)
    const countBefore = muteEvents.length;
    pressKeyM(boot);
    assert.equal(muteEvents.length, countBefore + 1);
    assert.equal(boot.audio.isMuted(), false);

    boot.destroy();
  });
});
