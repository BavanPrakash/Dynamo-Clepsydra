import {
  AUDIO_BUSES,
  AUDIO_VOICE_PRIORITIES,
  CHAMBER_AMBIENT_PROFILES
} from '../core/config.js';
import { GAME_MODES } from '../core/state.js';

export const AMBIENT_DRONE_VOICE_ID = 'ambient-chamber-drone';
export const AMBIENT_TEXTURE_VOICE_ID = 'ambient-chamber-texture';
export const AMBIENT_TAG = 'ambient-chamber';

const DEFAULT_LEAD_IN_SECONDS = 0.08;
const DEFAULT_MODULATION_INTERVAL = 0.45;
const DEFAULT_RETRY_COOLDOWN = 0.35;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function sanitizeProfile(rawProfile, fallbackProfile = CHAMBER_AMBIENT_PROFILES.default) {
  const src = rawProfile && typeof rawProfile === 'object' ? rawProfile : {};
  const fallback = fallbackProfile ?? CHAMBER_AMBIENT_PROFILES.default;

  const baseFrequency =
    typeof src.baseFrequency === 'number' && Number.isFinite(src.baseFrequency) && src.baseFrequency > 0
      ? src.baseFrequency
      : fallback.baseFrequency;
  const baseGain =
    typeof src.baseGain === 'number' && Number.isFinite(src.baseGain)
      ? clamp(src.baseGain, 0, 0.25)
      : fallback.baseGain;
  const modDepthHz =
    typeof src.modDepthHz === 'number' && Number.isFinite(src.modDepthHz) && src.modDepthHz >= 0
      ? src.modDepthHz
      : fallback.modDepthHz;
  const modPeriodSeconds =
    typeof src.modPeriodSeconds === 'number' &&
    Number.isFinite(src.modPeriodSeconds) &&
    src.modPeriodSeconds > 0
      ? src.modPeriodSeconds
      : fallback.modPeriodSeconds;
  const textureFrequency =
    typeof src.textureFrequency === 'number' &&
    Number.isFinite(src.textureFrequency) &&
    src.textureFrequency > 0
      ? src.textureFrequency
      : fallback.textureFrequency;
  const textureQ =
    typeof src.textureQ === 'number' && Number.isFinite(src.textureQ) && src.textureQ > 0
      ? clamp(src.textureQ, 0.1, 20)
      : fallback.textureQ;
  const textureGain =
    typeof src.textureGain === 'number' && Number.isFinite(src.textureGain)
      ? clamp(src.textureGain, 0, 0.2)
      : fallback.textureGain;
  const textureModDepthHz =
    typeof src.textureModDepthHz === 'number' &&
    Number.isFinite(src.textureModDepthHz) &&
    src.textureModDepthHz >= 0
      ? src.textureModDepthHz
      : fallback.textureModDepthHz;

  return Object.freeze({
    id: typeof src.id === 'string' && src.id.trim().length > 0 ? src.id.trim() : fallback.id,
    levelNumber: Number.isInteger(src.levelNumber) ? src.levelNumber : fallback.levelNumber,
    levelId: typeof src.levelId === 'string' ? src.levelId : fallback.levelId,
    baseFrequency,
    waveType: typeof src.waveType === 'string' ? src.waveType : fallback.waveType,
    baseGain,
    modDepthHz,
    modPeriodSeconds,
    textureFrequency,
    textureQ,
    textureFilterType:
      typeof src.textureFilterType === 'string' ? src.textureFilterType : fallback.textureFilterType,
    textureGain,
    textureModDepthHz
  });
}

/**
 * Resolves the ambient sound profile declaratively from level metadata, chamber slice,
 * or campaign level number without hardcoding level logic in the Web Audio engine.
 */
