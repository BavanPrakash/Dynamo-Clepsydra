/**
 * Core foundational project metadata, loop timing defaults, display bounds,
 * player/collision/camera/interaction/flywheel defaults, and declarative input bindings.
 */
export const INPUT_BINDINGS = Object.freeze({
  moveUp: Object.freeze(['KeyW', 'ArrowUp']),
  moveDown: Object.freeze(['KeyS', 'ArrowDown']),
  moveLeft: Object.freeze(['KeyA', 'ArrowLeft']),
  moveRight: Object.freeze(['KeyD', 'ArrowRight']),
  chargeFlywheel: Object.freeze(['Space']),
  interact: Object.freeze(['KeyE']),
  interactGate: Object.freeze(['KeyE', 'Enter']),
  pause: Object.freeze(['Escape', 'KeyP']),
  restart: Object.freeze(['KeyR']),
  toggleMute: Object.freeze(['KeyM'])
});

export const PLAYER_CONFIG = Object.freeze({
  width: 24,
  height: 24,
  speed: 220,
  spawnX: 480,
  spawnY: 405,
  animationSpeed: 8
});

export const WORLD_CONFIG = Object.freeze({
  bounds: Object.freeze({
    minX: 56,
    minY: 44,
    maxX: 904,
    maxY: 496
  }),
  obstacles: Object.freeze([
    // Four corner stone pillars (matching src/ui/layers/environment.js).
    Object.freeze({ id: 'pillar-nw', x: 114, y: 84, width: 36, height: 36 }),
    Object.freeze({ id: 'pillar-ne', x: 810, y: 84, width: 36, height: 36 }),
    Object.freeze({ id: 'pillar-sw', x: 114, y: 420, width: 36, height: 36 }),
    Object.freeze({ id: 'pillar-se', x: 810, y: 420, width: 36, height: 36 }),
    // Central sunken turbine housing (matching radius ~48-51 center ring).
    Object.freeze({ id: 'turbine-core', x: 436, y: 226, width: 88, height: 88 })
  ])
});

export const COLLISION_CONFIG = Object.freeze({
  mode: 'axis-separated',
  epsilon: 1e-6
});

export const CAMERA_FOLLOW_CONFIG = Object.freeze({
  enabled: true,
  smoothing: 10,
  worldBounds: Object.freeze({
    minX: 0,
    minY: 0,
    maxX: 960,
    maxY: 540
  })
});

export const INTERACTION_CONFIG = Object.freeze({
  defaultRange: 64,
  defaultPriority: 0,
  cooldownSeconds: 0.2,
  feedbackDurationSeconds: 0.45,
  keyLabel: 'E',
  promptTransitionSpeed: 10
});

export const FLYWHEEL_CONFIG = Object.freeze({
  minEnergy: 0,
  maxEnergy: 100,
  initialEnergy: 0,
  fullChargeDurationSeconds: 5,
  chargeRatePerSecond: 20,
  action: 'chargeFlywheel',
  controlHint: 'HOLD SPACE TO CHARGE',
  uiBarSmoothSpeed: 12,
  pulseFrequency: 5
});

export const ENERGY_CONFIG = Object.freeze({
  minEnergy: FLYWHEEL_CONFIG.minEnergy,
  maxEnergy: FLYWHEEL_CONFIG.maxEnergy,
  minConsumptionAmount: 0,
  lowEnergyThresholdRatio: 0.2,
  stopChargingOnConsume: true,
  feedbackDurationSeconds: 0.35
});

export const WATER_VESSEL_CONFIG = Object.freeze({
  minCapacity: 0,
  maxCapacity: 100,
  initialLevel: 0,
  initialTargetLevel: 50,
  synchronizationTolerance: 3,
  defaultWidth: 56,
  defaultHeight: 76,
  surfaceWaveSpeed: 2.6,
  surfaceWaveAmplitude: 1.8
});

export const SIPHON_CONFIG = Object.freeze({
  defaultFlowCoefficient: 0.4,
  defaultMaxFlowRate: 25,
  minFlowThreshold: 0.001,
  epsilon: 1e-9,
  particleCount: 5,
  particleSpeedScale: 0.045
});

