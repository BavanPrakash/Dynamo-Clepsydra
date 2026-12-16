import test from 'node:test';
import assert from 'node:assert/strict';

import {
  AUDIO_BUSES,
  GAME_CONFIG,
  SHADOW_CONFIG,
  createAudioLifecycleController,
  createAudioManager,
  createEventBus,
  createGame,
  createInputController
} from '../src/core/index.js';
import { createPlayer } from '../src/entities/index.js';
import { CAMPAIGN_LEVELS } from '../src/levels/index.js';
import {
  createEnergyManager,
  createFlywheelSystem,
  createGameplayAudioController,
  createGateSystem,
  createHazardAudioController,
  createInteractionSystem,
  createMovementSystem,
  createShadowSystem,
  createSiphonSystem,
  createWaterVesselSystem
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
      this.filters = [];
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
        disconnectCalls: 0,
        onended: null,
        connect() {
          return this;
        },
        disconnect() {
          this.disconnectCalls += 1;
        },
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
        disconnectCalls: 0,
        onended: null,
        connect() {
          return this;
        },
        disconnect() {
          this.disconnectCalls += 1;
        },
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
        type: 'bandpass',
        frequency: makeParam(800),
        Q: makeParam(1),
        connectedTo: [],
        connect(t) {
          this.connectedTo.push(t);
          return t;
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

function createHazardAudioHarness({
  vessels = [
    { id: 'v1', x: 200, y: 200, currentLevel: 80, targetLevel: 50, enabled: true },
    { id: 'v2', x: 320, y: 200, currentLevel: 20, targetLevel: 50, enabled: true },
    { id: 'v3', x: 440, y: 200, currentLevel: 70, targetLevel: 50, enabled: true },
    { id: 'v4', x: 560, y: 200, currentLevel: 30, targetLevel: 50, enabled: true }
  ],
  siphons = [
    { id: 's1', sourceId: 'v1', destinationId: 'v2', flowRate: 15, flowCoefficient: 0.5, enabled: true },
    { id: 's2', sourceId: 'v3', destinationId: 'v4', flowRate: 20, flowCoefficient: 0.5, enabled: false }
  ],
  gates = [
    { id: 'g1', name: 'Gate One', x: 480, y: 360, range: 64, siphonId: 's1', open: true, enabled: true },
    { id: 'g2', name: 'Gate Two', x: 640, y: 360, range: 64, siphonId: 's2', open: false, enabled: true }
  ],
  shadowEnabled = true
} = {}) {
  const { MockAudioContext, instances } = createMockAudioContextEnv();
  const events = createEventBus();
  const input = createInputController(GAME_CONFIG.inputBindings);
  const player = createPlayer({ x: 480, y: 360 });
  const movement = createMovementSystem({ player });
  const interaction = createInteractionSystem({ player, config: GAME_CONFIG.interaction });
  const flywheel = createFlywheelSystem({ events });
  const energyManager = createEnergyManager({ flywheel, events });
  const waterVessels = createWaterVesselSystem({ vessels, events });
  const siphonSystem = createSiphonSystem({ waterVessels, siphons, events });
  const gateSystem = createGateSystem({ siphons: siphonSystem, interaction, player, gates, events });
  const shadowSystem = createShadowSystem({
    player,
    worldBounds: GAME_CONFIG.world.bounds,
    config: { ...SHADOW_CONFIG, enabled: shadowEnabled, delaySeconds: 1.0, startupDepartureDistance: 10 },
    events
  });
  const audio = createAudioManager({ AudioContextClass: MockAudioContext, events });
  const audioLifecycle = createAudioLifecycleController({ audio, events });
  const gameplayAudio = createGameplayAudioController({
    audio,
    player,
    flywheel,
    energyManager,
    interaction,
    events
  });
  const hazardAudio = createHazardAudioController({
    audio,
    siphons: siphonSystem,
    gates: gateSystem,
    waterVessels,
    shadow: shadowSystem,
    events
  });

  const game = createGame({
    config: GAME_CONFIG,
    events,
    input,
    systems: [
      movement,
      gateSystem,
      interaction,
      flywheel,
      energyManager,
      waterVessels,
      siphonSystem,
      shadowSystem,
      audioLifecycle,
      gameplayAudio,
      hazardAudio
    ],
    onRestart: (ctx) => {
      movement.reset(ctx);
      waterVessels.reset(ctx);
      siphonSystem.reset(ctx);
      gateSystem.reset(ctx);
      flywheel.reset(ctx);
      energyManager.reset({ resetFlywheel: false }, ctx);
      interaction.reset(ctx);
      shadowSystem.reset(ctx);
      audioLifecycle.reset(ctx);
      gameplayAudio.reset(ctx);
      hazardAudio.reset(ctx);
    }
  });

  game.init();
  game.start({ startLoop: false });
  audio.unlock();

  return {
    game,
    events,
    input,
    player,
    waterVessels,
    siphonSystem,
    gateSystem,
    shadowSystem,
    audio,
    audioLifecycle,
    gameplayAudio,
    hazardAudio,
    ctx: instances[0]
  };
}

test('Siphon sustained flow starts once on ambience bus, supports multiple siphons, deduplicates updates, and stops on stop/block/disable/remove', () => {
  const h = createHazardAudioHarness();
  const ambienceGain = h.ctx.gains[2];

  // Step once so flowing siphon s1 starts sustained noise on ambience bus
  h.game.step(0.05);
  assert.equal(h.audio.hasSustainedVoice('siphon-flow:s1'), true);
  assert.equal(h.audio.hasSustainedVoice('siphon-flow:s2'), false);
  assert.equal(h.hazardAudio.getSnapshot().activeSiphonCount, 1);
  assert.equal(h.ctx.bufferSources.length, 1);
  assert.equal(h.ctx.filters[0].connectedTo[0].connectedTo[0], ambienceGain);

  // Many flow updates create ZERO duplicate voices
  for (let i = 0; i < 15; i += 1) {
    h.game.step(0.05);
  }
  assert.equal(h.audio.getSustainedVoiceCount(), 1);
  assert.equal(h.ctx.bufferSources.length, 1);

  // Open second gate g2 -> multiple siphons play simultaneously with unique IDs
  h.gateSystem.open('g2');
  h.game.step(0.05);
  assert.equal(h.audio.hasSustainedVoice('siphon-flow:s1'), true);
  assert.equal(h.audio.hasSustainedVoice('siphon-flow:s2'), true);
  assert.equal(h.hazardAudio.getSnapshot().activeSiphonCount, 2);
  assert.equal(h.hazardAudio.getSnapshot().siphonStartCount, 2);
  assert.equal(h.audio.getSustainedVoiceCount(), 2);

  // Blocking s2 via destination full stops its sustained voice immediately
  h.waterVessels.setLevel('v4', 100);
  h.game.step(0.05);
  assert.equal(h.audio.hasSustainedVoice('siphon-flow:s2'), false);
  assert.equal(h.hazardAudio.getSnapshot().activeSiphonCount, 1);

  // Disabling s1 stops its sustained voice cleanly
  h.siphonSystem.setEnabled('s1', false);
  assert.equal(h.audio.hasSustainedVoice('siphon-flow:s1'), false);
  assert.equal(h.hazardAudio.getSnapshot().activeSiphonCount, 0);

  // Re-enable s1 -> remove siphon -> stops voice on removal
  h.siphonSystem.setEnabled('s1', true);
  h.game.step(0.05);
  assert.equal(h.audio.hasSustainedVoice('siphon-flow:s1'), true);
  h.siphonSystem.remove('s1');
  assert.equal(h.audio.hasSustainedVoice('siphon-flow:s1'), false);

  h.game.destroy();
  h.audio.destroy();
});

test('Gate open, close, and reject produce distinct SFX without duplicate generic interaction sounds', () => {
  const h = createHazardAudioHarness();

  const oscStart = h.ctx.oscillators.length;
  // Close g1 via E interaction
  h.player.setPosition(480, 360);
  h.game.step(0.05);
  h.input.handleKeyDown('KeyE', false);
  h.game.step(0.05);
  h.input.handleKeyUp('KeyE');
  assert.equal(h.gateSystem.get('g1').isOpen(), false);
  assert.equal(h.hazardAudio.getSnapshot().gateCloseCueCount, 1);
  assert.equal(h.hazardAudio.getSnapshot().gateOpenCueCount, 0);
  // Ensure gameplayAudio did NOT emit a duplicate generic interaction confirmation for gate
  assert.equal(h.gameplayAudio.getSnapshot().interactionSuccessCueCount, 0);

  // Open g1 via API/toggle -> gateOpenCueCount increments; distinct pitch envelope (135->215 vs 195->88)
  h.game.step(0.3);
  h.input.handleKeyDown('KeyE', false);
  h.game.step(0.05);
  h.input.handleKeyUp('KeyE');
  assert.equal(h.gateSystem.get('g1').isOpen(), true);
  assert.equal(h.hazardAudio.getSnapshot().gateOpenCueCount, 1);
  assert.equal(h.gameplayAudio.getSnapshot().interactionSuccessCueCount, 0);
  assert.ok(h.ctx.oscillators.length >= oscStart + 2);
  assert.notEqual(h.ctx.oscillators[oscStart].frequency.value, h.ctx.oscillators[oscStart + 1].frequency.value);

  // Disabled gate rejection produces gateRejectCueCount once without spamming or generic reject sound
  h.gateSystem.setEnabled('g2', false);
  h.gateSystem.toggle('g2', 'mouse');
  h.gateSystem.toggle('g2', 'mouse');
  assert.equal(h.hazardAudio.getSnapshot().gateRejectCueCount, 1);
  assert.equal(h.gameplayAudio.getSnapshot().interactionRejectCueCount, 0);

  h.game.destroy();
  h.audio.destroy();
});

test('Vessel synchronization chimes once per false->true transition and avoids overlap burst when multiple sync simultaneously', () => {
  const h = createHazardAudioHarness({
    vessels: [
      { id: 'v1', x: 200, y: 200, currentLevel: 40, targetLevel: 50, enabled: true },
      { id: 'v2', x: 320, y: 200, currentLevel: 40, targetLevel: 50, enabled: true }
    ],
    siphons: [],
    gates: []
  });

  // Transition v1 into tolerance -> plays once; duplicate manual emit does not re-trigger
  h.waterVessels.setLevel('v1', 50);
  assert.equal(h.hazardAudio.getSnapshot().vesselSyncCueCount, 1);
  h.events.emit('vessel:synchronized', { vesselId: 'v1', synchronized: true });
  assert.equal(h.hazardAudio.getSnapshot().vesselSyncCueCount, 1);

  // Simultaneous sync of v2 inside cooldown suppresses overlapping second chime
  h.waterVessels.setLevel('v2', 50);
  assert.equal(h.hazardAudio.getSnapshot().vesselSyncCueCount, 1);

  // Unsynchronize v2, advance past cooldown, and re-synchronize -> plays again cleanly
  h.waterVessels.setLevel('v2', 20);
  h.game.step(0.35);
  h.waterVessels.setLevel('v2', 50);
  assert.equal(h.hazardAudio.getSnapshot().vesselSyncCueCount, 2);

  h.game.destroy();
  h.audio.destroy();
});

test('Shadow audio triggers activation, throttled warning/pulses, catch sting, and stays silent when shadow is disabled', () => {
  // 1. Shadow disabled -> emits 0 cues even on raw shadow events
  const disabledHarness = createHazardAudioHarness({ shadowEnabled: false });
  const oscBefore = disabledHarness.ctx.oscillators.length;
  disabledHarness.events.emit('shadow:activated', {});
  disabledHarness.events.emit('shadow:warningStarted', { proximity: 0.6 });
  disabledHarness.events.emit('shadow:proximityChanged', { proximity: 0.9, warningActive: true });
  disabledHarness.events.emit('shadow:caught', {});
  assert.equal(disabledHarness.ctx.oscillators.length, oscBefore);
  assert.equal(disabledHarness.hazardAudio.getSnapshot().shadowWarningVoiceActive, false);
  disabledHarness.game.destroy();
  disabledHarness.audio.destroy();

  // 2. Shadow enabled -> activation, throttled warning + pulses, warning end, caught sting
  const h = createHazardAudioHarness({ shadowEnabled: true, gates: [], siphons: [] });

  h.events.emit('shadow:activated', {});
  assert.equal(h.hazardAudio.getSnapshot().shadowActivateCueCount, 1);

  h.events.emit('shadow:warningStarted', { proximity: 0.4 });
  assert.equal(h.audio.hasSustainedVoice('shadow-warning-drone'), true);
  assert.equal(h.hazardAudio.getSnapshot().shadowWarningStartCount, 1);

  // High-frequency proximityChanged bursts must NOT spam pulses or recreate drone
  const droneCountBefore = h.hazardAudio.getSnapshot().shadowWarningStartCount;
  const pulsesBefore = h.hazardAudio.getSnapshot().shadowPulseCueCount;
  for (let i = 0; i < 20; i += 1) {
    h.events.emit('shadow:proximityChanged', { proximity: 0.4 + i * 0.02, warningActive: true });
  }
  assert.equal(h.hazardAudio.getSnapshot().shadowWarningStartCount, droneCountBefore);
  assert.equal(h.hazardAudio.getSnapshot().shadowPulseCueCount, pulsesBefore);

  // WarningEnded stops sustained warning drone cleanly
  h.events.emit('shadow:warningEnded', {});
  assert.equal(h.audio.hasSustainedVoice('shadow-warning-drone'), false);
  assert.equal(h.hazardAudio.getSnapshot().shadowWarningVoiceActive, false);

  // Restart warning then catch -> stops drone & plays caught sting once
  h.events.emit('shadow:warningStarted', { proximity: 0.9 });
  assert.equal(h.audio.hasSustainedVoice('shadow-warning-drone'), true);
  h.events.emit('shadow:caught', {});
  assert.equal(h.audio.hasSustainedVoice('shadow-warning-drone'), false);
  assert.equal(h.hazardAudio.getSnapshot().shadowCaughtCueCount, 1);

  h.game.destroy();
  h.audio.destroy();
});

test('Pause, resume, restart, menu, level change, mute, disabled states, and destroy manage hazardAudio safely without listener leaks', () => {
  withMockRaf(() => {
    const env = createFakeDomEnv();
    const { MockAudioContext, instances } = createMockAudioContextEnv();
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
      audioOptions: { AudioContextClass: MockAudioContext },
      startInMenu: true
    });

    boot.audio.unlock(boot.state);
    const ctx = instances[0];

    // Listener assertions preserved (no duplicate siphon:reset or game:paused listeners)
    assert.equal(boot.events.listenerCount('game:paused'), 1);
    assert.equal(boot.events.listenerCount('siphon:reset'), 2);
    assert.equal(boot.events.listenerCount('flywheel:reset'), 3);

    // Load Level 1, open sluice gate so siphon flows -> pause stops voice -> resume restores active siphon voice
    boot.loadLevel(1);
    boot.gates.open('l1-gate-sluice');
    boot.game.step(0.05);
    assert.equal(boot.hazardAudio.getSnapshot().activeSiphonCount, 1);

    boot.game.pause();
    assert.equal(boot.audio.getSustainedVoiceCount(), 0);

    boot.game.resume();
    boot.game.step(0.05);
    assert.equal(boot.audio.getSustainedVoiceCount(), 1);
    assert.equal(boot.hazardAudio.getSnapshot().activeSiphonCount, 1);

    // Restart clears siphon voice & closes gate back to default
    boot.restart();
    assert.equal(boot.audio.getSustainedVoiceCount(), 0);
    assert.equal(boot.hazardAudio.getSnapshot().activeSiphonCount, 0);

    // Enter menu and switch to Level 2 cleans up cleanly
    boot.gates.open('l1-gate-sluice');
    boot.game.step(0.05);
    boot.game.enterMenu({ startLoop: true });
    assert.equal(boot.audio.getSustainedVoiceCount(), 0);

    boot.loadLevel(2);
    assert.equal(boot.hazardAudio.getSnapshot().activeSiphonCount, 0);

    // Muted & disabled audio produce zero cues
    boot.audio.setMuted(true);
    const oscBeforeMute = ctx.oscillators.length;
    const bufBeforeMute = ctx.bufferSources.length;
    boot.gates.open('l2-gate-west');
    boot.gates.open('l2-gate-east');
    boot.game.step(0.1);
    assert.equal(ctx.oscillators.length, oscBeforeMute);
    assert.equal(ctx.bufferSources.length, bufBeforeMute);

    boot.audio.setMuted(false);
    boot.audio.setEnabled(false);
    boot.events.emit('gate:closed', {});
    assert.equal(ctx.oscillators.length, oscBeforeMute);

    // Destroy cleans up all EventBus listeners cleanly
    boot.destroy();
    assert.equal(boot.hazardAudio.getSnapshot().destroyed, true);
    assert.equal(boot.hazardAudio.getSnapshot().listenerBound, false);
    assert.equal(boot.events.listenerCount('waterFlow:started'), 0);
    assert.equal(boot.events.listenerCount('gate:opened'), 0);
    assert.equal(boot.events.listenerCount('vessel:synchronized'), 0);
    assert.equal(boot.events.listenerCount('shadow:caught'), 0);
  });
});
