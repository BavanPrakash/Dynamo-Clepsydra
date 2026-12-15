import test from 'node:test';
import assert from 'node:assert/strict';

import {
  AUDIO_CONFIG,
  GAME_CONFIG,
  TORQUE_CONFIG,
  bindBrowserAudioUnlock,
  createAudioManager,
  createEventBus,
  createGame,
  createInputController
} from '../src/core/index.js';
import {
  createEnergyManager,
  createFlywheelSystem,
  createTorqueAudioController,
  createTorqueSystem
} from '../src/systems/index.js';
import { PALETTE, createAudioHudLayer, getAudioHudLayout, hitTestAudioToggleButton } from '../src/ui/index.js';
import { bootstrapGame } from '../src/main.js';

function createMockAudioContextEnv({ initialState = 'running', throwOnConstruct = false } = {}) {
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
      if (throwOnConstruct) {
        throw new Error('Blocked by policy');
      }
      this.state = initialState;
      this.currentTime = 1.0;
      this.sampleRate = 44100;
      this.destination = { kind: 'destination' };
      this.oscillators = [];
      this.bufferSources = [];
      this.gains = [];
      this.resumeCalls = 0;
      this.closeCalls = 0;
      instances.push(this);
    }

    resume() {
      this.resumeCalls += 1;
      this.state = 'running';
      return Promise.resolve();
    }

    close() {
      this.closeCalls += 1;
      this.state = 'closed';
      return Promise.resolve();
    }

    createGain() {
      const node = {
        kind: 'gain',
        gain: makeParam(1),
        connectedTo: [],
        connect(target) {
          this.connectedTo.push(target);
          return target;
        },
        disconnect() {}
      };
      this.gains.push(node);
      return node;
    }

    createDynamicsCompressor() {
      return {
        kind: 'compressor',
        connect(target) {
          return target;
        }
      };
    }

    createOscillator() {
      const node = {
        kind: 'oscillator',
        type: 'sine',
        frequency: makeParam(440),
        startedAt: null,
        stoppedAt: null,
        stoppedCalls: 0,
        onended: null,
        connect(target) {
          return target;
        },
        disconnect() {},
        start(t) {
          this.startedAt = t;
        },
        stop(t) {
          this.stoppedAt = t;
          this.stoppedCalls += 1;
        }
      };
      this.oscillators.push(node);
      return node;
    }

    createBuffer(channels, length, sampleRate) {
      const channelData = new Float32Array(length);
      return {
        numberOfChannels: channels,
        length,
        sampleRate,
        getChannelData: () => channelData
      };
    }

    createBufferSource() {
      const node = {
        kind: 'bufferSource',
        buffer: null,
        startedAt: null,
        stoppedAt: null,
        stoppedCalls: 0,
        onended: null,
        connect(target) {
          return target;
        },
        disconnect() {},
        start(t) {
          this.startedAt = t;
        },
        stop(t) {
          this.stoppedAt = t;
          this.stoppedCalls += 1;
        }
      };
      this.bufferSources.push(node);
      return node;
    }

    createBiquadFilter() {
      return {
        kind: 'biquadFilter',
        type: 'bandpass',
        frequency: makeParam(800),
        Q: makeParam(1),
        connect(target) {
          return target;
        }
      };
    }
  }

  return { MockAudioContext, instances };
}

test('AUDIO_CONFIG defaults and createAudioManager initialization handle unavailable Web Audio safely', () => {
  assert.equal(Object.isFrozen(AUDIO_CONFIG), true);
  assert.equal(GAME_CONFIG.audio, AUDIO_CONFIG);
  assert.equal(AUDIO_CONFIG.enabled, true);
  assert.equal(AUDIO_CONFIG.masterVolume, 0.55);
  assert.equal(AUDIO_CONFIG.muted, false);

  const noAudio = createAudioManager({ AudioContextClass: null });
  assert.equal(noAudio.isAvailable(), false);
  assert.equal(noAudio.unlock(), false);
  assert.equal(noAudio.scheduleTone({ frequency: 120 }), false);
  assert.equal(noAudio.getSnapshot().available, false);
  noAudio.destroy();

  const { MockAudioContext } = createMockAudioContextEnv({ throwOnConstruct: true });
  const failingAudio = createAudioManager({ AudioContextClass: MockAudioContext });
  assert.equal(failingAudio.unlock(), false);
  assert.equal(failingAudio.isAvailable(), false);
  assert.equal(failingAudio.scheduleTone({ frequency: 120 }), false);
  failingAudio.destroy();
});

