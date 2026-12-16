import { AUDIO_BUSES, AUDIO_CONFIG, AUDIO_VOICE_PRIORITIES } from './config.js';

const VALID_BUSES = new Set([AUDIO_BUSES.SFX, AUDIO_BUSES.AMBIENCE]);
const VALID_SUSTAINED_SOURCES = new Set(['oscillator', 'noise']);

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function assertFiniteNumber(value, label) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new TypeError(`${label} must be a finite number, received ${value}.`);
  }
}

function assertValidBus(bus) {
  if (typeof bus !== 'string' || !VALID_BUSES.has(bus)) {
    throw new RangeError(
      `Invalid audio bus "${bus}". Expected "${AUDIO_BUSES.SFX}" or "${AUDIO_BUSES.AMBIENCE}".`
    );
  }
  return bus;
}

function assertPositiveFrequency(frequency, label = 'Audio frequency') {
  assertFiniteNumber(frequency, label);
  if (frequency <= 0) {
    throw new RangeError(`${label} must be > 0, received ${frequency}.`);
  }
  return frequency;
}

function setAudioParamSafe(param, value, time) {
  if (!param || typeof value !== 'number' || !Number.isFinite(value)) {
    return;
  }
  if (typeof param.setValueAtTime === 'function' && typeof time === 'number' && Number.isFinite(time)) {
    param.setValueAtTime(value, time);
  } else {
    param.value = value;
  }
}

function rampAudioParamSafe(param, value, endTime, exponential = false) {
  if (!param || typeof value !== 'number' || !Number.isFinite(value)) {
    return;
  }
  const safeEndTime = typeof endTime === 'number' && Number.isFinite(endTime) ? Math.max(0, endTime) : null;
  if (
    exponential &&
    typeof param.exponentialRampToValueAtTime === 'function' &&
    safeEndTime !== null
  ) {
    param.exponentialRampToValueAtTime(Math.max(1e-4, value), safeEndTime);
  } else if (
    typeof param.linearRampToValueAtTime === 'function' &&
    safeEndTime !== null
  ) {
    param.linearRampToValueAtTime(value, safeEndTime);
  } else {
    param.value = value;
  }
}

function transitionAudioParamSafe(param, targetValue, now, rampSeconds = 0.02) {
  if (!param || typeof targetValue !== 'number' || !Number.isFinite(targetValue)) {
    return;
  }
  const safeNow = typeof now === 'number' && Number.isFinite(now) ? Math.max(0, now) : 0;
  try {
    param.cancelScheduledValues?.(safeNow);
  } catch {
    // Ignore mocks or nodes rejecting cancelScheduledValues.
  }
  if (
    typeof rampSeconds === 'number' &&
    Number.isFinite(rampSeconds) &&
    rampSeconds > 0 &&
    typeof param.linearRampToValueAtTime === 'function'
  ) {
    const startValue =
      typeof param.value === 'number' && Number.isFinite(param.value)
        ? clamp(param.value, 0, 1)
        : targetValue;
    setAudioParamSafe(param, startValue, safeNow);
    rampAudioParamSafe(param, targetValue, safeNow + rampSeconds, false);
  } else {
    setAudioParamSafe(param, targetValue, safeNow);
  }
}

