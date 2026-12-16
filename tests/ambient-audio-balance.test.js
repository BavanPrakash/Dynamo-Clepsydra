import test from 'node:test';
import assert from 'node:assert/strict';

import {
  AUDIO_BUSES,
  AUDIO_CONFIG,
  AUDIO_VOICE_PRIORITIES,
  CHAMBER_AMBIENT_PROFILES,
  GAME_CONFIG,
  bindBrowserAudioUnlock,
  createAudioManager
} from '../src/core/index.js';
import { CAMPAIGN_LEVELS } from '../src/levels/index.js';
import {
  AMBIENT_DRONE_VOICE_ID,
  AMBIENT_TEXTURE_VOICE_ID,
  resolveChamberAmbientProfile
} from '../src/systems/index.js';
import { bootstrapGame } from '../src/main.js';

function createMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k)
  };
}

function createMockAudioContextEnv({ initialState = 'running' } = {}) {
  const instances = [];

  function makeParam(initial = 0) {
    return {
      value: initial,
      events: [],
      canceledCount: 0,
      setValueAtTime(val, time) {
        if (!Number.isFinite(val) || !Number.isFinite(time)) {
          throw new TypeError(`Invalid AudioParam setValueAtTime(${val}, ${time})`);
        }
        this.value = val;
        this.events.push({ kind: 'set', val, time });
      },
      linearRampToValueAtTime(val, time) {
        if (!Number.isFinite(val) || !Number.isFinite(time)) {
          throw new TypeError(`Invalid AudioParam linearRampToValueAtTime(${val}, ${time})`);
        }
        this.value = val;
        this.events.push({ kind: 'linear', val, time });
      },
      exponentialRampToValueAtTime(val, time) {
        if (!Number.isFinite(val) || val <= 0 || !Number.isFinite(time)) {
          throw new RangeError(`Invalid AudioParam exponentialRampToValueAtTime(${val}, ${time})`);
        }
        this.value = val;
        this.events.push({ kind: 'exp', val, time });
      },
      cancelScheduledValues() {
        this.canceledCount += 1;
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
      this.resumeCalls = 0;
      this.closeCalls = 0;
      instances.push(this);
    }

    resume() {
      this.resumeCalls += 1;
      this.state = 'running';
      return Promise.resolve();
    }

    suspend() {
      this.state = 'suspended';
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
      const node = {
        kind: 'compressor',
        connectedTo: [],
        connect(target) {
          this.connectedTo.push(target);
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
        stoppedCalls: 0,
        onended: null,
        connect(target) {
          this.connectedTo.push(target);
          return target;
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
        stoppedCalls: 0,
        onended: null,
        connect(target) {
          this.connectedTo.push(target);
          return target;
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
      const node = {
        kind: 'biquadFilter',
        type: 'bandpass',
        frequency: makeParam(800),
        Q: makeParam(1),
        connectedTo: [],
        connect(target) {
          this.connectedTo.push(target);
          return target;
        },
        disconnect() {}
      };
      this.filters.push(node);
      return node;
    }
  }

  return { MockAudioContext, instances };
}

function createFakeDomEnv() {
  const winListeners = new Map();
  const docListeners = new Map();
  const canvasListeners = new Map();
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

  const addTo = (map, evt, fn) => {
    if (!map.has(evt)) {
      map.set(evt, new Set());
    }
    map.get(evt).add(fn);
  };
  const removeFrom = (map, evt, fn) => {
    map.get(evt)?.delete(fn);
    if (map.get(evt)?.size === 0) {
      map.delete(evt);
    }
  };

  const fakeDoc = {
    visibilityState: 'visible',
    addEventListener: (evt, fn) => addTo(docListeners, evt, fn),
    removeEventListener: (evt, fn) => removeFrom(docListeners, evt, fn),
    getElementById: (id) => (id === GAME_CONFIG.canvasId ? fakeCanvas : null),
    createElement: (tag) =>
      tag === 'canvas' ? { width: 0, height: 0, getContext: (t) => (t === '2d' ? fakeCtx : null) } : null
  };
  const fakeCanvas = {
    width: 960,
    height: 540,
    dataset: {},
    style: {},
    ownerDocument: fakeDoc,
    addEventListener: (evt, fn) => addTo(canvasListeners, evt, fn),
    removeEventListener: (evt, fn) => removeFrom(canvasListeners, evt, fn),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 960, height: 540 }),
    getContext: (type) => (type === '2d' ? fakeCtx : null)
  };
  const fakeWin = {
    devicePixelRatio: 1,
    document: fakeDoc,
    addEventListener: (evt, fn) => addTo(winListeners, evt, fn),
    removeEventListener: (evt, fn) => removeFrom(winListeners, evt, fn),
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: noop
  };

  return { fakeDoc, fakeWin, winListeners, docListeners, canvasListeners };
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

function solveLevel1SetupAndSync(boot) {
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
}

test('Audio bus balancing, uiVolume validation, and priority sustained voice budget allocation work deterministically', () => {
  assert.equal(Object.isFrozen(AUDIO_CONFIG), true);
  assert.equal(Object.isFrozen(AUDIO_VOICE_PRIORITIES), true);
  assert.equal(Object.isFrozen(CHAMBER_AMBIENT_PROFILES), true);
  assert.ok(AUDIO_CONFIG.sfxVolume > AUDIO_CONFIG.ambienceVolume * 2);
  assert.ok(AUDIO_CONFIG.uiVolume > AUDIO_CONFIG.ambienceVolume);
  assert.ok(AUDIO_CONFIG.maxSustainedVoices >= 7);

  const { MockAudioContext, instances } = createMockAudioContextEnv();
  const audio = createAudioManager({
    AudioContextClass: MockAudioContext,
    config: { ...AUDIO_CONFIG, maxSustainedVoices: 3 }
  });
  audio.unlock();
  const ctx = instances[0];

  // Validate uiVolume setter & range errors + smooth AudioParam transitions
  assert.equal(audio.getUiVolume(), AUDIO_CONFIG.uiVolume);
  audio.scheduleTone({ frequency: 330, allowWhenPaused: true });
  const uiMasterGain = ctx.gains[3]; // created lazily for UI
  assert.ok(Math.abs(uiMasterGain.gain.value - AUDIO_CONFIG.masterVolume * AUDIO_CONFIG.uiVolume) < 1e-9);
  audio.setUiVolume(0.5);
  assert.ok(Math.abs(uiMasterGain.gain.value - AUDIO_CONFIG.masterVolume * 0.5) < 1e-9);
  assert.throws(() => audio.setUiVolume(Number.NaN), TypeError);
  assert.throws(() => createAudioManager({ config: { uiVolume: 1.5 } }), RangeError);

  // Fill budget (3 voices) with low-priority ambience + medium default voice
  const amb1 = audio.startSustainedVoice({
    id: 'amb-1',
    bus: AUDIO_BUSES.AMBIENCE,
    frequency: 50,
    priority: AUDIO_VOICE_PRIORITIES.AMBIENT_DRONE
  });
  const amb2 = audio.startSustainedVoice({
    id: 'amb-2',
    bus: AUDIO_BUSES.AMBIENCE,
    sourceType: 'noise',
    frequency: 300,
    priority: AUDIO_VOICE_PRIORITIES.AMBIENT_TEXTURE
  });
  const mid = audio.startSustainedVoice({
    id: 'mid-1',
    bus: AUDIO_BUSES.SFX,
    frequency: 120,
    priority: AUDIO_VOICE_PRIORITIES.DEFAULT
  });
  assert.equal(audio.getSustainedVoiceCount(), 3);
  assert.equal(amb1.getPriority(), AUDIO_VOICE_PRIORITIES.AMBIENT_DRONE);

  // High-priority gameplay warning (HAZARD=95) evicts lowest-priority (AMBIENT_DRONE=10), NOT medium voice
  const shadow = audio.startSustainedVoice({
    id: 'shadow-warn',
    bus: AUDIO_BUSES.AMBIENCE,
    frequency: 80,
    priority: AUDIO_VOICE_PRIORITIES.HAZARD
  });
  assert.ok(shadow && shadow.isActive());
  assert.equal(amb1.isActive(), false);
  assert.equal(amb2.isActive(), true);
  assert.equal(mid.isActive(), true);

  // Equal-priority FIFO tie-break when FLYWHEEL replaces AMBIENT_TEXTURE, then saturated high-priority voices block low ambience
  const flywheel = audio.startSustainedVoice({
    id: 'flywheel',
    bus: AUDIO_BUSES.SFX,
    frequency: 95,
    priority: AUDIO_VOICE_PRIORITIES.FLYWHEEL
  });
  assert.ok(flywheel && flywheel.isActive());
  assert.equal(amb2.isActive(), false);

  const siphon = audio.startSustainedVoice({
    id: 'siphon-1',
    bus: AUDIO_BUSES.AMBIENCE,
    sourceType: 'noise',
    frequency: 420,
    priority: AUDIO_VOICE_PRIORITIES.HYDRAULIC
  });
  assert.ok(siphon && siphon.isActive());
  assert.equal(mid.isActive(), false);

  // All 3 slots now hold priorities >= 70: decorative ambient (10) is cleanly rejected without evicting shadow/flywheel/siphon
  const rejectedAmbient = audio.startSustainedVoice({
    id: 'amb-retry',
    bus: AUDIO_BUSES.AMBIENCE,
    frequency: 52,
    priority: AUDIO_VOICE_PRIORITIES.AMBIENT_DRONE
  });
  assert.equal(rejectedAmbient, null);
  assert.equal(shadow.isActive(), true);
  assert.equal(flywheel.isActive(), true);
  assert.equal(siphon.isActive(), true);

  audio.destroy();
});

test('Ambient sound profiles distinguish Levels 1-5, transition cleanly without duplicates, and coexist with Level 5 peak voices', () => {
  withMockRaf(() => {
    const env = createFakeDomEnv();
    const { MockAudioContext, instances } = createMockAudioContextEnv();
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
    const ctx = instances[0];
    const ambienceGain = ctx.gains[2];

    // Check profile resolver across all 5 levels + custom metadata profile
    const expectedIds = [
      'silent-reservoir',
      'silted-siphon',
      'counterweight-vault',
      'backspin-foundry',
      'heart-of-dynamo'
    ];
    const seenFreqs = new Set();

    for (let lvl = 1; lvl <= 5; lvl += 1) {
      boot.loadLevel(lvl);
      // Stepping briefly (< lead-in) has 0 ambient voices; stepping past lead-in brings up 2 ambience voices once
      boot.game.step(0.12);
      const snap = boot.ambientAudio.getSnapshot();
      assert.equal(snap.activeProfileId, expectedIds[lvl - 1]);
      assert.equal(snap.activeLevelNumber, lvl);
      assert.equal(snap.droneVoiceActive, true);
      assert.equal(snap.textureVoiceActive, true);
      assert.equal(boot.audio.hasSustainedVoice(AMBIENT_DRONE_VOICE_ID), true);
      assert.equal(boot.audio.hasSustainedVoice(AMBIENT_TEXTURE_VOICE_ID), true);
      assert.equal(boot.audio.getSustainedVoiceCount(), 2);

      const drone = boot.audio.getSustainedVoice(AMBIENT_DRONE_VOICE_ID);
      const texture = boot.audio.getSustainedVoice(AMBIENT_TEXTURE_VOICE_ID);
      assert.equal(drone.bus, AUDIO_BUSES.AMBIENCE);
      assert.equal(texture.bus, AUDIO_BUSES.AMBIENCE);
      assert.ok(drone.getGain() <= 0.05);
      seenFreqs.add(drone.getFrequency());

      // Many updates modulate without spawning duplicate sustained voices
      const oscBefore = ctx.oscillators.length;
      const bufBefore = ctx.bufferSources.length;
      for (let i = 0; i < 60; i += 1) {
        boot.game.step(1 / 60);
      }
      assert.equal(ctx.oscillators.length, oscBefore);
      assert.equal(ctx.bufferSources.length, bufBefore);
      assert.equal(boot.audio.getSustainedVoiceCount(), 2);
      assert.ok(boot.ambientAudio.getSnapshot().modulationCount >= 1);
    }

    // All 5 chambers have distinct base drone frequencies
    assert.equal(seenFreqs.size, 5);
    assert.ok(Math.abs(ambienceGain.gain.value - AUDIO_CONFIG.ambienceVolume) < 1e-9);

    // Custom metadata.audioProfile resolves declaratively too
    const customResolved = resolveChamberAmbientProfile({
      chamber: {
        number: 1,
        id: 'custom-chamber',
        audioProfile: { id: 'custom-deep', baseFrequency: 71, textureGain: 0.01 }
      }
    });
    assert.equal(customResolved.id, 'custom-deep');
    assert.equal(customResolved.baseFrequency, 71);

    // Level 5 busy stress test: 2 ambient + 3 siphons + flywheel + shadow warning = 7 sustained voices concurrently inside budget (8)
    boot.loadLevel(5);
    boot.gates.open('l5-gate-west');
    boot.gates.open('l5-gate-east');
    boot.gates.open('l5-gate-condenser');
    boot.input.handleKeyDown('Space', false);
    boot.game.step(0.15);
    boot.events.emit('shadow:warningStarted', { proximity: 0.85 });

    assert.equal(boot.audio.hasSustainedVoice('flywheel-charge-hum'), true);
    assert.equal(boot.audio.hasSustainedVoice('shadow-warning-drone'), true);
    assert.equal(boot.audio.hasSustainedVoice('siphon-flow:l5-siphon-west'), true);
    assert.equal(boot.audio.hasSustainedVoice('siphon-flow:l5-siphon-east'), true);
    assert.equal(boot.audio.hasSustainedVoice('siphon-flow:l5-siphon-condenser'), true);
    assert.equal(boot.audio.hasSustainedVoice(AMBIENT_DRONE_VOICE_ID), true);
    assert.equal(boot.audio.hasSustainedVoice(AMBIENT_TEXTURE_VOICE_ID), true);
    assert.equal(boot.audio.getSustainedVoiceCount(), 7);
    boot.input.handleKeyUp('Space');

    // Disabled hazards in Level 1 never emit shadow or torque sounds
    boot.loadLevel(1);
    const oscBeforeHazards = ctx.oscillators.length;
    boot.events.emit('shadow:warningStarted', { proximity: 0.9 });
    boot.events.emit('torque:warningStarted', {});
    assert.equal(ctx.oscillators.length, oscBeforeHazards);

    boot.destroy();
    assert.equal(boot.ambientAudio.getSnapshot().destroyed, true);
    assert.equal(boot.audio.getSustainedVoiceCount(), 0);
  });
});

test('Tab suspension, context recovery, mute/pause/destroy lifecycle, and reinitialization work cleanly', () => {
  withMockRaf(() => {
    const env = createFakeDomEnv();
    const { MockAudioContext, instances } = createMockAudioContextEnv({ initialState: 'suspended' });
    const boot = bootstrapGame({
      doc: env.fakeDoc,
      win: env.fakeWin,
      levels: CAMPAIGN_LEVELS,
      progressionOptions: { storage: createMemoryStorage() },
      audioOptions: { AudioContextClass: MockAudioContext },
      startInMenu: true
    });

    // Autplay guard: zero AudioContext before user gesture
    assert.equal(instances.length, 0);
    // Simulate first user keydown -> unlocks single suspended AudioContext
    for (const fn of env.winListeners.get('keydown') ?? []) {
      fn({ code: 'KeyM', repeat: false, preventDefault() {} });
    }
    assert.equal(instances.length, 1);
    assert.equal(boot.audio.isUnlocked(), true);
    const ctx = instances[0];

    // Launch Level 1 and let ambience start
    boot.loadLevel(1);
    boot.game.step(0.15);
    assert.equal(boot.audio.getSustainedVoiceCount(), 2);

    // Pause stops ambience; resume restores it after settle lead-in
    boot.game.pause();
    assert.equal(boot.audio.getSustainedVoiceCount(), 0);
    boot.game.resume();
    boot.game.step(0.15);
    assert.equal(boot.audio.getSustainedVoiceCount(), 2);

    // Simulate browser tab suspension (background -> AudioContext suspended)
    env.fakeDoc.visibilityState = 'hidden';
    for (const fn of env.docListeners.get('visibilitychange') ?? []) {
      fn();
    }
    ctx.suspend();
    boot.game.step(0.05);
    assert.equal(boot.audio.getSustainedVoiceCount(), 0);

    // Return to tab (visible) triggers safe resumeIfSuspended() and ambience recovers cleanly
    env.fakeDoc.visibilityState = 'visible';
    for (const fn of env.docListeners.get('visibilitychange') ?? []) {
      fn();
    }
    assert.equal(ctx.state, 'running');
    assert.equal(ctx.resumeCalls, 2);
    boot.game.step(0.15);
    assert.equal(boot.audio.getSustainedVoiceCount(), 2);

    // Mute stops ambience and keeps silence until unmuted
    boot.audio.setMuted(true);
    assert.equal(boot.audio.getSustainedVoiceCount(), 0);
    boot.game.step(0.15);
    assert.equal(boot.audio.getSustainedVoiceCount(), 0);
    boot.audio.setMuted(false);
    boot.game.step(0.15);
    assert.equal(boot.audio.getSustainedVoiceCount(), 2);

    // Destroy cleans up AudioContext and all browser unlock/recovery listeners cleanly
    boot.destroy();
    assert.equal(ctx.closeCalls, 1);
    assert.equal(env.winListeners.size, 0);
    assert.equal(env.docListeners.size, 0);
    assert.equal(env.canvasListeners.size, 0);

    // Reinitialization creates a clean fresh game & AudioContext without duplicate state
    const env2 = createFakeDomEnv();
    const audio2Env = createMockAudioContextEnv();
    const boot2 = bootstrapGame({
      doc: env2.fakeDoc,
      win: env2.fakeWin,
      levels: CAMPAIGN_LEVELS,
      progressionOptions: { storage: createMemoryStorage() },
      audioOptions: { AudioContextClass: audio2Env.MockAudioContext },
      startInMenu: true
    });
    boot2.audio.unlock(boot2.state);
    boot2.loadLevel(1);
    boot2.game.step(0.15);
    assert.equal(audio2Env.instances.length, 1);
    assert.equal(boot2.audio.getSustainedVoiceCount(), 2);
    boot2.destroy();
  });
});

test('Programmatic chamber completion and failure trigger terminal audio synchronously without duplicate listeners or cues', () => {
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

    // Preserve strict listener count invariant on puzzle:completed
    assert.equal(boot.events.listenerCount('puzzle:completed'), 1);

    // Programmatic completion of Level 1 via direct interaction API OUTSIDE game.step()
    boot.loadLevel(1);
    solveLevel1SetupAndSync(boot);
    boot.interaction.interactWith('l1-turbine-core');

    assert.equal(boot.puzzle.isCompleted(), true);
    assert.equal(boot.uiAudio.getSnapshot().victoryCueCount, 1);
    assert.equal(boot.uiAudio.getSnapshot().levelUnlockCueCount, 1);

    // Subsequent game steps must NOT replay terminal cues
    boot.game.step(0.05);
    boot.game.step(0.1);
    assert.equal(boot.uiAudio.getSnapshot().victoryCueCount, 1);
    assert.equal(boot.uiAudio.getSnapshot().levelUnlockCueCount, 1);

    // Replay Level 1 programmatically -> Victory cue plays once without unlock cue
    boot.loadLevel(1);
    solveLevel1SetupAndSync(boot);
    boot.interaction.interactWith('l1-turbine-core');
    assert.equal(boot.puzzle.isCompleted(), true);
    assert.equal(boot.uiAudio.getSnapshot().victoryCueCount, 2);
    assert.equal(boot.uiAudio.getSnapshot().levelUnlockCueCount, 1);

    boot.game.step(0.05);
    assert.equal(boot.uiAudio.getSnapshot().victoryCueCount, 2);

    // Genuine Shadow failure on Level 2 triggers failure cue strictly once
    boot.loadLevel(2);
    boot.input.handleKeyDown('KeyD', false);
    for (let i = 0; i < 120; i += 1) {
      boot.game.step(1 / 60);
    }
    boot.input.handleKeyUp('KeyD');
    for (let i = 0; i < 260 && !boot.puzzle.isFailed(); i += 1) {
      boot.game.step(1 / 60);
    }
    assert.equal(boot.puzzle.isFailed(), true);
    assert.equal(boot.uiAudio.getSnapshot().failureCueCount, 1);
    boot.game.step(0.05);
    assert.equal(boot.uiAudio.getSnapshot().failureCueCount, 1);

    boot.destroy();

    // Direct Level 5 programmatic completion triggers Campaign Completion once cleanly
    const env5 = createFakeDomEnv();
    const audio5 = createMockAudioContextEnv();
    const boot5 = bootstrapGame({
      doc: env5.fakeDoc,
      win: env5.fakeWin,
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
      audioOptions: { AudioContextClass: audio5.MockAudioContext },
      startInMenu: true
    });
    boot5.audio.unlock(boot5.state);
    const walkPatrol = (tx, ty) => {
      for (let i = 0; i < 600; i += 1) {
        const p = boot5.player.getPosition();
        const dx = tx - p.x;
        const dy = ty - p.y;
        if (Math.hypot(dx, dy) <= 10) break;
        const wx = Math.abs(dx) > 4 ? (dx > 0 ? 'KeyD' : 'KeyA') : null;
        const wy = Math.abs(dy) > 4 ? (dy > 0 ? 'KeyS' : 'KeyW') : null;
        if (wx) boot5.input.handleKeyDown(wx, false);
        if (wy) boot5.input.handleKeyDown(wy, false);
        boot5.game.step(1 / 60);
        if (wx) boot5.input.handleKeyUp(wx);
        if (wy) boot5.input.handleKeyUp(wy);
      }
    };
    boot5.loadLevel(5);
    const vBefore = boot5.uiAudio.getSnapshot().victoryCueCount;
    boot5.gates.open('l5-gate-west');
    walkPatrol(1240, 620);
    walkPatrol(1240, 200);
    boot5.gates.open('l5-gate-east');
    walkPatrol(420, 200);
    walkPatrol(420, 560);
    boot5.gates.open('l5-gate-condenser');
    boot5.input.handleKeyDown('Space', false);
    walkPatrol(980, 560);
    boot5.input.handleKeyUp('Space');
    walkPatrol(980, 200);
    walkPatrol(420, 200);
    boot5.input.handleKeyDown('Space', false);
    walkPatrol(420, 540);
    boot5.input.handleKeyUp('Space');
    walkPatrol(980, 540);
    boot5.input.handleKeyDown('Space', false);
    walkPatrol(980, 220);
    boot5.input.handleKeyUp('Space');
    while (boot5.flywheel.getEnergy() < 90) {
      boot5.input.handleKeyDown('Space', false);
      walkPatrol(720, 220);
      boot5.input.handleKeyUp('Space');
    }
    walkPatrol(720, 470);
    // Programmatically complete outside step()
    boot5.interaction.interactWith('l5-dynamo-core');
    assert.equal(boot5.puzzle.isCompleted(), true);
    assert.equal(boot5.uiAudio.getSnapshot().campaignCompleteCueCount, 1);
    assert.equal(boot5.uiAudio.getSnapshot().victoryCueCount, vBefore);
    boot5.game.step(0.05);
    assert.equal(boot5.uiAudio.getSnapshot().campaignCompleteCueCount, 1);
    assert.equal(audio5.instances.length, 1);

    boot5.destroy();
  });
});