test('AudioManager respects autoplay restrictions, creates a single reused AudioContext on user gesture, and cleans up', () => {
  const { MockAudioContext, instances } = createMockAudioContextEnv({ initialState: 'suspended' });
  const audio = createAudioManager({ AudioContextClass: MockAudioContext });

  // No AudioContext created eagerly prior to user interaction.
  assert.equal(instances.length, 0);
  assert.equal(audio.isUnlocked(), false);
  assert.equal(audio.scheduleTone({ frequency: 110 }), false);
  assert.equal(instances.length, 0);

  // bindBrowserAudioUnlock only constructs/resumes context after a legitimate user event.
  const winListeners = new Map();
  const canvasListeners = new Map();
  const fakeWin = {
    addEventListener(evt, fn) {
      winListeners.set(evt, fn);
    },
    removeEventListener(evt, fn) {
      if (winListeners.get(evt) === fn) {
        winListeners.delete(evt);
      }
    }
  };
  const fakeCanvas = {
    addEventListener(evt, fn) {
      canvasListeners.set(evt, fn);
    },
    removeEventListener(evt, fn) {
      if (canvasListeners.get(evt) === fn) {
        canvasListeners.delete(evt);
      }
    }
  };

  bindBrowserAudioUnlock({ targetWindow: fakeWin, canvas: fakeCanvas, audio });
  assert.equal(instances.length, 0);
  assert.ok(winListeners.has('keydown'));

  // Trigger user gesture -> creates single suspended context and calls resume().
  winListeners.get('keydown')();
  assert.equal(instances.length, 1);
  assert.equal(instances[0].resumeCalls, 1);
  assert.equal(audio.isUnlocked(), true);
  // Listeners automatically clean up after unlock.
  assert.equal(winListeners.size, 0);
  assert.equal(canvasListeners.size, 0);

  // Subsequent unlock() reuses the exact same AudioContext instance.
  audio.unlock();
  assert.equal(instances.length, 1);
  assert.equal(audio.scheduleTone({ frequency: 120, duration: 0.2 }), true);
  assert.equal(instances[0].oscillators.length, 1);

  audio.destroy();
  assert.equal(instances[0].closeCalls, 1);
});

test('master volume and mute controls affect gain output and prevent playback when muted', () => {
  const { MockAudioContext, instances } = createMockAudioContextEnv({ initialState: 'running' });
  const events = createEventBus();
  const audio = createAudioManager({ AudioContextClass: MockAudioContext, events });

  audio.unlock();
  const masterGainNode = instances[0].gains[0];
  assert.ok(Math.abs(masterGainNode.gain.value - AUDIO_CONFIG.masterVolume) < 1e-9);

  // Master volume changes master gain immediately and clamps bounds cleanly.
  audio.setMasterVolume(0.25);
  assert.ok(Math.abs(masterGainNode.gain.value - 0.25) < 1e-9);
  audio.setMasterVolume(2.5);
  assert.equal(masterGainNode.gain.value, 1);
  assert.throws(() => audio.setMasterVolume(Number.NaN), TypeError);

  // Playback works unmuted.
  assert.equal(audio.scheduleTone({ frequency: 100 }), true);
  const voiceCountBeforeMute = instances[0].oscillators.length;

  // Muting zeros gain, stops active voices, and blocks new playback.
  audio.setMuted(true);
  assert.equal(masterGainNode.gain.value, 0);
  assert.equal(audio.scheduleTone({ frequency: 100 }), false);
  assert.equal(instances[0].oscillators.length, voiceCountBeforeMute);

  // Unmuting restores volume.
  audio.toggleMuted();
  assert.equal(audio.isMuted(), false);
  assert.equal(masterGainNode.gain.value, 1);
  assert.equal(audio.scheduleTone({ frequency: 100 }), true);

  audio.destroy();
});