export function resolveChamberAmbientProfile({
  chamber = null,
  levelNumber = null,
  audioProfile = null,
  ambientProfiles = CHAMBER_AMBIENT_PROFILES
} = {}) {
  const byId = ambientProfiles?.byLevelId ?? CHAMBER_AMBIENT_PROFILES.byLevelId;
  const byNumber = ambientProfiles?.byLevelNumber ?? CHAMBER_AMBIENT_PROFILES.byLevelNumber;
  const fallback = ambientProfiles?.default ?? CHAMBER_AMBIENT_PROFILES.default;

  const explicitProfile = audioProfile ?? chamber?.audioProfile ?? null;
  if (typeof explicitProfile === 'string' && byId?.[explicitProfile]) {
    return sanitizeProfile(byId[explicitProfile], fallback);
  }

  const chamberId = chamber?.id ?? null;
  const resolvedNumber = chamber?.number ?? levelNumber ?? null;
  const baseMatch =
    (typeof chamberId === 'string' && byId?.[chamberId]) ||
    (Number.isInteger(resolvedNumber) && byNumber?.[resolvedNumber]) ||
    fallback;

  if (explicitProfile && typeof explicitProfile === 'object') {
    return sanitizeProfile(explicitProfile, baseMatch);
  }
  return sanitizeProfile(baseMatch, fallback);
}

/**
 * Manages low-priority procedural chamber ambience using two reused sustained voices
 * on the ambience bus (`ambient-chamber-drone` and `ambient-chamber-texture`).
 */
