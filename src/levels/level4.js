const LEVEL_4_WORLD_BOUNDS = Object.freeze({
  minX: 0,
  minY: 0,
  maxX: 1280,
  maxY: 720
});

const LEVEL_4_WALKABLE_BOUNDS = Object.freeze({
  minX: 64,
  minY: 56,
  maxX: 1216,
  maxY: 664
});

const LEVEL_4_WORLD_LAYOUT = Object.freeze({
  id: 'layout-level-4-backspin-foundry',
  worldBounds: LEVEL_4_WORLD_BOUNDS,
  walkableBounds: LEVEL_4_WALKABLE_BOUNDS,
  background: Object.freeze({
    enableButtresses: true,
    buttressSpacingX: 128,
    buttressSpacingY: 120
  }),
  floor: Object.freeze({
    tileSize: 40,
    seed: 4096,
    drainageChannels: Object.freeze([
      Object.freeze({ x: 622, y: 56, width: 36, height: 608 }),
      Object.freeze({ x: 64, y: 344, width: 1152, height: 32 }),
      Object.freeze({ x: 284, y: 184, width: 32, height: 344 }),
      Object.freeze({ x: 964, y: 184, width: 32, height: 344 })
    ]),
    turbinePit: Object.freeze({
      x: 640,
      y: 360,
      radius: 51,
      ringRadii: Object.freeze([148, 118, 84, 52]),
      tickCount: 24
    })
  }),
  structures: Object.freeze({
    wallThickness: 22,
    platforms: Object.freeze([
      Object.freeze({ x: 116, y: 268, width: 120, height: 184 }),
      Object.freeze({ x: 1044, y: 268, width: 120, height: 184 })
    ]),
    pillars: Object.freeze([
      Object.freeze({ id: 'l4-pillar-nw', x: 200, y: 140, size: 36 }),
      Object.freeze({ id: 'l4-pillar-ne', x: 1080, y: 140, size: 36 }),
      Object.freeze({ id: 'l4-pillar-sw', x: 200, y: 580, size: 36 }),
      Object.freeze({ id: 'l4-pillar-se', x: 1080, y: 580, size: 36 })
    ])
  }),
  machinery: Object.freeze({
    pipes: Object.freeze([
      Object.freeze({ x1: 236, y1: 324, x2: 500, y2: 324, thickness: 9 }),
      Object.freeze({ x1: 236, y1: 396, x2: 500, y2: 396, thickness: 9 }),
      Object.freeze({ x1: 780, y1: 324, x2: 1044, y2: 324, thickness: 9 }),
      Object.freeze({ x1: 780, y1: 396, x2: 1044, y2: 396, thickness: 9 })
    ]),
    flanges: Object.freeze([
      Object.freeze({ x: 292, y: 324, horizontal: true, size: 16 }),
      Object.freeze({ x: 292, y: 396, horizontal: true, size: 16 }),
      Object.freeze({ x: 988, y: 324, horizontal: true, size: 16 }),
      Object.freeze({ x: 988, y: 396, horizontal: true, size: 16 })
    ]),
    manifolds: Object.freeze([
      Object.freeze({ x: 460, y: 74 }),
      Object.freeze({ x: 820, y: 74 }),
      Object.freeze({ x: 460, y: 646 }),
      Object.freeze({ x: 820, y: 646 })
    ]),
    stator: Object.freeze({
      x: 640,
      y: 360,
      radius: 48,
      rotorRadius: 32,
      rotorTeeth: 12,
      rotorSpeed: 0.36
    }),
    conduits: Object.freeze([
      Object.freeze({ x1: 640, y1: 66, x2: 640, y2: 306 }),
      Object.freeze({ x1: 640, y1: 414, x2: 640, y2: 654 }),
      Object.freeze({ x1: 76, y1: 360, x2: 586, y2: 360 }),
      Object.freeze({ x1: 694, y1: 360, x2: 1204, y2: 360 })
    ]),
    gears: Object.freeze([
      Object.freeze({ x: 176, y: 314, radius: 24, teeth: 10, speed: 0.5, phase: 0, variant: 'brass' }),
      Object.freeze({ x: 176, y: 360, radius: 18, teeth: 8, speed: -0.625, phase: 0.2, variant: 'copper' }),
      Object.freeze({ x: 1104, y: 360, radius: 18, teeth: 8, speed: 0.625, phase: 0, variant: 'copper' }),
      Object.freeze({ x: 1104, y: 406, radius: 24, teeth: 10, speed: -0.5, phase: 0.15, variant: 'brass' })
    ]),
    coils: Object.freeze([
      Object.freeze({ x: 536, y: 289, invertPulse: false }),
      Object.freeze({ x: 744, y: 289, invertPulse: true }),
      Object.freeze({ x: 536, y: 431, invertPulse: true }),
      Object.freeze({ x: 744, y: 431, invertPulse: false })
    ])
  }),
  lighting: Object.freeze({
    enableShadows: true,
    enableLights: true,
    ambientOpacity: 0.44,
    glowIntensity: 0.6,
    turbineBlooms: Object.freeze([Object.freeze({ x: 640, y: 360, size: 260 })]),
    coilLights: Object.freeze([
      Object.freeze({ x: 536, y: 289 }),
      Object.freeze({ x: 744, y: 289 }),
      Object.freeze({ x: 536, y: 431 }),
      Object.freeze({ x: 744, y: 431 })
    ]),
    sconces: Object.freeze([
      Object.freeze({ x: 200, y: 140 }),
      Object.freeze({ x: 1080, y: 140 }),
      Object.freeze({ x: 200, y: 580 }),
      Object.freeze({ x: 1080, y: 580 })
    ]),
    platformShadows: Object.freeze([
      Object.freeze({ x: 124, y: 276, width: 120, height: 184 }),
      Object.freeze({ x: 1052, y: 276, width: 120, height: 184 })
    ]),
    pillarShadows: Object.freeze([
      Object.freeze({ x: 188, y: 130, width: 38, height: 38 }),
      Object.freeze({ x: 1068, y: 130, width: 38, height: 38 }),
      Object.freeze({ x: 188, y: 570, width: 38, height: 38 }),
      Object.freeze({ x: 1068, y: 570, width: 38, height: 38 })
    ])
  }),
  atmosphere: Object.freeze({
    fogOpacity: 0.25,
    fogSpeed: 13,
    particleCount: 44,
    seed: 8192,
    bounds: LEVEL_4_WORLD_BOUNDS
  }),
  foreground: Object.freeze({
    cornerTrusses: true
  })
});