export const GATE_CONFIG = Object.freeze({
  defaultWidth: 34,
  defaultHeight: 34,
  defaultRange: 64,
  defaultPriority: 3,
  defaultOpen: false,
  requireProximityForClick: true,
  restoreSiphonOnRemove: true,
  cooldownSeconds: 0.15,
  animationSpeed: 10
});

export const PUZZLE_CONFIG = Object.freeze({
  lockOnComplete: true,
  defaultConditionMode: 'all',
  defaultSticky: false,
  defaultRequired: true,
  hudWidth: 236,
  hudMarginRight: 16,
  hudTop: 14
});

export const SHADOW_CONFIG = Object.freeze({
  enabled: true,
  delaySeconds: 3,
  warningRadius: 112,
  catchRadius: 20,
  trailWindowSeconds: 0.75,
  startupDepartureDistance: 32,
  maxHistorySeconds: 5,
  width: PLAYER_CONFIG.width,
  height: PLAYER_CONFIG.height
});

export const TORQUE_CONFIG = Object.freeze({
  enabled: false,
  minInstability: 0,
  maxInstability: 100,
  warningThreshold: 65,
  criticalThreshold: 100,
  baseAccumulationRate: 28,
  highEnergyMultiplier: 1.35,
  highEnergyThreshold: 0.75,
  decayRatePerSecond: 18,
  spikeEnergyDrain: 15,
  disruptionDurationSeconds: 0.35,
  cooldownDurationSeconds: 1.5,
  postSpikeInstability: 20,
  cameraShakeIntensity: 5,
  cameraShakeDuration: 0.25,
  epicenterX: 480,
  epicenterY: 270,
  recoilDistance: 56,
  recoilDurationSeconds: 0.25
});

export const AUDIO_BUSES = Object.freeze({
  SFX: 'sfx',
  AMBIENCE: 'ambience'
});

export const AUDIO_VOICE_PRIORITIES = Object.freeze({
  CRITICAL: 100,
  HAZARD: 95,
  FLYWHEEL: 85,
  HYDRAULIC: 70,
  DEFAULT: 50,
  AMBIENT_TEXTURE: 20,
  AMBIENT_DRONE: 10
});

export const AUDIO_CONFIG = Object.freeze({
  enabled: true,
  masterVolume: 0.55,
  sfxVolume: 0.92,
  ambienceVolume: 0.34,
  uiVolume: 0.78,
  muted: false,
  maxConcurrentVoices: 14,
  maxSustainedVoices: 8,
  muteAction: 'toggleMute'
});

const LEVEL_1_AMBIENT_PROFILE = Object.freeze({
  id: 'silent-reservoir',
  levelNumber: 1,
  levelId: 'level-1-silent-reservoir',
  baseFrequency: 54,
  waveType: 'sine',
  baseGain: 0.03,
  modDepthHz: 1.4,
  modPeriodSeconds: 7.5,
  textureFrequency: 310,
  textureQ: 0.9,
  textureFilterType: 'lowpass',
  textureGain: 0.02,
  textureModDepthHz: 18
});

const LEVEL_2_AMBIENT_PROFILE = Object.freeze({
  id: 'silted-siphon',
  levelNumber: 2,
  levelId: 'level-2-silted-siphon',
  baseFrequency: 49,
  waveType: 'sine',
  baseGain: 0.034,
  modDepthHz: 1.8,
  modPeriodSeconds: 6.4,
  textureFrequency: 430,
  textureQ: 1.8,
  textureFilterType: 'bandpass',
  textureGain: 0.022,
  textureModDepthHz: 26
});

const LEVEL_3_AMBIENT_PROFILE = Object.freeze({
  id: 'counterweight-vault',
  levelNumber: 3,
  levelId: 'level-3-counterweight-vault',
  baseFrequency: 46,
  waveType: 'triangle',
  baseGain: 0.03,
  modDepthHz: 1.5,
  modPeriodSeconds: 8.2,
  textureFrequency: 255,
  textureQ: 1.5,
  textureFilterType: 'bandpass',
  textureGain: 0.021,
  textureModDepthHz: 20
});

