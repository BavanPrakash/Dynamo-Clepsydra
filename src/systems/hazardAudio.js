import { AUDIO_BUSES, AUDIO_VOICE_PRIORITIES } from '../core/config.js';
import { GAME_MODES } from '../core/state.js';
import { SIPHON_STATES } from '../entities/siphon.js';

const SIPHON_VOICE_PREFIX = 'siphon-flow:';
const SIPHON_TAG = 'siphon-flow';
const GATE_TAG = 'gate';
const VESSEL_SYNC_TAG = 'vessel-sync';
const SHADOW_WARNING_VOICE_ID = 'shadow-warning-drone';
const SHADOW_WARNING_TAG = 'shadow-warning';
const SHADOW_PULSE_TAG = 'shadow-pulse';
const SHADOW_SFX_TAG = 'shadow-sfx';

const DEFAULT_SIPHON_UPDATE_THROTTLE = 0.12;
const DEFAULT_GATE_REJECT_COOLDOWN = 0.18;
const DEFAULT_VESSEL_SYNC_COOLDOWN = 0.25;
const DEFAULT_SHADOW_MOD_THROTTLE = 0.1;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function siphonVoiceId(siphonId) {
  return `${SIPHON_VOICE_PREFIX}${siphonId}`;
}

/**
 * Procedural audio controller for hydraulic water flow, gate operation,
 * vessel synchronization, and trailing shadow warning/capture audio.
 * Relies on AudioLifecycleController for global pause/menu/restart/level stops.
 */