/**
 * Playable Campaign Level 4 — The Backspin Foundry.
 * Advanced 1280x720 chamber pairing two independent unequal-target quench circuits
 * with active Backspin Torque instability, recoil hazards, and the 3-second Trailing Shadow.
 */
export const LEVEL_4_BACKSPIN_FOUNDRY = Object.freeze({
  number: 4,
  id: 'level-4-backspin-foundry',
  name: 'The Backspin Foundry',
  subtitle: 'Torque & Quench Chambers',
  worldLayout: LEVEL_4_WORLD_LAYOUT,
  camera: Object.freeze({
    worldBounds: LEVEL_4_WORLD_BOUNDS
  }),
  player: Object.freeze({
    spawnX: 200,
    spawnY: 500,
    facingX: 1,
    facingY: 0
  }),
  flywheel: Object.freeze({
    initialEnergy: 5
  }),
  shadow: Object.freeze({
    enabled: true,
    worldBounds: LEVEL_4_WALKABLE_BOUNDS
  }),
  torque: Object.freeze({
    enabled: true,
    warningThreshold: 60,
    criticalThreshold: 100,
    baseAccumulationRate: 26,
    highEnergyMultiplier: 1.35,
    highEnergyThreshold: 0.75,
    decayRatePerSecond: 20,
    spikeEnergyDrain: 12,
    disruptionDurationSeconds: 0.35,
    cooldownDurationSeconds: 1.4,
    postSpikeInstability: 15,
    cameraShakeIntensity: 5,
    cameraShakeDuration: 0.25,
    epicenterX: 640,
    epicenterY: 360,
    recoilDistance: 56,
    recoilDurationSeconds: 0.25
  }),
  vessels: Object.freeze([
    Object.freeze({
      id: 'l4-boiler-west',
      name: 'West Foundry Boiler',
      x: 300,
      y: 190,
      currentLevel: 90,
      targetLevel: 50,
      enabled: true
    }),
    Object.freeze({
      id: 'l4-quench-west',
      name: 'West Quench Basin',
      x: 300,
      y: 520,
      currentLevel: 10,
      targetLevel: 50,
      enabled: true
    }),
    Object.freeze({
      id: 'l4-boiler-east',
      name: 'East Foundry Boiler',
      x: 980,
      y: 190,
      currentLevel: 80,
      targetLevel: 55,
      enabled: true
    }),
    Object.freeze({
      id: 'l4-quench-east',
      name: 'East Quench Basin',
      x: 980,
      y: 520,
      currentLevel: 30,
      targetLevel: 55,
      enabled: true
    })
  ]),
  siphons: Object.freeze([
    Object.freeze({
      id: 'l4-siphon-west',
      name: 'West Quench Siphon',
      sourceId: 'l4-boiler-west',
      destinationId: 'l4-quench-west',
      flowRate: 14,
      flowCoefficient: 0.45,
      enabled: true
    }),
    Object.freeze({
      id: 'l4-siphon-east',
      name: 'East Quench Siphon',
      sourceId: 'l4-boiler-east',
      destinationId: 'l4-quench-east',
      flowRate: 14,
      flowCoefficient: 0.45,
      enabled: true
    })
  ]),
  gates: Object.freeze([
    Object.freeze({
      id: 'l4-gate-west',
      name: 'West Quench Gate',
      x: 380,
      y: 360,
      orientation: 'vertical',
      siphonIds: Object.freeze(['l4-siphon-west']),
      open: false,
      enabled: true
    }),
    Object.freeze({
      id: 'l4-gate-east',
      name: 'East Quench Gate',
      x: 900,
      y: 360,
      orientation: 'vertical',
      siphonIds: Object.freeze(['l4-siphon-east']),
      open: false,
      enabled: true
    })
  ]),
  interactables: Object.freeze([
    Object.freeze({
      id: 'l4-foundry-lock',
      type: 'exit',
      x: 640,
      y: 560,
      range: 72,
      priority: 2,
      name: 'Foundry Dynamo Lock',
      prompt: 'Engage Foundry Dynamo Lock',
      onInteract: () => ({ success: true, message: 'Foundry Dynamo Locked' })
    })
  ]),
  puzzle: Object.freeze({
    id: 'level-4-puzzle',
    name: 'The Backspin Foundry',
    description:
      'Open both quench gates, balance the foundry basins, test turbine instability to warning, charge to 90%, and lock the dynamo while evading your shadow.',
    objectives: Object.freeze([
      Object.freeze({
        id: 'open-west-quench',
        title: 'Open West Quench Gate',
        required: true,
        sticky: false,
        conditions: Object.freeze([
          Object.freeze({ type: 'gateState', gateId: 'l4-gate-west', open: true })
        ])
      }),
      Object.freeze({
        id: 'open-east-quench',
        title: 'Open East Quench Gate',
        required: true,
        sticky: false,
        conditions: Object.freeze([
          Object.freeze({ type: 'gateState', gateId: 'l4-gate-east', open: true })
        ])
      }),
      Object.freeze({
        id: 'equalize-foundry-basins',
        title: 'Equalize Foundry Basins',
        required: true,
        sticky: false,
        dependsOn: Object.freeze(['open-west-quench', 'open-east-quench']),
        conditionMode: 'all',
        conditions: Object.freeze([
          Object.freeze({ type: 'vesselSynchronized', vesselId: 'l4-boiler-west' }),
          Object.freeze({ type: 'vesselSynchronized', vesselId: 'l4-quench-west' }),
          Object.freeze({ type: 'vesselSynchronized', vesselId: 'l4-boiler-east' }),
          Object.freeze({ type: 'vesselSynchronized', vesselId: 'l4-quench-east' })
        ])
      }),
      Object.freeze({
        id: 'reach-torque-warning',
        title: 'Push Torque to Warning (60%)',
        required: true,
        sticky: true,
        conditions: Object.freeze([
          Object.freeze({ type: 'torqueInstability', operator: '>=', value: 60 })
        ])
      }),
      Object.freeze({
        id: 'charge-foundry-dynamo',
        title: 'Charge Foundry Dynamo (90%)',
        required: true,
        sticky: true,
        conditions: Object.freeze([Object.freeze({ type: 'flywheelEnergy', minEnergy: 90 })])
      }),
      Object.freeze({
        id: 'seal-foundry-lock',
        title: 'Engage Foundry Dynamo Lock',
        required: true,
        sticky: true,
        dependsOn: Object.freeze([
          'equalize-foundry-basins',
          'reach-torque-warning',
          'charge-foundry-dynamo'
        ]),
        conditions: Object.freeze([
          Object.freeze({ type: 'interactionTriggered', interactableId: 'l4-foundry-lock' })
        ])
      })
    ]),
    failureConditions: Object.freeze([
      Object.freeze({
        type: 'shadowCaught',
        reason: 'Your three-second shadow caught up to you.'
      }),
      Object.freeze({
        type: 'torqueSpikeLimit',
        value: 3,
        reason: 'Repeated backspin torque spikes overloaded the foundry.'
      })
    ])
  })
});
