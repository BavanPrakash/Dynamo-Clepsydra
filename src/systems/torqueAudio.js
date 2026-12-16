import { GAME_CONFIG } from '../core/config.js';
import { hitTestAudioToggleButton } from '../ui/layers/audio.js';

/**
 * Procedural audio feedback controller for the Backspin Torque System.
 * Maps authoritative EventBus lifecycle events to restrained Dark Industrial Fantasy
 * metallic, low-frequency, and electrical cues via the core Web Audio manager.
 */
export function createTorqueAudioController({
  audio = null,
  torque = null,
  events: fallbackEvents = null
} = {}) {
  let lastWarningActive = false;
  let lastSpikePlayed = 0;
  let lastRecoveredSpike = 0;
  let warningCueCount = 0;
  let spikeCueCount = 0;
  let recoveryCueCount = 0;
  let lastContext = null;
  let unbindBusListeners = null;
  let destroyed = false;

  function resolveEvents(ctxOverride) {
    return ctxOverride?.events ?? lastContext?.events ?? fallbackEvents;
  }

  function isTorqueEnabled() {
    if (destroyed || !audio || !audio.isEnabled?.()) {
      return false;
    }
    if (torque) {
      return Boolean(torque.isEnabled?.() ?? torque.getSnapshot?.()?.enabled ?? false);
    }
    return true;
  }

  function canEmitTorqueCue() {
    if (!isTorqueEnabled()) {
      return false;
    }
    if (audio.isPaused?.() || lastContext?.state?.getMode?.() === 'paused') {
      return false;
    }
    return true;
  }

  function clearTorquePlaybackState() {
    lastWarningActive = false;
    lastSpikePlayed = 0;
    lastRecoveredSpike = 0;
    audio?.stopByTag?.('torque', 0.02);
  }

  function onWarningStarted() {
    if (!canEmitTorqueCue() || lastWarningActive) {
      return;
    }
    lastWarningActive = true;

    const primary = audio.scheduleTone({
      frequency: 96,
      endFrequency: 108,
      type: 'triangle',
      duration: 0.9,
      gain: 0.075,
      attackSeconds: 0.07,
      tag: 'torque-warning'
    });
    audio.scheduleTone({
      frequency: 192,
      endFrequency: 184,
      type: 'sine',
      duration: 0.85,
      gain: 0.032,
      attackSeconds: 0.09,
      tag: 'torque-warning'
    });

    if (primary) {
      warningCueCount += 1;
    }
  }

  function onWarningEnded() {
    lastWarningActive = false;
    audio?.stopByTag?.('torque-warning', 0.08);
  }

  function onSpikeTriggered(payload) {
    if (!canEmitTorqueCue()) {
      return;
    }
    const spikeId = payload?.spikeCount ?? torque?.getSpikeCount?.() ?? lastSpikePlayed + 1;
    if (spikeId <= lastSpikePlayed) {
      return;
    }
    lastSpikePlayed = spikeId;
    lastWarningActive = false;
    audio?.stopByTag?.('torque-warning', 0.02);

    const impact = audio.scheduleTone({
      frequency: 145,
      endFrequency: 42,
      type: 'triangle',
      duration: 0.19,
      gain: 0.22,
      attackSeconds: 0.008,
      tag: 'torque-spike'
    });
    audio.scheduleTone({
      frequency: 288,
      endFrequency: 176,
      type: 'sine',
      duration: 0.15,
      gain: 0.1,
      attackSeconds: 0.008,
      tag: 'torque-spike'
    });
    audio.scheduleNoise({
      frequency: 820,
      q: 3.0,
      filterType: 'bandpass',
      duration: 0.14,
      gain: 0.11,
      attackSeconds: 0.006,
      tag: 'torque-spike'
    });

    if (impact) {
      spikeCueCount += 1;
    }
  }

  function onRecovered(payload) {
    if (!canEmitTorqueCue()) {
      return;
    }
    const spikeId = payload?.spikeCount ?? torque?.getSpikeCount?.() ?? lastRecoveredSpike + 1;
    if (spikeId > 0 && spikeId <= lastRecoveredSpike) {
      return;
    }
    lastRecoveredSpike = Math.max(lastRecoveredSpike + 1, spikeId);
    lastWarningActive = false;

    const chime = audio.scheduleTone({
      frequency: 196,
      endFrequency: 147,
      type: 'sine',
      duration: 0.26,
      gain: 0.085,
      attackSeconds: 0.02,
      tag: 'torque-recovery'
    });
    audio.scheduleTone({
      frequency: 98,
      endFrequency: 82,
      type: 'triangle',
      duration: 0.24,
      gain: 0.055,
      attackSeconds: 0.025,
      tag: 'torque-recovery'
    });

    if (chime) {
      recoveryCueCount += 1;
    }
  }

  function onTorqueReset() {
    clearTorquePlaybackState();
  }

  function onGamePaused() {
    audio?.stopByTag?.('torque', 0.03);
    audio?.setPaused?.(true);
  }

  function onGameResumed() {
    audio?.setPaused?.(false);
  }

  function onGameMenuEntered() {
    clearTorquePlaybackState();
    audio?.stopAll?.(0.02);
    audio?.setPaused?.(true);
  }

  function onGameStarted() {
    audio?.setPaused?.(false);
    audio?.syncState?.(lastContext?.state);
  }

  function bindEventListeners(events) {
    if (unbindBusListeners) {
      unbindBusListeners();
      unbindBusListeners = null;
    }
    if (!events || typeof events.on !== 'function') {
      return;
    }

    const offs = [
      events.on('torque:warningStarted', onWarningStarted),
      events.on('torque:warningEnded', onWarningEnded),
      events.on('torque:spikeTriggered', onSpikeTriggered),
      events.on('torque:recovered', onRecovered),
      events.on('torque:reset', onTorqueReset),
      events.on('torque:disabled', onTorqueReset),
      events.on('game:paused', onGamePaused),
      events.on('game:resumed', onGameResumed),
      events.on('game:menuEntered', onGameMenuEntered),
      events.on('game:started', onGameStarted)
    ];

    unbindBusListeners = () => {
      for (let i = 0; i < offs.length; i += 1) {
        offs[i]();
      }
    };
  }

  function init(ctx) {
    lastContext = ctx ?? null;
    audio?.syncState?.(ctx?.state);
    bindEventListeners(resolveEvents(ctx));
  }

  function update(dt, ctx) {
    lastContext = ctx ?? null;
    const input = ctx?.input;
    const muteAction = GAME_CONFIG.audio?.muteAction ?? 'toggleMute';

    if (input?.wasActionPressed?.(muteAction)) {
      audio?.toggleMuted?.();
    } else if (input?.wasPointerPressed?.(0)) {
      const pointer = input.getPointer?.();
      if (pointer?.inside && hitTestAudioToggleButton(pointer.x, pointer.y, GAME_CONFIG)) {
        audio?.toggleMuted?.();
      }
    }

    audio?.syncState?.(ctx?.state);
  }

  function reset(ctx) {
    lastContext = ctx ?? lastContext;
    clearTorquePlaybackState();
    audio?.syncState?.(ctx?.state);
  }

  function destroy() {
    destroyed = true;
    if (unbindBusListeners) {
      unbindBusListeners();
      unbindBusListeners = null;
    }
    clearTorquePlaybackState();
  }

  function getSnapshot() {
    return Object.freeze({
      destroyed,
      warningActive: lastWarningActive,
      lastSpikePlayed,
      lastRecoveredSpike,
      warningCueCount,
      spikeCueCount,
      recoveryCueCount
    });
  }

  return Object.freeze({
    name: 'torqueAudio',
    init,
    update,
    reset,
    destroy,
    getSnapshot
  });
}
