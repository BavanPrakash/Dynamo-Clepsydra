import { AUDIO_BUSES, AUDIO_VOICE_PRIORITIES, PLAYER_CONFIG } from '../core/config.js';
import { GAME_MODES } from '../core/state.js';

const FLYWHEEL_VOICE_ID = 'flywheel-charge-hum';
const FLYWHEEL_TAG = 'flywheel-charge';
const FOOTSTEP_TAG = 'footstep';
const ENERGY_TAG = 'energy';
const INTERACTION_TAG = 'interaction';

const DEFAULT_FOOTSTEP_BASE_INTERVAL = 0.32;
const DEFAULT_FOOTSTEP_LEAD_SECONDS = 0.045;
const DEFAULT_FLYWHEEL_RAMP_THROTTLE = 0.05;
const DEFAULT_ENERGY_ALERT_COOLDOWN = 0.25;
const DEFAULT_INTERACTION_REJECT_COOLDOWN = 0.16;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function isGateTarget(payload) {
  const target = payload?.target;
  if (!target) {
    return false;
  }
  const type = typeof target.type === 'string' ? target.type : '';
  const id = typeof target.id === 'string' ? target.id : '';
  return type === 'gate' || id.startsWith('gate:');
}

/**
 * Procedural gameplay audio feedback controller covering player footsteps,
 * flywheel sustained charging hum, energy alerts, and non-gate interactions.
 * Relies on AudioLifecycleController for global pause/resume/menu/level stops
 * without duplicating global EventBus lifecycle subscriptions.
 */