export function createHazardAudioController({
  audio = null,
  siphons = null,
  gates = null,
  waterVessels = null,
  shadow = null,
  events: fallbackEvents = null,
  config = {}
} = {}) {
  const siphonUpdateThrottleSeconds =
    config.siphonUpdateThrottleSeconds ?? DEFAULT_SIPHON_UPDATE_THROTTLE;
  const gateRejectCooldownSeconds =
    config.gateRejectCooldownSeconds ?? DEFAULT_GATE_REJECT_COOLDOWN;
  const vesselSyncCooldownSeconds =
    config.vesselSyncCooldownSeconds ?? DEFAULT_VESSEL_SYNC_COOLDOWN;
  const shadowModThrottleSeconds =
    config.shadowModThrottleSeconds ?? DEFAULT_SHADOW_MOD_THROTTLE;

  let destroyed = false;
  let lastContext = null;
  let unbindBusListeners = null;
  let simClockSeconds = 0;

  // 1. Siphon sustained flow voices keyed by siphonId
  const activeSiphons = new Map();
  let siphonStartCount = 0;
  let siphonUpdateCount = 0;

  // 2. Gate operation cue counters
  let lastGateRejectAt = -Infinity;
  let gateOpenCueCount = 0;
  let gateCloseCueCount = 0;
  let gateRejectCueCount = 0;

  // 3. Vessel synchronization state & anti-spam cooldown
  const synchronizedById = new Map();
  let lastVesselSyncAt = -Infinity;
  let vesselSyncCueCount = 0;

  // 4. Shadow state & warning audio
  let shadowWarningVoice = null;
  let shadowWarningActive = false;
  let shadowProximity = 0;
  let lastShadowModAt = -Infinity;
  let shadowPulseCountdown = 0;
  let shadowActivatedPlayed = false;
  let shadowCaughtPlayed = false;
  let shadowActivateCueCount = 0;
  let shadowWarningStartCount = 0;
  let shadowPulseCueCount = 0;
  let shadowCaughtCueCount = 0;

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

  function isShadowEnabled(ctxOverride = lastContext) {
    if (shadow) {
      return Boolean(shadow.isEnabled?.() ?? shadow.getSnapshot?.()?.enabled ?? false);
    }
    const snap = (ctxOverride?.state ?? lastContext?.state)?.getSnapshot?.()?.systems?.shadow;
    if (snap && typeof snap.enabled === 'boolean') {
      return snap.enabled;
    }
    return true;
  }

  function computeSiphonParams(flowRate) {
    const rate = clamp(
      typeof flowRate === 'number' && Number.isFinite(flowRate) ? flowRate : 12,
      0,
      30
    );
    const strength = rate / 30;
    return {
      frequency: 320 + strength * 360,
      gain: 0.02 + strength * 0.045,
      rate
    };
  }

  function startSiphonVoice(siphonId, flowRate) {
    if (typeof siphonId !== 'string' || siphonId.length === 0 || !isAudioPlayable()) {
      return false;
    }

    const id = siphonVoiceId(siphonId);
    const existing = activeSiphons.get(siphonId);
    if (existing?.voice?.isActive?.()) {
      return true;
    }
    const alreadyInManager = audio?.getSustainedVoice?.(id);
    if (alreadyInManager?.isActive?.()) {
      activeSiphons.set(siphonId, {
        voice: alreadyInManager,
        lastUpdateAt: simClockSeconds,
        lastFlowRate: flowRate ?? 12
      });
      return true;
    }

    const { frequency, gain, rate } = computeSiphonParams(flowRate);
    const voice = audio?.startSustainedVoice?.({
      id,
      tag: SIPHON_TAG,
      bus: AUDIO_BUSES.AMBIENCE,
      sourceType: 'noise',
      filterType: 'bandpass',
      q: 1.15,
      frequency,
      gain,
      attackSeconds: 0.07,
      loop: true,
      replace: false,
      priority: AUDIO_VOICE_PRIORITIES.HYDRAULIC
    });

    if (voice) {
      activeSiphons.set(siphonId, {
        voice,
        lastUpdateAt: simClockSeconds,
        lastFlowRate: rate
      });
      siphonStartCount += 1;
      return true;
    }
    return false;
  }

  function stopSiphonVoice(siphonId, fadeSeconds = 0.05) {
    const entry = activeSiphons.get(siphonId);
    if (entry?.voice) {
      entry.voice.stop(fadeSeconds);
    } else if (typeof siphonId === 'string' && siphonId.length > 0) {
      audio?.stopSustainedVoice?.(siphonVoiceId(siphonId), fadeSeconds);
    }
    activeSiphons.delete(siphonId);
  }

  function clearAllSiphonVoices(fadeSeconds = 0.04) {
    for (const siphonId of [...activeSiphons.keys()]) {
      stopSiphonVoice(siphonId, fadeSeconds);
    }
    audio?.stopByTag?.(SIPHON_TAG, fadeSeconds);
  }

  function computeShadowDroneParams(proximity) {
    const p = clamp(typeof proximity === 'number' && Number.isFinite(proximity) ? proximity : 0, 0, 1);
    return {
      frequency: 58 + p * 44,
      gain: 0.035 + p * 0.045,
      proximity: p
    };
  }

  function startOrSyncShadowWarning(proximity, forceMod = false) {
    if (!isAudioPlayable() || !isShadowEnabled()) {
      return false;
    }
    const params = computeShadowDroneParams(proximity);
    shadowProximity = params.proximity;

    const active =
      (shadowWarningVoice && shadowWarningVoice.isActive() ? shadowWarningVoice : null) ??
      audio?.getSustainedVoice?.(SHADOW_WARNING_VOICE_ID) ??
      null;

    if (active) {
      shadowWarningVoice = active;
      if (forceMod || simClockSeconds - lastShadowModAt >= shadowModThrottleSeconds) {
        lastShadowModAt = simClockSeconds;
        active.setFrequency(params.frequency, shadowModThrottleSeconds);
        active.setGain(params.gain, shadowModThrottleSeconds);
      }
      return true;
    }

    const created = audio?.startSustainedVoice?.({
      id: SHADOW_WARNING_VOICE_ID,
      tag: SHADOW_WARNING_TAG,
      bus: AUDIO_BUSES.AMBIENCE,
      sourceType: 'oscillator',
      type: 'sine',
      frequency: params.frequency,
      gain: params.gain,
      attackSeconds: 0.08,
      replace: false,
      priority: AUDIO_VOICE_PRIORITIES.HAZARD
    });

    if (created) {
      shadowWarningVoice = created;
      lastShadowModAt = simClockSeconds;
      shadowWarningStartCount += 1;
      return true;
    }
    return false;
  }

  function stopShadowWarning(fadeSeconds = 0.06) {
    shadowWarningActive = false;
    shadowPulseCountdown = 0;
    if (shadowWarningVoice) {
      shadowWarningVoice.stop(fadeSeconds);
      shadowWarningVoice = null;
    } else {
      audio?.stopSustainedVoice?.(SHADOW_WARNING_VOICE_ID, fadeSeconds);
    }
    audio?.stopByTag?.(SHADOW_PULSE_TAG, fadeSeconds);
  }

  function triggerShadowPulse(proximity) {
    if (!isAudioPlayable() || !isShadowEnabled()) {
      return false;
    }
    const p = clamp(proximity, 0, 1);
    const played = audio?.scheduleTone?.({
      frequency: 66 + p * 26,
      endFrequency: 48,
      type: 'sine',
      duration: 0.14,
      gain: 0.038 + p * 0.045,
      attackSeconds: 0.012,
      tag: SHADOW_PULSE_TAG,
      bus: AUDIO_BUSES.SFX
    });
    if (played) {
      shadowPulseCueCount += 1;
    }
    return Boolean(played);
  }

  // ---- Event Handlers ----

  function onWaterFlowStarted(payload) {
    if (!payload?.siphonId) {
      return;
    }
    startSiphonVoice(payload.siphonId, payload.flowRate);
  }

  function onWaterFlowUpdated(payload) {
    const siphonId = payload?.siphonId;
    if (!siphonId || !isAudioPlayable()) {
      return;
    }
    const entry = activeSiphons.get(siphonId);
    if (!entry || !entry.voice.isActive()) {
      return;
    }
    if (simClockSeconds - entry.lastUpdateAt < siphonUpdateThrottleSeconds) {
      return;
    }
    const { frequency, gain, rate } = computeSiphonParams(payload.flowRate);
    if (Math.abs(rate - entry.lastFlowRate) < 0.5) {
      return;
    }
    entry.lastUpdateAt = simClockSeconds;
    entry.lastFlowRate = rate;
    entry.voice.setFrequency(frequency, siphonUpdateThrottleSeconds);
    entry.voice.setGain(gain, siphonUpdateThrottleSeconds);
    siphonUpdateCount += 1;
  }

  function onWaterFlowEnded(payload) {
    if (!payload?.siphonId) {
      return;
    }
    stopSiphonVoice(payload.siphonId, 0.05);
  }

  function onSiphonEnabledChanged(payload) {
    if (!payload?.siphonId) {
      return;
    }
    if (payload.currentValue === false) {
      stopSiphonVoice(payload.siphonId, 0.05);
    }
  }

  function onSiphonRemoved(payload) {
    if (!payload?.siphonId) {
      return;
    }
    stopSiphonVoice(payload.siphonId, 0.04);
  }

  function onGateOpened() {
    if (!isAudioPlayable()) {
      return;
    }
    const tone = audio?.scheduleTone?.({
      frequency: 135,
      endFrequency: 215,
      type: 'triangle',
      duration: 0.12,
      gain: 0.08,
      attackSeconds: 0.008,
      tag: `${GATE_TAG}-open`,
      bus: AUDIO_BUSES.SFX
    });
    audio?.scheduleNoise?.({
      frequency: 680,
      q: 2.2,
      filterType: 'bandpass',
      duration: 0.09,
      gain: 0.05,
      attackSeconds: 0.006,
      delaySeconds: 0.02,
      tag: `${GATE_TAG}-open`,
      bus: AUDIO_BUSES.SFX
    });
    if (tone) {
      gateOpenCueCount += 1;
    }
  }

  function onGateClosed() {
    if (!isAudioPlayable()) {
      return;
    }
    const tone = audio?.scheduleTone?.({
      frequency: 195,
      endFrequency: 88,
      type: 'triangle',
      duration: 0.14,
      gain: 0.09,
      attackSeconds: 0.006,
      tag: `${GATE_TAG}-close`,
      bus: AUDIO_BUSES.SFX
    });
    audio?.scheduleNoise?.({
      frequency: 420,
      q: 2.6,
      filterType: 'lowpass',
      duration: 0.08,
      gain: 0.055,
      attackSeconds: 0.004,
      delaySeconds: 0.015,
      tag: `${GATE_TAG}-close`,
      bus: AUDIO_BUSES.SFX
    });
    if (tone) {
      gateCloseCueCount += 1;
    }
  }

  function onGateRejected() {
    if (!isAudioPlayable() || simClockSeconds - lastGateRejectAt < gateRejectCooldownSeconds) {
      return;
    }
    lastGateRejectAt = simClockSeconds;
    const tone = audio?.scheduleTone?.({
      frequency: 140,
      endFrequency: 96,
      type: 'triangle',
      duration: 0.09,
      gain: 0.05,
      attackSeconds: 0.004,
      tag: `${GATE_TAG}-reject`,
      bus: AUDIO_BUSES.SFX
    });
    if (tone) {
      gateRejectCueCount += 1;
    }
  }

  function onVesselSynchronized(payload) {
    const vesselId = payload?.vesselId;
    if (!vesselId) {
      return;
    }
    const prevKnown = synchronizedById.get(vesselId) ?? Boolean(payload?.previousValue);
    if (prevKnown || payload?.synchronized === false) {
      return;
    }
    synchronizedById.set(vesselId, true);

    if (!isAudioPlayable() || simClockSeconds - lastVesselSyncAt < vesselSyncCooldownSeconds) {
      return;
    }
    lastVesselSyncAt = simClockSeconds;

    const chime = audio?.scheduleTone?.({
      frequency: 440,
      endFrequency: 659.25,
      type: 'sine',
      duration: 0.22,
      gain: 0.065,
      attackSeconds: 0.012,
      tag: VESSEL_SYNC_TAG,
      bus: AUDIO_BUSES.SFX
    });
    audio?.scheduleTone?.({
      frequency: 659.25,
      endFrequency: 659.25,
      type: 'sine',
      duration: 0.18,
      gain: 0.032,
      attackSeconds: 0.014,
      delaySeconds: 0.055,
      tag: VESSEL_SYNC_TAG,
      bus: AUDIO_BUSES.SFX
    });
    if (chime) {
      vesselSyncCueCount += 1;
    }
  }

  function onVesselUnsynchronized(payload) {
    if (!payload?.vesselId) {
      return;
    }
    synchronizedById.set(payload.vesselId, false);
  }

  function onShadowActivated() {
    if (!isAudioPlayable() || !isShadowEnabled() || shadowActivatedPlayed) {
      return;
    }
    shadowActivatedPlayed = true;
    const chime = audio?.scheduleTone?.({
      frequency: 72,
      endFrequency: 112,
      type: 'sine',
      duration: 0.34,
      gain: 0.065,
      attackSeconds: 0.05,
      tag: `${SHADOW_SFX_TAG}-activate`,
      bus: AUDIO_BUSES.SFX
    });
    audio?.scheduleNoise?.({
      frequency: 340,
      q: 1.6,
      filterType: 'bandpass',
      duration: 0.28,
      gain: 0.04,
      attackSeconds: 0.04,
      tag: `${SHADOW_SFX_TAG}-activate`,
      bus: AUDIO_BUSES.AMBIENCE
    });
    if (chime) {
      shadowActivateCueCount += 1;
    }
  }

  function onShadowWarningStarted(payload) {
    if (!isShadowEnabled()) {
      return;
    }
    shadowWarningActive = true;
    shadowPulseCountdown = 0.05;
    startOrSyncShadowWarning(payload?.proximity ?? 0.1, true);
  }

  function onShadowWarningEnded() {
    shadowProximity = 0;
    stopShadowWarning(0.08);
  }

  function onShadowProximityChanged(payload) {
    if (!isShadowEnabled() || !isAudioPlayable()) {
      return;
    }
    const nextProx = clamp(payload?.proximity ?? 0, 0, 1);
    shadowProximity = nextProx;
    if (!payload?.warningActive || nextProx <= 0) {
      if (shadowWarningActive) {
        stopShadowWarning(0.08);
      }
      return;
    }
    shadowWarningActive = true;
    startOrSyncShadowWarning(nextProx, false);
  }

  function onShadowCaught() {
    stopShadowWarning(0.02);
    if (!isAudioPlayable() || !isShadowEnabled() || shadowCaughtPlayed) {
      return;
    }
    shadowCaughtPlayed = true;
    const primary = audio?.scheduleTone?.({
      frequency: 118,
      endFrequency: 46,
      type: 'triangle',
      duration: 0.34,
      gain: 0.16,
      attackSeconds: 0.008,
      tag: `${SHADOW_SFX_TAG}-caught`,
      bus: AUDIO_BUSES.SFX
    });
    audio?.scheduleTone?.({
      frequency: 168,
      endFrequency: 62,
      type: 'sine',
      duration: 0.28,
      gain: 0.09,
      attackSeconds: 0.01,
      tag: `${SHADOW_SFX_TAG}-caught`,
      bus: AUDIO_BUSES.SFX
    });
    audio?.scheduleNoise?.({
      frequency: 540,
      q: 2.0,
      filterType: 'bandpass',
      duration: 0.2,
      gain: 0.075,
      attackSeconds: 0.006,
      tag: `${SHADOW_SFX_TAG}-caught`,
      bus: AUDIO_BUSES.SFX
    });
    if (primary) {
      shadowCaughtCueCount += 1;
    }
  }

  function onShadowReset() {
    shadowActivatedPlayed = false;
    shadowCaughtPlayed = false;
    shadowProximity = 0;
    stopShadowWarning(0.03);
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
      events.on('waterFlow:started', onWaterFlowStarted),
      events.on('waterFlow:updated', onWaterFlowUpdated),
      events.on('waterFlow:stopped', onWaterFlowEnded),
      events.on('waterFlow:completed', onWaterFlowEnded),
      events.on('waterFlow:blocked', onWaterFlowEnded),
      events.on('siphon:enabledChanged', onSiphonEnabledChanged),
      events.on('siphon:removed', onSiphonRemoved),
      events.on('gate:opened', onGateOpened),
      events.on('gate:closed', onGateClosed),
      events.on('gate:rejected', onGateRejected),
      events.on('vessel:synchronized', onVesselSynchronized),
      events.on('vessel:unsynchronized', onVesselUnsynchronized),
      events.on('shadow:activated', onShadowActivated),
      events.on('shadow:warningStarted', onShadowWarningStarted),
      events.on('shadow:warningEnded', onShadowWarningEnded),
      events.on('shadow:proximityChanged', onShadowProximityChanged),
      events.on('shadow:caught', onShadowCaught),
      events.on('shadow:reset', onShadowReset)
    ];

    unbindBusListeners = () => {
      for (let i = 0; i < offs.length; i += 1) {
        offs[i]();
      }
    };
  }

  function syncVesselMapFromSystem() {
    synchronizedById.clear();
    const vessels = waterVessels?.getSnapshot?.()?.vessels ?? waterVessels?.list?.() ?? [];
    for (let i = 0; i < vessels.length; i += 1) {
      const v = vessels[i];
      if (v?.id) {
        synchronizedById.set(v.id, Boolean(v.synchronized));
      }
    }
  }

  function stopAllOwnedVoices(fadeSeconds = 0.02) {
    clearAllSiphonVoices(fadeSeconds);
    stopShadowWarning(fadeSeconds);
    audio?.stopByTag?.(GATE_TAG, fadeSeconds);
    audio?.stopByTag?.(VESSEL_SYNC_TAG, fadeSeconds);
    audio?.stopByTag?.(SHADOW_SFX_TAG, fadeSeconds);
  }

  function init(ctx) {
    lastContext = ctx ?? null;
    syncVesselMapFromSystem();
    bindEventListeners(resolveEvents(ctx));
  }

  function update(dt, ctx) {
    lastContext = ctx ?? null;
    const safeDt = typeof dt === 'number' && Number.isFinite(dt) && dt > 0 ? dt : 0;
    simClockSeconds += safeDt;

    if (!isAudioPlayable(ctx)) {
      if (activeSiphons.size > 0) {
        clearAllSiphonVoices(0.03);
      }
      if (shadowWarningVoice?.isActive?.()) {
        stopShadowWarning(0.03);
      }
      return;
    }

    // 1. Reconcile flowing siphons cleanly (handles resume after pause & removed/disabled siphons).
    if (siphons) {
      const list = siphons.getSnapshot?.()?.siphons ?? siphons.list?.() ?? [];
      const flowingIds = new Set();
      for (let i = 0; i < list.length; i += 1) {
        const s = list[i];
        if (s?.state === SIPHON_STATES.FLOWING) {
          flowingIds.add(s.id);
          if (!activeSiphons.get(s.id)?.voice?.isActive?.()) {
            startSiphonVoice(s.id, s.currentFlowRate);
          }
        }
      }
      for (const existingId of [...activeSiphons.keys()]) {
        if (!flowingIds.has(existingId)) {
          stopSiphonVoice(existingId, 0.04);
        }
      }
    }

    // 2. Reconcile shadow warning ambience & throttled proximity pulse ticks.
    if (!isShadowEnabled(ctx)) {
      if (shadowWarningActive || shadowWarningVoice?.isActive?.()) {
        stopShadowWarning(0.03);
      }
      return;
    }

    const shadowSnap =
      shadow?.getSnapshot?.() ?? ctx?.state?.getSnapshot?.()?.systems?.shadow ?? null;
    const shouldWarn = shadowSnap
      ? Boolean(shadowSnap.enabled && shadowSnap.active && !shadowSnap.caught && shadowSnap.proximity > 0)
      : shadowWarningActive;

    if (shouldWarn) {
      shadowWarningActive = true;
      const prox = shadowSnap ? shadowSnap.proximity : shadowProximity;
      startOrSyncShadowWarning(prox, false);
      shadowPulseCountdown -= safeDt;
      if (shadowPulseCountdown <= 0) {
        const interval = clamp(0.55 - prox * 0.28, 0.25, 0.65);
        shadowPulseCountdown = interval;
        triggerShadowPulse(prox);
      }
    } else if (shadowWarningActive || shadowWarningVoice?.isActive?.()) {
      stopShadowWarning(0.05);
    }
  }

  function reset(ctx) {
    lastContext = ctx ?? lastContext;
    stopAllOwnedVoices(0.02);
    syncVesselMapFromSystem();
    lastGateRejectAt = -Infinity;
    lastVesselSyncAt = -Infinity;
    lastShadowModAt = -Infinity;
    shadowActivatedPlayed = false;
    shadowCaughtPlayed = false;
    shadowProximity = 0;
  }

  function destroy() {
    destroyed = true;
    stopAllOwnedVoices(0);
    synchronizedById.clear();
    if (unbindBusListeners) {
      unbindBusListeners();
      unbindBusListeners = null;
    }
  }

  function getSnapshot() {
    return Object.freeze({
      destroyed,
      activeSiphonIds: Object.freeze([...activeSiphons.keys()]),
      activeSiphonCount: activeSiphons.size,
      siphonStartCount,
      siphonUpdateCount,
      gateOpenCueCount,
      gateCloseCueCount,
      gateRejectCueCount,
      vesselSyncCueCount,
      shadowWarningActive,
      shadowWarningVoiceActive: Boolean(shadowWarningVoice?.isActive?.()),
      shadowActivateCueCount,
      shadowWarningStartCount,
      shadowPulseCueCount,
      shadowCaughtCueCount,
      listenerBound: unbindBusListeners !== null && !destroyed,
      refs: Object.freeze({
        hasGates: Boolean(gates),
        hasSiphons: Boolean(siphons),
        hasWaterVessels: Boolean(waterVessels),
        hasShadow: Boolean(shadow)
      })
    });
  }

  return Object.freeze({
    name: 'hazardAudio',
    init,
    update,
    reset,
    destroy,
    getSnapshot
  });
}