test('torque audio cues respond once per warning, settle on warningEnded, and trigger single spike & recovery cues', () => {
  const { MockAudioContext, instances } = createMockAudioContextEnv({ initialState: 'running' });
  const events = createEventBus();
  const input = createInputController(GAME_CONFIG.inputBindings);
  const flywheel = createFlywheelSystem({ events });
  const energyManager = createEnergyManager({ flywheel, events });
  const torque = createTorqueSystem({
    flywheel,
    energyManager,
    events,
    config: {
      ...TORQUE_CONFIG,
      enabled: true,
      warningThreshold: 60,
      criticalThreshold: 100,
      baseAccumulationRate: 50,
      disruptionDurationSeconds: 0.2,
      cooldownDurationSeconds: 0.3
    }
  });
  const audio = createAudioManager({ AudioContextClass: MockAudioContext, events });
  const torqueAudio = createTorqueAudioController({ audio, torque, events });

  const game = createGame({
    config: GAME_CONFIG,
    input,
    events,
    systems: [flywheel, energyManager, torque, torqueAudio]
  });
  game.init();
  game.start({ startLoop: false });
  audio.unlock();

  const ctx = instances[0];

  // Cross warning threshold once -> 1 warning cue (2 harmonic oscillators)
  input.handleKeyDown('Space', false);
  game.step(1.3); // instability 65 (>= 60)
  assert.equal(torqueAudio.getSnapshot().warningCueCount, 1);
  const oscAfterWarning = ctx.oscillators.length;

  // Continue charging inside warning zone (still below 100) -> no duplicate warning audio
  game.step(0.4); // instability 85 (< 100)
  assert.equal(torqueAudio.getSnapshot().warningCueCount, 1);
  assert.equal(ctx.oscillators.length, oscAfterWarning);

  // Release and drop below warningThreshold -> settles active warning sound without starting new cue
  input.handleKeyUp('Space');
  game.step(2.0); // instability decays below 60
  assert.equal(torqueAudio.getSnapshot().warningActive, false);
  assert.ok(ctx.oscillators[0].stoppedCalls >= 1);

  // Push to critical spike -> single impact + electrical crackle
  input.handleKeyDown('Space', false);
  game.step(1.5);
  assert.equal(torque.getSpikeCount(), 1);
  assert.equal(torqueAudio.getSnapshot().spikeCueCount, 1);
  assert.equal(ctx.bufferSources.length, 1);

  // Duplicate manual emission for same spikeCount is ignored cleanly
  events.emit('torque:spikeTriggered', { spikeCount: 1 });
  assert.equal(torqueAudio.getSnapshot().spikeCueCount, 1);

  // Wait through disruption + cooldown -> recovery cue fires once
  game.step(0.6);
  assert.equal(torqueAudio.getSnapshot().recoveryCueCount, 1);

  game.destroy();
  audio.destroy();
});

