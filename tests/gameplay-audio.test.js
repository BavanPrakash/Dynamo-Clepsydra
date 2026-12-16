import test from 'node:test';
import assert from 'node:assert/strict';

import {
  AUDIO_CONFIG,
  GAME_CONFIG,
  GAME_MODES,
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
  createInteractionSystem,
  createMovementSystem,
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
      const node = {
        type: 'bandpass',
        frequency: makeParam(800),
        Q: makeParam(1),
        connect() {
          return this;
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

function createGameplayAudioHarness({
  initialEnergy = 0,
  maxEnergy = 100,
  chargeRatePerSecond = 20,
  interactables = [],
  gates = [],
  siphons = [],
  vessels = []
} = {}) {
  const { MockAudioContext, instances } = createMockAudioContextEnv();
  const events = createEventBus();
  const input = createInputController(GAME_CONFIG.inputBindings);
  const player = createPlayer({ x: 480, y: 400 });
  const movement = createMovementSystem({ player });
  const interaction = createInteractionSystem({ player, interactables, config: GAME_CONFIG.interaction });
  const flywheel = createFlywheelSystem({
    events,
    initialEnergy,
    maxEnergy,
    chargeRatePerSecond
  });
  const energyManager = createEnergyManager({ flywheel, events });
  const waterVessels = createWaterVesselSystem({ vessels, events });
  const siphonSystem = createSiphonSystem({ waterVessels, siphons, events });
  const gateSystem = createGateSystem({ siphons: siphonSystem, interaction, player, gates, events });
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
      audioLifecycle,
      gameplayAudio
    ],
    onRestart: (ctx) => {
      movement.reset(ctx);
      waterVessels.reset(ctx);
      siphonSystem.reset(ctx);
      gateSystem.reset(ctx);
      flywheel.reset(ctx);
      energyManager.reset({ resetFlywheel: false }, ctx);
      interaction.reset(ctx);
      audioLifecycle.reset(ctx);
      gameplayAudio.reset(ctx);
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
    flywheel,
    energyManager,
    interaction,
    gateSystem,
    audio,
    audioLifecycle,
    gameplayAudio,
    ctx: instances[0]
  };
}

test('Footsteps play only while moving, respect throttling and speed scaling, stop immediately, and stay silent in pause/menu', () => {
  const h = createGameplayAudioHarness();

  // Idle -> zero footsteps
  for (let i = 0; i < 30; i += 1) {
    h.game.step(1 / 60);
  }
  assert.equal(h.gameplayAudio.getSnapshot().footstepCount, 0);
  assert.equal(h.ctx.bufferSources.length, 0);

  // Moving for 1.0s at default speed (220): fires deterministically ~3 steps (not 60 frames)
  h.input.handleKeyDown('KeyD', false);
  for (let i = 0; i < 60; i += 1) {
    h.game.step(1 / 60);
  }
  const stepsNormal = h.gameplayAudio.getSnapshot().footstepCount;
  assert.ok(stepsNormal >= 3 && stepsNormal <= 4, `expected 3-4 footsteps in 1s, got ${stepsNormal}`);
  assert.equal(h.ctx.bufferSources.length, stepsNormal);

  // Stopping immediately halts new footsteps
  h.input.handleKeyUp('KeyD');
  for (let i = 0; i < 30; i += 1) {
    h.game.step(1 / 60);
  }
  assert.equal(h.gameplayAudio.getSnapshot().footstepCount, stepsNormal);
  assert.equal(h.gameplayAudio.getSnapshot().movingAudioActive, false);

  // Higher speed increases step cadence within throttled bounds
  h.player.setSpeed(440);
  h.input.handleKeyDown('KeyW', false);
  for (let i = 0; i < 60; i += 1) {
    h.game.step(1 / 60);
  }
  const stepsFast = h.gameplayAudio.getSnapshot().footstepCount - stepsNormal;
  assert.ok(stepsFast > stepsNormal, `expected faster speed to produce more steps (${stepsFast} vs ${stepsNormal})`);
  h.input.handleKeyUp('KeyW');

  // Paused or MENU plays zero footsteps even with movement keys down
  const beforePause = h.gameplayAudio.getSnapshot().footstepCount;
  h.game.pause();
  h.input.handleKeyDown('KeyD', false);
  for (let i = 0; i < 30; i += 1) {
    h.game.step(1 / 60);
  }
  assert.equal(h.gameplayAudio.getSnapshot().footstepCount, beforePause);

  h.game.enterMenu({ startLoop: false });
  for (let i = 0; i < 30; i += 1) {
    h.game.step(1 / 60);
  }
  assert.equal(h.gameplayAudio.getSnapshot().footstepCount, beforePause);

  h.game.destroy();
  h.audio.destroy();
});

test('Flywheel sustained charging voice starts once, updates pitch/gain throttled without duplicates, stops cleanly, and resumes on unpause', () => {
  const h = createGameplayAudioHarness({ initialEnergy: 25, chargeRatePerSecond: 25 });

  // Hold Space -> exactly 1 sustained oscillator starts
  h.input.handleKeyDown('Space', false);
  h.game.step(1 / 60);
  assert.equal(h.audio.hasSustainedVoice('flywheel-charge-hum'), true);
  assert.equal(h.audio.getSustainedVoiceCount(), 1);
  assert.equal(h.ctx.oscillators.length, 1);

  const humOsc = h.ctx.oscillators[0];
  const initialFreq = humOsc.frequency.value;

  // Step 1.5 seconds (energy 25 -> ~62.5%): frequency increases smoothly with zero additional oscillators
  for (let i = 0; i < 90; i += 1) {
    h.game.step(1 / 60);
  }
  assert.equal(h.ctx.oscillators.length, 1);
  assert.equal(h.audio.getSustainedVoiceCount(), 1);
  assert.ok(humOsc.frequency.value > initialFreq);
  // Throttled (< 90 updates across 1.5s at 50ms interval -> <= ~35 updates)
  assert.ok(h.gameplayAudio.getSnapshot().flywheelUpdateCount <= 35);

  // Release Space -> sustained voice stops cleanly
  h.input.handleKeyUp('Space');
  h.game.step(1 / 60);
  assert.equal(h.audio.hasSustainedVoice('flywheel-charge-hum'), false);
  assert.equal(h.audio.getSustainedVoiceCount(), 0);
  assert.equal(humOsc.stoppedCalls, 1);

  // Pause mid-charge then resume -> sustained charging audio stops on pause and cleanly recreates on resume
  h.flywheel.startCharging({ events: h.events, state: h.game.getState ? { setSystemSlice() {} } : null });
  h.game.step(0.05);
  assert.equal(h.audio.hasSustainedVoice('flywheel-charge-hum'), true);
  const countBeforePause = h.ctx.oscillators.length;

  h.game.pause();
  assert.equal(h.audio.getSustainedVoiceCount(), 0);
  assert.equal(h.audio.isPaused(), true);

  // Resume while holding Space (or charging active) -> charging resumes cleanly
  h.game.resume();
  h.input.handleKeyDown('Space', false);
  h.game.step(0.05);
  assert.equal(h.audio.hasSustainedVoice('flywheel-charge-hum'), true);
  assert.equal(h.ctx.oscillators.length, countBeforePause + 1);

  // Continue until max energy -> stops sustained voice and triggers full-charge chime once
  for (let i = 0; i < 200 && !h.flywheel.getSnapshot().fullyCharged; i += 1) {
    h.game.step(1 / 60);
  }
  h.input.handleKeyUp('Space');
  h.game.step(1 / 60);
  assert.equal(h.flywheel.getSnapshot().fullyCharged, true);
  assert.equal(h.audio.getSustainedVoiceCount(), 0);
  assert.equal(h.gameplayAudio.getSnapshot().fullChargeCueCount, 1);

  h.game.destroy();
  h.audio.destroy();
});

test('Energy feedback (low, insufficient, restored) plays without spamming, and interactions distinguish success/reject while ignoring gate duplicates', () => {
  const h = createGameplayAudioHarness({
    initialEnergy: 30,
    vessels: [
      { id: 'v1', x: 200, y: 200, currentLevel: 50, targetLevel: 50, enabled: true },
      { id: 'v2', x: 300, y: 200, currentLevel: 50, targetLevel: 50, enabled: true }
    ],
    siphons: [{ id: 's1', sourceId: 'v1', destinationId: 'v2', enabled: false }],
    gates: [{ id: 'g1', name: 'Sluice', x: 480, y: 360, siphonId: 's1', open: false, enabled: true }],
    interactables: [
      {
        id: 'coil-ok',
        type: 'coil',
        x: 480,
        y: 410,
        range: 64,
        priority: 5,
        onInteract: () => ({ success: true, message: 'OK' })
      },
      {
        id: 'panel-locked',
        type: 'panel',
        x: 480,
        y: 460,
        range: 64,
        priority: 5,
        onInteract: () => ({ success: false, message: 'Sealed', reason: 'locked' })
      }
    ]
  });

  // 1. Consumption crossing below 20% emits energy:low once
  h.energyManager.consume(15); // 30 -> 15 (<= 20% threshold)
  assert.equal(h.gameplayAudio.getSnapshot().lowEnergyCueCount, 1);
  h.energyManager.consume(5); // 15 -> 10 (already low, should not re-trigger low cue)
  assert.equal(h.gameplayAudio.getSnapshot().lowEnergyCueCount, 1);

  // 2. Repeated insufficient energy requests are cooldown-throttled cleanly
  h.energyManager.consume(50);
  h.energyManager.consume(50);
  h.energyManager.consume(50);
  assert.equal(h.gameplayAudio.getSnapshot().insufficientCueCount, 1);

  // Advance clock beyond cooldown -> next insufficient cue allowed
  h.game.step(0.3);
  h.energyManager.consume(50);
  assert.equal(h.gameplayAudio.getSnapshot().insufficientCueCount, 2);

  // 3. Restoring energy above 20% plays restored cue cleanly
  h.flywheel.startCharging();
  for (let i = 0; i < 60; i += 1) {
    h.game.step(1 / 60); // 10 -> 30 (crosses 20%)
  }
  h.flywheel.stopCharging();
  h.game.step(1 / 60);
  assert.equal(h.gameplayAudio.getSnapshot().restoredCueCount, 1);

  // 4. Non-gate interaction confirmation & rejection produce distinct cues
  h.player.setPosition(480, 410);
  h.game.step(0.05);
  h.input.handleKeyDown('KeyE', false);
  h.game.step(0.05);
  h.input.handleKeyUp('KeyE');
  assert.equal(h.gameplayAudio.getSnapshot().interactionSuccessCueCount, 1);

  h.player.setPosition(480, 460);
  h.game.step(0.3); // clear interaction cooldown
  h.input.handleKeyDown('KeyE', false);
  h.game.step(0.05);
  h.input.handleKeyUp('KeyE');
  assert.equal(h.gameplayAudio.getSnapshot().interactionRejectCueCount, 1);

  // 5. Gate interaction via E must NOT emit generic interaction confirmation/rejection sound
  const successBeforeGate = h.gameplayAudio.getSnapshot().interactionSuccessCueCount;
  const rejectBeforeGate = h.gameplayAudio.getSnapshot().interactionRejectCueCount;
  h.player.setPosition(480, 360);
  h.game.step(0.3);
  h.input.handleKeyDown('KeyE', false);
  h.game.step(0.05);
  h.input.handleKeyUp('KeyE');
  assert.equal(h.gateSystem.get('g1').isOpen(), true);
  assert.equal(h.gameplayAudio.getSnapshot().interactionSuccessCueCount, successBeforeGate);
  assert.equal(h.gameplayAudio.getSnapshot().interactionRejectCueCount, rejectBeforeGate);

  h.game.destroy();
  h.audio.destroy();
});

test('GameplayAudio stays silent when muted/disabled, cleans up on restart/menu/level change/destroy, and preserves zero duplicate listeners', () => {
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

    // No duplicate game:paused / game:resumed listeners (only audioLifecycle)
    assert.equal(boot.events.listenerCount('game:paused'), 1);
    assert.equal(boot.events.listenerCount('game:resumed'), 1);
    assert.equal(boot.events.listenerCount('flywheel:chargingStarted'), 1);

    // Muted state suppresses all footsteps, flywheel voice, and interaction SFX
    boot.loadLevel(1);
    boot.audio.setMuted(true);
    boot.input.handleKeyDown('KeyD', false);
    boot.input.handleKeyDown('Space', false);
    for (let i = 0; i < 20; i += 1) {
      boot.game.step(1 / 60);
    }
    boot.input.handleKeyUp('KeyD');
    boot.input.handleKeyUp('Space');
    assert.equal(boot.gameplayAudio.getSnapshot().footstepCount, 0);
    assert.equal(boot.gameplayAudio.getSnapshot().flywheelStartCount, 0);
    assert.equal(boot.audio.getSustainedVoiceCount(), 0);
    assert.equal(ctx.oscillators.length, 0);
    assert.equal(ctx.bufferSources.length, 0);

    // Unmute, start flywheel charge + walk, then verify restart cleans sustained voice cleanly
    boot.audio.setMuted(false);
    boot.input.handleKeyDown('Space', false);
    boot.game.step(0.1);
    assert.equal(boot.audio.hasSustainedVoice('flywheel-charge-hum'), true);
    boot.input.handleKeyUp('Space');

    boot.restart();
    assert.equal(boot.audio.getSustainedVoiceCount(), 0);
    assert.equal(boot.gameplayAudio.getSnapshot().flywheelChargingActive, false);

    // Charge again, then level transition cleans up stale voice cleanly
    boot.input.handleKeyDown('Space', false);
    boot.game.step(0.1);
    assert.equal(boot.audio.hasSustainedVoice('flywheel-charge-hum'), true);
    boot.input.handleKeyUp('Space');

    boot.loadLevel(2);
    assert.equal(boot.audio.getSustainedVoiceCount(), 0);

    // Disabled audio stays silent
    boot.audio.setEnabled(false);
    const oscBeforeDisabled = ctx.oscillators.length;
    boot.input.handleKeyDown('Space', false);
    boot.game.step(0.2);
    boot.input.handleKeyUp('Space');
    assert.equal(ctx.oscillators.length, oscBeforeDisabled);

    // Destroy cleans up all EventBus listeners cleanly
    boot.destroy();
    assert.equal(boot.gameplayAudio.getSnapshot().destroyed, true);
    assert.equal(boot.gameplayAudio.getSnapshot().listenerBound, false);
    assert.equal(boot.events.listenerCount('flywheel:chargingStarted'), 0);
    assert.equal(boot.events.listenerCount('energy:low'), 0);
    assert.equal(boot.events.listenerCount('interaction:completed'), 0);
    assert.equal(boot.events.listenerCount('game:paused'), 0);
  });
});