export function createGameplayAudioController({
  audio = null,
  player = null,
  flywheel = null,
  energyManager = null,
  interaction = null,
  events: fallbackEvents = null,
  config = {}
} = {}) {
  const footstepBaseInterval = config.footstepIntervalSeconds ?? DEFAULT_FOOTSTEP_BASE_INTERVAL;
  const footstepLeadSeconds = config.footstepLeadSeconds ?? DEFAULT_FOOTSTEP_LEAD_SECONDS;
  const flywheelRampThrottleSeconds = config.flywheelRampThrottleSeconds ?? DEFAULT_FLYWHEEL_RAMP_THROTTLE;
  const energyAlertCooldownSeconds = config.energyAlertCooldownSeconds ?? DEFAULT_ENERGY_ALERT_COOLDOWN;
  const interactionRejectCooldownSeconds =
    config.interactionRejectCooldownSeconds ?? DEFAULT_INTERACTION_REJECT_COOLDOWN;

  let destroyed = false;
  let lastContext = null;
  let unbindBusListeners = null;

  // Player movement audio state
  let wasMoving = false;
  let strideAccumulator = 0;
  let footstepCooldown = 0;
  let stepParity = 0;
  let footstepCount = 0;

  // Flywheel sustained voice state
  let flywheelVoice = null;
  let isFlywheelCharging = false;
  let flywheelThrottleElapsed = flywheelRampThrottleSeconds;
  let lastFlywheelProgress = 0;
  let flywheelStartCount = 0;
  let flywheelUpdateCount = 0;

  // Energy & interaction alert state
  let simClockSeconds = 0;
  let lastLowEnergyAt = -Infinity;
  let lastInsufficientAt = -Infinity;
  let lastRestoredAt = -Infinity;
  let lastFullChargedAt = -Infinity;
  let lastInteractRejectAt = -Infinity;
  let lowEnergyCueCount = 0;
  let insufficientCueCount = 0;
  let restoredCueCount = 0;
  let fullChargeCueCount = 0;
  let interactionSuccessCueCount = 0;
  let interactionRejectCueCount = 0;

  function resolveEvents(ctxOverride) {
    return ctxOverride?.events ?? lastContext?.events ?? fallbackEvents;
  }

  function isAudioPlayable(ctxOverride = lastContext) {
    if (destroyed || !audio || !audio.isEnabled?.() || audio.isMuted?.() || audio.isPaused?.()) {
      return false;
    }
    const mode = (ctxOverride?.state ?? lastContext?.state)?.getMode?.();
    if (mode && mode !== GAME_MODES.RUNNING) {
      return false;
    }
    return true;
  }

  function computeFlywheelParams(progress) {
    const p = clamp(typeof progress === 'number' && Number.isFinite(progress) ? progress : 0, 0, 1);
    return {
      frequency: 68 + p * 128,
      gain: 0.03 + p * 0.052
    };
  }

  function stopFlywheelVoice(fadeSeconds = 0.04) {
    if (flywheelVoice) {
      flywheelVoice.stop(fadeSeconds);
      flywheelVoice = null;
    } else {
      audio?.stopSustainedVoice?.(FLYWHEEL_VOICE_ID, fadeSeconds);
    }
  }

  function stopOwnedVoices(fadeSeconds = 0.02) {
    stopFlywheelVoice(fadeSeconds);
    audio?.stopByTag?.(FOOTSTEP_TAG, fadeSeconds);
    audio?.stopByTag?.(ENERGY_TAG, fadeSeconds);
    audio?.stopByTag?.(INTERACTION_TAG, fadeSeconds);
  }

  function startOrUpdateFlywheelVoice(progress, forceRamp = false) {
    if (!isAudioPlayable()) {
      return false;
    }
    const clampedProgress = clamp(
      typeof progress === 'number' && Number.isFinite(progress) ? progress : 0,
      0,
      1
    );
    lastFlywheelProgress = clampedProgress;
    const { frequency, gain } = computeFlywheelParams(clampedProgress);

    const activeVoice =
      (flywheelVoice && flywheelVoice.isActive() ? flywheelVoice : null) ??
      audio?.getSustainedVoice?.(FLYWHEEL_VOICE_ID) ??
      null;

    if (activeVoice) {
      flywheelVoice = activeVoice;
      if (forceRamp || flywheelThrottleElapsed >= flywheelRampThrottleSeconds) {
        flywheelThrottleElapsed = 0;
        activeVoice.setFrequency(frequency, flywheelRampThrottleSeconds);
        activeVoice.setGain(gain, flywheelRampThrottleSeconds);
        flywheelUpdateCount += 1;
      }
      return true;
    }

    const created = audio?.startSustainedVoice?.({
      id: FLYWHEEL_VOICE_ID,
      tag: FLYWHEEL_TAG,
      bus: AUDIO_BUSES.SFX,
      sourceType: 'oscillator',
      type: 'triangle',
      frequency,
      gain,
      attackSeconds: 0.045,
      replace: false,
      priority: AUDIO_VOICE_PRIORITIES.FLYWHEEL
    });

    if (created) {
      flywheelVoice = created;
      flywheelThrottleElapsed = 0;
      flywheelStartCount += 1;
      return true;
    }
    return false;
  }

  function triggerFootstep(speedRatio) {
    if (!isAudioPlayable()) {
      return false;
    }
    stepParity = 1 - stepParity;
    const freq = stepParity === 0 ? 175 : 210;
    const played = audio?.scheduleNoise?.({
      frequency: freq,
      q: 1.7,
      filterType: 'bandpass',
      duration: 0.055,
      gain: clamp(0.036 * (0.85 + speedRatio * 0.15), 0.02, 0.06),
      attackSeconds: 0.005,
      tag: FOOTSTEP_TAG,
      bus: AUDIO_BUSES.SFX
    });
    if (played) {
      footstepCount += 1;
    }
    return Boolean(played);
  }

  function resetFootstepState(stopActive = false) {
    wasMoving = false;
    strideAccumulator = 0;
    footstepCooldown = 0;
    if (stopActive) {
      audio?.stopByTag?.(FOOTSTEP_TAG, 0.03);
    }
  }

  function onFlywheelChargingStarted(payload) {
    isFlywheelCharging = true;
    const progress = payload?.progress ?? flywheel?.getSnapshot?.()?.progress ?? 0;
    startOrUpdateFlywheelVoice(progress, true);
  }

  function onFlywheelChargingStopped() {
    isFlywheelCharging = false;
    stopFlywheelVoice(0.05);
  }

  function onFlywheelEnergyChanged(payload) {
    const chargingNow = isFlywheelCharging || Boolean(flywheel?.getSnapshot?.()?.charging);
    if (!chargingNow) {
      return;
    }
    startOrUpdateFlywheelVoice(payload?.progress ?? lastFlywheelProgress, false);
  }

  function onFlywheelFullyCharged() {
    isFlywheelCharging = false;
    stopFlywheelVoice(0.04);
    if (!isAudioPlayable() || simClockSeconds - lastFullChargedAt < 0.2) {
      return;
    }
    lastFullChargedAt = simClockSeconds;
    const primary = audio?.scheduleTone?.({
      frequency: 392,
      endFrequency: 587.33,
      type: 'sine',
      duration: 0.24,
      gain: 0.068,
      attackSeconds: 0.012,
      tag: `${ENERGY_TAG}-full`,
      bus: AUDIO_BUSES.SFX
    });
    audio?.scheduleTone?.({
      frequency: 587.33,
      endFrequency: 783.99,
      type: 'triangle',
      duration: 0.22,
      gain: 0.038,
      attackSeconds: 0.015,
      delaySeconds: 0.06,
      tag: `${ENERGY_TAG}-full`,
      bus: AUDIO_BUSES.SFX
    });
    if (primary) {
      fullChargeCueCount += 1;
    }
  }

  function onFlywheelReset() {
    isFlywheelCharging = false;
    lastFlywheelProgress = flywheel?.getSnapshot?.()?.progress ?? 0;
    flywheelThrottleElapsed = flywheelRampThrottleSeconds;
    stopFlywheelVoice(0.02);
  }

  function onEnergyLow() {
    if (!isAudioPlayable() || simClockSeconds - lastLowEnergyAt < energyAlertCooldownSeconds) {
      return;
    }
    lastLowEnergyAt = simClockSeconds;
    const alert = audio?.scheduleTone?.({
      frequency: 260,
      endFrequency: 185,
      type: 'triangle',
      duration: 0.16,
      gain: 0.06,
      attackSeconds: 0.01,
      tag: `${ENERGY_TAG}-low`,
      bus: AUDIO_BUSES.SFX
    });
    audio?.scheduleTone?.({
      frequency: 210,
      endFrequency: 155,
      type: 'sine',
      duration: 0.14,
      gain: 0.045,
      attackSeconds: 0.008,
      delaySeconds: 0.09,
      tag: `${ENERGY_TAG}-low`,
      bus: AUDIO_BUSES.SFX
    });
    if (alert) {
      lowEnergyCueCount += 1;
    }
  }

  function onEnergyRestored() {
    if (!isAudioPlayable() || simClockSeconds - lastRestoredAt < energyAlertCooldownSeconds) {
      return;
    }
    lastRestoredAt = simClockSeconds;
    const tone = audio?.scheduleTone?.({
      frequency: 220,
      endFrequency: 329.63,
      type: 'sine',
      duration: 0.15,
      gain: 0.045,
      attackSeconds: 0.012,
      tag: `${ENERGY_TAG}-restored`,
      bus: AUDIO_BUSES.SFX
    });
    if (tone) {
      restoredCueCount += 1;
    }
  }

  function onEnergyInsufficient() {
    if (!isAudioPlayable() || simClockSeconds - lastInsufficientAt < energyAlertCooldownSeconds) {
      return;
    }
    lastInsufficientAt = simClockSeconds;
    const tone = audio?.scheduleTone?.({
      frequency: 155,
      endFrequency: 92,
      type: 'triangle',
      duration: 0.13,
      gain: 0.065,
      attackSeconds: 0.006,
      tag: `${ENERGY_TAG}-insufficient`,
      bus: AUDIO_BUSES.SFX
    });
    audio?.scheduleNoise?.({
      frequency: 520,
      q: 3.5,
      filterType: 'bandpass',
      duration: 0.06,
      gain: 0.04,
      attackSeconds: 0.004,
      tag: `${ENERGY_TAG}-insufficient`,
      bus: AUDIO_BUSES.SFX
    });
    if (tone) {
      insufficientCueCount += 1;
    }
  }

  function onInteractionCompleted(payload) {
    if (!isAudioPlayable() || isGateTarget(payload)) {
      return;
    }
    const targetType = payload?.target?.type ?? 'generic';
    const isExitOrCore = targetType === 'exit' || targetType === 'machinery';
    const confirm = audio?.scheduleTone?.({
      frequency: isExitOrCore ? 293.66 : 329.63,
      endFrequency: isExitOrCore ? 440 : 392,
      type: 'triangle',
      duration: isExitOrCore ? 0.18 : 0.12,
      gain: 0.06,
      attackSeconds: 0.008,
      tag: `${INTERACTION_TAG}-confirm`,
      bus: AUDIO_BUSES.SFX
    });
    audio?.scheduleNoise?.({
      frequency: 1150,
      q: 3.2,
      filterType: 'bandpass',
      duration: 0.045,
      gain: 0.032,
      attackSeconds: 0.004,
      tag: `${INTERACTION_TAG}-confirm`,
      bus: AUDIO_BUSES.SFX
    });
    if (confirm) {
      interactionSuccessCueCount += 1;
    }
  }

  function onInteractionRejected(payload) {
    if (!isAudioPlayable() || isGateTarget(payload)) {
      return;
    }
    if (payload?.reason === 'in-progress') {
      return;
    }
    if (simClockSeconds - lastInteractRejectAt < interactionRejectCooldownSeconds) {
      return;
    }
    lastInteractRejectAt = simClockSeconds;
    const reject = audio?.scheduleTone?.({
      frequency: 170,
      endFrequency: 118,
      type: 'triangle',
      duration: 0.11,
      gain: 0.055,
      attackSeconds: 0.005,
      tag: `${INTERACTION_TAG}-reject`,
      bus: AUDIO_BUSES.SFX
    });
    if (reject) {
      interactionRejectCueCount += 1;
    }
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
      events.on('flywheel:chargingStarted', onFlywheelChargingStarted),
      events.on('flywheel:chargingStopped', onFlywheelChargingStopped),
      events.on('flywheel:energyChanged', onFlywheelEnergyChanged),
      events.on('flywheel:fullyCharged', onFlywheelFullyCharged),
      events.on('energy:low', onEnergyLow),
      events.on('energy:restored', onEnergyRestored),
      events.on('energy:insufficient', onEnergyInsufficient),
      events.on('interaction:completed', onInteractionCompleted),
      events.on('interaction:rejected', onInteractionRejected)
    ];

    unbindBusListeners = () => {
      for (let i = 0; i < offs.length; i += 1) {
        offs[i]();
      }
    };
  }

  function init(ctx) {
    lastContext = ctx ?? null;
    bindEventListeners(resolveEvents(ctx));
  }

  function update(dt, ctx) {
    lastContext = ctx ?? null;
    const safeDt = typeof dt === 'number' && Number.isFinite(dt) && dt > 0 ? dt : 0;
    simClockSeconds += safeDt;
    flywheelThrottleElapsed += safeDt;

    if (!isAudioPlayable(ctx)) {
      resetFootstepState(wasMoving);
      if (flywheelVoice?.isActive?.()) {
        stopFlywheelVoice(0.03);
      }
      return;
    }

    // 1. Synchronize sustained flywheel charging hum (recreates cleanly if resuming mid-charge).
    const fwSnap = flywheel?.getSnapshot?.() ?? ctx?.state?.getSnapshot?.()?.systems?.flywheel ?? null;
    const chargingNow = fwSnap ? Boolean(fwSnap.charging) : isFlywheelCharging;
    if (chargingNow) {
      isFlywheelCharging = true;
      startOrUpdateFlywheelVoice(fwSnap?.progress ?? lastFlywheelProgress, false);
    } else if (flywheelVoice?.isActive?.()) {
      isFlywheelCharging = false;
      stopFlywheelVoice(0.04);
    }

    // 2. Throttled speed-adaptive footsteps when player is genuinely moving.
    const pSnap = player?.getSnapshot?.() ?? ctx?.state?.getSnapshot?.()?.systems?.player ?? null;
    const movingNow = Boolean(pSnap?.moving) && safeDt > 0;
    if (!movingNow) {
      if (wasMoving) {
        resetFootstepState(true);
      }
      return;
    }

    const baseSpeed = PLAYER_CONFIG.speed || 220;
    const playerSpeed = typeof pSnap.speed === 'number' && pSnap.speed > 0 ? pSnap.speed : baseSpeed;
    const speedRatio = clamp(playerSpeed / baseSpeed, 0.5, 2.0);
    const interval = clamp(footstepBaseInterval / speedRatio, 0.16, 0.55);

    if (!wasMoving) {
      wasMoving = true;
      strideAccumulator = interval - Math.min(footstepLeadSeconds, interval * 0.5);
    }

    if (footstepCooldown > 0) {
      footstepCooldown = Math.max(0, footstepCooldown - safeDt);
    }
    strideAccumulator += safeDt;
    if (strideAccumulator >= interval && footstepCooldown <= 0) {
      strideAccumulator %= interval;
      footstepCooldown = interval * 0.85;
      triggerFootstep(speedRatio);
    }
  }

  function reset(ctx) {
    lastContext = ctx ?? lastContext;
    isFlywheelCharging = false;
    lastFlywheelProgress = flywheel?.getSnapshot?.()?.progress ?? 0;
    flywheelThrottleElapsed = flywheelRampThrottleSeconds;
    resetFootstepState(false);
    stopOwnedVoices(0.02);
    lastLowEnergyAt = -Infinity;
    lastInsufficientAt = -Infinity;
    lastRestoredAt = -Infinity;
    lastFullChargedAt = -Infinity;
    lastInteractRejectAt = -Infinity;
  }

  function destroy() {
    destroyed = true;
    isFlywheelCharging = false;
    resetFootstepState(false);
    stopOwnedVoices(0);
    if (unbindBusListeners) {
      unbindBusListeners();
      unbindBusListeners = null;
    }
  }

  function getSnapshot() {
    return Object.freeze({
      destroyed,
      movingAudioActive: wasMoving,
      footstepCount,
      flywheelChargingActive: isFlywheelCharging,
      flywheelVoiceActive: Boolean(flywheelVoice?.isActive?.()),
      flywheelStartCount,
      flywheelUpdateCount,
      lowEnergyCueCount,
      insufficientCueCount,
      restoredCueCount,
      fullChargeCueCount,
      interactionSuccessCueCount,
      interactionRejectCueCount,
      listenerBound: unbindBusListeners !== null && !destroyed,
      refs: Object.freeze({
        hasEnergyManager: Boolean(energyManager),
        hasInteraction: Boolean(interaction)
      })
    });
  }

  return Object.freeze({
    name: 'gameplayAudio',
    init,
    update,
    reset,
    destroy,
    getSnapshot
  });
}