export function createAmbientAudioController({
  audio = null,
  audioLifecycle = null,
  progression = null,
  config = {},
  ambientProfiles = CHAMBER_AMBIENT_PROFILES
} = {}) {
  const leadInSeconds =
    typeof config.leadInSeconds === 'number' && Number.isFinite(config.leadInSeconds) && config.leadInSeconds >= 0
      ? config.leadInSeconds
      : DEFAULT_LEAD_IN_SECONDS;
  const modulationIntervalSeconds =
    typeof config.modulationIntervalSeconds === 'number' &&
    Number.isFinite(config.modulationIntervalSeconds) &&
    config.modulationIntervalSeconds > 0
      ? config.modulationIntervalSeconds
      : DEFAULT_MODULATION_INTERVAL;
  const retryCooldownSeconds =
    typeof config.retryCooldownSeconds === 'number' &&
    Number.isFinite(config.retryCooldownSeconds) &&
    config.retryCooldownSeconds > 0
      ? config.retryCooldownSeconds
      : DEFAULT_RETRY_COOLDOWN;

  let destroyed = false;
  let lastContext = null;
  let unbindLifecycleObserver = null;

  let droneVoice = null;
  let textureVoice = null;
  let activeProfile = null;
  let leadInRemaining = leadInSeconds;
  let modulationElapsed = 0;
  let retryCooldown = 0;
  let phaseSeconds = 0;

  let startCount = 0;
  let profileChangeCount = 0;
  let modulationCount = 0;
  let skippedByBudgetCount = 0;

  function resolveSnapshot(ctxOverride = lastContext) {
    return (ctxOverride?.state ?? lastContext?.state)?.getSnapshot?.() ?? null;
  }

  function isAudioPlayable(ctxOverride = lastContext) {
    if (destroyed || !audio || !audio.isEnabled?.() || audio.isMuted?.() || audio.isPaused?.()) {
      return false;
    }
    if (!audio.isUnlocked?.()) {
      return false;
    }
    const ctxState = audio.getContext?.()?.state;
    if (ctxState === 'suspended' || ctxState === 'closed') {
      return false;
    }
    const mode = (ctxOverride?.state ?? lastContext?.state)?.getMode?.();
    if (mode && mode !== GAME_MODES.RUNNING) {
      return false;
    }
    return true;
  }

  function stopOwnedVoices(fadeSeconds = 0.05) {
    if (droneVoice) {
      droneVoice.stop(fadeSeconds);
      droneVoice = null;
    } else {
      audio?.stopSustainedVoice?.(AMBIENT_DRONE_VOICE_ID, fadeSeconds);
    }
    if (textureVoice) {
      textureVoice.stop(fadeSeconds);
      textureVoice = null;
    } else {
      audio?.stopSustainedVoice?.(AMBIENT_TEXTURE_VOICE_ID, fadeSeconds);
    }
    audio?.stopByTag?.(AMBIENT_TAG, fadeSeconds);
  }

  function resolveActiveProfile(ctxOverride = lastContext) {
    const snap = resolveSnapshot(ctxOverride);
    const chamber = snap?.systems?.chamber ?? null;
    const progSnap = progression?.getSnapshot?.() ?? snap?.progression ?? null;
    const levelNumber = chamber?.number ?? progSnap?.currentLevel ?? null;
    return resolveChamberAmbientProfile({
      chamber,
      levelNumber,
      ambientProfiles
    });
  }

  function startAmbientProfile(profile) {
    const drone = audio?.startSustainedVoice?.({
      id: AMBIENT_DRONE_VOICE_ID,
      tag: AMBIENT_TAG,
      bus: AUDIO_BUSES.AMBIENCE,
      sourceType: 'oscillator',
      type: profile.waveType,
      frequency: profile.baseFrequency,
      gain: profile.baseGain,
      attackSeconds: 0.14,
      loop: true,
      replace: false,
      priority: AUDIO_VOICE_PRIORITIES.AMBIENT_DRONE
    });

    const texture = audio?.startSustainedVoice?.({
      id: AMBIENT_TEXTURE_VOICE_ID,
      tag: AMBIENT_TAG,
      bus: AUDIO_BUSES.AMBIENCE,
      sourceType: 'noise',
      filterType: profile.textureFilterType,
      q: profile.textureQ,
      frequency: profile.textureFrequency,
      gain: profile.textureGain,
      attackSeconds: 0.16,
      loop: true,
      replace: false,
      priority: AUDIO_VOICE_PRIORITIES.AMBIENT_TEXTURE
    });

    if (!drone && !texture) {
      skippedByBudgetCount += 1;
      retryCooldown = retryCooldownSeconds;
      return false;
    }

    droneVoice = drone ?? null;
    textureVoice = texture ?? null;
    activeProfile = profile;
    modulationElapsed = 0;
    retryCooldown = 0;
    startCount += 1;
    return true;
  }

  function modulateActiveVoices(profile) {
    const twoPi = Math.PI * 2;
    const angle = (phaseSeconds / profile.modPeriodSeconds) * twoPi;
    const breathe = 1 + 0.08 * Math.sin(angle * 0.5);

    let updated = false;
    if (droneVoice?.isActive?.()) {
      const nextDroneFreq = Math.max(20, profile.baseFrequency + Math.sin(angle) * profile.modDepthHz);
      const nextDroneGain = clamp(profile.baseGain * breathe, 0.002, 0.2);
      droneVoice.setFrequency(nextDroneFreq, modulationIntervalSeconds);
      droneVoice.setGain(nextDroneGain, modulationIntervalSeconds);
      updated = true;
    }
    if (textureVoice?.isActive?.()) {
      const nextTexFreq = Math.max(
        40,
        profile.textureFrequency + Math.cos(angle * 0.7) * profile.textureModDepthHz
      );
      const nextTexGain = clamp(profile.textureGain * (2 - breathe), 0.002, 0.16);
      textureVoice.setFrequency(nextTexFreq, modulationIntervalSeconds);
      textureVoice.setGain(nextTexGain, modulationIntervalSeconds);
      updated = true;
    }
    if (updated) {
      modulationCount += 1;
    }
  }

  function handleLifecycleEvent(eventName) {
    if (destroyed) {
      return;
    }
    if (
      eventName === 'game:paused' ||
      eventName === 'game:menuEntered' ||
      eventName === 'game:restarted' ||
      eventName === 'game:stopped' ||
      eventName === 'level:loaded'
    ) {
      stopOwnedVoices(0.03);
      leadInRemaining = leadInSeconds;
      modulationElapsed = 0;
      retryCooldown = 0;
      if (eventName === 'level:loaded' || eventName === 'game:menuEntered') {
        activeProfile = null;
      }
    }
  }

  function bindLifecycle() {
    if (unbindLifecycleObserver) {
      unbindLifecycleObserver();
      unbindLifecycleObserver = null;
    }
    if (audioLifecycle && typeof audioLifecycle.addObserver === 'function') {
      unbindLifecycleObserver = audioLifecycle.addObserver(handleLifecycleEvent);
    }
  }

  function init(ctx) {
    lastContext = ctx ?? null;
    leadInRemaining = leadInSeconds;
    bindLifecycle();
  }

  function update(dt, ctx) {
    lastContext = ctx ?? null;
    const safeDt = typeof dt === 'number' && Number.isFinite(dt) && dt > 0 ? dt : 0;

    if (!isAudioPlayable(ctx)) {
      if (droneVoice?.isActive?.() || textureVoice?.isActive?.()) {
        stopOwnedVoices(0.03);
      }
      leadInRemaining = leadInSeconds;
      return;
    }

    if (leadInRemaining > 0) {
      leadInRemaining = Math.max(0, leadInRemaining - safeDt);
      if (leadInRemaining > 0) {
        return;
      }
    }

    phaseSeconds += safeDt;

    const targetProfile = resolveActiveProfile(ctx);
    const hasDrone = Boolean(droneVoice?.isActive?.() || audio?.hasSustainedVoice?.(AMBIENT_DRONE_VOICE_ID));
    const hasTexture = Boolean(
      textureVoice?.isActive?.() || audio?.hasSustainedVoice?.(AMBIENT_TEXTURE_VOICE_ID)
    );
    const profileMismatch = activeProfile !== null && activeProfile.id !== targetProfile.id;

    if (profileMismatch) {
      stopOwnedVoices(0.05);
      activeProfile = null;
      profileChangeCount += 1;
    }

    if (profileMismatch || (!hasDrone && !hasTexture)) {
      if (retryCooldown > 0) {
        retryCooldown = Math.max(0, retryCooldown - safeDt);
        return;
      }
      if (!activeProfile) {
        activeProfile = targetProfile;
      }
      startAmbientProfile(targetProfile);
      return;
    }

    if (hasDrone && !droneVoice?.isActive?.()) {
      droneVoice = audio?.getSustainedVoice?.(AMBIENT_DRONE_VOICE_ID) ?? null;
    }
    if (hasTexture && !textureVoice?.isActive?.()) {
      textureVoice = audio?.getSustainedVoice?.(AMBIENT_TEXTURE_VOICE_ID) ?? null;
    }

    modulationElapsed += safeDt;
    if (modulationElapsed >= modulationIntervalSeconds) {
      modulationElapsed %= modulationIntervalSeconds;
      modulateActiveVoices(targetProfile);
    }
  }

  function reset(ctx) {
    lastContext = ctx ?? lastContext;
    stopOwnedVoices(0.02);
    activeProfile = null;
    leadInRemaining = leadInSeconds;
    modulationElapsed = 0;
    retryCooldown = 0;
  }

  function destroy() {
    destroyed = true;
    stopOwnedVoices(0);
    activeProfile = null;
    if (unbindLifecycleObserver) {
      unbindLifecycleObserver();
      unbindLifecycleObserver = null;
    }
  }

  function getSnapshot() {
    return Object.freeze({
      destroyed,
      activeProfileId: activeProfile?.id ?? null,
      activeLevelNumber: activeProfile?.levelNumber ?? null,
      droneVoiceActive: Boolean(droneVoice?.isActive?.()),
      textureVoiceActive: Boolean(textureVoice?.isActive?.()),
      startCount,
      profileChangeCount,
      modulationCount,
      skippedByBudgetCount,
      lifecycleObserved: unbindLifecycleObserver !== null && !destroyed
    });
  }

  return Object.freeze({
    name: 'ambientAudio',
    init,
    update,
    reset,
    destroy,
    getSnapshot
  });
}
