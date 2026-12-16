import test from 'node:test';
import assert from 'node:assert/strict';

import {
  AUDIO_BUSES,
  AUDIO_CONFIG,
  GAME_CONFIG,
  createAudioLifecycleController,
  createAudioManager,
  createEventBus,
  createGame,
  createInputController
} from '../src/core/index.js';
import { CAMPAIGN_LEVELS } from '../src/levels/index.js';
import { bootstrapGame } from '../src/main.js';

function createMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k)
  };
}

function createGraphMockAudioEnv({ initialState = 'running' } = {}) {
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
      this.state = initialState;
      this.currentTime = 1.0;
      this.sampleRate = 44100;
      this.destination = { kind: 'destination', inputs: [] };
      this.gains = [];
      this.compressors = [];
      this.oscillators = [];
      this.bufferSources = [];
      this.filters = [];
      this.closeCalls = 0;
      instances.push(this);
    }

    resume() {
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
        disconnectCount: 0,
        connect(target) {
          this.connectedTo.push(target);
          target?.inputs?.push?.(this);
          return target;
        },
        disconnect() {
          this.disconnectCount += 1;
        }
      };
      this.gains.push(node);
      return node;
    }

    createDynamicsCompressor() {
      const node = {
        kind: 'compressor',
        inputs: [],
        connectedTo: [],
        connect(target) {
          this.connectedTo.push(target);
          target?.inputs?.push?.(this);
          return target;
        }
      };
      this.compressors.push(node);
      return node;
    }

    createOscillator() {
      const node = {
        kind: 'oscillator',
        type: 'sine',
        frequency: makeParam(440),
        connectedTo: [],
        startedAt: null,
        stoppedAt: null,
        stoppedCalls: 0,
        disconnectCount: 0,
        onended: null,
        connect(target) {
          this.connectedTo.push(target);
          return target;
        },
        disconnect() {
          this.disconnectCount += 1;
        },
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
      const data = new Float32Array(length);
      return {
        numberOfChannels: channels,
        length,
        sampleRate,
        getChannelData: () => data
      };
    }

    createBufferSource() {
      const node = {
        kind: 'bufferSource',
        buffer: null,
        loop: false,
        connectedTo: [],
        startedAt: null,
        stoppedAt: null,
        stoppedCalls: 0,
        disconnectCount: 0,
        onended: null,
        connect(target) {
          this.connectedTo.push(target);
          return target;
        },
        disconnect() {
          this.disconnectCount += 1;
        },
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
      const node = {
        kind: 'biquadFilter',
        type: 'bandpass',
        frequency: makeParam(800),
        Q: makeParam(1),
        connectedTo: [],
        disconnectCount: 0,
        connect(target) {
          this.connectedTo.push(target);
          return target;
        },
        disconnect() {
          this.disconnectCount += 1;
        }
      };
      this.filters.push(node);
      return node;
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

test('Audio buses: default/explicit SFX and ambience routing, independent bus volumes, mute/pause/disabled guards, and invalid bus safety', () => {
  const { MockAudioContext, instances } = createGraphMockAudioEnv();
  const events = createEventBus();
  const audio = createAudioManager({ AudioContextClass: MockAudioContext, events });
  audio.unlock();

  assert.equal(instances.length, 1);
  const ctx = instances[0];
  const masterGain = ctx.gains[0];
  const sfxGain = ctx.gains[1];
  const ambienceGain = ctx.gains[2];
  const compressor = ctx.compressors[0];

  // Bus topology: sfxGain -> compressor -> masterGain -> destination; ambienceGain -> compressor -> masterGain
  assert.equal(sfxGain.connectedTo[0], compressor);
  assert.equal(ambienceGain.connectedTo[0], compressor);
  assert.equal(compressor.connectedTo[0], masterGain);
  assert.equal(masterGain.connectedTo[0], ctx.destination);

  // Default routing lands on sfxGain; explicit sfx/ambience land on their respective bus gains
  assert.equal(audio.scheduleTone({ frequency: 180 }), true);
  assert.equal(ctx.gains[3].connectedTo[0], sfxGain);

  assert.equal(audio.scheduleNoise({ frequency: 600, bus: AUDIO_BUSES.SFX }), true);
  assert.equal(ctx.gains[4].connectedTo[0], sfxGain);

  assert.equal(audio.scheduleTone({ frequency: 65, bus: AUDIO_BUSES.AMBIENCE }), true);
  assert.equal(ctx.gains[5].connectedTo[0], ambienceGain);

  // Independent bus volume controls + snapshot consistency
  assert.ok(Math.abs(sfxGain.gain.value - AUDIO_CONFIG.sfxVolume) < 1e-9);
  assert.ok(Math.abs(ambienceGain.gain.value - AUDIO_CONFIG.ambienceVolume) < 1e-9);

  audio.setSfxVolume(0.4);
  assert.ok(Math.abs(sfxGain.gain.value - 0.4) < 1e-9);
  assert.ok(Math.abs(ambienceGain.gain.value - AUDIO_CONFIG.ambienceVolume) < 1e-9);

  audio.setAmbienceVolume(0.7);
  assert.ok(Math.abs(ambienceGain.gain.value - 0.7) < 1e-9);
  assert.ok(Math.abs(sfxGain.gain.value - 0.4) < 1e-9);
  assert.equal(audio.getSnapshot().sfxVolume, 0.4);
  assert.equal(audio.getSnapshot().ambienceVolume, 0.7);

  // Master volume and mute affect overall masterGain while preserving independent bus settings
  audio.setMasterVolume(0.25);
  assert.ok(Math.abs(masterGain.gain.value - 0.25) < 1e-9);
  audio.setMuted(true);
  assert.equal(masterGain.gain.value, 0);
  assert.equal(audio.scheduleTone({ frequency: 180, bus: AUDIO_BUSES.AMBIENCE }), false);
  audio.setMuted(false);
  assert.ok(Math.abs(masterGain.gain.value - 0.25) < 1e-9);

  // Paused and disabled silence masterGain and block both buses
  audio.setPaused(true);
  assert.equal(masterGain.gain.value, 0);
  assert.equal(audio.scheduleTone({ frequency: 180, bus: AUDIO_BUSES.SFX }), false);
  assert.equal(audio.scheduleNoise({ frequency: 400, bus: AUDIO_BUSES.AMBIENCE }), false);
  audio.setPaused(false);
  assert.ok(Math.abs(masterGain.gain.value - 0.25) < 1e-9);

  audio.setEnabled(false);
  assert.equal(masterGain.gain.value, 0);
  assert.equal(audio.scheduleTone({ frequency: 180, bus: AUDIO_BUSES.AMBIENCE }), false);
  audio.setEnabled(true);

  // Invalid bus validation fails safely without leaking nodes
  const oscCountBeforeInvalid = ctx.oscillators.length;
  assert.throws(() => audio.getBusVolume('music'), RangeError);
  assert.throws(() => audio.setBusVolume('invalid', 0.5), RangeError);
  assert.throws(() => audio.scheduleTone({ frequency: 180, bus: 'music' }), RangeError);
  assert.throws(() => audio.scheduleNoise({ frequency: 500, bus: '' }), RangeError);
  assert.throws(() => audio.startSustainedVoice({ id: 'bad', bus: 'invalid' }), RangeError);
  assert.throws(() => audio.stopByBus('invalid'), RangeError);
  assert.throws(() => audio.setSfxVolume(Number.NaN), TypeError);
  assert.equal(ctx.oscillators.length, oscCountBeforeInvalid);

  audio.destroy();
});

test('Sustained voices: creation, AudioParam updates, duplicate ID guard, tag/single stop, transient isolation, natural end, and destroy cleanup', () => {
  const { MockAudioContext, instances } = createGraphMockAudioEnv();
  const audio = createAudioManager({ AudioContextClass: MockAudioContext });

  // Locked (pre-unlock) returns null without constructing Web Audio nodes
  assert.equal(audio.startSustainedVoice({ id: 'flywheel-hum', frequency: 90 }), null);
  assert.equal(instances.length, 0);

  audio.unlock();
  const ctx = instances[0];
  const sfxGain = ctx.gains[1];
  const ambienceGain = ctx.gains[2];

  // Muted, paused, or disabled states block sustained creation cleanly
  audio.setMuted(true);
  assert.equal(audio.startSustainedVoice({ id: 'flywheel-hum', frequency: 90 }), null);
  audio.setMuted(false);
  audio.setPaused(true);
  assert.equal(audio.startSustainedVoice({ id: 'flywheel-hum', frequency: 90 }), null);
  audio.setPaused(false);
  audio.setEnabled(false);
  assert.equal(audio.startSustainedVoice({ id: 'flywheel-hum', frequency: 90 }), null);
  audio.setEnabled(true);
  assert.equal(ctx.oscillators.length, 0);

  // Create sustained oscillator on SFX + sustained looping noise on AMBIENCE
  const hum = audio.startSustainedVoice({
    id: 'flywheel-hum',
    tag: 'flywheel-loop',
    bus: AUDIO_BUSES.SFX,
    sourceType: 'oscillator',
    type: 'triangle',
    frequency: 85,
    gain: 0.06
  });
  assert.ok(hum);
  assert.equal(hum.isActive(), true);
  assert.equal(audio.hasSustainedVoice('flywheel-hum'), true);
  assert.equal(audio.getSustainedVoiceCount(), 1);
  assert.equal(ctx.oscillators.length, 1);

  const humEnvGain = ctx.oscillators[0].connectedTo[0];
  assert.equal(humEnvGain.connectedTo[0], sfxGain);

  // Smooth frequency and gain updates reuse the exact same oscillator without spawning new nodes
  assert.equal(hum.setFrequency(142, 0.05), true);
  assert.equal(hum.setGain(0.14, 0.05), true);
  assert.equal(ctx.oscillators.length, 1);
  assert.equal(hum.getFrequency(), 142);
  assert.equal(hum.getGain(), 0.14);

  // Duplicate ID without replace returns active handle and creates zero extra nodes
  const duplicate = audio.startSustainedVoice({ id: 'flywheel-hum', frequency: 220 });
  assert.equal(duplicate, hum);
  assert.equal(ctx.oscillators.length, 1);
  assert.equal(audio.getSustainedVoiceCount(), 1);

  // Bursting > maxConcurrentVoices transient SFX does NOT evict active sustained voices
  for (let i = 0; i < AUDIO_CONFIG.maxConcurrentVoices + 6; i += 1) {
    assert.equal(audio.scheduleTone({ frequency: 220 + i * 10, tag: 'burst' }), true);
  }
  assert.equal(hum.isActive(), true);
  assert.equal(audio.getSustainedVoiceCount(), 1);

  // Looping sustained noise voice routes to ambience bus and tracks filter updates
  const waterLoop = audio.startSustainedVoice({
    id: 'water-flow-main',
    tag: 'water-flow',
    bus: AUDIO_BUSES.AMBIENCE,
    sourceType: 'noise',
    frequency: 420,
    q: 1.4,
    gain: 0.08,
    loop: true
  });
  assert.ok(waterLoop);
  assert.equal(ctx.bufferSources[0].loop, true);
  assert.equal(waterLoop.setFrequency(680, 0.04), true);
  assert.equal(ctx.filters[0].connectedTo[0].connectedTo[0], ambienceGain);
  assert.equal(audio.getSustainedVoiceCount(), 2);

  // Individual stop disconnects nodes, stops source, clears tracking, and safely handles repeated stops / onended
  assert.equal(audio.stopSustainedVoice('flywheel-hum', 0.04), true);
  assert.equal(hum.isActive(), false);
  assert.equal(audio.hasSustainedVoice('flywheel-hum'), false);
  assert.equal(ctx.oscillators[0].stoppedCalls, 1);
  assert.ok(ctx.oscillators[0].disconnectCount >= 1);
  hum.stop(0.02);
  ctx.oscillators[0].onended?.();
  assert.equal(hum.setFrequency(100), false);
  assert.equal(hum.setGain(0.1), false);

  // Repeated start/stop with same ID stays clean
  for (let i = 0; i < 3; i += 1) {
    const v = audio.startSustainedVoice({ id: 'flywheel-hum', tag: 'flywheel-loop', frequency: 90 + i });
    assert.ok(v);
    assert.equal(audio.getSustainedVoiceCount(), 2);
    v.stop(0.02);
    assert.equal(audio.getSustainedVoiceCount(), 1);
  }

  // Stop by tag cleans matching sustained voices
  const third = audio.startSustainedVoice({ id: 'flywheel-harmonic', tag: 'flywheel-loop', frequency: 180 });
  assert.ok(third);
  assert.equal(audio.stopByTag('flywheel'), 1);
  assert.equal(third.isActive(), false);
  assert.equal(audio.getSustainedVoiceCount(), 1);

  // Natural completion via onended removes tracking entry cleanly
  ctx.bufferSources[0].onended?.();
  assert.equal(waterLoop.isActive(), false);
  assert.equal(audio.getSustainedVoiceCount(), 0);
  assert.equal(audio.hasSustainedVoice('water-flow-main'), false);

  // Manager destroy stops & clears any remaining sustained voices
  const roomDrone = audio.startSustainedVoice({
    id: 'room-drone',
    tag: 'ambience-drone',
    bus: AUDIO_BUSES.AMBIENCE,
    frequency: 55
  });
  assert.ok(roomDrone);
  assert.equal(audio.getSustainedVoiceCount(), 1);

  audio.destroy();
  assert.equal(roomDrone.isActive(), false);
  assert.equal(audio.getSustainedVoiceCount(), 0);
  assert.equal(audio.startSustainedVoice({ id: 'after-destroy', frequency: 90 }), null);
});

test('AudioLifecycleController decouples pause/resume/menu/restart/level transitions safely without torque or duplicate listeners', () => {
  withMockRaf(() => {
    // 1. Pause/resume works cleanly via AudioLifecycleController when torque is disabled/excluded
    const envNoTorque = createFakeDomEnv();
    const mockAudioEnv = createGraphMockAudioEnv();
    const noTorqueBoot = bootstrapGame({
      doc: envNoTorque.fakeDoc,
      win: envNoTorque.fakeWin,
      includeTorque: false,
      audioOptions: { AudioContextClass: mockAudioEnv.MockAudioContext }
    });

    noTorqueBoot.audio.unlock(noTorqueBoot.state);
    const masterGain = mockAudioEnv.instances[0].gains[0];
    assert.equal(noTorqueBoot.torqueAudio, null);
    assert.ok(noTorqueBoot.audioLifecycle);
    assert.equal(noTorqueBoot.events.listenerCount('game:paused'), 1);

    const drone = noTorqueBoot.audio.startSustainedVoice({
      id: 'chamber-drone',
      bus: AUDIO_BUSES.AMBIENCE,
      frequency: 60
    });
    assert.ok(drone && drone.isActive());

    noTorqueBoot.game.pause();
    assert.equal(noTorqueBoot.audio.isPaused(), true);
    assert.equal(masterGain.gain.value, 0);
    assert.equal(drone.isActive(), false);

    noTorqueBoot.game.resume();
    assert.equal(noTorqueBoot.audio.isPaused(), false);
    assert.ok(Math.abs(masterGain.gain.value - AUDIO_CONFIG.masterVolume) < 1e-9);

    noTorqueBoot.destroy();
    assert.equal(noTorqueBoot.events.listenerCount('game:paused'), 0);
    assert.equal(noTorqueBoot.events.listenerCount('level:loaded'), 0);

    // 2. Full campaign with torque enabled: 1 global pause listener, sustained voices clear on menu/restart/load, mute preserved
    const envCamp = createFakeDomEnv();
    const campAudioEnv = createGraphMockAudioEnv();
    const storage = createMemoryStorage({
      'dynamo-clepsydra:progression': JSON.stringify({
        version: 1,
        unlockedLevel: 3,
        completedLevels: [1, 2]
      })
    });
    const campBoot = bootstrapGame({
      doc: envCamp.fakeDoc,
      win: envCamp.fakeWin,
      levels: CAMPAIGN_LEVELS,
      progressionOptions: { storage },
      audioOptions: { AudioContextClass: campAudioEnv.MockAudioContext },
      startInMenu: true
    });

    campBoot.audio.unlock(campBoot.state);
    const campMasterGain = campAudioEnv.instances[0].gains[0];

    // No duplicate game:paused/resumed listeners between audioLifecycle and torqueAudio
    assert.equal(campBoot.events.listenerCount('game:paused'), 1);
    assert.equal(campBoot.events.listenerCount('game:resumed'), 1);

    // Launch Level 1, start sustained voice, mute, verify pause/resume/restart/level transition/menu preserve mute & stop stale voices
    campBoot.loadLevel(1);
    const loop1 = campBoot.audio.startSustainedVoice({ id: 'l1-hum', tag: 'sfx-hum', frequency: 110 });
    assert.ok(loop1 && loop1.isActive());

    // Enter menu stops gameplay sustained voice
    campBoot.game.enterMenu({ startLoop: true });
    assert.equal(loop1.isActive(), false);
    assert.equal(campBoot.audio.getSustainedVoiceCount(), 0);
    assert.equal(campBoot.audio.isPaused(), true);

    // Re-enter Level 1, start loop, restart clears stale voice
    campBoot.loadLevel(1);
    const loop2 = campBoot.audio.startSustainedVoice({ id: 'l1-hum-2', tag: 'sfx-hum', frequency: 120 });
    assert.ok(loop2 && loop2.isActive());
    campBoot.restart();
    assert.equal(loop2.isActive(), false);
    assert.equal(campBoot.audio.getSustainedVoiceCount(), 0);

    // Mute, then pause/resume/restart/loadLevel(2) -> mute stays true and masterGain stays 0
    campBoot.audio.setMuted(true);
    campBoot.game.pause();
    assert.equal(campBoot.audio.isMuted(), true);
    campBoot.game.resume();
    assert.equal(campBoot.audio.isMuted(), true);
    assert.equal(campMasterGain.gain.value, 0);

    campBoot.loadLevel(2);
    assert.equal(campBoot.audio.isMuted(), true);
    assert.equal(campMasterGain.gain.value, 0);

    campBoot.audio.setMuted(false);
    assert.ok(Math.abs(campMasterGain.gain.value - AUDIO_CONFIG.masterVolume) < 1e-9);
    const loopL2 = campBoot.audio.startSustainedVoice({ id: 'l2-flow', tag: 'water-flow', frequency: 340 });
    assert.ok(loopL2 && loopL2.isActive());

    // Loading Level 3 stops Level 2 voice cleanly
    campBoot.loadLevel(3);
    assert.equal(loopL2.isActive(), false);
    assert.equal(campBoot.audio.getSustainedVoiceCount(), 0);

    campBoot.destroy();
    assert.equal(campBoot.events.listenerCount('game:paused'), 0);
    assert.equal(campBoot.events.listenerCount('game:resumed'), 0);
    assert.equal(campBoot.events.listenerCount('game:restarted'), 0);
    assert.equal(campBoot.events.listenerCount('level:loaded'), 0);
  });

  // Direct standalone createGame sanity check for createAudioLifecycleController
  const standaloneEvents = createEventBus();
  const standaloneAudio = createAudioManager({ AudioContextClass: createGraphMockAudioEnv().MockAudioContext, events: standaloneEvents });
  const lifecycle = createAudioLifecycleController({ audio: standaloneAudio, events: standaloneEvents });
  const g = createGame({
    config: GAME_CONFIG,
    events: standaloneEvents,
    input: createInputController(GAME_CONFIG.inputBindings),
    systems: [lifecycle]
  });
  g.init();
  assert.equal(lifecycle.isBound(), true);
  g.pause();
  g.destroy();
  assert.equal(lifecycle.isBound(), false);
  standaloneAudio.destroy();
});