/**
 * Reusable Web Audio engine managing lazy single-instance AudioContext creation,
 * browser autoplay gesture unlock, master/SFX/ambience buses, sustained voices,
 * mute, pause silencing, concurrency caps, and graceful fallback when Web Audio is unavailable.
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

  const initialSfxVolume = config?.sfxVolume ?? AUDIO_CONFIG.sfxVolume;
  assertFiniteNumber(initialSfxVolume, 'Audio sfxVolume');
  if (initialSfxVolume < 0 || initialSfxVolume > 1) {
    throw new RangeError('Audio sfxVolume must be within [0, 1].');
  }

  const initialAmbienceVolume = config?.ambienceVolume ?? AUDIO_CONFIG.ambienceVolume;
  assertFiniteNumber(initialAmbienceVolume, 'Audio ambienceVolume');
  if (initialAmbienceVolume < 0 || initialAmbienceVolume > 1) {
    throw new RangeError('Audio ambienceVolume must be within [0, 1].');
  }

  const initialUiVolume = config?.uiVolume ?? AUDIO_CONFIG.uiVolume ?? 0.78;
  assertFiniteNumber(initialUiVolume, 'Audio uiVolume');
  if (initialUiVolume < 0 || initialUiVolume > 1) {
    throw new RangeError('Audio uiVolume must be within [0, 1].');
  }

  const maxConcurrentVoices = Math.max(
    1,
    Math.floor(config?.maxConcurrentVoices ?? AUDIO_CONFIG.maxConcurrentVoices)
  );
  const maxSustainedVoices = Math.max(
    1,
    Math.floor(config?.maxSustainedVoices ?? AUDIO_CONFIG.maxSustainedVoices)
  );
  const enabledDefault = config?.enabled ?? AUDIO_CONFIG.enabled;

  let enabled = Boolean(enabledDefault);
  let masterVolume = clamp(initialVolume, 0, 1);
  let sfxVolume = clamp(initialSfxVolume, 0, 1);
  let ambienceVolume = clamp(initialAmbienceVolume, 0, 1);
  let uiVolume = clamp(initialUiVolume, 0, 1);
  let muted = Boolean(config?.muted ?? AUDIO_CONFIG.muted);
  let paused = false;
  let audioContext = null;
  let masterGain = null;
  let sfxGain = null;
  let ambienceGain = null;
  let uiMasterGain = null;
  let compressor = null;
  let noiseBuffer = null;
  let unlocked = false;
  let initFailed = false;
  let destroyed = false;
  let lastState = null;
  let nextSustainedSeq = 0;

  const activeVoices = new Set();
  const sustainedVoices = new Set();
  const sustainedVoicesById = new Map();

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

  function isUiPlayableState() {
    return (
      !destroyed &&
      enabled &&
      !muted &&
      audioContext !== null &&
      unlocked &&
      audioContext.state !== 'suspended' &&
      audioContext.state !== 'closed'
    );
  }

  function applyMasterGain(rampSeconds = 0.02) {
    if (!audioContext) {
      return;
    }
    const now = audioContext.currentTime ?? 0;
    if (masterGain) {
      const targetGain = !enabled || muted || paused ? 0 : masterVolume;
      const safeRamp = targetGain === 0 ? Math.min(rampSeconds, 0.015) : rampSeconds;
      transitionAudioParamSafe(masterGain.gain, targetGain, now, safeRamp);
    }
    if (uiMasterGain) {
      const targetUiGain = !enabled || muted ? 0 : masterVolume * uiVolume;
      const safeUiRamp = targetUiGain === 0 ? Math.min(rampSeconds, 0.015) : rampSeconds;
      transitionAudioParamSafe(uiMasterGain.gain, targetUiGain, now, safeUiRamp);
    }
  }

  function applyBusGain(bus, rampSeconds = 0.02) {
    if (!audioContext) {
      return;
    }
    const now = audioContext.currentTime ?? 0;
    if (bus === AUDIO_BUSES.SFX && sfxGain) {
      transitionAudioParamSafe(sfxGain.gain, sfxVolume, now, rampSeconds);
    } else if (bus === AUDIO_BUSES.AMBIENCE && ambienceGain) {
      transitionAudioParamSafe(ambienceGain.gain, ambienceVolume, now, rampSeconds);
    }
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
      sfxVolume,
      ambienceVolume,
      uiVolume,
      effectiveVolume,
      contextState: audioContext?.state ?? 'uninitialized',
      activeVoiceCount: activeVoices.size,
      sustainedVoiceCount: sustainedVoices.size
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
      // Master gain stays gains[0] for Web Audio bus hierarchy & test inspection compatibility.
      masterGain = audioContext.createGain();
      if (typeof audioContext.createDynamicsCompressor === 'function') {
        compressor = audioContext.createDynamicsCompressor();
        compressor.connect(masterGain);
      }
      const mixDestination = compressor ?? masterGain;
      sfxGain = audioContext.createGain();
      ambienceGain = audioContext.createGain();
      sfxGain.connect(mixDestination);
      ambienceGain.connect(mixDestination);
      masterGain.connect(audioContext.destination);
      applyMasterGain(0);
      applyBusGain(AUDIO_BUSES.SFX, 0);
      applyBusGain(AUDIO_BUSES.AMBIENCE, 0);
      return true;
    } catch {
      initFailed = true;
      return false;
    }
  }

  function getOutputNode(bus = AUDIO_BUSES.SFX) {
    const resolvedBus = assertValidBus(bus);
    if (resolvedBus === AUDIO_BUSES.AMBIENCE) {
      return ambienceGain ?? compressor ?? masterGain;
    }
    return sfxGain ?? compressor ?? masterGain;
  }

  function getUiOutputNode(bus = AUDIO_BUSES.SFX) {
    assertValidBus(bus);
    if (!audioContext) {
      return null;
    }
    if (!uiMasterGain) {
      try {
        uiMasterGain = audioContext.createGain();
        uiMasterGain.connect(audioContext.destination);
        setAudioParamSafe(
          uiMasterGain.gain,
          !enabled || muted ? 0 : masterVolume * uiVolume,
          audioContext.currentTime ?? 0
        );
      } catch {
        uiMasterGain = null;
      }
    }
    return uiMasterGain ?? getOutputNode(bus);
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
              applyBusGain(AUDIO_BUSES.SFX);
              applyBusGain(AUDIO_BUSES.AMBIENCE);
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
    applyMasterGain(0);
    applyBusGain(AUDIO_BUSES.SFX, 0);
    applyBusGain(AUDIO_BUSES.AMBIENCE, 0);
    syncState();
    return unlocked;
  }

  function resumeIfSuspended(stateOverride = lastState) {
    if (destroyed || !audioContext) {
      return false;
    }
    if (stateOverride) {
      lastState = stateOverride;
    }
    if (audioContext.state === 'closed') {
      unlocked = false;
      syncState();
      return false;
    }
    if (audioContext.state !== 'suspended') {
      unlocked = true;
      applyMasterGain();
      applyBusGain(AUDIO_BUSES.SFX);
      applyBusGain(AUDIO_BUSES.AMBIENCE);
      syncState();
      return true;
    }
    if (typeof audioContext.resume !== 'function') {
      return false;
    }
    try {
      const res = audioContext.resume();
      if (res && typeof res.then === 'function') {
        res
          .then(() => {
            unlocked = audioContext !== null && audioContext.state !== 'suspended' && audioContext.state !== 'closed';
            applyMasterGain();
            applyBusGain(AUDIO_BUSES.SFX);
            applyBusGain(AUDIO_BUSES.AMBIENCE);
            syncState();
          })
          .catch(() => {
            unlocked = audioContext !== null && audioContext.state !== 'suspended' && audioContext.state !== 'closed';
            syncState();
          });
      }
    } catch {
      unlocked = false;
      syncState();
      return false;
    }
    unlocked = audioContext.state !== 'suspended' && audioContext.state !== 'closed';
    if (unlocked) {
      applyMasterGain();
      applyBusGain(AUDIO_BUSES.SFX);
      applyBusGain(AUDIO_BUSES.AMBIENCE);
    }
    syncState();
    return unlocked;
  }

  function disconnectNodesSafe(...nodes) {
    for (let i = 0; i < nodes.length; i += 1) {
      try {
        nodes[i]?.disconnect?.();
      } catch {
        // Ignore already-disconnected nodes.
      }
    }
  }

  function matchesTagPrefix(tag, tagPrefix) {
    if (!tagPrefix) {
      return true;
    }
    return tag === tagPrefix || tag.startsWith(`${tagPrefix}-`);
  }

  function registerTransientVoice(tag, bus, sourceNode, voiceGainNode, filterNode = null) {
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
      disconnectNodesSafe(sourceNode, filterNode, voiceGainNode);
    };

    const voice = {
      tag: tag ?? 'sfx',
      bus,
      stop(fadeSeconds = 0.03) {
        if (cleaned || !audioContext) {
          cleanup();
          return;
        }
        const safeFade = typeof fadeSeconds === 'number' && Number.isFinite(fadeSeconds)
          ? Math.max(0, fadeSeconds)
          : 0.03;
        const now = audioContext.currentTime ?? 0;
        const stopAt = now + safeFade;
        try {
          if (safeFade > 0 && voiceGainNode?.gain) {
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
    tag = 'sfx',
    bus = AUDIO_BUSES.SFX,
    allowWhenPaused = false
  } = {}) {
    const resolvedBus = assertValidBus(bus);
    const playable = allowWhenPaused ? isUiPlayableState() : isPlayableState();
    const outputNode = allowWhenPaused ? getUiOutputNode(resolvedBus) : getOutputNode(resolvedBus);
    if (!playable || !outputNode) {
      return false;
    }
    if (typeof audioContext.createOscillator !== 'function') {
      return false;
    }
    if (typeof frequency !== 'number' || !Number.isFinite(frequency) || frequency <= 0) {
      return false;
    }

    const safeDelay = typeof delaySeconds === 'number' && Number.isFinite(delaySeconds)
      ? Math.max(0, delaySeconds)
      : 0;
    const safeDuration = typeof duration === 'number' && Number.isFinite(duration)
      ? Math.max(0.02, duration)
      : 0.2;
    const safeAttack = typeof attackSeconds === 'number' && Number.isFinite(attackSeconds)
      ? clamp(attackSeconds, 0.004, safeDuration * 0.45)
      : Math.min(safeDuration * 0.45, 0.015);
    const peakGain = typeof gain === 'number' && Number.isFinite(gain) ? clamp(gain, 0, 1) : 0.12;
    const now = (audioContext.currentTime ?? 0) + safeDelay;

    try {
      const osc = audioContext.createOscillator();
      const env = audioContext.createGain();
      osc.type = type;
      setAudioParamSafe(osc.frequency, frequency, now);
      if (typeof endFrequency === 'number' && Number.isFinite(endFrequency)) {
        rampAudioParamSafe(osc.frequency, endFrequency, now + safeDuration, endFrequency > 0);
      }

      setAudioParamSafe(env.gain, 1e-4, now);
      rampAudioParamSafe(env.gain, Math.max(1e-4, peakGain), now + safeAttack, false);
      rampAudioParamSafe(env.gain, 1e-4, now + safeDuration, true);

      osc.connect(env);
      env.connect(outputNode);

      registerTransientVoice(tag, resolvedBus, osc, env);
      osc.start?.(now);
      osc.stop?.(now + safeDuration + 0.015);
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
    const length = Math.max(128, Math.floor(sampleRate * 0.5));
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
    tag = 'sfx',
    bus = AUDIO_BUSES.SFX,
    allowWhenPaused = false
  } = {}) {
    const resolvedBus = assertValidBus(bus);
    const playable = allowWhenPaused ? isUiPlayableState() : isPlayableState();
    const outputNode = allowWhenPaused ? getUiOutputNode(resolvedBus) : getOutputNode(resolvedBus);
    if (!playable || !outputNode) {
      return false;
    }
    if (typeof audioContext.createBufferSource !== 'function') {
      return false;
    }
    if (typeof frequency !== 'number' || !Number.isFinite(frequency) || frequency <= 0) {
      return false;
    }

    const buffer = getOrCreateNoiseBuffer();
    if (!buffer) {
      return false;
    }

    const safeDelay = typeof delaySeconds === 'number' && Number.isFinite(delaySeconds)
      ? Math.max(0, delaySeconds)
      : 0;
    const safeDuration = typeof duration === 'number' && Number.isFinite(duration)
      ? Math.max(0.02, duration)
      : 0.14;
    const safeAttack = typeof attackSeconds === 'number' && Number.isFinite(attackSeconds)
      ? clamp(attackSeconds, 0.003, safeDuration * 0.4)
      : Math.min(safeDuration * 0.4, 0.008);
    const safeQ = typeof q === 'number' && Number.isFinite(q) ? clamp(q, 0.01, 40) : 2.5;
    const peakGain = typeof gain === 'number' && Number.isFinite(gain) ? clamp(gain, 0, 1) : 0.1;
    const now = (audioContext.currentTime ?? 0) + safeDelay;

    try {
      const src = audioContext.createBufferSource();
      src.buffer = buffer;

      const env = audioContext.createGain();
      setAudioParamSafe(env.gain, 1e-4, now);
      rampAudioParamSafe(env.gain, Math.max(1e-4, peakGain), now + safeAttack, false);
      rampAudioParamSafe(env.gain, 1e-4, now + safeDuration, true);

      let filter = null;
      if (typeof audioContext.createBiquadFilter === 'function') {
        filter = audioContext.createBiquadFilter();
        filter.type = filterType;
        setAudioParamSafe(filter.frequency, frequency, now);
        if (filter.Q) {
          setAudioParamSafe(filter.Q, safeQ, now);
        }
        src.connect(filter);
        filter.connect(env);
      } else {
        src.connect(env);
      }

      env.connect(outputNode);
      registerTransientVoice(tag, resolvedBus, src, env, filter);
      src.start?.(now);
      src.stop?.(now + safeDuration + 0.015);
      return true;
    } catch {
      return false;
    }
  }

  function selectLowestPriorityVictim() {
    let victim = null;
    for (const entry of sustainedVoices) {
      if (
        !victim ||
        entry.priority < victim.priority ||
        (entry.priority === victim.priority && entry.createdOrder < victim.createdOrder)
      ) {
        victim = entry;
      }
    }
    return victim;
  }

  /**
   * Starts or reuses an isolated sustained/looping procedural voice on the requested audio bus.
   * Uses a dedicated sustained-voice priority budget so high-priority warnings and gameplay loops
   * cannot be displaced by lower-priority ambient voices.
   */
  function startSustainedVoice({
    id,
    tag = 'sustained',
    bus = AUDIO_BUSES.SFX,
    sourceType = 'oscillator',
    type = 'sine',
    frequency = 110,
    filterType = 'bandpass',
    q = 2.0,
    gain = 0.08,
    attackSeconds = 0.04,
    loop = true,
    replace = false,
    priority = AUDIO_VOICE_PRIORITIES.DEFAULT
  } = {}) {
    const resolvedBus = assertValidBus(bus);

    if (id !== undefined && id !== null && (typeof id !== 'string' || id.trim().length === 0)) {
      throw new TypeError('Sustained voice id must be a non-empty string when provided.');
    }
    if (typeof sourceType !== 'string' || !VALID_SUSTAINED_SOURCES.has(sourceType)) {
      throw new RangeError(
        `Invalid sustained voice sourceType "${sourceType}". Expected "oscillator" or "noise".`
      );
    }
    assertPositiveFrequency(frequency, 'Sustained voice frequency');
    assertFiniteNumber(gain, 'Sustained voice gain');
    assertFiniteNumber(attackSeconds, 'Sustained voice attackSeconds');
    assertFiniteNumber(priority, 'Sustained voice priority');
    if (attackSeconds < 0) {
      throw new RangeError(`Sustained voice attackSeconds must be >= 0, received ${attackSeconds}.`);
    }

    const outputNode = getOutputNode(resolvedBus);
    if (!isPlayableState() || !outputNode) {
      return null;
    }

    const resolvedId = id !== undefined && id !== null ? id.trim() : `sustained-${++nextSustainedSeq}`;
    if (sustainedVoicesById.has(resolvedId)) {
      const existing = sustainedVoicesById.get(resolvedId);
      if (!replace) {
        return existing;
      }
      existing.stop(0.01);
    }

    if (sustainedVoices.size >= maxSustainedVoices) {
      const victim = selectLowestPriorityVictim();
      if (!victim || priority < victim.priority) {
        return null;
      }
      victim.stop(0.01);
    }

    const voiceOrder = ++nextSustainedSeq;

    const initialGain = clamp(gain, 0, 1);
    const safeAttack = Math.max(0.004, attackSeconds);
    const safeQ = typeof q === 'number' && Number.isFinite(q) ? clamp(q, 0.01, 40) : 2.0;
    const now = audioContext.currentTime ?? 0;

    let sourceNode = null;
    let filterNode = null;
    let envNode = null;
    let freqParam = null;

    try {
      envNode = audioContext.createGain();
      setAudioParamSafe(envNode.gain, 1e-4, now);
      rampAudioParamSafe(envNode.gain, Math.max(1e-4, initialGain), now + safeAttack, false);

      if (sourceType === 'oscillator') {
        if (typeof audioContext.createOscillator !== 'function') {
          disconnectNodesSafe(envNode);
          return null;
        }
        sourceNode = audioContext.createOscillator();
        sourceNode.type = type;
        setAudioParamSafe(sourceNode.frequency, frequency, now);
        freqParam = sourceNode.frequency;
        sourceNode.connect(envNode);
      } else {
        if (typeof audioContext.createBufferSource !== 'function') {
          disconnectNodesSafe(envNode);
          return null;
        }
        const buffer = getOrCreateNoiseBuffer();
        if (!buffer) {
          disconnectNodesSafe(envNode);
          return null;
        }
        sourceNode = audioContext.createBufferSource();
        sourceNode.buffer = buffer;
        sourceNode.loop = Boolean(loop);
        if (typeof audioContext.createBiquadFilter === 'function') {
          filterNode = audioContext.createBiquadFilter();
          filterNode.type = filterType;
          setAudioParamSafe(filterNode.frequency, frequency, now);
          if (filterNode.Q) {
            setAudioParamSafe(filterNode.Q, safeQ, now);
          }
          freqParam = filterNode.frequency;
          sourceNode.connect(filterNode);
          filterNode.connect(envNode);
        } else {
          sourceNode.connect(envNode);
        }
      }

      envNode.connect(outputNode);
    } catch {
      disconnectNodesSafe(sourceNode, filterNode, envNode);
      return null;
    }

    let currentFrequency = frequency;
    let currentGain = initialGain;
    let cleaned = false;

    const cleanup = () => {
      if (cleaned) {
        return;
      }
      cleaned = true;
      sustainedVoices.delete(internalEntry);
      if (sustainedVoicesById.get(resolvedId) === handle) {
        sustainedVoicesById.delete(resolvedId);
      }
      disconnectNodesSafe(sourceNode, filterNode, envNode);
    };

    function setFrequency(nextFrequency, rampSeconds = 0.03) {
      assertPositiveFrequency(nextFrequency, 'Sustained voice frequency');
      assertFiniteNumber(rampSeconds, 'Sustained voice rampSeconds');
      if (cleaned || !audioContext || !freqParam) {
        return false;
      }
      const safeRamp = Math.max(0, rampSeconds);
      const t = audioContext.currentTime ?? 0;
      if (safeRamp > 0) {
        setAudioParamSafe(freqParam, currentFrequency, t);
        rampAudioParamSafe(freqParam, nextFrequency, t + safeRamp, false);
      } else {
        setAudioParamSafe(freqParam, nextFrequency, t);
      }
      currentFrequency = nextFrequency;
      return true;
    }

    function setGain(nextGain, rampSeconds = 0.03) {
      assertFiniteNumber(nextGain, 'Sustained voice gain');
      assertFiniteNumber(rampSeconds, 'Sustained voice rampSeconds');
      if (cleaned || !audioContext || !envNode?.gain) {
        return false;
      }
      const clampedGain = clamp(nextGain, 0, 1);
      const safeRamp = Math.max(0, rampSeconds);
      const t = audioContext.currentTime ?? 0;
      if (safeRamp > 0) {
        setAudioParamSafe(envNode.gain, Math.max(1e-4, currentGain), t);
        rampAudioParamSafe(envNode.gain, clampedGain, t + safeRamp, clampedGain > 0);
      } else {
        setAudioParamSafe(envNode.gain, clampedGain, t);
      }
      currentGain = clampedGain;
      return true;
    }

    function stop(fadeSeconds = 0.03) {
      if (cleaned || !audioContext) {
        cleanup();
        return;
      }
      const safeFade =
        typeof fadeSeconds === 'number' && Number.isFinite(fadeSeconds)
          ? Math.max(0, fadeSeconds)
          : 0.03;
      const t = audioContext.currentTime ?? 0;
      const stopAt = t + safeFade;
      try {
        if (safeFade > 0 && envNode?.gain) {
          setAudioParamSafe(envNode.gain, Math.max(1e-4, currentGain), t);
          rampAudioParamSafe(envNode.gain, 1e-4, stopAt, true);
        }
        sourceNode.stop?.(stopAt);
      } catch {
        // Ignore invalid state stops.
      }
      cleanup();
    }

    const handle = Object.freeze({
      id: resolvedId,
      tag: tag ?? 'sustained',
      bus: resolvedBus,
      sourceType,
      priority,
      isActive: () => !cleaned && !destroyed,
      getPriority: () => priority,
      getFrequency: () => currentFrequency,
      getGain: () => currentGain,
      setFrequency,
      setGain,
      stop
    });

    const internalEntry = {
      id: resolvedId,
      tag: tag ?? 'sustained',
      bus: resolvedBus,
      priority,
      createdOrder: voiceOrder,
      stop,
      handle
    };

    if (sourceNode) {
      sourceNode.onended = cleanup;
    }

    sustainedVoices.add(internalEntry);
    sustainedVoicesById.set(resolvedId, handle);

    try {
      sourceNode.start?.(now);
    } catch {
      cleanup();
      return null;
    }

    return handle;
  }

  function getSustainedVoice(id) {
    if (typeof id !== 'string' || id.length === 0) {
      return null;
    }
    const handle = sustainedVoicesById.get(id) ?? null;
    return handle && handle.isActive() ? handle : null;
  }

  function hasSustainedVoice(id) {
    return getSustainedVoice(id) !== null;
  }

  function stopSustainedVoice(id, fadeSeconds = 0.03) {
    const handle = getSustainedVoice(id);
    if (!handle) {
      return false;
    }
    handle.stop(fadeSeconds);
    return true;
  }

  function stopByTag(tagPrefix, fadeSeconds = 0.03) {
    const matches = [];
    for (const voice of activeVoices) {
      if (matchesTagPrefix(voice.tag, tagPrefix)) {
        matches.push(voice);
      }
    }
    for (const voice of sustainedVoices) {
      if (matchesTagPrefix(voice.tag, tagPrefix)) {
        matches.push(voice);
      }
    }
    for (let i = 0; i < matches.length; i += 1) {
      matches[i].stop(fadeSeconds);
    }
    return matches.length;
  }

  function stopByBus(bus, fadeSeconds = 0.03) {
    const resolvedBus = assertValidBus(bus);
    const matches = [];
    for (const voice of activeVoices) {
      if (voice.bus === resolvedBus) {
        matches.push(voice);
      }
    }
    for (const voice of sustainedVoices) {
      if (voice.bus === resolvedBus) {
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

  function emitVolumeChanged() {
    events?.emit('audio:volumeChanged', {
      masterVolume,
      sfxVolume,
      ambienceVolume,
      uiVolume,
      muted,
      effectiveVolume: enabled && !muted && !paused ? masterVolume : 0
    });
  }

  function setMasterVolume(nextVolume) {
    assertFiniteNumber(nextVolume, 'Audio masterVolume');
    masterVolume = clamp(nextVolume, 0, 1);
    applyMasterGain();
    syncState();
    emitVolumeChanged();
    return masterVolume;
  }

  function setUiVolume(nextVolume) {
    assertFiniteNumber(nextVolume, 'Audio uiVolume');
    uiVolume = clamp(nextVolume, 0, 1);
    applyMasterGain();
    syncState();
    emitVolumeChanged();
    return uiVolume;
  }

  function setBusVolume(bus, nextVolume) {
    const resolvedBus = assertValidBus(bus);
    assertFiniteNumber(nextVolume, `Audio ${resolvedBus}Volume`);
    const clamped = clamp(nextVolume, 0, 1);
    if (resolvedBus === AUDIO_BUSES.SFX) {
      sfxVolume = clamped;
    } else {
      ambienceVolume = clamped;
    }
    applyBusGain(resolvedBus);
    syncState();
    emitVolumeChanged();
    return clamped;
  }

  function getBusVolume(bus) {
    const resolvedBus = assertValidBus(bus);
    return resolvedBus === AUDIO_BUSES.SFX ? sfxVolume : ambienceVolume;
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
    applyBusGain(AUDIO_BUSES.SFX);
    applyBusGain(AUDIO_BUSES.AMBIENCE);
    syncState(stateOverride);
  }

  function destroy() {
    destroyed = true;
    stopAll(0);
    activeVoices.clear();
    sustainedVoices.clear();
    sustainedVoicesById.clear();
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
    sfxGain = null;
    ambienceGain = null;
    uiMasterGain = null;
    compressor = null;
    noiseBuffer = null;
    unlocked = false;
    syncState();
  }

  return Object.freeze({
    unlock,
    resumeIfSuspended,
    scheduleTone,
    scheduleNoise,
    startSustainedVoice,
    getSustainedVoice,
    hasSustainedVoice,
    stopSustainedVoice,
    getSustainedVoiceCount: () => sustainedVoices.size,
    stopByTag,
    stopByBus,
    stopAll,
    getMasterVolume: () => masterVolume,
    setMasterVolume,
    getSfxVolume: () => sfxVolume,
    setSfxVolume: (vol) => setBusVolume(AUDIO_BUSES.SFX, vol),
    getAmbienceVolume: () => ambienceVolume,
    setAmbienceVolume: (vol) => setBusVolume(AUDIO_BUSES.AMBIENCE, vol),
    getUiVolume: () => uiVolume,
    setUiVolume,
    getBusVolume,
    setBusVolume,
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
 * Coordinates global audio lifecycle state (pause, resume, menu entry, chamber restart,
 * level transition, and teardown) independently of any specific sound subsystem like Torque.
 */
export function createAudioLifecycleController({
  audio = null,
  events: fallbackEvents = null
} = {}) {
  let lastContext = null;
  let unbindBusListeners = null;
  let destroyed = false;
  const observers = new Set();

  function resolveEvents(ctxOverride) {
    return ctxOverride?.events ?? lastContext?.events ?? fallbackEvents;
  }

  function syncAudioState(ctxOverride = lastContext) {
    audio?.syncState?.(ctxOverride?.state);
  }

  function notifyObservers(eventName, payload) {
    for (const observer of observers) {
      observer(eventName, payload);
    }
  }

  function addObserver(observer) {
    if (typeof observer !== 'function') {
      return () => {};
    }
    observers.add(observer);
    return () => {
      observers.delete(observer);
    };
  }

  function onGamePaused(payload) {
    if (destroyed || !audio) {
      return;
    }
    audio.stopAll?.(0.03);
    audio.setPaused?.(true);
    notifyObservers('game:paused', payload);
  }

  function onGameResumed(payload) {
    if (destroyed || !audio) {
      return;
    }
    audio.setPaused?.(false);
    syncAudioState();
    notifyObservers('game:resumed', payload);
  }

  function onGameMenuEntered(payload) {
    if (destroyed || !audio) {
      return;
    }
    audio.stopAll?.(0.02);
    audio.setPaused?.(true);
    notifyObservers('game:menuEntered', payload);
  }

  function onGameStarted(payload) {
    if (destroyed || !audio) {
      return;
    }
    audio.setPaused?.(false);
    syncAudioState();
    notifyObservers('game:started', payload);
  }

  function onGameRestarted(payload) {
    if (destroyed || !audio) {
      return;
    }
    audio.stopAll?.(0.02);
    audio.setPaused?.(false);
    syncAudioState();
    notifyObservers('game:restarted', payload);
  }

  function onLevelLoaded(payload) {
    if (destroyed || !audio) {
      return;
    }
    audio.stopAll?.(0.02);
    syncAudioState();
    notifyObservers('level:loaded', payload);
  }

  function onGameStopped(payload) {
    if (destroyed || !audio) {
      return;
    }
    audio.stopAll?.(0.02);
    syncAudioState();
    notifyObservers('game:stopped', payload);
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
      events.on('game:paused', onGamePaused),
      events.on('game:resumed', onGameResumed),
      events.on('game:menuEntered', onGameMenuEntered),
      events.on('game:started', onGameStarted),
      events.on('game:restarted', onGameRestarted),
      events.on('game:stopped', onGameStopped),
      events.on('level:loaded', onLevelLoaded)
    ];

    unbindBusListeners = () => {
      for (let i = 0; i < offs.length; i += 1) {
        offs[i]();
      }
    };
  }

  function init(ctx) {
    lastContext = ctx ?? null;
    syncAudioState(ctx);
    bindEventListeners(resolveEvents(ctx));
  }

  function reset(ctx) {
    lastContext = ctx ?? lastContext;
    audio?.reset?.(ctx?.state);
  }

  function destroy(ctx) {
    destroyed = true;
    observers.clear();
    if (unbindBusListeners) {
      unbindBusListeners();
      unbindBusListeners = null;
    }
    audio?.stopAll?.(0);
    syncAudioState(ctx ?? lastContext);
  }

  return Object.freeze({
    name: 'audioLifecycle',
    init,
    reset,
    destroy,
    addObserver,
    isBound: () => unbindBusListeners !== null && !destroyed
  });
}

/**
 * Registers user-gesture unlock listeners (`keydown`, `pointerdown`) for Web Audio
 * autoplay compliance without creating an AudioContext ahead of interaction, and optional
 * tab-return / suspended-context recovery listeners.
 */
export function bindBrowserAudioUnlock({
  targetWindow = globalThis.window,
  targetDocument = targetWindow?.document ?? null,
  canvas = null,
  audio,
  getState = null,
  recoverOnSuspend = false
} = {}) {
  if (!targetWindow || !audio) {
    return () => {};
  }

  let unbound = false;
  let gestureListenersBound = false;
  let recoveryListenersBound = false;

  const removeGestureListeners = () => {
    if (!gestureListenersBound) {
      return;
    }
    gestureListenersBound = false;
    targetWindow.removeEventListener?.('keydown', onUserGesture);
    targetWindow.removeEventListener?.('pointerdown', onUserGesture);
    canvas?.removeEventListener?.('pointerdown', onUserGesture);
  };

  const removeRecoveryListeners = () => {
    if (!recoveryListenersBound) {
      return;
    }
    recoveryListenersBound = false;
    targetDocument?.removeEventListener?.('visibilitychange', onVisibilityOrFocus);
    targetWindow.removeEventListener?.('focus', onVisibilityOrFocus);
  };

  const unbind = () => {
    if (unbound) {
      return;
    }
    unbound = true;
    removeGestureListeners();
    removeRecoveryListeners();
  };

  function resolveStateArg() {
    return typeof getState === 'function' ? getState() : undefined;
  }

  function onVisibilityOrFocus() {
    if (unbound) {
      return;
    }
    if (targetDocument && targetDocument.visibilityState === 'hidden') {
      return;
    }
    if (audio.isUnlocked?.() && audio.getContext?.()?.state === 'suspended') {
      audio.resumeIfSuspended?.(resolveStateArg());
    }
  }

  function onUserGesture() {
    if (unbound) {
      return;
    }
    const ctxState = audio.getContext?.()?.state;
    const ok = audio.isUnlocked?.() && ctxState === 'suspended'
      ? audio.resumeIfSuspended?.(resolveStateArg())
      : audio.unlock(resolveStateArg());
    if (!audio.isAvailable?.()) {
      unbind();
      return;
    }
    if (ok && !recoverOnSuspend) {
      unbind();
    }
  }

  gestureListenersBound = true;
  targetWindow.addEventListener?.('keydown', onUserGesture);
  targetWindow.addEventListener?.('pointerdown', onUserGesture);
  canvas?.addEventListener?.('pointerdown', onUserGesture);

  if (recoverOnSuspend) {
    recoveryListenersBound = true;
    targetDocument?.addEventListener?.('visibilitychange', onVisibilityOrFocus);
    targetWindow.addEventListener?.('focus', onVisibilityOrFocus);
  }

  return unbind;
}