test('pause silences torque audio, resume restores it, restart clears active cues, destroy removes listeners, and disabled torque stays silent', () => {
  const { MockAudioContext, instances } = createMockAudioContextEnv({ initialState: 'running' });
  const events = createEventBus();
  const input = createInputController(GAME_CONFIG.inputBindings);
  const flywheel = createFlywheelSystem({ events });
  const energyManager = createEnergyManager({ flywheel, events });
  const torque = createTorqueSystem({
    flywheel,
    energyManager,
    events,
    config: { ...TORQUE_CONFIG, enabled: true, warningThreshold: 50, baseAccumulationRate: 100 }
  });
  const audio = createAudioManager({ AudioContextClass: MockAudioContext, events });
  const torqueAudio = createTorqueAudioController({ audio, torque, events });

  const game = createGame({
    config: GAME_CONFIG,
    input,
    events,
    systems: [flywheel, energyManager, torque, torqueAudio],
    onRestart: (ctx) => {
      flywheel.reset(ctx);
      energyManager.reset({ resetFlywheel: false }, ctx);
      torque.reset(ctx);
      torqueAudio.reset(ctx);
    }
  });
  game.init();
  game.start({ startLoop: false });
  audio.unlock();

  const masterGainNode = instances[0].gains[0];
  const spikeListenersBefore = events.listenerCount('torque:spikeTriggered');
  assert.equal(spikeListenersBefore, 1);

  // Trigger warning audio, then pause -> audio pauses & silences master gain
  events.emit('torque:warningStarted', {});
  assert.equal(torqueAudio.getSnapshot().warningActive, true);
  game.pause();
  assert.equal(audio.isPaused(), true);
  assert.equal(masterGainNode.gain.value, 0);

  // Warning event emitted while paused produces nothing
  events.emit('torque:warningStarted', {});
  assert.equal(torqueAudio.getSnapshot().warningCueCount, 1);

  // Resume restores master gain and playback capability
  game.resume();
  assert.equal(audio.isPaused(), false);
  assert.ok(Math.abs(masterGainNode.gain.value - AUDIO_CONFIG.masterVolume) < 1e-9);

  // Keyboard M toggles mute cleanly in update loop
  input.handleKeyDown('KeyM', false);
  game.step(0.05);
  assert.equal(audio.isMuted(), true);
  input.handleKeyUp('KeyM');
  input.handleKeyDown('KeyM', false);
  game.step(0.05);
  assert.equal(audio.isMuted(), false);

  // Restart clears active voices and resets tracking so spike #1 replays after restart
  input.handleKeyUp('KeyM');
  input.handleKeyDown('Space', false);
  game.step(1.0);
  assert.equal(torqueAudio.getSnapshot().spikeCueCount, 1);
  game.restart();
  assert.equal(torqueAudio.getSnapshot().lastSpikePlayed, 0);
  assert.equal(torqueAudio.getSnapshot().warningActive, false);

  // Disabled torque emits zero torque audio even if torque events are fired
  torque.setEnabled(false);
  const oscBeforeDisabled = instances[0].oscillators.length;
  events.emit('torque:spikeTriggered', { spikeCount: 99 });
  events.emit('torque:warningStarted', {});
  events.emit('torque:recovered', { spikeCount: 99 });
  assert.equal(instances[0].oscillators.length, oscBeforeDisabled);

  // Destroy removes all EventBus subscriptions cleanly
  game.destroy();
  audio.destroy();
  assert.equal(events.listenerCount('torque:spikeTriggered'), 0);
  assert.equal(events.listenerCount('torque:warningStarted'), 0);
  assert.equal(events.listenerCount('torque:recovered'), 0);
  assert.equal(events.listenerCount('game:paused'), 0);
});

test('AudioHudLayer renders mute state cleanly without HUD overlap and integrates into bootstrapGame', () => {
  const audioRect = getAudioHudLayout(GAME_CONFIG);
  assert.ok(audioRect.x > 22 + 252);
  assert.ok(audioRect.x + audioRect.width < 960 - 236 - 16);
  assert.equal(hitTestAudioToggleButton(audioRect.x + 10, audioRect.y + 10, GAME_CONFIG), true);
  assert.equal(hitTestAudioToggleButton(10, 10, GAME_CONFIG), false);

  const texts = [];
  const hudCtx = {
    globalAlpha: 1,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    arc() {},
    fill() {},
    stroke() {},
    fillText(text) {
      texts.push(String(text));
    }
  };

  const audioHud = createAudioHudLayer();
  audioHud({
    ctx: hudCtx,
    state: { systems: { audio: { enabled: true, muted: false, unlocked: true } } },
    config: GAME_CONFIG,
    palette: PALETTE
  });
  audioHud({
    ctx: hudCtx,
    state: { systems: { audio: { enabled: true, muted: true, unlocked: true } } },
    config: GAME_CONFIG,
    palette: PALETTE
  });
  assert.deepEqual(texts, ['[M] SOUND', '[M] MUTED']);

  // Verify bootstrapGame integration safely without Web Audio hardware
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
    assert.ok(instance.audio);
    assert.ok(instance.torqueAudio);
    assert.equal(instance.torque.isEnabled(), false);
    assert.equal(instance.audio.getSnapshot().initialized, false);
    assert.equal(instance.pipeline.hasLayer('ui-audio-hud'), true);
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
