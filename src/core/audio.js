import { AUDIO_CONFIG } from './config.js';

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function assertFiniteNumber(value, label) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new TypeError(`${label} must be a finite number, received ${value}.`);
  }
}

function setAudioParamSafe(param, value, time) {
  if (!param) {
    return;
  }
  if (typeof param.setValueAtTime === 'function' && typeof time === 'number') {
    param.setValueAtTime(value, time);
  } else {
    param.value = value;
  }
}

function rampAudioParamSafe(param, value, endTime, exponential = false) {
  if (!param) {
    return;
  }
  if (exponential && typeof param.exponentialRampToValueAtTime === 'function') {
    param.exponentialRampToValueAtTime(Math.max(1e-4, value), endTime);
  } else if (typeof param.linearRampToValueAtTime === 'function') {
    param.linearRampToValueAtTime(value, endTime);
  } else {
    param.value = value;
  }
}

/**
 * Reusable Web Audio engine managing lazy single-instance AudioContext creation,
 * browser autoplay gesture unlock, master gain, mute, pause silencing,
 * concurrency caps, and graceful fallback when Web Audio is unavailable.
 */
export function createAudioManager({
  config = AUDIO_CONFIG,
  AudioContextClass: injectedAudioContextClass,
  events = null
} = {}) {
  const initialVolume = config?.masterVolume ?? AUDIO_CONFIG.masterVolume;
  assertFiniteNumber(initialVolume, 'Audio masterVolume');
  if (initialVolume < 0 || initialVolume > 1) {
    throw new RangeError('Audio masterVolume must be within [0, 1].');
  }

  const maxConcurrentVoices = Math.max(
    1,
    Math.floor(config?.maxConcurrentVoices ?? AUDIO_CONFIG.maxConcurrentVoices)
  );
  const enabledDefault = config?.enabled ?? AUDIO_CONFIG.enabled;

  let enabled = Boolean(enabledDefault);
  let masterVolume = clamp(initialVolume, 0, 1);
  let muted = Boolean(config?.muted ?? AUDIO_CONFIG.muted);
  let paused = false;
  let audioContext = null;
  let masterGain = null;
  let compressor = null;
  let noiseBuffer = null;
  let unlocked = false;
  let initFailed = false;
  let destroyed = false;
  let lastState = null;

  const activeVoices = new Set();

  function resolveAudioContextClass() {
    if (injectedAudioContextClass !== undefined) {
      return typeof injectedAudioContextClass === 'function' ? injectedAudioContextClass : null;
    }
    const ctor = globalThis.AudioContext ?? globalThis.webkitAudioContext ?? null;
    return typeof ctor === 'function' ? ctor : null;
  }

  function isAvailable() {
    return !destroyed && !initFailed && resolveAudioContextClass() !== null;
  }

  function isPlayableState() {
    return (
      !destroyed &&
      enabled &&
      !muted &&
      !paused &&
      audioContext !== null &&
      unlocked &&
      audioContext.state !== 'suspended' &&
      audioContext.state !== 'closed'
    );
  }

  function applyMasterGain() {
    if (!masterGain || !audioContext) {
      return;
    }
    const targetGain = !enabled || muted || paused ? 0 : masterVolume;
    setAudioParamSafe(masterGain.gain, targetGain, audioContext.currentTime ?? 0);
  }

  function getSnapshot() {
    const available = isAvailable();
    const effectiveVolume = enabled && !muted && !paused ? masterVolume : 0;
    return Object.freeze({
      enabled,
      available,
      initialized: audioContext !== null,
      unlocked,
      muted,
      paused,
      masterVolume,
      effectiveVolume,
      contextState: audioContext?.state ?? 'uninitialized',
      activeVoiceCount: activeVoices.size
    });
  }

  function syncState(stateOverride = lastState) {
    if (stateOverride) {
      lastState = stateOverride;
      stateOverride.setSystemSlice?.('audio', getSnapshot());
    }
  }

  function ensureDestinationNode() {
    if (!audioContext || masterGain) {
      return Boolean(masterGain);
    }
    try {
      masterGain = audioContext.createGain();
      if (typeof audioContext.createDynamicsCompressor === 'function') {
        compressor = audioContext.createDynamicsCompressor();
        compressor.connect(masterGain);
      }
      masterGain.connect(audioContext.destination);
      applyMasterGain();
      return true;
    } catch {
      initFailed = true;
      return false;
    }
  }

  function getOutputNode() {
    return compressor ?? masterGain;
  }

  function unlock(stateOverride = lastState) {
    if (destroyed || initFailed) {
      return false;
    }
    if (stateOverride) {
      lastState = stateOverride;
    }

    const Ctor = resolveAudioContextClass();
    if (!Ctor) {
      syncState();
      return false;
    }

    if (!audioContext) {
      try {
        audioContext = new Ctor();
      } catch {
        initFailed = true;
        audioContext = null;
        syncState();
        return false;
      }
      if (!ensureDestinationNode()) {
        syncState();
        return false;
      }
    }

    if (audioContext.state === 'suspended' && typeof audioContext.resume === 'function') {
      try {
        const res = audioContext.resume();
        if (res && typeof res.then === 'function') {
          res
            .then(() => {
              unlocked = audioContext !== null && audioContext.state !== 'suspended';
              applyMasterGain();
              syncState();
            })
            .catch(() => {
              unlocked = audioContext !== null && audioContext.state !== 'suspended';
              syncState();
            });
        }
      } catch {
        unlocked = false;
        syncState();
        return false;
      }
    }

    unlocked = audioContext.state !== 'suspended' && audioContext.state !== 'closed';
    applyMasterGain();
    syncState();
    return unlocked;
  }

  function registerVoice(tag, sourceNode, voiceGainNode) {
    if (activeVoices.size >= maxConcurrentVoices) {
      const oldest = activeVoices.values().next().value;
      if (oldest) {
        oldest.stop(0.01);
      }
    }

    let cleaned = false;
    const cleanup = () => {
      if (cleaned) {
        return;
      }
      cleaned = true;
      activeVoices.delete(voice);
      try {
        sourceNode.disconnect?.();
      } catch {
        // Ignore already-disconnected nodes.
      }
      try {
        voiceGainNode.disconnect?.();
      } catch {
        // Ignore already-disconnected nodes.
      }
    };

    const voice = {
      tag: tag ?? 'sfx',
      stop(fadeSeconds = 0.03) {
        if (cleaned || !audioContext) {
          cleanup();
          return;
        }
        const now = audioContext.currentTime ?? 0;
        const stopAt = now + Math.max(0, fadeSeconds);
        try {
          if (fadeSeconds > 0 && voiceGainNode?.gain) {
            const currentVal = voiceGainNode.gain.value ?? 0.1;
            setAudioParamSafe(voiceGainNode.gain, Math.max(1e-4, currentVal), now);
            rampAudioParamSafe(voiceGainNode.gain, 1e-4, stopAt, true);
          }
          sourceNode.stop?.(stopAt);
        } catch {
          // Ignore invalid state stops.
        }
        cleanup();
      }
    };

    if (sourceNode) {
      sourceNode.onended = cleanup;
    }
    activeVoices.add(voice);
    return voice;
  }

  function scheduleTone({
    frequency = 110,
    endFrequency = null,
    type = 'sine',
    duration = 0.2,
    gain = 0.12,
    attackSeconds = 0.015,
    delaySeconds = 0,
    tag = 'sfx'
  } = {}) {
    if (!isPlayableState() || !getOutputNode()) {
      return false;
    }
    if (typeof audioContext.createOscillator !== 'function') {
      return false;
    }

    const now = (audioContext.currentTime ?? 0) + Math.max(0, delaySeconds);
    const totalDur = Math.max(0.02, duration);
    const attack = Math.min(totalDur * 0.45, Math.max(0.004, attackSeconds));
    const peakGain = clamp(gain, 0, 1);

    try {
      const osc = audioContext.createOscillator();
      const env = audioContext.createGain();
      osc.type = type;
      setAudioParamSafe(osc.frequency, frequency, now);
      if (typeof endFrequency === 'number' && Number.isFinite(endFrequency)) {
        rampAudioParamSafe(osc.frequency, endFrequency, now + totalDur, endFrequency > 0);
      }

      setAudioParamSafe(env.gain, 1e-4, now);
      rampAudioParamSafe(env.gain, Math.max(1e-4, peakGain), now + attack, false);
      rampAudioParamSafe(env.gain, 1e-4, now + totalDur, true);

      osc.connect(env);
      env.connect(getOutputNode());

      registerVoice(tag, osc, env);
      osc.start?.(now);
      osc.stop?.(now + totalDur + 0.015);
      return true;
    } catch {
      return false;
    }
  }

  function getOrCreateNoiseBuffer() {
    if (noiseBuffer) {
      return noiseBuffer;
    }
    if (!audioContext || typeof audioContext.createBuffer !== 'function') {
      return null;
    }
    const sampleRate = audioContext.sampleRate || 44100;
    const length = Math.max(128, Math.floor(sampleRate * 0.25));
    const buffer = audioContext.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData?.(0);
    if (data) {
      let seed = 0x5a17c3d1;
      for (let i = 0; i < data.length; i += 1) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        data[i] = (seed / 4294967296) * 2 - 1;
      }
    }
    noiseBuffer = buffer;
    return noiseBuffer;
  }

  function scheduleNoise({
    frequency = 800,
    q = 2.5,
    filterType = 'bandpass',
    duration = 0.14,
    gain = 0.1,
    attackSeconds = 0.008,
    delaySeconds = 0,
    tag = 'sfx'
  } = {}) {
    if (!isPlayableState() || !getOutputNode()) {
      return false;
    }
    if (typeof audioContext.createBufferSource !== 'function') {
      return false;
    }

    const buffer = getOrCreateNoiseBuffer();
    if (!buffer) {
      return false;
    }

    const now = (audioContext.currentTime ?? 0) + Math.max(0, delaySeconds);
    const totalDur = Math.max(0.02, duration);
    const attack = Math.min(totalDur * 0.4, Math.max(0.003, attackSeconds));
    const peakGain = clamp(gain, 0, 1);

    try {
      const src = audioContext.createBufferSource();
      src.buffer = buffer;

      const env = audioContext.createGain();
      setAudioParamSafe(env.gain, 1e-4, now);
      rampAudioParamSafe(env.gain, Math.max(1e-4, peakGain), now + attack, false);
      rampAudioParamSafe(env.gain, 1e-4, now + totalDur, true);

      if (typeof audioContext.createBiquadFilter === 'function') {
        const filter = audioContext.createBiquadFilter();
        filter.type = filterType;
        setAudioParamSafe(filter.frequency, frequency, now);
        if (filter.Q) {
          setAudioParamSafe(filter.Q, q, now);
        }
        src.connect(filter);
        filter.connect(env);
      } else {
        src.connect(env);
      }

      env.connect(getOutputNode());
      registerVoice(tag, src, env);
      src.start?.(now);
      src.stop?.(now + totalDur + 0.015);
      return true;
    } catch {
      return false;
    }
  }

  function stopByTag(tagPrefix, fadeSeconds = 0.03) {
    const matches = [];
    for (const voice of activeVoices) {
      if (!tagPrefix || voice.tag === tagPrefix || voice.tag.startsWith(`${tagPrefix}-`)) {
        matches.push(voice);
      }
    }
    for (let i = 0; i < matches.length; i += 1) {
      matches[i].stop(fadeSeconds);
    }
    return matches.length;
  }

  function stopAll(fadeSeconds = 0.02) {
    return stopByTag(null, fadeSeconds);
  }

  function setMasterVolume(nextVolume) {
    assertFiniteNumber(nextVolume, 'Audio masterVolume');
    masterVolume = clamp(nextVolume, 0, 1);
    applyMasterGain();
    syncState();
    events?.emit('audio:volumeChanged', {
      masterVolume,
      muted,
      effectiveVolume: enabled && !muted && !paused ? masterVolume : 0
    });
    return masterVolume;
  }

  function setMuted(nextMuted) {
    const resolved = Boolean(nextMuted);
    if (resolved === muted) {
      return false;
    }
    muted = resolved;
    if (muted) {
      stopAll(0.02);
    }
    applyMasterGain();
    syncState();
    events?.emit('audio:muteChanged', {
      muted,
      masterVolume
    });
    return true;
  }

  function toggleMuted() {
    setMuted(!muted);
    return muted;
  }

  function setPaused(nextPaused) {
    const resolved = Boolean(nextPaused);
    if (resolved === paused) {
      return false;
    }
    paused = resolved;
    if (paused) {
      stopAll(0.02);
    }
    applyMasterGain();
    syncState();
    return true;
  }

  function setEnabled(nextEnabled) {
    const resolved = Boolean(nextEnabled);
    if (resolved === enabled) {
      return false;
    }
    enabled = resolved;
    if (!enabled) {
      stopAll(0.02);
    }
    applyMasterGain();
    syncState();
    return true;
  }

  function reset(stateOverride = lastState) {
    stopAll(0.02);
    paused = false;
    applyMasterGain();
    syncState(stateOverride);
  }

  function destroy() {
    destroyed = true;
    stopAll(0);
    activeVoices.clear();
    if (audioContext && typeof audioContext.close === 'function' && audioContext.state !== 'closed') {
      try {
        const res = audioContext.close();
        if (res && typeof res.catch === 'function') {
          res.catch(() => {});
        }
      } catch {
        // Ignore mock close errors.
      }
    }
    audioContext = null;
    masterGain = null;
    compressor = null;
    noiseBuffer = null;
    unlocked = false;
    syncState();
  }

  return Object.freeze({
    unlock,
    scheduleTone,
    scheduleNoise,
    stopByTag,
    stopAll,
    getMasterVolume: () => masterVolume,
    setMasterVolume,
    isMuted: () => muted,
    setMuted,
    toggleMuted,
    isPaused: () => paused,
    setPaused,
    isEnabled: () => enabled,
    setEnabled,
    isAvailable,
    isUnlocked: () => unlocked,
    getContext: () => audioContext,
    syncState,
    reset,
    destroy,
    getSnapshot
  });
}

/**
 * Registers user-gesture unlock listeners (`keydown`, `pointerdown`) for Web Audio
 * autoplay compliance without creating an AudioContext ahead of interaction.
 */
export function bindBrowserAudioUnlock({
  targetWindow = globalThis.window,
  canvas = null,
  audio,
  getState = null
} = {}) {
  if (!targetWindow || !audio) {
    return () => {};
  }

  let unbound = false;
  const unbind = () => {
    if (unbound) {
      return;
    }
    unbound = true;
    targetWindow.removeEventListener?.('keydown', onUserGesture);
    targetWindow.removeEventListener?.('pointerdown', onUserGesture);
    canvas?.removeEventListener?.('pointerdown', onUserGesture);
  };

  function onUserGesture() {
    const unlocked = audio.unlock(typeof getState === 'function' ? getState() : undefined);
    if (unlocked || !audio.isAvailable()) {
      unbind();
    }
  }

  targetWindow.addEventListener?.('keydown', onUserGesture);
  targetWindow.addEventListener?.('pointerdown', onUserGesture);
  canvas?.addEventListener?.('pointerdown', onUserGesture);

  return unbind;
}