const LEVEL_4_AMBIENT_PROFILE = Object.freeze({
  id: 'backspin-foundry',
  levelNumber: 4,
  levelId: 'level-4-backspin-foundry',
  baseFrequency: 42,
  waveType: 'triangle',
  baseGain: 0.036,
  modDepthHz: 2.2,
  modPeriodSeconds: 5.5,
  textureFrequency: 205,
  textureQ: 2.1,
  textureFilterType: 'bandpass',
  textureGain: 0.024,
  textureModDepthHz: 24
});

const LEVEL_5_AMBIENT_PROFILE = Object.freeze({
  id: 'heart-of-dynamo',
  levelNumber: 5,
  levelId: 'level-5-heart-of-dynamo',
  baseFrequency: 58,
  waveType: 'triangle',
  baseGain: 0.038,
  modDepthHz: 2.5,
  modPeriodSeconds: 4.8,
  textureFrequency: 510,
  textureQ: 2.3,
  textureFilterType: 'bandpass',
  textureGain: 0.024,
  textureModDepthHz: 32
});

const DEFAULT_CHAMBER_AMBIENT_PROFILE = Object.freeze({
  id: 'default-chamber',
  levelNumber: 0,
  levelId: 'default',
  baseFrequency: 52,
  waveType: 'sine',
  baseGain: 0.028,
  modDepthHz: 1.4,
  modPeriodSeconds: 7.5,
  textureFrequency: 280,
  textureQ: 1.0,
  textureFilterType: 'lowpass',
  textureGain: 0.016,
  textureModDepthHz: 16
});

export const CHAMBER_AMBIENT_PROFILES = Object.freeze({
  default: DEFAULT_CHAMBER_AMBIENT_PROFILE,
  byLevelNumber: Object.freeze({
    1: LEVEL_1_AMBIENT_PROFILE,
    2: LEVEL_2_AMBIENT_PROFILE,
    3: LEVEL_3_AMBIENT_PROFILE,
    4: LEVEL_4_AMBIENT_PROFILE,
    5: LEVEL_5_AMBIENT_PROFILE
  }),
  byLevelId: Object.freeze({
    'level-1-silent-reservoir': LEVEL_1_AMBIENT_PROFILE,
    'level-2-silted-siphon': LEVEL_2_AMBIENT_PROFILE,
    'level-3-counterweight-vault': LEVEL_3_AMBIENT_PROFILE,
    'level-4-backspin-foundry': LEVEL_4_AMBIENT_PROFILE,
    'level-5-heart-of-dynamo': LEVEL_5_AMBIENT_PROFILE,
    'silent-reservoir': LEVEL_1_AMBIENT_PROFILE,
    'silted-siphon': LEVEL_2_AMBIENT_PROFILE,
    'counterweight-vault': LEVEL_3_AMBIENT_PROFILE,
    'backspin-foundry': LEVEL_4_AMBIENT_PROFILE,
    'heart-of-dynamo': LEVEL_5_AMBIENT_PROFILE
  })
});

export const GAME_CONFIG = Object.freeze({
  id: 'dynamo-clepsydra',
  title: 'Dynamo Clepsydra',
  stage: 'foundation',
  canvasId: 'game-canvas',
  canvasWidth: 960,
  canvasHeight: 540,
  maxDevicePixelRatio: 2,
  totalLevels: 5,
  shadowDelaySeconds: SHADOW_CONFIG.delaySeconds,
  fixedStepSeconds: 1 / 60,
  maxDeltaSeconds: 0.05,
  initialMode: 'boot',
  inputBindings: INPUT_BINDINGS,
  player: PLAYER_CONFIG,
  world: WORLD_CONFIG,
  collision: COLLISION_CONFIG,
  cameraFollow: CAMERA_FOLLOW_CONFIG,
  interaction: INTERACTION_CONFIG,
  flywheel: FLYWHEEL_CONFIG,
  energy: ENERGY_CONFIG,
  waterVessel: WATER_VESSEL_CONFIG,
  siphon: SIPHON_CONFIG,
  gate: GATE_CONFIG,
  puzzle: PUZZLE_CONFIG,
  shadow: SHADOW_CONFIG,
  torque: TORQUE_CONFIG,
  audio: AUDIO_CONFIG
});
